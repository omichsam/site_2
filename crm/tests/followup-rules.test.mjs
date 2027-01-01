// The follow-up agent's settings, its hours and how its answers are sorted.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AGENT_SYSTEM, dayOf, dayStart, FOLLOWUP_DEFAULTS, isTime, readFollowUp, sortAnswer } from '../src/followup-rules.ts'

test('it is off until switched on, and wrong settings are ignored', () => {
  assert.equal(readFollowUp(null).on, false)
  assert.deepEqual(readFollowUp({ on: 'yes', at: 3, waitHours: 1, perDay: 9999, weekends: 1 }), FOLLOWUP_DEFAULTS)
  const c = readFollowUp({ on: true, perDay: 5 })
  assert.deepEqual(readFollowUp({ at: 9 }, c), { ...FOLLOWUP_DEFAULTS, on: true, perDay: 5, at: 9 }, 'a change keeps the rest')
})

test('it works for three hours in the morning, Nairobi time, and not at weekends unless asked', () => {
  const c = { ...FOLLOWUP_DEFAULTS, on: true, at: 7 }, at = (s) => Date.parse(s)
  // 4 January 2027 is a Monday; 04:00 UTC is 07:00 in Nairobi.
  assert.equal(isTime(c, at('2027-01-04T03:59:00Z')), false)
  assert.equal(isTime(c, at('2027-01-04T04:00:00Z')), true)
  assert.equal(isTime(c, at('2027-01-04T06:59:00Z')), true)
  assert.equal(isTime(c, at('2027-01-04T07:00:00Z')), false)
  assert.equal(isTime(c, at('2027-01-03T04:30:00Z')), false)
  assert.equal(isTime({ ...c, weekends: true }, at('2027-01-03T04:30:00Z')), true)
  assert.equal(isTime({ ...c, on: false }, at('2027-01-04T04:30:00Z')), false)
  // Already Monday in Nairobi, still Sunday in UTC.
  assert.equal(dayOf(at('2027-01-03T22:00:00Z')), '2027-01-04')
  assert.equal(dayStart(at('2027-01-03T22:00:00Z')), '2027-01-03T21:00:00.000Z')
})

test('anything but a written reply goes to a person', () => {
  assert.deepEqual(sortAnswer({ handle: 'reply', why: 'x', reply: 'Dear Amina' }), { kind: 'reply', why: '' })
  assert.equal(sortAnswer({ handle: 'reply', why: '', reply: ' ' }).kind, 'person')
  assert.equal(sortAnswer({ handle: 'whatever', why: '', reply: 'Hello' }).kind, 'person')
  assert.deepEqual(sortAnswer({ handle: 'person', why: 'Asks\nfor feedback', reply: 'Hello' }), { kind: 'person', why: 'Asks for feedback' })
  assert.equal(sortAnswer({ handle: 'nothing', why: '', reply: '' }).kind, 'nothing')
  assert.match(AGENT_SYSTEM, /When unsure, choose "person"/)
})
