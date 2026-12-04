// Job postings, the form funnel and bulk actions.
import type { User } from './auth'
import { type Env, clean, clientIp, fail, json, list, nowIso, overLimit, randomHex } from './util'

export interface JobRow {
  id: number; slug: string; title: string; field: string | null; location: string | null; employment_type: string | null
  summary: string | null; description: string | null; closing_date: string | null; status: 'draft' | 'open' | 'closed'
  published_at: string | null; created_by: string | null; created_at: string; updated_at: string
}
const JOB_STATUSES = ['draft', 'open', 'closed'] as const
const NAIROBI = 3 * 3600 * 1000
const today = () => new Date(Date.now() + NAIROBI).toISOString().slice(0, 10)

/** CORS for the website's own origins (SITE_ORIGIN). */
export function siteCors(req: Request, env: Env, methods = 'GET, POST, OPTIONS'): Record<string, string> | null {
  const origin = req.headers.get('origin')
  if (!origin || !list(env.SITE_ORIGIN).includes(origin)) return null
  return { 'access-control-allow-origin': origin, 'access-control-allow-methods': methods, 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' }
}

/** What the website may show about a job. */
const publicJob = (j: JobRow) => ({
  slug: j.slug, title: j.title, field: j.field, location: j.location, employmentType: j.employment_type,
  summary: j.summary, description: j.description, closingDate: j.closing_date, datePosted: (j.published_at ?? j.created_at).slice(0, 10),
})

// ---------- public: open jobs and funnel events ----------

export async function publicJobs(req: Request, env: Env) {
  const cors = siteCors(req, env, 'GET, OPTIONS') ?? {}
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  // Jobs past their closing date stop showing on their own.
  const rows = await env.DB.prepare(`SELECT * FROM jobs WHERE status = 'open' AND (closing_date IS NULL OR closing_date >= ?) ORDER BY published_at DESC`).bind(today()).all<JobRow>()
  return json({ ok: true, jobs: rows.results.map(publicJob) }, 200, { ...cors, 'cache-control': 'public, max-age=60' })
}

const EVENT_FORMS = ['enquiry', 'cv']
const EVENT_TYPES = ['view', 'start', 'submit']

/** A funnel count from the website. Sent with sendBeacon, so the body may arrive as text/plain. */
export async function publicEvent(req: Request, env: Env) {
  const cors = siteCors(req, env, 'POST, OPTIONS')
  if (!cors) return fail('Not allowed', 403)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (await overLimit(env, `events:${clientIp(req)}`, 120, 600)) return new Response(null, { status: 204, headers: cors })
  const data = (await req.text().then((t) => JSON.parse(t.slice(0, 2000))).catch(() => null)) as Record<string, unknown> | null
  const form = String(data?.form ?? '')
  const type = String(data?.type ?? '')
  if (!EVENT_FORMS.includes(form) || !EVENT_TYPES.includes(type)) return new Response(null, { status: 204, headers: cors })
  // The path only, without the query string, so nothing personal can be passed in a URL.
  const page = clean(data?.page, 120).split('?')[0].replace(/[^\w\-/]/g, '').slice(0, 80) || '/'
  await env.DB.prepare(`INSERT INTO form_events (day, form, type, page, count) VALUES (?, ?, ?, ?, 1)
    ON CONFLICT(day, form, type, page) DO UPDATE SET count = count + 1`).bind(today(), form, type, page).run()
  return new Response(null, { status: 204, headers: cors })
}

// ---------- signed in: jobs ----------

function slugify(title: string) {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 60) || 'job'
  return `${base}-${randomHex(2)}`
}

function readJob(input: Record<string, unknown>) {
  const v = {
    title: clean(input.title, 120),
    field: clean(input.field, 80),
    location: clean(input.location, 120),
    employment_type: clean(input.employmentType, 60),
    summary: clean(input.summary, 400),
    description: clean(input.description, 8000, true),
    closing_date: /^\d{4}-\d{2}-\d{2}$/.test(clean(input.closingDate, 10)) ? clean(input.closingDate, 10) : '',
    status: (JOB_STATUSES as readonly string[]).includes(String(input.status)) ? (String(input.status) as JobRow['status']) : 'draft',
  }
  if (!v.title) return 'Enter the job title.'
  if (v.status === 'open' && !v.summary) return 'Add a short summary before opening the job.'
  return v
}

