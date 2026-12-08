// The employer portal's recruiting tools: /api/p/client/… for people at an approved client company.
//
// What they see depends on the company's access (Companies → company → Client portal):
//  - 'shortlist' (default): only candidates the team has shared, without contact details unless
//    the CV is shared;
//  - 'full': every applicant on the company's vacancies, with contact details and CVs.
// Managers move candidates through the employer's own pipeline (client_stage, separate from the
// team's recruitment stage), add notes and ratings, propose interview times (the candidate picks
// one in their applicant account), post vacancies (they wait for the team's review) and invite
// colleagues. Viewers look only.
import { logActivity } from './activity'
import { openBlob } from './blobs'
import { getEnquiry, logEvent, replyToContact, type EnquiryRow } from './enquiries'
import { sendMail } from './mail'
import { notify } from './notify'
import type { Account } from './portals'
import { nextRef, slugify } from './recruitment'
import { PLAN_FEATURES, type EmployerPlan, type PlanFeature, type Settings } from './settings'
import { type Env, clean, fail, isEmail, json, nowIso, overLimit, randomHex } from './util'

export const CLIENT_STAGES: [string, string][] = [
  ['new', 'New applicants'], ['shortlisted', 'Shortlisted'], ['interview', 'Interview'], ['offer', 'Offer'], ['hired', 'Hired'], ['declined', 'Not suitable'],
]
const STAGE_LABEL = Object.fromEntries(CLIENT_STAGES)
const JOB_STATUS: Record<string, string> = { draft: 'Returned for changes', pending: 'Waiting for review', approved: 'Approved, going live soon', open: 'Live', paused: 'Paused', closed: 'Closed' }
const parse = <T>(s: string | null | undefined, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback } catch { return fallback } }
const crm = (env: Env) => env.CRM_URL.replace(/\/$/, '')
const today = () => new Date().toISOString().slice(0, 10)

interface Company { id: number; name: string; portal_access: string; plan: string; plan_until: string | null; plan_features: string | null; plan_seats: number | null }
interface Ctx { env: Env; s: Settings; a: Account; company: Company; who: string; full: boolean; manager: boolean; plan: Plan }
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
  const expired = chosen !== free && !!co.plan_until && co.plan_until < new Date().toISOString().slice(0, 10)
  const base = expired ? free : chosen
  const extra = expired ? {} : parse<Partial<Features>>(co.plan_features, {})
  const features = Object.fromEntries(Object.keys(PLAN_FEATURES).map((k) => [k, typeof extra[k as PlanFeature] === 'boolean' ? !!extra[k as PlanFeature] : !!base.features?.[k as PlanFeature]])) as Features
  return { key: chosen.key, name: chosen.name, until: co.plan_until, expired, features, seats: (!expired && co.plan_seats) || base.seats || 1, free }
}
const UPGRADE = (c: Ctx, what: string) => fail(`${what} isn’t part of your ${c.plan.expired ? c.plan.free.name : c.plan.name} plan. Contact ${c.s.senderName} at ${c.s.senderEmail} to add it.`, 402)

type CandRow = EnquiryRow & {
  client_stage: string | null; client_stage_at: string | null; client_shared_at: string | null; client_cv: number; has_cv: number
  job_title: string; c_location: string | null; c_education: string | null; c_experience: string | null; c_skills: string | null; c_summary: string | null; phone: string | null
}

const stageOfCand = (r: { client_stage: string | null; client_shared_at: string | null }) => r.client_stage || (r.client_shared_at ? 'shortlisted' : 'new')

