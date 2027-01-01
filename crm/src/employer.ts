// The employer portal's recruiting tools: /api/p/client/… for people at an approved client company.
//
// What they see depends on the company's access (Companies → company → Client portal):
//  - 'shortlist' (default): only candidates the team has shared, without contact details unless
//    the CV is shared;
//  - 'full': every applicant on the company's vacancies, with contact details and CVs.
// Managers move candidates through the pipeline, add notes and ratings, propose interview times (the candidate picks
// one in their applicant account), post vacancies (they wait for the team's review) and invite
// colleagues. Viewers look only.
//
// One stage per application: the employer's columns (CLIENT_STAGES) are a view of our recruitment stage,
// and a manager's move changes that stage (recorded as theirs in its history). enquiries.client_stage is
// no longer read or written; it holds what employers chose before the stages were joined.
import { logActivity } from './activity'
import { tellEmployer } from './employer-mail'
import { openBlob } from './blobs'
import { getEnquiry, logEvent, logEvents, replyToContact, stageOf, updateEnquiry, type EnquiryRow } from './enquiries'
import { sendMail } from './mail'
import { INBOX_DEFAULTS, MAIL_EVENTS, type CompanySettings, type MailPrefs } from './employer-mail'
import { notify } from './notify'
import { imageData, meSettings, servePicture, type Account } from './portals'
import { aiError, aiFor } from './ai'
import { extractJob } from './assist'
import { draftReply } from './reply-draft'
import { isTone } from './reply-rules'
import { planInterviews, readPlan } from './ats'
import { dueReports, readSchedule } from './scheduling'
import { JOB_LABELS, nextRef, readJob, slugify } from './recruitment'
import { companyPolicy, employerPolicy, hiddenSettings, PLAN_FEATURES, settings, type EmployerPlan, type EmployerPortal, type PlanFeature, type Settings } from './settings'
import { type Env, clean, fail, isEmail, json, nowIso, overLimit, randomHex } from './util'

export const CLIENT_STAGES: [string, string][] = [
  ['new', 'New applicants'], ['shortlisted', 'Shortlisted'], ['interview', 'Interview'], ['offer', 'Offer'], ['hired', 'Hired'], ['declined', 'Not successful'],
]
const STAGE_LABEL = Object.fromEntries(CLIENT_STAGES)
const JOB_STATUS: Record<string, string> = { draft: 'Returned for changes', pending: 'Waiting for review', approved: 'Approved, going live soon', open: 'Live', paused: 'Paused', closed: 'Closed' }
const parse = <T>(s: string | null | undefined, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback } catch { return fallback } }
const crm = (env: Env) => env.CRM_URL.replace(/\/$/, '')
// Dates and times are Nairobi's, as everywhere else in the portal.
const nairobi = () => new Date(Date.now() + 3 * 3600e3).toISOString()
const today = () => nairobi().slice(0, 10)

interface Company { id: number; name: string; portal_access: string; plan: string; plan_until: string | null; plan_features: string | null; plan_seats: number | null; logo_at?: string | null; portal_settings?: string | null; portal_policy?: string | null }
interface Ctx { env: Env; s: Settings; a: Account; company: Company; who: string; full: boolean; manager: boolean; plan: Plan; policy: EmployerPortal }
type Features = Record<PlanFeature, boolean>
interface Plan { key: string; name: string; until: string | null; expired: boolean; features: Features; seats: number; free: EmployerPlan }

/**
 * The tools a company has: its plan (the free one once the paid period ends), with any per-company
 * switches the team set on top.
 */
export function companyPlan(s: Settings, co: Pick<Company, 'plan' | 'plan_until' | 'plan_features' | 'plan_seats'>): Plan {
  const plans = s.employerPlans.length ? s.employerPlans : [{ key: 'starter', name: 'Starter', price: '', seats: 1, features: {} as Features }]
  const free = plans[0]
  const chosen = plans.find((p) => p.key === co.plan) ?? free
  const expired = chosen !== free && !!co.plan_until && co.plan_until < today()
  const base = expired ? free : chosen
  const extra = expired ? {} : parse<Partial<Features>>(co.plan_features, {})
  const features = Object.fromEntries(Object.keys(PLAN_FEATURES).map((k) => [k, typeof extra[k as PlanFeature] === 'boolean' ? !!extra[k as PlanFeature] : !!base.features?.[k as PlanFeature]])) as Features
  return { key: chosen.key, name: chosen.name, until: co.plan_until, expired, features, seats: (!expired && co.plan_seats) || base.seats || 1, free }
}
/** The company's own portal settings, with defaults. */
export function companySettings(co: Pick<Company, 'portal_settings'>) {
  const cs = parse<CompanySettings>(co.portal_settings ?? null, {})
  return { about: cs.about ?? '', website: cs.website ?? '', inbox: cs.inbox ?? '', signature: cs.signature ?? '', inboxEvents: Object.fromEntries(MAIL_EVENTS.map((k) => [k, cs.inboxEvents?.[k] ?? INBOX_DEFAULTS[k]])),
    reports: { daily: false, weekly: false, monthly: false, recipients: [] as string[], csv: false, ...(cs.reports ?? {}) } }
}
/**
 * Saves a company's portal settings from a request body: logo, about, website, hiring inbox and its
 * alerts, signature and hiring reports. Only the keys present change. Used by the employer portal
 * and by the team (Settings → Portals). Returns an error message, or null once saved.
 */
