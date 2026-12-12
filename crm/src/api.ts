// The portal's API for other systems (Settings → Integrations).
//  - API keys: "Authorization: Bearer avk_…" on /api/v1/*. Each key has scopes,
//    an optional end date and optional allowed IP addresses. Only a hash is stored.
//  - Webhooks: a signed JSON POST to another system when something happens.
//    Header X-Avenyra-Signature: sha256=<HMAC-SHA256 of the body with the webhook's secret>.
import { logActivity } from './activity'
import type { User } from './auth'
import { sha256 } from './auth'
import { decrypt, encrypt } from './mailconn'
import { can, denied } from './permissions'
import { settings } from './settings'
import { type Env, clean, clientIp, fail, json, nowIso, overLimit, randomHex } from './util'

/** [scope, label] */
export const SCOPES = [
  ['submissions:read', 'Read submissions (Contact form and CVs), with their messages and notes'],
  ['submissions:write', 'Change a submission’s stage, owner and follow-up date'],
  ['contacts:read', 'Read contacts and companies'],
  ['jobs:read', 'Read jobs, including drafts and closed ones'],
  ['activity:read', 'Read the activity log'],
] as const
export type Scope = (typeof SCOPES)[number][0]
const SCOPE_KEYS = SCOPES.map((s) => s[0]) as string[]

/** [event, label] */
export const EVENTS = [
  ['submission.created', 'A Contact form enquiry or CV arrives'],
  ['submission.status_changed', 'A submission moves to another stage'],
  ['submission.assigned', 'A submission gets a new owner'],
  ['submission.replied', 'Someone on the team replies by email'],
] as const
export type HookEvent = (typeof EVENTS)[number][0] | 'ping'
const EVENT_KEYS = EVENTS.map((e) => e[0]) as string[]

const parse = <T>(s: string | null | undefined, fallback: T): T => { try { return s ? JSON.parse(s) : fallback } catch { return fallback } }
const body = async (req: Request) => ((await req.json().catch(() => ({}))) as Record<string, unknown>)
const pick = (arr: unknown, allowed: string[]) => [...new Set((Array.isArray(arr) ? arr : []).map(String).filter((x) => allowed.includes(x)))]
const ips = (v: unknown) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[\s,;]+/)).map((x) => clean(x, 45)).filter((x) => /^[0-9a-f.:]+$/i.test(x)))].slice(0, 20)

interface KeyRow { id: number; name: string; prefix: string; key_hash: string; scopes: string; allowed_ips: string; created_by: string | null; created_at: string; expires_at: string | null; last_used_at: string | null; last_used_ip: string | null; uses: number; revoked_at: string | null; revoked_by: string | null }
interface HookRow { id: number; name: string; url: string; events: string; secret: string; active: number; created_by: string | null; created_at: string; last_status: number | null; last_error: string | null; last_at: string | null; failures: number }

const showKey = (k: KeyRow) => ({
  id: k.id, name: k.name, prefix: k.prefix, scopes: parse<string[]>(k.scopes, []), allowedIps: parse<string[]>(k.allowed_ips, []),
  createdBy: k.created_by, createdAt: k.created_at, expiresAt: k.expires_at, lastUsedAt: k.last_used_at, lastUsedIp: k.last_used_ip, uses: k.uses,
  revokedAt: k.revoked_at, revokedBy: k.revoked_by,
  state: k.revoked_at ? 'revoked' : k.expires_at && k.expires_at < nowIso() ? 'expired' : 'active',
})
const showHook = (w: HookRow) => ({
  id: w.id, name: w.name, url: w.url, events: parse<string[]>(w.events, []), active: !!w.active, createdBy: w.created_by, createdAt: w.created_at,
  lastStatus: w.last_status, lastError: w.last_error, lastAt: w.last_at, failures: w.failures,
})

function cleanUrl(v: unknown) {
  const s = clean(v, 500)
  try {
    const u = new URL(s)
    if (u.protocol !== 'https:') return null
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(u.hostname)) return null
    return u.toString()
  } catch { return null }
}