/** The applications this company may see. */
async function candidates(c: Ctx, ref?: string) {
  const rows = (await c.env.DB.prepare(`SELECT e.*, ct.name, ct.email, ct.phone, e.cv_key IS NOT NULL AS has_cv, j.title AS job_title,
      cd.location AS c_location, cd.education AS c_education, cd.experience AS c_experience, cd.skills AS c_skills, cd.summary AS c_summary
    FROM enquiries e JOIN jobs j ON j.id = e.job_id JOIN contacts ct ON ct.id = e.contact_id LEFT JOIN candidates cd ON cd.contact_id = e.contact_id
    WHERE j.client_company_id = ? AND e.form = 'cv' AND e.withdrawn_at IS NULL AND COALESCE(e.mail_folder, '') NOT IN ('spam', 'trash')
      ${c.full ? '' : 'AND e.client_shared_at IS NOT NULL'} ${ref ? 'AND e.ref = ?' : ''}
    ORDER BY COALESCE(e.client_stage_at, e.client_shared_at, e.created_at) DESC LIMIT 500`).bind(...(ref ? [c.company.id, ref] : [c.company.id])).all<CandRow>()).results
  const ids = rows.map((r) => r.id)
  const q = ids.map(() => '?').join(',') || 'NULL'
  const notes = ids.length ? (await c.env.DB.prepare(`SELECT enquiry_id, COUNT(*) AS n, AVG(rating) AS avg FROM client_notes WHERE enquiry_id IN (${q}) GROUP BY enquiry_id`).bind(...ids)
    .all<{ enquiry_id: number; n: number; avg: number | null }>()).results : []
  const slots = ids.length ? (await c.env.DB.prepare(`SELECT i.enquiry_id, s.starts_on, s.starts_at, s.enquiry_id AS booked FROM slot_invites i JOIN interview_slots s ON s.batch = i.batch
      WHERE i.enquiry_id IN (${q}) AND s.starts_on >= ? ORDER BY s.starts_on, s.starts_at`).bind(...ids, today())
    .all<{ enquiry_id: number; starts_on: string; starts_at: string; booked: number | null }>()).results : []
  return rows.map((r) => {
    const d = parse<Record<string, string>>(r.details, {})
    const n = notes.find((x) => x.enquiry_id === r.id)
    const mine = slots.filter((x) => x.enquiry_id === r.id)
    const booked = mine.find((x) => x.booked === r.id)
    const contact = c.full || r.client_cv
    return {
      id: r.id, ref: r.ref, name: r.name, jobId: r.job_id, job: r.job_title, stage: stageOfCand(r), stageAt: r.client_stage_at, applied: r.created_at, shared: r.client_shared_at,
      location: r.c_location || d['Location'] || '', experience: r.c_experience || d['Years of experience'] || '', education: r.c_education || d['Highest qualification'] || '',
      skills: r.c_skills || '', summary: r.c_summary || '', notice: d['Notice period'] || '', salary: d['Salary expectation'] || '',
      email: contact ? r.email : null, phone: contact ? r.phone || d['Phone'] || null : null, cv: !!r.has_cv && (c.full || !!r.client_cv) && c.plan.features.cvDownload,
      notes: n?.n ?? 0, rating: n?.avg ? Math.round(n.avg * 10) / 10 : null,
      interview: booked ? { date: booked.starts_on, time: booked.starts_at, booked: true } : mine.length ? { date: mine[0].starts_on, time: mine[0].starts_at, booked: false } : null,
    }
  })
}

