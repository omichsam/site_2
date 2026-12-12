// "Check before changes": what the box says, and that the browser and the server use the same rules.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { describe as what } from '../public/check-first.js'

test('reading, signing in and drafts are never asked about', () => {
  assert.equal(what('GET', '/api/settings', null, 'all'), null)
  assert.equal(what('POST', '/api/login', { email: 'a@b.c' }, 'all'), null)
  assert.equal(what('POST', '/api/p/password', {}, 'all'), null)
  assert.equal(what('PUT', '/api/mail/drafts/4', { body: 'x' }, 'all'), null)
})

test('"off" never asks, even for deleting', () => {
  assert.equal(what('DELETE', '/api/jobs/4', null, 'off'), null)
})

test('"important" asks about sending, moving and payments, not ordinary saves', () => {
  assert.equal(what('PUT', '/api/settings', { senderName: 'X' }, 'important'), null)
  assert.equal(what('POST', '/api/enquiries/3/reply', { text: 'hi' }, 'important').title, 'Send this')
  assert.equal(what('POST', '/api/applications/bulk', { ids: [1, 2], stage: 'phone_screen' }, 'important').title, 'Move it to another stage')
  assert.equal(what('POST', '/api/billing/payments/9/refund', { amount: 100 }, 'important').title, 'Change the plan or payment')
  assert.equal(what('DELETE', '/api/jobs/4', null, 'important').danger, true)
})

test('"all" asks about every change', () => {
  assert.equal(what('PUT', '/api/settings', { senderName: 'X' }, 'all').title, 'Save the changes')
})

test('the details use plain names', () => {
  assert.equal(what('PUT', '/api/settings', { stageEmails: {}, senderName: 'X', templates: [] }, 'all').detail, 'Changes: Stage emails, Sender name, Reply templates')
  assert.equal(what('PATCH', '/api/jobs/3', { clientCompanyId: 4, salary_min: 1 }, 'all').detail, 'Changes: Client company, Lowest salary')
  assert.equal(what('POST', '/api/applications/bulk', { ids: [1, 2], stage: 'phone_screen' }, 'important').detail, '2 items · to “phone screen”')
})

test('the server (src/system.ts) uses the same rules as the browser', () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8').split(String.fromCharCode(13)).join('')
  const client = read('../public/check-first.js'), server = read('../src/system.ts')
  const quiet = (s) => s.match(/const QUIET = (\/.*\/i)\n/)[1]
  assert.equal(quiet(server), quiet(client), 'QUIET differs')
  const important = (s) => [...s.slice(s.indexOf('const IMPORTANT = ['), s.indexOf(']\n', s.indexOf('const IMPORTANT = ['))).matchAll(/^\s*\[?(\/.+?\/i)[,\]]/gm)].map((m) => m[1])
  assert.ok(important(server).length >= 10)
  assert.deepEqual(important(server), important(client), 'IMPORTANT differs')
})
