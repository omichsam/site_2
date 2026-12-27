// Website CORS and the form funnel.
import { allowedOrigins } from './settings'
import { type Env, clean, clientIp, fail, overLimit } from './util'

const NAIROBI = 3 * 3600 * 1000
const today = () => new Date(Date.now() + NAIROBI).toISOString().slice(0, 10)

/** CORS for the website's own origins (SITE_ORIGIN). */
export async function siteCors(req: Request, env: Env, methods = 'GET, POST, OPTIONS'): Promise<Record<string, string> | null> {
  const origin = req.headers.get('origin')
  if (!origin || !(await allowedOrigins(env)).includes(origin)) return null
  return { 'access-control-allow-origin': origin, 'access-control-allow-methods': methods, 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' }
}

// ---------- public: funnel events ----------

const EVENT_FORMS = ['enquiry', 'cv']
const EVENT_TYPES = ['view', 'start', 'submit']

/** A funnel count from the website. Sent with sendBeacon, so the body may arrive as text/plain. */
export async function publicEvent(req: Request, env: Env) {
  const cors = await siteCors(req, env, 'POST, OPTIONS')
  if (!cors) return fail('Not allowed', 403)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (await overLimit(env, `events:${clientIp(req)}`, 120, 600)) return new Response(null, { status: 204, headers: cors })
  const data = (await req.text().then((t) => JSON.parse(t.slice(0, 2000))).catch(() => null)) as Record<string, unknown> | null
  if (data?.kind === 'error') {
    // A script error on the website: written to the Worker's log (Cloudflare → Workers → avenyra-crm →
    // Logs, kept 3 days on the free plan), not the database. Anyone can send one, so they are marked
    // unverified and limited for the whole site as well as per address. The page path, and the message and
    // script cut short, without web address queries, email addresses or long numbers; nothing about the visitor.
    if (await overLimit(env, 'site-errors', 200, 3600)) return new Response(null, { status: 204, headers: cors })
    const message = clean(data.message, 300).replace(/\?[^\s'")]*=[^\s'")]*/g, '').replace(/[^\s@'"<>]+@[^\s@'"<>]+/g, '[email]').replace(/\d{6,}/g, '[number]')
    const page = clean(data.page, 120).split('?')[0].replace(/[^\w\-/]/g, '').slice(0, 80) || '/'
    console.error(JSON.stringify({
      websiteError: message, unverified: true, source: clean(data.source, 200).split('?')[0], line: Number(data.line) || 0,
      page,
    }))
    return new Response(null, { status: 204, headers: cors })
  }
  const form = String(data?.form ?? '')
  const type = String(data?.type ?? '')
  if (!EVENT_FORMS.includes(form) || !EVENT_TYPES.includes(type)) return new Response(null, { status: 204, headers: cors })
  // The path only, without the query string, so nothing personal can be passed in a URL.
  const page = clean(data?.page, 120).split('?')[0].replace(/[^\w\-/]/g, '').slice(0, 80) || '/'
  await env.DB.prepare(`INSERT INTO form_events (day, form, type, page, count) VALUES (?, ?, ?, ?, 1)
    ON CONFLICT(day, form, type, page) DO UPDATE SET count = count + 1`).bind(today(), form, type, page).run()
  return new Response(null, { status: 204, headers: cors })
}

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
