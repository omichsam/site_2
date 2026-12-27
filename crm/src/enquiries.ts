// Creating enquiries, the thread of messages, and replies to the visitor.
import { type MailFile, sendMail } from './mail'
import { alertRecipients, autoAssign, settings, type Settings } from './settings'
import { prefsOf } from './accounts'
import { type Change, logActivity } from './activity'
import { fireWebhooks } from './api'
import { notify } from './notify'
import { companyFor } from './people'
import { clientColumn } from './employer'
import { tellEmployer } from './employer-mail'
import { confirmation, newEnquiryAlert, replyAlert, teamReply, type EnquiryForMail } from './templates'
import { type Env, clean, DONE, fail, type FormKind, json, nowIso, randomHex, replyAddress, statusLabel, STATUSES, type Status } from './util'

// ---------- recruitment stages (Settings → Hiring process) ----------
/** The stage that goes with a status: the current one if it still fits, else the first stage with that status. */
export function stageByStatus(s: Settings, status: Status, current?: string | null) {
  const cur = current ? s.recruitment.stages.find((x) => x.key === current) : undefined
  if (cur && cur.status === status) return cur.key
  return s.recruitment.stages.find((x) => x.status === status)?.key ?? null
}
/** The stage to show for an application. Older rows (and stages since removed) follow their status. */
export const stageOf = (s: Settings, e: { form: string; stage?: string | null; status: Status }) =>
  e.form !== 'cv' ? null : e.stage && s.recruitment.stages.some((x) => x.key === e.stage) ? e.stage : stageByStatus(s, e.status)
/** SQL for "this application is at stage `key`", matching stageOf: a row with no known stage counts at the first stage for its status. */
export function stageWhere(s: Settings, key: string, alias = 'e'): { sql: string; binds: unknown[] } | null {
  const st = s.recruitment.stages.find((x) => x.key === key)
  if (!st) return null
  const known = s.recruitment.stages.map((x) => x.key)
  const own = `${alias}.form = 'cv' AND ${alias}.stage = ?`
  if (stageByStatus(s, st.status) !== key) return { sql: own, binds: [key] }
  return { sql: `${alias}.form = 'cv' AND (${alias}.stage = ? OR ((${alias}.stage IS NULL OR ${alias}.stage NOT IN (${known.map(() => '?').join(', ')})) AND ${alias}.status = ?))`, binds: [key, ...known, st.status] }
}
export const stageLabel = (s: Settings, key: string | null) => s.recruitment.stages.find((x) => x.key === key)?.label ?? key ?? ''

export interface NewEnquiry {
  form: FormKind
  name: string
  email: string
  phone: string
  organisation: string
  enquiry_type: string
  solution: string
  roles: string
  headcount: string
  team_location: string
  start_date: string
  message: string
  source_page: string
  /** Answers only this form asks for, shown as label → value. */
  details?: Record<string, string>
  cv?: { key: string; name: string; size: number; type: string }
  job_id?: number | null
  /** Where an application came from (Company website, Referral, …). */
  source?: string
  /** Added by the team: no confirmation email to the person. */
  quiet?: boolean
}

export interface EnquiryRow {
  id: number
  ref: string
  form: FormKind
  job_id: number | null
  stage: string | null
  rating: number | null
  details: string | null
  /** JSON: files sent with application questions [{ key, name, size, type, label }]. */
  attachments?: string | null
  form_version?: number | null
  source?: string | null
  screener?: string | null
  screening?: string | null
  screen_score?: number | null
  screen_musts?: string | null
  screen_decision?: string | null
  screen_reason?: string | null
  screened_by?: string | null
  screened_at?: string | null
  documents?: string | null
  regret_sent_at?: string | null
  withdrawn_at?: string | null
  /** The stage the employer asked our team for (0033): 'offer' or 'hired'. */
  stage_request?: string | null
  stage_request_by?: string | null
  stage_request_at?: string | null
  knockouts?: string | null
  priority?: string | null
  /** Email workspace (0015): folder (NULL: Inbox), star, unread and snooze. */
  mail_folder?: string | null
  folder_at?: string | null
  starred?: number
  unread?: number
  snoozed_until?: string | null
  cv_key: string | null
  client_shared_at?: string | null
  client_shared_by?: string | null
  client_cv?: number
  cv_name: string | null
  cv_size: number | null
  cv_type: string | null
  contact_id: number
  enquiry_type: string | null
  solution: string | null
  roles: string | null
  headcount: string | null
  team_location: string | null
  start_date: string | null
  message: string
  status: Status
  owner: string | null
  follow_up_on: string | null
  reply_token: string
  source_page: string | null
  last_inbound_at: string | null
  last_outbound_at: string | null
  created_at: string
  updated_at: string
  name: string
  email: string
  phone: string | null
  organisation: string | null
}

