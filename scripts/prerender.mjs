// Turns every page into real HTML after `vite build`, so visitors see content
// before JavaScript loads and search engines and link previews (WhatsApp,
// LinkedIn…) get the right title, description, image and structured data.
//
// Output, all in dist/:
//   index.html, <route>/index.html   one prerendered page per route
//   404.html                         the "page not found" page (GitHub Pages serves it for unknown paths)
//   sitemap.xml, robots.txt
//
// Runs as part of `npm run build`; needs the SSR bundle in dist-server/.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
const server = await import(pathToFileURL(path.join(root, 'dist-server', 'entry-server.js')).href)
const { render, pageFile, preloadAllPages, PRERENDER_ROUTES, SITEMAP_ROUTES, getPageMeta, structuredData, fullTitle, canonicalUrl, ogImageUrl, SITE_URL, lastModified, llmsTxt, settings } = server

// Each page is its own file (src/lib/lazyPage.ts); load them all, since renderToString can't wait.
await preloadAllPages()

let template = await fs.readFile(path.join(dist, 'index.html'), 'utf8')

// Each page's own CSS and script (dist/.vite/manifest.json): the CSS is linked so the prerendered
// page shows styled at once, and the script is preloaded so it hydrates without waiting. The files
// the entry already loads are linked by index.html itself.
const manifestFile = path.join(dist, '.vite', 'manifest.json')
const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'))
const BASE = process.env.BASE_PATH || '/'
const entryKey = Object.keys(manifest).find((k) => manifest[k].isEntry)
function filesOf(key, out = { js: new Set(), css: new Set() }, seen = new Set()) {
  if (!key || seen.has(key) || !manifest[key]) return out
  seen.add(key)
  const chunk = manifest[key]
  out.js.add(chunk.file)
  for (const c of chunk.css ?? []) out.css.add(c)
  for (const i of chunk.imports ?? []) filesOf(i, out, seen)
  return out
}
const entryFiles = filesOf(entryKey)
function pageLinks(pathname) {
  const key = pageFile(pathname)
  if (key && !manifest[key]) throw new Error(`prerender: ${key} is not in the build manifest`)
  const { js, css } = filesOf(key)
  return [
    ...[...css].filter((f) => !entryFiles.css.has(f)).map((f) => `<link rel="stylesheet" crossorigin href="${BASE}${f}">`),
    ...[...js].filter((f) => !entryFiles.js.has(f)).map((f) => `<link rel="modulepreload" crossorigin href="${BASE}${f}">`),
  ].map((tag) => `  ${tag}\n  `).join('')
}
const ROOT_DIV = '<div id="root"></div>'
const SEO_BLOCK = /<!--seo:start-->[\s\S]*?<!--seo:end-->/
if (!template.includes(ROOT_DIV)) throw new Error(`prerender: ${ROOT_DIV} not found in dist/index.html`)
if (!SEO_BLOCK.test(template)) throw new Error('prerender: <!--seo:start--> … <!--seo:end--> block not found in dist/index.html')

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Site settings from the portal (Website → Site settings) that live in the page head.
{
  const { identity, seo, analytics } = settings
  const extra = [
    seo.googleVerification && `<meta name="google-site-verification" content="${esc(seo.googleVerification.replace(/^google-site-verification=/, ''))}" />`,
    seo.bingVerification && `<meta name="msvalidate.01" content="${esc(seo.bingVerification)}" />`,
  ].filter(Boolean)
  if (/^#[0-9a-f]{3,8}$/i.test(identity.themeColor)) {
    template = template.replace(/<meta name="theme-color" content="[^"]*" \/>/, `<meta name="theme-color" content="${identity.themeColor}" />`)
  }
  template = template.replace(
    /<meta property="og:site_name" content="[^"]*" \/>/,
    `<meta property="og:site_name" content="${esc(identity.name)}" />${extra.map((t) => `\n    ${t}`).join('')}`,
  )
  // Visit counting: the GoatCounter code from settings, or no script at all when it is empty (or not a
  // valid code). The Content-Security-Policy in dist/.htaccess gets the same address, so the two can't
  // drift apart: a code the policy doesn't allow would silently block every count.
  const code = String(analytics.goatcounter ?? '').trim().toLowerCase()
  const valid = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(code)
  if (code && !valid) console.warn(`prerender: GoatCounter code “${code}” is not valid (up to 63 letters, numbers and dashes, not starting or ending with a dash); visit counting is off`)
  if (!valid) template = template.replace(/<!-- GoatCounter[\s\S]*?<\/script>/, '')
  else template = template.replace(/https:\/\/[a-z0-9-]+\.goatcounter\.com\/count/i, `https://${code}.goatcounter.com/count`)
  const htaccess = path.join(dist, '.htaccess')
  const rules = await fs.readFile(htaccess, 'utf8').catch(() => null)
  if (rules !== null) {
    const host = /https:\/\/[a-z0-9-]+\.goatcounter\.com/gi
    if (!host.test(rules)) throw new Error('prerender: no GoatCounter address found in the Content-Security-Policy of dist/.htaccess')
    // With counting off the address stays allowed: harmless, and the policy keeps its shape.
    if (valid) await fs.writeFile(htaccess, rules.replace(host, `https://${code}.goatcounter.com`))
  }
}