async function dashboard(c: Ctx) {
  const { env, s, a, company } = c
  const jobs = (await env.DB.prepare(`SELECT id, ref, slug, title, field, location, work_mode, employment_type, salary, openings, summary, description, responsibilities, qualifications, skills, benefits,
      status, published_at, closing_date, created_at, created_by FROM jobs WHERE client_company_id = ? ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'pending' THEN 1 WHEN 'draft' THEN 2 WHEN 'paused' THEN 3 ELSE 4 END, created_at DESC LIMIT 200`)
    .bind(company.id).all<Record<string, string | number | null>>()).results
  const totals = (await env.DB.prepare(`SELECT e.job_id, COUNT(*) AS n FROM enquiries e JOIN jobs j ON j.id = e.job_id WHERE j.client_company_id = ? AND e.form = 'cv' AND e.withdrawn_at IS NULL
      AND COALESCE(e.mail_folder, '') NOT IN ('spam', 'trash') GROUP BY e.job_id`).bind(company.id).all<{ job_id: number; n: number }>()).results
  const cands = await candidates(c)
  const team = (await env.DB.prepare(`SELECT id, name, email, client_role, status, last_seen_at FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND demo = 0 ORDER BY status, name`)
    .bind(company.id).all<{ id: number; name: string | null; email: string; client_role: string; status: string; last_seen_at: string | null }>()).results
  const slots = (await env.DB.prepare(`SELECT s.id, s.batch, s.job_id, j.title AS job, s.format, s.location, s.meeting_link, s.lead, s.starts_on, s.starts_at, s.minutes, s.enquiry_id, s.created_by,
        (SELECT i.enquiry_id FROM slot_invites i WHERE i.batch = s.batch LIMIT 1) AS invited,
        EXISTS (SELECT 1 FROM interview_slots o WHERE o.batch = s.batch AND o.enquiry_id IS NOT NULL) AS taken
      FROM interview_slots s JOIN jobs j ON j.id = s.job_id WHERE j.client_company_id = ? AND s.starts_on >= ? ORDER BY s.starts_on, s.starts_at LIMIT 300`)
    .bind(company.id, new Date(Date.now() - 14 * 86400e3).toISOString().slice(0, 10))
    .all<{ id: number; batch: string; job_id: number; job: string; format: string | null; location: string | null; meeting_link: string | null; lead: string | null; starts_on: string; starts_at: string; minutes: number; enquiry_id: number | null; created_by: string | null; invited: number | null; taken: number }>()).results
  const visible = new Map(cands.map((x) => [x.id, x]))
  // Booked interviews, and times offered that the candidate hasn't picked from yet.
  const interviews = slots.map((sl) => ({ sl, who: visible.get(sl.enquiry_id ?? sl.invited ?? 0) }))
    .filter(({ sl, who }) => who && (sl.enquiry_id || !sl.taken)).map(({ sl, who }) => ({
      id: sl.id, job: sl.job, jobId: sl.job_id, date: sl.starts_on, time: sl.starts_at, minutes: sl.minutes, format: sl.format, location: sl.location, link: sl.meeting_link, lead: sl.lead,
      booked: !!sl.enquiry_id, candidate: { ref: who!.ref, name: who!.name },
    }))
  return {
    company: { name: company.name, access: c.full ? 'full' : 'shortlist' },
    plan: { key: c.plan.key, name: c.plan.name, until: c.plan.until, expired: c.plan.expired, free: c.plan.free.name, features: c.plan.features, seats: c.plan.seats },
    agency: s.senderName, contactEmail: s.senderEmail,
    me: { name: a.name, email: a.email, role: c.manager ? 'manager' : 'viewer' },
    stages: CLIENT_STAGES.filter(([k]) => c.full || k !== 'new').map(([key, label]) => ({ key, label })),
    jobs: jobs.map((j) => ({
      id: j.id, ref: j.ref, slug: j.slug, title: j.title, field: j.field, location: j.location, workMode: j.work_mode, type: j.employment_type, salary: j.salary, openings: j.openings,
      summary: j.summary, description: j.description, responsibilities: j.responsibilities, qualifications: j.qualifications, skills: j.skills, benefits: j.benefits,
      status: j.status, statusLabel: JOB_STATUS[String(j.status)] ?? String(j.status), published: j.published_at, closing: j.closing_date, created: j.created_at,
      byClient: String(j.created_by ?? '').endsWith('(client)'), editable: ['pending', 'draft'].includes(String(j.status)) && String(j.created_by ?? '').endsWith('(client)'),
      applications: totals.find((t) => t.job_id === j.id)?.n ?? 0,
      byStage: Object.fromEntries(CLIENT_STAGES.map(([k]) => [k, cands.filter((x) => x.jobId === j.id && x.stage === k).length])),
    })),
    candidates: cands,
    interviews,
    team: team.map((t) => ({ id: t.id, name: t.name, email: t.email, role: t.client_role, status: t.status, lastSeen: t.last_seen_at, me: t.id === a.id })),
    fields: (await env.DB.prepare(`SELECT DISTINCT field FROM jobs WHERE field IS NOT NULL AND field <> '' ORDER BY field LIMIT 60`).all<{ field: string }>()).results.map((r) => r.field),
    password: { set: !!a.password_hash, at: a.password_set_at, username: a.username },
  }
}

