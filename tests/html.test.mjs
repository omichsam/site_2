// The built pages as files: what search engines and visitors get before any script runs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { builtPages, dist, fileFor } from './site.mjs'

const pages = builtPages()
const read = (p) => readFileSync(fileFor(p), 'utf8')

test('the build has its pages', () => assert.ok(pages.length > 10, `only ${pages.length} pages`))

test('every page has a title, a description and its own canonical address', () => {
  const titles = new Map()
  for (const p of pages) {
    const html = read(p)
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
    assert.ok(title, `${p}: no title`)
    assert.ok(!titles.has(title), `${p}: same title as ${titles.get(title)}`)
    titles.set(title, p)
    assert.match(html, /<meta name="description" content="[^"]{20,}"/, `${p}: no description`)
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1]
    assert.ok(canonical, `${p}: no canonical address`)
    // The site may be built for a subfolder's address (VITE_SITE_URL), so only the end is compared.
    assert.ok(new URL(canonical).pathname.endsWith(p), `${p}: canonical is ${canonical}`)
  }
})

test('the structured data on every page is valid JSON', () => {
  for (const p of pages) {
    for (const [, json] of read(p).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      assert.doesNotThrow(() => JSON.parse(json), `${p}: structured data`)
    }
  }
})

test('every link, script, style and picture on the site leads somewhere', () => {
  const broken = new Set()
  for (const p of [...pages, '/404.html']) {
    const html = read(p).replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
    const refs = [...html.matchAll(/\s(?:href|src)="(\/(?!\/)[^"]*)"/g)].map((m) => m[1])
    for (const [, set] of html.matchAll(/\ssrcset="([^"]+)"/gi)) refs.push(...set.split(',').map((s) => s.trim().split(/\s+/)[0]))
    for (const ref of refs) {
      const url = new URL(ref.replace(/&amp;/g, '&'), 'http://site')
      const file = fileFor(url.pathname)
      if (!file) { broken.add(`${p} → ${ref}`); continue }
      const id = decodeURIComponent(url.hash.slice(1))
      if (id && file.endsWith('.html') && !readFileSync(file, 'utf8').includes(`id="${id}"`)) broken.add(`${p} → ${ref} (no such place on the page)`)
    }
  }
  assert.ok(!broken.size, `${broken.size} broken:\n${[...broken].join('\n')}`)
})

test('the not-found page asks search engines to stay away and names no address of its own', () => {
  const html = read('/404.html')
  assert.match(html, /<meta name="robots" content="noindex/)
  assert.doesNotMatch(html, /rel="canonical"/)
})

test('.htaccess: hashed files are kept a year, pictures a week, pages are checked every time', () => {
  const rules = readFileSync(join(dist, '.htaccess'), 'utf8')
  const blocks = [...rules.matchAll(/<If "%\{REQUEST_URI\} (=~|!~) m#([^"]+?)#">\s*Header set Cache-Control "([^"]+)"/g)]
  const cacheFor = (uri) => {
    const hits = blocks.filter(([, op, re]) => (op === '=~') === new RegExp(re).test(uri)).map((m) => m[3])
    assert.equal(hits.length, 1, `${uri}: ${hits.length} cache rules apply`)
    return hits[0]
  }
  assert.match(cacheFor('/assets/index-abc123.js'), /max-age=31536000, immutable/)
  for (const uri of ['/images/opt/boardroom-960.webp', '/images/boardroom.jpg', '/media/a1.jpg']) assert.match(cacheFor(uri), /max-age=604800/)
  for (const uri of ['/', '/about/', '/sitemap.xml', '/favicon.ico', '/images-of-us/', '/og/home.jpg']) assert.equal(cacheFor(uri), 'no-cache')
})
