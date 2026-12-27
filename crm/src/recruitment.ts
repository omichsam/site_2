// Recruitment: vacancies (with approval), their pipeline, and the talent pool.
import { diff, logActivity } from './activity'
import type { User } from './auth'
import { stageOf } from './enquiries'
import { notify } from './notify'
import { can, canSee, denied, inboxScope } from './permissions'
import { type FormFields, type Question, type ScreenCriterion, type Settings, settings, validCriteria, validFormFields, validQuestions, validScreening } from './settings'
import { sendRegrets } from './hiring'
import { tellEmployerVacancy, type VacancyNews } from './employer-mail'
import { siteCors } from './features'
import { type Env, clean, fail, isEmail, json, nowIso, overLimit, randomHex } from './util'

export type JobStatus = 'draft' | 'pending' | 'approved' | 'open' | 'paused' | 'closed'
export interface JobRow {
  id: number; slug: string; ref: string | null; title: string; field: string | null; department: string | null; location: string | null; work_mode: string | null
  employment_type: string | null; salary: string | null; currency: string | null; salary_min: number | null; salary_max: number | null; salary_period: string | null; show_salary: number
  openings: number | null; summary: string | null; description: string | null
  responsibilities: string | null; qualifications: string | null; education: string | null; certifications: string | null; skills: string | null; benefits: string | null
  reporting_line: string | null; experience: string | null; competencies: string | null; criteria: string | null; screening: string | null; required_docs: string | null
  form_std: number; form_version: number; questions: string | null; form_fields: string | null
  pending_changes?: string | null; pending_changes_at?: string | null; pending_changes_by?: string | null
  hiring_manager: string | null; recruiter: string | null; opening_date: string | null; closing_date: string | null; interview_from: string | null; interview_to: string | null
  requested_by: string | null; request_reason: string | null; budget: string | null; approver: string | null; approval_note: string | null
  apply_method: string | null; apply_url: string | null; apply_email: string | null; apply_cv: string | null; apply_forward: string | null; apply_hook: string | null
  status: JobStatus; outcome: string | null; close_note: string | null; closed_at: string | null
  published_at: string | null; submitted_at: string | null; approved_by: string | null; approved_at: string | null; created_by: string | null; created_at: string; updated_at: string
}
export const JOB_STATUSES: JobStatus[] = ['draft', 'pending', 'approved', 'open', 'paused', 'closed']
const STATUS_NAME: Record<JobStatus, string> = { draft: 'Draft', pending: 'Waiting for approval', approved: 'Approved', open: 'Published', paused: 'Paused', closed: 'Closed' }
export const OUTCOMES: Record<string, string> = { filled: 'Filled', partly: 'Partly filled', not_filled: 'Not filled', cancelled: 'Cancelled' }

/** The salary as shown on the website: the note, or the range when it may be shown. */
export function salaryText(j: Pick<JobRow, 'salary' | 'currency' | 'salary_min' | 'salary_max' | 'salary_period' | 'show_salary'>) {
  if (j.salary) return j.salary
  if (!j.show_salary || (!j.salary_min && !j.salary_max)) return null
  const n = (v: number | null) => (v ? v.toLocaleString('en-US') : '')
  const range = j.salary_min && j.salary_max && j.salary_min !== j.salary_max ? `${n(j.salary_min)}–${n(j.salary_max)}` : n(j.salary_min || j.salary_max)
  return `${j.currency || 'KES'} ${range} ${j.salary_period === 'year' ? 'a year' : 'a month'}`
}
const NAIROBI = 3 * 3600 * 1000
const today = () => new Date(Date.now() + NAIROBI).toISOString().slice(0, 10)
const parse = <T>(s: string | null, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback } catch { return fallback } }
/** Lines of text (one item per line), as a list. */
const lines = (s: string | null) => (s ?? '').split('\n').map((x) => x.replace(/^[\s•\-*]+/, '').trim()).filter(Boolean)

export interface AppForm { fields: FormFields; questions: Question[] }

/**
 * The form a job asks, as set up now. Without its own questions: the company's standard form.
 * With its own: the company's standard questions first (unless switched off), then the job's.
 */
export function jobForm(s: Settings, job: JobRow | null): AppForm {
  // General CVs (no vacancy) ask only the core questions.
  if (!job) return { fields: s.recruitment.formFields, questions: [] }
  const fields = job.form_fields ? validFormFields(parse(job.form_fields, {})) : s.recruitment.formFields
  if (job.questions == null) return { fields, questions: s.recruitment.defaultQuestions }
  const own = parse<Question[]>(job.questions, [])
  const std = job.form_std ? s.recruitment.defaultQuestions.filter((d) => !own.some((o) => o.id === d.id)) : []
  return { fields, questions: [...std, ...own] }
}

/** The form applicants see: the copy frozen when the job was published, else the current one. */
export async function liveForm(env: Env, s: Settings, job: JobRow): Promise<{ form: AppForm; version: number | null }> {
  if (job.form_version) {
    const row = await env.DB.prepare('SELECT form FROM job_form_versions WHERE job_id = ? AND version = ?').bind(job.id, job.form_version).first<{ form: string }>()
    if (row) return { form: parse<AppForm>(row.form, jobForm(s, job)), version: job.form_version }
  }
  return { form: jobForm(s, job), version: null }
}

/** Freezes the job's form as a new version when it differs from the last one. Called when a job goes live and when a live job changes. */
async function freezeForm(env: Env, s: Settings, jobId: number, by: string) {
  const job = await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(jobId).first<JobRow>()
  if (!job) return
  const now = JSON.stringify(jobForm(s, job))
  const last = job.form_version ? await env.DB.prepare('SELECT form FROM job_form_versions WHERE job_id = ? AND version = ?').bind(job.id, job.form_version).first<{ form: string }>() : null
  if (last?.form === now) return
  const version = (job.form_version || 0) + 1
  await env.DB.batch([
    env.DB.prepare('INSERT INTO job_form_versions (job_id, version, form, created_by) VALUES (?, ?, ?, ?)').bind(job.id, version, now, by),
    env.DB.prepare('UPDATE jobs SET form_version = ? WHERE id = ?').bind(version, job.id),
  ])
}

/** What applicants are scored on for this job. */
export const criteriaOf = (s: Settings, job: { criteria: string | null } | null) => {
  const own = job?.criteria ? validCriteria(parse(job.criteria, [])) : []
  return own.length ? own : s.recruitment.criteria
}

/** How applications to this job are screened. */
export const screeningOf = (s: Settings, job: { screening: string | null } | null): ScreenCriterion[] => {
  const own = job?.screening ? validScreening(parse(job.screening, [])) : []
  return own.length ? own : s.recruitment.screening
}
const refTaken = async (env: Env, ref: string, id: number) => !!(await env.DB.prepare('SELECT id FROM jobs WHERE ref = ? AND id <> ?').bind(ref, id).first())

/** What the website may show about a job. */
function publicJob(j: JobRow, form: AppForm) {
  return {
    slug: j.slug, title: j.title, field: j.field ?? '', department: j.department, location: j.location ?? '', workMode: j.work_mode, employmentType: j.employment_type ?? '',
    salary: salaryText(j), openings: j.openings, summary: j.summary ?? '', description: j.description, reportingLine: j.reporting_line, experience: j.experience,
    responsibilities: lines(j.responsibilities), qualifications: [...lines(j.education), ...lines(j.qualifications), ...lines(j.certifications)], skills: lines(j.skills), competencies: lines(j.competencies), benefits: lines(j.benefits),
    closingDate: j.closing_date, datePosted: (j.published_at ?? j.created_at).slice(0, 10),
    form: publicForm(form), apply: applyOf(j),
  }
}
/**
 * How people apply (Post a job → How people apply): through this portal (with a CV file, a link to
 * it, or either), on the employer's own page, or by email. The copy and system addresses stay private.
 */
