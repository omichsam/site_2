// Website content managed in the portal (the Website section).
//
// Each part of the site is one document (settings, copy.home, services,
// articles, pages…). Editors save drafts; Publish makes drafts live and asks
// GitHub to rebuild the website, whose build downloads the published content
// from GET /api/site/content (scripts/pull-content.mjs in the site).
//
// site-defaults.json holds the site's built-in content (written by
// `npm run cms:defaults` in the site), so every editor starts from what the
// website shows today, and "Reset" goes back to it.
import siteDefaults from './site-defaults.json'
import { logActivity } from './activity'
import type { User } from './auth'
import { can, denied } from './permissions'
import { decrypt, encrypt } from './mailconn'
import { simpleEditProblem, wordLimits } from './content-rules'
import { savingsProblem } from './savings-rules'
import { STALE, archiveRoute, archivedKeys, withoutArchiveDetails, type DocState } from './archive'
import { archiveProblem, type Catalogue } from './archive-rules'
import { jobsBuildFailed, jobsBuildStep, type JobsBuildState } from './jobs-build-rules'
import { notify } from './notify'
import { builtJobs } from './recruitment'
import { type Env, clean, fail, json, list, nowIso, randomHex } from './util'

const DEFAULTS = siteDefaults.docs as Record<string, unknown>
export const DOC_KEYS = Object.keys(DEFAULTS)
const ARCHIVABLE = (siteDefaults as unknown as { archivable: Catalogue }).archivable
const LIBRARY = siteDefaults.images as { path: string; thumb: string; size: [number, number] | null }[]

const MAX_DOC = 900_000 // bytes of JSON per document (D1 rows are limited to 2 MB)
const MAX_DB_IMAGE = 1_500_000 // images kept in D1 when R2 is not bound
const MAX_R2_IMAGE = 8_000_000
// Photos only: JPEG, PNG and WebP. GIF and AVIF already uploaded are still served.
const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const SERVE_TYPES: Record<string, string> = { ...IMAGE_TYPES, 'image/gif': 'gif', 'image/avif': 'avif' }

/** Website → Images → Upload rules. Developers ("Website developer") are held only to the file type and storage limit. */
export interface Uploads {
  /** Who may upload: everyone with "Manage images", or only website developers. */
  who: 'editors' | 'developers'
  /** Largest file, in KB. */
  maxKB: number
  /** Narrowest photo, in pixels (smaller photos look blurred on wide screens). */
  minWidth: number
  /** A short description of the photo is required (read aloud by screen readers, shown when it cannot load). */
  requireAlt: boolean
}
export const UPLOAD_DEFAULTS: Uploads = { who: 'editors', maxKB: 1500, minWidth: 600, requireAlt: true }
const mayUpload = (s: WebsiteSettings, me: User) => s.uploads.who === 'editors' || can(me, 'website.developer')

/** The real type and size of an image, read from its first bytes, or null when it is not a JPEG, PNG or WebP. */
export function imageInfo(buf: ArrayBuffer): { type: string; width: number; height: number } | null {
  const b = new Uint8Array(buf)
  const v = new DataView(buf)
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { type: 'image/png', width: v.getUint32(16), height: v.getUint32(20) }
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue }
      const marker = b[i + 1]
      if (marker === 0xff) { i++; continue }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue }
      // Start-of-frame markers carry the size (not DHT c4, JPG c8 or DAC cc).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { type: 'image/jpeg', height: v.getUint16(i + 5), width: v.getUint16(i + 7) }
      }
      i += 2 + v.getUint16(i + 2)
    }
    return null
  }
  const tag = (at: number) => String.fromCharCode(...b.slice(at, at + 4))
  if (b.length > 30 && tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    const chunk = tag(12)
    if (chunk === 'VP8 ') return { type: 'image/webp', width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff }
    if (chunk === 'VP8L') { const n = v.getUint32(21, true); return { type: 'image/webp', width: (n & 0x3fff) + 1, height: ((n >> 14) & 0x3fff) + 1 } }
    if (chunk === 'VP8X') return { type: 'image/webp', width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) }
  }
  return null
}

interface DocRow {
  key: string; draft: string | null; draft_updated_at: string | null; draft_updated_by: string | null
  published: string | null; published_at: string | null; published_by: string | null
}

export interface WebsiteSettings {
  /** owner/name of the GitHub repository that builds the site. */
  repo: string
  /** Workflow file that builds and uploads the site. */
  workflow: string
  /** Branch to build. */
  ref: string
  /** Encrypted GitHub token (fine-grained, Actions: read and write). */
  token?: string
  /** Who may publish: admins only, or everyone with an account. */
  publishers: 'admins' | 'everyone'
  /** Public address of the website, for "view page" links and photo previews. */
  siteUrl: string
  /** Rebuild the website straight after publishing. */
  autoDeploy: boolean
  /** Rebuild when the published vacancies change, for the sitemap and Google's job search. */
  jobsDeploy: boolean
  /** Website → Images → Upload rules: who may upload, the largest file and the narrowest photo. */
  uploads: Uploads
  updatedAt?: string
  updatedBy?: string
}

const parse = (s: string | null) => { if (s === null) return null; try { return JSON.parse(s) } catch { return null } }

/** Word limits sent with a document. The savings calculator's figures and lists aren't wording: only its "text" part has limits. */
/** Documents with a fixed shape (page wording, company details, the calculator): text the website gained after a
 *  version was saved still shows in the editor, filled with its built-in wording. Lists keep what was saved. */
