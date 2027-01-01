// The employer rules: the standard for everyone, a company's own values on top, and what that hides.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { companyPolicy, employerPolicy, hiddenSettings, ownRules, ruleAccepts, RULES, ruleValue } from '../src/employer-rules.ts'

const own = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { v, by: 'Jane', at: '2026-12-31T00:00:00Z' }])))
/** Every setting in the policy, as "ai.tasks.screen". */
const leaves = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? leaves(v, `${at}${k}.`) : [`${at}${k}`]))

test('every setting has exactly one rule, and each standard value is one the rule offers', () => {
  const p = employerPolicy({})
  assert.deepEqual(RULES.map((r) => r.key).sort(), leaves(p).sort())
  for (const r of RULES) assert.ok(ruleAccepts(r, ruleValue(p, r.key)), r.key)
})

test('a company follows the standard until it has a value of its own, which then wins either way', () => {
  assert.equal(companyPolicy({ messages: { on: false } }, null).messages.on, false)
  assert.equal(companyPolicy({ messages: { on: false } }, own({ 'messages.on': true })).messages.on, true)
  const p = companyPolicy({}, own({ 'messages.on': false, 'ai.tasks.screen': 'off', 'ai.dailyLimit': 20 }))
  assert.equal(p.messages.on, false)
  assert.equal(p.ai.tasks.screen, 'off')
  assert.equal(p.ai.tasks.reply, 'approve')
  assert.equal(p.ai.dailyLimit, 20)
  // One company's values never reach the next.
  assert.equal(companyPolicy({}, null).messages.on, true)
  assert.equal(companyPolicy({}, null).ai.tasks.screen, 'approve')
})

test('unusable saved values are left out', () => {
  for (const bad of ['', 'not json', '[]', 'null', '5', '{"messages.on":null}', own({ 'messages.on': 'yes' }), own({ 'ai.dailyLimit': 9999 }), own({ '__proto__.x': true, 'gone.rule': true })]) {
    assert.deepEqual(ownRules(bad), {}, bad)
    assert.deepEqual(companyPolicy({}, bad), employerPolicy({}), bad)
  }
})

test('what is switched off leaves the employer’s Settings menu', () => {
  const hidden = (o) => hiddenSettings(companyPolicy({}, own(o)))
  // As first set up, phone alerts are off.
  assert.deepEqual(hidden({}), ['notifications/phone'])
  assert.deepEqual(hidden({ 'phone.on': true }), [])
  assert.deepEqual(hidden({ 'phone.on': true, 'phone.whatsapp': false, 'phone.sms': false }), ['notifications/phone'])
  assert.deepEqual(hidden({ 'phone.on': true, 'ai.on': false, 'previews.offers': false }), ['ai', 'offers'])
  assert.ok(hidden({ 'summary.on': false, 'quiet.ownHours': false }).includes('notifications'), 'no tab left: the section goes too')
  assert.ok(!hidden({ 'quiet.on': true, 'quiet.ownHours': false }).includes('notifications/quiet'), 'hours our team set still show')
})

// These settings were out of reach once: the group asked for a permission called "admin", which doesn't exist.
test('admins can open the employer settings group; others can’t', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8')
  const groups = app.match(/const SETTINGS_GROUPS = (\[[\s\S]*?\r?\n\])/)[1]
  const canGroup = app.match(/const canGroup = (.+)/)[1]
  const open = (state) => new Function('state', 'can', `return ${groups}.filter(${canGroup}).map((g) => g[0])`)(state, (p) => state.user.permissions.includes(p))
  assert.ok(open({ user: { role: 'admin', permissions: ['settings.manage'] } }).includes('portals'))
  assert.ok(!open({ user: { role: 'staff', permissions: ['settings.manage'] } }).includes('portals'))
})