// ---------- managing keys and webhooks (Settings → Integrations) ----------

export async function integrationsRoute(req: Request, env: Env, path: string, me: User): Promise<Response> {
  if (!can(me, 'api.manage')) return denied('API keys and webhooks')
  const s = (await settings(env)).api

  if (path === '/api/integrations' && req.method === 'GET') {
    const keys = await env.DB.prepare('SELECT * FROM api_keys ORDER BY revoked_at IS NOT NULL, id DESC').all<KeyRow>()
    const hooks = await env.DB.prepare('SELECT * FROM webhooks ORDER BY id DESC').all<HookRow>()
    return json({
      ok: true, keys: keys.results.map(showKey), webhooks: hooks.results.map(showHook),
      scopes: SCOPES.map(([key, label]) => ({ key, label })), events: EVENTS.map(([key, label]) => ({ key, label })),
      baseUrl: `${env.CRM_URL.replace(/\/$/, '')}/api/v1`, settings: s,
    })
  }

  if (path === '/api/integrations/keys' && req.method === 'POST') {
    const b = await body(req)
    const name = clean(b.name, 60)
    const scopes = pick(b.scopes, SCOPE_KEYS)
    const days = Number(b.days ?? 0)
    if (!name) return fail('Give the key a name, such as the system that will use it.')
    if (!scopes.length) return fail('Choose at least one thing the key can do.')
    if (!Number.isInteger(days) || days < 0 || days > 1825) return fail('Choose how long the key works.')
    if (s.maxKeyDays && (!days || days > s.maxKeyDays)) return fail(`Keys can work for at most ${s.maxKeyDays} days (Settings → Integrations → API).`)
    const token = `avk_${randomHex(24)}`
    const expires = days ? new Date(Date.now() + days * 86400e3).toISOString() : null
    const res = await env.DB.prepare('INSERT INTO api_keys (name, prefix, key_hash, scopes, allowed_ips, created_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(name, token.slice(0, 12), await sha256(token), JSON.stringify(scopes), JSON.stringify(ips(b.allowedIps)), me.name, expires).run()
    await logActivity(env, me.name, 'created', 'settings', `api-key:${res.meta.last_row_id}`, `Created the API key “${name}” (${scopes.join(', ')})`)
    // The only time the key is shown.
    return json({ ok: true, id: res.meta.last_row_id, token }, 201)
  }

  const k = path.match(/^\/api\/integrations\/keys\/(\d+)$/)
  if (k) {
    const row = await env.DB.prepare('SELECT * FROM api_keys WHERE id = ?').bind(Number(k[1])).first<KeyRow>()
    if (!row) return fail('Key not found', 404)
    if (req.method === 'PATCH') {
      if (row.revoked_at) return fail('This key was revoked. Create a new one.')
      const b = await body(req)
      const name = b.name === undefined ? row.name : clean(b.name, 60)
      const scopes = b.scopes === undefined ? parse<string[]>(row.scopes, []) : pick(b.scopes, SCOPE_KEYS)
      if (!name) return fail('Give the key a name.')
      if (!scopes.length) return fail('Choose at least one thing the key can do.')
      const allowed = b.allowedIps === undefined ? parse<string[]>(row.allowed_ips, []) : ips(b.allowedIps)
      await env.DB.prepare('UPDATE api_keys SET name = ?, scopes = ?, allowed_ips = ? WHERE id = ?').bind(name, JSON.stringify(scopes), JSON.stringify(allowed), row.id).run()
      await logActivity(env, me.name, 'updated', 'settings', `api-key:${row.id}`, `Changed the API key “${name}”: ${scopes.join(', ')}${allowed.length ? `; only from ${allowed.join(', ')}` : ''}`)
      return json({ ok: true })
    }
    if (req.method === 'DELETE') {
      await env.DB.prepare('UPDATE api_keys SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL').bind(nowIso(), me.name, row.id).run()
      await logActivity(env, me.name, 'revoked', 'settings', `api-key:${row.id}`, `Revoked the API key “${row.name}”`)
      return json({ ok: true })
    }
  }

  if (path === '/api/integrations/webhooks' && req.method === 'POST') {
    const b = await body(req)
    const name = clean(b.name, 60)
    const url = cleanUrl(b.url)
    const events = pick(b.events, EVENT_KEYS)
    if (!name) return fail('Give the webhook a name.')
    if (!url) return fail('Enter a public https:// address.')
    if (!events.length) return fail('Choose at least one event.')
    const secret = `whsec_${randomHex(24)}`
    const res = await env.DB.prepare('INSERT INTO webhooks (name, url, events, secret, created_by) VALUES (?, ?, ?, ?, ?)')
      .bind(name, url, JSON.stringify(events), await encrypt(env, secret), me.name).run()
    await logActivity(env, me.name, 'created', 'settings', `webhook:${res.meta.last_row_id}`, `Added the webhook “${name}” → ${new URL(url).host} (${events.join(', ')})`)
    return json({ ok: true, id: res.meta.last_row_id, secret }, 201)
  }

  const w = path.match(/^\/api\/integrations\/webhooks\/(\d+)(\/test|\/deliveries|\/secret)?$/)
  if (w) {
    const hook = await env.DB.prepare('SELECT * FROM webhooks WHERE id = ?').bind(Number(w[1])).first<HookRow>()
    if (!hook) return fail('Webhook not found', 404)
    if (!w[2] && req.method === 'PATCH') {
      const b = await body(req)
      const name = b.name === undefined ? hook.name : clean(b.name, 60)
      const url = b.url === undefined ? hook.url : cleanUrl(b.url)
      const events = b.events === undefined ? parse<string[]>(hook.events, []) : pick(b.events, EVENT_KEYS)
      const active = b.active === undefined ? !!hook.active : b.active === true
      if (!name) return fail('Give the webhook a name.')
      if (!url) return fail('Enter a public https:// address.')
      if (!events.length) return fail('Choose at least one event.')
      await env.DB.prepare('UPDATE webhooks SET name = ?, url = ?, events = ?, active = ?, failures = CASE WHEN ? THEN 0 ELSE failures END WHERE id = ?')
        .bind(name, url, JSON.stringify(events), active ? 1 : 0, active && !hook.active ? 1 : 0, hook.id).run()
      await logActivity(env, me.name, 'updated', 'settings', `webhook:${hook.id}`, `Changed the webhook “${name}”${active !== !!hook.active ? (active ? ' (turned on)' : ' (turned off)') : ''}`)
      return json({ ok: true })
    }
    if (!w[2] && req.method === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM webhook_deliveries WHERE webhook_id = ?').bind(hook.id), env.DB.prepare('DELETE FROM webhooks WHERE id = ?').bind(hook.id)])
      await logActivity(env, me.name, 'deleted', 'settings', `webhook:${hook.id}`, `Deleted the webhook “${hook.name}”`)
      return json({ ok: true })
    }
    if (w[2] === '/secret' && req.method === 'POST') {
      const secret = `whsec_${randomHex(24)}`
      await env.DB.prepare('UPDATE webhooks SET secret = ? WHERE id = ?').bind(await encrypt(env, secret), hook.id).run()
      await logActivity(env, me.name, 'updated', 'settings', `webhook:${hook.id}`, `Made a new signing secret for the webhook “${hook.name}”`)
      return json({ ok: true, secret })
    }
    if (w[2] === '/test' && req.method === 'POST') {
      if (await overLimit(env, `hook-test:${me.id}`, 10, 600)) return fail('Too many tests. Try again in a few minutes.', 429)
      const r = await deliver(env, hook, 'ping', { message: 'A test from the Avenyra Portal.', by: me.name })
      return json({ ok: true, delivery: r })
    }
    if (w[2] === '/deliveries' && req.method === 'GET') {
      const rows = await env.DB.prepare('SELECT id, event, status, ok, error, ms, created_at FROM webhook_deliveries WHERE webhook_id = ? ORDER BY id DESC LIMIT 25').bind(hook.id).all()
      return json({ ok: true, deliveries: rows.results })
    }
  }
  return fail('Not found', 404)
}

// ---------- sending webhooks ----------

async function sign(secret: string, text: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function deliver(env: Env, hook: HookRow, event: HookEvent, data: unknown) {
  const id = `dlv_${randomHex(12)}`
  const payload = JSON.stringify({ id, event, created_at: nowIso(), data })
  const started = Date.now()
  let status: number | null = null
  let error: string | null = null
  try {
    const secret = await decrypt(env, hook.secret)
    const res = await fetch(hook.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json', 'user-agent': 'Avenyra-Portal-Webhooks/1',
        'x-avenyra-event': event, 'x-avenyra-delivery': id, 'x-avenyra-signature': `sha256=${await sign(secret, payload)}`,
      },
      body: payload,
      signal: AbortSignal.timeout(8000),
    })
    status = res.status
    if (!res.ok) error = `HTTP ${res.status}`
  } catch (e) {
    error = e instanceof Error ? e.message.slice(0, 200) : 'Could not connect'
  }
  const ok = !error
  const ms = Date.now() - started
  const limit = (await settings(env)).api.webhookFailures
  await env.DB.batch([
    env.DB.prepare('INSERT INTO webhook_deliveries (webhook_id, event, status, ok, error, ms, payload) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(hook.id, event, status, ok ? 1 : 0, error, ms, payload.slice(0, 4000)),
    // Too many failures in a row: switch it off so it doesn't keep failing.
    env.DB.prepare(`UPDATE webhooks SET last_status = ?, last_error = ?, last_at = ?, failures = CASE WHEN ? THEN 0 ELSE failures + 1 END,
      active = CASE WHEN ? = 0 AND ? > 0 AND failures + 1 >= ? THEN 0 ELSE active END WHERE id = ?`)
      .bind(status, error, nowIso(), ok ? 1 : 0, ok ? 1 : 0, limit, limit, hook.id),
  ])
  // In the activity log: the first failure in a row, recovery, and being switched off (not every retry).
  const failures = hook.failures + (ok ? 0 : 1)
  if (!ok && hook.failures === 0) await logActivity(env, 'System', 'delivery failed', 'settings', `webhook:${hook.id}`, `Webhook “${hook.name}” could not deliver ${event}: ${error}`, { outcome: 'failure' })
  if (!ok && limit > 0 && failures === limit) await logActivity(env, 'System', 'switched off', 'settings', `webhook:${hook.id}`, `Webhook “${hook.name}” was switched off after ${limit} failed deliveries in a row`, { outcome: 'failure' })
  if (ok && hook.failures > 0) await logActivity(env, 'System', 'delivered', 'settings', `webhook:${hook.id}`, `Webhook “${hook.name}” is delivering again after ${hook.failures} failed ${hook.failures === 1 ? 'delivery' : 'deliveries'}`)
  return { id, ok, status, error, ms }
}

/** Sends an event to every active webhook that wants it. Never throws. */
export async function fireWebhooks(env: Env, event: HookEvent, data: unknown) {
  try {
    const hooks = await env.DB.prepare('SELECT * FROM webhooks WHERE active = 1').all<HookRow>()
    const wanted = hooks.results.filter((h) => parse<string[]>(h.events, []).includes(event))
    await Promise.all(wanted.map((h) => deliver(env, h, event, data)))
  } catch (err) {
    console.error('webhooks', err)
  }
}

/** Removes old deliveries (runs daily). */
export async function pruneDeliveries(env: Env) {
  await env.DB.prepare(`DELETE FROM webhook_deliveries WHERE id NOT IN (SELECT id FROM webhook_deliveries d2 WHERE d2.webhook_id = webhook_deliveries.webhook_id ORDER BY id DESC LIMIT 100)`).run().catch(() => {})
}

// ---------- /api/v1: for other systems ----------

export interface V1Handlers {
  /** Applies a stage, owner or follow-up change as the given author. */
  update: (ref: string, change: Record<string, unknown>, author: string) => Promise<Response>
}

const v1json = (data: unknown, status = 200, headers: HeadersInit = {}) => json(data, status, { 'x-content-type-options': 'nosniff', ...headers })
const v1fail = (message: string, status: number, headers: HeadersInit = {}) => v1json({ ok: false, error: message }, status, headers)

export async function publicApi(req: Request, env: Env, url: URL, handlers: V1Handlers): Promise<Response> {
  const s = (await settings(env)).api
  if (!s.enabled) return v1fail('The API is switched off (Settings → Integrations → API).', 503)
  const auth = req.headers.get('authorization') ?? ''
  const token = auth.match(/^Bearer\s+(avk_[a-f0-9]{48})$/)?.[1]
  if (!token) return v1fail('Send your API key as "Authorization: Bearer avk_…".', 401, { 'www-authenticate': 'Bearer' })
  const key = await env.DB.prepare('SELECT * FROM api_keys WHERE key_hash = ?').bind(await sha256(token)).first<KeyRow>()
  if (!key || key.revoked_at) return v1fail('This API key is not valid.', 401)
  if (key.expires_at && key.expires_at < nowIso()) return v1fail('This API key has expired.', 401)
  const ip = clientIp(req)
  const allowedIps = parse<string[]>(key.allowed_ips, [])
  if (allowedIps.length && !allowedIps.includes(ip)) return v1fail('This API key can’t be used from this address.', 403)
  if (await overLimit(env, `api:${key.id}`, s.perMinute, 60)) return v1fail(`Too many requests: at most ${s.perMinute} a minute.`, 429, { 'retry-after': '60' })
  // Note the use (at most once a minute, to keep writes down).
  if (!key.last_used_at || Date.now() - Date.parse(key.last_used_at) > 60e3) {
    await env.DB.prepare('UPDATE api_keys SET last_used_at = ?, last_used_ip = ?, uses = uses + 1 WHERE id = ?').bind(nowIso(), ip, key.id).run()
  } else {
    await env.DB.prepare('UPDATE api_keys SET uses = uses + 1 WHERE id = ?').bind(key.id).run()
  }
  const scopes = parse<string[]>(key.scopes, [])
  const need = (scope: Scope) => (scopes.includes(scope) ? null : v1fail(`This key can’t do that: it needs the ${scope} scope.`, 403))
  const path = url.pathname.replace(/\/$/, '')
  const q = url.searchParams
  const limit = Math.min(Math.max(Number(q.get('limit')) || 50, 1), 200)
  const get = req.method === 'GET'

  if (path === '/api/v1' || path === '/api/v1/ping') return v1json({ ok: true, key: key.name, scopes, time: nowIso() })

  if (path === '/api/v1/submissions' && get) {
    const no = need('submissions:read'); if (no) return no
    const where: string[] = []
    const binds: unknown[] = []
    if (q.get('form') === 'enquiry' || q.get('form') === 'cv') { where.push('e.form = ?'); binds.push(q.get('form')) }
    if (q.get('status')) { where.push('e.status = ?'); binds.push(clean(q.get('status'), 20)) }
    if (q.get('owner')) { where.push('e.owner = ?'); binds.push(clean(q.get('owner'), 60)) }
    if (q.get('since')) { where.push('COALESCE(e.updated_at, e.created_at) >= ?'); binds.push(clean(q.get('since'), 30)) }
    if (q.get('before')) { where.push('e.id < ?'); binds.push(Number(q.get('before')) || 0) }
    const rows = await env.DB.prepare(`SELECT e.id, e.ref, e.form, e.status, e.owner, e.follow_up_on, e.enquiry_type, e.solution, e.roles, e.headcount, e.team_location, e.start_date,
        e.details, e.message, e.source_page, e.cv_name, e.created_at, e.updated_at, e.last_inbound_at, e.last_outbound_at, c.name, c.email, c.phone, c.organisation
      FROM enquiries e JOIN contacts c ON c.id = e.contact_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY e.id DESC LIMIT ?`).bind(...binds, limit).all<Record<string, unknown>>()
    const items: Record<string, unknown>[] = rows.results.map((r) => ({ ...r, details: parse(r.details as string, {}) }))
    return v1json({ ok: true, items, next: items.length === limit ? items[items.length - 1].id : null })
  }

  const sub = path.match(/^\/api\/v1\/submissions\/((?:AVG|CV)-[A-Z0-9]+)$/)
  if (sub && get) {
    const no = need('submissions:read'); if (no) return no
    const e = await env.DB.prepare(`SELECT e.id, e.ref, e.form, e.status, e.owner, e.follow_up_on, e.enquiry_type, e.solution, e.roles, e.headcount, e.team_location, e.start_date,
        e.details, e.message, e.source_page, e.cv_name, e.created_at, e.updated_at, c.name, c.email, c.phone, c.organisation
      FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE e.ref = ?`).bind(sub[1]).first<Record<string, unknown>>()
    if (!e) return v1fail('Not found', 404)
    const messages = await env.DB.prepare('SELECT kind, author, body, created_at FROM messages WHERE enquiry_id = ? ORDER BY id').bind(e.id).all()
    return v1json({ ok: true, submission: { ...e, details: parse(e.details as string, {}) }, messages: messages.results })
  }
  if (sub && req.method === 'PATCH') {
    const no = need('submissions:write'); if (no) return no
    const b = await body(req)
    const change: Record<string, unknown> = {}
    for (const f of ['status', 'owner', 'follow_up_on']) if (f in b) change[f] = b[f]
    if (!Object.keys(change).length) return v1fail('Send status, owner or follow_up_on.', 400)
    return handlers.update(sub[1], change, `API: ${key.name}`)
  }

  if (path === '/api/v1/contacts' && get) {
    const no = need('contacts:read'); if (no) return no
    const term = clean(q.get('q'), 100)
    const rows = await env.DB.prepare(`SELECT c.id, c.name, c.email, c.phone, c.organisation, c.job_title, c.tags, co.name AS company, c.created_at
      FROM contacts c LEFT JOIN companies co ON co.id = c.company_id ${term ? 'WHERE c.name LIKE ? OR c.email LIKE ? OR c.organisation LIKE ?' : ''} ORDER BY c.id DESC LIMIT ?`)
      .bind(...(term ? [`%${term}%`, `%${term}%`, `%${term}%`] : []), limit).all()
    return v1json({ ok: true, items: rows.results })
  }
  if (path === '/api/v1/companies' && get) {
    const no = need('contacts:read'); if (no) return no
    const rows = await env.DB.prepare('SELECT id, name, website, industry, phone, location, created_at FROM companies ORDER BY name COLLATE NOCASE LIMIT ?').bind(limit).all()
    return v1json({ ok: true, items: rows.results })
  }
  if (path === '/api/v1/jobs' && get) {
    const no = need('jobs:read'); if (no) return no
    const status = q.get('status')
    const rows = await env.DB.prepare(`SELECT id, slug, title, field, location, employment_type, summary, closing_date, status, published_at, created_at, updated_at,
        (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = jobs.id) AS applicants
      FROM jobs ${status ? 'WHERE status = ?' : ''} ORDER BY id DESC LIMIT ?`).bind(...(status ? [clean(status, 10)] : []), limit).all()
    return v1json({ ok: true, items: rows.results })
  }
  if (path === '/api/v1/activity' && get) {
    const no = need('activity:read'); if (no) return no
    const rows = await env.DB.prepare(`SELECT id, actor, action, entity_type, entity_id, summary, created_at FROM activity ${q.get('before') ? 'WHERE id < ?' : ''} ORDER BY id DESC LIMIT ?`)
      .bind(...(q.get('before') ? [Number(q.get('before')) || 0] : []), limit).all()
    return v1json({ ok: true, items: rows.results })
  }
  return v1fail('Not found. See Settings → Integrations → Reference for the endpoints.', 404)
}