const FIXED_SHAPE = (key: string) => key.startsWith('copy.') || key === 'company' || key === 'savings'
const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
function withNewFields(def: unknown, v: unknown): unknown {
  if (!isPlain(def) || !isPlain(v)) return v
  const out: Record<string, unknown> = { ...v }
  for (const [k, d] of Object.entries(def)) out[k] = k in v ? withNewFields(d, v[k]) : d
  return out
}
const completeDoc = (key: string, v: unknown) => (v != null && FIXED_SHAPE(key) ? withNewFields(DEFAULTS[key], v) : v)

function docLimits(key: string, value: unknown, custom: Record<string, number>) {
  const all = wordLimits(value, DEFAULTS[key], custom)
  return key === 'savings' ? Object.fromEntries(Object.entries(all).filter(([p]) => p.startsWith('text.'))) : all
}
const kindOf = (v: unknown) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)

// ---------- settings for publishing ----------

export async function websiteSettings(env: Env): Promise<WebsiteSettings> {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'website'`).first<{ value: string }>().catch(() => null)
  const saved = (row ? parse(row.value) : null) ?? {}
  const firstOrigin = list(env.SITE_ORIGIN)[0] ?? ''
  return { repo: '', workflow: 'deploy.yml', ref: 'main', publishers: 'admins', siteUrl: firstOrigin, autoDeploy: true, jobsDeploy: true, ...saved, uploads: { ...UPLOAD_DEFAULTS, ...(saved.uploads ?? {}) } }
}

/** Publishing is a permission (Users → Roles: “Publish to the live website”). */
const canPublish = (_s: WebsiteSettings, me: User) => can(me, 'website.publish')

// ---------- public: what the website build downloads ----------

/** GET /api/site/content: every published document, and the uploaded images they use. */
export async function publicContent(env: Env) {
  const rows = await env.DB.prepare('SELECT key, published, published_at FROM content_docs WHERE published IS NOT NULL').all<DocRow>()
  const docs: Record<string, unknown> = {}
  let publishedAt = ''
  for (const r of rows.results) {
    if (!DOC_KEYS.includes(r.key)) continue
    const v = parse(r.published)
    if (v === null) continue
    docs[r.key] = withoutArchiveDetails(r.key, v)
    if ((r.published_at ?? '') > publishedAt) publishedAt = r.published_at ?? ''
  }
  const text = JSON.stringify(docs)
  const used = new Set([...text.matchAll(/\/media\/([\w.-]+)/g)].map((m) => m[1]))
  const media = used.size
    ? (await env.DB.prepare('SELECT file, size, width, height FROM media').all<{ file: string; size: number; width: number; height: number }>()).results
      .filter((m) => used.has(m.file))
      .map((m) => ({ path: `/media/${m.file}`, size: m.size, width: m.width, height: m.height }))
    : []
  return json({ ok: true, docs, media, publishedAt }, 200, { 'access-control-allow-origin': '*', 'cache-control': 'no-store' })
}

/** GET /media/<file>: an uploaded image, for the website build and the portal. */
export async function serveMedia(env: Env, file: string) {
  if (!/^[\w.-]+$/.test(file)) return new Response('Not found', { status: 404 })
  const row = await env.DB.prepare('SELECT file, type, storage, data FROM media WHERE file = ?').bind(file).first<{ file: string; type: string; storage: string; data: ArrayBuffer | null }>()
  if (!row) return new Response('Not found', { status: 404 })
  let body: BodyInit | null = null
  if (row.storage === 'r2') body = env.FILES ? (await env.FILES.get(`media/${row.file}`))?.body ?? null : null
  else if (row.data) body = new Uint8Array(row.data as ArrayBuffer)
  if (!body) return new Response('Not found', { status: 404 })
  return new Response(body, {
    headers: {
      'content-type': SERVE_TYPES[row.type] ? row.type : 'application/octet-stream',
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
      'access-control-allow-origin': '*',
    },
  })
}

/** GET /site-image/<name>: a small copy of one of the website's own photos, for previews in the portal. */
export async function siteImage(env: Env, name: string) {
  if (!/^[\w-]+$/.test(name)) return new Response('Not found', { status: 404 })
  const s = await websiteSettings(env)
  const base = (s.siteUrl || '').replace(/\/$/, '')
  if (!/^https?:\/\//.test(base)) return new Response('Not found', { status: 404 })
  const res = await fetch(`${base}/images/opt/${name}-480.webp`, { cf: { cacheTtl: 86400 } } as RequestInit).catch(() => null)
  if (!res?.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) return new Response('Not found', { status: 404 })
  return new Response(res.body, { headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } })
}

// ---------- signed in: the Website section ----------

export async function cmsRoute(req: Request, env: Env, path: string, url: URL, me: User): Promise<Response> {
  const who = me.name
  // Every website screen needs some website access; each change needs its own permission.
  if (!(['website.edit', 'website.publish', 'media.manage', 'website.connection', 'website.developer'] as const).some((p) => can(me, p))) return denied('the website section')
  const write = req.method !== 'GET'
  if (write && /^\/api\/cms\/doc\/[\w.]+(\/discard|\/restore)?$/.test(path) && !can(me, 'website.edit')) return denied('edit website content')
  if (write && path.startsWith('/api/cms/media') && !can(me, 'media.manage')) return denied('manage images')
  if (path === '/api/cms/website' && !can(me, 'website.connection')) return denied('the publishing connection')

  if (path === '/api/cms' && req.method === 'GET') {
    const rows = await env.DB.prepare('SELECT key, draft IS NOT NULL AS has_draft, published IS NOT NULL AS is_published, draft_updated_at, draft_updated_by, published_at, published_by FROM content_docs').all()
    const s = await websiteSettings(env)
    const deploys = await env.DB.prepare('SELECT * FROM deploys ORDER BY id DESC LIMIT 5').all()
    return json({
      ok: true, keys: DOC_KEYS, docs: rows.results, deploys: deploys.results,
      website: { ...publicWebsiteSettings(s), canPublish: canPublish(s, me), canEdit: can(me, 'website.edit'), canMedia: can(me, 'media.manage'), canUpload: can(me, 'media.manage') && mayUpload(s, me), canConnect: can(me, 'website.connection'), canDevelop: can(me, 'website.developer') },
    })
  }

  // Website → Archive (archive.ts)
  if (path === '/api/cms/archive') {
    const load = async (key: string): Promise<DocState> => {
      const row = await env.DB.prepare('SELECT draft, published FROM content_docs WHERE key = ?').bind(key).first<{ draft: string | null; published: string | null }>()
      const live = parse(row?.published ?? null) ?? DEFAULTS[key]
      return { row: row ?? null, current: parse(row?.draft ?? null) ?? live, live }
    }
    const save = async (key: string, row: DocState['row'], value: unknown) => {
      const problem = checkDoc(key, value)
      if (problem) return problem
      return (await saveDraft(env, key, row, value, who, true)).stale ? STALE : null
    }
    const all = async () => {
      const rows = await env.DB.prepare('SELECT key, draft, published FROM content_docs').all<{ key: string; draft: string | null; published: string | null }>()
      const saved = new Map(rows.results.map((r) => [r.key, r]))
      // The menus and the footer's links leave out archived pages by themselves (src/content/company.ts).
      const menusOut = (v: unknown) => {
        const c = structuredClone(v) as { navigation?: { items?: unknown }; footer?: { companyLinks?: unknown } }
        if (c?.navigation) delete c.navigation.items
        if (c?.footer) delete c.footer.companyLinks
        return c
      }
      // Both the draft and what is live: a link still on the live site counts until a draft without it is published.
      return DOC_KEYS.map((key) => {
        const r = saved.get(key)
        const versions = r ? [parse(r.draft), parse(r.published) ?? DEFAULTS[key]].filter((v) => v != null) : [DEFAULTS[key]]
        return { key, label: labelFor(key), texts: versions.map((v) => JSON.stringify(key === 'settings' ? menusOut(v) : v)) }
      })
    }
    return archiveRoute(req, env, me, { catalogue: ARCHIVABLE, load, all, save })
  }

  // One document
  const d = path.match(/^\/api\/cms\/doc\/([\w.]+)(\/revisions|\/discard|\/reset|\/restore|\/limits)?$/)
  if (d) {
    const key = d[1]
    if (!DOC_KEYS.includes(key)) return fail('Unknown part of the site.', 404)
    const row = await env.DB.prepare('SELECT * FROM content_docs WHERE key = ?').bind(key).first<DocRow>()
    const action = d[2]
    // The archive's list of pages and sections is changed only by website developers (Website → Archive).
    if (key === 'archive' && req.method !== 'GET' && !can(me, 'website.developer')) return denied('archive, delete or restore parts of the website (it needs “Website developer”)')
    // Throwing away a draft, or going back to the built-in version, must not archive or restore anything
    // for someone who may not (an archive mark is in the draft, or in what is live).
    if ((action === '/discard' || action === '/reset') && req.method === 'POST' && !can(me, 'website.developer')) {
      const draft = parse(row?.draft ?? null), published = parse(row?.published ?? null) ?? DEFAULTS[key]
      const [before, after] = action === '/discard' ? [draft ?? published, published] : [draft ?? published, DEFAULTS[key]]
      if (archivedKeys(key, before) !== archivedKeys(key, after)) return denied(`${action === '/discard' ? 'discard this draft' : 'reset this part'}: it would archive, delete or restore something (that needs “Website developer”)`)
    }

    if (!action && req.method === 'GET') {
      const draft = completeDoc(key, parse(row?.draft ?? null))
      const published = completeDoc(key, parse(row?.published ?? null))
      const custom = await customLimits(env, key)
      return json({
        ok: true, key, default: DEFAULTS[key], draft, published,
        value: draft ?? published ?? DEFAULTS[key],
        // The most words each text field may hold (content-rules.ts); enforced for content editors.
        limits: docLimits(key, draft ?? published ?? DEFAULTS[key], custom), customLimits: custom, developer: can(me, 'website.developer'),
        meta: row ? { draft_updated_at: row.draft_updated_at, draft_updated_by: row.draft_updated_by, published_at: row.published_at, published_by: row.published_by } : {},
      })
    }
    // A word limit for one field, set by a website developer: { path: 'about.text', limit: 100 }, or limit null for the automatic one.
    if (action === '/limits' && req.method === 'PUT') {
      if (!can(me, 'website.developer')) return denied('set word limits (it needs “Website developer”)')
      const b = (await req.json().catch(() => ({}))) as { path?: unknown; limit?: unknown }
      const p = clean(b.path, 200)
      if (!/^[\w.]+$/.test(p)) return fail('Choose a field.')
      const limit = b.limit === null || b.limit === '' ? null : Math.round(Number(b.limit))
      if (limit !== null && !(limit >= 1 && limit <= 5000)) return fail('A word limit is between 1 and 5,000 words.')
      const all = parse((await env.DB.prepare(`SELECT value FROM settings WHERE key = 'wordLimits'`).first<{ value: string }>())?.value ?? null) ?? {}
      const mine = { ...(all[key] ?? {}) } as Record<string, number>
      if (limit === null) delete mine[p]; else mine[p] = limit
      all[key] = mine
      await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('wordLimits', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(all)).run()
      await logActivity(env, who, 'updated', 'content', key, limit === null ? `Word limit of ${labelFor(key)} › ${p} back to automatic` : `Word limit of ${labelFor(key)} › ${p} set to ${limit}`)
      const value = parse(row?.draft ?? null) ?? parse(row?.published ?? null) ?? DEFAULTS[key]
      return json({ ok: true, limits: docLimits(key, value, mine), customLimits: mine })
    }
    if (!action && req.method === 'PUT') {
      const body = (await req.json().catch(() => ({}))) as { value?: unknown }
      const problem = checkDoc(key, body.value)
      if (problem) return fail(problem)
      // Archive marks change only in Website → Archive: an editor opened before something was archived,
      // deleted or restored must not undo it by saving (the editor doesn't show the marks).
      const current = parse(row?.draft ?? null) ?? parse(row?.published ?? null) ?? DEFAULTS[key]
      if (key !== 'archive' && archivedKeys(key, current) !== archivedKeys(key, body.value)) return fail('Something in this part was archived, deleted or restored since you opened it. Reload it to get the change, then make your edit again.', 409)
      // Content editors change words and photos only, within the word limits (content-rules.ts).
      if (!can(me, 'website.developer')) {
        if (key === 'settings') return denied('the site settings (they need “Website developer”)')
        const base = parse(row?.draft ?? null) ?? parse(row?.published ?? null) ?? DEFAULTS[key]
        const limits = docLimits(key, base, await customLimits(env, key))
        // Savings calculator: the figures, countries and roles are for every editor (checked in checkDoc); the wording follows the usual rules.
        const why = key === 'savings'
          ? simpleEditProblem((base as { text?: unknown }).text, (body.value as { text?: unknown }).text, limits, ['text'], 'text')
          : simpleEditProblem(base, body.value, limits)
        if (why) return fail(why)
      }
      const saved = await saveDraft(env, key, row, body.value, who, true)
      if (saved.stale) return fail(STALE_DOC, 409)
      if (saved.unchanged) return json({ ok: true, hasDraft: true, unchanged: true })
      await logActivity(env, who, 'saved', 'content', key, `Saved a draft of ${labelFor(key)}`)
      return json({ ok: true, hasDraft: saved.hasDraft })
    }
    if (action === '/discard' && req.method === 'POST') {
      if (!row?.draft) return json({ ok: true })
      // Only the draft that was checked above: one saved in between (an archive change, say) is kept.
      const [res] = await env.DB.batch([
        env.DB.prepare('UPDATE content_docs SET draft = NULL, draft_updated_at = ?, draft_updated_by = ? WHERE key = ? AND draft = ?').bind(nowIso(), who, key, row.draft),
        ifChanged(env, key, 'discard', row.draft, who),
      ])
      if (!res.meta.changes) return fail(STALE_DOC, 409)
      await logActivity(env, who, 'discarded', 'content', key, `Discarded the draft of ${labelFor(key)}`)
      return json({ ok: true })
    }
    if (action === '/reset' && req.method === 'POST') {
      const s = await websiteSettings(env)
      if (!canPublish(s, me)) return fail('You don’t have access to change what is live on the website. Ask an admin.', 403)
      if (!row) return json({ ok: true }) // already the built-in version
      // Only the versions that were checked above.
      const [res] = await env.DB.batch([
        env.DB.prepare('UPDATE content_docs SET draft = NULL, published = NULL, published_at = ?, published_by = ? WHERE key = ? AND draft IS ? AND published IS ?').bind(nowIso(), who, key, row.draft, row.published),
        ifChanged(env, key, 'reset', row.published ?? null, who),
      ])
      if (!res.meta.changes) return fail(STALE_DOC, 409)
      await logActivity(env, who, 'reset', 'content', key, `Reset ${labelFor(key)} to the website’s built-in text`)
      return json({ ok: true })
    }
    if (action === '/revisions' && req.method === 'GET') {
      const id = Number(url.searchParams.get('id')) || 0
      if (id) {
        const rev = await env.DB.prepare('SELECT * FROM content_revisions WHERE id = ? AND key = ?').bind(id, key).first<{ data: string | null }>()
        if (!rev) return fail('Version not found', 404)
        return json({ ok: true, revision: { ...rev, data: parse(rev.data) } })
      }
      const revs = await env.DB.prepare('SELECT id, action, author, created_at, length(data) AS size FROM content_revisions WHERE key = ? ORDER BY id DESC LIMIT 60').bind(key).all()
      return json({ ok: true, revisions: revs.results })
    }
    if (action === '/restore' && req.method === 'POST') {
      if (!can(me, 'website.developer')) return denied('bring back older versions (it needs “Website developer”)')
      const id = Number(((await req.json().catch(() => ({}))) as { id?: number }).id)
      const rev = await env.DB.prepare('SELECT * FROM content_revisions WHERE id = ? AND key = ?').bind(id, key).first<{ data: string | null; created_at: string }>()
      if (!rev?.data) return fail('That version has nothing to restore.', 404)
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO content_docs (key, draft, draft_updated_at, draft_updated_by) VALUES (?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET draft = excluded.draft, draft_updated_at = excluded.draft_updated_at, draft_updated_by = excluded.draft_updated_by`).bind(key, rev.data, nowIso(), who),
        env.DB.prepare(`INSERT INTO content_revisions (key, action, data, author) VALUES (?, 'restore', ?, ?)`).bind(key, rev.data, who),
      ])
      await logActivity(env, who, 'restored', 'content', key, `Restored a version of ${labelFor(key)} from ${rev.created_at.slice(0, 16).replace('T', ' ')} as a draft`)
      return json({ ok: true })
    }
    return fail('Not found', 404)
  }

  if (path === '/api/cms/publish' && req.method === 'POST') {
    const s = await websiteSettings(env)
    if (!canPublish(s, me)) return fail('You don’t have access to publish. Ask an admin to give you “Publish to the live website”.', 403)
    const body = (await req.json().catch(() => ({}))) as { keys?: string[]; deploy?: boolean }
    const wanted = Array.isArray(body.keys) ? body.keys.filter((k) => DOC_KEYS.includes(k)) : null
    const rows = (await env.DB.prepare('SELECT key, draft FROM content_docs WHERE draft IS NOT NULL').all<DocRow>()).results
      .filter((r) => !wanted || wanted.includes(r.key))
    if (!rows.length && !body.deploy) return fail('There are no drafts to publish.')
    const at = nowIso()
    let done: DocRow[] = []
    if (rows.length) {
      const results = await env.DB.batch(rows.flatMap((r) => [
        // Only the draft read here: if it changed in between (another publish, an archive change), that
        // document is left as it is, to publish again, and isn't reported as published.
        env.DB.prepare('UPDATE content_docs SET published = draft, draft = NULL, published_at = ?, published_by = ? WHERE key = ? AND draft = ?').bind(at, who, r.key, r.draft),
        ifChanged(env, r.key, 'publish', r.draft, who),
      ]))
      done = rows.filter((_, i) => results[i * 2].meta.changes > 0)
      if (done.length) await logActivity(env, who, 'published', 'website', null, `Published ${done.map((r) => labelFor(r.key)).join(', ')}`, { changes: done.map((r) => ({ field: labelFor(r.key), from: 'Draft', to: 'Live on the website' })) })
    }
    const missed = rows.filter((r) => !done.includes(r)).map((r) => r.key)
    if (rows.length && !done.length && !body.deploy) return fail('These drafts changed while publishing. Reload and publish again.', 409)
    const deploy = (body.deploy ?? s.autoDeploy) ? await startDeploy(env, s, who, done.map((r) => r.key)) : null
    return json({ ok: true, published: done.map((r) => r.key), ...(missed.length ? { notPublished: missed } : {}), deploy })
  }

  if (path === '/api/cms/deploy' && req.method === 'POST') {
    const s = await websiteSettings(env)
    if (!canPublish(s, me)) return fail('You don’t have access to rebuild the website. Ask an admin.', 403)
    return json({ ok: true, deploy: await startDeploy(env, s, who, []) })
  }

  if (path === '/api/cms/deploy/runs' && req.method === 'GET') return json({ ok: true, ...(await deployRuns(env)) })

  if (path === '/api/cms/website' && req.method === 'GET') {
    return json({ ok: true, website: publicWebsiteSettings(await websiteSettings(env)) })
  }
  if (path === '/api/cms/website' && req.method === 'PUT') {
    const input = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const cur = await websiteSettings(env)
    const repo = clean(input.repo, 120)
    if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) return fail('Repository must look like owner/name, for example avenyra/site.')
    const workflow = clean(input.workflow, 120) || 'deploy.yml'
    if (!/^[\w.-]+\.ya?ml$/.test(workflow)) return fail('Workflow must be a file name such as deploy.yml.')
    const ref = clean(input.ref, 120) || 'main'
    const siteUrl = clean(input.siteUrl, 200).replace(/\/$/, '')
    if (siteUrl && !/^https?:\/\/[^\s]+$/.test(siteUrl)) return fail('Website address must start with https://')
    const next: WebsiteSettings = {
      ...cur, repo, workflow, ref, siteUrl,
      publishers: input.publishers === 'everyone' ? 'everyone' : 'admins',
      autoDeploy: input.autoDeploy !== false,
      jobsDeploy: input.jobsDeploy !== false,
      updatedAt: nowIso(), updatedBy: who,
    }
    const token = typeof input.token === 'string' ? input.token.trim() : ''
    if (input.clearToken === true) delete next.token
    else if (token) {
      if (!/^(github_pat_|ghp_)[\w]+$/.test(token)) return fail('That does not look like a GitHub token (it starts with github_pat_ or ghp_).')
      try { next.token = await encrypt(env, token) } catch (e) { return fail((e as Error).message) }
    }
    await env.DB.prepare(`INSERT INTO settings (key, value, updated_at, updated_by) VALUES ('website', ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`).bind(JSON.stringify(next), nowIso(), who).run()
    await logActivity(env, who, 'updated', 'settings', 'website', 'Changed the website publishing settings')
    return json({ ok: true, website: publicWebsiteSettings(next) })
  }

  // Images
  if (path === '/api/cms/media' && req.method === 'GET') {
    const rows = await env.DB.prepare('SELECT id, file, name, alt, type, size, width, height, storage, created_by, created_at FROM media ORDER BY id DESC').all<{ file: string }>()
    const text = await allContentText(env)
    return json({
      ok: true,
      media: rows.results.map((m) => ({ ...m, path: `/media/${m.file}`, used: text.includes(`/media/${m.file}`) })),
      library: LIBRARY.map((i) => ({ ...i, used: text.includes(i.path) })),
      storage: env.FILES ? 'r2' : 'db',
      maxBytes: env.FILES ? MAX_R2_IMAGE : MAX_DB_IMAGE,
      uploads: (await websiteSettings(env)).uploads,
      canUpload: can(me, 'media.manage') && mayUpload(await websiteSettings(env), me),
      canDevelop: can(me, 'website.developer'),
    })
  }
  // Upload rules: website developers set them.
  if (path === '/api/cms/uploads' && req.method === 'PUT') {
    if (!can(me, 'website.developer')) return denied('change the upload rules (they need “Website developer”)')
    const body = (await req.json().catch(() => ({}))) as Partial<Uploads>
    const s = await websiteSettings(env)
    const storageKB = Math.floor((env.FILES ? MAX_R2_IMAGE : MAX_DB_IMAGE) / 1000)
    const maxKB = Math.round(Number(body.maxKB ?? s.uploads.maxKB))
    const minWidth = Math.round(Number(body.minWidth ?? s.uploads.minWidth))
    if (!(maxKB >= 100 && maxKB <= storageKB)) return fail(`The largest file must be between 100 and ${storageKB} KB.`)
    if (!(minWidth >= 0 && minWidth <= 3000)) return fail('The narrowest photo must be between 0 and 3000 pixels.')
    const uploads: Uploads = { who: body.who === 'developers' ? 'developers' : 'editors', maxKB, minWidth, requireAlt: body.requireAlt !== false }
    const saved = parse((await env.DB.prepare(`SELECT value FROM settings WHERE key = 'website'`).first<{ value: string }>())?.value ?? null) ?? {}
    await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('website', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify({ ...saved, uploads })).run()
    await logActivity(env, who, 'updated', 'settings', 'website', 'Changed the image upload rules')
    return json({ ok: true, uploads })
  }
  if (path === '/api/cms/media' && req.method === 'POST') {
    const form = await req.formData().catch(() => null)
    const file = form?.get('file')
    if (!file || typeof file === 'string') return fail('Choose an image to upload.')
    const rules = (await websiteSettings(env)).uploads
    const developer = can(me, 'website.developer')
    if (rules.who === 'developers' && !developer) return denied('upload images (only website developers may, under Website → Images → Upload rules)')
    const bytes = await file.arrayBuffer()
    // Trust the file's own bytes, not its name or the browser's label.
    const info = imageInfo(bytes)
    if (!info || !IMAGE_TYPES[info.type]) return fail('Upload a photo saved as JPEG, PNG or WebP.')
    const ext = IMAGE_TYPES[info.type]
    const kb = Math.round(file.size / 1000)
    const max = developer ? (env.FILES ? MAX_R2_IMAGE : MAX_DB_IMAGE) : Math.min(rules.maxKB * 1000, env.FILES ? MAX_R2_IMAGE : MAX_DB_IMAGE)
    if (file.size > max) return fail(`That photo is too large (${kb} KB). The limit is ${Math.round(max / 1000)} KB.`)
    if (!developer && info.width < rules.minWidth) return fail(`That photo is too small (${info.width} pixels wide). Use one at least ${rules.minWidth} pixels wide so it stays sharp.`)
    if (!info.width || !info.height || info.width > 12000 || info.height > 12000) return fail('That photo’s size could not be read. Save it again as JPEG, PNG or WebP.')
    const base = (file.name || 'image').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'image'
    const name = `${base}-${randomHex(4)}.${ext}`
    const { width, height } = info
    const alt = clean(form?.get('alt'), 300)
    if (rules.requireAlt && alt.trim().length < 3) return fail('Describe the photo in a few words (for example “Team meeting in the Nairobi office”).')
    if (env.FILES) await env.FILES.put(`media/${name}`, bytes, { httpMetadata: { contentType: info.type } })
    const res = await env.DB.prepare('INSERT INTO media (file, name, alt, type, size, width, height, storage, data, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(name, clean(file.name, 200) || name, alt, info.type, file.size, width, height, env.FILES ? 'r2' : 'db', env.FILES ? null : bytes, who).run()
    await logActivity(env, who, 'uploaded', 'media', name, `Uploaded image ${clean(file.name, 120) || name}`)
    return json({ ok: true, id: res.meta.last_row_id, path: `/media/${name}` }, 201)
  }
  const mm = path.match(/^\/api\/cms\/media\/(\d+)$/)
  if (mm) {
    const m = await env.DB.prepare('SELECT id, file, name, storage FROM media WHERE id = ?').bind(Number(mm[1])).first<{ id: number; file: string; name: string; storage: string }>()
    if (!m) return fail('Image not found', 404)
    if (req.method === 'PATCH') {
      const alt = clean(((await req.json().catch(() => ({}))) as { alt?: string }).alt, 300)
      await env.DB.prepare('UPDATE media SET alt = ? WHERE id = ?').bind(alt, m.id).run()
      return json({ ok: true })
    }
    if (req.method === 'DELETE') {
      if ((await allContentText(env)).includes(`/media/${m.file}`)) return fail('This image is used on the website or in a draft. Replace it there first.', 409)
      if (m.storage === 'r2' && env.FILES) await env.FILES.delete(`media/${m.file}`)
      await env.DB.prepare('DELETE FROM media WHERE id = ?').bind(m.id).run()
      await logActivity(env, who, 'deleted', 'media', m.file, `Deleted image ${m.name}`)
      return json({ ok: true })
    }
  }
  return fail('Not found', 404)
}

