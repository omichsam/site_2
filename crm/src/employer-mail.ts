// Email to employers about their candidates, sent to the addresses they choose in the hiring portal
// (Settings → Email): each person's own address (or another one they give), and the company's
// hiring inbox. Only candidates the company may see are mentioned.
//
// Events: a new application (only for companies that see every applicant), a candidate shared by
// our team, a candidate's reply by email (their answers to questions about the job), an interview
// booked or cancelled by the candidate, their answer to an offer (and our team's to a move to Offer or Hired
// the employer asked for), a candidate who withdraws, and news
// about the company's vacancies (live, sent back for changes, closed, or wording changes decided).
//
// Each person gets them as they happen, or in one daily or weekly summary, and not in their quiet hours
// (mail-timing.ts): until then they wait in employer_mail_queue, and sendHeld() sends them.
import { logActivity } from './activity'
import { companyPlan, GONE, NOT_JUNK } from './employer'
import { companyPolicy } from './employer-rules'
import { sendMail } from './mail'
import { isQuiet, sendAt, type Timing, timingFor, type TimingPrefs } from './mail-timing'
import { type Settings, settings } from './settings'
import { type Env, isEmail, nowIso, randomHex } from './util'

export type MailEvent = 'application' | 'shared' | 'reply' | 'booking' | 'offer' | 'withdrawn' | 'vacancy'
export const MAIL_EVENTS: MailEvent[] = ['application', 'shared', 'reply', 'booking', 'offer', 'withdrawn', 'vacancy']
/** What each person gets unless they change it. */
export const PERSON_DEFAULTS: Record<MailEvent, boolean> = { application: false, shared: true, reply: true, booking: true, offer: true, withdrawn: true, vacancy: true }
/** What the company's hiring inbox gets unless a manager changes it. */
export const INBOX_DEFAULTS: Record<MailEvent, boolean> = { application: true, shared: true, reply: true, booking: true, offer: true, withdrawn: true, vacancy: true }

export interface MailPrefs { to?: string; notify?: Partial<Record<MailEvent, boolean>>; copyMe?: boolean }
export interface CompanySettings {
  about?: string; website?: string; inbox?: string; inboxEvents?: Partial<Record<MailEvent, boolean>>; signature?: string
  /** Hiring reports by email (Settings → Reports), and when each kind was last sent. */
  reports?: { daily: boolean; weekly: boolean; monthly: boolean; recipients: string[]; csv?: boolean }
  reportsSent?: Record<string, string>
}

const parse = <T>(s: string | null | undefined, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback } catch { return fallback } }

interface MailCompany { id: number; portal_settings: string | null; portal_policy: string | null }
interface Alert {
  event: MailEvent; subject: string
  /** What happened, in a sentence or two: its line in a summary. */
  lead: string
  /** The whole email, when it goes out on its own. */
  text: string
  link: string; enquiryId?: number; jobId?: number
  /** Pointless after this moment (an interview's start): it isn't held past it. */
  before?: Date
}

/** Who hears about this event: addresses to email now, and people whose summary or quiet hours it waits for. */
async function recipients(env: Env, s: Settings, co: MailCompany, event: MailEvent, before?: Date) {
  const now = new Date()
  const send = new Set<string>(), later = new Map<string, number>()
  // The hiring inbox is shared: it always hears straight away.
  const cs = parse<CompanySettings>(co.portal_settings, {})
  if (cs.inbox && isEmail(cs.inbox) && (cs.inboxEvents?.[event] ?? INBOX_DEFAULTS[event])) send.add(cs.inbox.toLowerCase())
  const policy = companyPolicy(s.employerPortal, co.portal_policy)
  const people = (await env.DB.prepare(`SELECT id, email, prefs FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND status = 'active' AND demo = 0`)
    .bind(co.id).all<{ id: number; email: string; prefs: string | null }>()).results
  for (const p of people) {
    const prefs = parse<{ mail?: MailPrefs } & TimingPrefs>(p.prefs, {})
    if (!(prefs.mail?.notify?.[event] ?? PERSON_DEFAULTS[event])) continue
    const due = sendAt(timingFor(policy, prefs), now), addr = addressOf(p.email, prefs.mail)
    if (due > now && !(before && due >= before)) { if (!later.has(addr)) later.set(addr, p.id) } else send.add(addr)
  }
  // An address that hears now (say, through the hiring inbox) doesn't hear again later.
  for (const a of send) later.delete(a)
  return { now: [...send].slice(0, 40), later: [...later] }
}
const addressOf = (email: string, m: MailPrefs | undefined) => (m?.to && isEmail(m.to) ? m.to : email).toLowerCase()

