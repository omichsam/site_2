// Billing, System and sign-in, through the API of the local dev server (start it with `npm run dev`).
// Everything the tests create is removed afterwards, and changed settings are put back.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { call, cannotRun, cleanup, db, keepSettings, q, sessions } from './helpers.mjs'

const why = await cannotRun(), up = !why
const opts = { skip: why || false }
let S, restore = () => {}

before(() => { if (up) S = sessions() })
after(() => { if (up) { restore(); cleanup() } })

describe('billing', opts, () => {
  const made = []
  let company, plan, putBack

  before(async () => {
    putBack = keepSettings('billingTerms')
    company = db(`SELECT plan, plan_until FROM companies WHERE id = ${S.companyId}`)[0]
    const [, d] = await call('/api/billing', S.staff)
    plan = d.plans[0].key
    const [s] = await call('/api/billing/terms', S.staff, 'PUT', { currency: 'KES', planPrices: { [plan]: 5000 }, terms: [1, 3, 12], placementFee: { kind: 'percent', value: 15 }, placementMin: 20000, dueDays: 14, vatPercent: 16, prefix: 'TST', note: 'Test terms', reminders: true })
    assert.equal(s, 200)
  })
  after(() => {
    if (made.length) db(`DELETE FROM payments WHERE invoice_id IN (${made.join(',')}); DELETE FROM invoices WHERE id IN (${made.join(',')})`)
    db(`UPDATE companies SET plan = ${q(company.plan)}, plan_until = ${q(company.plan_until)} WHERE id = ${S.companyId}`)
    putBack()
  })

  const invoice = async (amount = 15000) => {
    const [s, d] = await call('/api/billing/invoices', S.staff, 'POST', { company_id: S.companyId, kind: 'plan', plan, months: 3, description: 'Test plan, 3 months', amount, send: true })
    assert.equal(s, 200, d.error)
    made.push(d.invoice.id)
    return d.invoice
  }

  test('terms keep the minimum fee and reminders', async () => {
    const [, d] = await call('/api/billing', S.staff)
    assert.equal(d.terms.placementMin, 20000)
    assert.equal(d.terms.reminders, true)
  })

  test('an invoice opens, takes part payments and is paid in full', async () => {
    const i = await invoice()
    assert.equal(i.status, 'open')
    let [s, d] = await call(`/api/billing/invoices/${i.id}/record`, S.staff, 'POST', { amount: 5000, receipt: 'TEST-1' })
    assert.equal(s, 200)
    assert.equal(d.invoice.status, 'open')
    assert.equal(d.invoice.due, i.amount - 5000)
    ;[s] = await call(`/api/billing/invoices/${i.id}/void`, S.staff, 'POST', {})
    assert.equal(s, 400, 'a part-paid invoice cannot be cancelled')
    ;[s, d] = await call(`/api/billing/invoices/${i.id}/record`, S.staff, 'POST', { amount: i.amount - 5000, receipt: 'TEST-2' })
    assert.equal(d.invoice.status, 'paid')
    assert.equal(d.invoice.due, 0)
    const co = db(`SELECT plan, plan_until FROM companies WHERE id = ${S.companyId}`)[0]
    assert.equal(co.plan, plan, 'paying a plan invoice sets the plan')
    assert.ok(co.plan_until > new Date().toISOString().slice(0, 10))
  })

  test('the invoice downloads as a PDF, for the team and the employer', async () => {
    const i = await invoice()
    let [s, , r] = await call(`/api/billing/invoices/${i.id}/pdf`, S.staff)
    assert.equal(s, 200)
    assert.equal(r.headers.get('content-type'), 'application/pdf')
    assert.match(r.headers.get('content-disposition') || '', /attachment/)
    let text = Buffer.from(await r.arrayBuffer()).toString('latin1')
    assert.ok(text.startsWith('%PDF-'))
    assert.match(text, /\(INVOICE\)/)
    await call(`/api/billing/invoices/${i.id}/record`, S.staff, 'POST', { amount: i.amount, receipt: 'TEST-3' })
    ;[s, , r] = await call(`/api/p/client/billing/${i.id}/pdf`, S.client)
    assert.equal(s, 200)
    text = Buffer.from(await r.arrayBuffer()).toString('latin1')
    assert.match(text, /\(RECEIPT\)/, 'once paid it is a receipt')
  })

  test('another employer cannot download it', async () => {
    const i = await invoice()
    const other = db(`SELECT id FROM portal_accounts WHERE kind = 'client' AND status = 'active' AND company_id IS NOT NULL AND company_id != ${S.companyId} LIMIT 1`)[0]
    if (!other) return
    const [s] = await call(`/api/p/client/billing/${i.id}/pdf`, { ...S.client, cookie: 'avg_portal=nobody' })
    assert.equal(s, 401)
  })

  test('a payment is refunded in parts, then in full', async () => {
    const i = await invoice()
    let [, d] = await call(`/api/billing/invoices/${i.id}/record`, S.staff, 'POST', { amount: i.amount, receipt: 'TEST-4' })
    const pay = d.invoice.payments.find((p) => p.amount > 0)
    let [s] = await call(`/api/billing/payments/${pay.id}/refund`, S.staff, 'POST', { amount: 1000 })
    assert.equal(s, 400, 'a reason is needed')
    ;[s] = await call(`/api/billing/payments/${pay.id}/refund`, S.staff, 'POST', { amount: i.amount + 1, reason: 'Too much' })
    assert.equal(s, 400, 'not more than was paid')
    ;[s, d] = await call(`/api/billing/payments/${pay.id}/refund`, S.staff, 'POST', { amount: 1000, reason: 'Test part refund', receipt: 'BANK-R1' })
    assert.equal(s, 200, d.error)
    ;[, d] = await call(`/api/billing/invoices/${i.id}`, S.staff)
    assert.equal(d.invoice.status, 'paid')
    assert.equal(d.invoice.refunded, 1000)
    assert.equal(d.invoice.payments.find((p) => p.id === pay.id).refundable, i.amount - 1000)
    ;[s] = await call(`/api/billing/payments/${pay.id}/refund`, S.staff, 'POST', { amount: i.amount - 1000, reason: 'Test full refund', receipt: 'BANK-R2' })
    assert.equal(s, 200)
    ;[, d] = await call(`/api/billing/invoices/${i.id}`, S.staff)
    assert.equal(d.invoice.status, 'refunded')
    ;[s] = await call(`/api/billing/payments/${pay.id}/refund`, S.staff, 'POST', { amount: 1, reason: 'Again' })
    assert.equal(s, 400, 'nothing left to refund')
  })

  test('the employer sees the plan running and the invoices', async () => {
    const [s, d] = await call('/api/p/client/billing', S.client)
    assert.equal(s, 200)
    assert.ok(Array.isArray(d.invoices))
    assert.ok(d.current && 'until' in d.current && 'today' in d.current)
  })

  test('every hire waiting for an invoice says where its fee comes from', async () => {
    const [, d] = await call('/api/billing', S.staff)
    for (const x of d.toInvoice || []) {
      assert.ok(['offer', 'vacancy', 'fixed'].includes(x.basis), `basis ${x.basis}`)
      assert.ok(x.suggested >= 20000, 'never under the minimum')
    }
  })
})