// ---------- helpers ----------

/** Word limits a website developer set for the fields of one document: { 'about.text': 100 }. */
async function customLimits(env: Env, key: string): Promise<Record<string, number>> {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'wordLimits'`).first<{ value: string }>().catch(() => null)
  return (parse(row?.value ?? null)?.[key] ?? {}) as Record<string, number>
}

const LABELS: Record<string, string> = {
  settings: 'Site settings', company: 'Company', pillars: 'Service pillars', entryPoints: 'Starting points',
  services: 'Services', industries: 'Industries', articles: 'Insights articles', insightCategories: 'Insight categories',
  pages: 'Custom pages', sections: 'Extra sections', savings: 'Savings calculator', archive: 'Archive',
}
export const labelFor = (key: string) => LABELS[key] ?? (key.startsWith('copy.') ? `${key.slice(5)} page text` : key)

/** The document must have the same shape as the site's default: an object stays an object, a list a list. */
function checkDoc(key: string, value: unknown): string | null {
  if (value === undefined) return 'Nothing to save.'
  const want = kindOf(DEFAULTS[key])
  if (kindOf(value) !== want) return `This part of the site must be ${want === 'array' ? 'a list' : 'a set of fields'}.`
  const size = JSON.stringify(value).length
  if (size > MAX_DOC) return `This is too long to save (${Math.round(size / 1000)} KB; the limit is ${MAX_DOC / 1000} KB). Split it, or move long text into separate articles or pages.`
  if (key === 'savings') return savingsProblem(value)
  if (key === 'settings') {
    // The website builds its address (and the address its security policy allows) from this code.
    const gc = String((value as { analytics?: { goatcounter?: unknown } }).analytics?.goatcounter ?? '').trim()
    if (gc && !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(gc)) return 'GoatCounter code: only the part before .goatcounter.com, up to 63 letters, numbers and dashes, not starting or ending with a dash (for example “avenyra”), or empty to switch counting off.'
  }
  if (key === 'archive') return archiveProblem(value, ARCHIVABLE)
  if (key === 'pages') {
    const slugs = new Set<string>()
    for (const p of value as { slug?: unknown; title?: unknown }[]) {
      const slug = String(p?.slug ?? '')
      if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return `Page “${String(p?.title ?? '')}”: the address may use only lowercase letters, numbers and dashes.`
      if (['about', 'services', 'industries', 'careers', 'jobs', 'talent-pool', 'insights', 'contact', 'privacy', 'terms', 'releases', 'media', 'images', 'og', 'assets'].includes(slug)) return `The address /${slug} is already used by the website.`
      if (slugs.has(slug)) return `Two pages use the address /${slug}.`
      slugs.add(slug)
    }
  }
  for (const listKey of ['articles', 'services', 'industries', 'pillars']) {
    if (key !== listKey) continue
    const slugs = new Set<string>()
    for (const item of value as { slug?: unknown; title?: unknown }[]) {
      const slug = String(item?.slug ?? '')
      if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return `“${String(item?.title ?? 'An item')}”: the address may use only lowercase letters, numbers and dashes.`
      if (slugs.has(slug)) return `Two items use the address ${slug}.`
      slugs.add(slug)
    }
  }
  return null
}

/** Saves a draft of a document, with a revision. Saving exactly what is live clears the draft instead. */
async function saveDraft(env: Env, key: string, row: { draft: string | null; published: string | null } | null, value: unknown, who: string, onlyIfUnchanged = false) {
  const text = JSON.stringify(value)
  if (row?.draft && text === row.draft) return { unchanged: true, hasDraft: true, stale: false }
  const draft = text === (row?.published ?? JSON.stringify(DEFAULTS[key])) ? null : text
  if (onlyIfUnchanged) {
    // Only if the document is still as it was read, so a change saved in between isn't lost; the
    // revision is written in the same transaction, and only when the draft was.
    const [res] = await env.DB.batch([
      row
        ? env.DB.prepare('UPDATE content_docs SET draft = ?, draft_updated_at = ?, draft_updated_by = ? WHERE key = ? AND draft IS ? AND published IS ?').bind(draft, nowIso(), who, key, row.draft, row.published)
        : env.DB.prepare('INSERT INTO content_docs (key, draft, draft_updated_at, draft_updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING').bind(key, draft, nowIso(), who),
      ifChanged(env, key, 'save', text, who),
    ])
    if (!res.meta.changes) return { unchanged: false, hasDraft: false, stale: true }
  } else {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO content_docs (key, draft, draft_updated_at, draft_updated_by) VALUES (?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET draft = excluded.draft, draft_updated_at = excluded.draft_updated_at, draft_updated_by = excluded.draft_updated_by`).bind(key, draft, nowIso(), who),
      env.DB.prepare(`INSERT INTO content_revisions (key, action, data, author) VALUES (?, 'save', ?, ?)`).bind(key, text, who),
    ])
  }
  await pruneRevisions(env, key)
  return { unchanged: false, hasDraft: draft !== null, stale: false }
}

