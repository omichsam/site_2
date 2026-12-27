// The built pages in a real browser (Chromium), at desktop and phone size: no script errors, the
// HTML and the script agree, headings in order, and axe-core's WCAG 2 A and AA checks (contrast,
// names, labels…). Only the site itself is reachable: the portal, GoatCounter and the rest are blocked.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chromium } from 'playwright'
import { builtPages, fileFor, serve } from './site.mjs'

const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const SIZES = { desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844 } }
let site, browser
before(async () => { site = await serve(); browser = await chromium.launch() })
after(async () => { await browser?.close(); site?.close() })

async function open(path, viewport = SIZES.desktop) {
  // Reduced motion: sections that fade in are measured at their final colours.
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block' })
  await context.route((url) => url.origin !== site.origin, (route) => route.abort())
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // Blocked addresses and the 404 page's own status are logged by the browser as failed loads.
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|blocked by CORS/.test(m.text())) errors.push(m.text()) })
  await page.goto(site.origin + path, { waitUntil: 'load' })
  // Hydrated: React has attached to the prerendered HTML.
  await page.waitForFunction(() => [...document.querySelectorAll('#root > *')].some((el) => Object.keys(el).some((k) => k.startsWith('__reactFiber'))), null, { timeout: 15000 })
  // Long pages draw their lower sections only as they come near the screen: draw them all, to measure them.
  await page.addStyleTag({ content: '* { content-visibility: visible !important; }' })
  return { page, errors, close: () => context.close() }
}

/** Heading levels as assistive technology sees them: visible ones, in order. */
const outline = (page) => page.evaluate(() => [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
  .filter((h) => h.checkVisibility({ visibilityProperty: true })).map((h) => [Number(h.tagName[1]), h.textContent.trim().slice(0, 50)]))

function checkOutline(headings) {
  const problems = []
  const h1 = headings.filter(([l]) => l === 1).length
  if (h1 !== 1) problems.push(`${h1} main headings (h1)`)
  headings.forEach(([level, text], i) => {
    const prev = i ? headings[i - 1][0] : 0
    if (level > prev + 1) problems.push(`“${text}” jumps from h${prev} to h${level}`)
  })
  return problems
}

for (const [size, viewport] of Object.entries(SIZES)) {
  test(`${size}: every page works, with headings in order and no accessibility problems`, async () => {
    const problems = []
    const queue = [...builtPages(), '/no-such-page/']
    // Three pages at a time: quicker than one by one, without swamping the computer.
    await Promise.all(Array.from({ length: 3 }, async () => {
      for (let path; (path = queue.shift());) {
        const { page, errors, close } = await open(path, viewport)
        try {
          problems.push(...errors.map((e) => `${path}: ${e.slice(0, 300)}`))
          problems.push(...checkOutline(await outline(page)).map((p) => `${path}: ${p}`))
          const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
          if (wide > 1) problems.push(`${path}: ${wide}px wider than the screen`)
          await page.addScriptTag({ path: axePath })
          const violations = await page.evaluate(async () => {
            const { violations } = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'], resultTypes: ['violations'] })
            return violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')} ${v.id === 'color-contrast' ? `${n.any[0]?.data?.contrastRatio}:1 (${n.any[0]?.data?.fgColor} on ${n.any[0]?.data?.bgColor})` : n.failureSummary?.replace(/\s+/g, ' ').slice(0, 160)}`))
          })
          problems.push(...violations.map((v) => `${path}: ${v}`))
        } finally { await close() }
      }
    }))
    assert.ok(!problems.length, `${problems.length} problems:\n${problems.sort().join('\n')}`)
  })
}

test('the not-found page stays without a canonical address, and the next page gets its own', async () => {
  const home = readFileSync(fileFor('/'), 'utf8').match(/<link rel="canonical" href="([^"]+)"/)[1]
  const { page, close } = await open('/no-such-page/')
  try {
    assert.equal(await page.locator('link[rel=canonical]').count(), 0)
    await page.locator('main a[href="/"], section a[href="/"]').first().click()
    await page.waitForFunction(() => location.pathname === '/' && document.querySelector('link[rel=canonical]'))
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), home)
    assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /^index/)
  } finally { await close() }
})

test('browsing: Insights opens an article with its full text', async () => {
  const { page, errors, close } = await open('/insights/')
  try {
    await page.locator('main a[href^="/insights/"], section a[href^="/insights/"]').first().click()
    await page.waitForFunction(() => /^\/insights\/.+/.test(location.pathname) && document.querySelectorAll('article p').length >= 3)
    assert.deepEqual(errors, [])
  } finally { await close() }
})

test('Contact: the form asks for what is missing instead of sending', async () => {
  const { page, close } = await open('/contact/')
  try {
    const form = page.locator('form').first()
    assert.ok(await form.locator('[required]').count(), 'no required fields')
    await form.locator('button[type=submit]').click()
    assert.ok(await form.evaluate((f) => !!f.querySelector(':invalid, [aria-invalid=true]')), 'nothing marked as missing')
    assert.match(page.url(), /\/contact\/$/)
  } finally { await close() }
})
