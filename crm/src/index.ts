import { checkPassword, clearCookie, configured, sessionCookie, signedIn } from './auth'
import { createEnquiry, getEnquiry, logEvent, replyToContact, type EnquiryRow, type NewEnquiry } from './enquiries'
import { handleEmail } from './inbound'
import { sendMail } from './mail'
import { digest, type DigestRow } from './templates'
import { type Env, clean, clientIp, DONE, fail, FORMS, isEmail, json, list, nowIso, overLimit, randomHex, statusLabel, STATUSES, type Status } from './util'

const REF = '(?:AVG|CV)-\\d+'

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url)
    try {
      const isPublic = req.method === 'POST' || req.method === 'OPTIONS'
      if (url.pathname === '/api/enquiries' && isPublic) return publicSubmit(req, env, ctx)
      if (url.pathname === '/api/cv' && isPublic) return publicCv(req, env, ctx)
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
    await env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(Math.floor(Date.now() / 1000) - 86400).run()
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
  await env.FILES.put(key, file.stream(), { httpMetadata: { contentType: kind.mime }, customMetadata: { name: fileName } })

  const details = Object.fromEntries(([
    ['Location', text('location', 120)],
    ['Career field', text('category', 80)],
    ['Preferred employment type', text('employmentType', 60)],
    ['Highest qualification', text('qualification', 80)],
    ['Years of experience', text('experience', 60)],
  ] as const).filter(([, v]) => v))

  const ref = await createEnquiry(env, {
    ...EMPTY, form: 'cv', name, email, phone: text('phone', 40), message: text('message', 5000, true), source_page: text('page', 300),
    details, cv: { key, name: fileName, size: file.size, type: kind.mime },
  }, ctx)
  return json({ ok: true, ref }, 201, cors)
}

// ---------- Dashboard API (signed in) ----------

async function api(req: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname.replace(/\/$/, '')
  if (path === '/api/login' && req.method === 'POST') {
    if (!configured(env)) return fail('The CRM password is not set up yet (ADMIN_PASSWORD, SESSION_SECRET).', 503)
    if (await overLimit(env, `login:${clientIp(req)}`, 10, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    const body = (await req.json().catch(() => ({}))) as { password?: string }
    if (!(await checkPassword(env, String(body.password ?? '')))) return fail('Incorrect password.', 401)
    return json({ ok: true }, 200, { 'set-cookie': await sessionCookie(env) })
  }
  if (path === '/api/logout' && req.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': clearCookie() })

  if (!(await signedIn(env, req))) return fail('Please sign in.', 401)
  // Changes must come from the dashboard's own scripts (with SameSite=Strict, this blocks cross-site requests).
  if (req.method !== 'GET' && req.headers.get('x-crm') !== '1') return fail('Not allowed', 403)
  const author = clean(req.headers.get('x-crm-user') ?? '', 60) || 'Team'

  if (path === '/api/me') return json({ ok: true, provider: env.MAIL_PROVIDER })
  if (path === '/api/stats') return json({ ok: true, ...(await stats(env)) })
  if (path === '/api/overview') return json({ ok: true, ...(await overview(env)) })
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
  // A plain download link can't send headers, so the name comes in ?by=.
  if (m[2] === '/cv' && req.method === 'GET') return downloadCv(env, e, clean(url.searchParams.get('by') ?? '', 60) || author)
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

/** Numbers for the Overview screen: the last 30 days, and what needs action now. */
async function overview(env: Env) {
  const since = daysAgoIso(30)
  const db = env.DB
  const [daily, types, pages, replies, pipeline, attention] = await Promise.all([
    db.prepare(`SELECT date(created_at, '+3 hours') AS d, form, COUNT(*) AS n FROM enquiries WHERE created_at >= ? GROUP BY d, form`).bind(daysAgoIso(14)).all<{ d: string; form: string; n: number }>(),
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
  ])

  // Submissions per day for the last 14 days, oldest first.
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() + NAIROBI - (13 - i) * 86400000).toISOString().slice(0, 10))
  const series = days.map((d) => ({
    date: d,
    enquiry: daily.results.find((r) => r.d === d && r.form === 'enquiry')?.n ?? 0,
    cv: daily.results.find((r) => r.d === d && r.form === 'cv')?.n ?? 0,
  }))

  const hours = replies.results.filter((r) => r.first_out).map((r) => (Date.parse(r.first_out!) - Date.parse(r.created_at)) / 3600000).sort((a, b) => a - b)
  const median = hours.length ? hours[Math.floor((hours.length - 1) / 2)] : null
  const within24 = replies.results.filter((r) => r.first_out && Date.parse(r.first_out) - Date.parse(r.created_at) <= 86400000).length
  const waiting = replies.results.filter((r) => !r.first_out).length

  const pipe = (form: string) => Object.fromEntries(STATUSES.map((s) => [s, pipeline.results.find((r) => r.form === form && r.status === s)?.n ?? 0]))
  const enquiryPipe = pipe('enquiry')
  const decided = enquiryPipe.won + enquiryPipe.lost
  const newToday = series[series.length - 1]

  return {
    series,
    last30: { total: replies.results.length, byForm: Object.fromEntries(FORMS.map((f) => [f, types.results.filter((t) => t.form === f).reduce((a, t) => a + t.n, 0)])) },
    newToday: newToday.enquiry + newToday.cv,
    types: types.results,
    pages: pages.results,
    response: { medianHours: median, within24, answered: hours.length, waiting },
    winRate: decided ? Math.round((enquiryPipe.won / decided) * 100) : null,
    pipeline: { enquiry: enquiryPipe, cv: pipe('cv') },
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
  for (const to of list(env.TEAM_EMAIL)) await sendMail(env, { to, subject: mail.subject, text: mail.text })
}
