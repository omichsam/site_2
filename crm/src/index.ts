import { accountRoute, publicAccountRoute } from './accounts'
import { currentUser, type User } from './auth'
import { createEnquiry, getEnquiry, logEvent, replyToContact, type EnquiryRow, type NewEnquiry } from './enquiries'
import { funnel, jobsRoute, openJobBySlug, publicEvent, publicJobs } from './features'
import { handleEmail } from './inbound'
import { connectionForPage, inboundStatus, resetConnection, saveConnection } from './mailconn'
import { sendMail } from './mail'
import { defaults, PLACEHOLDERS, save, settings, validate, verifiedDomain } from './settings'
import { confirmation, digest, type DigestRow } from './templates'
import { type Env, clean, clientIp, DONE, fail, FORMS, isEmail, json, list, nowIso, overLimit, randomHex, statusLabel, STATUSES, type Status } from './util'

const REF = '(?:AVG|CV)-\\d+'

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url)
    try {
      const isPublic = req.method === 'POST' || req.method === 'OPTIONS'
      if (url.pathname === '/api/enquiries' && isPublic) return publicSubmit(req, env, ctx)
      if (url.pathname === '/api/cv' && isPublic) return publicCv(req, env, ctx)
      if (url.pathname === '/api/jobs' && (req.method === 'GET' || req.method === 'OPTIONS')) return publicJobs(req, env)
      if (url.pathname === '/api/events' && isPublic) return publicEvent(req, env)
      if (url.pathname.startsWith('/api/')) return api(req, env, url)
      return env.ASSETS.fetch(req)
    } catch (err) {
      console.error(err)
      return fail('Something went wrong. Please try again.', 500)
    }
  },
  async email(message: ForwardableEmailMessage, env: Env) {
    await handleEmail(message, env)
  },
  async scheduled(_event: ScheduledController, env: Env) {
    await sendDigest(env)
    await applyRetention(env)
    await env.DB.batch([
      env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(Math.floor(Date.now() / 1000) - 86400),
      env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(nowIso()),
      env.DB.prepare('DELETE FROM password_tokens WHERE expires_at < ?').bind(new Date(Date.now() - 7 * 86400e3).toISOString()),
    ])
  },
} satisfies ExportedHandler<Env>

// ---------- Public: the website's forms ----------

function corsHeaders(req: Request, env: Env): Record<string, string> | null {
  const origin = req.headers.get('origin')
  if (!origin || !list(env.SITE_ORIGIN).includes(origin)) return null
  return { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' }
}

/** Origin, rate limit and preflight checks shared by both forms. Returns a response to send, or the CORS headers to use. */
async function gate(req: Request, env: Env, key: string): Promise<Response | Record<string, string>> {
  const cors = corsHeaders(req, env)
  if (!cors) return fail('Not allowed', 403)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (await overLimit(env, `${key}:${clientIp(req)}`, 5, 600)) return fail('Too many submissions from this connection. Please try again in a few minutes.', 429, cors)
  return cors
}

async function turnstileOk(env: Env, req: Request, token: string) {
  if (!env.TURNSTILE_SECRET) return true
  const form = new FormData()
  form.append('secret', env.TURNSTILE_SECRET)
  form.append('response', token)
  form.append('remoteip', clientIp(req))
  const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form }).then((r) => r.json<{ success: boolean }>())
  return check.success
}

const EMPTY = { phone: '', organisation: '', enquiry_type: '', solution: '', roles: '', headcount: '', team_location: '', start_date: '', message: '', source_page: '' }

async function publicSubmit(req: Request, env: Env, ctx: ExecutionContext) {
  const g = await gate(req, env, 'form')
  if (g instanceof Response) return g
  const cors = g

  const data = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!data) return fail('Invalid request', 400, cors)
  // Hidden field that people never fill in; bots often do. Pretend success.
  if (clean(data.website, 200)) return json({ ok: true, ref: 'AVG-0000' }, 200, cors)
  if (!(await turnstileOk(env, req, clean(data.turnstile, 2048)))) return fail('The spam check did not pass. Please reload the page and try again.', 400, cors)

  const input: NewEnquiry = {
    form: 'enquiry',
    name: clean(data.fullName, 120),
    email: clean(data.email, 254).toLowerCase(),
    phone: clean(data.phone, 40),
    organisation: clean(data.organisation, 160),
    enquiry_type: clean(data.enquiryType, 80),
    solution: clean(data.solution, 120),
    roles: clean(data.roles, 300),
    headcount: clean(data.headcount, 60),
    team_location: clean(data.teamLocation, 160),
    start_date: /^\d{4}-\d{2}-\d{2}$/.test(clean(data.startDate, 10)) ? clean(data.startDate, 10) : '',
    message: clean(data.message, 5000, true),
    source_page: clean(data.page, 300),
  }
  if (!input.name) return fail('Please enter your full name.', 400, cors)
  if (!isEmail(input.email)) return fail('Please enter a valid email address.', 400, cors)
  if (!input.message) return fail('Please tell us how we can help.', 400, cors)
  if (data.consent !== true) return fail('Please agree to the privacy notice.', 400, cors)

  const ref = await createEnquiry(env, input, ctx)
  return json({ ok: true, ref }, 201, cors)
}