export async function saveCompanySettings(env: Env, company: Pick<Company, 'id' | 'portal_settings'>, b: Record<string, unknown>, by: { name: string; team: boolean }): Promise<string | null> {
  const cs = companySettings(company)
  const before = structuredClone(cs)
  if ('logo' in b) {
    const d = imageData(b.logo, 260_000)
    if (d === false) return 'Choose a JPG, PNG or WebP logo.'
    await env.DB.prepare('UPDATE companies SET logo = ?, logo_at = ? WHERE id = ?').bind(d, d ? nowIso() : null, company.id).run()
  }
  if ('about' in b) cs.about = clean(b.about, 1000, true)
  if ('website' in b) {
    const w = clean(b.website, 200)
    if (w && !/^(https?:\/\/)?[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(w)) return 'Enter a valid website, such as company.com.'
    cs.website = w
  }
  if ('inbox' in b) {
    const m = clean(b.inbox, 254).toLowerCase()
    if (m && !isEmail(m)) return 'Enter a valid email address for the hiring inbox, or leave it empty.'
    cs.inbox = m
  }
  if (b.inboxEvents && typeof b.inboxEvents === 'object') {
    const ev = b.inboxEvents as Record<string, unknown>
    cs.inboxEvents = Object.fromEntries(MAIL_EVENTS.map((k) => [k, typeof ev[k] === 'boolean' ? ev[k] : (cs.inboxEvents?.[k] ?? INBOX_DEFAULTS[k])]))
  }
  if ('signature' in b) cs.signature = clean(b.signature, 500, true)
  if ('reports' in b) {
    const r = readSchedule(b.reports, 10)
    if (typeof r === 'string') return r
    cs.reports = { ...r, csv: !!(b.reports as Record<string, unknown>)?.csv }
  }
  const keep = parse<CompanySettings>(company.portal_settings ?? null, {})
  // Who changed what, for the control centre: only the parts that are different now.
  const mark = { by: by.name, at: nowIso(), team: by.team }
  const changed = Object.fromEntries([...(Object.keys(cs) as (keyof typeof cs)[]).filter((k) => JSON.stringify(cs[k]) !== JSON.stringify(before[k])), ...('logo' in b ? ['logo'] : [])].map((k) => [k, mark]))
  await env.DB.prepare(`UPDATE companies SET portal_settings = ?, portal_changes = json_patch(COALESCE(portal_changes, '{}'), ?) WHERE id = ?`)
    .bind(JSON.stringify({ ...cs, reportsSent: keep.reportsSent }), JSON.stringify(changed), company.id).run()
  company.portal_settings = JSON.stringify(cs)
  return null
}
const UPGRADE = (c: Ctx, what: string) => fail(`${what} isn’t part of your ${c.plan.expired ? c.plan.free.name : c.plan.name} plan. Contact ${c.s.senderName} at ${c.s.senderEmail} to add it.`, 402)

type CandRow = EnquiryRow & {
  stage_at: string | null; client_shared_at: string | null; client_cv: number; has_cv: number
  job_title: string; c_location: string | null; c_education: string | null; c_experience: string | null; c_skills: string | null; c_summary: string | null; phone: string | null
  note_n: number; note_avg: number | null; iv_booked: string | null; iv_offered: string | null
}

/** The employer's column for one of our stages: Applied and Screening are New applicants, Interview and Assessment are
 *  Interview, and so on. Stages are set in Settings, so this goes by each one's status, then its name. */
export function clientColumn(st: { key: string; label: string; status: string }): string {
  if (st.status === 'new' || st.status === 'contacted') return 'new'
  if (st.status === 'won') return 'hired'
  if (st.status === 'lost' || st.status === 'closed') return 'declined'
  const words = `${st.key} ${st.label}`.toLowerCase()
  return /offer/.test(words) ? 'offer' : /interview|assess/.test(words) ? 'interview' : 'shortlisted'
}
const lit = (v: string) => `'${v.replace(/'/g, "''")}'`
/** The employer's stage of an application, in SQL: the column of our stage (older rows: of their status), and at
 *  least Shortlisted once we shared the candidate, as before. */
function stageSql(s: Settings) {
  const byKey = CLIENT_STAGES.map(([col]) => {
    const keys = s.recruitment.stages.filter((st) => clientColumn(st) === col).map((st) => lit(st.key))
    return keys.length ? `WHEN e.stage IN (${keys.join(', ')}) THEN '${col}'` : ''
  }).filter(Boolean).join(' ')
  const working = s.recruitment.stages.find((st) => st.status === 'in_progress')
  const base = `CASE ${byKey} WHEN e.status = 'won' THEN 'hired' WHEN e.status IN ('lost', 'closed') THEN 'declined' WHEN e.status = 'in_progress' THEN '${working ? clientColumn(working) : 'shortlisted'}' ELSE 'new' END`
  return `(CASE WHEN (${base}) = 'new' AND e.client_shared_at IS NOT NULL THEN 'shortlisted' ELSE (${base}) END)`
}
/** The same in code, for one application. */
function columnOf(s: Settings, e: { form: string; stage?: string | null; status: EnquiryRow['status']; client_shared_at?: string | null }) {
  const st = s.recruitment.stages.find((x) => x.key === stageOf(s, e))
  const col = st ? clientColumn(st) : 'new'
  return col === 'new' && e.client_shared_at ? 'shortlisted' : col
}
/** Our stage for an employer's column: the first of ours in it. */
function stageForColumn(s: Settings, col: string) {
  return s.recruitment.stages.find((st) => (col === 'new' ? st.status === 'new' : clientColumn(st) === col))?.key ?? null
}
/** Applicants see Offer and Hired at once, so an employer asks for them and our team makes the move. */
const ASK_FIRST = ['offer', 'hired']
/** A manager's move: changes the application's one stage, unless it is already in that column. Offer and Hired
 *  become a request to our team, and the stage stays. */
async function moveToColumn(c: Ctx, e: EnquiryRow, col: string): Promise<'moved' | 'asked' | false> {
  if (columnOf(c.s, e) === col) return false
  const key = stageForColumn(c.s, col)
  if (!key) return false
  if (ASK_FIRST.includes(col)) {
    if (e.stage_request === col) return false
    // Only while it is still at the stage the employer saw: our team may be moving it at this moment.
    const r = await c.env.DB.prepare('UPDATE enquiries SET stage_request = ?, stage_request_by = ?, stage_request_at = ? WHERE id = ? AND stage IS ? AND status = ?')
      .bind(col, c.who, nowIso(), e.id, e.stage, e.status).run()
    return r.meta.changes ? 'asked' : false
  }
  const r = await updateEnquiry(c.env, e, { stage: key }, c.who)
  return !(r instanceof Response) || r.ok ? 'moved' : false
}
/** What the employer asked for on an application, for our team's screens: the column's name and our stage for it. */
export function stageRequest(s: Settings, e: EnquiryRow) {
  if (!e.stage_request || e.withdrawn_at) return null
  return { stage: e.stage_request, label: STAGE_LABEL[e.stage_request] ?? e.stage_request, to: stageForColumn(s, e.stage_request), by: e.stage_request_by, at: e.stage_request_at }
}
/** Our team declines what the employer asked for: the stage stays, and the employer is emailed. (To agree, move the candidate.) */
export async function declineStageRequest(env: Env, e: EnquiryRow, b: Record<string, unknown>, by: string, ctx: ExecutionContext) {
  const note = clean(b.note, 1000, true)
  const r = await env.DB.prepare('UPDATE enquiries SET stage_request = NULL, stage_request_by = NULL, stage_request_at = NULL WHERE id = ? AND stage_request IS NOT NULL AND stage_request_at = ?')
    .bind(e.id, String(b.at ?? '')).run()
  if (!r.meta.changes || !e.stage_request) return fail('This request has changed or was already answered. Open the application again.', 409)
  await logEvent(env, e.id, `Declined the employer’s request to move the candidate to “${STAGE_LABEL[e.stage_request] ?? e.stage_request}”${note ? `: ${note}` : ''}`, by)
  await logActivity(env, by, 'updated', 'submission', e.ref, `${e.ref}: declined the employer’s request for ${STAGE_LABEL[e.stage_request] ?? e.stage_request}`)
  ctx.waitUntil(tellEmployer(env, e.id, 'offer', { request: { stage: e.stage_request, done: false, note } }))
  return json({ ok: true })
}
/** When the application last changed stage (ours, which is now theirs too). */
const STAGE_AT = '(SELECT MAX(h.entered_at) FROM stage_history h WHERE h.enquiry_id = e.id)'
const FROM = `FROM enquiries e JOIN jobs j ON j.id = e.job_id JOIN contacts ct ON ct.id = e.contact_id LEFT JOIN candidates cd ON cd.contact_id = e.contact_id`

/** Which applications to list. Lists are paged on the server, so a vacancy can have thousands. */
export interface CandFilter { ref?: string; refs?: string[]; job?: number; stage?: string; q?: string; unreviewed?: boolean; sort?: string; limit?: number; offset?: number }
const SORT: Record<string, string> = {
  recent: `COALESCE(${STAGE_AT}, e.client_shared_at, e.created_at) DESC, e.id DESC`,
  applied: 'e.created_at DESC, e.id DESC',
  oldest: 'e.created_at ASC, e.id ASC',
  rating: 'note_avg IS NULL, note_avg DESC, e.created_at DESC',
  name: 'ct.name COLLATE NOCASE ASC, e.id ASC',
}

/** Our team put it in spam or trash: the employer doesn't see it. */
export const NOT_JUNK = `COALESCE(e.mail_folder, '') NOT IN ('spam', 'trash')`
/** Withdrawn by the applicant, or put at Withdrawn by our team: either way the employer no longer sees them. */
export const GONE = `e.withdrawn_at IS NULL AND COALESCE(e.stage, '') <> 'withdrawn'`
/** The WHERE clause for the applications this company may see, narrowed by the filter. */
function scope(c: Ctx, f: CandFilter = {}) {
  const w = ['j.client_company_id = ?', `e.form = 'cv'`, GONE, NOT_JUNK]
  const b: (string | number)[] = [c.company.id]
  if (!c.full) w.push('e.client_shared_at IS NOT NULL')
  if (f.ref) { w.push('e.ref = ?'); b.push(f.ref) }
  if (f.refs?.length) { w.push(`e.ref IN (${f.refs.map(() => '?').join(',')})`); b.push(...f.refs) }
  if (f.job) { w.push('e.job_id = ?'); b.push(f.job) }
  if (f.stage) { w.push(`${stageSql(c.s)} = ?`); b.push(f.stage) }
  if (f.unreviewed) w.push('NOT EXISTS (SELECT 1 FROM client_notes n WHERE n.enquiry_id = e.id)')
  const q = (f.q ?? '').trim().slice(0, 80)
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`
    const cols = ['ct.name', 'e.ref', 'j.title', 'cd.skills', 'cd.location', 'cd.education', ...(c.full ? ['ct.email'] : [])]
    w.push(`(${cols.map((x) => `${x} LIKE ? ESCAPE '\\'`).join(' OR ')})`)
    b.push(...cols.map(() => like))
  }
  return { where: w.join(' AND '), binds: b }
}

/** A page of the applications this company may see. */
async function candidates(c: Ctx, f: CandFilter = {}) {
  const { where, binds } = scope(c, f)
  const t = today()
  const limit = Math.min(Math.max(Math.trunc(f.limit ?? 50), 1), 200)
  const rows = (await c.env.DB.prepare(`SELECT e.*, ct.name, ct.email, ct.phone, e.cv_key IS NOT NULL AS has_cv, j.title AS job_title, ${STAGE_AT} AS stage_at,
      cd.location AS c_location, cd.education AS c_education, cd.experience AS c_experience, cd.skills AS c_skills, cd.summary AS c_summary,
      (SELECT COUNT(*) FROM client_notes n WHERE n.enquiry_id = e.id) AS note_n,
      (SELECT AVG(n.rating) FROM client_notes n WHERE n.enquiry_id = e.id) AS note_avg,
      (SELECT s.starts_on || ' ' || s.starts_at FROM interview_slots s WHERE s.enquiry_id = e.id AND s.starts_on >= ? ORDER BY s.starts_on, s.starts_at LIMIT 1) AS iv_booked,
      (SELECT MIN(s.starts_on || ' ' || s.starts_at) FROM slot_invites i JOIN interview_slots s ON s.batch = i.batch WHERE i.enquiry_id = e.id AND s.starts_on >= ?) AS iv_offered
    ${FROM} WHERE ${where} ORDER BY ${SORT[f.sort ?? ''] ?? SORT.recent} LIMIT ? OFFSET ?`)
    .bind(t, t, ...binds, limit, Math.max(0, Math.trunc(f.offset ?? 0))).all<CandRow>()).results
  return rows.map((r) => {
    const d = parse<Record<string, string>>(r.details, {})
    const contact = c.full || r.client_cv
    const iv = r.iv_booked || r.iv_offered
    return {
      id: r.id, ref: r.ref, name: r.name, jobId: r.job_id, job: r.job_title, stage: columnOf(c.s, r), stageAt: r.stage_at, applied: r.created_at, shared: r.client_shared_at,
      location: r.c_location || d['Location'] || '', experience: r.c_experience || d['Years of experience'] || '', education: r.c_education || d['Highest qualification'] || '',
      skills: r.c_skills || '', summary: r.c_summary || '', notice: d['Notice period'] || '', salary: d['Salary expectation'] || '',
      email: contact ? r.email : null, phone: contact ? r.phone || d['Phone'] || null : null, cv: !!r.has_cv && (c.full || !!r.client_cv) && c.plan.features.cvDownload,
      asked: r.stage_request ? { stage: r.stage_request, at: r.stage_request_at } : null,
      notes: r.note_n ?? 0, rating: r.note_avg ? Math.round(r.note_avg * 10) / 10 : null,
      interview: iv ? { date: iv.slice(0, 10), time: iv.slice(11), booked: !!r.iv_booked } : null,
    }
  })
}
type Cand = Awaited<ReturnType<typeof candidates>>[number]

/** How many applications match, by stage (the filter's own stage is ignored). */
async function stageCounts(c: Ctx, f: CandFilter = {}) {
  const { where, binds } = scope(c, { ...f, stage: undefined })
  const rows = (await c.env.DB.prepare(`SELECT ${stageSql(c.s)} AS st, COUNT(*) AS n ${FROM} WHERE ${where} GROUP BY st`).bind(...binds).all<{ st: string; n: number }>()).results
  return Object.fromEntries(CLIENT_STAGES.map(([k]) => [k, rows.find((r) => r.st === k)?.n ?? 0])) as Record<string, number>
}

/** Reads a list filter from the query string. */
function filterOf(url: URL): CandFilter {
  const p = url.searchParams
  const stage = p.get('stage') ?? ''
  return {
    job: Number(p.get('job')) || undefined, stage: STAGE_LABEL[stage] ? stage : undefined, q: p.get('q') ?? undefined, sort: p.get('sort') ?? undefined,
    unreviewed: p.get('unreviewed') === '1', limit: Number(p.get('limit')) || 50, offset: Number(p.get('offset')) || 0,
  }
}

async function dashboard(c: Ctx) {
  const { env, s, a, company } = c
  const jobs = (await env.DB.prepare(`SELECT id, ref, slug, title, field, department, location, work_mode, employment_type, salary, openings, summary, description, responsibilities, qualifications, skills, benefits,
      education, experience, competencies, certifications, reporting_line, apply_method, apply_url, apply_email, apply_cv, apply_forward, apply_hook,
      status, published_at, closing_date, created_at, created_by, pending_changes, pending_changes_at FROM jobs WHERE client_company_id = ? ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'pending' THEN 1 WHEN 'draft' THEN 2 WHEN 'paused' THEN 3 ELSE 4 END, created_at DESC LIMIT 200`)
    .bind(company.id).all<Record<string, string | number | null>>()).results
  const totals = (await env.DB.prepare(`SELECT e.job_id, COUNT(*) AS n FROM enquiries e JOIN jobs j ON j.id = e.job_id WHERE j.client_company_id = ? AND e.form = 'cv' AND ${GONE}
      AND COALESCE(e.mail_folder, '') NOT IN ('spam', 'trash') GROUP BY e.job_id`).bind(company.id).all<{ job_id: number; n: number }>()).results
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString()
  const { where, binds } = scope(c)
  // Every figure is counted in the database, so it stays right however many people apply.
  const grid = (await env.DB.prepare(`SELECT e.job_id, ${stageSql(s)} AS st, COUNT(*) AS n, SUM(e.created_at >= ?) AS wk ${FROM} WHERE ${where} GROUP BY e.job_id, st`)
    .bind(weekAgo, ...binds).all<{ job_id: number; st: string; n: number; wk: number }>()).results
  const byStage = Object.fromEntries(CLIENT_STAGES.map(([k]) => [k, grid.filter((g) => g.st === k).reduce((n, g) => n + g.n, 0)])) as Record<string, number>
  const unreviewed = (await env.DB.prepare(`SELECT COUNT(*) AS n ${FROM} WHERE ${scope(c, { stage: 'shortlisted', unreviewed: true }).where}`)
    .bind(...scope(c, { stage: 'shortlisted', unreviewed: true }).binds).first<{ n: number }>())?.n ?? 0
  const now = Date.now()
  const weekly = (await env.DB.prepare(`SELECT CAST((julianday(?) - julianday(e.created_at)) / 7 AS INTEGER) AS wk, COUNT(*) AS n ${FROM} WHERE ${where} AND e.created_at >= ? GROUP BY wk`)
    .bind(new Date(now).toISOString(), ...binds, new Date(now - 56 * 864e5).toISOString()).all<{ wk: number; n: number }>()).results
  const hires = await env.DB.prepare(`SELECT COUNT(*) AS n, AVG(julianday(${STAGE_AT}) - julianday(e.created_at)) AS days ${FROM} WHERE ${where} AND ${stageSql(s)} = 'hired'`)
    .bind(...binds).first<{ n: number; days: number | null }>()
  const review = await candidates(c, { stage: 'shortlisted', unreviewed: true, limit: 6 })
  const fresh = c.full ? await candidates(c, { stage: 'new', sort: 'applied', limit: 6 }) : []
  const team = (await env.DB.prepare(`SELECT id, name, email, client_role, status, last_seen_at, photo_at, job_title FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND demo = 0 ORDER BY status, name`)
    .bind(company.id).all<{ id: number; name: string | null; email: string; client_role: string; status: string; last_seen_at: string | null; photo_at: string | null; job_title: string | null }>()).results
  // Booked interviews, and times offered that the candidate hasn't picked from yet (only for candidates this company sees).
  const slots = (await env.DB.prepare(`SELECT s.id, s.job_id, j.title AS job, s.format, s.location, s.meeting_link, s.lead, s.starts_on, s.starts_at, s.minutes, s.enquiry_id,
        (SELECT COUNT(*) FROM interview_slots o WHERE o.batch = s.batch AND o.enquiry_id IS NOT NULL) >= (SELECT COUNT(*) FROM slot_invites i WHERE i.batch = s.batch) AS taken,
        (SELECT COUNT(*) FROM slot_invites i WHERE i.batch = s.batch) AS invited, e.ref AS c_ref, ct.name AS c_name
      FROM interview_slots s JOIN enquiries e ON e.id = COALESCE(s.enquiry_id, (SELECT i.enquiry_id FROM slot_invites i WHERE i.batch = s.batch LIMIT 1))
        JOIN jobs j ON j.id = e.job_id JOIN contacts ct ON ct.id = e.contact_id LEFT JOIN candidates cd ON cd.contact_id = e.contact_id
      WHERE ${where} AND s.starts_on >= ? ORDER BY s.starts_on, s.starts_at LIMIT 300`)
    .bind(...binds, new Date(now - 14 * 864e5).toISOString().slice(0, 10))
    .all<{ id: number; job_id: number; job: string; format: string | null; location: string | null; meeting_link: string | null; lead: string | null; starts_on: string; starts_at: string; minutes: number; enquiry_id: number | null; taken: number; invited: number; c_ref: string; c_name: string }>()).results
  const interviews = slots.filter((sl) => sl.enquiry_id || !sl.taken).map((sl) => ({
    id: sl.id, job: sl.job, jobId: sl.job_id, date: sl.starts_on, time: sl.starts_at, minutes: sl.minutes, format: sl.format, location: sl.location, link: sl.meeting_link, lead: sl.lead,
    booked: !!sl.enquiry_id, candidate: { ref: sl.c_ref, name: sl.c_name }, invited: !sl.enquiry_id && sl.invited > 1 ? sl.invited : 0,
  }))
  const chosen = s.employerPlans.find((p) => p.key === c.plan.key)
  return {
    company: {
      name: company.name, access: c.full ? 'full' : 'shortlist', logo: company.logo_at ? `/api/p/client/logo?v=${Date.parse(company.logo_at)}` : null,
      settings: companySettings(company),
    },
    plan: {
      key: c.plan.key, name: c.plan.name, until: c.plan.until, expired: c.plan.expired, free: c.plan.free.name, features: c.plan.features, seats: c.plan.seats, price: chosen?.price || '',
      // A custom agreement: the team switched tools or places on or off for this company alone.
      custom: !c.plan.expired && (!!company.plan_seats || Object.keys(parse<Record<string, boolean>>(company.plan_features, {})).length > 0),
    },
    plans: s.employerPlans.map((p) => ({ key: p.key, name: p.name, price: p.price || '', seats: p.seats, features: p.features })),
    agency: s.senderName, contactEmail: s.senderEmail, policy: c.policy, hiddenSettings: hiddenSettings(c.policy),
    me: { name: a.name, email: a.email, role: c.manager ? 'manager' : 'viewer', ...meSettings(a) },
    stages: CLIENT_STAGES.filter(([k]) => c.full || k !== 'new').map(([key, label]) => ({ key, label })),
    jobs: jobs.map((j) => ({
      id: j.id, ref: j.ref, slug: j.slug, title: j.title, field: j.field, location: j.location, workMode: j.work_mode, type: j.employment_type, salary: j.salary, openings: j.openings,
      summary: j.summary, description: j.description, responsibilities: j.responsibilities, qualifications: j.qualifications, skills: j.skills, benefits: j.benefits,
      department: j.department, education: j.education, experience: j.experience, competencies: j.competencies, certifications: j.certifications, reportingLine: j.reporting_line,
      applyMethod: j.apply_method || 'portal', applyUrl: j.apply_url, applyEmail: j.apply_email, applyCv: j.apply_cv || 'upload', applyForward: j.apply_forward, applyHook: j.apply_hook,
      status: j.status, statusLabel: j.status === 'open' && j.closing_date && String(j.closing_date) < today() ? 'Closing date passed' : JOB_STATUS[String(j.status)] ?? String(j.status), published: j.published_at, closing: j.closing_date, created: j.created_at,
      byClient: String(j.created_by ?? '').endsWith('(client)'), editable: editableJob(j),
      // A live vacancy's wording changes waiting for our team: { field: new value } (camelCase), and when.
      pendingChanges: pendingOf(j), pendingSince: j.pending_changes ? j.pending_changes_at : null,
      applications: totals.find((t) => t.job_id === j.id)?.n ?? 0,
      visible: grid.filter((g) => g.job_id === j.id).reduce((n, g) => n + g.n, 0),
      week: grid.filter((g) => g.job_id === j.id).reduce((n, g) => n + (g.wk || 0), 0),
      byStage: Object.fromEntries(CLIENT_STAGES.map(([k]) => [k, grid.find((g) => g.job_id === j.id && g.st === k)?.n ?? 0])),
    })),
    counts: { byStage, total: Object.values(byStage).reduce((n, v) => n + v, 0), week: grid.reduce((n, g) => n + (g.wk || 0), 0), unreviewed },
    attention: { review, fresh },
    weekly: [...Array(8)].map((_, i) => weekly.find((w) => w.wk === 7 - i)?.n ?? 0),
    hires: { n: hires?.n ?? 0, days: hires?.days == null ? null : Math.round(hires.days) },
    interviews,
    drafts: (await env.DB.prepare('SELECT id, author, title, data, updated_at FROM client_job_drafts WHERE company_id = ? ORDER BY updated_at DESC LIMIT 50').bind(company.id)
      .all<{ id: number; author: string; title: string | null; data: string; updated_at: string }>()).results.map((d) => ({ id: d.id, author: d.author, title: d.title, at: d.updated_at, data: parse<Record<string, string>>(d.data, {}) })),
    workModes: s.recruitment.workModes ?? [], employmentTypes: s.recruitment.employmentTypes ?? [], aiAssist: !!s.recruitment.aiAssist,
    /** The service that drafts messages for this person, when they may ask for it. */
    draftBy: draftsOn(c) ? (await aiFor(env, s, 'reply'))?.sentTo ?? null : null,
    team: team.map((t) => ({ id: t.id, name: t.name, email: t.email, role: t.client_role, status: t.status, lastSeen: t.last_seen_at, me: t.id === a.id, title: t.job_title, photo: t.photo_at ? `/api/p/photo/${t.id}?v=${Date.parse(t.photo_at)}` : null })),
    fields: (await env.DB.prepare(`SELECT DISTINCT field FROM jobs WHERE field IS NOT NULL AND field <> '' ORDER BY field LIMIT 60`).all<{ field: string }>()).results.map((r) => r.field),
    password: { set: !!a.password_hash, at: a.password_set_at, username: a.username },
  }
}

/** Candidates as a spreadsheet (CSV), up to 5,000 rows. */
async function exportCsv(c: Ctx, f: CandFilter) {
  const rows: Cand[] = []
  for (let offset = 0; offset < 5000; offset += 200) {
    const page = await candidates(c, { ...f, limit: 200, offset })
    rows.push(...page)
    if (page.length < 200) break
  }
  const cols: [string, (x: Cand) => unknown][] = [['Reference', (x) => x.ref], ['Name', (x) => x.name], ['Vacancy', (x) => x.job], ['Stage', (x) => STAGE_LABEL[x.stage]], ['Rating', (x) => x.rating],
    ['Applied', (x) => (x.applied || '').slice(0, 10)], ['Location', (x) => x.location], ['Experience', (x) => x.experience], ['Education', (x) => x.education], ['Skills', (x) => x.skills],
    ['Email', (x) => x.email], ['Phone', (x) => x.phone], ['Interview', (x) => (x.interview ? `${x.interview.date} ${x.interview.time}${x.interview.booked ? '' : ' (offered)'}` : '')]]
  const cell = (v: unknown) => { const t = String(v ?? ''); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : t }
  const csv = [cols.map((x) => x[0]).join(','), ...rows.map((r) => cols.map(([, k]) => cell(k(r))).join(','))].join('\r\n')
  const name = `${c.company.name} candidates ${today()}.csv`.replace(/[^\w .()-]/g, '_')
  await logActivity(c.env, c.who, 'exported', 'company', c.company.id, `${c.who} exported ${rows.length} candidates from the employer portal`, { source: 'website', category: 'recruitment' })
  return new Response('\ufeff' + csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'private, no-store' } })
}
const respond = async (c: Ctx, status = 200) => json({ ok: true, ...(await dashboard(c)) }, status)
const teamNames = async (env: Env, e: EnquiryRow) => {
  const j = e.job_id ? await env.DB.prepare('SELECT recruiter, hiring_manager FROM jobs WHERE id = ?').bind(e.job_id).first<{ recruiter: string | null; hiring_manager: string | null }>() : null
  return [e.owner, j?.recruiter, j?.hiring_manager].filter(Boolean) as string[]
}

/**
 * What an employer may write on a vacancy. It goes through the team's own vacancy reader
 * (recruitment.ts readJob), so both sides check vacancies the same way; the employer can't set
 * anything else (the recruiter, the approver, screening and the like stay with our team).
 */
export const CLIENT_JOB_KEYS = ['title', 'field', 'department', 'location', 'workMode', 'employmentType', 'salary', 'openings', 'closingDate', 'reportingLine',
  'summary', 'description', 'responsibilities', 'qualifications', 'education', 'experience', 'skills', 'competencies', 'certifications', 'benefits',
  'applyMethod', 'applyUrl', 'applyEmail', 'applyCv', 'applyForward', 'applyHook'] as const
const LIST_KEYS = ['responsibilities', 'qualifications', 'education', 'skills', 'competencies', 'certifications', 'benefits']
const SNAKE: Record<string, string> = { workMode: 'work_mode', employmentType: 'employment_type', closingDate: 'closing_date', reportingLine: 'reporting_line',
  applyMethod: 'apply_method', applyUrl: 'apply_url', applyEmail: 'apply_email', applyCv: 'apply_cv', applyForward: 'apply_forward', applyHook: 'apply_hook' }
const COLS = ['title', 'field', 'department', 'location', 'work_mode', 'employment_type', 'salary', 'openings', 'closing_date', 'reporting_line',
  'summary', 'description', 'responsibilities', 'qualifications', 'education', 'experience', 'skills', 'competencies', 'certifications', 'benefits',
  'apply_method', 'apply_url', 'apply_email', 'apply_cv', 'apply_forward', 'apply_hook'] as const
type JobVals = Record<(typeof COLS)[number], string | number | null>

/** An employer's vacancy, checked; or what's wrong with it. */
function jobInput(b: Record<string, unknown>, needText = true, savedClosing: unknown = null): JobVals | string {
  const input: Record<string, unknown> = {}
  for (const k of CLIENT_JOB_KEYS) {
    let v = b[k] ?? b[SNAKE[k] ?? k]
    // Lists: one item per line, without the bullets people paste.
    if (LIST_KEYS.includes(k) && typeof v === 'string') v = v.split(/\n+/).map((x) => x.replace(/^\s*([•\-*–]|\d+[.)])\s*/, '').trim()).filter(Boolean).slice(0, 30).join('\n')
    input[k] = v
  }
  input.openings = Math.min(Math.max(Math.trunc(Number(input.openings) || 1), 1), 999)
  const r = readJob(input)
  if (typeof r === 'string') return r
  // A date already on the vacancy may have passed; a new one may not.
  if (r.cols.closing_date && String(r.cols.closing_date) < today() && r.cols.closing_date !== savedClosing) return 'The closing date has already passed.'
  if (needText && (!r.cols.description || !r.cols.summary)) return 'Add a short summary and the “About the role” text.'
  return Object.fromEntries(COLS.map((k) => [k, r.cols[k] ?? null])) as JobVals
}

/**
 * Changes to a live vacancy. Practical details change on the live advert at once; the wording waits
 * for our team's review (recruitment.ts applies or declines it), and the advert keeps its current
 * wording until then.
 */
// Forwarding and the webhook send candidates' details somewhere nobody sees, so they wait for review like the wording.
export const LIVE_NOW = ['closing_date', 'openings', 'location', 'apply_method', 'apply_url', 'apply_email', 'apply_cv'] as const
const LIVE_STATUSES = ['open', 'paused']
const CAMEL: Record<string, string> = Object.fromEntries(Object.entries(SNAKE).map(([camel, snake]) => [snake, camel]))
/** An employer may change their own vacancy in review, and any of their company's live ones. */
const editableJob = (j: Record<string, unknown>) =>
  LIVE_STATUSES.includes(String(j.status)) || (['pending', 'draft'].includes(String(j.status)) && String(j.created_by ?? '').endsWith('(client)'))
const pendingOf = (j: Record<string, unknown>): Record<string, unknown> | null => {
  if (!j.pending_changes) return null
  try { const o = JSON.parse(String(j.pending_changes)) as Record<string, unknown>; return Object.fromEntries(Object.entries(o).map(([k, v]) => [CAMEL[k] ?? k, v])) } catch { return null }
}
const same = (a: unknown, b: unknown) => String(a ?? '').trim() === String(b ?? '').trim()

/** Adds an employer's vacancy for our team to review. Returns its id. */
async function createJob(c: Ctx, v: JobVals, how = 'in the employer portal') {
  const { env, a, company } = c
  const ref = await nextRef(env)
  const by = `${a.name || a.email} (client)`
  const res = await env.DB.prepare(`INSERT INTO jobs (slug, ref, ${COLS.join(', ')}, status, created_by, requested_by, request_reason, client_company_id)
      VALUES (?, ?, ${COLS.map(() => '?').join(', ')}, 'pending', ?, ?, ?, ?)`)
    .bind(`${slugify(String(v.title))}-${randomHex(2)}`, ref, ...COLS.map((k) => v[k]), by, by, `Posted by ${a.name || a.email} at ${company.name} ${how}. Review it, then publish.`, company.id).run()
  const id = Number(res.meta.last_row_id)
  await logActivity(env, c.who, 'created', 'job', id, `Vacancy posted by ${company.name} for review: ${v.title} (${ref})`, { source: 'website', category: 'recruitment' })
  return id
}

/** A new employer's first vacancy, written while their account waits for our approval: checked like any posted one. */
export const firstJobInput = (b: Record<string, unknown>) => jobInput(b, true)

/** Once we approve the employer, the vacancy they wrote while waiting goes to our team for review, like any they post.
 *  Checked again (a closing date may have passed meanwhile); the id, or the reason it couldn't be added. */
export async function postFirstJob(env: Env, s: Settings, a: Account, raw: Record<string, unknown>): Promise<number | string> {
  const v = jobInput(raw, true)
  if (typeof v === 'string') return v
  const c = await context(env, s, a)
  if (!c) return 'The company was not found.'
  return createJob(c, v, 'while their account was waiting for approval')
}

/** A first vacancy that couldn't be sent for review: kept as a draft in their portal, so nothing they wrote is lost. */
export async function draftFirstJob(env: Env, a: Account, raw: Record<string, unknown>) {
  const data = JSON.stringify(Object.fromEntries(CLIENT_JOB_KEYS.map((k) => [k, clean(raw[k], k === 'description' ? 8000 : 4000, true)])))
  await env.DB.prepare('INSERT INTO client_job_drafts (company_id, account_id, author, title, data) VALUES (?, ?, ?, ?, ?)').bind(a.company_id, a.id, a.name || a.email, clean(raw.title, 120), data).run()
}

async function context(env: Env, s: Settings, a: Account): Promise<Ctx | null> {
  const company = await env.DB.prepare('SELECT id, name, portal_access, plan, plan_until, plan_features, plan_seats, logo_at, portal_settings, portal_policy FROM companies WHERE id = ?').bind(a.company_id).first<Company>()
  if (!company) return null
  const plan = companyPlan(s, company)
  return { env, s, a, company, who: `${a.name || a.email} (${company.name})`, full: company.portal_access === 'full' && plan.features.fullAccess, manager: a.client_role !== 'viewer', plan, policy: companyPolicy(s.employerPortal, company.portal_policy) }
}

/** The employer's whole portal page, for responses outside this module (password changes and so on). */
export async function employerData(env: Env, s: Settings, a: Account) {
  const c = await context(env, s, a)
  return c ? dashboard(c) : null
}

/** May this person ask for AI drafts? The service itself is chosen by our team (Settings → AI services). */
const draftsOn = (c: Ctx) => c.manager && c.plan.features.messages && c.policy.messages.on && c.policy.ai.on && c.policy.ai.tasks.reply !== 'off'

/**
 * The conversation with a candidate, for plans with messaging: what the company's people sent from this
 * portal, and the candidate's replies since the company first wrote. Our team's own emails and anything the
 * candidate wrote before then stay with our team. `arrived` leaves out emails that couldn't be delivered.
 */
async function conversationWith(c: Ctx, row: { id: number; name: string }, arrived = false): Promise<{ from: 'us' | 'them'; author: string; body: string; at: string }[]> {
  if (!c.plan.features.messages) return []
  const { env } = c
  // Compared exactly, not with LIKE: a company name may contain % or _.
  const ours = ` (${c.company.name})`
  const first = await env.DB.prepare(`SELECT MIN(created_at) AS at FROM messages WHERE enquiry_id = ? AND kind = 'out' AND substr(author, -length(?)) = ?`).bind(row.id, ours, ours).first<{ at: string | null }>()
  if (!first?.at) return []
  const rows = (await env.DB.prepare(`SELECT kind, author, body, created_at FROM messages WHERE enquiry_id = ? AND created_at >= ? AND ((kind = 'out' AND substr(author, -length(?)) = ?) OR kind = 'in')${arrived ? " AND COALESCE(delivery, '') != 'failed'" : ''}
      ORDER BY created_at DESC, id DESC LIMIT 100`).bind(row.id, first.at, ours, ours).all<{ kind: string; author: string | null; body: string; created_at: string }>()).results.reverse()
  return rows.map((m) => ({ from: m.kind === 'in' ? 'them' : 'us', author: m.kind === 'in' ? row.name : String(m.author ?? '').replace(/ \([^)]*\)$/, ''), body: m.body.slice(0, 6000), at: m.created_at }))
}

/** Returns a response for the employer's recruiting routes, or null when the path isn't one of them. */
export async function employerRoute(req: Request, env: Env, s: Settings, sub: string, a: Account, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const c = await context(env, s, a)
  if (!c) return fail('Your company is no longer set up in the portal. Please contact us.', 403)
  const { company, manager } = c
  const get = req.method === 'GET'
  if (sub === '' && get) return respond(c)

  // ---------- candidate lists: paged, filtered and counted on the server ----------
  if (sub === '/candidates' && get) {
    const f = filterOf(new URL(req.url))
    const [items, counts] = await Promise.all([candidates(c, f), stageCounts(c, f)])
    const total = f.stage ? counts[f.stage] ?? 0 : Object.values(counts).reduce((n, v) => n + v, 0)
    return json({ ok: true, items, counts, total })
  }
  if (sub === '/board' && get) {
    // The first cards of every column; each column loads more through /candidates?stage=….
    const f = filterOf(new URL(req.url))
    const per = Math.min(Math.max(f.limit ?? 25, 5), 50)
    const stages = CLIENT_STAGES.map(([k]) => k).filter((k) => c.full || k !== 'new')
    const [counts, ...cols] = await Promise.all([stageCounts(c, f), ...stages.map((k) => candidates(c, { ...f, stage: k, limit: per, offset: 0 }))])
    return json({ ok: true, counts, columns: Object.fromEntries(stages.map((k, i) => [k, cols[i]])) })
  }
  if (sub === '/export' && get) {
    if (!c.plan.features.export) return UPGRADE(c, 'Exporting candidates')
    if (await overLimit(env, `pexport:${a.id}`, 20, 3600)) return fail('Too many exports. Please try again later.', 429)
    return exportCsv(c, filterOf(new URL(req.url)))
  }
  if (!get && !manager) return fail('You can look at everything here, but only a manager at your company can make changes.', 403)
  if (sub === '/candidates/bulk' && req.method === 'POST') {
    if (!c.plan.features.pipeline) return UPGRADE(c, 'Moving candidates through your pipeline')
    const b = await body()
    const refs = [...new Set((Array.isArray(b.refs) ? b.refs : []).map((x) => String(x)).filter((x) => /^[A-Z0-9-]{3,24}$/.test(x)))].slice(0, 50)
    const to = String(b.stage)
    if (!refs.length) return fail('Choose at least one candidate.')
    if (!STAGE_LABEL[to] || (to === 'new' && !c.full)) return fail('Choose a stage.')
    const { where, binds } = scope(c, { refs })
    const found = (await env.DB.prepare(`SELECT e.id, e.ref, ${stageSql(c.s)} AS st FROM enquiries e JOIN jobs j ON j.id = e.job_id JOIN contacts ct ON ct.id = e.contact_id LEFT JOIN candidates cd ON cd.contact_id = e.contact_id WHERE ${where}`)
      .bind(...binds).all<{ id: number; ref: string; st: string }>()).results.filter((r) => r.st !== to)
    // Each move changes the application's one stage, as our team's would.
    const rows: typeof found = []
    const asked: typeof found = []
    for (const r of found) {
      const e = await getEnquiry(env, r.ref)
      const done = e && (await moveToColumn(c, e, to))
      if (done) (done === 'asked' ? asked : rows).push(r)
    }
    if (asked.length) {
      await logEvents(env, asked.map((r) => ({ enquiryId: r.id, body: `${c.who} asked our team to move the candidate to “${STAGE_LABEL[to]}”` })), c.who)
      await notify(env, { perm: 'jobs.manage' }, { kind: 'approval', title: `${company.name} asks to move ${asked.length} candidate${asked.length === 1 ? '' : 's'} to ${STAGE_LABEL[to]}`, body: 'Waiting for our team, on the Overview. The candidates see nothing new until then.', link: asked.length === 1 ? `#/${asked[0].ref}` : '#/' })
    }
    if (rows.length) {
      await logEvents(env, rows.map((r) => ({ enquiryId: r.id, body: `${c.who} moved the candidate to “${STAGE_LABEL[to]}” in the employer portal` })), c.who)
      if (['interview', 'declined'].includes(to)) await notify(env, { perm: 'jobs.manage' }, { kind: 'application', title: `${company.name} moved ${rows.length} candidate${rows.length === 1 ? '' : 's'} to ${STAGE_LABEL[to]}`, body: to === 'declined' ? 'From the employer portal. They have not been told yet.' : 'From the employer portal', link: '#/jobs' })
    }
    return json({ ok: true, moved: rows.length, asked: asked.length, ...(await dashboard(c)) })
  }

  // ---------- several interviews at once (the same scheduler as our team's: scheduling.js, ats.ts planInterviews) ----------
  if (sub === '/interviews/plan' && req.method === 'POST') {
    if (!c.plan.features.interviews) return UPGRADE(c, 'Scheduling interviews')
    const b = await body()
    const p = readPlan(b, 60)
    if (typeof p === 'string') return fail(p)
    if (await overLimit(env, `pplan:${a.id}`, 20, 86400)) return fail('You have scheduled many interviews today. Please contact us.', 429)
    const jobId = Number(b.job_id) || 0
    const job = (await env.DB.prepare('SELECT id FROM jobs WHERE id = ? AND client_company_id = ?').bind(jobId, company.id).first<{ id: number }>())
    if (!job) return fail('Choose one of your vacancies.')
    const rows = await candidates(c, { refs: p.refs, job: jobId, limit: 100 })
    const missing = p.refs.filter((r) => !rows.some((x) => x.ref === r))
    if (missing.length) return fail(`${missing[0]} isn’t one of this vacancy’s candidates you can see.`)
    if (rows.some((x) => ['hired', 'declined'].includes(x.stage))) return fail('Leave out candidates who are hired or not suitable.')
    const people = (await Promise.all(rows.map((x) => getEnquiry(env, x.ref)))).filter(Boolean) as EnquiryRow[]
    const team = new Set((await env.DB.prepare(`SELECT COALESCE(name, email) AS n FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND status = 'active' AND demo = 0`).bind(company.id).all<{ n: string }>()).results.map((x) => x.n))
    const panel = [...new Set((Array.isArray(b.panel) ? b.panel : []).map((x) => clean(x, 120)).filter((n) => team.has(n)))].slice(0, 10)
    const out = await planInterviews(env, s, undefined, { ...p, jobId, round: null, kind: 'interview', lead: c.who, panel, people, by: c.who, createdBy: `${a.name || a.email} (client)`, signer: `${s.senderName} for ${company.name}`, companyId: company.id })
    await logActivity(env, c.who, 'created', 'job', jobId, p.mode === 'fixed' ? `${company.name} scheduled ${out.booked} interviews` : `${company.name} offered ${out.slots} interview times to ${out.invited} candidates`, { source: 'website', category: 'recruitment' })
    await notify(env, { perm: 'jobs.manage' }, { kind: 'application', title: p.mode === 'fixed' ? `${company.name} scheduled ${out.booked} interview${out.booked === 1 ? '' : 's'}` : `${company.name} invited ${out.invited} candidate${out.invited === 1 ? '' : 's'} to choose interview times`, body: `From the employer portal · ${a.name || a.email}`, link: '#/interviews' })
    return json({ ok: true, result: out, ...(await dashboard(c)) }, 201)
  }

  // ---------- candidates ----------
  const cand = sub.match(/^\/candidate\/([A-Z0-9-]{3,24})(?:\/(stage|note|interview|message|draft))?$/)
  if (cand) {
    const [row] = await candidates(c, { ref: cand[1], limit: 1 })
    if (!row) return fail('This candidate isn’t available to you.', 404)
    const e = (await getEnquiry(env, row.ref))!
    if (!cand[2] && get) {
      const notes = (await env.DB.prepare('SELECT author, note, rating, created_at FROM client_notes WHERE enquiry_id = ? ORDER BY created_at DESC LIMIT 100').bind(row.id)
        .all<{ author: string; note: string | null; rating: number | null; created_at: string }>()).results
      const old = (await env.DB.prepare('SELECT author, decision, note, created_at FROM client_feedback WHERE enquiry_id = ? ORDER BY created_at DESC').bind(row.id)
        .all<{ author: string; decision: string; note: string | null; created_at: string }>()).results
      const slots = (await env.DB.prepare(`SELECT s.starts_on, s.starts_at, s.minutes, s.format, s.location, s.meeting_link, s.enquiry_id FROM slot_invites i JOIN interview_slots s ON s.batch = i.batch
          WHERE i.enquiry_id = ? ORDER BY s.starts_on DESC, s.starts_at DESC LIMIT 40`).bind(row.id).all<{ starts_on: string; starts_at: string; minutes: number; format: string | null; location: string | null; meeting_link: string | null; enquiry_id: number | null }>()).results
      const d = parse<Record<string, string>>(e.details, {})
      const answers = c.full ? Object.entries(d).filter(([k, v]) => v && !/consent|privacy|talent ?pool|^cv$/i.test(k)).slice(0, 30) : []
      const conversation = await conversationWith(c, row)
      const draft = draftsOn(c) ? await aiFor(env, s, 'reply') : null
      return json({
        ok: true, candidate: row, answers, message: c.full ? e.message : null, conversation, draftBy: draft?.sentTo ?? null,
        notes: [...notes.map((n) => ({ author: n.author, note: n.note, rating: n.rating, at: n.created_at })),
          ...old.map((f) => ({ author: f.author, note: [{ interview: 'Would like to interview', maybe: 'Maybe', decline: 'Not for us' }[f.decision] ?? f.decision, f.note].filter(Boolean).join(': '), rating: null, at: f.created_at }))]
          .sort((x, y) => y.at.localeCompare(x.at)),
        slots: slots.filter((x) => !x.enquiry_id || x.enquiry_id === row.id).map((x) => ({ date: x.starts_on, time: x.starts_at, minutes: x.minutes, format: x.format, location: x.location, link: x.meeting_link, booked: x.enquiry_id === row.id })),
      })
    }
    const need: Record<string, [PlanFeature, string]> = { stage: ['pipeline', 'Moving candidates through your pipeline'], note: ['notes', 'Notes and ratings'], interview: ['interviews', 'Proposing interview times'], message: ['messages', 'Messaging candidates'], draft: ['messages', 'Messaging candidates'] }
    if (cand[2] && !c.plan.features[need[cand[2]][0]]) return UPGRADE(c, need[cand[2]][1])
    if (cand[2] === 'message' && req.method === 'POST') {
      if (!c.policy.messages.on) return fail(`Messaging candidates from the portal is switched off by ${s.senderName}. Please contact us to pass on a message.`, 403)
      const b = await body()
      const text = clean(b.body, 5000, true)
      if (text.length < 5) return fail('Write your message.')
      if (await overLimit(env, `pmsg:${a.id}`, 60, 86400)) return fail('You have sent many messages today. Please try again tomorrow.', 429)
      const cs = companySettings(company)
      const mine = parse<{ mail?: MailPrefs }>(a.prefs, {}).mail ?? {}
      const sign = cs.signature ? cs.signature.replace(/\{name\}/g, a.name || a.email) : `${a.name || a.email}${a.job_title ? `, ${a.job_title}` : ''}\n${company.name}`
      // A copy to the sender's own email, if they asked (Settings → Email). Replies still come back here.
      const cc = mine.copyMe ? [mine.to && isEmail(mine.to) ? mine.to : a.email] : []
      await replyToContact(env, e, `${text}

${sign}
(sent through ${s.senderName})`, `${a.name || a.email} (${company.name})`, { cc })
      await logEvent(env, row.id, `${c.who} emailed the candidate from the employer portal`, c.who)
      return respond(c)
    }
    // A draft for the message box, written by AI. Nothing is sent or saved.
    if (cand[2] === 'draft' && req.method === 'POST') {
      if (!draftsOn(c)) return fail(`Drafting messages with AI is switched off by ${s.senderName}.`, 403)
      const ai = await aiFor(env, s, 'reply')
      if (!ai) return fail('Drafting isn’t available at the moment. Please write the message yourself.')
      const b = await body()
      if (await overLimit(env, `aidraft:p:${a.id}`, 60, 3600)) return fail('That’s a lot of drafts in one hour. Please wait a little.', 429)
      if (await overLimit(env, `aidraft:co:${company.id}`, c.policy.ai.dailyLimit, 86400)) return fail('Your company has used all its AI drafts for today. Please write this one yourself.', 429)
      const tone = c.policy.ai.ownTone && isTone(b.tone) ? b.tone : c.policy.ai.tone
      try {
        const d = await draftReply(env, ai, { enquiryId: row.id, jobId: row.jobId, name: row.name, conversation: await conversationWith(c, row, true), sender: company.name, who: c.who, tone, hint: clean(b.hint, 600, true) })
        return d instanceof Response ? d : json({ ok: true, ...d })
      } catch (err) {
        // The team sees why under Settings → AI services; an employer can't act on it.
        console.error('employer draft', aiError(err))
        return fail('The draft couldn’t be written. Please try again, or write the message yourself.', 502)
      }
    }
    if (cand[2] === 'stage' && req.method === 'POST') {
      const b = await body()
      const to = String(b.stage)
      if (!STAGE_LABEL[to] || (to === 'new' && !c.full)) return fail('Choose a stage.')
      if (to === row.stage) {
        // Their present stage, chosen while a request waits: the request is taken back.
        if (e.stage_request) {
          await env.DB.prepare('UPDATE enquiries SET stage_request = NULL, stage_request_by = NULL, stage_request_at = NULL WHERE id = ?').bind(e.id).run()
          await logEvent(env, row.id, `${c.who} took back the request to move the candidate to “${STAGE_LABEL[e.stage_request] ?? e.stage_request}”`, c.who)
        }
        return respond(c)
      }
      if (e.stage_request === to) return fail('You have already asked for this. Our team will answer soon.')
      const done = await moveToColumn(c, e, to)
      if (!done) return fail('This candidate can’t be moved there. Please ask our team.')
      if (done === 'asked') {
        await logEvent(env, row.id, `${c.who} asked our team to move the candidate to “${STAGE_LABEL[to]}”`, c.who)
        await notify(env, { names: await teamNames(env, e), perm: 'jobs.manage' }, { kind: 'approval', title: `${company.name} asks to move ${row.name} to ${STAGE_LABEL[to]}`, body: `${row.job} · the candidate sees nothing new until our team decides`, link: `#/${row.ref}` })
        return respond(c)
      }
      await logEvent(env, row.id, `${c.who} moved the candidate to “${STAGE_LABEL[to]}” in the employer portal`, c.who)
      if (['interview', 'declined'].includes(to)) {
        await notify(env, { names: await teamNames(env, e), perm: 'jobs.manage' }, { kind: 'application', title: `${company.name}: ${row.name} → ${STAGE_LABEL[to]}`, body: row.job, link: `#/${row.ref}` })
      }
      return respond(c)
    }
    if (cand[2] === 'note' && req.method === 'POST') {
      const b = await body()
      const note = clean(b.note, 2000, true)
      const rating = [1, 2, 3, 4, 5].includes(Number(b.rating)) ? Number(b.rating) : null
      if (!note && !rating) return fail('Write a note or choose a rating.')
      if (await overLimit(env, `pnote:${a.id}`, 120, 3600)) return fail('Too many notes at once. Please try again later.', 429)
      await env.DB.prepare('INSERT INTO client_notes (enquiry_id, account_id, author, note, rating) VALUES (?, ?, ?, ?, ?)').bind(row.id, a.id, a.name || a.email, note || null, rating).run()
      await logEvent(env, row.id, `Employer note from ${c.who}${rating ? ` (${'★'.repeat(rating)})` : ''}${note ? `: “${note}”` : ''}`, c.who)
      return respond(c)
    }
    if (cand[2] === 'interview' && req.method === 'POST') {
      const b = await body()
      const times = (Array.isArray(b.times) ? b.times : []).map((t) => ({ date: clean((t as Record<string, unknown>)?.date, 10), time: clean((t as Record<string, unknown>)?.time, 5) })).filter((t) => t.date || t.time)
      if (!times.length) return fail('Add at least one time.')
      if (times.length > 10) return fail('Offer at most 10 times at once.')
      const now = nairobi().slice(0, 16).replace('T', ' ')
      for (const t of times) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date) || !/^\d{2}:\d{2}$/.test(t.time)) return fail('Each time needs a date and a time.')
        if (`${t.date} ${t.time}` <= now) return fail(`${t.date} at ${t.time} has already passed.`)
      }
      const format = ['physical', 'virtual', 'phone'].includes(String(b.format)) ? String(b.format) : 'virtual'
      const link = clean(b.link, 500)
      if (link && !/^https?:\/\//i.test(link)) return fail('The meeting link should start with https://')
      const minutes = Math.min(240, Math.max(10, Math.round(Number(b.minutes) || 45)))
      if (await overLimit(env, `pinterview:${a.id}`, 30, 86400)) return fail('You have offered many interviews today. Please contact us.', 429)
      const batch = randomHex(8)
      await env.DB.batch(times.map((t) => env.DB.prepare(`INSERT INTO interview_slots (batch, job_id, kind, format, location, meeting_link, lead, panel, starts_on, starts_at, minutes, created_by)
        VALUES (?, ?, 'interview', ?, ?, ?, ?, '[]', ?, ?, ?, ?)`).bind(batch, row.jobId, format, clean(b.location, 200) || null, link || null, c.who, t.date, t.time, minutes, `${a.name || a.email} (client)`)))
      await env.DB.prepare('INSERT INTO slot_invites (batch, enquiry_id, invited_by) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(batch, row.id, c.who).run()
      let token = (await env.DB.prepare('SELECT applicant_token FROM enquiries WHERE id = ?').bind(row.id).first<{ applicant_token: string | null }>())?.applicant_token
      if (!token) { token = randomHex(16); await env.DB.prepare('UPDATE enquiries SET applicant_token = ? WHERE id = ?').bind(token, row.id).run() }
      const first = row.name.split(/\s+/)[0]
      const text = `Dear ${first},\n\nThank you for applying for ${row.job}. ${company.name} would like to invite you to an interview${format === 'virtual' ? ' by video call' : format === 'phone' ? ' by phone' : ''}.\n\nPlease choose a time that suits you here: ${crm(env)}/my-application#${token}\n\nYou can also do it from your applicant account at ${crm(env)}/account.${clean(b.message, 2000, true) ? `\n\n${clean(b.message, 2000, true)}` : ''}\n\nKind regards,\n${s.senderName}`
      if (b.email !== false) await replyToContact(env, e, text, `${s.senderName} for ${company.name}`)
      if (['new', 'shortlisted'].includes(row.stage)) await moveToColumn(c, e, 'interview')
      await logEvent(env, row.id, `${c.who} offered ${times.length} interview ${times.length === 1 ? 'time' : 'times'} from the employer portal`, c.who)
      await notify(env, { names: await teamNames(env, e), perm: 'jobs.manage' }, { kind: 'application', title: `${company.name} invited ${row.name} to interview`, body: row.job, link: `#/${row.ref}` })
      return respond(c, 201)
    }
    return fail('Not found', 404)
  }

  const cv = sub.match(/^\/cv\/([A-Z0-9-]{3,24})$/)
  if (cv && get) {
    if (!c.plan.features.cvDownload) return UPGRADE(c, 'Downloading CVs')
    const [row] = await candidates(c, { ref: cv[1], limit: 1 })
    if (!row?.cv) return fail('This CV isn’t shared with you.', 404)
    if (await overLimit(env, `pclientcv:${a.id}`, 150, 3600)) return fail('Too many downloads. Please try again later.', 429)
    const e = (await getEnquiry(env, row.ref))!
    const file = e.cv_key ? await openBlob(env, e.cv_key) : null
    if (!file) return fail('The CV file could not be found.', 404)
    await logEvent(env, e.id, `CV opened by ${c.who} in the employer portal`, c.who)
    const name = `${e.name} - ${e.cv_name ?? 'CV'}`.replace(/[^\w .()-]/g, '_')
    return new Response(file, { headers: { 'content-type': e.cv_type ?? 'application/octet-stream', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } })
  }

  // ---------- vacancies ----------
  if ((sub === '/jobs' || sub.startsWith('/jobs/') || sub.startsWith('/drafts')) && !get && !c.plan.features.postJobs) return UPGRADE(c, 'Posting vacancies')
  if (sub === '/jobs/extract' && req.method === 'POST') {
    if (!c.policy.ai.on || !c.policy.ai.readAdverts) return fail(`Reading adverts with AI is switched off by ${s.senderName}. Fill in the form, or paste the text into each field.`, 403)
    // Reads an advert (pasted text, a Word document's text, or a PDF) into the form. Nothing is saved.
    if (await overLimit(env, `pextract:${a.id}`, 30, 3600)) return fail('That’s a lot of adverts in one hour. Please wait a little.', 429)
    const b = await body()
    return extractJob(env, { text: b.text, pdf: b.pdf, lists: { fields: b.fields, employmentTypes: b.employmentTypes, workModes: b.workModes } }, `${a.name} (employer)`)
  }
  if (sub === '/jobs' && req.method === 'POST') {
    const b = await body()
    const v = jobInput(b)
    if (typeof v === 'string') return fail(v)
    if (await overLimit(env, `pjob:${a.id}`, 30, 86400)) return fail('You have posted many vacancies today. Please contact us.', 429)
    const id = await createJob(c, v)
    if (Number(b.draft)) await env.DB.prepare('DELETE FROM client_job_drafts WHERE id = ? AND company_id = ?').bind(Number(b.draft), company.id).run()
    await notify(env, { perm: 'jobs.manage' }, { kind: 'approval', title: `${company.name} posted a vacancy for review: ${v.title}`, body: `${v.openings} position${v.openings === 1 ? '' : 's'} · from ${a.name || a.email}`, link: `#/jobs/${id}` })
    return respond(c, 201)
  }
  if (sub === '/jobs/import' && req.method === 'POST') {
    // Several vacancies from a spreadsheet; the same contract as the team's import (job-posting.js).
    // { jobs, publish, check }. publish: the complete ones go to our team for review, the rest are kept as
    // drafts; otherwise all are kept as drafts. check: only say what would happen.
    const b = await body()
    const list = b.jobs
    if (!Array.isArray(list) || !list.length) return fail('There are no vacancies to import.')
    if (list.length > 50) return fail('Import at most 50 vacancies at a time.')
    if (!b.check && await overLimit(env, `pjobimport:${a.id}`, 10, 86400)) return fail('You have imported several files today. Please contact us.', 429)
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM client_job_drafts WHERE company_id = ?').bind(company.id).first<{ n: number }>())?.n ?? 0
    let room = 50 - n
    const rows: { row: number; title: string; ok: boolean; problem?: string; note?: string; id?: number; status?: string; statusLabel?: string }[] = []
    for (const [i, raw] of list.entries()) {
      const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
      const title = clean(input.title, 120)
      const base = jobInput(input, false)
      if (typeof base === 'string') { rows.push({ row: i + 1, title, ok: false, problem: base }); continue }
      const complete = typeof jobInput(input) !== 'string'
      const asDraft = !b.publish || !complete
      const note = asDraft ? (b.publish ? 'Kept as a draft: add a summary and the “About the role” text.' : 'Kept as a draft.') : ''
      if (asDraft && room <= 0) { rows.push({ row: i + 1, title, ok: false, problem: 'You have 50 drafts. Delete some first.' }); continue }
      if (b.check) { rows.push({ row: i + 1, title, ok: true, note }); if (asDraft) room--; continue }
      if (asDraft) {
        const data = JSON.stringify(Object.fromEntries(CLIENT_JOB_KEYS.map((k) => [k, clean(input[k], k === 'description' ? 8000 : 4000, true)])))
        const r = await env.DB.prepare('INSERT INTO client_job_drafts (company_id, account_id, author, title, data) VALUES (?, ?, ?, ?, ?)').bind(company.id, a.id, a.name || a.email, title, data).run()
        room--
        rows.push({ row: i + 1, title, ok: true, note, id: Number(r.meta.last_row_id), status: 'draft', statusLabel: 'Draft' })
      } else {
        const id = await createJob(c, base, 'from a spreadsheet in the employer portal')
        rows.push({ row: i + 1, title, ok: true, id, status: 'pending', statusLabel: 'With our team for review' })
      }
    }
    const sent = rows.filter((x) => x.status === 'pending').length
    if (sent) await notify(env, { perm: 'jobs.manage' }, { kind: 'approval', title: `${company.name} sent ${sent} ${sent === 1 ? 'vacancy' : 'vacancies'} for review`, body: `From a spreadsheet · ${a.name || a.email}`, link: '#/jobs' })
    return json({ ok: true, rows, created: rows.filter((x) => x.id).length, failed: rows.filter((x) => !x.ok).length })
  }
  // Drafts: vacancies still being written. Our team doesn't see them.
  if (sub === '/drafts' && req.method === 'POST') {
    const b = await body()
    const data = JSON.stringify(Object.fromEntries(CLIENT_JOB_KEYS.map((k) => [k, clean(b[k], k === 'description' ? 8000 : 4000, true)])))
    const title = clean(b.title, 120) || null
    const id = Number(b.id) || 0
    const now = nowIso()
    if (id) {
      const r = await env.DB.prepare('UPDATE client_job_drafts SET data = ?, title = ?, updated_at = ? WHERE id = ? AND company_id = ?').bind(data, title, now, id, company.id).run()
      if (r.meta.changes) return json({ ok: true, id, at: now })
    }
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM client_job_drafts WHERE company_id = ?').bind(company.id).first<{ n: number }>())?.n ?? 0
    if (n >= 50) return fail('You have 50 drafts. Delete some you no longer need first.')
    const r = await env.DB.prepare('INSERT INTO client_job_drafts (company_id, account_id, author, title, data) VALUES (?, ?, ?, ?, ?)').bind(company.id, a.id, a.name || a.email, title, data).run()
    return json({ ok: true, id: Number(r.meta.last_row_id), at: now })
  }
  const dr = sub.match(/^\/drafts\/(\d+)$/)
  if (dr && req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM client_job_drafts WHERE id = ? AND company_id = ?').bind(Number(dr[1]), company.id).run()
    return respond(c)
  }
  const job = sub.match(/^\/jobs\/(\d+)(\/close)?$/)
  if (job) {
    const j = await env.DB.prepare(`SELECT id, title, status, created_by, pending_changes, pending_changes_at, opening_date, ${COLS.join(', ')} FROM jobs WHERE id = ? AND client_company_id = ?`).bind(Number(job[1]), company.id).first<Record<string, string | number | null> & { id: number; title: string; status: string; created_by: string | null }>()
    if (!j) return fail('Vacancy not found', 404)
    if (!job[2] && req.method === 'PUT' && LIVE_STATUSES.includes(j.status)) {
      const b = await body()
      const v = jobInput(b, true, j.closing_date)
      if (typeof v === 'string') return fail(v)
      // Positions left empty stay as they are (jobInput would make them 1).
      if (j.openings == null && !String(b.openings ?? '').trim()) v.openings = null
      if (v.closing_date && j.opening_date && String(v.closing_date) < String(j.opening_date)) return fail(`The closing date is before the opening date (${j.opening_date}).`)
      const now = (LIVE_NOW as readonly string[]).filter((k) => !same(v[k as keyof JobVals], j[k]))
      // The wording asked for, against the live advert: what differs waits; what matches it again drops out.
      const waiting: Record<string, unknown> = {}
      for (const k of COLS) if (!(LIVE_NOW as readonly string[]).includes(k) && !same(v[k], j[k])) waiting[k] = v[k]
      const hadWaiting = !!j.pending_changes
      const asked = Object.keys(waiting).length ? JSON.stringify(waiting) : null
      // The same request again (a retry, or only practical details changed) keeps its time, so a review in progress stays valid.
      const changedAsk = asked !== (j.pending_changes ?? null)
      const stamp = nowIso()
      // Only while it is still live, and only if the request wasn't changed or decided meanwhile.
      const r = await env.DB.prepare(`UPDATE jobs SET ${[...now.map((k) => `${k} = ?`), ...(changedAsk ? ['pending_changes = ?', 'pending_changes_at = ?', 'pending_changes_by = ?'] : []), 'updated_at = ?'].join(', ')}
          WHERE id = ? AND status IN ('open', 'paused') AND COALESCE(pending_changes_at, '') = ?`)
        .bind(...now.map((k) => v[k as keyof JobVals]), ...(changedAsk ? [asked, asked ? stamp : null, asked ? `${a.name || a.email} (client)` : null] : []), stamp, j.id, j.pending_changes_at ?? '').run()
      if (!r.meta.changes) return fail('This vacancy changed while you were editing it. Reload the page and try again.', 409)
      const label = (k: string) => JOB_LABELS[k] ?? k
      if (now.length) await logActivity(env, c.who, 'updated', 'job', j.id, `${company.name} changed their live vacancy ${j.title}: ${now.map(label).join(', ')}`, { source: 'website', category: 'recruitment' })
      // Our team hears only of a new or changed request, not a retry of the same one.
      if (changedAsk && asked) {
        await logActivity(env, c.who, 'updated', 'job', j.id, `${company.name} asked to change the wording of ${j.title}: ${Object.keys(waiting).map(label).join(', ')}`, { source: 'website', category: 'recruitment' })
        await notify(env, { perm: 'jobs.manage' }, { kind: 'approval', title: `${company.name} changed a live vacancy: ${j.title}`, body: `${Object.keys(waiting).map(label).join(', ')} · waiting for your review`, link: `#/jobs/${j.id}` })
      } else if (changedAsk && hadWaiting) await logActivity(env, c.who, 'updated', 'job', j.id, `${company.name} withdrew their wording changes to ${j.title}`, { source: 'website', category: 'recruitment' })
      const data = await dashboard(c)
      return json({ ok: true, ...data, liveEdit: { now: now.map(label), review: Object.keys(waiting).map(label) } })
    }
    if (!job[2] && req.method === 'PUT') {
      if (!['pending', 'draft'].includes(j.status) || !j.created_by?.endsWith('(client)')) return fail('This vacancy is closed. Ask our team for any change.')
      const v = jobInput(await body())
      if (typeof v === 'string') return fail(v)
      await env.DB.prepare(`UPDATE jobs SET ${COLS.map((k) => `${k} = ?`).join(', ')}, status = 'pending', updated_at = ? WHERE id = ?`).bind(...COLS.map((k) => v[k]), nowIso(), j.id).run()
      if (j.status === 'draft') await notify(env, { perm: 'jobs.manage' }, { kind: 'approval', title: `${company.name} sent their vacancy back for review: ${v.title}`, body: `Changed by ${a.name || a.email}`, link: `#/jobs/${j.id}` })
      await logActivity(env, c.who, 'updated', 'job', j.id, `${company.name} changed their vacancy before review: ${v.title}`, { source: 'website', category: 'recruitment' })
      return respond(c)
    }
    if (job[2] && req.method === 'POST') {
      if (j.status === 'closed') return respond(c)
      await env.DB.prepare(`UPDATE jobs SET status = 'closed', closed_at = ?, updated_at = ? WHERE id = ?`).bind(nowIso(), nowIso(), j.id).run()
      await logActivity(env, c.who, 'updated', 'job', j.id, `${company.name} closed their vacancy: ${j.title}`, { source: 'website', category: 'recruitment' })
      await notify(env, { perm: 'jobs.manage' }, { kind: 'application', title: `${company.name} closed a vacancy: ${j.title}`, body: 'It no longer shows on the website. Applicants still waiting have not been told.', link: `#/jobs/${j.id}` })
      return respond(c)
    }
    return fail('Not found', 404)
  }

  // ---------- company settings: logo, about, hiring inbox, signature ----------
  if (sub === '/logo' && get) {
    const row = await env.DB.prepare('SELECT logo FROM companies WHERE id = ?').bind(company.id).first<{ logo: string | null }>()
    return servePicture(row?.logo ?? null)
  }
  if (sub === '/company' && req.method === 'POST') {
    const b = await body()
    if ('reports' in b && !c.plan.features.reports) return UPGRADE(c, 'Hiring reports')
    const err = await saveCompanySettings(env, company, b, a.staff_name ? { name: a.staff_name, team: true } : { name: a.name || a.email, team: false })
    if (err) return fail(err)
    await logActivity(env, c.who, 'updated', 'company', company.id, `${a.name || a.email} changed ${company.name}'s hiring portal settings`, { source: 'website' })
    return respond(c)
  }

  // ---------- team ----------
  if (sub === '/team' && req.method === 'POST' && !c.plan.features.team) return UPGRADE(c, 'Inviting colleagues')
  if (sub === '/team' && req.method === 'POST') {
    const used = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND status = 'active' AND demo = 0`).bind(company.id).first<{ n: number }>())?.n ?? 0
    if (used >= c.plan.seats) return fail(`Your plan includes ${c.plan.seats} ${c.plan.seats === 1 ? 'person' : 'people'}, and all places are taken. Pause someone, or contact ${s.senderName} for more.`, 402)
    const b = await body()
    const email = clean(b.email, 254).toLowerCase()
    const name = clean(b.name, 120)
    const role = b.role === 'viewer' ? 'viewer' : 'manager'
    if (!name) return fail('Enter their name.')
    if (!isEmail(email) || email.endsWith('@demo.invalid')) return fail('Enter a valid email address.')
    if (await overLimit(env, `pteam:${a.id}`, 20, 86400)) return fail('You have invited several people today. Please contact us.', 429)
    const other = await env.DB.prepare(`SELECT id, company_id FROM portal_accounts WHERE kind = 'client' AND email = ?`).bind(email).first<{ id: number; company_id: number | null }>()
    if (other?.company_id && other.company_id !== company.id) return fail('This address already has access for another company. Please contact us.')
    await env.DB.prepare(`INSERT INTO portal_accounts (kind, email, name, company_id, client_role, status, invited_by) VALUES ('client', ?, ?, ?, ?, 'active', ?)
      ON CONFLICT(kind, email) DO UPDATE SET name = COALESCE(portal_accounts.name, excluded.name), company_id = excluded.company_id, client_role = excluded.client_role, status = 'active', invited_by = excluded.invited_by`)
      .bind(email, name, company.id, role, c.who).run()
    await logActivity(env, c.who, 'created', 'company', company.id, `${a.name || a.email} gave ${name} (${email}) ${role} access to the employer portal`, { source: 'website' })
    await sendMail(env, { to: email, subject: `${a.name || 'A colleague'} invited you to the ${company.name} hiring portal`,
      text: `Dear ${name.split(/\s+/)[0]},\n\n${a.name || a.email} has given you access to ${company.name}'s hiring portal with ${s.senderName}. There you can follow your vacancies and candidates${role === 'manager' ? ', move candidates forward, propose interviews and post new vacancies' : ''}.\n\nOpen ${crm(env)}/client and choose Employer. Sign in with this email address: use “Email me a sign-in link”, or Google or LinkedIn on this address, then set a password under Account if you like.\n\n${s.senderName}` })
      .catch((err) => console.error('team invite', err))
    return respond(c, 201)
  }
  const tm = sub.match(/^\/team\/(\d+)$/)
  if (tm) {
    const u = await env.DB.prepare(`SELECT id, name, email FROM portal_accounts WHERE id = ? AND kind = 'client' AND company_id = ? AND demo = 0`).bind(Number(tm[1]), company.id).first<{ id: number; name: string | null; email: string }>()
    if (!u) return fail('Not found', 404)
    if (u.id === a.id) return fail('You can’t change your own access. Ask a colleague, or contact us.')
    if (req.method === 'PATCH') {
      const b = await body()
      const role = b.role === 'viewer' ? 'viewer' : 'manager'
      const status = b.status === 'disabled' ? 'disabled' : 'active'
      if (status === 'active') {
        const used = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND status = 'active' AND demo = 0 AND id <> ?`).bind(company.id, u.id).first<{ n: number }>())?.n ?? 0
        if (used >= c.plan.seats) return fail(`Your plan includes ${c.plan.seats} ${c.plan.seats === 1 ? 'person' : 'people'}, and all places are taken.`, 402)
      }
      await env.DB.prepare('UPDATE portal_accounts SET client_role = ?, status = ? WHERE id = ?').bind(role, status, u.id).run()
      if (status === 'disabled') await env.DB.prepare('DELETE FROM portal_sessions WHERE account_id = ?').bind(u.id).run()
      await logActivity(env, c.who, 'updated', 'company', company.id, `${a.name || a.email} changed ${u.name || u.email}'s employer portal access: ${status === 'disabled' ? 'paused' : role}`, { source: 'website' })
      return respond(c)
    }
    if (req.method === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM portal_sessions WHERE account_id = ?').bind(u.id), env.DB.prepare('DELETE FROM portal_accounts WHERE id = ?').bind(u.id)])
      await logActivity(env, c.who, 'deleted', 'company', company.id, `${a.name || a.email} removed ${u.name || u.email} from the employer portal`, { source: 'website' })
      return respond(c)
    }
  }
  return null
}

