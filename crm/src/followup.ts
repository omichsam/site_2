// The follow-up agent (#/approvals in the team portal). Each morning it finds job applicants whose email has
// had no answer, and has AI prepare a reply to each. It never sends: a person approves, changes or skips every
// one. Finding them is ordinary code; AI only writes, or says that a person should (followup-rules.ts).
// Off until someone switches it on, and it needs a service for "Draft replies to candidates".
import * as z from 'zod/v4'
import { logActivity } from './activity'
import { aiFor, askAi } from './ai'
import { AiError } from './ai-rules'
import type { User } from './auth'
import { logEvent } from './enquiries'
import { AGENT_SYSTEM, AT, dayOf, dayStart, type FollowUpConfig, isTime, OLDEST_DAYS, PER_DAY, readFollowUp, sortAnswer, WAIT } from './followup-rules'
import { sendDraft, textToHtml } from './mailbox'
import { notify } from './notify'
import { can, denied, inboxScope } from './permissions'
import { replyPrompt, teamConversation } from './reply-draft'
import { draftSystem, tidyDraft } from './reply-rules'
import { accessOf, mayChange, settings } from './settings'
import { subjectFor } from './templates'
import { type Env, clean, fail, json, nowIso, overLimit } from './util'

const CONFIG = 'followupAgent'
const STATE = 'followupState'
/** paused: the day it stopped because no service answered, and why. told: the day the team was told drafts are waiting. */
interface State { paused?: string; problem?: string; told?: string }

async function read<T>(env: Env, key: string): Promise<T | null> {
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>()
  try { return row ? JSON.parse(row.value) as T : null } catch { return null }
}
const write = (env: Env, key: string, v: unknown) =>
  env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(v)).run()
const config = async (env: Env) => readFollowUp(await read(env, CONFIG))

const ARRIVED = `COALESCE(delivery, '') != 'failed'`
/** Something newer than the email it answers: the candidate wrote again, or someone has answered. */
const NEWER = `EXISTS (SELECT 1 FROM messages n WHERE n.enquiry_id = agent_drafts.enquiry_id AND n.id > agent_drafts.message_id AND (n.kind = 'in' OR (n.kind = 'out' AND COALESCE(n.delivery, '') != 'failed')))`

/** Drafts that no longer fit, and ones left behind by an interrupted run or sending. */
async function tidy(env: Env) {
  const now = nowIso(), old = new Date(Date.now() - 10 * 60e3).toISOString()
  await env.DB.batch([
    env.DB.prepare(`UPDATE agent_drafts SET status = 'outdated', reply = '', checks = '[]', why = '', updated_at = ? WHERE status = 'waiting' AND (${NEWER}
      OR enquiry_id IN (SELECT id FROM enquiries WHERE status IN ('won', 'lost', 'closed') OR withdrawn_at IS NOT NULL OR mail_folder IN ('spam', 'trash', 'archive')))`).bind(now),
    // Never tried again by itself: an email that stops the run must not stop it every minute.
    env.DB.prepare(`UPDATE agent_drafts SET status = 'waiting', kind = 'person', why = 'The agent was interrupted before it finished.', updated_at = ? WHERE status = 'drafting' AND updated_at < ?`).bind(now, old),
    env.DB.prepare(`UPDATE agent_drafts SET status = CASE WHEN ${NEWER} THEN 'sent' ELSE 'waiting' END, reply = CASE WHEN ${NEWER} THEN '' ELSE reply END, updated_at = ? WHERE status = 'sending' AND updated_at < ?`).bind(now, old),
  ])
}

interface Waiting { id: number; job_id: number | null; name: string; message_id: number }
/**
 * The applicant who has waited longest for an answer to an email. Left out: the application itself (the first
 * message), finished applications, snoozed or filed ones, conversations the employer is having from their own
 * portal, and ones a colleague is already writing to.
 */