export const applyOf = (j: Pick<JobRow, 'apply_method' | 'apply_url' | 'apply_email' | 'apply_cv'>) =>
  j.apply_method === 'link' && j.apply_url ? { method: 'link' as const, url: j.apply_url }
    : j.apply_method === 'email' && j.apply_email ? { method: 'email' as const, email: j.apply_email }
      : { method: 'portal' as const, cv: (j.apply_cv === 'link' || j.apply_cv === 'either' ? j.apply_cv : 'upload') as 'upload' | 'link' | 'either' }
/** The form without what only the team should see (preferred answers). */
const publicForm = (f: AppForm) => ({ fields: f.fields, questions: f.questions.map(({ preferred: _p, source: _s, ...q }) => q) })

// ---------- public ----------

/** GET /api/jobs: published vacancies, and the form for a general CV. */
export async function publicJobs(req: Request, env: Env) {
  const cors = (await siteCors(req, env, 'GET, OPTIONS')) ?? {}
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  const s = await settings(env)
  // Jobs past their closing date stop showing on their own.
  const rows = await env.DB.prepare(`SELECT j.*, v.form AS frozen FROM jobs j LEFT JOIN job_form_versions v ON v.job_id = j.id AND v.version = j.form_version
    WHERE j.status = 'open' AND (j.closing_date IS NULL OR j.closing_date >= ?) ORDER BY j.published_at DESC`).bind(today()).all<JobRow & { frozen: string | null }>()
  const jobs = rows.results.map((j) => publicJob(j, j.frozen ? parse<AppForm>(j.frozen, jobForm(s, j)) : jobForm(s, j)))
  return json({ ok: true, jobs, form: publicForm({ fields: s.recruitment.formFields, questions: [] }) }, 200, { ...cors, 'cache-control': 'public, max-age=60' })
}

/** Everything about the published vacancies that the website is built with, as text: when it differs, the pages,
 *  the sitemap and what Google reads are out of date (cms.ts jobsRebuild). The form is not part of a build. */
export async function builtJobs(env: Env) {
  const rows = (await env.DB.prepare(`SELECT * FROM jobs WHERE status = 'open' AND (closing_date IS NULL OR closing_date >= ?) ORDER BY slug`).bind(today()).all<JobRow>()).results
  return JSON.stringify(rows.map((j) => ({ ...publicJob(j, { fields: {} as FormFields, questions: [] }), form: undefined })))
}

/** A published job by slug, for linking a CV form submission to it. */
export const openJobBySlug = (env: Env, slug: string) =>
  slug ? env.DB.prepare(`SELECT * FROM jobs WHERE slug = ? AND status = 'open' AND (closing_date IS NULL OR closing_date >= ?)`).bind(slug, today()).first<JobRow>() : Promise.resolve(null)

/**
 * The answers to a form's questions, from the website form (q_<id>). Follow-up questions whose
 * condition isn't met are skipped. get(name, question) returns the text (several answers joined by "; ").
 * Returns label → answer, the questions answered differently from the preferred answer, the file
 * questions that were asked, or a message to show.
 */