/** Sample data for the demo employer, in the same shape as the real portal: 77 made-up applicants over two vacancies. */
function demoCandidates() {
  const ago = (n: number) => new Date(Date.now() - n * 86400e3).toISOString()
  const ahead = (n: number) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10)
  const towns = ['Nairobi', 'Kiambu', 'Mombasa', 'Nakuru', 'Remote', 'Kisumu', 'Machakos']
  const plan: [number, string, number][] = [[1, 'Customer Success Lead', 46], [2, 'Finance Officer', 31]]
  // Stages in proportion: most applicants are new, a few go far.
  const stageAt = (i: number) => (i === 3 ? 'offer' : i === 5 ? 'hired' : i % 11 === 2 ? 'interview' : i % 5 === 1 ? 'shortlisted' : i % 7 === 6 ? 'declined' : 'new')
  let n = 0
  return plan.flatMap(([jobId, job, count]) => [...Array(count)].map((_, i) => {
    n++
    const stage = jobId === 2 && i === 5 ? 'hired' : stageAt(i)
    const rating = ['shortlisted', 'interview', 'offer', 'hired'].includes(stage) && i % 2 ? 3 + (i % 3) : null
    return {
      id: -n, ref: `DEMO-${100 + n}`, name: `Sample Candidate ${n}`, jobId, job, stage, stageAt: ago(i % 9), applied: ago(i % 30 + 1), shared: ago(i % 9 + 1),
      location: towns[n % towns.length], experience: `${2 + (n % 9)} years`, education: jobId === 2 ? 'BCom, CPA (K)' : 'Diploma in Business', skills: jobId === 2 ? 'Reconciliations, Excel, IFRS' : 'Customer care, Zendesk, Team leadership',
      summary: 'Made-up candidate for the demo.', notice: '1 month', salary: '', email: 'candidate@example.com', phone: '+254 700 000 000', cv: false, notes: rating ? 1 : 0, rating,
      interview: stage === 'interview' ? { date: ahead(1 + (i % 6)), time: i % 2 ? '10:00' : '14:30', booked: i % 3 !== 0 } : null,
    }
  }))
}

