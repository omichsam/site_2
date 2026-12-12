// System: what has changed in the portal and the website, and taking parts of them down for an update.
//
// - Changes: recent changes made in the portal (settings, security, website publishing, from the
//   activity log), the work in progress that admins list here, and the released versions from
//   CHANGELOG.md (bundled at build time).
// - Maintenance: an admin switches off one part (the website, applications, the enquiry form, the
//   employer portal, the job seeker portal, payments, the team portal) or everything, with a message
//   and an optional end time. Visitors see the message; the server refuses that part's requests with
//   503. Admins always get in, so they can switch it back on. Payment providers' callbacks are never
//   blocked: money already sent must still be recorded.

import changelog from '../../CHANGELOG.md'
import { logActivity } from './activity'
import type { User } from './auth'
import { type Env, clean, fail, json, nowIso } from './util'

export const MODULES = {
  all: ['Everything', 'The website and every portal, for a full update. Admins can still sign in.'],
  site: ['Website', 'The public website shows the message instead of its pages.'],
  apply: ['Applications', 'Applying for jobs, from the website and the job seeker portal.'],
  enquiries: ['Enquiry form', 'The contact and enquiry forms on the website.'],
  employer: ['Employer portal', 'Employers’ hiring portal.'],
  applicant: ['Job seeker portal', 'Job seekers’ accounts and applications.'],
  payments: ['Payments', 'Paying invoices by M-Pesa or card. Payments already sent are still recorded.'],
  team: ['Team portal', 'The team portal for everyone except admins.'],
} as const
export type Module = keyof typeof MODULES
interface Down { on: boolean; message: string; until: string | null; by: string; at: string }
type Maintenance = Partial<Record<Module, Down>>

let cache: { at: number; value: Maintenance } | null = null
async function loadMaintenance(env: Env): Promise<Maintenance> {
  if (cache && Date.now() - cache.at < 10000) return cache.value
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'maintenance'`).first<{ value: string }>().catch(() => null)
  let value: Maintenance = {}
  try { value = row ? JSON.parse(row.value) : {} } catch { /* keep empty */ }
  cache = { at: Date.now(), value }
  return value
}
async function putKey(env: Env, key: string, value: unknown, by: string) {
  await env.DB.prepare(`INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
    .bind(key, JSON.stringify(value), nowIso(), by).run()
  if (key === 'maintenance') cache = null
}

/** The parts down right now (an end time in the past switches a part back on by itself). */
export async function downNow(env: Env) {
  const m = await loadMaintenance(env)
  const now = nowIso()
  const out: Partial<Record<Module, { message: string; until: string | null }>> = {}
  for (const [k, d] of Object.entries(m) as [Module, Down][]) if (d?.on && (!d.until || d.until > now)) out[k] = { message: d.message, until: d.until }
  return out
}
/** Is this part down (directly, or because everything is)? Returns its message, or null. */
export async function isDown(env: Env, mod: Module) {
  const d = await downNow(env)
  const hit = d[mod] ?? d.all
  return hit ? { module: mod, ...hit } : null
}
const DEFAULT_MESSAGE = 'We’re making some improvements. Please come back shortly.'
export const downResponse = (d: { module: Module; message: string; until: string | null }) =>
  json({ ok: false, maintenance: true, module: d.module, error: d.message || DEFAULT_MESSAGE, until: d.until }, 503, { 'retry-after': '300' })

/** Which part a public or portal request belongs to (null: never blocked). */
export function moduleOf(path: string, method: string): Module | null {
  if (path.startsWith('/api/pay/') || path === '/api/status') return null // provider callbacks; the status itself
  if (path === '/api/enquiries' && method === 'POST') return 'enquiries'
  if (path === '/api/cv' && method === 'POST') return 'apply'
  if (path.startsWith('/api/applicant/')) return 'apply'
  // Signing in and out stays open, so people see the message after signing in and admins aren't stuck.
  if (/^\/api\/p\/(me|password|code|verify|link|signout|signup|switch|oauth\/)/.test(path)) return null
  if (path.startsWith('/api/p/client/billing') && method !== 'GET') return 'payments'
  if (path.startsWith('/api/p/client')) return 'employer'
  if (path.startsWith('/api/p/apply')) return 'apply'
  if (path.startsWith('/api/p/')) return 'applicant'
  return null
}

// ---------- the changelog ----------