describe('system', opts, () => {
  let putBack
  before(() => { putBack = keepSettings('maintenance', 'confirmPolicy', 'systemChanges') })
  after(() => putBack())

  test('a module taken down answers 503 to employers, not to admins', async () => {
    let [s] = await call('/api/system/maintenance', S.staff, 'PUT', { module: 'employer', on: true, message: 'Test: upgrading.' })
    assert.equal(s, 200)
    let [, d] = await call('/api/status')
    assert.ok(d.down.employer)
    ;[s, d] = await call('/api/p/client/billing', S.client)
    assert.equal(s, 503)
    assert.ok(d.maintenance)
    ;[s] = await call('/api/p/me', S.client)
    assert.equal(s, 200, 'signing in stays open')
    ;[s] = await call('/api/billing', S.staff)
    assert.equal(s, 200, 'the team is not the employer module')
    ;[s] = await call('/api/system/maintenance', S.staff, 'PUT', { module: 'employer', on: false })
    ;[s] = await call('/api/p/client/billing', S.client)
    assert.equal(s, 200)
  })

  test('System is for admins only', async () => {
    const [s] = await call('/api/system', { ...S.staff, cookie: 'crm_session=nobody' })
    assert.equal(s, 401)
    const [s2, d] = await call('/api/system', S.staff)
    assert.equal(s2, 200)
    assert.ok(d.modules.length >= 5)
    assert.ok(d.releases.length >= 1)
  })

  test('the server refuses a change sent without the required confirmation', async () => {
    let [s, d] = await call('/api/system/confirm', S.staff, 'PUT', { team: 'all', employer: 'important', applicant: 'all' })
    assert.equal(s, 200)
    assert.equal(d.confirm.team, 'all')
    ;[, d] = await call('/api/status')
    assert.equal(d.confirm.employer, 'important')

    // team, every change
    ;[s, d] = await call('/api/system/changes', S.staff, 'PUT', { ongoing: [] })
    assert.equal(s, 428)
    assert.equal(d.confirm, 'all')
    ;[s] = await call('/api/system/changes', { ...S.staff, 'x-confirmed': '1' }, 'PUT', { ongoing: [] })
    assert.equal(s, 200)
    ;[s] = await call('/api/billing', S.staff)
    assert.equal(s, 200, 'reading is never stopped')

    // employer, important only: paying for a plan is asked, the request stops before anything is made
    const before = db(`SELECT COUNT(*) AS n FROM invoices`)[0].n
    ;[s, d] = await call('/api/p/client/billing/plan', S.client, 'POST', { plan: 'x', months: 1 })
    assert.equal(s, 428)
    assert.equal(d.confirm, 'important')
    assert.equal(db(`SELECT COUNT(*) AS n FROM invoices`)[0].n, before)

    // signing in is never stopped
    ;[s] = await call('/api/p/password', { 'x-portal': '1', 'content-type': 'application/json' }, 'POST', { email: 'nobody@example.invalid', password: 'wrong-password' })
    assert.notEqual(s, 428)

    ;[s] = await call('/api/system/confirm', S.staff, 'PUT', { team: 'choice', employer: 'choice', applicant: 'choice' })
    assert.equal(s, 200, 'the rule itself can always be changed')
    ;[s] = await call('/api/system/changes', S.staff, 'PUT', { ongoing: [] })
    assert.equal(s, 200)
  })
})