export function demoEmployer(s: Settings, a: Account) {
  const ago = (n: number) => new Date(Date.now() - n * 86400e3).toISOString()
  const all = demoCandidates()
  const byStage = (list: typeof all) => Object.fromEntries(CLIENT_STAGES.map(([k]) => [k, list.filter((x) => x.stage === k).length])) as Record<string, number>
  const job = (id: number, title: string, status: string) => {
    const mine = all.filter((x) => x.jobId === id)
    return {
      id, ref: `DEMO-J${id}`, slug: null, title, field: 'Operations', location: 'Nairobi', workMode: 'On site', type: 'Permanent', salary: 'KES 120,000 – 150,000', openings: 2,
      summary: 'A sample vacancy for the demo.', description: 'Made-up description.', responsibilities: null, qualifications: null, skills: null, benefits: null,
      status, statusLabel: JOB_STATUS[status], published: status === 'open' ? ago(30) : null, closing: status === 'open' ? ago(-14).slice(0, 10) : null, created: ago(32), byClient: true, editable: status !== 'closed', pendingChanges: null, pendingSince: null,
      applications: mine.length, visible: mine.length, week: mine.filter((x) => x.applied >= ago(7)).length, byStage: byStage(mine),
    }
  }
  const counts = byStage(all)
  return {
    company: { name: 'Sample Company Ltd', access: 'full', logo: null, settings: companySettings({ portal_settings: null }) },
    plan: { key: 'enterprise', name: 'Enterprise', until: null, expired: false, free: 'Starter', features: Object.fromEntries(Object.keys(PLAN_FEATURES).map((k) => [k, true])), seats: 25, price: '', custom: false },
    plans: s.employerPlans.map((p) => ({ key: p.key, name: p.name, price: p.price || '', seats: p.seats, features: p.features })),
    agency: s.senderName, contactEmail: s.senderEmail, policy: employerPolicy(s.employerPortal), hiddenSettings: hiddenSettings(employerPolicy(s.employerPortal)), me: { name: a.name, email: a.email, role: 'manager', ...meSettings(a) },
    stages: CLIENT_STAGES.map(([key, label]) => ({ key, label })),
    jobs: [job(1, 'Customer Success Lead', 'open'), job(2, 'Finance Officer', 'open'), job(3, 'Warehouse Supervisor', 'pending')],
    counts: { byStage: counts, total: all.length, week: all.filter((x) => x.applied >= ago(7)).length, unreviewed: all.filter((x) => x.stage === 'shortlisted' && !x.notes).length },
    attention: { review: all.filter((x) => x.stage === 'shortlisted' && !x.notes).slice(0, 6), fresh: all.filter((x) => x.stage === 'new').slice(0, 6) },
    weekly: [3, 5, 4, 9, 12, 8, 14, 22],
    hires: { n: counts.hired, days: 24 },
    interviews: all.filter((x) => x.interview).map((x, i) => ({ id: -i, job: x.job, jobId: x.jobId, date: x.interview!.date, time: x.interview!.time, minutes: 45, format: 'virtual', location: null,
      link: 'https://meet.example.com/demo', lead: 'Demo Employer', booked: x.interview!.booked, candidate: { ref: x.ref, name: x.name } })).sort((p, q) => `${p.date}${p.time}`.localeCompare(`${q.date}${q.time}`)),
    team: [{ id: 0, name: 'Demo Employer', email: a.email, role: 'manager', status: 'active', lastSeen: ago(0), me: true }, { id: -1, name: 'Sample Colleague', email: 'colleague@example.com', role: 'viewer', status: 'active', lastSeen: ago(3), me: false }],
    fields: ['Finance', 'Operations', 'Sales'],
    password: { set: true, at: null, username: a.username },
  }
}

