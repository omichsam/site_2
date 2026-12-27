// Email to employers about their candidates, sent to the addresses they choose in the hiring portal
// (Settings → Email): each person's own address (or another one they give), and the company's
// hiring inbox. Only candidates the company may see are mentioned.
//
// Events: a new application (only for companies that see every applicant), a candidate shared by
// our team, a candidate's reply by email (their answers to questions about the job), an interview
// booked or cancelled by the candidate, their answer to an offer (and our team's to a move to Offer or Hired
// the employer asked for), a candidate who withdraws, and news
// about the company's vacancies (live, sent back for changes, closed, or wording changes decided).
import { companyPlan } from './employer'
import { sendMail } from './mail'
import { settings } from './settings'
import { type Env, isEmail } from './util'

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
export async function tellEmployer(env: Env, enquiryId: number, event: Exclude<MailEvent, 'vacancy'>, extra: { body?: string; when?: string; cv?: boolean; accepted?: boolean; cancelled?: boolean; request?: { stage: string; done: boolean; note?: string } } = {}) {
  try {
    const r = await env.DB.prepare(`SELECT e.ref, e.client_shared_at, ct.name, j.id AS job_id, j.title, c.id AS company_id, c.name AS company, c.portal_access, c.plan, c.plan_until, c.plan_features, c.plan_seats, c.portal_settings
        FROM enquiries e JOIN jobs j ON j.id = e.job_id JOIN contacts ct ON ct.id = e.contact_id JOIN companies c ON c.id = j.client_company_id
        WHERE e.id = ? AND e.form = 'cv'${event === 'withdrawn' ? '' : ' AND e.withdrawn_at IS NULL'}`).bind(enquiryId)
      .first<{ ref: string; client_shared_at: string | null; name: string; job_id: number; title: string; company_id: number; company: string; portal_access: string; plan: string; plan_until: string | null; plan_features: string | null; plan_seats: number | null; portal_settings: string | null }>()
    if (!r) return
    const s = await settings(env)
    const plan = companyPlan(s, r)
    const full = r.portal_access === 'full' && plan.features.fullAccess
    if (!full && !r.client_shared_at) return
    if (event === 'application' && !full) return
    const to = await employerAddresses(env, r.company_id, event, r.portal_settings)
    if (!to.length) return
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
    for (const addr of to) await sendMail(env, { to: addr, subject, text }).catch((err) => console.error('employer mail', err))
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
  const failed: string[] = []
  try {
    const asked = to === 'applied' || to === 'declined'
    if (!job.client_company_id || (!asked && !String(job.created_by ?? '').endsWith('(client)'))) return failed
    const c = await env.DB.prepare('SELECT portal_settings FROM companies WHERE id = ?').bind(job.client_company_id).first<{ portal_settings: string | null }>()
    if (!c) return failed
    const addresses = await employerAddresses(env, job.client_company_id, 'vacancy', c.portal_settings)
    if (!addresses.length) return failed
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
    for (const addr of addresses) {
      const r = await sendMail(env, { to: addr, subject, text }).catch((err) => { console.error('employer vacancy mail', err); return null })
      if (!r || r.status === 'failed') failed.push(addr)
    }
  } catch (err) { console.error('tell employer vacancy', err) }
  return failed
}
