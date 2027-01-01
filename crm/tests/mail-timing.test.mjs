// When employer alerts go out: as they happen, in a summary, and never in quiet hours. Times below are
// Nairobi's, written with +03:00. 2027-01-04 is a Monday.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isQuiet, readQuiet, readSummary, sendAt, timingFor } from '../src/mail-timing.ts'

const at = (s) => new Date(`${s}:00+03:00`)
const off = { on: false, from: '19:00', to: '07:00', weekends: true }
const night = { on: true, from: '19:00', to: '07:00', weekends: false }
const t = (o) => ({ freq: 'instant', at: '08:00', interviews: true, quiet: off, ...o })
const due = (timing, since, expected) => assert.equal(sendAt(timing, at(since)).toISOString(), at(expected).toISOString())

test('as it happens: at once, unless it is quiet', () => {
  due(t({}), '2027-01-04T23:30', '2027-01-04T23:30')
  due(t({ quiet: night }), '2027-01-04T18:59', '2027-01-04T18:59')
  due(t({ quiet: night }), '2027-01-04T19:00', '2027-01-05T07:00')
  due(t({ quiet: night }), '2027-01-05T02:15', '2027-01-05T07:00')
  due(t({ quiet: night }), '2027-01-05T07:00', '2027-01-05T07:00')
})

test('quiet hours inside one day, and equal times mean none', () => {
  const noon = { on: true, from: '12:00', to: '14:00', weekends: false }
  assert.equal(isQuiet(noon, at('2027-01-04T11:59')), false)
  assert.equal(isQuiet(noon, at('2027-01-04T12:00')), true)
  assert.equal(isQuiet(noon, at('2027-01-04T14:00')), false)
  assert.equal(isQuiet({ on: true, from: '08:00', to: '08:00', weekends: false }, at('2027-01-04T08:30')), false)
})

test('weekends: from Friday evening to Monday morning', () => {
  const q = { ...night, weekends: true }
  due(t({ quiet: q }), '2027-01-08T20:00', '2027-01-11T07:00')
  due(t({ quiet: q }), '2027-01-09T12:00', '2027-01-11T07:00')
  // Nairobi's day counts, not UTC's: 01:00 on Saturday is still Friday in UTC.
  assert.equal(isQuiet({ on: true, from: '12:00', to: '13:00', weekends: true }, at('2027-01-09T01:00')), true)
  assert.equal(isQuiet({ on: true, from: '12:00', to: '13:00', weekends: true }, at('2027-01-11T01:00')), false)
})

test('once a day: the next time the clock shows it', () => {
  const d = t({ freq: 'daily' })
  due(d, '2027-01-04T07:59', '2027-01-04T08:00')
  due(d, '2027-01-04T08:00', '2027-01-05T08:00')
  due(d, '2027-01-04T22:00', '2027-01-05T08:00')
  due(d, '2026-12-31T22:00', '2027-01-01T08:00')
})

test('once a week: Mondays', () => {
  const w = t({ freq: 'weekly', at: '09:00' })
  due(w, '2027-01-04T08:00', '2027-01-04T09:00')
  due(w, '2027-01-04T09:00', '2027-01-11T09:00')
  due(w, '2027-01-06T10:00', '2027-01-11T09:00')
})

test('a summary that falls in quiet hours comes when they end', () => {
  due(t({ freq: 'daily', at: '06:00', quiet: night }), '2027-01-04T10:00', '2027-01-05T07:00')
  due(t({ freq: 'daily', quiet: { ...night, weekends: true } }), '2027-01-08T10:00', '2027-01-11T07:00')
})

test('a person’s own choice wins only where the team allows it', () => {
  const rules = (o = {}) => ({ summary: { on: true, freq: 'daily', at: '08:00' }, quiet: { ...night, ownHours: true }, ...o })
  const mine = { summary: { freq: 'weekly', at: '10:00', interviews: false }, quiet: off }
  assert.deepEqual(timingFor(rules(), {}), { freq: 'daily', at: '08:00', interviews: true, quiet: night })
  assert.deepEqual(timingFor(rules(), mine), { freq: 'weekly', at: '10:00', interviews: false, quiet: off })
  assert.equal(timingFor(rules({ summary: { on: false, freq: 'daily', at: '08:00' } }), mine).freq, 'instant')
  assert.deepEqual(timingFor(rules({ quiet: { ...night, ownHours: false } }), mine).quiet, night)
})

test('only usable choices are saved', () => {
  assert.deepEqual(readSummary({ freq: 'daily', at: '08:00', extra: 1 }), { freq: 'daily', at: '08:00', interviews: true })
  for (const bad of [null, 'daily', {}, { freq: 'hourly', at: '08:00' }, { freq: 'daily', at: '08:30' }, { freq: 'daily', at: '04:00' }, { freq: 'daily' }]) assert.equal(typeof readSummary(bad), 'string', JSON.stringify(bad))
  assert.deepEqual(readQuiet({ on: true, from: '19:00', to: '07:00' }), { on: true, from: '19:00', to: '07:00', weekends: false })
  for (const bad of [null, {}, { on: true, from: '19:00', to: '24:00' }, { on: true, from: 19, to: '07:00' }, { on: true, from: '08:00', to: '08:00' }]) assert.equal(typeof readQuiet(bad), 'string', JSON.stringify(bad))
  // While they are off, equal times do no harm.
  assert.equal(readQuiet({ on: false, from: '08:00', to: '08:00' }).on, false)
})
