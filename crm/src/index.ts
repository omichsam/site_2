import { checkPassword, clearCookie, configured, sessionCookie, signedIn } from './auth'
import { createEnquiry, getEnquiry, logEvent, replyToContact, type EnquiryRow } from './enquiries'
import { handleEmail } from './inbound'
import { sendMail } from './mail'
import { digest, type DigestRow } from './templates'
import { type Env, clean, clientIp, DONE, fail, isEmail, json, list, nowIso, overLimit, STATUS_LABEL, STATUSES, type Status } from './util'

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url)
    try {
      if (url.pathname === '/api/enquiries' && (req.method === 'POST' || req.method === 'OPTIONS')) return publicSubmit(req, env, ctx)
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

// ---------- Public: the website's Contact form ----------

function corsHeaders(req: Request, env: Env): Record<string, string> | null {
  const origin = req.headers.get('origin')
  if (!origin || !list(env.SITE_ORIGIN).includes(origin)) return null
  return { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' }
}

async function publicSubmit(req: Request, env: Env, ctx: ExecutionContext) {
  const cors = corsHeaders(req, env)
  if (!cors) return fail('Not allowed', 403)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (await overLimit(env, `form:${clientIp(req)}`, 5, 600)) return fail('Too many enquiries from this connection. Please try again in a few minutes.', 429, cors)

  const data = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!data) return fail('Invalid request', 400, cors)
  // Hidden field that people never fill in; bots often do. Pretend success.
  if (clean(data.website, 200)) return json({ ok: true, ref: 'AVG-0000' }, 200, cors)

  if (env.TURNSTILE_SECRET) {
    const form = new FormData()
    form.append('secret', env.TURNSTILE_SECRET)
    form.append('response', clean(data.turnstile, 2048))
    form.append('remoteip', clientIp(req))
    const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form }).then((r) => r.json<{ success: boolean }>())
    if (!check.success) return fail('The spam check did not pass. Please reload the page and try again.', 400, cors)
  }

  const input = {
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
  if (path === '/api/enquiries' && req.method === 'GET') return json({ ok: true, items: await listEnquiries(env, url) })
  if (path === '/api/export.csv') return exportCsv(env)

  const m = path.match(/^\/api\/enquiries\/(AVG-\d+)(\/reply|\/notes)?$/)
  if (!m) return fail('Not found', 404)
  const e = await getEnquiry(env, m[1])
  if (!e) return fail('Enquiry not found', 404)

  if (!m[2] && req.method === 'GET') {
    const messages = await env.DB.prepare('SELECT * FROM messages WHERE enquiry_id = ? ORDER BY created_at, id').bind(e.id).all()
    const others = await env.DB.prepare('SELECT ref, status, created_at FROM enquiries WHERE contact_id = ? AND id != ? ORDER BY created_at DESC').bind(e.contact_id, e.id).all()
    return json({ ok: true, enquiry: publicEnquiry(e), messages: messages.results, others: others.results })
  }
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

/** The enquiry without its secret reply token. */
function publicEnquiry(e: EnquiryRow) {
  const { reply_token: _token, ...rest } = e
  return { ...rest, needs_reply: needsReply(e) }
}

const needsReply = (e: Pick<EnquiryRow, 'status' | 'last_inbound_at' | 'last_outbound_at'>) =>
  !DONE.includes(e.status) && !!e.last_inbound_at && (!e.last_outbound_at || e.last_inbound_at > e.last_outbound_at)

const NEEDS_REPLY_SQL = `e.status NOT IN ('won','lost','closed') AND e.last_inbound_at IS NOT NULL AND (e.last_outbound_at IS NULL OR e.last_inbound_at > e.last_outbound_at)`
const DUE_SQL = `e.status NOT IN ('won','lost','closed') AND e.follow_up_on IS NOT NULL AND e.follow_up_on <= ?`
const today = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10) // Nairobi date