interface Release { version: string; date: string | null; sections: { kind: string; items: string[] }[] }
/** CHANGELOG.md as releases: each "## [version] - date" with its "### Added/Changed/Fixed" lists (top-level points only). */
function releases(): Release[] {
  const out: Release[] = []
  let r: Release | null = null
  let sec: { kind: string; items: string[] } | null = null
  for (const line of String(changelog).split(/\r?\n/)) {
    const v = line.match(/^## \[([^\]]+)\](?:\s*[-–]\s*(\d{4}-\d{2}-\d{2}))?/)
    if (v) { r = { version: v[1], date: v[2] ?? null, sections: [] }; out.push(r); sec = null; continue }
    const k = line.match(/^### (.+)/)
    if (k && r) { sec = { kind: k[1].trim(), items: [] }; r.sections.push(sec); continue }
    const it = line.match(/^- (.+)/)
    if (it && sec) sec.items.push(it[1].replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/`/g, '').trim())
  }
  return out.slice(0, 30)
}

interface Ongoing { id: string; title: string; area: string; status: 'planned' | 'in-progress' | 'testing' | 'done'; note: string; due: string | null; by: string; at: string }
const STATUSES = ['planned', 'in-progress', 'testing', 'done'] as const

// ---------- routes ----------

// ---------- check before changes ----------
// "Check before you do it" (public/check-first.js) normally lets each person choose how often it asks.
// An admin can require it for a whole portal, so nobody changes anything without seeing what it does.
export const CONFIRM_SIDES = { team: 'Team portal', employer: 'Employer portal', applicant: 'Job seeker portal' } as const
const CONFIRM_LEVELS = ['choice', 'important', 'all'] as const
type ConfirmLevel = (typeof CONFIRM_LEVELS)[number]
type ConfirmPolicy = Record<keyof typeof CONFIRM_SIDES, ConfirmLevel>
const CONFIRM_DEFAULT: ConfirmPolicy = { team: 'choice', employer: 'choice', applicant: 'choice' }
async function confirmPolicy(env: Env): Promise<ConfirmPolicy> {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'confirmPolicy'`).first<{ value: string }>().catch(() => null)
  try { return { ...CONFIRM_DEFAULT, ...(row ? JSON.parse(row.value) : {}) } } catch { return CONFIRM_DEFAULT }
}

// The same rules as public/check-first.js: keep them in step.
const QUIET = /\/(login|logout|sign-?in|sign-?out|sign-?up|switch|link|oauth|password|code|verify|which|session|heartbeat|seen|read|unread|mark-read|track|preview|search|suggest|extract|draft|drafts|autosave|typing|nav|prefs\/nav|notifications\/seen|calendar\/feed|ping|stats)(\/|$|\?)/i
const IMPORTANT = [
  /\/(erase|purge)/i,
  /\/(send|reply|email|message|mail|invite|remind|chase|share|forward)(\/|$|\?|-)/i,
  /\/(publish|deploy|rebuild)/i,
  /\/(approve|approval)/i,
  /\/(reject|regret|decline)/i,
  /\/(accept)/i,
  /\/(withdraw)/i,
  /\/(offer|offers)(\/|$)/i,
  /\/(move|stage|bulk)(\/|$|\?)/i,
  /\/(close|cancel|pause|archive|spam|trash)(\/|$|\?)/i,
  /\/(reset|discard|restore|revoke|disconnect)(\/|$|\?)/i,
  /\/(import|upload)(\/|$|\?)/i,
  /\/(plan|seats|billing|payment|pay)(\/|$|\?)/i,
  /\/(role|roles|users|accounts|access|permissions)(\/|$|\?)/i,
]

/**
 * When an admin requires the check for a portal, a change sent without x-confirmed: 1 (set by the
 * pages once the person has seen the box and chosen Continue) is refused with 428 and the rule, so the
 * page can ask and send again. It stops changes made without the box (old pages, scripts, mistakes);
 * every change is still logged with who made it.
 */
export async function confirmNeeded(env: Env, side: keyof typeof CONFIRM_SIDES, req: Request, path: string): Promise<Response | null> {
  const method = req.method.toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || QUIET.test(path)) return null
  const level = (await confirmPolicy(env))[side]
  if (level === 'choice') return null
  if (level === 'important' && method !== 'DELETE' && !IMPORTANT.some((re) => re.test(path))) return null
  if (req.headers.get('x-confirmed') === '1') return null
  return json({ ok: false, confirm: level, error: 'Please confirm this change first: your admin asks everyone to check changes before they are made.' }, 428)
}

/** GET /api/status: public, for the website and the portal pages. */
export async function statusRoute(env: Env, cors: Record<string, string> = {}) {
  const [down, confirm] = await Promise.all([downNow(env), confirmPolicy(env)])
  return json({ ok: true, down, confirm }, 200, { ...cors, 'cache-control': 'no-store' })
}

/** /api/system…: admins only. */
export async function systemRoute(req: Request, env: Env, path: string, me: User): Promise<Response> {
  if (me.role !== 'admin') return fail('Only admins can open System.', 403)
  const body = async () => (await req.json().catch(() => ({}))) as Record<string, unknown>

  if (path === '/api/system' && req.method === 'GET') {
    const [m, recent, row] = await Promise.all([
      loadMaintenance(env),
      env.DB.prepare(`SELECT id, actor, action, entity_type, entity_id, summary, category, created_at FROM activity
          WHERE category IN ('settings', 'security', 'website', 'integrations', 'users') AND outcome = 'success' ORDER BY id DESC LIMIT 80`).all(),
      env.DB.prepare(`SELECT value FROM settings WHERE key = 'systemChanges'`).first<{ value: string }>().catch(() => null),
    ])
    let ongoing: Ongoing[] = []
    try { ongoing = row ? JSON.parse(row.value) : [] } catch { /* none */ }
    return json({
      ok: true,
      modules: Object.entries(MODULES).map(([key, [label, desc]]) => ({ key, label, desc, ...(m[key as Module] ?? { on: false, message: '', until: null }) })),
      down: await downNow(env),
      recent: recent.results, ongoing, releases: releases(), confirm: await confirmPolicy(env),
    })
  }

  if (path === '/api/system/maintenance' && req.method === 'PUT') {
    const b = await body()
    const key = String(b.module ?? '') as Module
    if (!(key in MODULES)) return fail('Choose a part of the system.')
    const m = await loadMaintenance(env)
    const on = b.on === true
    const until = typeof b.until === 'string' && b.until ? new Date(b.until) : null
    if (until && (Number.isNaN(+until) || +until < Date.now())) return fail('Choose an end time in the future, or leave it empty.')
    const message = clean(b.message, 400, true) || DEFAULT_MESSAGE
    m[key] = { on, message, until: until ? until.toISOString() : null, by: me.name, at: nowIso() }
    await putKey(env, 'maintenance', m, me.name)
    const label = MODULES[key][0]
    await logActivity(env, me.name, on ? 'took down' : 'brought back', 'settings', 'maintenance',
      on ? `Took down ${label} for maintenance${until ? ` until ${until.toISOString().slice(0, 16).replace('T', ' ')} UTC` : ''}` : `Brought ${label} back online`, { category: 'settings' })
    return json({ ok: true, down: await downNow(env) })
  }

  if (path === '/api/system/confirm' && req.method === 'PUT') {
    const b = await body()
    const before = await confirmPolicy(env)
    const next = { ...before }
    for (const k of Object.keys(CONFIRM_SIDES) as (keyof ConfirmPolicy)[]) if ((CONFIRM_LEVELS as readonly string[]).includes(String(b[k]))) next[k] = b[k] as ConfirmLevel
    await putKey(env, 'confirmPolicy', next, me.name)
    const say = { choice: 'each person chooses', important: 'always before important actions', all: 'before every change' }
    const changed = (Object.keys(CONFIRM_SIDES) as (keyof ConfirmPolicy)[]).filter((k) => before[k] !== next[k])
    if (changed.length) await logActivity(env, me.name, 'updated', 'settings', 'confirm-policy',
      `Check before changes: ${changed.map((k) => `${CONFIRM_SIDES[k]}, ${say[next[k]]}`).join('; ')}`, { category: 'security', changes: changed.map((k) => ({ field: CONFIRM_SIDES[k], from: say[before[k]], to: say[next[k]] })) })
    return json({ ok: true, confirm: next })
  }

  if (path === '/api/system/changes' && req.method === 'PUT') {
    const b = await body()
    const list = (Array.isArray(b.ongoing) ? b.ongoing : []).slice(0, 100).map((x: Record<string, unknown>) => ({
      id: clean(x.id, 20) || crypto.randomUUID().slice(0, 8),
      title: clean(x.title, 160), area: clean(x.area, 60), note: clean(x.note, 1000, true),
      status: (STATUSES as readonly string[]).includes(String(x.status)) ? x.status : 'planned',
      due: /^\d{4}-\d{2}-\d{2}$/.test(String(x.due ?? '')) ? String(x.due) : null,
      by: clean(x.by, 80) || me.name, at: clean(x.at, 30) || nowIso(),
    })).filter((x: { title: string }) => x.title) as Ongoing[]
    await putKey(env, 'systemChanges', list, me.name)
    await logActivity(env, me.name, 'updated', 'settings', 'system-changes', `Updated the list of changes in progress (${list.length})`, { category: 'settings' })
    return json({ ok: true, ongoing: list })
  }
  return fail('Not found', 404)
}