/** The demo employer's lists, filtered and paged like the real ones. */
export function demoEmployerList(sub: string, url: URL) {
  const all = demoCandidates()
  const p = url.searchParams
  const q = (p.get('q') ?? '').trim().toLowerCase()
  const base = all.filter((x) => (!Number(p.get('job')) || x.jobId === Number(p.get('job'))) && (!q || `${x.name} ${x.job} ${x.location} ${x.skills} ${x.ref}`.toLowerCase().includes(q))
    && (p.get('unreviewed') !== '1' || !x.notes))
  const counts = Object.fromEntries(CLIENT_STAGES.map(([k]) => [k, base.filter((x) => x.stage === k).length])) as Record<string, number>
  const sort = p.get('sort')
  const sorted = [...base].sort((x, y) => sort === 'name' ? x.name.localeCompare(y.name, 'en', { numeric: true }) : sort === 'rating' ? (y.rating ?? 0) - (x.rating ?? 0)
    : sort === 'oldest' ? x.applied.localeCompare(y.applied) : y.applied.localeCompare(x.applied))
  const limit = Math.min(Math.max(Number(p.get('limit')) || 50, 1), 200)
  if (sub === '/board') return { ok: true, counts, columns: Object.fromEntries(CLIENT_STAGES.map(([k]) => [k, sorted.filter((x) => x.stage === k).slice(0, Math.min(limit, 50))])) }
  const stage = p.get('stage')
  const list = stage ? sorted.filter((x) => x.stage === stage) : sorted
  const offset = Number(p.get('offset')) || 0
  return { ok: true, counts, items: list.slice(offset, offset + limit), total: list.length }
}
export const demoCandidate = (ref: string) => demoCandidates().find((c) => c.ref === ref) ?? null