async function listEnquiries(env: Env, url: URL) {
  const view = url.searchParams.get('view') ?? 'open'
  const q = clean(url.searchParams.get('q') ?? '', 100)
  const where: string[] = []
  const binds: unknown[] = []
  if (view === 'needs_reply') where.push(NEEDS_REPLY_SQL)
  else if (view === 'due') { where.push(DUE_SQL); binds.push(today()) }
  else if (view === 'open') where.push(`e.status NOT IN ('won','lost','closed')`)
  else if ((STATUSES as readonly string[]).includes(view)) { where.push('e.status = ?'); binds.push(view) }
  if (q) {
    where.push('(e.ref LIKE ? OR c.name LIKE ? OR c.email LIKE ? OR c.organisation LIKE ? OR e.message LIKE ?)')
    for (let i = 0; i < 5; i++) binds.push(`%${q}%`)
  }
  const sql = `SELECT e.ref, e.status, e.enquiry_type, e.solution, e.owner, e.follow_up_on, e.created_at, e.updated_at, e.last_inbound_at, e.last_outbound_at,
      c.name, c.email, c.organisation
    FROM enquiries e JOIN contacts c ON c.id = e.contact_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY COALESCE(e.last_inbound_at, e.created_at) DESC LIMIT 200`
  const rows = await env.DB.prepare(sql).bind(...binds).all<EnquiryRow>()
  return rows.results.map((r) => ({ ...r, needs_reply: needsReply(r) }))
}

async function stats(env: Env) {
  const counts = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM enquiries GROUP BY status').all<{ status: Status; n: number }>()
  const nr = await env.DB.prepare(`SELECT COUNT(*) AS n FROM enquiries e WHERE ${NEEDS_REPLY_SQL}`).first<{ n: number }>()
  const due = await env.DB.prepare(`SELECT COUNT(*) AS n FROM enquiries e WHERE ${DUE_SQL}`).bind(today()).first<{ n: number }>()
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, counts.results.find((c) => c.status === s)?.n ?? 0]))
  const open = STATUSES.filter((s) => !DONE.includes(s)).reduce((sum, s) => sum + byStatus[s], 0)
  return { byStatus, needs_reply: nr?.n ?? 0, due: due?.n ?? 0, open, total: Object.values(byStatus).reduce((a, b) => a + b, 0) }
}

async function updateEnquiry(env: Env, e: EnquiryRow, body: Record<string, unknown>, author: string) {
  const changes: string[] = []
  const sets: string[] = []
  const binds: unknown[] = []
  if (typeof body.status === 'string' && body.status !== e.status) {
    if (!(STATUSES as readonly string[]).includes(body.status)) return fail('Unknown status')
    sets.push('status = ?'); binds.push(body.status)
    changes.push(`Status changed to ${STATUS_LABEL[body.status as Status]}`)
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
  const rows = await env.DB.prepare(`SELECT e.ref, e.created_at, e.status, e.owner, e.follow_up_on, c.name, c.email, c.phone, c.organisation,
      e.enquiry_type, e.solution, e.roles, e.headcount, e.team_location, e.start_date, e.message
    FROM enquiries e JOIN contacts c ON c.id = e.contact_id ORDER BY e.created_at DESC`).all<Record<string, unknown>>()
  const cols = ['ref', 'created_at', 'status', 'owner', 'follow_up_on', 'name', 'email', 'phone', 'organisation', 'enquiry_type', 'solution', 'roles', 'headcount', 'team_location', 'start_date', 'message']
  // Quote every cell; prefix formula-like values so spreadsheets don't run them.
  const cell = (v: unknown) => {
    let s = v == null ? '' : String(v)
    if (/^[=+\-@]/.test(s)) s = `'${s}`
    return `"${s.replace(/"/g, '""')}"`
  }
  const csv = [cols.join(','), ...rows.results.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n')
  return new Response(csv, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="avenyra-enquiries-${today()}.csv"`, 'cache-control': 'no-store' },
  })
}

async function sendDigest(env: Env) {
  const d = today()
  const rows = await env.DB.prepare(`SELECT e.ref, e.status, e.follow_up_on, e.created_at, e.last_inbound_at, e.last_outbound_at, c.name, c.organisation
    FROM enquiries e JOIN contacts c ON c.id = e.contact_id
    WHERE (${NEEDS_REPLY_SQL}) OR (${DUE_SQL}) ORDER BY e.created_at`).bind(d).all<EnquiryRow>()
  if (!rows.results.length) return
  const items: DigestRow[] = rows.results.map((r) => ({
    ref: r.ref,
    name: r.name,
    organisation: r.organisation,
    status: r.status,
    reason: needsReply(r) ? (r.status === 'new' ? 'not answered yet' : 'replied, waiting for us') : `follow-up due ${r.follow_up_on}`,
  }))
  const mail = digest(env, items)
  for (const to of list(env.TEAM_EMAIL)) await sendMail(env, { to, subject: mail.subject, text: mail.text })
}
