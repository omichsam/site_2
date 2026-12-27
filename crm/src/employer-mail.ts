// Email to employers about their candidates, sent to the addresses they choose in the hiring portal
// (Settings → Email): each person's own address (or another one they give), and the company's
// hiring inbox. Only candidates the company may see are mentioned.
//
// Events: a new application (only for companies that see every applicant), a candidate shared by
// our team, a candidate's reply by email (their answers to questions about the job), and an
// interview booked by the candidate, and news about a vacancy they posted (live, or sent back for changes).
import { companyPlan } from './employer'
import { sendMail } from './mail'
import { settings } from './settings'
import { type Env, isEmail } from './util'

export type MailEvent = 'application' | 'shared' | 'reply' | 'booking' | 'vacancy'
export const MAIL_EVENTS: MailEvent[] = ['application', 'shared', 'reply', 'booking', 'vacancy']
/** What each person gets unless they change it. */
export const PERSON_DEFAULTS: Record<MailEvent, boolean> = { application: false, shared: true, reply: true, booking: true, vacancy: true }
/** What the company's hiring inbox gets unless a manager changes it. */
export const INBOX_DEFAULTS: Record<MailEvent, boolean> = { application: true, shared: true, reply: true, booking: true, vacancy: true }

export interface MailPrefs { to?: string; notify?: Partial<Record<MailEvent, boolean>>; copyMe?: boolean }
export interface CompanySettings {
  about?: string; website?: string; inbox?: string; inboxEvents?: Partial<Record<MailEvent, boolean>>; signature?: string
  /** Hiring reports by email (Settings → Reports), and when each kind was last sent. */
  reports?: { daily: boolean; weekly: boolean; monthly: boolean; recipients: string[]; csv?: boolean }
  reportsSent?: Record<string, string>
}

const parse = <T>(s: string | null | undefined, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback } catch { return fallback } }

/** The addresses that want to hear about this event at a company. */
export async function employerAddresses(env: Env, companyId: number, event: MailEvent, settingsJson: string | null) {
  const to = new Set<string>()
  const people = (await env.DB.prepare(`SELECT email, prefs FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND status = 'active' AND demo = 0`)
    .bind(companyId).all<{ email: string; prefs: string | null }>()).results
  for (const p of people) {
    const m = parse<{ mail?: MailPrefs }>(p.prefs, {}).mail ?? {}
    if (m.notify?.[event] ?? PERSON_DEFAULTS[event]) to.add((m.to && isEmail(m.to) ? m.to : p.email).toLowerCase())
  }
  const cs = parse<CompanySettings>(settingsJson, {})
  if (cs.inbox && isEmail(cs.inbox) && (cs.inboxEvents?.[event] ?? INBOX_DEFAULTS[event])) to.add(cs.inbox.toLowerCase())
  return [...to].slice(0, 40)
}

/** Tells the employer about something that happened to one of their candidates. Never throws. */
export async function tellEmployer(env: Env, enquiryId: number, event: Exclude<MailEvent, 'vacancy'>, extra: { body?: string; when?: string; cv?: boolean } = {}) {
  try {
    const r = await env.DB.prepare(`SELECT e.ref, e.client_shared_at, ct.name, j.title, c.id AS company_id, c.name AS company, c.portal_access, c.plan, c.plan_until, c.plan_features, c.plan_seats, c.portal_settings
        FROM enquiries e JOIN jobs j ON j.id = e.job_id JOIN contacts ct ON ct.id = e.contact_id JOIN companies c ON c.id = j.client_company_id
        WHERE e.id = ? AND e.form = 'cv' AND e.withdrawn_at IS NULL`).bind(enquiryId)
      .first<{ ref: string; client_shared_at: string | null; name: string; title: string; company_id: number; company: string; portal_access: string; plan: string; plan_until: string | null; plan_features: string | null; plan_seats: number | null; portal_settings: string | null }>()
    if (!r) return
    const s = await settings(env)
    const plan = companyPlan(s, r)
    const full = r.portal_access === 'full' && plan.features.fullAccess
    if (!full && !r.client_shared_at) return
    if (event === 'application' && !full) return
    const to = await employerAddresses(env, r.company_id, event, r.portal_settings)
    if (!to.length) return
    const base = env.CRM_URL.replace(/\/$/, '')
    const link = `${base}/client#candidates/${r.ref}`
    const quote = extra.body && plan.features.messages ? `\n\n${r.name} wrote:\n\n${extra.body.trim().slice(0, 4000).split('\n').map((l) => `> ${l}`).join('\n')}` : ''
    const mail: Record<Exclude<MailEvent, 'vacancy'>, [string, string]> = {
      application: [`New application for ${r.title}: ${r.name}`, `${r.name} has applied for ${r.title}.`],
      shared: [`New candidate for ${r.title}: ${r.name}`, `${s.senderName} has shared ${r.name} with you for ${r.title}${extra.cv ? ', with their CV' : ''}.`],
      reply: [`${r.name} replied about ${r.title}`, `${r.name} has replied by email about ${r.title}.${quote}`],
      booking: [`Interview booked: ${r.name} for ${r.title}`, `${r.name} has booked an interview for ${r.title}${extra.when ? ` on ${extra.when}` : ''}.`],
    }
    const [subject, lead] = mail[event]
    const text = `${lead}\n\nOpen the candidate in your hiring portal:\n${link}\n\n—\nYou get these emails because of your settings in the ${s.senderName} hiring portal. Change them under Settings → Email: ${base}/client#settings/email`
    for (const addr of to) await sendMail(env, { to: addr, subject, text }).catch((err) => console.error('employer mail', err))
  } catch (err) { console.error('tell employer', err) }
}

/**
 * Tells the employer what happened to a vacancy they posted in their portal: it is live, or our team sent it
 * back for changes (with the reason). Only vacancies an employer posted; never throws. Returns the addresses
 * the email could not be sent to, so whoever changed the vacancy can be told.
 */
export async function tellEmployerVacancy(env: Env, job: { id: number; title: string; client_company_id?: number | null; created_by: string | null }, to: 'open' | 'draft', note = ''): Promise<string[]> {
  const failed: string[] = []
  try {
    if (!job.client_company_id || !String(job.created_by ?? '').endsWith('(client)')) return failed
    const c = await env.DB.prepare('SELECT portal_settings FROM companies WHERE id = ?').bind(job.client_company_id).first<{ portal_settings: string | null }>()
    if (!c) return failed
    const addresses = await employerAddresses(env, job.client_company_id, 'vacancy', c.portal_settings)
    if (!addresses.length) return failed
    const s = await settings(env)
    const base = env.CRM_URL.replace(/\/$/, '')
    const link = `${base}/client#jobs/${job.id}`
    const [subject, lead] = to === 'open'
      ? [`Your vacancy is live: ${job.title}`, `${s.senderName} has reviewed ${job.title} and published it. Applications can start coming in now.`]
      : [`Changes needed: ${job.title}`, `${s.senderName} has reviewed ${job.title} and sent it back for a few changes before it goes live.${note ? `\n\nWhat to change: ${note}` : ''}`]
    const text = `${lead}\n\nOpen it in your hiring portal:\n${link}\n\n—\nYou get these emails because of your settings in the ${s.senderName} hiring portal. Change them under Settings → Email: ${base}/client#settings/email`
    for (const addr of addresses) {
      const r = await sendMail(env, { to: addr, subject, text }).catch((err) => { console.error('employer vacancy mail', err); return null })
      if (!r || r.status === 'failed') failed.push(addr)
    }
  } catch (err) { console.error('tell employer vacancy', err) }
  return failed
}