export function readAnswers(questions: Question[], get: (name: string, q: Question) => string, hasFile: (name: string) => boolean):
  { answers: Record<string, string>; flags: string[]; knockouts: string[]; files: Question[] } | string {
  const answers: Record<string, string> = {}
  const flags: string[] = []
  const knockouts: string[] = []
  const files: Question[] = []
  const given: Record<string, string> = {}
  const shown = new Set<string>()
  for (const q of questions) {
    if (q.showIf && (!shown.has(q.showIf.q) || given[q.showIf.q] !== q.showIf.equals)) continue
    shown.add(q.id)
    const name = `q_${q.id}`
    if (q.type === 'file') {
      if (q.required && !hasFile(name)) return `Please attach: ${q.label}`
      if (hasFile(name)) files.push(q)
      continue
    }
    let v = get(name, q)
    if (q.type === 'yesno' && v && !['Yes', 'No'].includes(v)) v = ''
    if ((q.type === 'choice' || q.type === 'dropdown') && v && !q.options.includes(v)) v = ''
    if (q.type === 'multi' && v) v = v.split('; ').filter((x) => q.options.includes(x)).join('; ')
    if (q.type === 'number' && v && !/^-?\d+(\.\d+)?$/.test(v)) return `“${q.label}” needs a number.`
    if (q.type === 'date' && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return `“${q.label}” needs a date.`
    if (q.type === 'rating' && v && !/^[1-5]$/.test(v)) v = ''
    if (q.required && !v) return `Please answer: ${q.label}`
    given[q.id] = v
    if (v) answers[q.label] = q.type === 'rating' ? `${v} of 5` : v
    if (q.preferred && v && v !== q.preferred) { flags.push(q.label); if (q.knockout) knockouts.push(q.label) }
  }
  return { answers, flags, knockouts, files }
}

// ---------- signed in: jobs ----------

export function slugify(title: string) {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 60) || 'job'
  return `${base}-${randomHex(2)}`
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const money = (v: unknown) => { const n = Math.round(Number(String(v ?? '').replace(/[^\d.]/g, ''))); return Number.isFinite(n) && n > 0 && n < 1e10 ? n : null }

/** A vacancy from the editor: database columns → values, or a message to show. */
export function readJob(input: Record<string, unknown>) {
  const text = (k: string, max: number) => clean(input[k], max, true)
  const date = (k: string) => (DATE.test(clean(input[k], 10)) ? clean(input[k], 10) : null)
  const openings = Number(input.openings || 0)
  const docs = Array.isArray(input.requiredDocs) ? [...new Set(input.requiredDocs.map((x) => clean(x, 80)).filter(Boolean))].slice(0, 20) : null
  const screening = Array.isArray(input.screening) ? validScreening(input.screening) : null
  const cols: JobCols = {
    ref: clean(input.ref, 30) || null,
    title: clean(input.title, 120),
    field: clean(input.field, 80) || null, department: clean(input.department, 80) || null, location: clean(input.location, 120) || null, work_mode: clean(input.workMode, 40) || null,
    employment_type: clean(input.employmentType, 60) || null, salary: clean(input.salary, 120) || null,
    currency: clean(input.currency, 6).toUpperCase() || null, salary_min: money(input.salaryMin), salary_max: money(input.salaryMax),
    salary_period: input.salaryPeriod === 'year' ? 'year' : 'month', show_salary: input.showSalary ? 1 : 0,
    openings: Number.isInteger(openings) && openings > 0 && openings < 1000 ? openings : null,
    summary: clean(input.summary, 400) || null, description: text('description', 8000) || null, responsibilities: text('responsibilities', 4000) || null,
    qualifications: text('qualifications', 4000) || null, education: text('education', 2000) || null, certifications: text('certifications', 2000) || null,
    skills: text('skills', 2000) || null, benefits: text('benefits', 2000) || null,
    reporting_line: clean(input.reportingLine, 120) || null, experience: text('experience', 1000) || null, competencies: text('competencies', 2000) || null,
    criteria: Array.isArray(input.criteria) && validCriteria(input.criteria).length ? JSON.stringify(validCriteria(input.criteria)) : null,
    screening: screening && screening.length ? JSON.stringify(screening) : null,
    required_docs: docs && docs.length ? JSON.stringify(docs) : null,
    form_std: input.formStd === false ? 0 : 1,
    hiring_manager: clean(input.hiringManager, 60) || null, recruiter: clean(input.recruiter, 60) || null,
    opening_date: date('openingDate'), closing_date: date('closingDate'), interview_from: date('interviewFrom'), interview_to: date('interviewTo'),
    requested_by: clean(input.requestedBy, 60) || null, request_reason: text('requestReason', 2000) || null, budget: clean(input.budget, 120) || null,
    approver: clean(input.approver, 60) || null,
    client_company_id: Number.isInteger(Number(input.clientCompanyId)) && Number(input.clientCompanyId) > 0 ? Number(input.clientCompanyId) : null,
    questions: null, form_fields: null,
    ...applyCols(input),
  }
  const status = (JOB_STATUSES as string[]).includes(String(input.status)) ? (String(input.status) as JobStatus) : 'draft'
  if (!cols.title) return 'Enter the job title.'
  const applyProblem = checkApply(cols)
  if (applyProblem) return applyProblem
  if (cols.salary_min && cols.salary_max && Number(cols.salary_min) > Number(cols.salary_max)) return 'The lowest salary is higher than the highest. Check the salary range.'
  if (cols.opening_date && cols.closing_date && cols.opening_date > cols.closing_date) return 'The closing date is before the opening date.'
  if (cols.interview_from && cols.interview_to && cols.interview_from > cols.interview_to) return 'The interview period ends before it starts.'
  // null: use the defaults from Settings → Hiring process.
  if (input.questions !== undefined && input.questions !== null) {
    const q = validQuestions(input.questions)
    if (typeof q === 'string') return q
    cols.questions = JSON.stringify(q)
  }
  if (input.formFields) cols.form_fields = JSON.stringify(validFormFields(input.formFields))
  return { cols, status }
}
type JobCols = Record<(typeof EDIT_COLS)[number], string | number | null>
/** Columns the editor writes (all of readJob's). */
const EDIT_COLS = ['ref', 'title', 'field', 'department', 'location', 'work_mode', 'employment_type', 'salary', 'currency', 'salary_min', 'salary_max', 'salary_period', 'show_salary',
  'openings', 'summary', 'description', 'responsibilities', 'qualifications', 'education', 'certifications', 'skills', 'benefits', 'reporting_line', 'experience', 'competencies',
  'criteria', 'screening', 'required_docs', 'form_std', 'hiring_manager', 'recruiter', 'opening_date', 'closing_date', 'interview_from', 'interview_to',
  'requested_by', 'request_reason', 'budget', 'approver', 'questions', 'form_fields', 'client_company_id',
  'apply_method', 'apply_url', 'apply_email', 'apply_cv', 'apply_forward', 'apply_hook'] as const

/** How people apply, from the editor (camelCase): only what the chosen way needs is kept. */
function applyCols(input: Record<string, unknown>) {
  const method = input.applyMethod === 'link' || input.applyMethod === 'email' ? input.applyMethod : 'portal'
  const portal = method === 'portal'
  return {
    apply_method: portal ? null : method,
    apply_url: method === 'link' ? clean(input.applyUrl, 500) || null : null,
    apply_email: method === 'email' ? clean(input.applyEmail, 254).toLowerCase() || null : null,
    apply_cv: portal && (input.applyCv === 'link' || input.applyCv === 'either') ? input.applyCv : null,
    apply_forward: portal ? clean(input.applyForward, 254).toLowerCase() || null : null,
    apply_hook: portal ? clean(input.applyHook, 500) || null : null,
  }
}
const WEB = /^https?:\/\/[^\s<>"]+\.[^\s<>"]+$/i
function checkApply(c: Record<string, string | number | null>) {
  if (c.apply_method === 'link' && !WEB.test(String(c.apply_url ?? ''))) return 'Enter the full address of the page where people apply, starting with https://'
  if (c.apply_method === 'email' && !isEmail(String(c.apply_email ?? ''))) return 'Enter the email address where applications should go.'
  if (c.apply_forward && !isEmail(String(c.apply_forward))) return 'Enter a valid email address for the copy of each application, or leave it empty.'
  if (c.apply_hook && !/^https:\/\/[^\s<>"]+\.[^\s<>"]+$/i.test(String(c.apply_hook))) return 'Your system’s address must start with https://'
  return null
}

/** The next free reference number, VAC-<year>-<nnn>. */
export async function nextRef(env: Env) {
  const year = today().slice(0, 4)
  const row = await env.DB.prepare(`SELECT ref FROM jobs WHERE ref LIKE ? ORDER BY ref DESC LIMIT 1`).bind(`VAC-${year}-%`).first<{ ref: string }>()
  const n = row ? Number(row.ref.split('-').pop()) || 0 : 0
  return `VAC-${year}-${String(n + 1).padStart(3, '0')}`
}

/** Checks before a vacancy goes on the website (or is sent for approval). */
function readyProblem(j: { summary: string | number | null; description: string | number | null; closing_date: string | number | null }) {
  if (!j.summary) return 'Add a short summary before publishing: it is shown on the job card.'
  if (!j.description) return 'Add a description before publishing.'
  if (j.closing_date && j.closing_date < today()) return 'The closing date has passed. Choose a later date or leave it empty.'
  return null
}

/**
 * What a requested status becomes for this person. Without "Approve and publish vacancies"
 * (and with approval switched on), publishing becomes a request for approval.
 */
function allowedStatus(me: User, s: Settings, from: JobStatus, to: JobStatus): JobStatus | string {
  const approver = can(me, 'jobs.publish')
  const publisher = approver || !s.recruitment.requireApproval
  // An approved vacancy can be published by the people running the recruitment.
  if (to === 'open' && !publisher && !['approved', 'open'].includes(from)) return from === 'paused' ? 'Only people who can approve vacancies can resume them.' : 'pending'
  if (to === 'approved') {
    if (!approver) return 'Only people who can approve vacancies can approve one.'
    if (!['pending', 'draft', 'approved'].includes(from)) return 'Only a draft or a vacancy waiting for approval can be approved.'
  }
  if (to === 'paused' && from !== 'open' && from !== 'paused') return 'Only a published vacancy can be paused.'
  if (to === 'paused' && !publisher) return 'Only people who can approve vacancies can pause them.'
  return to
}

/** Emails the employer about their vacancy. The change stands, so nothing would send a failed email again: the
 *  person who made the change is told to pass it on. */
async function tellVacancy(env: Env, me: User, job: { id: number; title: string; created_by: string | null; client_company_id?: number | null }, news: VacancyNews, note = '') {
  const unsent = await tellEmployerVacancy(env, job, news, note)
  const what = { open: 'it is live', draft: 'it needs changes', closed: 'it is closed', applied: 'their changes were made', declined: 'their changes were not made' }[news]
  if (unsent.length) await notify(env, { names: [me.name] }, { kind: 'returned', title: `The employer was not emailed: ${job.title}`, body: `The email that ${what} could not be sent to ${unsent.join(', ')}. Please tell them yourself.`, link: `#/jobs/${job.id}` })
}

async function afterStatus(env: Env, me: User, job: { id: number; title: string; created_by: string | null; approver?: string | null; recruiter?: string | null; requested_by?: string | null; client_company_id?: number | null }, from: JobStatus | null, to: JobStatus, note = '') {
  if (from === to) return
  // A vacancy an employer posted: they hear when it goes live, comes back to them for changes, or is closed.
  const link = `#/jobs/${job.id}`
  if (to === 'open' && from !== 'paused') await tellVacancy(env, me, job, 'open')
  else if (to === 'draft' && from === 'pending') await tellVacancy(env, me, job, 'draft', note)
  else if (to === 'closed') await tellVacancy(env, me, job, 'closed')
  const team = [job.created_by, job.recruiter, job.requested_by]
  if (to === 'pending') {
    const title = `Vacancy waiting for approval: ${job.title}`
    const body = `Sent by ${me.name}${note ? ` · ${note}` : ''}`
    // A chosen approver hears about it; otherwise everyone who can approve.
    if (job.approver) await notify(env, { names: [job.approver] }, { kind: 'approval', title, body, link }, me.name)
    else await notify(env, { perm: 'jobs.publish' }, { kind: 'approval', title, body, link }, me.name)
  }
  if (from === 'pending' && to === 'approved') await notify(env, { names: team }, { kind: 'approved', title: `Approved: ${job.title}`, body: `Approved by ${me.name}${note ? ` · ${note}` : ''}. It can now be published.`, link }, me.name)
  if (from === 'pending' && to === 'open') await notify(env, { names: team }, { kind: 'approved', title: `Published: ${job.title}`, body: `Approved by ${me.name}. It now shows on the Careers page.`, link }, me.name)
  if (from === 'pending' && to === 'draft') await notify(env, { names: team }, { kind: 'returned', title: `Returned for changes: ${job.title}`, body: note || `${me.name} sent it back as a draft.`, link }, me.name)
}

const JUST_CHANGED = 'Someone has just changed this vacancy’s status. Reload the page to see it, then try again.'
const IMPORT_MAX = 100
/** Names for the activity log's before-and-after view. */
export const JOB_LABELS: Record<string, string> = { ref: 'Reference', title: 'Job title', field: 'Career field', department: 'Department', location: 'Location', work_mode: 'Work arrangement',
  employment_type: 'Employment type', salary: 'Salary', currency: 'Currency', salary_min: 'Salary from', salary_max: 'Salary to', salary_period: 'Salary period', show_salary: 'Salary shown',
  openings: 'Positions', summary: 'Summary', description: 'Description', responsibilities: 'Responsibilities', qualifications: 'Qualifications', education: 'Education',
  certifications: 'Certifications', skills: 'Skills', benefits: 'Benefits', reporting_line: 'Reports to', experience: 'Experience', competencies: 'Competencies',
  criteria: 'Interview scorecard', screening: 'Screening criteria', required_docs: 'Required documents', questions: 'Application questions', form_fields: 'Application form',
  hiring_manager: 'Hiring manager', recruiter: 'Recruitment officer', opening_date: 'Opening date', closing_date: 'Closing date', interview_from: 'Interviews from',
  interview_to: 'Interviews to', requested_by: 'Requested by', request_reason: 'Reason for the vacancy', budget: 'Budget', approver: 'Approver', client_company_id: 'Client company',
  apply_method: 'How to apply', apply_url: 'Application page', apply_email: 'Application email', apply_cv: 'CV', apply_forward: 'Forward applications to', apply_hook: 'Application webhook' }

/** Saves a new vacancy (from the editor, a quick post or an import). Returns what was made, or a message. */
async function createJob(env: Env, s: Settings, me: User, v: { cols: JobCols; status: JobStatus }, imported = false) {
  const status = allowedStatus(me, s, 'draft', v.status)
  if (!JOB_STATUSES.includes(status as JobStatus)) return status
  const st = status as JobStatus
  if (st === 'open' || st === 'pending' || st === 'approved') { const p = readyProblem(v.cols); if (p) return p }
  const c = { ...v.cols, ref: v.cols.ref || (await nextRef(env)), requested_by: v.cols.requested_by || me.name }
  if (await refTaken(env, String(c.ref), 0)) return `The reference ${c.ref} is already used by another vacancy.`
  const slug = slugify(String(c.title))
  const now = nowIso()
  const res = await env.DB.prepare(`INSERT INTO jobs (slug, ${EDIT_COLS.join(', ')}, status, published_at, submitted_at, approved_by, approved_at, created_by)
    VALUES (?, ${EDIT_COLS.map(() => '?').join(', ')}, ?, ?, ?, ?, ?, ?)`).bind(slug, ...EDIT_COLS.map((k) => c[k] ?? null), st,
    st === 'open' ? now : null, st === 'pending' ? now : null, st === 'open' || st === 'approved' ? me.name : null, st === 'open' || st === 'approved' ? now : null, me.name).run()
  const id = Number(res.meta.last_row_id)
  if (st === 'open') await freezeForm(env, s, id, me.name)
  await logActivity(env, me.name, 'created', 'job', id, `${imported ? 'Imported' : 'Created'} vacancy ${c.title} (${c.ref}, ${STATUS_NAME[st]})`)
  await afterStatus(env, me, { id, title: String(c.title), created_by: me.name, approver: c.approver as string | null }, null, st)
  return { id, slug, status: st, ref: c.ref }
}

/** An employer's wording changes to a live vacancy, against what the advert says now. */
function pendingChanges(job: JobRow): { key: string; label: string; from: unknown; to: unknown }[] | null {
  const raw = (job as unknown as Record<string, unknown>).pending_changes
  if (!raw) return null
  const o = parse<Record<string, unknown>>(String(raw), {})
  const cur = job as unknown as Record<string, unknown>
  const list = Object.entries(o).filter(([k]) => EDIT_COLS.includes(k as (typeof EDIT_COLS)[number])).map(([key, to]) => ({ key, label: JOB_LABELS[key] ?? key, from: cur[key] ?? null, to }))
  return list.length ? list : null
}

export async function jobsRoute(req: Request, env: Env, path: string, me: User) {
  const s = await settings(env)
  if (path === '/api/portal/jobs' && req.method === 'GET') {
    const rows = await env.DB.prepare(`SELECT j.*, (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id) AS applications,
        (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.status = 'new') AS new_applications,
        (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.status IN ('contacted','in_progress')) AS active_applications,
        (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.status = 'won') AS hired,
        (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.screen_decision = 'shortlist') AS shortlisted,
        (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.form = 'cv' AND e.screened_at IS NULL AND e.status NOT IN ('won','lost','closed')) AS to_screen,
        (SELECT COUNT(*) FROM tasks t WHERE t.job_id = j.id AND t.kind IN ('interview','assessment') AND t.done_at IS NULL AND COALESCE(t.attendance, '') <> 'cancelled') AS interviews
      FROM jobs j ORDER BY CASE j.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 WHEN 'open' THEN 2 WHEN 'paused' THEN 3 WHEN 'draft' THEN 4 ELSE 5 END, j.updated_at DESC`).all()
    return json({ ok: true, jobs: rows.results, canPublish: can(me, 'jobs.publish') || !s.recruitment.requireApproval })
  }
  if (path === '/api/portal/jobs' && req.method === 'POST') {
    if (!can(me, 'jobs.manage')) return denied('create vacancies')
    const v = readJob((await req.json().catch(() => ({}))) as Record<string, unknown>)
    if (typeof v === 'string') return fail(v)
    const out = await createJob(env, s, me, v)
    if (typeof out === 'string') return fail(out)
    return json({ ok: true, ...out }, 201)
  }
  // Several vacancies at once, from a spreadsheet. { jobs: [...], publish, check }
  // check: only report what would happen. publish: publish (or send for approval) the ones that are ready.
  if (path === '/api/portal/jobs/import' && req.method === 'POST') {
    if (!can(me, 'jobs.manage')) return denied('import vacancies')
    const b = (await req.json().catch(() => ({}))) as { jobs?: unknown; publish?: unknown; check?: unknown }
    if (!Array.isArray(b.jobs) || !b.jobs.length) return fail('There are no vacancies to import.')
    if (b.jobs.length > IMPORT_MAX) return fail(`Import at most ${IMPORT_MAX} vacancies at a time.`)
    if (!b.check && await overLimit(env, `import:${me.id}`, 10, 3600)) return fail('That’s a lot of imports in one hour. Please wait a little.', 429)
    const seen = new Set<string>()
    const rows: { row: number; title: string; ok: boolean; problem?: string; note?: string; id?: number; ref?: string; status?: JobStatus }[] = []
    for (const [i, raw] of b.jobs.entries()) {
      const input: Record<string, unknown> = { ...(raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}), status: 'draft', questions: null }
      const title = clean(input.title, 120)
      const v = readJob(input)
      if (typeof v === 'string') { rows.push({ row: i + 1, title, ok: false, problem: v }); continue }
      const ref = v.cols.ref ? String(v.cols.ref) : ''
      if (ref && (seen.has(ref) || await refTaken(env, ref, 0))) { rows.push({ row: i + 1, title, ok: false, problem: `The reference ${ref} is already used.` }); continue }
      if (ref) seen.add(ref)
      // Ready ones can go straight on (or to approval); the others stay drafts.
      let note = ''
      if (b.publish) {
        const p = readyProblem(v.cols)
        if (p) note = `Saved as a draft: ${p.replace(' before publishing', '').replace(/: it is shown on the job card\./, '.')}`
        else v.status = 'open'
      }
      if (b.check) { rows.push({ row: i + 1, title, ok: true, note }); continue }
      const out = await createJob(env, s, me, v, true)
      if (typeof out === 'string') rows.push({ row: i + 1, title, ok: false, problem: out })
      else rows.push({ row: i + 1, title, ok: true, note, id: out.id, ref: String(out.ref), status: out.status })
    }
    const made = rows.filter((r) => r.id)
    if (made.length) await logActivity(env, me.name, 'created', 'job', made[0].id!, `Imported ${made.length} ${made.length === 1 ? 'vacancy' : 'vacancies'} from a spreadsheet`)
    return json({ ok: true, rows, created: made.length, failed: rows.filter((r) => !r.ok).length })
  }
  const m = path.match(/^\/api\/portal\/jobs\/(\d+)(\/status|\/duplicate|\/close|\/changes)?$/)
  if (!m) return fail('Not found', 404)
  const job = await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(Number(m[1])).first<JobRow>()
  if (!job) return fail('Job not found', 404)

  if (!m[2] && req.method === 'GET') {
    // Applications this person may see, with their stage.
    const scope = inboxScope(me)
    const apps = await env.DB.prepare(`SELECT e.ref, e.status, e.stage, e.rating, e.created_at, e.owner, e.last_inbound_at, e.last_outbound_at, e.cv_key IS NOT NULL AS has_cv,
        e.source, e.screener, e.screen_score, e.screen_musts, e.screen_decision, e.screened_at, e.regret_sent_at, e.stage_request,
        (SELECT o.status FROM offers o WHERE o.enquiry_id = e.id ORDER BY o.id DESC LIMIT 1) AS offer,
        json_extract(e.details, '$."Screening"') AS screening, json_extract(e.details, '$."Location"') AS location, c.id AS contact_id, c.name, c.email
      FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE e.job_id = ?${scope.sql ? ` AND ${scope.sql}` : ''} ORDER BY e.created_at DESC`).bind(job.id, ...scope.binds)
      .all<{ form: string; stage: string | null; status: 'new' }>()
    const tasks = await env.DB.prepare(`SELECT t.*, e.ref, c.name AS candidate FROM tasks t LEFT JOIN enquiries e ON e.id = t.enquiry_id LEFT JOIN contacts c ON c.id = e.contact_id
      WHERE (t.job_id = ? OR e.job_id = ?) AND t.done_at IS NULL ORDER BY t.due_on IS NULL, t.due_on, t.due_time LIMIT 30`).bind(job.id, job.id).all()
    // Scorecards: the average of every score each application got, and how many people scored it.
    // Overall scorecards and every interviewer's scorecard count alike.
    const evals = await env.DB.prepare(`SELECT e.ref, v.scores FROM evaluations v JOIN enquiries e ON e.id = v.enquiry_id WHERE e.job_id = ?
      UNION ALL SELECT e.ref, f.scores FROM interview_feedback f JOIN tasks t ON t.id = f.task_id JOIN enquiries e ON e.id = t.enquiry_id WHERE e.job_id = ?`).bind(job.id, job.id).all<{ ref: string; scores: string }>()
    const criteria = criteriaOf(s, job)
    const scoreOf = new Map<string, { sum: Record<string, number>; n: Record<string, number>; people: number }>()
    for (const r of evals.results) {
      const acc = scoreOf.get(r.ref) ?? { sum: {}, n: {}, people: 0 }
      acc.people++
      for (const [k, v] of Object.entries(parse<Record<string, number>>(r.scores, {}))) if (criteria.includes(k) && v >= 1 && v <= 5) { acc.sum[k] = (acc.sum[k] ?? 0) + v; acc.n[k] = (acc.n[k] ?? 0) + 1 }
      scoreOf.set(r.ref, acc)
    }
    const summary = (ref: string) => {
      const a = scoreOf.get(ref)
      if (!a) return { score: null, scores: {}, evaluations: 0 }
      const per = Object.fromEntries(criteria.filter((c) => a.n[c]).map((c) => [c, Math.round((a.sum[c] / a.n[c]) * 10) / 10]))
      const vals = Object.values(per)
      return { score: vals.length ? Math.round((vals.reduce((x, y) => x + y, 0) / vals.length) * 10) / 10 : null, scores: per, evaluations: a.people }
    }
    const versions = await env.DB.prepare('SELECT version, created_by, created_at FROM job_form_versions WHERE job_id = ? ORDER BY version DESC LIMIT 20').bind(job.id).all()
    // The audit trail: every change to the vacancy and every decision on its applications.
    const history = await env.DB.prepare(`SELECT id, actor, action, summary, created_at FROM activity
      WHERE (entity_type = 'job' AND entity_id = ?) OR (entity_type = 'submission' AND entity_id IN (SELECT ref FROM enquiries WHERE job_id = ?)) ORDER BY id DESC LIMIT 100`).bind(String(job.id), job.id).all()
    return json({
      ok: true, job: { ...job, questions: job.questions != null ? parse(job.questions, []) : null, form_fields: job.form_fields ? parse(job.form_fields, null) : null, criteria: job.criteria ? parse(job.criteria, null) : null,
        screening: job.screening ? parse(job.screening, null) : null, required_docs: job.required_docs ? parse(job.required_docs, null) : null },
      pendingChanges: pendingChanges(job), form: jobForm(s, job), criteria, screening: screeningOf(s, job), versions: versions.results, history: history.results,
      applications: apps.results.map((a) => ({ ...a, stage: stageOf(s, { form: 'cv', stage: a.stage, status: a.status }), ...summary(String((a as { ref?: string }).ref)) })),
      tasks: tasks.results,
      canPublish: can(me, 'jobs.publish') || !s.recruitment.requireApproval,
    })
  }
  if (!can(me, 'jobs.manage') && !((m[2] === '/status' || m[2] === '/close') && can(me, 'jobs.publish'))) return denied('change vacancies')

  // The employer's wording changes to their live vacancy: put them on the advert, or decline them.
  if (m[2] === '/changes' && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const list = pendingChanges(job)
    if (!list) return fail('There are no changes waiting on this vacancy.', 409)
    // The request the person reviewed (required): if the employer changed it since, show them the new one first.
    if (!b.at || b.at !== job.pending_changes_at) return fail('The employer changed this request since you opened it. Reload the vacancy to see it.', 409)
    const note = clean(b.note, 300)
    const now = nowIso()
    if (b.action === 'apply') {
      // Checked when the employer saved them (employer.ts jobInput), so written as they are.
      // Clearing the salary text keeps the salary private: without this, a range set by our team would show instead.
      const hideSalary = list.some((x) => x.key === 'salary' && !String(x.to ?? '').trim())
      const r = await env.DB.prepare(`UPDATE jobs SET ${list.map((x) => `${x.key} = ?`).join(', ')}${hideSalary ? ', show_salary = 0' : ''}, pending_changes = NULL, pending_changes_at = NULL, pending_changes_by = NULL, updated_at = ?
          WHERE id = ? AND pending_changes_at = ?`).bind(...list.map((x) => x.to ?? null), now, job.id, b.at).run()
      if (!r.meta.changes) return fail('The employer changed this request since you opened it. Reload the vacancy to see it.', 409)
      await logActivity(env, me.name, 'updated', 'job', job.id, `Applied ${job.pending_changes_by ?? 'the employer'}’s changes to ${job.title}${note ? ` (${note})` : ''}`,
        { ref: job.ref, changes: list.map((x) => ({ field: x.label, from: x.from, to: x.to })) })
      await tellVacancy(env, me, job, 'applied')
      return json({ ok: true, applied: list.length })
    }
    if (b.action === 'decline') {
      const r = await env.DB.prepare('UPDATE jobs SET pending_changes = NULL, pending_changes_at = NULL, pending_changes_by = NULL, updated_at = ? WHERE id = ? AND pending_changes_at = ?').bind(now, job.id, b.at).run()
      if (!r.meta.changes) return fail('The employer changed this request since you opened it. Reload the vacancy to see it.', 409)
      await logActivity(env, me.name, 'updated', 'job', job.id, `Declined ${job.pending_changes_by ?? 'the employer'}’s changes to ${job.title}: ${list.map((x) => x.label).join(', ')}${note ? ` (${note})` : ''}`, { ref: job.ref })
      await tellVacancy(env, me, job, 'declined', note)
      return json({ ok: true, declined: list.length })
    }
    return fail('Choose apply or decline.')
  }
  if (m[2] === '/duplicate' && req.method === 'POST') {
    const slug = slugify(job.title)
    const copy = EDIT_COLS.filter((k) => !['ref', 'title', 'requested_by', 'approver', 'opening_date', 'closing_date', 'interview_from', 'interview_to'].includes(k))
    const res = await env.DB.prepare(`INSERT INTO jobs (slug, ref, title, requested_by, status, created_by, ${copy.join(', ')})
      SELECT ?, ?, title || ' (copy)', ?, 'draft', ?, ${copy.join(', ')} FROM jobs WHERE id = ?`).bind(slug, await nextRef(env), me.name, me.name, job.id).run()
    await logActivity(env, me.name, 'created', 'job', res.meta.last_row_id, `Copied vacancy ${job.title}`)
    return json({ ok: true, id: res.meta.last_row_id }, 201)
  }
  if (m[2] === '/close' && req.method === 'POST') {
    // Closing: record the outcome, and optionally tell everyone still waiting that they were not successful.
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const outcome = String(b.outcome)
    if (!OUTCOMES[outcome]) return fail('Choose the outcome: filled, partly filled, not filled or cancelled.')
    const note = clean(b.note, 1000, true)
    const now = nowIso()
    await env.DB.prepare(`UPDATE jobs SET status = 'closed', outcome = ?, close_note = ?, closed_at = CASE WHEN status = 'closed' THEN COALESCE(closed_at, ?) ELSE ? END, updated_at = ? WHERE id = ?`).bind(outcome, note || null, now, now, now, job.id).run()
    await logActivity(env, me.name, 'updated', 'job', job.id, `${job.title}: closed (${OUTCOMES[outcome]})${note ? ` · ${note}` : ''}`)
    await afterStatus(env, me, job, job.status, 'closed')
    let regrets = { sent: 0, failed: 0, left: 0 }
    if (b.regret && can(me, 'inbox.reply')) {
      const waiting = await env.DB.prepare(`SELECT e.ref FROM enquiries e WHERE e.job_id = ? AND e.regret_sent_at IS NULL AND e.status NOT IN ('won', 'closed')
        AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.enquiry_id = e.id AND o.status IN ('accepted', 'sent', 'prepared', 'approval'))`).bind(job.id).all<{ ref: string }>()
      regrets = await sendRegrets(env, me, waiting.results.map((r) => r.ref), clean(b.message, 5000, true))
    }
    return json({ ok: true, status: 'closed', regrets })
  }
  if (m[2] === '/status' && req.method === 'POST') {
    const body = (await req.json().catch(() => ({}))) as { status?: string; note?: string }
    const to = String(body.status) as JobStatus
    if (!JOB_STATUSES.includes(to)) return fail('Unknown status')
    // Approving or returning a request is for publishers.
    if (job.status === 'pending' && (to === 'open' || to === 'draft' || to === 'approved') && !can(me, 'jobs.publish') && job.created_by !== me.name) return denied('approve vacancies')
    if (job.status === 'pending' && to === 'open' && !can(me, 'jobs.publish')) return denied('approve vacancies')
    const st = allowedStatus(me, s, job.status, to)
    if (!JOB_STATUSES.includes(st as JobStatus)) return fail(st)
    const next = st as JobStatus
    if (['open', 'pending', 'approved'].includes(next) && job.status !== 'paused') { const p = readyProblem(job); if (p) return fail(p) }
    const now = nowIso()
    // Approving (or publishing straight from a request) records who approved it.
    const approving = next === 'approved' || (next === 'open' && ['pending', 'draft'].includes(job.status))
    // Only from the status we read: of two people changing it at once, the second is told, and sends no emails.
    const moved = await env.DB.prepare(`UPDATE jobs SET status = ?, published_at = CASE WHEN ? = 'open' AND published_at IS NULL THEN ? ELSE published_at END,
        submitted_at = CASE WHEN ? = 'pending' THEN ? ELSE submitted_at END,
        approved_by = CASE WHEN ? THEN ? ELSE approved_by END, approved_at = CASE WHEN ? THEN ? ELSE approved_at END,
        approval_note = CASE WHEN ? IN ('approved', 'draft') AND ? = 'pending' THEN ? ELSE approval_note END,
        closed_at = CASE WHEN ? = 'closed' THEN ? ELSE NULL END, outcome = CASE WHEN ? = 'closed' THEN outcome ELSE NULL END, updated_at = ? WHERE id = ? AND status = ?`)
      .bind(next, next, now, next, now, approving ? 1 : 0, me.name, approving ? 1 : 0, now, next, job.status, clean(body.note, 300) || null, next, now, next, now, job.id, job.status).run()
    if (!moved.meta.changes) return fail(JUST_CHANGED, 409)
    if (next === 'open') await freezeForm(env, s, job.id, me.name)
    const note = clean(body.note, 300)
    await logActivity(env, me.name, 'updated', 'job', job.id, `${job.title}: ${STATUS_NAME[job.status]} → ${STATUS_NAME[next]}${note ? ` (${note})` : ''}`, { ref: job.ref, changes: [{ field: 'Status', from: STATUS_NAME[job.status], to: STATUS_NAME[next] }] })
    await afterStatus(env, me, job, job.status, next, note)
    return json({ ok: true, status: next })
  }
  if (!m[2] && req.method === 'PUT') {
    const v = readJob((await req.json().catch(() => ({}))) as Record<string, unknown>)
    if (typeof v === 'string') return fail(v)
    const st = allowedStatus(me, s, job.status, v.status)
    if (!JOB_STATUSES.includes(st as JobStatus)) return fail(st)
    const next = st as JobStatus
    if (['open', 'pending', 'approved'].includes(next)) { const p = readyProblem(v.cols); if (p) return fail(p) }
    const c = { ...v.cols, ref: v.cols.ref || job.ref || (await nextRef(env)) }
    if (await refTaken(env, String(c.ref), job.id)) return fail(`The reference ${c.ref} is already used by another vacancy.`)
    const now = nowIso()
    const publishedAt = next === 'open' && !job.published_at ? now : job.published_at
    const saved = await env.DB.prepare(`UPDATE jobs SET ${EDIT_COLS.map((k) => `${k} = ?`).join(', ')}, status = ?, published_at = ?,
        submitted_at = CASE WHEN ? = 'pending' AND status <> 'pending' THEN ? ELSE submitted_at END,
        closed_at = CASE WHEN ? <> 'closed' THEN NULL WHEN status = 'closed' THEN closed_at ELSE ? END, outcome = CASE WHEN ? = 'closed' THEN outcome ELSE NULL END, updated_at = ? WHERE id = ? AND status = ?`)
      .bind(...EDIT_COLS.map((k) => c[k] ?? null), next, publishedAt, next, now, next, now, next, now, job.id, job.status).run()
    if (!saved.meta.changes) return fail(JUST_CHANGED, 409)
    // A live job keeps a frozen copy of what applicants are asked.
    const formChanged = c.questions !== job.questions || c.form_fields !== job.form_fields || c.form_std !== job.form_std || !job.form_version
    if ((next === 'open' || next === 'paused') && formChanged) await freezeForm(env, s, job.id, me.name)
    const changes = [...diff(job as unknown as Record<string, unknown>, c, JOB_LABELS), ...(next !== job.status ? [{ field: 'Status', from: STATUS_NAME[job.status], to: STATUS_NAME[next] }] : [])]
    await logActivity(env, me.name, 'updated', 'job', job.id, `Updated vacancy ${c.title}${next !== job.status ? ` (${STATUS_NAME[job.status]} → ${STATUS_NAME[next]})` : ''}`, { ref: job.ref, changes })
    await afterStatus(env, me, { ...job, title: String(c.title), approver: c.approver as string | null }, job.status, next)
    return json({ ok: true, status: next, ref: c.ref })
  }
  if (!m[2] && req.method === 'DELETE') {
    // ?status=draft (the list's Delete on a draft): only while it is still that, so a vacancy someone
    // published since the list loaded is never removed by mistake.
    const expect = new URL(req.url).searchParams.get('status')
    if (expect && expect !== job.status) return fail(`“${job.title}” is now ${STATUS_NAME[job.status as JobStatus]?.toLowerCase() ?? job.status}, so it wasn’t deleted. Reload the list to see it.`, 409)
    const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM enquiries WHERE job_id = ?').bind(job.id).first<{ n: number }>()
    if (used?.n) return fail('This vacancy has applications, so it can’t be deleted. Close it instead.', 409)
    await env.DB.batch([
      env.DB.prepare('UPDATE tasks SET job_id = NULL WHERE job_id = ?').bind(job.id),
      env.DB.prepare('UPDATE offers SET job_id = NULL WHERE job_id = ?').bind(job.id),
      env.DB.prepare('DELETE FROM jobs WHERE id = ?').bind(job.id),
    ])
    await logActivity(env, me.name, 'deleted', 'job', job.id, `Deleted vacancy ${job.title}`)
    return json({ ok: true })
  }
  return fail('Not found', 404)
}