const nextWaiting = (env: Env, c: FollowUpConfig) => env.DB.prepare(`SELECT e.id, e.job_id, p.name, m.id AS message_id
    FROM enquiries e JOIN contacts p ON p.id = e.contact_id LEFT JOIN jobs j ON j.id = e.job_id LEFT JOIN companies co ON co.id = j.client_company_id
      JOIN messages m ON m.id = (SELECT MAX(id) FROM messages WHERE enquiry_id = e.id AND kind = 'in')
    WHERE e.form = 'cv' AND e.status NOT IN ('won', 'lost', 'closed') AND e.withdrawn_at IS NULL AND e.mail_folder IS NULL AND (e.snoozed_until IS NULL OR e.snoozed_until <= ?)
      AND m.created_at <= ? AND m.created_at >= ?
      AND EXISTS (SELECT 1 FROM messages x WHERE x.enquiry_id = e.id AND x.kind = 'in' AND x.id < m.id)
      AND NOT EXISTS (SELECT 1 FROM messages x WHERE x.enquiry_id = e.id AND x.kind = 'out' AND x.id > m.id AND ${ARRIVED})
      AND NOT EXISTS (SELECT 1 FROM agent_drafts a WHERE a.message_id = m.id)
      AND NOT EXISTS (SELECT 1 FROM mail_drafts d WHERE d.enquiry_id = e.id AND d.status IN ('draft', 'scheduled', 'sending') AND d.updated_at > m.created_at)
      AND (co.name IS NULL OR COALESCE((SELECT substr(x.author, -length(' (' || co.name || ')')) FROM messages x WHERE x.enquiry_id = e.id AND x.kind = 'out' AND ${ARRIVED} ORDER BY x.id DESC LIMIT 1), '') != ' (' || co.name || ')')
    ORDER BY m.created_at, m.id LIMIT 1`)
  .bind(nowIso(), new Date(Date.now() - c.waitHours * 3600e3).toISOString(), new Date(Date.now() - OLDEST_DAYS * 86400e3).toISOString()).first<Waiting>()

const AnswerSchema = z.object({
  handle: z.enum(['reply', 'person', 'nothing']),
  why: z.string().describe('At most 15 words. Empty for "reply"'),
  reply: z.string().describe('The email, plain text, paragraphs separated by an empty line. Empty unless "handle" is "reply"'),
  check: z.array(z.string()).describe('At most 4 short notes for the sender: gaps to fill in or facts to confirm before sending. Empty when there are none.'),
})

interface Round { made: number; end: 'more' | 'done' | 'limit' | 'paused' | 'off' }
/** Looks at up to `max` emails. `more`: there may be others. */
async function round(env: Env, c: FollowUpConfig, max: number): Promise<Round> {
  await tidy(env)
  const s = await settings(env)
  const ai = await aiFor(env, s, 'reply')
  if (!ai) return { made: 0, end: 'off' }
  for (let made = 0; made < max; made++) {
    const today = await env.DB.prepare('SELECT COUNT(*) AS n FROM agent_drafts WHERE created_at >= ?').bind(dayStart(Date.now())).first<{ n: number }>()
    if ((today?.n ?? 0) >= c.perDay) return { made, end: 'limit' }
    const e = await nextWaiting(env, c)
    if (!e) return { made, end: 'done' }
    // Claimed first, so two runs at once never draft the same email.
    const claimed = await env.DB.prepare(`INSERT INTO agent_drafts (enquiry_id, message_id, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(message_id) DO NOTHING RETURNING id`)
      .bind(e.id, e.message_id, nowIso(), nowIso()).first<{ id: number }>()
    if (!claimed) continue
    const keep = (kind: string, why: string, reply = '', checks: string[] = [], by = '') => env.DB.prepare(`UPDATE agent_drafts SET status = 'waiting', kind = ?, why = ?, reply = ?, checks = ?, service = ?, updated_at = ? WHERE id = ?`)
      .bind(kind, why, reply, JSON.stringify(checks), by, nowIso(), claimed.id).run()
    try {
      const prompt = await replyPrompt(env, { enquiryId: e.id, jobId: e.job_id, name: e.name, conversation: await teamConversation(env, e.id), hint: '' })
      const { data, by } = await askAi(env, ai, AnswerSchema, prompt, { effort: 'low', system: draftSystem(s.senderName, 'warm') + AGENT_SYSTEM, who: 'Follow-up agent' })
      const draft = tidyDraft(data), to = sortAnswer({ ...data, reply: draft.reply })
      await (to.kind === 'reply' ? keep('reply', '', draft.reply, draft.check, by) : keep(to.kind, to.why, '', [], by))
    } catch (err) {
      // This one email: leave it to a person and go on.
      if (err instanceof AiError && (err.problem === 'refused' || err.problem === 'incomplete')) { await keep('person', 'The agent couldn’t write a draft for this one.'); continue }
      await env.DB.prepare('DELETE FROM agent_drafts WHERE id = ?').bind(claimed.id).run()
      if (!(err instanceof AiError)) throw err
      // The service itself (key, credit, limit, connection): every other email would fail too. Stop for today and say so.
      const st = await read<State>(env, STATE) ?? {}, day = dayOf(Date.now())
      if (st.paused !== day) await notify(env, { perm: 'settings.manage' }, { kind: 'mail', title: 'The follow-up agent stopped for today', body: err.message, link: '#/approvals' })
      await write(env, STATE, { ...st, paused: day, problem: err.message })
      return { made, end: 'paused' }
    }
  }
  return { made: max, end: 'more' }
}