const CV_MAX = 5 * 1024 * 1024
const CV_TYPES: Record<string, { mime: string; magic: number[] }> = {
  pdf: { mime: 'application/pdf', magic: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: [0x50, 0x4b, 0x03, 0x04] }, // zip
  doc: { mime: 'application/msword', magic: [0xd0, 0xcf, 0x11, 0xe0] }, // OLE
}

/** The Careers page CV form: multipart with the CV file. */
async function publicCv(req: Request, env: Env, ctx: ExecutionContext) {
  const g = await gate(req, env, 'cv')
  if (g instanceof Response) return g
  const cors = g
  const files = env.FILES
  if (!files) return fail('CV uploads are not available yet. Please email your CV to us instead.', 503, cors)
  if (Number(req.headers.get('content-length') ?? 0) > CV_MAX + 64 * 1024) return fail('The CV file is too large. The limit is 5 MB.', 413, cors)

  const data = await req.formData().catch(() => null)
  if (!data) return fail('Invalid request', 400, cors)
  const text = (name: string, max: number, multiline = false) => clean(data.get(name), max, multiline)
  if (text('website', 200)) return json({ ok: true, ref: 'CV-0000' }, 200, cors)
  if (!(await turnstileOk(env, req, text('turnstile', 2048)))) return fail('The spam check did not pass. Please reload the page and try again.', 400, cors)

  const name = text('fullName', 120)
  const email = text('email', 254).toLowerCase()
  if (!name) return fail('Please enter your full name.', 400, cors)
  if (!isEmail(email)) return fail('Please enter a valid email address.', 400, cors)
  if (text('consent', 10) !== 'true') return fail('Please agree to the privacy notice.', 400, cors)

  const file = data.get('cv')
  if (!file || typeof file === 'string' || !file.size) return fail('Please attach your CV (PDF or Word).', 400, cors)
  if (file.size > CV_MAX) return fail('The CV file is too large. The limit is 5 MB.', 413, cors)
  const ext = (file.name.split('.').pop() ?? '').toLowerCase()
  const kind = CV_TYPES[ext]
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  if (!kind || !kind.magic.every((b, i) => head[i] === b)) return fail('Please attach your CV as a PDF or Word file (.pdf, .docx or .doc).', 400, cors)

  const key = `cv/${new Date().toISOString().slice(0, 7)}/${randomHex(16)}.${ext}`
  const fileName = (file.name.replace(/[^\w.\- ()]+/g, '_').slice(-120)) || `cv.${ext}`
  await files.put(key,file.stream(), { httpMetadata: { contentType: kind.mime }, customMetadata: { name: fileName } })

  const details: Record<string, string> = Object.fromEntries(([
    ['Location', text('location', 120)],
    ['Career field', text('category', 80)],
    ['Preferred employment type', text('employmentType', 60)],
    ['Highest qualification', text('qualification', 80)],
    ['Years of experience', text('experience', 60)],
  ] as const).filter(([, v]) => v))

  // Applying for a specific open job (from its Apply button on the Careers page).
  const job = await openJobBySlug(env, text('job', 80))
  if (job) details['Applying for'] = job.title

  const ref = await createEnquiry(env, {
    ...EMPTY, form: 'cv', job_id: job?.id ?? null, name, email, phone: text('phone', 40), message: text('message', 5000, true), source_page: text('page', 300),
    details, cv: { key, name: fileName, size: file.size, type: kind.mime },
  }, ctx)
  return json({ ok: true, ref }, 201, cors)
}

// ---------- Dashboard API (signed in) ----------