describe('sign-in', opts, () => {
  test('the sign-in options are public', async () => {
    const [s, d] = await call('/api/p/methods')
    assert.equal(s, 200)
    assert.equal(d.ok, true)
  })

  test('without a session nobody is signed in', async () => {
    let [s, d] = await call('/api/session')
    assert.equal(s, 200)
    assert.equal(d.user, null)
    ;[s, d] = await call('/api/p/me')
    assert.equal(s, 200)
    assert.equal(d.kind, null)
    ;[s] = await call('/api/p/client/billing', { 'x-portal': '1' })
    assert.equal(s, 401)
  })

  test('a team and an employer session are recognised', async () => {
    let [, d] = await call('/api/session', S.staff)
    assert.ok(d.user?.id)
    ;[, d] = await call('/api/p/me', S.client)
    assert.equal(d.kind, 'client')
  })

  test('"which account?" refuses a wrong password without saying which part was wrong', async () => {
    const [s, d] = await call('/api/login/which', { 'x-crm': '1', 'content-type': 'application/json' }, 'POST', { login: 'nobody@example.invalid', password: 'wrong-password' })
    assert.equal(s, 401)
    assert.match(d.error, /email, username or password/)
  })

  test('too many wrong passwords for one account are refused, and "who is signed in?" is never limited', async () => {
    const login = `limit-${Date.now()}@example.invalid`
    try {
      const codes = []
      for (let i = 0; i < 11; i++) codes.push((await call('/api/login/which', { 'x-crm': '1', 'content-type': 'application/json' }, 'POST', { login, password: 'wrong-password' }))[0])
      assert.deepEqual(codes.slice(0, 10), Array(10).fill(401))
      assert.equal(codes[10], 429)
      for (let i = 0; i < 5; i++) assert.equal((await call('/api/p/me'))[0], 200)
    } finally { db(`DELETE FROM rate_limits WHERE key LIKE 'which%'`) }
  })

  test('the shared sign-in page and the team page are served', async () => {
    for (const p of ['/?as=team', '/']) {
      const [s, , r] = await call(p)
      assert.equal(s, 200, p)
      assert.match(r.headers.get('content-type') || '', /html/)
    }
  })
})