function headFor(pathname, meta) {
  const title = esc(fullTitle(meta))
  const description = esc(meta.description)
  const url = canonicalUrl(pathname)
  const image = ogImageUrl(meta)
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<meta name="robots" content="${meta.noindex ? 'noindex, follow' : 'index, follow'}" />`,
    ...(meta.noindex ? [] : [`<link rel="canonical" href="${url}" />`]),
    `<meta property="og:type" content="${meta.type ?? 'website'}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
  ]
  if (!meta.noindex) {
    for (const block of structuredData(meta)) {
      tags.push(`<script type="application/ld+json">${JSON.stringify(block).replace(/</g, '\\u003c')}</script>`)
    }
  }
  return tags.join('\n    ')
}

async function writePage(pathname, file) {
  const meta = getPageMeta(pathname)
  const html = template
    .replace(SEO_BLOCK, headFor(pathname, meta))
    .replace('</head>', `${pageLinks(pathname)}</head>`)
    .replace(ROOT_DIV, `<div id="root">${render(pathname)}</div>`)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, html)
  console.log(`prerendered ${pathname.padEnd(48)} → ${path.relative(root, file)}`)
}

for (const pathname of PRERENDER_ROUTES) {
  const file = pathname === '/' ? path.join(dist, 'index.html') : path.join(dist, pathname.slice(1), 'index.html')
  await writePage(pathname, file)
}
// Any unknown path renders the not-found page, so the browser hydrates it cleanly.
await writePage('/__not-found__', path.join(dist, '404.html'))

const today = new Date().toISOString().slice(0, 10)
const urls = SITEMAP_ROUTES.map((p) => `  <url><loc>${canonicalUrl(p)}</loc><lastmod>${lastModified(p, today)}</lastmod></url>`).join('\n')
await fs.writeFile(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`)
// Search engines and AI assistants are all welcome; named so their owners see it explicitly.
const crawlers = ['Googlebot', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended']
await fs.writeFile(
  path.join(dist, 'robots.txt'),
  settings.seo.allowIndexing ? `User-agent: *\nAllow: /\n\n${crawlers.map((c) => `User-agent: ${c}\nAllow: /`).join('\n\n')}\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n',
)
// A plain summary of the site for AI assistants (llmstxt.org).
await fs.writeFile(path.join(dist, 'llms.txt'), llmsTxt())
// The manifest was only for the links above; it is not part of the website.
await fs.rm(path.join(dist, '.vite'), { recursive: true, force: true })
console.log(`sitemap.xml: ${SITEMAP_ROUTES.length} URLs on ${SITE_URL}`)