/** A revision, written only if the statement before it in the batch changed a row. */
const ifChanged = (env: Env, key: string, action: string, data: string | null, who: string) =>
  env.DB.prepare(`INSERT INTO content_revisions (key, action, data, author) SELECT ?, ?, ?, ? WHERE changes() > 0`).bind(key, action, data, who)

/** What a save, discard or reset answers when the part changed after it was read. */
const STALE_DOC = 'This part was changed by someone else just now (something may have been archived, deleted or restored). Reload it and try again.'

async function pruneRevisions(env: Env, key: string) {
  // Keep the latest 100 versions of each part.
  await env.DB.prepare(`DELETE FROM content_revisions WHERE key = ? AND id NOT IN (SELECT id FROM content_revisions WHERE key = ? ORDER BY id DESC LIMIT 100)`).bind(key, key).run()
}

async function allContentText(env: Env) {
  const rows = await env.DB.prepare('SELECT COALESCE(draft, \'\') || COALESCE(published, \'\') AS t FROM content_docs').all<{ t: string }>()
  return rows.results.map((r) => r.t).join('\n')
}

function publicWebsiteSettings(s: WebsiteSettings) {
  const { token, ...rest } = s
  return { ...rest, hasToken: !!token, configured: !!(s.repo && token) }
}