/** Every minute (index.ts): in the morning, a few emails at a time until everyone waiting has been looked at. */
export async function followUpDue(env: Env) {
  const c = await config(env), day = dayOf(Date.now())
  if (!isTime(c, Date.now())) return
  const st = await read<State>(env, STATE) ?? {}
  if (st.paused === day) return
  const r = await round(env, c, 2)
  if ((r.end !== 'done' && r.end !== 'limit') || st.told === day) return
  const ready = await env.DB.prepare(`SELECT COUNT(*) AS n FROM agent_drafts WHERE status = 'waiting' AND created_at >= ?`).bind(dayStart(Date.now())).first<{ n: number }>()
  if (!ready?.n) return
  await write(env, STATE, { ...(await read<State>(env, STATE) ?? {}), told: day })
  await notify(env, { perm: 'inbox.reply' }, { kind: 'mail', title: 'Replies to candidates are waiting for your approval', body: 'The follow-up agent has finished its morning round. Nothing is sent until you approve it.', link: '#/approvals' })
}

/** Kept 13 months for the figures on the page, like the AI use. */
export const pruneFollowUp = (env: Env) => env.DB.prepare(`DELETE FROM agent_drafts WHERE status IN ('sent', 'skipped', 'outdated') AND created_at < ?`).bind(new Date(Date.now() - 396 * 86400e3).toISOString()).run()

const mayUse = (me: User) => can(me, 'inbox.cv') && can(me, 'inbox.reply')
const scoped = (me: User) => { const x = inboxScope(me); return { sql: x.sql ? ` AND ${x.sql}` : '', binds: x.binds } }

/** How many are waiting, for the number in the menu. */
export async function followUpCount(env: Env, me: User) {
  if (!mayUse(me)) return 0
  const scope = scoped(me)
  return (await env.DB.prepare(`SELECT COUNT(*) AS n FROM agent_drafts JOIN enquiries e ON e.id = agent_drafts.enquiry_id WHERE agent_drafts.status = 'waiting' AND NOT ${NEWER} AND e.status NOT IN ('won', 'lost', 'closed')${scope.sql}`)
    .bind(...scope.binds).first<{ n: number }>())?.n ?? 0
}