/** Sends an alert, or keeps it for later, for everyone at the company who wants it. Returns the addresses it could not be sent to. */
async function deliver(env: Env, s: Settings, co: MailCompany, a: Alert): Promise<string[]> {
  const to = await recipients(env, s, co, a.event, a.before)
  for (const [addr, account] of to.later) {
    try {
      await env.DB.prepare('INSERT INTO employer_mail_queue (account_id, company_id, event, enquiry_id, job_id, subject, lead, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(account, co.id, a.event, a.enquiryId ?? null, a.jobId ?? null, a.subject, a.lead, a.text, a.link, nowIso()).run()
    } catch (err) { console.error('keep employer mail', err); to.now.push(addr) } // better now than never
  }
  const failed: string[] = []
  for (const addr of to.now) {
    const r = await sendMail(env, { to: addr, subject: a.subject, text: a.text }).catch((err) => { console.error('employer mail', err); return null })
    if (!r || r.status === 'failed') failed.push(addr)
  }
  return failed
}

// ---------- summaries, and alerts held in quiet hours ----------

const SECTIONS: [MailEvent, string][] = [['application', 'NEW APPLICATIONS'], ['shared', 'CANDIDATES SHARED WITH YOU'], ['reply', 'REPLIES FROM CANDIDATES'], ['booking', 'INTERVIEW BOOKINGS'],
  ['offer', 'OFFERS'], ['withdrawn', 'WITHDRAWN'], ['vacancy', 'YOUR VACANCIES']]
const MAX_TRIES = 5
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

interface Waiting {
  account_id: number; email: string; name: string | null; prefs: string | null; status: string; company_now: number | null; oldest: string
  id: number; name_co: string; portal_access: string; plan: string; plan_until: string | null; plan_features: string | null; plan_seats: number | null; portal_policy: string | null
}
interface Held { id: number; event: MailEvent; subject: string; lead: string; body: string; link: string; created_at: string; tries: number }

/**
 * Every minute (index.ts): emails each person whose summary is due, or whose quiet hours ended, everything
 * waiting for them, in one email. Worked out from their settings as they are now, so a change applies to
 * alerts already waiting. Alerts they no longer want, and candidates they may no longer see, are left out.
 */
export async function sendHeld(env: Env, most = 25) {
  const now = new Date(), iso = now.toISOString()
  // A run that stopped half way: try those again.
  await env.DB.prepare(`UPDATE employer_mail_queue SET claim = NULL, claimed_at = NULL, tries = tries + 1 WHERE claim IS NOT NULL AND claimed_at < ?`).bind(new Date(now.getTime() - 15 * 60e3).toISOString()).run()
  const list = (await env.DB.prepare(`SELECT q.account_id, MIN(q.created_at) AS oldest, a.email, a.name, a.prefs, a.status, a.company_id AS company_now,
        c.id, c.name AS name_co, c.portal_access, c.plan, c.plan_until, c.plan_features, c.plan_seats, c.portal_policy
      FROM employer_mail_queue q JOIN portal_accounts a ON a.id = q.account_id JOIN companies c ON c.id = q.company_id
      WHERE q.claim IS NULL AND (q.retry_at IS NULL OR q.retry_at <= ?) GROUP BY q.account_id, q.company_id ORDER BY oldest`).bind(iso).all<Waiting>()).results
  if (!list.length) return
  const s = await settings(env)
  let sent = 0
  for (const w of list) {
    if (sent >= most) return // the rest in the next minute
    try {
      // Paused, or moved to another company: nothing to send.
      if (w.status !== 'active' || w.company_now !== w.id) { await env.DB.prepare('DELETE FROM employer_mail_queue WHERE account_id = ? AND company_id = ?').bind(w.account_id, w.id).run(); continue }
      const prefs = parse<{ mail?: MailPrefs } & TimingPrefs>(w.prefs, {})
      const t = timingFor(companyPolicy(s.employerPortal, w.portal_policy), prefs)
      if (sendAt(t, new Date(w.oldest)) > now || isQuiet(t.quiet, now)) continue
      if (await sendWaiting(env, s, w, prefs.mail, t)) sent++
    } catch (err) { console.error('employer summary', w.account_id, err) }
  }
}

/** One person's waiting alerts, as one email. True when an email was sent or tried. */
async function sendWaiting(env: Env, s: Settings, w: Waiting, mail: MailPrefs | undefined, t: Timing) {
  const claim = randomHex(12), now = new Date()
  const taken = (await env.DB.prepare(`UPDATE employer_mail_queue SET claim = ?, claimed_at = ? WHERE account_id = ? AND company_id = ? AND claim IS NULL AND (retry_at IS NULL OR retry_at <= ?) RETURNING id, event, subject, lead, body, link, created_at, tries`)
    .bind(claim, now.toISOString(), w.account_id, w.id, now.toISOString()).all<Held>()).results.sort((a, b) => a.id - b.id)
  if (!taken.length) return false
  const clear = () => env.DB.prepare('DELETE FROM employer_mail_queue WHERE claim = ?').bind(claim).run()
  const { features } = companyPlan(s, w)
  const full = w.portal_access === 'full' && features.fullAccess
  // The same candidates the portal shows them; a withdrawal is news about someone who is already gone.
  const seen = `j.client_company_id = ? AND ${NOT_JUNK} AND (${full ? '1' : 'e.client_shared_at IS NOT NULL'})`
  const ok = new Set((await env.DB.prepare(`SELECT q.id FROM employer_mail_queue q JOIN enquiries e ON e.id = q.enquiry_id JOIN jobs j ON j.id = e.job_id WHERE q.claim = ? AND ${seen} AND (q.event = 'withdrawn' OR ${GONE})`)
    .bind(claim, w.id).all<{ id: number }>()).results.map((r) => r.id))
  // A vacancy may have moved to another company since.
  for (const r of (await env.DB.prepare('SELECT q.id FROM employer_mail_queue q JOIN jobs j ON j.id = q.job_id WHERE q.claim = ? AND j.client_company_id = ?').bind(claim, w.id).all<{ id: number }>()).results) ok.add(r.id)
  const items = taken.filter((x) => (mail?.notify?.[x.event] ?? PERSON_DEFAULTS[x.event]) && ok.has(x.id) && (x.event !== 'application' || full))
  if (!items.length) { await clear(); return false }

  const base = env.CRM_URL.replace(/\/$/, '')
  const summary = t.freq !== 'instant'
  let subject = items[0].subject
  // What a candidate wrote is only for plans with messages, as they are now.
  let text = items[0].event === 'reply' && !features.messages ? `${items[0].lead}\n\nOpen the candidate in your hiring portal:\n${items[0].link}` : items[0].body
  if (summary || items.length > 1) {
    const n = `${items.length} update${items.length === 1 ? '' : 's'}`
    subject = summary ? `Your hiring summary: ${n}` : `${n} while your alerts were paused`
    const parts = SECTIONS.map(([event, title]) => {
      const mine = items.filter((x) => x.event === event)
      return mine.length ? [`${title} (${mine.length})`, ...mine.slice(0, 30).map((x) => `• ${when(x.created_at)}: ${x.lead.replace(/\n+/g, ' ')}\n  ${x.link}`), ...(mine.length > 30 ? [`and ${mine.length - 30} more in your portal`] : [])].join('\n') : ''
    })
    if (summary && t.interviews) {
      const day = (n: number) => new Date(now.getTime() + 3 * 3600e3 + n * 864e5).toISOString().slice(0, 10)
      const booked = (await env.DB.prepare(`SELECT sl.starts_on, sl.starts_at, ct.name, j.title FROM interview_slots sl JOIN enquiries e ON e.id = sl.enquiry_id JOIN jobs j ON j.id = e.job_id JOIN contacts ct ON ct.id = e.contact_id
          WHERE ${seen} AND ${GONE} AND sl.starts_on BETWEEN ? AND ? AND sl.starts_on || ' ' || sl.starts_at > ? ORDER BY sl.starts_on, sl.starts_at LIMIT 30`).bind(w.id, day(0), day(t.freq === 'weekly' ? 6 : 0), new Date(now.getTime() + 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')).all<{ starts_on: string; starts_at: string; name: string; title: string }>()).results
      if (booked.length) parts.push([t.freq === 'weekly' ? 'INTERVIEWS THIS WEEK' : 'INTERVIEWS TODAY', ...booked.map((b) => `• ${t.freq === 'weekly' ? `${b.starts_on} ` : ''}${b.starts_at}: ${b.name} for ${b.title}`)].join('\n'))
    }
    text = [`Hello${w.name ? ` ${w.name.split(/\s+/)[0]}` : ''},`, summary ? `What’s new at ${w.name_co} since your last summary.` : `What happened at ${w.name_co} during your quiet hours.`, ...parts.filter(Boolean),
      `Open your hiring portal: ${base}/client`,
      `—\nYou get this because of your settings in the ${s.senderName} hiring portal. Change them under Settings → Notifications: ${base}/client#settings/notifications`].filter(Boolean).join('\n\n')
  }
  const to = addressOf(w.email, mail)
  const r = await sendMail(env, { to, subject, text }).catch((err) => { console.error('employer summary mail', err); return null })
  if (r && r.status !== 'failed') { await clear(); return true }
  // Try each again in 15 minutes; after a few times, say so in the log and let it go.
  const given = (await env.DB.prepare('DELETE FROM employer_mail_queue WHERE claim = ? AND tries + 1 >= ? RETURNING id').bind(claim, MAX_TRIES).all<{ id: number }>()).results.length
  if (given) await logActivity(env, 'System', 'updated', 'company', w.id, `An email with ${given} employer alert${given === 1 ? '' : 's'} to ${to} could not be sent after ${MAX_TRIES} tries`, { category: 'communication' })
  await env.DB.prepare('UPDATE employer_mail_queue SET claim = NULL, claimed_at = NULL, tries = tries + 1, retry_at = ? WHERE claim = ?').bind(new Date(Date.now() + 15 * 60e3).toISOString(), claim).run()
  return true
}

/** Tells the employer about something that happened to one of their candidates. Never throws. */
export async function tellEmployer(env: Env, enquiryId: number, event: Exclude<MailEvent, 'vacancy'>, extra: { body?: string; when?: string; cv?: boolean; accepted?: boolean; cancelled?: boolean; /** The interview's start, in Nairobi: "2027-01-05T10:00". */ starts?: string; request?: { stage: string; done: boolean; note?: string } } = {}) {
  try {
    const r = await env.DB.prepare(`SELECT e.ref, e.client_shared_at, ct.name, j.id AS job_id, j.title, c.id AS company_id, c.name AS company, c.portal_access, c.plan, c.plan_until, c.plan_features, c.plan_seats, c.portal_settings, c.portal_policy
        FROM enquiries e JOIN jobs j ON j.id = e.job_id JOIN contacts ct ON ct.id = e.contact_id JOIN companies c ON c.id = j.client_company_id
        WHERE e.id = ? AND e.form = 'cv'${event === 'withdrawn' ? '' : ' AND e.withdrawn_at IS NULL'}`).bind(enquiryId)
      .first<{ ref: string; client_shared_at: string | null; name: string; job_id: number; title: string; company_id: number; company: string; portal_access: string; plan: string; plan_until: string | null; plan_features: string | null; plan_seats: number | null; portal_settings: string | null; portal_policy: string | null }>()
    if (!r) return
    const s = await settings(env)
    const plan = companyPlan(s, r)
    const full = r.portal_access === 'full' && plan.features.fullAccess
    if (!full && !r.client_shared_at) return
    if (event === 'application' && !full) return
    const base = env.CRM_URL.replace(/\/$/, '')
    // Someone who withdrew is no longer in the portal: the link opens the vacancy's other candidates.
    const link = event === 'withdrawn' ? `${base}/client#candidates?job=${r.job_id}` : `${base}/client#candidates/${r.ref}`
    const quote = extra.body && plan.features.messages ? `\n\n${r.name} wrote:\n\n${extra.body.trim().slice(0, 4000).split('\n').map((l) => `> ${l}`).join('\n')}` : ''
    const asked = extra.request && (extra.request.stage === 'hired' ? 'Hired' : 'Offer')
    const mail: Record<Exclude<MailEvent, 'vacancy'>, [string, string]> = {
      application: [`New application for ${r.title}: ${r.name}`, `${r.name} has applied for ${r.title}.`],
      shared: [`New candidate for ${r.title}: ${r.name}`, `${s.senderName} has shared ${r.name} with you for ${r.title}${extra.cv ? ', with their CV' : ''}.`],
      reply: [`${r.name} replied about ${r.title}`, `${r.name} has replied by email about ${r.title}.${quote}`],
      booking: extra.cancelled
        ? [`Interview cancelled: ${r.name} for ${r.title}`, `${r.name} has cancelled their interview for ${r.title}${extra.when ? ` on ${extra.when}` : ''}. That time is free again.`]
        : [`Interview booked: ${r.name} for ${r.title}`, `${r.name} has booked an interview for ${r.title}${extra.when ? ` on ${extra.when}` : ''}.`],
      offer: extra.request
        ? extra.request.done
          ? [`Moved to ${asked}: ${r.name} for ${r.title}`, `As you asked, ${s.senderName} has moved ${r.name} to ${asked} for ${r.title}.`]
          : [`Not moved to ${asked}: ${r.name} for ${r.title}`, `You asked to move ${r.name} to ${asked} for ${r.title}. ${s.senderName} has kept them where they are for now.${extra.request.note ? `\n\nWhy: ${extra.request.note}` : ''}`]
        : extra.accepted
        ? [`Offer accepted: ${r.name} for ${r.title}`, `${r.name} has accepted the offer for ${r.title}.`]
        : [`Offer declined: ${r.name} for ${r.title}`, `${r.name} has declined the offer for ${r.title}. ${s.senderName} will be in touch about the next step.`],
      withdrawn: [`${r.name} withdrew from ${r.title}`, `${r.name} has withdrawn their application for ${r.title}, so they no longer show in your hiring portal. Any interview they had booked is cancelled.`],
    }
    const [subject, lead] = mail[event]
    const text = `${lead}\n\n${event === 'withdrawn' ? 'See the vacancy’s other candidates' : 'Open the candidate in your hiring portal'}:\n${link}\n\n—\nYou get these emails because of your settings in the ${s.senderName} hiring portal. Change them under Settings → Email: ${base}/client#settings/email`
    const before = extra.starts ? new Date(`${extra.starts}:00+03:00`) : undefined
    await deliver(env, s, { id: r.company_id, portal_settings: r.portal_settings, portal_policy: r.portal_policy },
      { event, subject, lead: quote ? lead.replace(quote, '') : lead, text, link, enquiryId, before: before && !Number.isNaN(before.getTime()) ? before : undefined })
  } catch (err) { console.error('tell employer', err) }
}

export type VacancyNews = 'open' | 'draft' | 'closed' | 'applied' | 'declined'
/**
 * Tells the employer what our team did with their vacancy: it is live, sent back for changes (with the reason)
 * or closed (only vacancies they posted), or the wording changes they asked for on a live vacancy were applied
 * or declined (whoever posted it). Never throws. Returns the addresses
 * the email could not be sent to, so whoever changed the vacancy can be told.
 */
export async function tellEmployerVacancy(env: Env, job: { id: number; title: string; client_company_id?: number | null; created_by: string | null }, to: VacancyNews, note = ''): Promise<string[]> {
  try {
    const asked = to === 'applied' || to === 'declined'
    if (!job.client_company_id || (!asked && !String(job.created_by ?? '').endsWith('(client)'))) return []
    const c = await env.DB.prepare('SELECT id, portal_settings, portal_policy FROM companies WHERE id = ?').bind(job.client_company_id).first<MailCompany>()
    if (!c) return []
    const s = await settings(env)
    const base = env.CRM_URL.replace(/\/$/, '')
    const link = `${base}/client#jobs/${job.id}`
    const news: Record<VacancyNews, [string, string]> = {
      open: [`Your vacancy is live: ${job.title}`, `${s.senderName} has reviewed ${job.title} and published it. Applications can start coming in now.`],
      draft: [`Changes needed: ${job.title}`, `${s.senderName} has reviewed ${job.title} and sent it back for a few changes before it goes live.${note ? `\n\nWhat to change: ${note}` : ''}`],
      closed: [`Your vacancy is closed: ${job.title}`, `${s.senderName} has closed ${job.title}. It isn’t on the website, and no new applications can come in. Its candidates stay in your hiring portal.`],
      applied: [`Your changes are live: ${job.title}`, `${s.senderName} has reviewed the changes you asked for on ${job.title}. They now show on the live vacancy.`],
      declined: [`Your changes were not made: ${job.title}`, `${s.senderName} has reviewed the changes you asked for on ${job.title} and kept the current wording.${note ? `\n\nWhy: ${note}` : ''}`],
    }
    const [subject, lead] = news[to]
    const text = `${lead}\n\nOpen it in your hiring portal:\n${link}\n\n—\nYou get these emails because of your settings in the ${s.senderName} hiring portal. Change them under Settings → Email: ${base}/client#settings/email`
    return await deliver(env, s, c, { event: 'vacancy', subject, lead, text, link, jobId: job.id })
  } catch (err) { console.error('tell employer vacancy', err) }
  return []
}