/** Ask GitHub Actions to build and upload the website. */
async function startDeploy(env: Env, s: WebsiteSettings, who: string, keys: string[]) {
  const record = async (status: 'started' | 'failed' | 'manual', message: string) => {
    await env.DB.prepare('INSERT INTO deploys (requested_by, status, message, parts) VALUES (?, ?, ?, ?)').bind(who, status, message, keys.join(',')).run()
    if (status !== 'manual') await logActivity(env, who, status === 'started' ? 'deployed' : 'deploy failed', 'website', null, message, { outcome: status === 'started' ? 'success' : 'failure' })
    return { status, message }
  }
  if (!s.repo || !s.token) {
    return record('manual', 'Saved as published. Automatic rebuilding is not set up, so the website changes at its next build (Website → Publishing explains how to connect it).')
  }
  let token = ''
  try { token = await decrypt(env, s.token) } catch { return record('failed', 'The saved GitHub token could not be read. Save it again in Website → Publishing.') }
  const res = await fetch(`https://api.github.com/repos/${s.repo}/actions/workflows/${encodeURIComponent(s.workflow)}/dispatches`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'avenyra-portal', 'content-type': 'application/json' },
    body: JSON.stringify({ ref: s.ref || 'main' }),
  }).catch((e: Error) => ({ ok: false, status: 0, text: async () => e.message }) as unknown as Response)
  if (res.ok) await rememberJobs(env).catch((err) => console.error('jobs in build', err))
  if (res.ok) return record('started', 'The website is being rebuilt. Changes are usually live in 2 to 4 minutes.')
  const detail = await res.text().catch(() => '')
  const why = res.status === 401 ? 'GitHub did not accept the token (it may have expired).'
    : res.status === 403 ? 'The token is not allowed to run workflows (it needs Actions: read and write).'
    : res.status === 404 ? 'GitHub could not find the repository or workflow, or the token cannot see it.'
    : res.status === 422 ? `GitHub refused the branch “${s.ref}”.`
    : `GitHub answered ${res.status || 'nothing'}.`
  console.error('deploy', res.status, detail.slice(0, 300))
  return record('failed', `The rebuild could not be started: ${why}`)
}