async function page(env: Env, me: User) {
  await tidy(env)
  const scope = scoped(me), s = await settings(env)
  const [c, st, ai, items, past] = await Promise.all([config(env), read<State>(env, STATE), aiFor(env, s, 'reply'),
    env.DB.prepare(`SELECT a.id, a.kind, a.why, a.reply, a.checks, a.service, a.created_at, e.ref, e.stage, p.name, j.title AS job, m.body AS email, m.created_at AS email_at
        FROM agent_drafts a JOIN enquiries e ON e.id = a.enquiry_id JOIN contacts p ON p.id = e.contact_id JOIN messages m ON m.id = a.message_id LEFT JOIN jobs j ON j.id = e.job_id
        WHERE a.status = 'waiting'${scope.sql} ORDER BY m.created_at, a.id LIMIT 100`).bind(...scope.binds).all<{ checks: string; email: string }>(),
    env.DB.prepare(`SELECT SUM(status = 'sent' AND edited = 0) AS sent, SUM(status = 'sent' AND edited = 1) AS edited, SUM(status = 'skipped' AND kind = 'reply') AS skipped FROM agent_drafts WHERE created_at >= ?`)
      .bind(new Date(Date.now() - 30 * 86400e3).toISOString()).first<{ sent: number | null; edited: number | null; skipped: number | null }>()])
  return json({
    ok: true, config: c, options: { at: AT, waitHours: WAIT, perDay: PER_DAY }, sentTo: ai?.sentTo ?? null,
    maySet: can(me, 'settings.manage') && mayChange(accessOf(s, 'ai'), me.role === 'admin', true),
    problem: st?.paused === dayOf(Date.now()) ? st.problem ?? '' : '',
    items: items.results.map((x) => ({ ...x, email: x.email.slice(0, 6000), checks: JSON.parse(x.checks) as string[] })),
    past: { sent: past?.sent ?? 0, edited: past?.edited ?? 0, skipped: past?.skipped ?? 0 },
  })
}

/**
 * GET  /api/followup              the page: settings, what waits, and how the last 30 days went
 * PUT  /api/followup              { on?, at?, waitHours?, perDay?, weekends? }
 * POST /api/followup/run          looks at a couple of emails now → { made, end }
 * POST /api/followup/:id/approve  { text, gaps? } sends it, as the person who approves it
 * POST /api/followup/:id/skip     takes it off the list; nothing is sent
 */