const respond = async (c: Ctx, status = 200) => json({ ok: true, ...(await dashboard(c)) }, status)
const teamNames = async (env: Env, e: EnquiryRow) => {
  const j = e.job_id ? await env.DB.prepare('SELECT recruiter, hiring_manager FROM jobs WHERE id = ?').bind(e.job_id).first<{ recruiter: string | null; hiring_manager: string | null }>() : null
  return [e.owner, j?.recruiter, j?.hiring_manager].filter(Boolean) as string[]
}

const JOB_FIELDS = ['title', 'field', 'location', 'work_mode', 'employment_type', 'salary', 'summary', 'description', 'responsibilities', 'qualifications', 'skills', 'benefits'] as const
const JOB_MAX: Record<string, number> = { title: 120, field: 80, location: 120, work_mode: 40, employment_type: 60, salary: 120, summary: 400, description: 8000, responsibilities: 4000, qualifications: 4000, skills: 2000, benefits: 2000 }
const LISTS = ['responsibilities', 'qualifications', 'skills', 'benefits']

function jobInput(b: Record<string, unknown>) {
  const v: Record<string, string | number | null> = {}
  for (const k of JOB_FIELDS) {
    const raw = clean(b[k], JOB_MAX[k], true)
    // Lists are kept one item per line, as the team’s editor does.
    v[k] = (LISTS.includes(k) ? raw.split(/\n+/).map((x) => x.replace(/^[\s•\-*]+/, '').trim()).filter(Boolean).slice(0, 30).join('\n') : raw) || null
  }
  v.openings = Math.min(Math.max(Math.trunc(Number(b.openings) || 1), 1), 999)
  v.closing_date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.closing_date ?? '')) ? String(b.closing_date) : null
  return v
}

async function context(env: Env, s: Settings, a: Account): Promise<Ctx | null> {
  const company = await env.DB.prepare('SELECT id, name, portal_access, plan, plan_until, plan_features, plan_seats FROM companies WHERE id = ?').bind(a.company_id).first<Company>()
  if (!company) return null
  const plan = companyPlan(s, company)
  return { env, s, a, company, who: `${a.name || a.email} (${company.name})`, full: company.portal_access === 'full' && plan.features.fullAccess, manager: a.client_role !== 'viewer', plan }
}

/** The employer's whole portal page, for responses outside this module (password changes and so on). */
export async function employerData(env: Env, s: Settings, a: Account) {
  const c = await context(env, s, a)
  return c ? dashboard(c) : null
}