// ---------- hiring reports by email (Settings → Reports) ----------

const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/** Every morning (index.ts daily): each company's hiring report when one is due, with the candidate list attached if asked for. */
export async function sendEmployerReports(env: Env) {
  const s = await settings(env)
  const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
  const list = (await env.DB.prepare(`SELECT id, name, portal_access, plan, plan_until, plan_features, plan_seats, logo_at, portal_settings, portal_policy FROM companies WHERE portal_settings LIKE '%"reports"%'`).all<Company>()).results
  for (const company of list) {
    try {
      const cs = parse<CompanySettings>(company.portal_settings ?? null, {})
      if (!cs.reports) continue
      const due = dueReports(today, cs.reports, cs.reportsSent ?? {})
      if (!due.length) continue
      const plan = companyPlan(s, company)
      if (!plan.features.reports) continue
      // The report is what a manager at the company sees.
      const a = await env.DB.prepare(`SELECT * FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND status = 'active' AND demo = 0 ORDER BY client_role = 'manager' DESC, id LIMIT 1`).bind(company.id).first<Account>()
      if (!a) continue
      const c: Ctx = { env, s, a, company, who: `${company.name} hiring report`, full: company.portal_access === 'full' && plan.features.fullAccess, manager: true, plan, policy: companyPolicy(s.employerPortal, company.portal_policy) }
      for (const r of due) {
        const sc = scope(c)
        const between = `e.created_at >= ? AND e.created_at < ?`
        const end = new Date(Date.parse(`${r.to}T00:00:00Z`) + 864e5).toISOString().slice(0, 10)
        const fresh = (await env.DB.prepare(`SELECT COUNT(*) AS n ${FROM} WHERE ${sc.where} AND ${between}`).bind(...sc.binds, r.from, end).first<{ n: number }>())?.n ?? 0
        // Moves in the period, from the stage history, counted by the column each stage belongs to.
        const entered = (await env.DB.prepare(`SELECT h.stage AS k, COUNT(*) AS n ${FROM} JOIN stage_history h ON h.enquiry_id = e.id WHERE ${sc.where} AND h.entered_at >= ? AND h.entered_at < ? GROUP BY h.stage`).bind(...sc.binds, r.from, end).all<{ k: string; n: number }>()).results
        const moved = CLIENT_STAGES.map(([col]) => ({ k: col, n: entered.filter((x) => { const st = s.recruitment.stages.find((y) => y.key === x.k); return st && clientColumn(st) === col }).reduce((t, x) => t + x.n, 0) }))
        const counts = await stageCounts(c, {})
        const d = await dashboard(c)
        const upcoming = d.interviews.filter((i) => i.booked && i.date >= today).slice(0, 15)
        const jobs = d.jobs.filter((j) => j.status === 'open')
        const period = r.from === r.to ? fmtDay(r.from) : `${fmtDay(r.from)} to ${fmtDay(r.to)}`
        const text = [
          `${r.title} for ${company.name}: ${period}.`,
          ['IN THIS PERIOD', `New applications: ${fresh}`, ...CLIENT_STAGES.filter(([k]) => k !== 'new').map(([k, l]) => `${l}: ${moved.find((m) => m.k === k)?.n ?? 0}`)].join('\n'),
          ['YOUR PIPELINE NOW', ...CLIENT_STAGES.map(([k, l]) => `${l}: ${counts[k] ?? 0}`)].join('\n'),
          jobs.length ? ['LIVE VACANCIES', ...jobs.map((j) => `• ${j.title}: ${j.applications} applied`)].join('\n') : '',
          upcoming.length ? ['INTERVIEWS COMING UP', ...upcoming.map((i) => `• ${fmtDay(i.date)} ${i.time} · ${i.candidate.name} (${i.job})`)].join('\n') : '',
          `Open your hiring portal: ${crm(env)}/client`,
          `You get this because your company asked for it in the hiring portal (Settings → Reports). Change or stop it there.`,
        ].filter(Boolean).join('\n\n')
        let attachments
        if (cs.reports.csv) {
          const res = await exportCsv(c, {})
          attachments = [{ name: `${company.name} candidates ${today}.csv`.replace(/[^\w .()-]/g, '_'), type: 'text/csv', content: new Uint8Array(await res.arrayBuffer()) }]
        }
        for (const to of cs.reports.recipients) await sendMail(env, { to, subject: `${r.title}: ${company.name}, ${period}`, text, ...(attachments ? { attachments } : {}) })
        cs.reportsSent = { ...(cs.reportsSent ?? {}), [r.kind]: today }
        await logActivity(env, 'System', 'sent', 'company', company.id, `Sent ${company.name}'s ${r.kind} hiring report to ${cs.reports.recipients.length} ${cs.reports.recipients.length === 1 ? 'address' : 'addresses'}`, { category: 'communication' })
      }
      await env.DB.prepare('UPDATE companies SET portal_settings = ? WHERE id = ?').bind(JSON.stringify(cs), company.id).run()
    } catch (err) { console.error('employer report', company.id, err) }
  }
}
