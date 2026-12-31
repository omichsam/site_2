// The employer control centre: one company's own rules on top of the standard, and who changed what.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { call, cannotRun, cleanup, db, keepSettings, q, sessions } from './helpers.mjs'

const skip = await cannotRun()

describe('employer control centre', { skip: skip || false }, () => {
  let s, was, restore, base
  before(() => {
    s = sessions()
    base = `/api/clients/company/${s.companyId}`
    was = db(`SELECT portal_policy, portal_changes, portal_settings FROM companies WHERE id = ${s.companyId}`)[0]
    restore = keepSettings('employerPortal')
    db(`UPDATE companies SET portal_policy = NULL, portal_changes = NULL WHERE id = ${s.companyId}`)
  })
  after(() => {
    if (!s) return
    restore()
    db(`UPDATE companies SET portal_policy = ${q(was.portal_policy)}, portal_changes = ${q(was.portal_changes)}, portal_settings = ${q(was.portal_settings)} WHERE id = ${s.companyId}`)
    cleanup()
  })
  const rule = (key, value) => call(`${base}/rules`, s.staff, 'PUT', { key, value })
  const standard = async (change) => {
    const [, d] = await call('/api/clients/employer-features', s.staff)
    change(d.policy)
    const [st, r] = await call('/api/clients/employer-features', s.staff, 'PUT', { policy: d.policy })
    assert.equal(st, 200)
    return r
  }
  const portal = async () => (await call('/api/p/client', s.client))[1]

  test('a company’s own value reaches its portal, and the server acts on it', async () => {
    await standard((p) => { p.ai.on = true; p.ai.readAdverts = true; p.phone.on = false; p.previews.offers = true })
    const [st, r] = await rule('ai.on', false)
    assert.equal(st, 200)
    const saved = r.rules.find((x) => x.key === 'ai.on')
    assert.equal(saved.standard, true)
    assert.equal(saved.own.v, false)
    assert.equal(saved.own.by, 'Test Admin')
    assert.ok(Date.now() - Date.parse(saved.own.at) < 60_000)
    assert.ok(r.hidden.includes('ai'))
    const d = await portal()
    assert.equal(d.policy.ai.on, false)
    assert.deepEqual(d.hiddenSettings, ['notifications/phone', 'ai'])
    const [blocked] = await call('/api/p/client/jobs/extract', s.client, 'POST', { text: 'Finance Officer, Nairobi' })
    assert.equal(blocked, 403)
  })

  test('two rules changed at once are both kept', async () => {
    const both = await Promise.all([rule('previews.offers', false), rule('ai.dailyLimit', 20)])
    assert.deepEqual(both.map(([st]) => st), [200, 200])
    const [, d] = await call(`${base}/settings`, s.staff)
    assert.deepEqual(d.rules.filter((r) => r.own).map((r) => r.key).sort(), ['ai.dailyLimit', 'ai.on', 'previews.offers'])
  })

  test('the standard doesn’t touch a company’s own value, and says which companies have one', async () => {
    const r = await standard((p) => { p.ai.on = false; p.messages.on = false })
    assert.ok(r.own.find((c) => c.id === s.companyId)?.rules.includes('ai.on'))
    await rule('ai.on', true)
    const d = await portal()
    assert.equal(d.policy.ai.on, true, 'its own value wins over the standard')
    assert.equal(d.policy.messages.on, false, 'without one, the standard applies')
  })

  test('back to the standard', async () => {
    for (const k of ['ai.on', 'ai.dailyLimit', 'previews.offers']) assert.equal((await rule(k, null))[0], 200)
    const [, d] = await call(`${base}/settings`, s.staff)
    assert.deepEqual(d.rules.filter((r) => r.own), [])
    assert.equal(db(`SELECT portal_policy FROM companies WHERE id = ${s.companyId}`)[0].portal_policy, null)
    assert.equal((await portal()).policy.ai.on, false)
  })

  test('unknown rules, wrong values and people without access are refused', async () => {
    assert.equal((await rule('ai.nothing', true))[0], 400)
    assert.equal((await rule('messages.on', 'yes'))[0], 400)
    assert.equal((await rule('ai.dailyLimit', 9999))[0], 400)
    assert.equal((await call(`${base}/rules`, s.staff, 'PUT', { key: 'messages.on' }))[0], 400)
    assert.equal((await call('/api/clients/company/99999999/rules', s.staff, 'PUT', { key: 'messages.on', value: true }))[0], 404)
    // An employer's sign-in is not a team sign-in.
    assert.equal((await call(`${base}/rules`, { ...s.client, 'x-crm': '1' }, 'PUT', { key: 'messages.on', value: true }))[0], 401)
  })

  test('company details say who changed them last: our team or the employer', async () => {
    const [st, d] = await call(`${base}/settings`, s.staff, 'PUT', { about: `About ${Date.now()}`, website: '', signature: `Sig ${Date.now()}` })
    assert.equal(st, 200)
    assert.equal(d.changes.about.by, 'Test Admin')
    assert.equal(d.changes.about.team, true)
    const [own] = await call('/api/p/client/company', s.client, 'POST', { signature: `Theirs ${Date.now()}` })
    assert.equal(own, 200)
    const [, e] = await call(`${base}/settings`, s.staff)
    assert.equal(e.changes.signature.team, false)
    assert.notEqual(e.changes.signature.by, 'Test Admin')
    assert.deepEqual(e.changes.about, d.changes.about, 'what the employer didn’t change keeps its name')
  })
})
