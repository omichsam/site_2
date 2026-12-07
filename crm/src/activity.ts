// The activity log: an append-only audit trail of who did what, to which record, when, and what changed.
// Entries can't be edited, and can't be deleted until they are a year old (database triggers, 0012).
import { AsyncLocalStorage } from 'node:async_hooks'
import type { User } from './auth'
import { can } from './permissions'
import { type Env, fail, json } from './util'

export type EntityType = 'submission' | 'contact' | 'company' | 'job' | 'content' | 'media' | 'website' | 'settings' | 'user' | 'role' | 'offer' | 'interview' | 'candidate' | 'report'
export type Category = 'submissions' | 'communication' | 'recruitment' | 'contacts' | 'website' | 'users' | 'security' | 'settings' | 'integrations'
export type Source = 'portal' | 'api' | 'system' | 'website'
export interface Change { field: string; from: unknown; to: unknown }

export const CATEGORIES: [Category, string][] = [
  ['submissions', 'Submissions'], ['communication', 'Communication'], ['recruitment', 'Recruitment'], ['contacts', 'Contacts'], ['website', 'Website'],
  ['users', 'Users'], ['security', 'Security'], ['settings', 'Settings'], ['integrations', 'Integrations'],
]
const SECURITY_ACTIONS = ['signed in', 'signed out', 'sign-in failed', 'locked out', 'changed password', 'reset password', 'sent reset link', 'deactivated', 'signed out everywhere']

/** Where the current request came from, set once per request (see index.ts). */
interface Ctx { source: Source; ip: string; role?: string }
const context = new AsyncLocalStorage<Ctx>()
export const withContext = <T>(ctx: Ctx, fn: () => T) => context.run(ctx, fn)
/** Notes the signed-in person's role for the entries this request writes. */
export function setActor(me: User) { const c = context.getStore(); if (c) c.role = me.role }

function categoryOf(entityType: EntityType, entityId: string | null, action: string): Category {
  if (SECURITY_ACTIONS.includes(action)) return 'security'
  if (entityType === 'submission') {
    if (['replied', 'noted', 'emailed', 'sent'].includes(action)) return 'communication'
    return entityId?.startsWith('CV-') ? 'recruitment' : 'submissions'
  }
  if (entityType === 'contact' || entityType === 'company') return 'contacts'
  if (['job', 'offer', 'interview', 'candidate'].includes(entityType)) return 'recruitment'
  if (['content', 'media', 'website'].includes(entityType)) return 'website'
  if (entityType === 'user' || entityType === 'role') return 'users'
  if (entityType === 'settings' && /^(api-key|webhook):/.test(entityId ?? '')) return 'integrations'
  return 'settings'
}

export interface LogExtra { category?: Category; changes?: Change[]; ref?: string | null; outcome?: 'success' | 'failure'; source?: Source }

