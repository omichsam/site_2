// Creating enquiries, the thread of messages, and replies to the visitor.
import { sendMail } from './mail'
import { alertRecipients, autoAssign, settings } from './settings'
import { confirmation, newEnquiryAlert, replyAlert, teamReply, type EnquiryForMail } from './templates'
import { type Env, DONE, type FormKind, nowIso, randomHex, replyAddress, statusLabel, type Status } from './util'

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
}

export interface EnquiryRow {
  id: number
  ref: string
  form: FormKind
  job_id: number | null
  details: string | null
  cv_key: string | null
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
    db.prepare('UPDATE enquiries SET ref = ? WHERE id = ?').bind(ref, id),
    db.prepare(`INSERT INTO messages (enquiry_id, kind, author, from_addr, subject, body) VALUES (?, 'in', ?, ?, ?, ?)`).bind(id, input.name, input.email, input.form === 'cv' ? 'CV submitted on the website' : 'Website enquiry', input.message || (input.form === 'cv' ? 'CV submitted (no note added).' : '')),
  ])

  // Automatic assignment (Settings → Assignment).
  const s = await settings(env)
  const assigned = await autoAssign(env, s, { form: input.form, enquiry_type: input.enquiry_type, solution: input.solution, career: input.details?.['Career field'] })
  if (assigned) {
    await db.prepare('UPDATE enquiries SET owner = ? WHERE id = ?').bind(assigned.owner, id).run()
    await logEvent(env, Number(id), `Assigned to ${assigned.owner} automatically (${assigned.how === 'rule' ? 'assignment rule' : 'taking turns'})`)
  }

  const forMail: EnquiryForMail = { ref, ...input }
  const reply = replyAddress(env, token)
  // Emails go out after the visitor already has their answer.
  ctx.waitUntil((async () => {
    const c = confirmation(s, forMail)
    const sent = await sendMail(env, { to: input.email, subject: c.subject, text: c.text, replyTo: reply })
    await logEvent(env, Number(id), sent.status === 'failed' ? `Confirmation email to ${input.email} failed: ${sent.error}` : `Confirmation email sent to ${input.email}`)
    const alert = newEnquiryAlert(env, s, forMail)
    const recipients = new Set(alertRecipients(s, input.form))
    if (assigned && s.assignment.notifyOwner) {
      const owner = await db.prepare('SELECT email FROM users WHERE name = ? AND active = 1').bind(assigned.owner).first<{ email: string }>()
      if (owner) recipients.add(owner.email)
    }
    for (const to of recipients) await sendMail(env, { to, subject: alert.subject, text: alert.text, replyTo: reply })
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
  await env.DB.prepare(`INSERT INTO messages (enquiry_id, kind, author, body) VALUES (?, 'event', ?, ?)`).bind(enquiryId, author, body).run()
}

/** A reply from the team (dashboard or email) to the visitor. */
export async function replyToContact(env: Env, e: EnquiryRow, body: string, author: string) {
  const mail = teamReply(await settings(env), e.ref, body, e.form)
  const sent = await sendMail(env, { to: e.email, subject: mail.subject, text: mail.text, replyTo: replyAddress(env, e.reply_token) })
  const now = nowIso()
  const newStatus: Status = e.status === 'new' ? 'contacted' : e.status
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO messages (enquiry_id, kind, author, from_addr, to_addr, subject, body, delivery, provider_id) VALUES (?, 'out', ?, ?, ?, ?, ?, ?, ?)`)
      .bind(e.id, author, env.MAIL_FROM, e.email, mail.subject, body.trim(), sent.status, sent.id ?? sent.error ?? null),
    env.DB.prepare('UPDATE enquiries SET last_outbound_at = ?, status = ?, updated_at = ? WHERE id = ?').bind(now, newStatus, now, e.id),
  ])
  if (newStatus !== e.status) await logEvent(env, e.id, `Status changed to ${statusLabel(e.form, newStatus)}`, author)
  return sent
}

/** A reply from the visitor, arriving by email. */
export async function recordInbound(env: Env, e: EnquiryRow, from: string, subject: string, body: string) {
  const now = nowIso()
  const reopen = DONE.includes(e.status)
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO messages (enquiry_id, kind, author, from_addr, subject, body) VALUES (?, 'in', ?, ?, ?, ?)`).bind(e.id, e.name, from, subject, body),
    env.DB.prepare('UPDATE enquiries SET last_inbound_at = ?, status = ?, updated_at = ? WHERE id = ?').bind(now, reopen ? 'in_progress' : e.status, now, e.id),
  ])
  if (reopen) await logEvent(env, e.id, `Reopened (was ${statusLabel(e.form, e.status)}): ${e.name} replied`)
  const alert = replyAlert(env, e.ref, e.name, body)
  for (const to of alertRecipients(await settings(env), e.form)) await sendMail(env, { to, subject: alert.subject, text: alert.text, replyTo: replyAddress(env, e.reply_token) })
}
