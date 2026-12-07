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
import { type Env, clean, fail, json, list, nowIso, randomHex } from './util'

const DEFAULTS = siteDefaults.docs as Record<string, unknown>
export const DOC_KEYS = Object.keys(DEFAULTS)
const LIBRARY = siteDefaults.images as { path: string; thumb: string; size: [number, number] | null }[]

const MAX_DOC = 900_000 // bytes of JSON per document (D1 rows are limited to 2 MB)
const MAX_DB_IMAGE = 1_500_000 // images kept in D1 when R2 is not bound
const MAX_R2_IMAGE = 8_000_000
const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }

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
  updatedAt?: string
  updatedBy?: string
}

const parse = (s: string | null) => { if (s === null) return null; try { return JSON.parse(s) } catch { return null } }
const kindOf = (v: unknown) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)

// ---------- settings for publishing ----------

export async function websiteSettings(env: Env): Promise<WebsiteSettings> {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'website'`).first<{ value: string }>().catch(() => null)
  const saved = (row ? parse(row.value) : null) ?? {}
  const firstOrigin = list(env.SITE_ORIGIN)[0] ?? ''
  return { repo: '', workflow: 'deploy.yml', ref: 'main', publishers: 'admins', siteUrl: firstOrigin, autoDeploy: true, ...saved }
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
    docs[r.key] = v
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
      'content-type': IMAGE_TYPES[row.type] ? row.type : 'application/octet-stream',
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
  if (!(['website.edit', 'website.publish', 'media.manage', 'website.connection'] as const).some((p) => can(me, p))) return denied('the website section')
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
      website: { ...publicWebsiteSettings(s), canPublish: canPublish(s, me), canEdit: can(me, 'website.edit'), canMedia: can(me, 'media.manage'), canConnect: can(me, 'website.connection') },
    })
  }

  // One document
  const d = path.match(/^\/api\/cms\/doc\/([\w.]+)(\/revisions|\/discard|\/reset|\/restore)?$/)
  if (d) {
    const key = d[1]
    if (!DOC_KEYS.includes(key)) return fail('Unknown part of the site.', 404)
    const row = await env.DB.prepare('SELECT * FROM content_docs WHERE key = ?').bind(key).first<DocRow>()
    const action = d[2]

    if (!action && req.method === 'GET') {
      const draft = parse(row?.draft ?? null)
      const published = parse(row?.published ?? null)
      return json({
        ok: true, key, default: DEFAULTS[key], draft, published,
        value: draft ?? published ?? DEFAULTS[key],
        meta: row ? { draft_updated_at: row.draft_updated_at, draft_updated_by: row.draft_updated_by, published_at: row.published_at, published_by: row.published_by } : {},
      })
    }
    if (!action && req.method === 'PUT') {
      const body = (await req.json().catch(() => ({}))) as { value?: unknown }
      const problem = checkDoc(key, body.value)
      if (problem) return fail(problem)
      const text = JSON.stringify(body.value)
      if (row?.draft && text === row.draft) return json({ ok: true, hasDraft: true, unchanged: true })
      // Saving exactly what is already live clears the draft instead.
      const draft = text === (row?.published ?? JSON.stringify(DEFAULTS[key])) ? null : text
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO content_docs (key, draft, draft_updated_at, draft_updated_by) VALUES (?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET draft = excluded.draft, draft_updated_at = excluded.draft_updated_at, draft_updated_by = excluded.draft_updated_by`).bind(key, draft, nowIso(), who),
        env.DB.prepare(`INSERT INTO content_revisions (key, action, data, author) VALUES (?, 'save', ?, ?)`).bind(key, text, who),
      ])
      await pruneRevisions(env, key)
      await logActivity(env, who, 'saved', 'content', key, `Saved a draft of ${labelFor(key)}`)
      return json({ ok: true, hasDraft: draft !== null })
    }
    if (action === '/discard' && req.method === 'POST') {
      if (!row?.draft) return json({ ok: true })
      await env.DB.batch([
        env.DB.prepare('UPDATE content_docs SET draft = NULL, draft_updated_at = ?, draft_updated_by = ? WHERE key = ?').bind(nowIso(), who, key),
        env.DB.prepare(`INSERT INTO content_revisions (key, action, data, author) VALUES (?, 'discard', ?, ?)`).bind(key, row.draft, who),
      ])
      await logActivity(env, who, 'discarded', 'content', key, `Discarded the draft of ${labelFor(key)}`)
      return json({ ok: true })
    }
    if (action === '/reset' && req.method === 'POST') {
      const s = await websiteSettings(env)
      if (!canPublish(s, me)) return fail('You don’t have access to change what is live on the website. Ask an admin.', 403)
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO content_docs (key, draft, published, published_at, published_by) VALUES (?, NULL, NULL, ?, ?)
          ON CONFLICT(key) DO UPDATE SET draft = NULL, published = NULL, published_at = excluded.published_at, published_by = excluded.published_by`).bind(key, nowIso(), who),
        env.DB.prepare(`INSERT INTO content_revisions (key, action, data, author) VALUES (?, 'reset', ?, ?)`).bind(key, row?.published ?? null, who),
      ])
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
    if (rows.length) {
      await env.DB.batch(rows.flatMap((r) => [
        env.DB.prepare('UPDATE content_docs SET published = draft, draft = NULL, published_at = ?, published_by = ? WHERE key = ?').bind(at, who, r.key),
        env.DB.prepare(`INSERT INTO content_revisions (key, action, data, author) VALUES (?, 'publish', ?, ?)`).bind(r.key, r.draft, who),
      ]))
      await logActivity(env, who, 'published', 'website', null, `Published ${rows.map((r) => labelFor(r.key)).join(', ')}`, { changes: rows.map((r) => ({ field: labelFor(r.key), from: 'Draft', to: 'Live on the website' })) })
    }
    const deploy = (body.deploy ?? s.autoDeploy) ? await startDeploy(env, s, who, rows.map((r) => r.key)) : null
    return json({ ok: true, published: rows.map((r) => r.key), deploy })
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
    })
  }
  if (path === '/api/cms/media' && req.method === 'POST') {
    const form = await req.formData().catch(() => null)
    const file = form?.get('file')
    if (!file || typeof file === 'string') return fail('Choose an image to upload.')
    const ext = IMAGE_TYPES[file.type]
    if (!ext) return fail('Upload a JPEG, PNG, WebP, GIF or AVIF image.')
    const max = env.FILES ? MAX_R2_IMAGE : MAX_DB_IMAGE
    if (file.size > max) return fail(`That image is too large (${Math.round(file.size / 1024)} KB). The limit is ${Math.round(max / 1_000_000 * 10) / 10} MB.`)
    const base = (file.name || 'image').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'image'
    const name = `${base}-${randomHex(4)}.${ext}`
    const bytes = await file.arrayBuffer()
    const width = Math.round(Number(form?.get('width'))) || null
    const height = Math.round(Number(form?.get('height'))) || null
    const alt = clean(form?.get('alt'), 300)
    if (env.FILES) await env.FILES.put(`media/${name}`, bytes, { httpMetadata: { contentType: file.type } })
    const res = await env.DB.prepare('INSERT INTO media (file, name, alt, type, size, width, height, storage, data, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(name, clean(file.name, 200) || name, alt, file.type, file.size, width, height, env.FILES ? 'r2' : 'db', env.FILES ? null : bytes, who).run()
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

const LABELS: Record<string, string> = {
  settings: 'Site settings', company: 'Company', pillars: 'Service pillars', entryPoints: 'Starting points',
  services: 'Services', industries: 'Industries', articles: 'Insights articles', insightCategories: 'Insight categories',
  pages: 'Custom pages', sections: 'Extra sections',
}
export const labelFor = (key: string) => LABELS[key] ?? (key.startsWith('copy.') ? `${key.slice(5)} page text` : key)

/** The document must have the same shape as the site's default: an object stays an object, a list a list. */
function checkDoc(key: string, value: unknown): string | null {
  if (value === undefined) return 'Nothing to save.'
  const want = kindOf(DEFAULTS[key])
  if (kindOf(value) !== want) return `This part of the site must be ${want === 'array' ? 'a list' : 'a set of fields'}.`
  const size = JSON.stringify(value).length
  if (size > MAX_DOC) return `This is too long to save (${Math.round(size / 1000)} KB; the limit is ${MAX_DOC / 1000} KB). Split it, or move long text into separate articles or pages.`
  if (key === 'pages') {
    const slugs = new Set<string>()
    for (const p of value as { slug?: unknown; title?: unknown }[]) {
      const slug = String(p?.slug ?? '')
      if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return `Page “${String(p?.title ?? '')}”: the address may use only lowercase letters, numbers and dashes.`
      if (['about', 'services', 'industries', 'careers', 'insights', 'contact', 'privacy', 'terms', 'releases', 'media', 'images', 'og', 'assets'].includes(slug)) return `The address /${slug} is already used by the website.`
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