export async function jobsRoute(req: Request, env: Env, path: string, me: User) {
  if (path === '/api/portal/jobs' && req.method === 'GET') {
    const rows = await env.DB.prepare(`SELECT j.*, (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id) AS applications,
        (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.status = 'new') AS new_applications
      FROM jobs j ORDER BY CASE j.status WHEN 'open' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, j.updated_at DESC`).all()
    return json({ ok: true, jobs: rows.results })
  }
  if (path === '/api/portal/jobs' && req.method === 'POST') {
    const v = readJob((await req.json().catch(() => ({}))) as Record<string, unknown>)
    if (typeof v === 'string') return fail(v)
    const slug = slugify(v.title)
    const res = await env.DB.prepare(`INSERT INTO jobs (slug, title, field, location, employment_type, summary, description, closing_date, status, published_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(slug, v.title, v.field || null, v.location || null, v.employment_type || null, v.summary || null,
      v.description || null, v.closing_date || null, v.status, v.status === 'open' ? nowIso() : null, me.name).run()
    return json({ ok: true, id: res.meta.last_row_id, slug }, 201)
  }
  const m = path.match(/^\/api\/portal\/jobs\/(\d+)$/)
  if (!m) return fail('Not found', 404)
  const job = await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(Number(m[1])).first<JobRow>()
  if (!job) return fail('Job not found', 404)
  if (req.method === 'GET') {
    const apps = await env.DB.prepare(`SELECT e.ref, e.status, e.created_at, e.owner, c.name, c.email, e.cv_key IS NOT NULL AS has_cv
      FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE e.job_id = ? ORDER BY e.created_at DESC`).bind(job.id).all()
    return json({ ok: true, job, applications: apps.results })
  }
  if (req.method === 'PUT') {
    const v = readJob((await req.json().catch(() => ({}))) as Record<string, unknown>)
    if (typeof v === 'string') return fail(v)
    const publishedAt = v.status === 'open' && !job.published_at ? nowIso() : job.published_at
    await env.DB.prepare(`UPDATE jobs SET title = ?, field = ?, location = ?, employment_type = ?, summary = ?, description = ?, closing_date = ?, status = ?, published_at = ?, updated_at = ? WHERE id = ?`)
      .bind(v.title, v.field || null, v.location || null, v.employment_type || null, v.summary || null, v.description || null, v.closing_date || null, v.status, publishedAt, nowIso(), job.id).run()
    return json({ ok: true })
  }
  if (req.method === 'DELETE') {
    const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM enquiries WHERE job_id = ?').bind(job.id).first<{ n: number }>()
    if (used?.n) return fail('This job has applications, so it can’t be deleted. Close it instead.', 409)
    await env.DB.prepare('DELETE FROM jobs WHERE id = ?').bind(job.id).run()
    return json({ ok: true })
  }
  return fail('Not found', 404)
}

/** An open job by slug, for linking a CV form submission to it. */
export const openJobBySlug = (env: Env, slug: string) =>
  slug ? env.DB.prepare(`SELECT * FROM jobs WHERE slug = ? AND status = 'open'`).bind(slug).first<JobRow>() : Promise.resolve(null)

// ---------- signed in: funnel ----------

export async function funnel(env: Env, requestedDays: number) {
  const days = [7, 30, 90].includes(requestedDays) ? requestedDays : 30
  const since = new Date(Date.now() + NAIROBI - (days - 1) * 86400000).toISOString().slice(0, 10)
  const [byForm, byPage] = await Promise.all([
    env.DB.prepare(`SELECT form, type, SUM(count) AS n FROM form_events WHERE day >= ? GROUP BY form, type`).bind(since).all<{ form: string; type: string; n: number }>(),
    env.DB.prepare(`SELECT form, page, type, SUM(count) AS n FROM form_events WHERE day >= ? GROUP BY form, page, type`).bind(since).all<{ form: string; page: string; type: string; n: number }>(),
  ])
  const get = (rows: { type: string; n: number }[], t: string) => rows.find((r) => r.type === t)?.n ?? 0
  const forms = Object.fromEntries(EVENT_FORMS.map((f) => {
    const rows = byForm.results.filter((r) => r.form === f)
    return [f, { view: get(rows, 'view'), start: get(rows, 'start'), submit: get(rows, 'submit') }]
  }))
  const pageKeys = [...new Set(byPage.results.map((r) => `${r.form}|${r.page}`))]
  const pages = pageKeys.map((k) => {
    const [form, page] = k.split('|')
    const rows = byPage.results.filter((r) => r.form === form && r.page === page)
    return { form, page, view: get(rows, 'view'), start: get(rows, 'start'), submit: get(rows, 'submit') }
  }).sort((a, b) => b.view - a.view).slice(0, 12)
  return { days, forms, pages }
}