const SELECT = `SELECT e.*, c.name, c.email, c.phone, c.organisation FROM enquiries e JOIN contacts c ON c.id = e.contact_id`
const nullIfEmpty = (s: string) => (s ? s : null)

/** Records that an application entered a stage (for time in stage and drop-off reports). */
const stageEntry = (env: Env, enquiryId: number, stage: string, by: string) =>
  env.DB.prepare('INSERT INTO stage_history (enquiry_id, stage, entered_at, by) VALUES (?, ?, ?, ?)').bind(enquiryId, stage, nowIso(), by)
export const enterStage = (env: Env, enquiryId: number, stage: string, by: string) => stageEntry(env, enquiryId, stage, by).run()

/** The applicant's private page: their application, documents, interview times, the offer, withdrawing. */
export const applicantUrl = (env: Env, token: string) => `${env.CRM_URL.replace(/\/$/, '')}/my-application#${token}`

export async function createEnquiry(env: Env, input: NewEnquiry, ctx: ExecutionContext) {
  const db = env.DB
  await db.prepare(
    `INSERT INTO contacts (email, name, phone, organisation) VALUES (?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET name = excluded.name,
       phone = COALESCE(excluded.phone, contacts.phone),
       organisation = COALESCE(excluded.organisation, contacts.organisation),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
  ).bind(input.email, input.name, nullIfEmpty(input.phone), nullIfEmpty(input.organisation)).run()
  const contact = await db.prepare('SELECT id FROM contacts WHERE email = ?').bind(input.email).first<{ id: number }>()
  // File the person under their organisation (Contacts → Companies), unless someone already chose one.
  const org = input.organisation.trim()
  if (org && contact) {
    // The same company under a slightly different name (Acme Ltd, ACME Limited) is matched, not added again.
    try {
      const has = await db.prepare('SELECT company_id FROM contacts WHERE id = ?').bind(contact.id).first<{ company_id: number | null }>()
      if (!has?.company_id) await db.prepare('UPDATE contacts SET company_id = ? WHERE id = ?').bind(await companyFor(env, org), contact.id).run()
    } catch (err) { console.error('company link', err) }
  }
  const token = randomHex(12)
  const temp = `tmp-${token}`
  const now = nowIso()
  const inserted = await db.prepare(
    `INSERT INTO enquiries (ref, job_id, form, details, cv_key, cv_name, cv_size, cv_type, contact_id, enquiry_type, solution, roles, headcount, team_location, start_date, message, reply_token, source_page, last_inbound_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    temp, input.job_id ?? null, input.form, input.details ? JSON.stringify(input.details) : null,
    input.cv?.key ?? null, input.cv?.name ?? null, input.cv?.size ?? null, input.cv?.type ?? null,
    contact!.id, nullIfEmpty(input.enquiry_type), nullIfEmpty(input.solution), nullIfEmpty(input.roles), nullIfEmpty(input.headcount),
    nullIfEmpty(input.team_location), nullIfEmpty(input.start_date), input.message, token, nullIfEmpty(input.source_page), now,
  ).run()
  const id = inserted.meta.last_row_id
  const ref = `${input.form === 'cv' ? 'CV' : 'AVG'}-${1000 + Number(id)}`
  await db.batch([
    db.prepare('UPDATE enquiries SET ref = ?, unread = ? WHERE id = ?').bind(ref, input.quiet ? 0 : 1, id),
    db.prepare(`INSERT INTO messages (enquiry_id, kind, author, from_addr, subject, body) VALUES (?, 'in', ?, ?, ?, ?)`).bind(id, input.name, input.email,
      input.quiet ? `Application added by the team (${clean(input.source, 60) || 'Other'})` : input.form === 'cv' ? 'CV submitted on the website' : 'Website enquiry',
      input.message || (input.form === 'cv' ? 'CV submitted (no note added).' : '')),
  ])

  // Automatic assignment (Settings → Assignment).
  const s = await settings(env)
  const assigned = await autoAssign(env, s, { form: input.form, enquiry_type: input.enquiry_type, solution: input.solution, career: input.details?.['Career field'] })
  if (assigned) {
    await db.prepare('UPDATE enquiries SET owner = ? WHERE id = ?').bind(assigned.owner, id).run()
    await logEvent(env, Number(id), `Assigned to ${assigned.owner} automatically (${assigned.how === 'rule' ? 'assignment rule' : 'taking turns'})`)
    await notify(env, { names: [assigned.owner] }, { kind: 'assigned', title: `${input.name} was assigned to you`, body: `${ref} · ${input.form === 'cv' ? 'CV' : input.enquiry_type || 'Contact form'}`, link: `#/${ref}` })
  }
  let statusLink = ''
  if (input.form === 'cv') {
    const applicantToken = randomHex(16)
    const first = stageByStatus(s, 'new')
    await db.batch([
      db.prepare('UPDATE enquiries SET stage = ?, source = ?, applicant_token = ? WHERE id = ?').bind(first, clean(input.source, 60) || 'Company website', applicantToken, id),
      db.prepare('INSERT INTO stage_history (enquiry_id, stage, entered_at, by) VALUES (?, ?, ?, ?)').bind(id, first, now, input.quiet ? 'Team' : 'Website'),
    ])
    if (s.recruitment.applicantLink) statusLink = applicantUrl(env, applicantToken)
    // The client company hears about it too, if it sees every applicant and asked to (hiring portal → Settings → Email).
    if (input.job_id) ctx.waitUntil(tellEmployer(env, Number(id), 'application'))
    // The person who posted the job hears about each application.
    if (input.job_id) {
      const job = await db.prepare('SELECT title, created_by FROM jobs WHERE id = ?').bind(input.job_id).first<{ title: string; created_by: string | null }>()
      if (job?.created_by && job.created_by !== assigned?.owner) await notify(env, { names: [job.created_by] }, { kind: 'application', title: `New application: ${job.title}`, body: `${input.name} · ${ref}`, link: `#/${ref}` })
    }
  }

  const forMail: EnquiryForMail = { ref, ...input, statusLink }
  const reply = replyAddress(env, token)
  // Emails go out after the visitor already has their answer.
  ctx.waitUntil((async () => {
    if (!input.quiet) {
      const c = confirmation(s, forMail)
      const sent = await sendMail(env, { to: input.email, subject: c.subject, text: c.text, replyTo: reply })
      await logEvent(env, Number(id), sent.status === 'failed' ? `Confirmation email to ${input.email} failed: ${sent.error}` : `Confirmation email sent to ${input.email}`)
    }
    const alert = newEnquiryAlert(env, s, forMail)
    const recipients = new Set(alertRecipients(s, input.form))
    if (assigned && s.assignment.notifyOwner) {
      const owner = await db.prepare('SELECT email, prefs FROM users WHERE name = ? AND active = 1').bind(assigned.owner).first<{ email: string; prefs: string | null }>()
      // Unless they turned "Email me when something is assigned to me" off in My account.
      if (owner && prefsOf(owner).emailAssigned) recipients.add(owner.email)
    }
    if (!input.quiet) for (const to of recipients) await sendMail(env, { to, subject: alert.subject, text: alert.text, replyTo: reply })
    await fireWebhooks(env, 'submission.created', {
      ref, form: input.form, name: input.name, email: input.email, phone: input.phone || null, organisation: input.organisation || null,
      enquiry_type: input.enquiry_type || null, solution: input.solution || null, details: input.details ?? {}, message: input.message || null,
      owner: assigned?.owner ?? null, source_page: input.source_page || null, has_cv: !!input.cv,
    })
  })())
  return ref
}

export async function getEnquiry(env: Env, ref: string) {
  return env.DB.prepare(`${SELECT} WHERE e.ref = ?`).bind(ref).first<EnquiryRow>()
}

export async function getByToken(env: Env, token: string) {
  return env.DB.prepare(`${SELECT} WHERE e.reply_token = ?`).bind(token).first<EnquiryRow>()
}

export async function logEvent(env: Env, enquiryId: number, body: string, author = 'System') {
  await logEvents(env, [{ enquiryId, body }], author)
}
/** Several history lines in one database trip. */
export async function logEvents(env: Env, events: { enquiryId: number; body: string }[], author = 'System') {
  if (!events.length) return
  await env.DB.batch(events.map((x) => env.DB.prepare(`INSERT INTO messages (enquiry_id, kind, author, body) VALUES (?, 'event', ?, ?)`).bind(x.enquiryId, author, x.body)))
}

/** A reply from the team (dashboard or email) to the visitor. */
export async function replyToContact(env: Env, e: EnquiryRow, body: string, author: string, opts: { cc?: string[]; attachments?: MailFile[] } = {}) {
  const mail = teamReply(await settings(env), e.ref, body, e.form)
  const sent = await sendMail(env, { to: e.email, subject: mail.subject, text: mail.text, replyTo: replyAddress(env, e.reply_token), ...(opts.cc?.length ? { cc: opts.cc } : {}), ...(opts.attachments?.length ? { attachments: opts.attachments } : {}) })
  const now = nowIso()
  const newStatus: Status = e.status === 'new' ? 'contacted' : e.status
  // Only a change of status moves the stage; otherwise it stays where it is.
  const stage = e.form === 'cv' && newStatus !== e.status ? stageByStatus(await settings(env), newStatus, e.stage) : null
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO messages (enquiry_id, kind, author, from_addr, to_addr, subject, body, delivery, provider_id) VALUES (?, 'out', ?, ?, ?, ?, ?, ?, ?)`)
      .bind(e.id, author, env.MAIL_FROM, e.email, mail.subject, body.trim(), sent.status, sent.id ?? sent.error ?? null),
    env.DB.prepare('UPDATE enquiries SET last_outbound_at = ?, status = ?, stage = COALESCE(?, stage), updated_at = ? WHERE id = ?').bind(now, newStatus, stage, now, e.id),
  ])
  if (newStatus !== e.status) await logEvent(env, e.id, `Status changed to ${statusLabel(e.form, newStatus)}`, author)
  if (stage && stage !== e.stage) await enterStage(env, e.id, stage, author)
  return sent
}

/** A reply from the visitor, arriving by email. Returns the new message's id. */
export async function recordInbound(env: Env, e: EnquiryRow, from: string, subject: string, body: string, cc: string[] = []) {
  const now = nowIso()
  // A finished enquiry opens again. A finished application stays as decided: "thank you" from someone who was
  // turned down, hired or has withdrawn must not put them back on the shortlist. The team is told, and decides.
  const finished = DONE.includes(e.status)
  const reopen = finished && e.form !== 'cv'
  const status: Status = reopen ? 'in_progress' : e.status
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO messages (enquiry_id, kind, author, from_addr, subject, body, cc) VALUES (?, 'in', ?, ?, ?, ?, ?)`).bind(e.id, e.name, from, subject, body, cc.length ? cc.join(', ') : null),
    // New mail: unread, and back in the Inbox if it was archived or snoozed (spam and trash stay where they are).
    env.DB.prepare(`UPDATE enquiries SET last_inbound_at = ?, status = ?, updated_at = ?, unread = 1, snoozed_until = NULL,
      mail_folder = CASE WHEN mail_folder = 'archive' THEN NULL ELSE mail_folder END WHERE id = ?`).bind(now, status, now, e.id),
  ])
  const messageId = (await env.DB.prepare(`SELECT MAX(id) AS id FROM messages WHERE enquiry_id = ? AND kind = 'in'`).bind(e.id).first<{ id: number }>())?.id ?? 0
  if (reopen) await logEvent(env, e.id, `Reopened (was ${statusLabel(e.form, e.status)}): ${e.name} replied`)
  if (e.owner || (finished && !reopen)) await notify(env, e.owner ? { names: [e.owner] } : { perm: 'jobs.manage' }, { kind: 'reply', title: `${e.name} replied${finished && !reopen ? ` (application ${statusLabel(e.form, e.status).toLowerCase()})` : ''}`, body: `${e.ref} · ${body.slice(0, 120)}`, link: `#/${e.ref}` })
  const alert = replyAlert(env, e.ref, e.name, body)
  for (const to of alertRecipients(await settings(env), e.form)) await sendMail(env, { to, subject: alert.subject, text: alert.text, replyTo: replyAddress(env, e.reply_token) })
  return messageId
}