// ---------- talent pool ----------

/**
 * GET /api/talent?q=&field=&stage=&job=&rating=&status=active|all
 * One row per candidate (a contact who sent a CV), with their latest application.
 */
export async function talentPool(env: Env, url: URL, me: User) {
  const s = await settings(env)
  const q = clean(url.searchParams.get('q') ?? '', 100)
  const field = clean(url.searchParams.get('field') ?? '', 80)
  const stage = clean(url.searchParams.get('stage') ?? '', 40)
  const job = Number(url.searchParams.get('job')) || 0
  const rating = Number(url.searchParams.get('rating')) || 0
  const pool = url.searchParams.get('pool') === '1'
  const source = clean(url.searchParams.get('source') ?? '', 60)
  const scope = inboxScope(me)
  const where = [`e.form = 'cv'`]
  const binds: unknown[] = []
  if (scope.sql) { where.push(scope.sql); binds.push(...scope.binds) }
  if (q) {
    where.push(`(c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? OR c.tags LIKE ? OR e.details LIKE ? OR e.message LIKE ? OR cand.skills LIKE ? OR cand.pool_note LIKE ?
      OR cand.experience LIKE ? OR cand.education LIKE ? OR cand.certifications LIKE ? OR cand.summary LIKE ? OR cand.cv_text LIKE ?)`)
    for (let i = 0; i < 13; i++) binds.push(`%${q.replace(/[%_]/g, '')}%`)
  }
  if (field) { where.push(`json_extract(e.details, '$."Career field"') = ?`); binds.push(field) }
  if (job) { where.push('e.job_id = ?'); binds.push(job) }
  if (rating) { where.push('e.rating >= ?'); binds.push(rating) }
  if (pool) where.push('cand.pool = 1')
  if (source) { where.push('e.source = ?'); binds.push(source) }
  const PAGE = 100
  const offset = Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0))
  // First everyone who matches, newest application first: one light row per person, so the count is
  // always right however many there are. SQLite takes stage and status from the row with the latest date.
  const FROM = `FROM enquiries e JOIN contacts c ON c.id = e.contact_id LEFT JOIN jobs j ON j.id = e.job_id LEFT JOIN candidates cand ON cand.contact_id = c.id
    WHERE ${where.join(' AND ')}`
  const everyone = (await env.DB.prepare(`SELECT c.id AS contact_id, MAX(e.created_at) AS last, e.stage, e.status ${FROM} GROUP BY c.id ORDER BY last DESC`)
    .bind(...binds).all<{ contact_id: number; last: string; stage: string | null; status: 'new' }>()).results
  const matching = stage ? everyone.filter((p) => stageOf(s, { form: 'cv', stage: p.stage, status: p.status }) === stage) : everyone
  const pageIds = matching.slice(offset, offset + PAGE).map((p) => p.contact_id)
  if (!pageIds.length) return { items: [], stages: s.recruitment.stages, sources: s.recruitment.sources, total: matching.length, offset, page: PAGE }
  // Then every matching application of the people on this page, grouped per person below.
  // The page's ids are whole numbers from the database, written in rather than bound: D1 takes at most 100 bound values.
  const rows = await env.DB.prepare(`SELECT c.id AS contact_id, c.name, c.email, c.phone, c.tags, e.ref, e.status, e.stage, e.rating, e.created_at, e.owner, e.cv_key IS NOT NULL AS has_cv,
      json_extract(e.details, '$."Career field"') AS field, json_extract(e.details, '$."Location"') AS location,
      json_extract(e.details, '$."Years of experience"') AS experience, json_extract(e.details, '$."Highest qualification"') AS qualification, j.title AS job,
      e.source, COALESCE(cand.pool, 0) AS pool, cand.pool_note, cand.skills AS profile_skills, cand.location AS profile_location
    ${FROM} AND c.id IN (${pageIds.map(Number).join(',')}) ORDER BY e.created_at DESC`).bind(...binds).all<Record<string, unknown> & { contact_id: number; stage: string | null; status: 'new'; rating: number | null }>()
  const people = new Map<number, Record<string, unknown>>()
  for (const r of rows.results) {
    const st = stageOf(s, { form: 'cv', stage: r.stage, status: r.status })
    const p = people.get(r.contact_id)
    if (!p) people.set(r.contact_id, { ...r, location: r.profile_location || r.location, stage: st, applications: 1, jobs: r.job ? [r.job] : [], rating: r.rating ?? 0 })
    else {
      p.applications = Number(p.applications) + 1
      if (r.job && !(p.jobs as string[]).includes(String(r.job))) (p.jobs as string[]).push(String(r.job))
      p.rating = Math.max(Number(p.rating) || 0, r.rating ?? 0)
      for (const k of ['field', 'location', 'experience', 'qualification', 'phone']) if (!p[k] && r[k]) p[k] = r[k]
    }
  }
  // In the same order as the list of everyone (newest application first).
  const items = pageIds.map((id) => people.get(id)).filter(Boolean)
  return { items, stages: s.recruitment.stages, sources: s.recruitment.sources, total: matching.length, offset, page: PAGE }
}

