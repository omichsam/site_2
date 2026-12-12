// Billing sums: carry-over when changing plan, the placement fee, and when reminders go out.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { carryOver, placementFee, reminderDue } from '../src/billing-calc.ts'

const prices = { planPrices: { basic: 3000, pro: 6000 } }

test('carry-over: no plan, or one that has ended, starts today with nothing carried', () => {
  assert.deepEqual(carryOver(prices, null, 'pro', '2026-12-12'), { from: '2026-12-12', days: 0 })
  assert.deepEqual(carryOver(prices, { plan: 'basic', plan_until: '2026-12-01' }, 'pro', '2026-12-12'), { from: '2026-12-12', days: 0 })
  assert.deepEqual(carryOver(prices, { plan: 'basic', plan_until: '2026-12-12' }, 'pro', '2026-12-12'), { from: '2026-12-12', days: 0 })
})

test('carry-over: renewing the same plan adds the months after its end date', () => {
  assert.deepEqual(carryOver(prices, { plan: 'pro', plan_until: '2027-01-31' }, 'pro', '2026-12-12'), { from: '2027-01-31', days: 0 })
})

test('carry-over: moving up converts the time left by price', () => {
  // 30 days of basic (3000/month) is worth 15 days of pro (6000/month)
  assert.deepEqual(carryOver(prices, { plan: 'basic', plan_until: '2027-01-11' }, 'pro', '2026-12-12'), { from: '2026-12-12', days: 15 })
})

test('carry-over: moving down gives more days', () => {
  assert.deepEqual(carryOver(prices, { plan: 'pro', plan_until: '2027-01-11' }, 'basic', '2026-12-12'), { from: '2026-12-12', days: 60 })
})

test('carry-over: a plan without a price carries nothing', () => {
  assert.equal(carryOver(prices, { plan: 'free', plan_until: '2027-01-11' }, 'pro', '2026-12-12').days, 0)
})

const pct = (value, placementMin = 0) => ({ placementFee: { kind: 'percent', value }, placementMin })

test('placement fee: from the offer salary, by its period', () => {
  assert.deepEqual(placementFee(pct(15), { salary: 100000, period: 'month' }), { fee: 180000, basis: 'offer' })
  assert.deepEqual(placementFee(pct(10), { salary: 1200000, period: 'year' }), { fee: 120000, basis: 'offer' })
  assert.deepEqual(placementFee(pct(10), { salary: 1000, period: 'hour' }), { fee: 208000, basis: 'offer' })
})

test('placement fee: falls back to the middle of the vacancy range', () => {
  assert.deepEqual(placementFee(pct(15), { salary: null, period: null, job_min: 80000, job_max: 120000, job_period: 'month' }), { fee: 180000, basis: 'vacancy' })
  assert.deepEqual(placementFee(pct(15), { salary: null, period: null, job_min: 100000, job_max: null, job_period: 'month' }), { fee: 180000, basis: 'vacancy' })
})

test('placement fee: nothing to go on gives none, or the minimum', () => {
  assert.deepEqual(placementFee(pct(15), { salary: null, period: null }), { fee: 0, basis: 'none' })
  assert.deepEqual(placementFee(pct(15, 50000), { salary: null, period: null }), { fee: 50000, basis: 'fixed' })
})

test('placement fee: the minimum lifts a small fee but keeps its basis', () => {
  assert.deepEqual(placementFee(pct(10, 50000), { salary: 20000, period: 'month' }), { fee: 50000, basis: 'offer' })
})

test('placement fee: a fixed fee ignores the salary', () => {
  assert.deepEqual(placementFee({ placementFee: { kind: 'fixed', value: 75000 }, placementMin: 0 }, { salary: 500000, period: 'month' }), { fee: 75000, basis: 'fixed' })
})

test('reminders: 3 days before, on the day, then 7, 14, 30 days after and every 30 days', () => {
  const due = '2026-12-12'
  const sentOn = []
  for (let d = -10; d <= 100; d++) {
    const today = new Date(Date.parse(`${due}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10)
    if (reminderDue(due, today).send) sentOn.push(d)
  }
  assert.deepEqual(sentOn, [-3, 0, 7, 14, 30, 60, 90])
  assert.equal(reminderDue(due, '2026-12-09').days, 3)
  assert.equal(reminderDue(due, '2026-12-19').days, -7)
})