async function api(req: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname.replace(/\/$/, '')
  // Changes must come from the dashboard's own scripts: browsers won't send this
  // header cross-site without permission, and the session cookie is SameSite=Strict.
  if (req.method !== 'GET' && req.headers.get('x-crm') !== '1') return fail('Not allowed', 403)

  const open = await publicAccountRoute(req, env, path)
  if (open) return open

  const me = await currentUser(env, req)
  if (!me) return fail('Please sign in.', 401)
  const author = me.name

  const account = await accountRoute(req, env, path, me)
  if (account) return account
  if (path.startsWith('/api/settings')) return settingsRoute(req, env, path, me)
  if (path.startsWith('/api/portal/jobs')) return jobsRoute(req, env, path, me)
  if (path === '/api/funnel') return json({ ok: true, ...(await funnel(env, Number(url.searchParams.get('days')) || 30)) })
  if (path === '/api/team') {
    const rows = await env.DB.prepare('SELECT id, name, email, role FROM users WHERE active = 1 ORDER BY name COLLATE NOCASE').all()
    return json({ ok: true, team: rows.results })
  }
  if (path === '/api/enquiries/bulk' && req.method === 'POST') return bulkUpdate(env, (await req.json().catch(() => ({}))) as Record<string, unknown>, author)
  if (path === '/api/stats') return json({ ok: true, ...(await stats(env)) })
  if (path === '/api/overview') return json({ ok: true, ...(await overview(env, Number(url.searchParams.get('days')) || 30)) })
  if (path === '/api/enquiries' && req.method === 'GET') return json({ ok: true, items: await listEnquiries(env, url) })
  if (path === '/api/export.csv') return exportCsv(env)

  const m = path.match(new RegExp(`^/api/enquiries/(${REF})(/reply|/notes|/cv)?$`))
  if (!m) return fail('Not found', 404)
  const e = await getEnquiry(env, m[1])
  if (!e) return fail('Not found', 404)

  if (!m[2] && req.method === 'GET') {
    const messages = await env.DB.prepare('SELECT * FROM messages WHERE enquiry_id = ? ORDER BY created_at, id').bind(e.id).all()
    const others = await env.DB.prepare('SELECT ref, form, status, created_at FROM enquiries WHERE contact_id = ? AND id != ? ORDER BY created_at DESC').bind(e.contact_id, e.id).all()
    return json({ ok: true, enquiry: publicEnquiry(e), messages: messages.results, others: others.results })
  }
  if (m[2] === '/cv' && req.method === 'GET') return downloadCv(env, e, author)
  if (!m[2] && req.method === 'PATCH') return updateEnquiry(env, e, (await req.json().catch(() => ({}))) as Record<string, unknown>, author)
  if (m[2] === '/reply' && req.method === 'POST') {
    const body = clean(((await req.json().catch(() => ({}))) as { body?: string }).body, 20000, true)
    if (!body) return fail('Write a reply first.')
    const sent = await replyToContact(env, e, body, author)
    if (sent.status === 'failed') return fail(`Saved, but the email could not be sent: ${sent.error}`, 502)
    return json({ ok: true, delivery: sent.status })
  }
  if (m[2] === '/notes' && req.method === 'POST') {
    const body = clean(((await req.json().catch(() => ({}))) as { body?: string }).body, 20000, true)
    if (!body) return fail('Write a note first.')
    await env.DB.prepare(`INSERT INTO messages (enquiry_id, kind, author, body) VALUES (?, 'note', ?, ?)`).bind(e.id, author, body).run()
    await env.DB.prepare('UPDATE enquiries SET updated_at = ? WHERE id = ?').bind(nowIso(), e.id).run()
    return json({ ok: true })
  }
  return fail('Not found', 404)
}

