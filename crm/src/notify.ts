// The notification centre: short messages for one person, shown under the bell in the portal.
import type { User } from './auth'
import { can, loadAccess, type Permission } from './permissions'
import { type Env, fail, json, nowIso } from './util'

export interface Note { kind: string; title: string; body?: string; link?: string }

/**
 * Notify people by name, or everyone who has a permission. The person who caused it is skipped.
 * Never throws: a notification must not break the action that caused it.
 */
export async function notify(env: Env, to: { names?: (string | null | undefined)[]; perm?: Permission }, n: Note, except = '') {
  try {
    const users = (await env.DB.prepare('SELECT * FROM users WHERE active = 1 AND password_hash IS NOT NULL').all<User>()).results
    const names = new Set((to.names ?? []).filter(Boolean).map((x) => String(x).toLowerCase()))
    const picked: User[] = []
    for (const u of users) {
      if (u.name.toLowerCase() === except.toLowerCase()) continue
      if (names.has(u.name.toLowerCase())) { picked.push(u); continue }
      if (to.perm && can(await loadAccess(env, u), to.perm)) picked.push(u)
    }
    if (!picked.length) return
    await env.DB.batch(picked.map((u) => env.DB.prepare('INSERT INTO notifications (user_id, kind, title, body, link) VALUES (?, ?, ?, ?, ?)')
      .bind(u.id, n.kind, n.title.slice(0, 200), n.body?.slice(0, 400) ?? null, n.link ?? null)))
  } catch (err) {
    console.error('notify', err)
  }
}

/** GET /api/notifications, POST /api/notifications/read { ids? } (no ids: all). */
export async function notificationsRoute(req: Request, env: Env, path: string, me: User) {
  if (path === '/api/notifications' && req.method === 'GET') {
    const [items, unread] = await Promise.all([
      env.DB.prepare('SELECT id, kind, title, body, link, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40').bind(me.id).all(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL').bind(me.id).first<{ n: number }>(),
    ])
    return json({ ok: true, items: items.results, unread: unread?.n ?? 0 })
  }
  if (path === '/api/notifications/read' && req.method === 'POST') {
    const body = (await req.json().catch(() => ({}))) as { ids?: unknown }
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 100)
    if (ids.length) await env.DB.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`).bind(nowIso(), me.id, ...ids).run()
    else await env.DB.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').bind(nowIso(), me.id).run()
    return json({ ok: true })
  }
  return fail('Not found', 404)
}

/** Old notifications are removed after 90 days (with the daily jobs). */
export const pruneNotifications = (env: Env) => env.DB.prepare(`DELETE FROM notifications WHERE created_at < ?`).bind(new Date(Date.now() - 90 * 86400e3).toISOString()).run()