// ---------- templates ----------

/** GET/POST /api/portal/job-templates, DELETE /api/portal/job-templates/:id. kind: vacancy (a whole job) or form (questions only). */
export async function templatesRoute(req: Request, env: Env, path: string, me: User) {
  if (path === '/api/portal/job-templates' && req.method === 'GET') {
    const rows = await env.DB.prepare('SELECT id, kind, name, data, created_by, updated_at FROM recruit_templates ORDER BY kind, name COLLATE NOCASE').all<{ data: string }>()
    return json({ ok: true, templates: rows.results.map((r) => ({ ...r, data: parse(r.data, {}) })) })
  }
  if (!can(me, 'jobs.manage')) return denied('templates')
  if (path === '/api/portal/job-templates' && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const kind = b.kind === 'form' ? 'form' : 'vacancy'
    const name = clean(b.name, 80)
    if (!name) return fail('Give the template a name.')
    const d = (b.data ?? {}) as Record<string, unknown>
    let data: Record<string, unknown>
    if (kind === 'form') {
      const questions = validQuestions(d.questions)
      if (typeof questions === 'string') return fail(questions)
      data = { questions, formFields: d.formFields ? validFormFields(d.formFields) : null, formStd: d.formStd !== false }
    } else {
      const v = readJob({ ...d, title: d.title || name, status: 'draft' })
      if (typeof v === 'string') return fail(v)
      data = { ...d, status: undefined, closingDate: undefined }
      if (v.cols.questions) data.questions = JSON.parse(String(v.cols.questions))
    }
    const existing = await env.DB.prepare('SELECT id FROM recruit_templates WHERE kind = ? AND name = ? COLLATE NOCASE').bind(kind, name).first<{ id: number }>()
    if (existing) await env.DB.prepare(`UPDATE recruit_templates SET data = ?, updated_at = ? WHERE id = ?`).bind(JSON.stringify(data), nowIso(), existing.id).run()
    else await env.DB.prepare('INSERT INTO recruit_templates (kind, name, data, created_by) VALUES (?, ?, ?, ?)').bind(kind, name, JSON.stringify(data), me.name).run()
    await logActivity(env, me.name, existing ? 'updated' : 'created', 'job', null, `${existing ? 'Updated' : 'Saved'} the ${kind === 'form' ? 'form' : 'vacancy'} template ${name}`)
    return json({ ok: true, replaced: !!existing }, existing ? 200 : 201)
  }
  const m = path.match(/^\/api\/portal\/job-templates\/(\d+)$/)
  if (m && req.method === 'DELETE') {
    const row = await env.DB.prepare('SELECT name FROM recruit_templates WHERE id = ?').bind(Number(m[1])).first<{ name: string }>()
    if (!row) return fail('Template not found', 404)
    await env.DB.prepare('DELETE FROM recruit_templates WHERE id = ?').bind(Number(m[1])).run()
    await logActivity(env, me.name, 'deleted', 'job', null, `Deleted the template ${row.name}`)
    return json({ ok: true })
  }
  return fail('Not found', 404)
}

