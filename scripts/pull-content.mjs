// Downloads the content published in the Avenyra Portal (Website section) so
// the next build includes it:
//   src/content/cms.json   the published documents (settings, page text, articles, pages…)
//   public/media/          images uploaded in the portal that the content uses
//
// Runs before `npm run build` and `npm run dev`; run it alone with `npm run content`.
// The portal address comes from CMS_API or VITE_CRM_API (environment or .env files).
// Without a portal the site is built from the defaults in src/content/*.ts.
//
// In CI (CI=true) a portal that is set but can't be reached stops the build, so a
// deploy never quietly replaces edited content with the defaults. Locally it
// warns and keeps the content pulled last time.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(root, 'src', 'content', 'cms.json')
const MEDIA = path.join(root, 'public', 'media')
const dev = process.argv.includes('--dev')
const ci = process.env.CI === 'true'

async function envFile(name) {
  try {
    const text = await fs.readFile(path.join(root, name), 'utf8')
    return Object.fromEntries(text.split(/\r?\n/).map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]))
  } catch { return {} }
}
const mode = dev ? 'development' : 'production'
const files = Object.assign({}, await envFile('.env'), await envFile('.env.local'), await envFile(`.env.${mode}`), await envFile(`.env.${mode}.local`))
const API = (process.env.CMS_API || process.env.VITE_CRM_API || files.CMS_API || files.VITE_CRM_API || '').replace(/\/$/, '')

async function readPrevious() {
  try { return JSON.parse(await fs.readFile(OUT, 'utf8')) } catch { return {} }
}

async function ogFiles() {
  try { return (await fs.readdir(path.join(root, 'public', 'og'))).filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4)).sort() } catch { return [] }
}

async function save(data) {
  await fs.writeFile(OUT, `${JSON.stringify({ ...data, ogFiles: await ogFiles() }, null, 2)}\n`)
}

const previous = await readPrevious()

if (!API) {
  console.log('content: no portal address (VITE_CRM_API), so the site uses the content in src/content.')
  await save({ docs: previous.docs ?? {}, media: previous.media ?? {}, pulledAt: previous.pulledAt, jobs: previous.jobs })
  process.exit(0)
}

let payload
try {
  const res = await fetch(`${API}/api/site/content`, { signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  payload = await res.json()
  if (!payload || typeof payload.docs !== 'object') throw new Error('unexpected answer')
} catch (err) {
  const msg = `content: could not reach the portal at ${API} (${err.message}).`
  if (ci) { console.error(`${msg} Stopping so the live site keeps its content.`); process.exit(1) }
  console.warn(`${msg} Using the content pulled ${previous.pulledAt ? `on ${previous.pulledAt}` : 'before (none yet: built-in defaults)'}.`)
  await save({ docs: previous.docs ?? {}, media: previous.media ?? {}, pulledAt: previous.pulledAt, jobs: previous.jobs })
  process.exit(0)
}

// Images: download what is missing or changed.
await fs.mkdir(MEDIA, { recursive: true })
const sizes = {}
let fetched = 0
for (const m of payload.media ?? []) {
  const name = path.basename(String(m.path ?? ''))
  if (!/^[\w.-]+$/.test(name)) continue
  const file = path.join(MEDIA, name)
  sizes[`/media/${name}`] = [Number(m.width) || 1400, Number(m.height) || 935]
  const have = await fs.stat(file).catch(() => null)
  if (have && have.size === Number(m.size)) continue
  const res = await fetch(`${API}/media/${name}`, { signal: AbortSignal.timeout(60000) })
  if (!res.ok) {
    const msg = `content: image ${name} could not be downloaded (HTTP ${res.status}).`
    if (ci) { console.error(msg); process.exit(1) }
    console.warn(msg)
    continue
  }
  await fs.writeFile(file, Buffer.from(await res.arrayBuffer()))
  fetched++
}

// Open vacancies, so the Jobs and Careers pages are built with them (and the sitemap and Google's job
// search list them) instead of showing "Loading roles…" until the browser asks the portal. The pages
// still ask the portal when they open, for roles published or closed since this build. A failure here
// keeps the jobs pulled last time: vacancies are not worth stopping a deploy for.
let jobs = previous.jobs
try {
  const res = await fetch(`${API}/api/jobs`, { signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  if (!Array.isArray(data?.jobs)) throw new Error('unexpected answer')
  jobs = data.jobs
} catch (err) {
  console.warn(`content: open vacancies could not be downloaded (${err.message}); using the ones pulled before.`)
}

await save({ docs: payload.docs, media: sizes, pulledAt: new Date().toISOString(), publishedAt: payload.publishedAt, jobs })
const keys = Object.keys(payload.docs)
console.log(`content: ${keys.length} published part${keys.length === 1 ? '' : 's'} from the portal${keys.length ? ` (${keys.join(', ')})` : ''}; ${Object.keys(sizes).length} image(s), ${fetched} downloaded; ${jobs?.length ?? 0} open vacanc${jobs?.length === 1 ? 'y' : 'ies'}.`)
