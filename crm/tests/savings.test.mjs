// Website → Savings calculator: the figures behind the home page's cost comparison.
// The checks run on their own; the editing rules use the local dev server (`npm run dev`).
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { call, cannotRun, cleanup, db, q, sessions } from './helpers.mjs'
import { savingsProblem } from '../src/savings-rules.ts'

const BUILT_IN = JSON.parse(readFileSync(new URL('../src/site-defaults.json', import.meta.url), 'utf8')).docs.savings
const fresh = () => structuredClone(BUILT_IN)
const with_ = (fn) => { const v = fresh(); fn(v); return v }

test('the built-in calculator passes its own checks', () => {
  assert.equal(savingsProblem(fresh()), null)
})

test('headings, buttons and field labels can’t be emptied: they name something on the page', () => {
  assert.match(savingsProblem(with_((v) => { v.text.qualityTitle = '' })), /quality heading can’t be empty/)
  assert.match(savingsProblem(with_((v) => { v.text.cta = '   ' })), /button text can’t be empty/)
  // Small print may be left out.
  assert.equal(savingsProblem(with_((v) => { v.text.disclaimer = '' })), null)
})

test('figures out of range, or not numbers, are refused with the field named', () => {
  assert.match(savingsProblem(with_((v) => { v.kenya.serviceFeePercent = 250 })), /service fee .* between 0 and 200/)
  assert.match(savingsProblem(with_((v) => { v.markets[1].perUsd = null })), /Canada: the exchange rate .* enter a number/)
  assert.match(savingsProblem(with_((v) => { v.roles[0].kenyaMonthlyUsd = 10 })), /Customer support agent: the Kenya salary .* between 50/)
  assert.match(savingsProblem(with_((v) => { v.team.start = 2.5 })), /whole numbers/)
})

test('currencies must be real three-letter codes, and US dollars have a rate of 1', () => {
  assert.equal(savingsProblem(with_((v) => { v.markets.push({ label: 'Japan', region: 'Asia', currency: 'JPY', perUsd: 150, salaryVsUsPercent: 60, onCostPercent: 15, overheadUsd: 8000 }) })), null)
  assert.match(savingsProblem(with_((v) => { v.markets[2].currency = 'pounds' })), /United Kingdom: the currency/)
  assert.match(savingsProblem(with_((v) => { v.markets[0].perUsd = 1.1 })), /rate per US dollar must be 1/)
})

test('lists keep at least one item, and no name twice', () => {
  assert.match(savingsProblem(with_((v) => { v.roles = [] })), /at least one role/)
  assert.match(savingsProblem(with_((v) => { v.markets = [] })), /at least one country/)
  assert.match(savingsProblem(with_((v) => { v.roles.push({ ...v.roles[0], label: 'data ANALYST' }) })), /twice/)
  assert.match(savingsProblem(with_((v) => { v.markets[3].label = '  ' })), /Country 4: the name can’t be empty/)
})

const why = await cannotRun()
const ID = 9103
const DOC = 'savings'
const sha = (t) => createHash('sha256').update(t).digest('hex')

describe('savings calculator: who may change what', { skip: why || false }, () => {
  let admin, editor, keptDoc
  before(() => {
    admin = sessions().staff
    // The built-in Staff role has website.edit, not website.developer.
    db(`DELETE FROM users WHERE id = ${ID}; INSERT INTO users (id, email, name, role) VALUES (${ID}, 'test-savings-editor@example.invalid', 'Savings Editor Test', 'staff')`)
    const t = randomBytes(32).toString('hex')
    db(`INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip) VALUES ('${sha(t)}', ${ID}, '${new Date(Date.now() + 3600e3).toISOString()}', 'test', '127.0.0.1')`)
    editor = { ...admin, cookie: `crm_session=${t}` }
    keptDoc = db(`SELECT * FROM content_docs WHERE key = ${q(DOC)}`)[0] ?? null
  })
  after(() => {
    db(`DELETE FROM content_docs WHERE key = ${q(DOC)}`)
    if (keptDoc) db(`INSERT INTO content_docs (${Object.keys(keptDoc).join(', ')}) VALUES (${Object.values(keptDoc).map(q).join(', ')})`)
    db(`DELETE FROM content_revisions WHERE key = ${q(DOC)} AND author IN ('Savings Editor Test', 'Test Admin') AND created_at > ${q(new Date(Date.now() - 3600e3).toISOString())};
        DELETE FROM sessions WHERE user_id = ${ID}; DELETE FROM users WHERE id = ${ID}`)
    cleanup()
  })

  test('word limits cover the wording only, not the countries and roles', async () => {
    const [status, doc] = await call(`/api/cms/doc/${DOC}`, editor)
    assert.equal(status, 200)
    assert.ok(doc.limits['text.title'] > 0)
    assert.ok(Object.keys(doc.limits).every((p) => p.startsWith('text.')), 'no limits on figures or list names')
  })

  test('a content editor changes figures, adds and removes countries and roles, and hides the calculator', async () => {
    const [, doc] = await call(`/api/cms/doc/${DOC}`, editor)
    const v = doc.value
    v.show = false
    v.kenya.serviceFeePercent = 18
    v.markets.push({ label: 'Ireland', region: 'Europe', currency: 'EUR', perUsd: 0.92, salaryVsUsPercent: 72, onCostPercent: 11, overheadUsd: 9000 })
    v.roles.splice(1, 1)
    v.text.title = 'What would your team cost in Kenya?'
    const [status, res] = await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v })
    assert.equal(status, 200, res.error)
    const [, back] = await call(`/api/cms/doc/${DOC}`, editor)
    assert.equal(back.value.kenya.serviceFeePercent, 18)
    assert.equal(back.value.markets.at(-1).label, 'Ireland')
    assert.equal(back.value.show, false)
  })

  test('bad figures are refused for everyone, developers included', async () => {
    const [, doc] = await call(`/api/cms/doc/${DOC}`, admin)
    const v = doc.value
    v.markets[0].currency = 'XX'
    const [status, res] = await call(`/api/cms/doc/${DOC}`, admin, 'PUT', { value: v })
    assert.equal(status, 400)
    assert.match(res.error, /currency/)
  })

  test('the wording keeps the usual rules: the button link stays for developers', async () => {
    const [, doc] = await call(`/api/cms/doc/${DOC}`, editor)
    const v = doc.value
    const link = v.text.ctaLink
    v.text.ctaLink = 'https://example.com'
    assert.match((await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v }))[1].error, /only a website developer/)
    v.text.ctaLink = link
    v.text.text = ''
    assert.match((await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v }))[1].error, /can’t be left empty/)
  })
})