/** An application that was withdrawn or not successful has no offer left to answer. An accepted offer stays. */
export async function closeOffers(env: Env, enquiryId: number, by: string, lost = false) {
  const r = await env.DB.prepare(`UPDATE offers SET status = 'withdrawn', response_note = ?, updated_at = ? WHERE enquiry_id = ? AND status IN ('selection', 'approval', 'prepared', 'sent')`)
    .bind(lost ? 'The application was not successful' : 'The application was withdrawn', nowIso(), enquiryId).run()
  if (r.meta.changes) await logEvent(env, enquiryId, lost ? 'The open offer was withdrawn: the application is not successful' : 'The open offer was withdrawn with the application', by)
}

/**
 * Change one submission: status, recruitment stage, owner, follow-up date or rating.
 * Each change is written to its thread and the activity log, and connected systems are told.
 */
export const PRIORITIES = ['high', 'urgent']
const PRIORITY_LABEL: Record<string, string> = { '': 'Normal', high: 'High', urgent: 'Urgent' }

export async function updateEnquiry(env: Env, e: EnquiryRow, body: Record<string, unknown>, author: string, ctx?: ExecutionContext) {
  const s = await settings(env)
  const changes: string[] = []
  const delta: Change[] = []
  const sets: string[] = []
  const binds: unknown[] = []
  let status: Status | null = null
  // A recruitment stage (CVs only) also sets the status it belongs to.
  if (typeof body.stage === 'string' && e.form === 'cv' && body.stage !== stageOf(s, e)) {
    const st = s.recruitment.stages.find((x) => x.key === body.stage)
    if (!st) return fail('Unknown stage')
    sets.push('stage = ?'); binds.push(st.key)
    changes.push(`Moved to ${st.label}`)
    delta.push({ field: 'Stage', from: stageLabel(s, stageOf(s, e)), to: st.label })
    if (st.status !== e.status) { status = st.status; sets.push('status = ?'); binds.push(st.status) }
  } else if (typeof body.status === 'string' && body.status !== e.status) {
    if (!(STATUSES as readonly string[]).includes(body.status)) return fail('Unknown status')
    status = body.status as Status
    sets.push('status = ?'); binds.push(status)
    if (e.form === 'cv') {
      const st = stageByStatus(s, status, e.stage)
      sets.push('stage = ?'); binds.push(st)
      changes.push(`Moved to ${stageLabel(s, st)}`)
      delta.push({ field: 'Stage', from: stageLabel(s, stageOf(s, e)), to: stageLabel(s, st) })
    } else {
      changes.push(`Status changed to ${statusLabel(e.form, status)}`)
      delta.push({ field: 'Status', from: statusLabel(e.form, e.status), to: statusLabel(e.form, status) })
    }
  }
  const newOwner = typeof body.owner === 'string' ? clean(body.owner, 60) : null
  if (newOwner !== null && newOwner !== (e.owner ?? '')) {
    sets.push('owner = ?'); binds.push(newOwner || null)
    changes.push(newOwner ? `Assigned to ${newOwner}` : 'Unassigned')
    delta.push({ field: 'Assigned to', from: e.owner, to: newOwner || null })
  }
  if (typeof body.follow_up_on === 'string' && body.follow_up_on !== (e.follow_up_on ?? '')) {
    const d = body.follow_up_on
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return fail('Follow-up date must be YYYY-MM-DD')
    sets.push('follow_up_on = ?'); binds.push(d || null)
    changes.push(d ? `Follow-up set for ${d}` : 'Follow-up cleared')
    delta.push({ field: 'Follow-up date', from: e.follow_up_on, to: d || null })
  }
  if (typeof body.priority === 'string' && (body.priority || null) !== (e.priority ?? null)) {
    const p = body.priority
    if (p && !PRIORITIES.includes(p)) return fail('Priority must be normal, high or urgent')
    sets.push('priority = ?'); binds.push(p || null)
    changes.push(p ? `Priority set to ${PRIORITY_LABEL[p]}` : 'Priority set to normal')
    delta.push({ field: 'Priority', from: PRIORITY_LABEL[e.priority ?? ''] ?? 'Normal', to: PRIORITY_LABEL[p] ?? 'Normal' })
  }
  if (body.rating !== undefined && Number(body.rating || 0) !== (e.rating ?? 0)) {
    const r = Number(body.rating || 0)
    if (!Number.isInteger(r) || r < 0 || r > 5) return fail('Rating must be from 0 to 5')
    sets.push('rating = ?'); binds.push(r || null)
    changes.push(r ? `Rated ${r} of 5` : 'Rating removed')
    delta.push({ field: 'Rating', from: e.rating ? `${e.rating} of 5` : null, to: r ? `${r} of 5` : null })
  }
  if (!sets.length) return json({ ok: true })
  // What goes with the stage follows it, so the team, the employer and the applicant see the same thing.
  // (Added last: newStage below reads its value by position, and these carry none.)
  const moved = e.form === 'cv' && sets.includes('stage = ?')
  const target = status ?? e.status
  // Back in the running: no longer withdrawn, and a later "not successful" is a new decision to tell them about.
  if (moved && target !== 'closed' && e.withdrawn_at) sets.push('withdrawn_at = NULL', 'withdraw_reason = NULL')
  if (moved && !['lost', 'closed'].includes(target) && e.regret_sent_at) sets.push('regret_sent_at = NULL')
  // A new stage answers what the employer asked for, or overtakes it.
  if (moved) sets.push('stage_request = NULL', 'stage_request_by = NULL', 'stage_request_at = NULL')
  sets.push('updated_at = ?'); binds.push(nowIso())
  const newStage = e.form === 'cv' ? (binds[sets.findIndex((x) => x === 'stage = ?')] as string | undefined) : undefined
  // The stage and its history line in one transaction: when two people move the same application at once, the
  // last move is both the stage it is in and the last line of its history.
  await env.DB.batch([
    env.DB.prepare(`UPDATE enquiries SET ${sets.join(', ')} WHERE id = ?`).bind(...binds, e.id),
    ...(newStage ? [stageEntry(env, e.id, newStage, author)] : []),
  ])
  await logEvents(env, changes.map((c) => ({ enquiryId: e.id, body: c })), author)
  if (moved && (target === 'closed' || target === 'lost')) await closeOffers(env, e.id, author, target === 'lost')
  const newSt = s.recruitment.stages.find((x) => x.key === newStage)
  if (moved && newSt && e.stage_request && clientColumn(newSt) === e.stage_request) {
    const told = tellEmployer(env, e.id, 'offer', { request: { stage: e.stage_request, done: true } })
    if (ctx) ctx.waitUntil(told); else await told
  }
  await logActivity(env, author, 'updated', 'submission', e.ref, `${e.ref}: ${changes.join('; ')}`, { changes: delta })
  if (newOwner) await notify(env, { names: [newOwner] }, { kind: 'assigned', title: `${author} assigned ${e.name} to you`, body: `${e.ref} · ${e.form === 'cv' ? 'CV' : e.enquiry_type || 'Contact form'}`, link: `#/${e.ref}` }, author)
  // Tell connected systems (Settings → Integrations → Webhooks).
  const hooks: Promise<void>[] = []
  if (status) hooks.push(fireWebhooks(env, 'submission.status_changed', { ref: e.ref, form: e.form, from: e.status, to: status, by: author }))
  if (newOwner !== null && newOwner !== (e.owner ?? '')) hooks.push(fireWebhooks(env, 'submission.assigned', { ref: e.ref, form: e.form, from: e.owner, to: newOwner || null, by: author }))
  if (hooks.length) { const all = Promise.all(hooks).then(() => undefined); if (ctx) ctx.waitUntil(all); else await all }
  return json({ ok: true })
}