/** Record one action. Never throws: logging must not break the action itself. */
export async function logActivity(env: Env, actor: string, action: string, entityType: EntityType, entityId: string | number | null, summary: string, extra: LogExtra = {}) {
  try {
    const ctx = context.getStore()
    const id = entityId === null ? null : String(entityId)
    const category = extra.category ?? categoryOf(entityType, id, action)
    const source: Source = extra.source ?? (actor === 'System' ? 'system' : ctx?.source ?? 'portal')
    const ref = extra.ref ?? (id && /^[A-Z]{2,4}-\d/.test(id) ? id : null)
    const changes = (extra.changes || []).filter((c) => String(c.from ?? '') !== String(c.to ?? '')).slice(0, 40)
    await env.DB.prepare(`INSERT INTO activity (actor, action, entity_type, entity_id, summary, category, outcome, source, ref, changes, actor_role, ip)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(actor || 'System', action, entityType, id, summary.slice(0, 500), category, extra.outcome ?? 'success', source, ref,
        changes.length ? JSON.stringify(changes.map((c) => ({ field: c.field, from: short(c.from), to: short(c.to) }))) : null,
        actor === 'System' ? null : ctx?.role ?? null, category === 'security' ? ctx?.ip ?? null : null).run()
  } catch (err) {
    console.error('activity log', err)
  }
}
/** A value as a person would write it: On/Off, lists as "a, b", "None" for an empty list. */
const readable = (v: unknown): string => (typeof v === 'boolean' ? (v ? 'On' : 'Off')
  : Array.isArray(v) ? (v.length ? v.map((x) => (x !== null && typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ') : 'None')
  : typeof v === 'string' ? v : JSON.stringify(v))
const short = (v: unknown) => { if (v === null || v === undefined || v === '') return null; const s = readable(v); return s.length > 300 ? `${s.slice(0, 297)}…` : s }

/** The fields that differ between two versions of a record. `labels` names (and picks) the fields to compare. */
export function diff(before: Record<string, unknown> | null | undefined, after: Record<string, unknown>, labels: Record<string, string>): Change[] {
  const out: Change[] = []
  for (const [k, label] of Object.entries(labels)) {
    if (!(k in after)) continue
    const a = norm(before?.[k]), b = norm(after[k])
    if (a !== b) out.push({ field: label, from: a || null, to: b || null })
  }
  return out
}
const norm = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)).trim()

// ---------- reading the log ----------

interface Row { id: number; actor: string; action: string; entity_type: string; entity_id: string | null; summary: string; category: string; outcome: string; source: string; ref: string | null; changes: string | null; actor_role: string | null; ip: string | null; created_at: string }
const publicRow = (r: Row, me: User) => ({ ...r, changes: r.changes ? JSON.parse(r.changes) : [], ip: can(me, 'audit.security') ? r.ip : null })

function filters(url: URL, me: User) {
  const where: string[] = []
  const args: unknown[] = []
  const p = (k: string) => (url.searchParams.get(k) ?? '').trim()
  if (p('type')) { where.push('entity_type = ?'); args.push(p('type')) }
  if (p('id')) { where.push('entity_id = ?'); args.push(p('id')) }
  if (p('actor')) { where.push('actor = ?'); args.push(p('actor')) }
  if (p('category')) { where.push('category = ?'); args.push(p('category')) }
  if (p('action')) { where.push('action = ?'); args.push(p('action')) }
  if (p('outcome')) { where.push('outcome = ?'); args.push(p('outcome')) }
  if (p('source')) { where.push('source = ?'); args.push(p('source')) }
  if (p('ref')) { where.push('(ref = ? OR entity_id = ?)'); args.push(p('ref'), p('ref')) }
  if (/^\d{4}-\d{2}-\d{2}$/.test(p('from'))) { where.push('created_at >= ?'); args.push(new Date(Date.parse(`${p('from')}T00:00:00+03:00`)).toISOString()) }
  if (/^\d{4}-\d{2}-\d{2}$/.test(p('to'))) { where.push('created_at < ?'); args.push(new Date(Date.parse(`${p('to')}T00:00:00+03:00`) + 86400e3).toISOString()) }
  const q = p('q')
  if (q) { where.push('(summary LIKE ? OR actor LIKE ? OR entity_id LIKE ? OR ref LIKE ?)'); args.push(...Array(4).fill(`%${q}%`)) }
  // Security events (sign-ins, addresses) only for people allowed to see them.
  if (!can(me, 'audit.security')) where.push(`COALESCE(category, '') <> 'security'`)
  return { where, args }
}

/**
 * GET /api/activity?category=&actor=&action=&outcome=&source=&ref=&from=&to=&q=&before=<id>&limit=
 * GET /api/activity/:id         one entry with related entries
 * GET /api/activity/summary     counts for the header
 * GET /api/activity.csv         the filtered log (audit.security)
 */
export async function activityRoute(req: Request, env: Env, url: URL, me: User) {
  if (req.method !== 'GET') return fail('Activity log entries cannot be changed.', 405)
  const path = url.pathname
  const one = path.match(/^\/api\/activity\/(\d+)$/)
  if (one) {
    const row = await env.DB.prepare('SELECT * FROM activity WHERE id = ?').bind(Number(one[1])).first<Row>()
    if (!row || (row.category === 'security' && !can(me, 'audit.security'))) return fail('Not found', 404)
    const key = row.ref || row.entity_id
    const related = key ? await env.DB.prepare(`SELECT * FROM activity WHERE id <> ? AND (ref = ? OR (entity_type = ? AND entity_id = ?)) ${can(me, 'audit.security') ? '' : `AND COALESCE(category, '') <> 'security'`} ORDER BY id DESC LIMIT 15`)
      .bind(row.id, key, row.entity_type, row.entity_id).all<Row>() : { results: [] as Row[] }
    return json({ ok: true, item: publicRow(row, me), related: related.results.map((r) => publicRow(r, me)) })
  }
  const { where, args } = filters(url, me)
  const sql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  if (path === '/api/activity/summary') {
    // Counts per category ignore the category filter, so every chip keeps its number.
    const noCat = new URL(url); noCat.searchParams.delete('category')
    const all = filters(noCat, me)
    const since = new Date(Date.now() - 30 * 86400e3).toISOString()
    const [total, people, failed, byCat] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS n FROM activity ${sql}`).bind(...args).first<{ n: number }>(),
      env.DB.prepare(`SELECT COUNT(DISTINCT actor) AS n FROM activity WHERE created_at >= ? AND source = 'portal' AND actor <> 'System'`).bind(since).first<{ n: number }>(),
      can(me, 'audit.security') ? env.DB.prepare(`SELECT COUNT(*) AS n FROM activity WHERE created_at >= ? AND outcome = 'failure'`).bind(since).first<{ n: number }>() : null,
      env.DB.prepare(`SELECT category, COUNT(*) AS n FROM activity ${all.where.length ? `WHERE ${all.where.join(' AND ')}` : ''} GROUP BY category`).bind(...all.args).all<{ category: string; n: number }>(),
    ])
    return json({ ok: true, total: total?.n ?? 0, activePeople: people?.n ?? 0, failures: failed?.n ?? null, byCategory: byCat.results })
  }
  if (path === '/api/activity.csv') {
    if (!can(me, 'audit.security')) return fail('Exporting the audit trail needs the “Security events and audit” permission.', 403)
    const rows = await env.DB.prepare(`SELECT * FROM activity ${sql} ORDER BY id DESC LIMIT 20000`).bind(...args).all<Row>()
    // A leading = + - @ would make a spreadsheet treat a visitor's text as a formula.
    const esc = (v: unknown) => { let s = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
    const lines = [['When (UTC)', 'Who', 'Role', 'Category', 'Action', 'Record', 'Reference', 'Description', 'Changes', 'Outcome', 'Source', 'IP address'].join(',')]
    for (const r of rows.results) {
      const ch = r.changes ? (JSON.parse(r.changes) as Change[]).map((c) => `${c.field}: ${c.from ?? '–'} → ${c.to ?? '–'}`).join('; ') : ''
      lines.push([r.created_at, r.actor, r.actor_role, r.category, r.action, r.entity_type, r.ref || r.entity_id, r.summary, ch, r.outcome, r.source, r.ip].map(esc).join(','))
    }
    await logActivity(env, me.name, 'exported', 'report', null, `Exported the activity log (${rows.results.length} entries)`, { category: 'security' })
    return new Response(`﻿${lines.join('\n')}\n`, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="activity-log-${new Date().toISOString().slice(0, 10)}.csv"` } })
  }
  if (path !== '/api/activity') return fail('Not found', 404)
  const before = Number(url.searchParams.get('before')) || 0
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 200)
  const w = [...where], a = [...args]
  if (before) { w.push('id < ?'); a.push(before) }
  const rows = await env.DB.prepare(`SELECT * FROM activity ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ?`).bind(...a, limit).all<Row>()
  const [actors, actions] = await Promise.all([
    env.DB.prepare('SELECT DISTINCT actor FROM activity ORDER BY actor COLLATE NOCASE').all<{ actor: string }>(),
    env.DB.prepare(`SELECT DISTINCT action FROM activity ${can(me, 'audit.security') ? '' : `WHERE COALESCE(category, '') <> 'security'`} ORDER BY action`).all<{ action: string }>(),
  ])
  return json({ ok: true, items: rows.results.map((r) => publicRow(r, me)), actors: actors.results.map((r) => r.actor), actions: actions.results.map((r) => r.action), more: rows.results.length === limit })
}

/** Deletes entries older than the audit retention (Settings → Data and privacy). Never less than a year. */
export async function pruneActivity(env: Env, months: number) {
  if (!months) return
  const cutoff = new Date(Date.now() - Math.max(12, months) * 30.44 * 86400e3).toISOString()
  await env.DB.prepare('DELETE FROM activity WHERE created_at < ?').bind(cutoff).run().catch((err) => console.error('prune activity', err))
}

/** Field-by-field changes between two settings objects, named "group › field". */
export function settingsDiff(before: Record<string, unknown>, after: Record<string, unknown>): Change[] {
  const NAMES: Record<string, string> = { auditMonths: 'Keep activity log (months)', reports: 'Report emails', recipients: 'Send to', retentionMonths: 'Keep submissions (months)' }
  const words = (k: string) => NAMES[k] || k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, (c) => c.toUpperCase())
  const out: Change[] = []
  const walk = (a: unknown, b: unknown, name: string, depth: number) => {
    const plain = (v: unknown) => v !== null && typeof v === 'object' && !Array.isArray(v)
    if (depth < 2 && plain(a) && plain(b)) {
      const x = a as Record<string, unknown>, y = b as Record<string, unknown>
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], `${name} › ${words(k)}`, depth + 1)
      return
    }
    if (norm(a) !== norm(b)) out.push({ field: name, from: a ?? null, to: b ?? null })
  }
  for (const k of Object.keys(after)) walk(before[k], after[k], words(k), 0)
  return out.filter((c) => !/password|secret|key\b|token/i.test(c.field)).slice(0, 40)
}