async function downloadCv(env: Env, e: EnquiryRow, author: string) {
  if (!e.cv_key) return fail('This submission has no CV file.', 404)
  if (!env.FILES) return fail('CV file storage is not set up yet.', 503)
  const obj = await env.FILES.get(e.cv_key)
  if (!obj) return fail('The CV file could not be found.', 404)
  await logEvent(env, e.id, 'CV downloaded', author)
  const name = (e.cv_name ?? 'cv').replace(/["\\\r\n]/g, '_')
  return new Response(obj.body, {
    headers: {
      'content-type': e.cv_type ?? 'application/octet-stream',
      // Always a download, never shown inline, so a crafted file can't run in the dashboard.
      'content-disposition': `attachment; filename="${name}"`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    },
  })
}

/** The submission without its secret reply token or storage key. */
function publicEnquiry(e: EnquiryRow) {
  const { reply_token: _token, cv_key, details, ...rest } = e
  return { ...rest, has_cv: !!cv_key, details: parseDetails(details), needs_reply: needsReply(e) }
}

const parseDetails = (s: string | null): Record<string, string> => {
  try { return s ? JSON.parse(s) : {} } catch { return {} }
}

const needsReply = (e: Pick<EnquiryRow, 'status' | 'last_inbound_at' | 'last_outbound_at'>) =>
  !DONE.includes(e.status) && !!e.last_inbound_at && (!e.last_outbound_at || e.last_inbound_at > e.last_outbound_at)

const NEEDS_REPLY_SQL = `e.status NOT IN ('won','lost','closed') AND e.last_inbound_at IS NOT NULL AND (e.last_outbound_at IS NULL OR e.last_inbound_at > e.last_outbound_at)`
const DUE_SQL = `e.status NOT IN ('won','lost','closed') AND e.follow_up_on IS NOT NULL AND e.follow_up_on <= ?`
const NAIROBI = 3 * 3600 * 1000
const today = () => new Date(Date.now() + NAIROBI).toISOString().slice(0, 10)
const daysAgoIso = (n: number) => new Date(Date.now() - n * 86400000).toISOString()

async function listEnquiries(env: Env, url: URL) {
  const view = url.searchParams.get('view') ?? 'open'
  const form = url.searchParams.get('form') ?? ''
  const type = clean(url.searchParams.get('type') ?? '', 80)
  const q = clean(url.searchParams.get('q') ?? '', 100)
  const where: string[] = []
  const binds: unknown[] = []
  if (view === 'needs_reply') where.push(NEEDS_REPLY_SQL)
  else if (view === 'due') { where.push(DUE_SQL); binds.push(today()) }
  else if (view === 'open') where.push(`e.status NOT IN ('won','lost','closed')`)
  else if (view === 'done') where.push(`e.status IN ('won','lost','closed')`)
  else if ((STATUSES as readonly string[]).includes(view)) { where.push('e.status = ?'); binds.push(view) }
  if ((FORMS as readonly string[]).includes(form)) { where.push('e.form = ?'); binds.push(form) }
  const job = Number(url.searchParams.get('job') ?? 0)
  if (job) { where.push('e.job_id = ?'); binds.push(job) }
  const owner = clean(url.searchParams.get('owner') ?? '', 60)
  if (owner === '-') where.push(`(e.owner IS NULL OR e.owner = '')`)
  else if (owner) { where.push('e.owner = ?'); binds.push(owner) }
  if (type) { where.push(`(e.enquiry_type = ? OR json_extract(e.details, '$."Career field"') = ?)`); binds.push(type, type) }
  if (q) {
    where.push('(e.ref LIKE ? OR c.name LIKE ? OR c.email LIKE ? OR c.organisation LIKE ? OR e.message LIKE ? OR e.details LIKE ?)')
    for (let i = 0; i < 6; i++) binds.push(`%${q}%`)
  }
  const sql = `SELECT e.ref, e.form, e.status, e.enquiry_type, e.solution, e.owner, e.follow_up_on, e.created_at, e.updated_at, e.last_inbound_at, e.last_outbound_at,
      substr(e.message, 1, 160) AS snippet, json_extract(e.details, '$."Career field"') AS career_field, e.cv_key IS NOT NULL AS has_cv,
      c.name, c.email, c.organisation
    FROM enquiries e JOIN contacts c ON c.id = e.contact_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY COALESCE(e.last_inbound_at, e.created_at) DESC LIMIT 200`
  const rows = await env.DB.prepare(sql).bind(...binds).all<EnquiryRow & { snippet: string }>()
  return rows.results.map((r) => ({ ...r, has_cv: !!(r as unknown as { has_cv: number }).has_cv, needs_reply: needsReply(r) }))
}

async function stats(env: Env) {
  const counts = await env.DB.prepare('SELECT form, status, COUNT(*) AS n FROM enquiries GROUP BY form, status').all<{ form: string; status: Status; n: number }>()
  const nr = await env.DB.prepare(`SELECT e.form, COUNT(*) AS n FROM enquiries e WHERE ${NEEDS_REPLY_SQL} GROUP BY e.form`).all<{ form: string; n: number }>()
  const due = await env.DB.prepare(`SELECT COUNT(*) AS n FROM enquiries e WHERE ${DUE_SQL}`).bind(today()).first<{ n: number }>()
  const sum = (rows: { n: number }[]) => rows.reduce((a, r) => a + r.n, 0)
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, sum(counts.results.filter((c) => c.status === s))]))
  const forms = Object.fromEntries(FORMS.map((f) => {
    const rows = counts.results.filter((c) => c.form === f)
    return [f, { total: sum(rows), open: sum(rows.filter((r) => !DONE.includes(r.status))), needs_reply: nr.results.find((r) => r.form === f)?.n ?? 0 }]
  }))
  return {
    byStatus, forms,
    needs_reply: sum(nr.results), due: due?.n ?? 0,
    open: STATUSES.filter((s) => !DONE.includes(s)).reduce((a, s) => a + byStatus[s], 0),
    done: DONE.reduce((a, s) => a + byStatus[s], 0),
    total: sum(counts.results),
  }
}