/** Returns a response for the employer's recruiting routes, or null when the path isn't one of them. */
export async function employerRoute(req: Request, env: Env, s: Settings, sub: string, a: Account, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const c = await context(env, s, a)
  if (!c) return fail('Your company is no longer set up in the portal. Please contact us.', 403)
  const { company, manager } = c
  const get = req.method === 'GET'
  if (sub === '' && get) return respond(c)
  if (!get && !manager) return fail('You can look at everything here, but only a manager at your company can make changes.', 403)

  // ---------- candidates ----------
  const cand = sub.match(/^\/candidate\/([A-Z0-9-]{3,24})(?:\/(stage|note|interview|message))?$/)
  if (cand) {
    const [row] = await candidates(c, cand[1])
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
      return json({
        ok: true, candidate: row, answers, message: c.full ? e.message : null,
        notes: [...notes.map((n) => ({ author: n.author, note: n.note, rating: n.rating, at: n.created_at })),
          ...old.map((f) => ({ author: f.author, note: [{ interview: 'Would like to interview', maybe: 'Maybe', decline: 'Not for us' }[f.decision] ?? f.decision, f.note].filter(Boolean).join(': '), rating: null, at: f.created_at }))]
          .sort((x, y) => y.at.localeCompare(x.at)),
        slots: slots.filter((x) => !x.enquiry_id || x.enquiry_id === row.id).map((x) => ({ date: x.starts_on, time: x.starts_at, minutes: x.minutes, format: x.format, location: x.location, link: x.meeting_link, booked: x.enquiry_id === row.id })),
      })
    }
    const need: Record<string, [PlanFeature, string]> = { stage: ['pipeline', 'Moving candidates through your pipeline'], note: ['notes', 'Notes and ratings'], interview: ['interviews', 'Proposing interview times'], message: ['messages', 'Messaging candidates'] }
    if (cand[2] && !c.plan.features[need[cand[2]][0]]) return UPGRADE(c, need[cand[2]][1])
    if (cand[2] === 'message' && req.method === 'POST') {
      const b = await body()
      const text = clean(b.body, 5000, true)
      if (text.length < 5) return fail('Write your message.')
      if (await overLimit(env, `pmsg:${a.id}`, 60, 86400)) return fail('You have sent many messages today. Please try again tomorrow.', 429)
      await replyToContact(env, e, `${text}

${a.name || a.email}, ${company.name}
(sent through ${s.senderName})`, `${a.name || a.email} (${company.name})`)
      await logEvent(env, row.id, `${c.who} emailed the candidate from the employer portal`, c.who)
      return respond(c)
    }
    if (cand[2] === 'stage' && req.method === 'POST') {
      const b = await body()
      const to = String(b.stage)
      if (!STAGE_LABEL[to] || (to === 'new' && !c.full)) return fail('Choose a stage.')
      if (to === row.stage) return respond(c)
      await env.DB.prepare('UPDATE enquiries SET client_stage = ?, client_stage_at = ? WHERE id = ?').bind(to, nowIso(), row.id).run()
      await logEvent(env, row.id, `${c.who} moved the candidate to “${STAGE_LABEL[to]}” in the employer portal`, c.who)
      if (['interview', 'offer', 'hired', 'declined'].includes(to)) {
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
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ')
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
      if (['new', 'shortlisted'].includes(row.stage)) await env.DB.prepare('UPDATE enquiries SET client_stage = ?, client_stage_at = ? WHERE id = ?').bind('interview', nowIso(), row.id).run()
      await logEvent(env, row.id, `${c.who} offered ${times.length} interview ${times.length === 1 ? 'time' : 'times'} from the employer portal`, c.who)
      await notify(env, { names: await teamNames(env, e), perm: 'jobs.manage' }, { kind: 'application', title: `${company.name} invited ${row.name} to interview`, body: row.job, link: `#/${row.ref}` })
      return respond(c, 201)
    }
    return fail('Not found', 404)
  }

  const cv = sub.match(/^\/cv\/([A-Z0-9-]{3,24})$/)
  if (cv && get) {
    if (!c.plan.features.cvDownload) return UPGRADE(c, 'Downloading CVs')
    const [row] = await candidates(c, cv[1])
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
  if ((sub === '/jobs' || sub.startsWith('/jobs/')) && !get && !c.plan.features.postJobs) return UPGRADE(c, 'Posting vacancies')
  if (sub === '/jobs' && req.method === 'POST') {
    const v = jobInput(await body())
    if (!v.title) return fail('Enter the job title.')
    if (!v.description && !v.summary) return fail('Describe the role: a short summary or the full description.')
    if (await overLimit(env, `pjob:${a.id}`, 15, 86400)) return fail('You have posted several vacancies today. Please contact us.', 429)
    const ref = await nextRef(env)
    const by = `${a.name || a.email} (client)`
    const res = await env.DB.prepare(`INSERT INTO jobs (slug, ref, title, field, location, work_mode, employment_type, salary, openings, summary, description, responsibilities, qualifications, skills, benefits,
        closing_date, status, created_by, requested_by, request_reason, client_company_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`)
      .bind(`${slugify(String(v.title))}-${randomHex(2)}`, ref, v.title, v.field, v.location, v.work_mode, v.employment_type, v.salary, v.openings, v.summary, v.description,
        v.responsibilities, v.qualifications, v.skills, v.benefits, v.closing_date, by, by, `Posted by ${a.name || a.email} at ${company.name} in the employer portal. Review it, then publish.`, company.id).run()
    const id = Number(res.meta.last_row_id)
    await logActivity(env, c.who, 'created', 'job', id, `Vacancy posted by ${company.name} for review: ${v.title} (${ref})`, { source: 'website', category: 'recruitment' })
    await notify(env, { perm: 'jobs.manage' }, { kind: 'approval', title: `${company.name} posted a vacancy for review: ${v.title}`, body: `${v.openings} position${v.openings === 1 ? '' : 's'} · from ${a.name || a.email}`, link: `#/jobs/${id}` })
    return respond(c, 201)
  }
  const job = sub.match(/^\/jobs\/(\d+)(\/close)?$/)
  if (job) {
    const j = await env.DB.prepare('SELECT id, title, status, created_by FROM jobs WHERE id = ? AND client_company_id = ?').bind(Number(job[1]), company.id).first<{ id: number; title: string; status: string; created_by: string | null }>()
    if (!j) return fail('Vacancy not found', 404)
    if (!job[2] && req.method === 'PUT') {
      if (!['pending', 'draft'].includes(j.status) || !j.created_by?.endsWith('(client)')) return fail('This vacancy is already published. Ask our team for any change.')
      const v = jobInput(await body())
      if (!v.title) return fail('Enter the job title.')
      await env.DB.prepare(`UPDATE jobs SET title = ?, field = ?, location = ?, work_mode = ?, employment_type = ?, salary = ?, openings = ?, summary = ?, description = ?, responsibilities = ?,
          qualifications = ?, skills = ?, benefits = ?, closing_date = ?, status = 'pending', updated_at = ? WHERE id = ?`)
        .bind(v.title, v.field, v.location, v.work_mode, v.employment_type, v.salary, v.openings, v.summary, v.description, v.responsibilities, v.qualifications, v.skills, v.benefits, v.closing_date, nowIso(), j.id).run()
      if (j.status === 'draft') await notify(env, { perm: 'jobs.manage' }, { kind: 'approval', title: `${company.name} sent their vacancy back for review: ${v.title}`, body: `Changed by ${a.name || a.email}`, link: `#/jobs/${j.id}` })
      await logActivity(env, c.who, 'updated', 'job', j.id, `${company.name} changed their vacancy before review: ${v.title}`, { source: 'website', category: 'recruitment' })
      return respond(c)
    }
    if (job[2] && req.method === 'POST') {
      if (j.status === 'closed') return respond(c)
      await env.DB.prepare(`UPDATE jobs SET status = 'closed', updated_at = ? WHERE id = ?`).bind(nowIso(), j.id).run()
      await logActivity(env, c.who, 'updated', 'job', j.id, `${company.name} closed their vacancy: ${j.title}`, { source: 'website', category: 'recruitment' })
      await notify(env, { perm: 'jobs.manage' }, { kind: 'application', title: `${company.name} closed a vacancy: ${j.title}`, body: 'It no longer shows on the website.', link: `#/jobs/${j.id}` })
      return respond(c)
    }
    return fail('Not found', 404)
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

/** Sample data for the demo employer, in the same shape as the real dashboard. */
export function demoEmployer(s: Settings, a: Account) {
  const ago = (n: number) => new Date(Date.now() - n * 86400e3).toISOString()
  const ahead = (n: number) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10)
  const cand = (n: number, name: string, jobId: number, job: string, stage: string, extra: Partial<Record<string, string>>, rating: number | null = null, interview: { date: string; time: string; booked: boolean } | null = null) => ({
    id: -n, ref: `DEMO-${100 + n}`, name, jobId, job, stage, stageAt: ago(n), applied: ago(n + 6), shared: ago(n + 2), location: extra.location ?? 'Nairobi', experience: extra.experience ?? '4 years',
    education: extra.education ?? 'BCom', skills: extra.skills ?? 'Customer care, Excel', summary: 'Made-up candidate for the demo.', notice: '1 month', salary: '', email: 'candidate@example.com', phone: '+254 700 000 000',
    cv: false, notes: rating ? 1 : 0, rating, interview,
  })
  const candidates = [
    cand(1, 'Sample Candidate A', 1, 'Customer Success Lead', 'shortlisted', { experience: '6 years leading support teams', skills: 'Team leadership, Zendesk' }, 4),
    cand(2, 'Sample Candidate B', 1, 'Customer Success Lead', 'interview', { location: 'Kiambu' }, 5, { date: ahead(3), time: '10:00', booked: true }),
    cand(3, 'Sample Candidate C', 1, 'Customer Success Lead', 'new', {}),
    cand(4, 'Sample Candidate D', 1, 'Customer Success Lead', 'offer', { location: 'Remote' }, 4),
    cand(5, 'Sample Candidate E', 2, 'Finance Officer', 'new', { education: 'CPA (K)' }),
    cand(6, 'Sample Candidate F', 2, 'Finance Officer', 'declined', {}, 2),
    cand(7, 'Sample Candidate G', 2, 'Finance Officer', 'hired', { education: 'BCom, CPA (K)' }, 5),
  ]
  const job = (id: number, title: string, status: string, n: number) => ({
    id, ref: `DEMO-J${id}`, slug: null, title, field: 'Operations', location: 'Nairobi', workMode: 'On site', type: 'Permanent', salary: 'KES 120,000 – 150,000', openings: 2,
    summary: 'A sample vacancy for the demo.', description: 'Made-up description.', responsibilities: null, qualifications: null, skills: null, benefits: null,
    status, statusLabel: JOB_STATUS[status], published: status === 'open' ? ago(20) : null, closing: null, created: ago(22), byClient: true, editable: false, applications: n,
    byStage: Object.fromEntries(CLIENT_STAGES.map(([k]) => [k, candidates.filter((x) => x.jobId === id && x.stage === k).length])),
  })
  return {
    company: { name: 'Sample Company Ltd', access: 'full' },
    plan: { key: 'enterprise', name: 'Enterprise', until: null, expired: false, free: 'Starter', features: Object.fromEntries(Object.keys(PLAN_FEATURES).map((k) => [k, true])), seats: 25 },
    agency: s.senderName, contactEmail: s.senderEmail, me: { name: a.name, email: a.email, role: 'manager' },
    stages: CLIENT_STAGES.map(([key, label]) => ({ key, label })),
    jobs: [job(1, 'Customer Success Lead', 'open', 46), job(2, 'Finance Officer', 'open', 31), job(3, 'Warehouse Supervisor', 'pending', 0)],
    candidates,
    interviews: [{ id: 0, job: 'Customer Success Lead', jobId: 1, date: ahead(3), time: '10:00', minutes: 45, format: 'virtual', location: null, link: 'https://meet.example.com/demo', lead: 'Demo Employer', booked: true, candidate: { ref: 'DEMO-102', name: 'Sample Candidate B' } }],
    team: [{ id: 0, name: 'Demo Employer', email: a.email, role: 'manager', status: 'active', lastSeen: ago(0), me: true }, { id: -1, name: 'Sample Colleague', email: 'colleague@example.com', role: 'viewer', status: 'active', lastSeen: ago(3), me: false }],
    fields: ['Finance', 'Operations', 'Sales'],
    password: { set: true, at: null, username: a.username },
  }
}
