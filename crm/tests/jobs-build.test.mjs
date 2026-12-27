// When a change to the vacancies rebuilds the website, and when it waits.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { APART, jobsBuildFailed, jobsBuildStep, SETTLE } from '../src/jobs-build-rules.ts'

const T = Date.parse('2027-01-04T08:00:00Z'), LONG_AGO = 0

test('the first run only remembers the list', () => {
  assert.deepEqual(jobsBuildStep(null, T, 'a', LONG_AGO), { save: { built: 'a' }, build: false })
})

test('nothing changed: nothing is saved or built', () => {
  assert.deepEqual(jobsBuildStep({ built: 'a' }, T, 'a', LONG_AGO), { save: null, build: false })
})

test('a change is built once it has settled, and only once', () => {
  const { save: s, build } = jobsBuildStep({ built: 'a' }, T, 'b', LONG_AGO)
  assert.equal(build, false)
  assert.deepEqual(jobsBuildStep(s, T + SETTLE - 1, 'b', LONG_AGO), { save: null, build: false })
  const go = jobsBuildStep(s, T + SETTLE, 'b', LONG_AGO)
  assert.deepEqual(go, { save: { built: 'b' }, build: true })
  assert.equal(jobsBuildStep(go.save, T + SETTLE + 60_000, 'b', T + SETTLE).build, false)
})

test('another change starts the wait again; changing back cancels it', () => {
  const { save: s } = jobsBuildStep({ built: 'a' }, T, 'b', LONG_AGO)
  const { save: s2, build } = jobsBuildStep(s, T + SETTLE, 'c', LONG_AGO)
  assert.equal(build, false)
  assert.equal(jobsBuildStep(s2, T + 2 * SETTLE - 1, 'c', LONG_AGO).build, false)
  assert.equal(jobsBuildStep(s2, T + 2 * SETTLE, 'c', LONG_AGO).build, true)
  assert.deepEqual(jobsBuildStep(s2, T + 2 * SETTLE, 'a', LONG_AGO), { save: { built: 'a' }, build: false })
})

test('it keeps its distance from the last rebuild', () => {
  const s = { built: 'a', seen: 'b', since: T }
  assert.equal(jobsBuildStep(s, T + SETTLE, 'b', T + SETTLE - APART + 1).build, false)
  assert.equal(jobsBuildStep(s, T + SETTLE, 'b', T + SETTLE - APART).build, true)
})

test('a rebuild that can’t be started is tried again, less and less often', () => {
  let s = { built: 'a', seen: 'b', since: T }
  const hours = []
  for (let i = 0; i < 5; i++) {
    s = jobsBuildFailed(s, T)
    hours.push((s.retryAt - T) / 3600e3)
  }
  assert.deepEqual(hours, [1, 4, 16, 24, 24])
  s = jobsBuildFailed({ built: 'a', seen: 'b', since: T - SETTLE }, T)
  assert.equal(jobsBuildStep(s, T + 3600e3 - 1, 'b', LONG_AGO).build, false)
  assert.equal(jobsBuildStep(s, T + 3600e3, 'b', LONG_AGO).build, true)
})