// ---------- scorecards ----------

const RECOMMENDATIONS = ['strong_yes', 'yes', 'maybe', 'no'] as const

/**
 * GET/PUT /api/enquiries/:ref/evaluation: everyone's scorecards for one application, and your own.
 * Scores help people decide; nothing is ranked out or rejected automatically.
 */
export async function evaluationRoute(req: Request, env: Env, ref: string, me: User) {
  const e = await env.DB.prepare('SELECT id, form, owner, job_id FROM enquiries WHERE ref = ?').bind(ref).first<{ id: number; form: string; owner: string | null; job_id: number | null }>()
  if (!e || !canSee(me, e)) return fail('Submission not found', 404)
  if (e.form !== 'cv') return fail('Only applications have scorecards.')
  const s = await settings(env)
  const job = e.job_id ? await env.DB.prepare('SELECT criteria FROM jobs WHERE id = ?').bind(e.job_id).first<{ criteria: string | null }>() : null
  const criteria = criteriaOf(s, job)
  if (req.method === 'PUT') {
    if (!can(me, 'inbox.edit') && !can(me, 'jobs.manage')) return denied('score applications')
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const raw = (b.scores ?? {}) as Record<string, unknown>
    const scores = Object.fromEntries(criteria.map((c) => [c, Number(raw[c])]).filter(([, v]) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5))
    const recommendation = RECOMMENDATIONS.find((r) => r === b.recommendation) ?? null
    const notes = clean(b.notes, 2000, true)
    if (!Object.keys(scores).length && !recommendation && !notes) {
      await env.DB.prepare('DELETE FROM evaluations WHERE enquiry_id = ? AND author = ?').bind(e.id, me.name).run()
    } else {
      await env.DB.prepare(`INSERT INTO evaluations (enquiry_id, author, scores, recommendation, notes) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(enquiry_id, author) DO UPDATE SET scores = excluded.scores, recommendation = excluded.recommendation, notes = excluded.notes, updated_at = ?`)
        .bind(e.id, me.name, JSON.stringify(scores), recommendation, notes || null, nowIso()).run()
      await logActivity(env, me.name, 'updated', 'submission', ref, `${ref}: scorecard saved`)
    }
  } else if (req.method !== 'GET') return fail('Not found', 404)
  const rows = await env.DB.prepare('SELECT author, scores, recommendation, notes, updated_at FROM evaluations WHERE enquiry_id = ? ORDER BY updated_at DESC').bind(e.id).all<{ author: string; scores: string }>()
  const all = rows.results.map((r) => ({ ...r, scores: parse<Record<string, number>>(r.scores, {}) }))
  const average = Object.fromEntries(criteria.map((c) => {
    const vals = all.map((r) => r.scores[c]).filter((v) => v >= 1 && v <= 5)
    return [c, vals.length ? Math.round((vals.reduce((x, y) => x + y, 0) / vals.length) * 10) / 10 : null]
  }))
  return json({ ok: true, criteria, evaluations: all, mine: all.find((r) => r.author === me.name) ?? null, average })
}