export async function followUpRoute(req: Request, env: Env, path: string, me: User): Promise<Response> {
  if (!mayUse(me) && !can(me, 'settings.manage')) return denied('the follow-up agent')
  const body = async () => ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
  if (path === '/api/followup') {
    if (req.method === 'GET') return page(env, me)
    if (req.method !== 'PUT') return fail('Not found', 404)
    if (!can(me, 'settings.manage') || !mayChange(accessOf(await settings(env), 'ai'), me.role === 'admin', true)) return denied('the agent’s settings')
    const was = await config(env), next = readFollowUp(await body(), was)
    if (next.on && !was.on && !await aiFor(env, await settings(env), 'reply')) return fail('Choose a service for “Draft replies to candidates” in Settings → AI services first.')
    await write(env, CONFIG, next)
    await logActivity(env, me.name, 'updated', 'settings', 'ai', `Follow-up agent ${next.on ? `on: from ${next.at}:00${next.weekends ? ', weekends too' : ', Monday to Friday'}, candidates waiting ${next.waitHours} hours or more, at most ${next.perDay} a day` : 'off'}`)
    return page(env, me)
  }
  if (!mayUse(me)) return denied('reply to candidates')
  if (req.method !== 'POST') return fail('Not found', 404)

  if (path === '/api/followup/run') {
    const c = await config(env)
    if (!c.on) return fail('The follow-up agent is switched off.')
    if (await overLimit(env, `followup:${me.id}`, 60, 3600)) return fail('Please wait a little before looking again.', 429)
    // Someone is asking, so a stop earlier today no longer counts.
    const st = await read<State>(env, STATE)
    if (st?.paused) await write(env, STATE, { told: st.told })
    return json({ ok: true, ...(await round(env, c, 2)) })
  }

  const m = path.match(/^\/api\/followup\/(\d+)\/(approve|skip)$/)
  if (!m) return fail('Not found', 404)
  const scope = scoped(me)
  await tidy(env)
  const d = await env.DB.prepare(`SELECT a.id, a.kind, a.reply, a.status, a.message_id, a.service, a.edited, e.id AS enquiry_id, e.ref, e.form, p.email FROM agent_drafts a JOIN enquiries e ON e.id = a.enquiry_id JOIN contacts p ON p.id = e.contact_id WHERE a.id = ?${scope.sql}`)
    .bind(Number(m[1]), ...scope.binds).first<{ id: number; kind: string; reply: string; status: string; message_id: number; service: string; edited: number; enquiry_id: number; ref: string; form: string; email: string }>()
  if (!d) return fail('Not found', 404)
  const gone = () => fail(d.status === 'outdated' ? 'There is a newer email in this conversation, or the application is finished. Open the conversation instead.' : 'Someone has already dealt with this one.', 409)
  if (d.status !== 'waiting') return gone()

  if (m[2] === 'skip') {
    const r = await env.DB.prepare(`UPDATE agent_drafts SET status = 'skipped', reply = '', checks = '[]', why = '', decided_by = ?, updated_at = ? WHERE id = ? AND status = 'waiting'`).bind(me.name, nowIso(), d.id).run()
    if (!r.meta.changes) return gone()
    await logActivity(env, me.name, 'updated', 'submission', d.ref, `Took ${d.ref} off the follow-up agent’s list without sending`)
    return json({ ok: true })
  }

  const b = await body()
  const text = clean(b.text, 20000, true)
  if (d.kind !== 'reply') return fail('There is no draft to send. Open the conversation to write one.')
  if (!text) return fail('Write something first.')
  const gap = text.match(/\[[^\]\n]{2,}\]/)
  if (gap && b.gaps !== true) return json({ ok: false, error: `The email still has ${gap[0]} in it.`, gap: gap[0] }, 422)
  // Claimed, and only while it still answers the latest email, so it goes out once.
  const claim = await env.DB.prepare(`UPDATE agent_drafts SET status = 'sending', updated_at = ? WHERE id = ? AND status = 'waiting' AND NOT ${NEWER}`).bind(nowIso(), d.id).run()
  if (!claim.meta.changes) return fail('This conversation has just changed. Open it to see the latest.', 409)
  // Through the email workspace, as if they had written it there: their signature, the log and the follow-up date.
  const mail = await env.DB.prepare(`INSERT INTO mail_drafts (user_id, author, enquiry_id, kind, quote_id, to_addrs, subject, html, signature, status, send_at) VALUES (?, ?, ?, 'reply', ?, ?, ?, ?, 1, 'scheduled', ?) RETURNING id`)
    .bind(me.id, me.name, d.enquiry_id, d.message_id, d.email, `Re: ${subjectFor(await settings(env), d.ref, d.form)}`, textToHtml(text), nowIso()).first<{ id: number }>()
  const same = (t: string) => t.replace(/\s+/g, ' ').trim()
  const edited = d.edited || same(text) !== same(d.reply) ? 1 : 0
  const sent = await sendDraft(env, mail!.id, true, true)
  if (!sent.ok) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM mail_drafts WHERE id = ?').bind(mail!.id),
      env.DB.prepare(`UPDATE agent_drafts SET status = 'waiting', reply = ?, edited = ?, updated_at = ? WHERE id = ?`).bind(text, edited, nowIso(), d.id),
    ])
    return fail(`The email could not be sent: ${sent.error}`, 502)
  }
  await env.DB.prepare(`UPDATE agent_drafts SET status = 'sent', reply = '', checks = '[]', edited = ?, decided_by = ?, updated_at = ? WHERE id = ?`).bind(edited, me.name, nowIso(), d.id).run()
  await logEvent(env, d.enquiry_id, `The reply was drafted by the follow-up agent (${d.service}) and approved by ${me.name}`, me.name)
  return json({ ok: true, delivery: sent.delivery })
}
