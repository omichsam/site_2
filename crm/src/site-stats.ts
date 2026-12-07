// Website visits counted by the portal: daily totals only, no cookies, nothing about the visitor.
// To count each visitor once a day, the address and browser are turned into a one-way code with a
// random salt that is replaced every day (the old one is thrown away), so visits on different days
// can't be linked and the code can't be turned back into an address.
import { sha256 } from './auth'
import { siteCors } from './features'
import { type Env, clean, clientIp, overLimit, randomHex } from './util'

const NAIROBI = 3 * 3600 * 1000
export const siteDay = (t = Date.now()) => new Date(t + NAIROBI).toISOString().slice(0, 10)
const BOTS = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|monitor|facebookexternalhit|whatsapp|curl|wget|python|axios|node-fetch/i

const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|baidu|yandex|brave|qwant|startpage|ask)\./
const SOCIAL = /(^|\.)(facebook|fb|linkedin|lnkd|instagram|twitter|x|t|tiktok|youtube|pinterest|reddit|whatsapp|wa|telegram|threads)\.(com|co|me|net|org|in)$/

/** search | social | referral | direct | campaign, and the referring site's host. */
export function sourceOf(ref: string, utm: string, ownHosts: string[]): { source: string; referrer: string } {
  if (utm) return { source: 'campaign', referrer: utm.toLowerCase().replace(/[^\w.-]/g, '').slice(0, 40) }
  let host = ''
  try { host = ref ? new URL(ref).hostname.replace(/^www\./, '').toLowerCase() : '' } catch { host = '' }
  if (!host || ownHosts.includes(host)) return { source: 'direct', referrer: '' }
  if (SEARCH.test(host)) return { source: 'search', referrer: host.includes('google.') ? 'google' : host.split('.').slice(-2)[0] }
  if (SOCIAL.test(host) || /(^|\.)(lnkd\.in|t\.co|wa\.me)$/.test(host)) return { source: 'social', referrer: host }
  return { source: 'referral', referrer: host.slice(0, 80) }
}

async function dailySalt(env: Env, day: string) {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'visitSalt'`).first<{ value: string }>()
  const saved = row ? (JSON.parse(row.value) as { day: string; salt: string }) : null
  if (saved?.day === day) return saved.salt
  const salt = randomHex(16)
  await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('visitSalt', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify({ day, salt })).run()
  return salt
}

/** POST /api/hit { path, ref, utm } from the website, once per page shown. */
export async function publicHit(req: Request, env: Env) {
  const cors = await siteCors(req, env, 'POST, OPTIONS')
  if (!cors) return new Response(null, { status: 403 })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  const done = new Response(null, { status: 204, headers: cors })
  const ua = req.headers.get('user-agent') ?? ''
  if (!ua || BOTS.test(ua)) return done
  const ip = clientIp(req)
  if (await overLimit(env, `hit:${ip}`, 300, 3600)) return done
  const data = (await req.text().then((t) => JSON.parse(t.slice(0, 2000))).catch(() => null)) as Record<string, unknown> | null
  if (!data) return done
  // The path only, no query string, so nothing personal can arrive in a URL.
  const path = (clean(data.path, 200).split(/[?#]/)[0].replace(/[^\w\-/.]/g, '').replace(/\/+$/, '') || '/').slice(0, 120)
  const day = siteDay()
  const hash = await sha256(`${await dailySalt(env, day)}|${ip}|${ua}`)
  const fresh = await env.DB.prepare('INSERT OR IGNORE INTO site_visitors (day, hash) VALUES (?, ?)').bind(day, hash.slice(0, 32)).run()
  const isNew = (fresh.meta.changes ?? 0) > 0
  const own = [new URL(req.url).hostname, ...String(req.headers.get('origin') ?? '').split(',').map((o) => { try { return new URL(o.trim()).hostname } catch { return '' } })].filter(Boolean).map((h) => h.replace(/^www\./, ''))
  const stmts = [
    env.DB.prepare(`INSERT INTO site_days (day, visitors, views) VALUES (?, ?, 1) ON CONFLICT(day) DO UPDATE SET visitors = visitors + excluded.visitors, views = views + 1`).bind(day, isNew ? 1 : 0),
    env.DB.prepare(`INSERT INTO site_pages (day, path, views, entries) VALUES (?, ?, 1, ?) ON CONFLICT(day, path) DO UPDATE SET views = views + 1, entries = entries + excluded.entries`).bind(day, path, isNew ? 1 : 0),
  ]
  // Where the visit came from: counted on the first page of the day's visit.
  if (isNew) {
    const { source, referrer } = sourceOf(clean(data.ref, 300), clean(data.utm, 60), own)
    stmts.push(env.DB.prepare(`INSERT INTO site_sources (day, source, referrer, visits) VALUES (?, ?, ?, 1) ON CONFLICT(day, source, referrer) DO UPDATE SET visits = visits + 1`).bind(day, source, referrer))
  }
  await env.DB.batch(stmts)
  return done
}