const JOBS_BUILD = 'jobsBuild'
async function jobsFingerprint(env: Env) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(await builtJobs(env)))
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('')
}
/** Any rebuild started from here takes the present vacancies with it, so they need none of their own. */
async function rememberJobs(env: Env) {
  await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(JOBS_BUILD, JSON.stringify({ built: await jobsFingerprint(env) } satisfies JobsBuildState)).run()
}

/**
 * Every minute: rebuilds the website once its published vacancies have changed and settled (jobs-build-rules.ts).
 * It compares the list itself, so it doesn't matter how a vacancy changed: published, edited, closed by us or
 * the employer, or past its closing date. Only published content goes into a build; drafts stay drafts.
 */
export async function jobsRebuild(env: Env) {
  const s = await websiteSettings(env)
  if (!s.repo || !s.token || !s.jobsDeploy) return
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(JOBS_BUILD).first<{ value: string }>()
  const state = row ? (parse(row.value) as JobsBuildState | null) : null
  const last = await env.DB.prepare(`SELECT created_at FROM deploys WHERE status = 'started' ORDER BY id DESC LIMIT 1`).first<{ created_at: string }>()
  const { save, build } = jobsBuildStep(state, Date.now(), await jobsFingerprint(env), last ? Date.parse(last.created_at) : 0)
  if (!save) return
  // Saved before building, and only over what was read: two runs at once can't both start a build.
  const saved = row
    ? await env.DB.prepare('UPDATE settings SET value = ? WHERE key = ? AND value = ?').bind(JSON.stringify(save), JOBS_BUILD, row.value).run()
    : await env.DB.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').bind(JOBS_BUILD, JSON.stringify(save)).run()
  if (!build || !saved.meta.changes || !state) return
  const out = await startDeploy(env, s, 'Portal (vacancies changed)', ['jobs'])
  if (out.status === 'started') return
  const failed = jobsBuildFailed(state, Date.now())
  await env.DB.prepare('UPDATE settings SET value = ? WHERE key = ?').bind(JSON.stringify(failed), JOBS_BUILD).run()
  if (failed.tries === 1) await notify(env, { perm: 'website.publish' }, { kind: 'returned', title: 'The website could not be rebuilt for a changed vacancy', body: `${out.message} It is tried again later.`, link: '#/publishing' })
}

/** The latest runs of the website workflow on GitHub. */
async function deployRuns(env: Env) {
  const s = await websiteSettings(env)
  if (!s.repo || !s.token) return { configured: false, runs: [] }
  const token = await decrypt(env, s.token).catch(() => '')
  if (!token) return { configured: true, runs: [], error: 'The saved GitHub token could not be read.' }
  const res = await fetch(`https://api.github.com/repos/${s.repo}/actions/workflows/${encodeURIComponent(s.workflow)}/runs?per_page=5`, {
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'avenyra-portal' },
  }).catch(() => null)
  if (!res?.ok) return { configured: true, runs: [], error: `GitHub answered ${res?.status ?? 'nothing'}.` }
  const data = (await res.json()) as { workflow_runs?: { id: number; status: string; conclusion: string | null; created_at: string; updated_at: string; html_url: string; event: string; head_branch: string }[] }
  return {
    configured: true,
    runs: (data.workflow_runs ?? []).map((r) => ({ id: r.id, status: r.status, conclusion: r.conclusion, created_at: r.created_at, updated_at: r.updated_at, url: r.html_url, event: r.event, branch: r.head_branch })),
  }
}
