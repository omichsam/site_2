// Page weight budget: what a visitor downloads (gzipped) before a page works.
// Run after `npm run build` (website) — the portal is checked straight from crm/public.
//   node scripts/size-budget.mjs            check against the budgets below
//   node scripts/size-budget.mjs --dist DIR use another website build folder
// Budgets sit a little above the sizes measured on 2026-12-27, so growth is noticed, not blocked by accident.
// Fonts are left out: browsers fetch only the character ranges a page uses (Latin, about 110 KB for the three families).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const arg = process.argv.indexOf('--dist')
const dist = arg > 0 ? resolve(process.argv[arg + 1]) : join(root, 'dist')
const portal = join(root, 'crm', 'public')
const KB = 1024
const gz = (file) => gzipSync(readFileSync(file)).length

// The website: the first page needs the entry script, what it preloads, and the main stylesheet. Each page is its own file.
const SITE = { entry: 145 * KB, css: 32 * KB, page: 30 * KB }
// The portal: each side loads boot.js, its stylesheets, its script and everything that script imports.
const SIDES = {
  'job seeker account': { css: ['ui-base.css', 'applicant.css', 'portal.css'], js: 'account.js', budget: 75 * KB },
  'employer portal': { css: ['ui-base.css', 'applicant.css', 'portal.css'], js: 'client.js', budget: 135 * KB },
  'team portal': { css: ['ui-base.css', 'app.css'], js: 'app.js', budget: 400 * KB },
}

const rows = []
const check = (what, bytes, budget) => rows.push({ what, bytes, budget, over: bytes > budget })

if (existsSync(join(dist, 'index.html'))) {
  const html = readFileSync(join(dist, 'index.html'), 'utf8')
  const refs = [...html.matchAll(/<(?:script[^>]*\ssrc|link[^>]*rel="(?:modulepreload|stylesheet)"[^>]*\shref)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
  const files = refs.map((r) => join(dist, r))
  check('website: first load, scripts', files.filter((f) => f.endsWith('.js')).reduce((a, f) => a + gz(f), 0), SITE.entry)
  check('website: first load, styles', files.filter((f) => f.endsWith('.css')).reduce((a, f) => a + gz(f), 0), SITE.css)
  const first = new Set(files)
  const pages = readdirSync(join(dist, 'assets')).filter((f) => /Page-[\w-]+\.js$/.test(f)).map((f) => join(dist, 'assets', f)).filter((f) => !first.has(f))
  const biggest = pages.map((f) => [f, gz(f)]).sort((a, b) => b[1] - a[1])[0]
  if (biggest) check(`website: largest page (${biggest[0].split(/[\\/]/).pop()})`, biggest[1], SITE.page)
} else {
  console.log(`No website build in ${dist}: run npm run build first (or pass --dist). Checking the portal only.\n`)
}

/** A script and every file it imports, once each. */
function withImports(file, seen = new Set()) {
  if (seen.has(file) || !existsSync(join(portal, file))) return seen
  seen.add(file)
  const src = readFileSync(join(portal, file), 'utf8')
  for (const m of src.matchAll(/(?:^|\n)\s*import\s[^'"]*?from\s+['"]\.\/([\w.-]+\.js)['"]/g)) withImports(m[1], seen)
  return seen
}
for (const [side, s] of Object.entries(SIDES)) {
  const files = ['boot.js', ...s.css, ...withImports(s.js)].filter((f) => existsSync(join(portal, f)))
  check(`portal: ${side} (${files.length} files)`, files.reduce((a, f) => a + gz(join(portal, f)), 0), s.budget)
}

const kb = (n) => `${(n / KB).toFixed(0)} KB`
for (const r of rows) console.log(`${r.over ? '✖ over' : '✔     '}  ${kb(r.bytes).padStart(7)} of ${kb(r.budget).padStart(7)}  ${r.what}`)
const over = rows.filter((r) => r.over)
if (over.length) { console.log(`\n${over.length} over budget.`); process.exit(1) }
console.log('\nAll within budget.')