/** Numbers for the Overview: a chosen period (7, 30 or 90 days) compared with the one before, and what needs action now. */
async function overview(env: Env, requestedDays: number) {
  const days = [7, 30, 90].includes(requestedDays) ? requestedDays : 30
  const since = daysAgoIso(days)
  const prevSince = daysAgoIso(days * 2)
  const db = env.DB
  const targetMs = (await settings(env)).replyTargetHours * 3600000
  const [daily, prev, types, pages, replies, pipeline, attention, sent, firsts, owned, users] = await Promise.all([
    db.prepare(`SELECT date(created_at, '+3 hours') AS d, form, COUNT(*) AS n FROM enquiries WHERE created_at >= ? GROUP BY d, form`).bind(since).all<{ d: string; form: string; n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM enquiries WHERE created_at >= ? AND created_at < ?`).bind(prevSince, since).first<{ n: number }>(),
    db.prepare(`SELECT form, COALESCE(CASE WHEN form = 'cv' THEN json_extract(details, '$."Career field"') ELSE enquiry_type END, 'Not stated') AS label, COUNT(*) AS n
      FROM enquiries WHERE created_at >= ? GROUP BY form, label ORDER BY n DESC`).bind(since).all<{ form: string; label: string; n: number }>(),
    db.prepare(`SELECT COALESCE(NULLIF(rtrim(substr(source_page, 1, instr(source_page || '?', '?') - 1), '/'), ''), '/') AS page, COUNT(*) AS n
      FROM enquiries WHERE created_at >= ? AND source_page IS NOT NULL GROUP BY page ORDER BY n DESC LIMIT 6`).bind(since).all<{ page: string; n: number }>(),
    db.prepare(`SELECT e.created_at, MIN(m.created_at) AS first_out FROM enquiries e LEFT JOIN messages m ON m.enquiry_id = e.id AND m.kind = 'out'
      WHERE e.created_at >= ? GROUP BY e.id`).bind(since).all<{ created_at: string; first_out: string | null }>(),
    db.prepare(`SELECT form, status, COUNT(*) AS n FROM enquiries GROUP BY form, status`).all<{ form: string; status: Status; n: number }>(),
    db.prepare(`SELECT e.ref, e.form, e.status, e.enquiry_type, e.follow_up_on, e.created_at, e.last_inbound_at, e.last_outbound_at, e.owner,
        json_extract(e.details, '$."Career field"') AS career_field, c.name, c.organisation
      FROM enquiries e JOIN contacts c ON c.id = e.contact_id
      WHERE (${NEEDS_REPLY_SQL}) OR (${DUE_SQL}) ORDER BY COALESCE(e.last_inbound_at, e.created_at) LIMIT 8`).bind(today()).all<EnquiryRow & { career_field: string | null }>(),
    // Team: replies sent in the period, who answered first and how fast, and what each person owns.
    db.prepare(`SELECT author, COUNT(*) AS n FROM messages WHERE kind = 'out' AND created_at >= ? AND author IS NOT NULL GROUP BY author`).bind(since).all<{ author: string; n: number }>(),
    db.prepare(`SELECT e.created_at, m.author, m.created_at AS t FROM enquiries e
      JOIN messages m ON m.id = (SELECT id FROM messages WHERE enquiry_id = e.id AND kind = 'out' ORDER BY created_at, id LIMIT 1)
      WHERE e.created_at >= ?`).bind(since).all<{ created_at: string; author: string; t: string }>(),
    db.prepare(`SELECT owner, COUNT(*) AS n, SUM(status = 'won') AS won, SUM(status = 'lost') AS lost, SUM(status NOT IN ('won','lost','closed')) AS open
      FROM enquiries WHERE owner IS NOT NULL AND owner != '' GROUP BY owner`).all<{ owner: string; n: number; won: number; lost: number; open: number }>(),
    db.prepare(`SELECT name FROM users WHERE active = 1`).all<{ name: string }>(),
  ])

  // The chart: one bar per day up to 30 days, one per week for 90 days. Oldest first.
  const dayList = Array.from({ length: days }, (_, i) => new Date(Date.now() + NAIROBI - (days - 1 - i) * 86400000).toISOString().slice(0, 10))
  const count = (d: string, form: string) => daily.results.find((r) => r.d === d && r.form === form)?.n ?? 0
  const perDay = dayList.map((d) => ({ date: d, enquiry: count(d, 'enquiry'), cv: count(d, 'cv') }))
  const series = days <= 30 ? perDay : Array.from({ length: Math.ceil(days / 7) }, (_, w) => {
    const chunk = perDay.slice(w * 7, w * 7 + 7)
    return { date: chunk[0].date, end: chunk[chunk.length - 1].date, enquiry: chunk.reduce((a, d) => a + d.enquiry, 0), cv: chunk.reduce((a, d) => a + d.cv, 0) }
  })

  const hours = replies.results.filter((r) => r.first_out).map((r) => (Date.parse(r.first_out!) - Date.parse(r.created_at)) / 3600000).sort((a, b) => a - b)
  const median = hours.length ? hours[Math.floor((hours.length - 1) / 2)] : null
  const withinTarget = replies.results.filter((r) => r.first_out && Date.parse(r.first_out) - Date.parse(r.created_at) <= targetMs).length
  const waiting = replies.results.filter((r) => !r.first_out).length

  const pipe = (form: string) => Object.fromEntries(STATUSES.map((s) => [s, pipeline.results.find((r) => r.form === form && r.status === s)?.n ?? 0]))
  const enquiryPipe = pipe('enquiry')
  const decided = enquiryPipe.won + enquiryPipe.lost
  const today_ = perDay[perDay.length - 1]

  // One row per active user, plus anyone else who replied or owns something.
  const names = [...new Set([...users.results.map((u) => u.name), ...sent.results.map((r) => r.author), ...owned.results.map((r) => r.owner)])]
    .filter((n) => n && !n.includes('@'))
  const team = names.map((name) => {
    const mine = firsts.results.filter((f) => f.author === name).map((f) => (Date.parse(f.t) - Date.parse(f.created_at)) / 3600000).sort((a, b) => a - b)
    const o = owned.results.find((r) => r.owner === name)
    return {
      name,
      replies: sent.results.find((r) => r.author === name)?.n ?? 0,
      firstReplies: mine.length,
      medianFirstHours: mine.length ? mine[Math.floor((mine.length - 1) / 2)] : null,
      owned: o?.n ?? 0, open: o?.open ?? 0, won: o?.won ?? 0, lost: o?.lost ?? 0,
    }
  }).sort((a, b) => b.replies - a.replies || b.owned - a.owned || a.name.localeCompare(b.name))

  const total = replies.results.length
  return {
    days,
    series,
    total,
    previous: prev?.n ?? 0,
    change: prev?.n ? Math.round(((total - prev.n) / prev.n) * 100) : null,
    byForm: Object.fromEntries(FORMS.map((f) => [f, types.results.filter((t) => t.form === f).reduce((a, t) => a + t.n, 0)])),
    newToday: today_.enquiry + today_.cv,
    types: types.results,
    pages: pages.results,
    response: { medianHours: median, withinTarget, targetHours: targetMs / 3600000, answered: hours.length, waiting },
    winRate: decided ? Math.round((enquiryPipe.won / decided) * 100) : null,
    pipeline: { enquiry: enquiryPipe, cv: pipe('cv') },
    team,
    attention: attention.results.map((r) => ({
      ref: r.ref, form: r.form, status: r.status, name: r.name, organisation: r.organisation, owner: r.owner,
      label: r.form === 'cv' ? r.career_field : r.enquiry_type,
      since: r.last_inbound_at ?? r.created_at,
      reason: needsReply(r) ? (r.status === 'new' ? 'Not answered yet' : 'Replied, waiting for us') : `Follow-up due ${r.follow_up_on}`,
    })),
  }
}

async function updateEnquiry(env: Env, e: EnquiryRow, body: Record<string, unknown>, author: string) {
  const changes: string[] = []
  const sets: string[] = []
  const binds: unknown[] = []
  if (typeof body.status === 'string' && body.status !== e.status) {
    if (!(STATUSES as readonly string[]).includes(body.status)) return fail('Unknown status')
    sets.push('status = ?'); binds.push(body.status)
    changes.push(`Status changed to ${statusLabel(e.form, body.status as Status)}`)
  }
  if (typeof body.owner === 'string' && clean(body.owner, 60) !== (e.owner ?? '')) {
    const owner = clean(body.owner, 60)
    sets.push('owner = ?'); binds.push(owner || null)
    changes.push(owner ? `Assigned to ${owner}` : 'Unassigned')
  }
  if (typeof body.follow_up_on === 'string' && body.follow_up_on !== (e.follow_up_on ?? '')) {
    const d = body.follow_up_on
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return fail('Follow-up date must be YYYY-MM-DD')
    sets.push('follow_up_on = ?'); binds.push(d || null)
    changes.push(d ? `Follow-up set for ${d}` : 'Follow-up cleared')
  }
  if (!sets.length) return json({ ok: true })
  sets.push('updated_at = ?'); binds.push(nowIso())
  await env.DB.prepare(`UPDATE enquiries SET ${sets.join(', ')} WHERE id = ?`).bind(...binds, e.id).run()
  for (const c of changes) await logEvent(env, e.id, c, author)
  return json({ ok: true })
}

async function exportCsv(env: Env) {
  const rows = await env.DB.prepare(`SELECT e.ref, e.form, e.created_at, e.status, e.owner, e.follow_up_on, c.name, c.email, c.phone, c.organisation,
      e.enquiry_type, e.solution, e.roles, e.headcount, e.team_location, e.start_date, e.details, e.cv_name, e.message
    FROM enquiries e JOIN contacts c ON c.id = e.contact_id ORDER BY e.created_at DESC`).all<Record<string, unknown>>()
  const cols = ['ref', 'form', 'created_at', 'status', 'owner', 'follow_up_on', 'name', 'email', 'phone', 'organisation', 'enquiry_type', 'solution', 'roles', 'headcount', 'team_location', 'start_date', 'details', 'cv_name', 'message']
  // Quote every cell; prefix formula-like values so spreadsheets don't run them.
  const cell = (v: unknown) => {
    let s = v == null ? '' : String(v)
    if (/^[=+\-@]/.test(s)) s = `'${s}`
    return `"${s.replace(/"/g, '""')}"`
  }
  const flat = (r: Record<string, unknown>) => ({
    ...r,
    form: r.form === 'cv' ? 'CV' : 'Contact',
    details: Object.entries(parseDetails(r.details as string | null)).map(([k, v]) => `${k}: ${v}`).join('; '),
  })
  const csv = [cols.join(','), ...rows.results.map(flat).map((r) => cols.map((c) => cell((r as Record<string, unknown>)[c])).join(','))].join('\r\n')
  return new Response(csv, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="avenyra-submissions-${today()}.csv"`, 'cache-control': 'no-store' },
  })
}

async function sendDigest(env: Env) {
  const s = await settings(env)
  if (!s.digest) return
  const d = today()
  const rows = await env.DB.prepare(`SELECT e.ref, e.form, e.status, e.follow_up_on, e.created_at, e.last_inbound_at, e.last_outbound_at, c.name, c.organisation
    FROM enquiries e JOIN contacts c ON c.id = e.contact_id
    WHERE (${NEEDS_REPLY_SQL}) OR (${DUE_SQL}) ORDER BY e.created_at`).bind(d).all<EnquiryRow>()
  if (!rows.results.length) return
  const items: DigestRow[] = rows.results.map((r) => ({
    ref: r.ref,
    form: r.form,
    name: r.name,
    organisation: r.organisation,
    status: r.status,
    reason: needsReply(r) ? (r.status === 'new' ? 'not answered yet' : 'replied, waiting for us') : `follow-up due ${r.follow_up_on}`,
  }))
  const mail = digest(env, items)
  for (const to of s.teamEmails) await sendMail(env, { to, subject: mail.subject, text: mail.text })
}

// ---------- Settings page ----------

async function settingsRoute(req: Request, env: Env, path: string, me: User) {
  if (path === '/api/settings' && req.method === 'GET') {
    const rows = await env.DB.prepare('SELECT key, updated_at, updated_by FROM settings').all<{ key: string; updated_at: string; updated_by: string }>()
    const keyFor = { resend: env.RESEND_API_KEY, brevo: env.BREVO_API_KEY, log: 'test' }
    return json({
      ok: true,
      settings: await settings(env),
      defaults: defaults(env),
      meta: {
        provider: env.MAIL_PROVIDER,
        providerReady: !!keyFor[env.MAIL_PROVIDER],
        verifiedDomain: verifiedDomain(env),
        replyDomain: env.REPLY_DOMAIN,
        placeholders: PLACEHOLDERS,
        updated: Object.fromEntries(rows.results.map((r) => [r.key, { at: r.updated_at, by: r.updated_by }])),
      },
    })
  }
  if (me.role !== 'admin') return fail('Only admins can change settings.', 403)

  if (path === '/api/settings/mail' && req.method === 'GET') return json({ ok: true, connection: await connectionForPage(env), replyDomain: env.REPLY_DOMAIN })
  if (path === '/api/settings/mail' && req.method === 'PUT') {
    const error = await saveConnection(env, (await req.json().catch(() => ({}))) as Record<string, unknown>, me.name).catch((e) => (e instanceof Error ? e.message : String(e)))
    if (error) return fail(error)
    return json({ ok: true, connection: await connectionForPage(env) })
  }
  if (path === '/api/settings/mail' && req.method === 'DELETE') {
    await resetConnection(env)
    return json({ ok: true, connection: await connectionForPage(env) })
  }
  if (path === '/api/settings/inbound' && req.method === 'GET') return json({ ok: true, ...(await inboundStatus(env)) })
  if (path === '/api/settings/system' && req.method === 'GET') return json({ ok: true, ...(await systemInfo(env)) })

  if (path === '/api/settings' && req.method === 'PUT') {
    const checked = validate(env, (await req.json().catch(() => ({}))) as Record<string, unknown>)
    if (!checked.ok) return fail(checked.error)
    await save(env, checked.value, me.name)
    return json({ ok: true, settings: await settings(env) })
  }

  if (path === '/api/settings/test' && req.method === 'POST') {
    if (await overLimit(env, `test-mail:${me.id}`, 5, 600)) return fail('Too many test emails. Try again in a few minutes.', 429)
    const form = ((await req.json().catch(() => ({}))) as { form?: string }).form === 'cv' ? 'cv' : 'enquiry'
    const s = await settings(env)
    const sample = confirmation(s, {
      ref: form === 'cv' ? 'CV-1000' : 'AVG-1000', form, name: me.name, email: me.email,
      organisation: form === 'cv' ? null : 'Example Organisation', enquiry_type: form === 'cv' ? null : 'Request a consultation',
      details: form === 'cv' ? { 'Career field': 'Finance & Payroll' } : undefined,
      message: 'This is a test message from the Settings page.',
    })
    const sent = await sendMail(env, { to: me.email, subject: `[Test] ${sample.subject}`, text: sample.text })
    if (sent.status === 'failed') return fail(`The test email could not be sent: ${sent.error}`, 502)
    return json({ ok: true, delivery: sent.status, to: me.email })
  }
  return fail('Not found', 404)
}

// ---------- Bulk actions ----------

/** The same change for many submissions: stage, owner or follow-up date. Each change is logged on each one. */
async function bulkUpdate(env: Env, body: Record<string, unknown>, author: string) {
  const refs = (Array.isArray(body.refs) ? body.refs : []).map(String).filter((r) => new RegExp(`^${REF}$`).test(r)).slice(0, 200)
  if (!refs.length) return fail('Choose at least one submission.')
  const change: Record<string, unknown> = {}
  for (const k of ['status', 'owner', 'follow_up_on']) if (k in body) change[k] = body[k]
  if (!Object.keys(change).length) return fail('Nothing to change.')
  let done = 0
  for (const ref of refs) {
    const e = await getEnquiry(env, ref)
    if (!e) continue
    const res = await updateEnquiry(env, e, change, author)
    if (res.ok) done++
    else return res
  }
  return json({ ok: true, updated: done })
}

// ---------- System info and data retention ----------

async function systemInfo(env: Env) {
  const one = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number | string | null }>())?.n ?? 0
  const [submissions, contacts, cvFiles, users, jobs, openJobs, outboxFailed, lastEvent, lastDigest, lastSubmission] = await Promise.all([
    one('SELECT COUNT(*) AS n FROM enquiries'), one('SELECT COUNT(*) AS n FROM contacts'), one('SELECT COUNT(*) AS n FROM enquiries WHERE cv_key IS NOT NULL'),
    one('SELECT COUNT(*) AS n FROM users WHERE active = 1'), one('SELECT COUNT(*) AS n FROM jobs'), one(`SELECT COUNT(*) AS n FROM jobs WHERE status = 'open'`),
    one(`SELECT COUNT(*) AS n FROM outbox WHERE status = 'failed' AND created_at >= datetime('now', '-7 days')`),
    one('SELECT MAX(day) AS n FROM form_events'), one(`SELECT MAX(created_at) AS n FROM outbox WHERE subject LIKE 'Portal:%'`), one('SELECT MAX(created_at) AS n FROM enquiries'),
  ])
  return {
    counts: { submissions, contacts, cvFiles, users, jobs, openJobs, outboxFailed },
    last: { event: lastEvent || null, digest: lastDigest || null, submission: lastSubmission || null },
    config: { siteOrigins: list(env.SITE_ORIGIN), crmUrl: env.CRM_URL, replyDomain: env.REPLY_DOMAIN, settingsKey: !!env.SETTINGS_KEY, turnstile: !!env.TURNSTILE_SECRET },
  }
}

/** Deletes what Settings → Data & privacy says not to keep. Runs with the daily digest. */
async function applyRetention(env: Env) {
  const s = await settings(env)
  const monthsAgo = (m: number) => new Date(Date.now() - m * 30.44 * 86400000).toISOString()
  if (s.cvMonths > 0 && env.FILES) {
    const old = await env.DB.prepare('SELECT id, cv_key FROM enquiries WHERE cv_key IS NOT NULL AND created_at < ? LIMIT 200').bind(monthsAgo(s.cvMonths)).all<{ id: number; cv_key: string }>()
    for (const r of old.results) {
      await env.FILES.delete(r.cv_key)
      await env.DB.prepare('UPDATE enquiries SET cv_key = NULL WHERE id = ?').bind(r.id).run()
      await logEvent(env, r.id, `CV file deleted after ${s.cvMonths} months (Settings → Data & privacy)`)
    }
  }
  if (s.retentionMonths > 0) {
    const old = await env.DB.prepare(`SELECT id, cv_key FROM enquiries WHERE status IN ('won','lost','closed') AND updated_at < ? LIMIT 200`).bind(monthsAgo(s.retentionMonths)).all<{ id: number; cv_key: string | null }>()
    for (const r of old.results) {
      if (r.cv_key) await env.FILES?.delete(r.cv_key)
      await env.DB.batch([
        env.DB.prepare('DELETE FROM messages WHERE enquiry_id = ?').bind(r.id),
        env.DB.prepare('DELETE FROM enquiries WHERE id = ?').bind(r.id),
      ])
    }
    await env.DB.prepare('DELETE FROM contacts WHERE id NOT IN (SELECT contact_id FROM enquiries)').run()
  }
}