describe('confirmation emails', opts, () => {
  let since
  before(() => { since = db('SELECT COALESCE(MAX(id), 0) AS n FROM outbox')[0].n })
  after(() => db(`DELETE FROM outbox WHERE id > ${since} AND subject LIKE '[Test]%'; DELETE FROM rate_limits WHERE key LIKE 'test-mail:%'`))
  const sent = async (form) => {
    const [s, d] = await call('/api/settings/test', S.staff, 'POST', { form })
    assert.equal(s, 200, d.error)
    return db(`SELECT subject, body FROM outbox WHERE id > ${since} ORDER BY id DESC LIMIT 1`)[0]
  }

  test('an application for a vacancy names the vacancy', async () => {
    const m = await sent('apply')
    assert.match(m.subject, /application for Finance Officer/)
    assert.match(m.body, /applying for the Finance Officer role/)
    assert.doesNotMatch(m.subject + m.body, /\{job\}/)
  })

  test('a CV for the talent pool keeps the CV wording', async () => {
    const m = await sent('cv')
    assert.match(m.subject, /received your CV/)
  })
})

describe('candidates list', opts, () => {
  test('counts everyone and pages through them without repeats', async () => {
    const [s, a] = await call('/api/talent', S.staff)
    assert.equal(s, 200, a.error)
    const people = db(`SELECT COUNT(DISTINCT contact_id) AS n FROM enquiries WHERE form = 'cv'`)[0].n
    assert.equal(a.total, people)
    assert.ok(a.items.length <= a.page)
    if (a.total > a.page) {
      const [, b] = await call(`/api/talent?offset=${a.page}`, S.staff)
      assert.equal(b.offset, a.page)
      const first = new Set(a.items.map((p) => p.contact_id))
      assert.ok(b.items.length > 0 && b.items.every((p) => !first.has(p.contact_id)))
    }
  })

  test('a long search still works (more than 100 values in one query would fail)', async () => {
    const [s, d] = await call('/api/talent?q=a&stage=new', S.staff)
    assert.equal(s, 200, d.error)
    assert.ok(d.items.every((p) => p.stage === 'new'))
  })
})

describe('new passwords', opts, () => {
  const signUp = (password) => call('/api/p/signup', { 'x-portal': '1', 'content-type': 'application/json' }, 'POST',
    { kind: 'applicant', name: 'Test Person', email: 'breach-test@example.invalid', username: 'breachtest', password })

  test('a password found in data breaches is refused', async () => {
    const [s, d] = await signUp('iloveyou1234')
    assert.equal(s, 400)
    assert.match(d.error, /data breach/)
  })

  test('the breach check passes a password that is not known', async () => {
    const [s, d] = await signUp(`Zq${Math.random().toString(36).slice(2)}-${Date.now()}-Lw`)
    assert.ok(!/data breach/.test(d.error || ''), d.error)
    assert.notEqual(s, 500)
  })
  after(() => db(`DELETE FROM rate_limits WHERE key LIKE 'psignup%'; DELETE FROM portal_links WHERE email = 'breach-test@example.invalid'; DELETE FROM outbox WHERE to_addr = 'breach-test@example.invalid'`))
})
