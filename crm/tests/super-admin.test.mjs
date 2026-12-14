// Super admin: only a super admin gives "Website developer" (person by person, never in a role)
// or makes someone a super admin, and only a super admin changes a super admin's account.
// Uses the local dev server (`npm run dev`).
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { after, before, describe, test } from 'node:test'
import { call, cannotRun, cleanup, db, sessions } from './helpers.mjs'

const why = await cannotRun()
const ADMIN = 9103, STAFF = 9104
const sha = (t) => createHash('sha256').update(t).digest('hex')
function sessionFor(id, headers) {
  const t = randomBytes(32).toString('hex')
  db(`INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip) VALUES ('${sha(t)}', ${id}, '${new Date(Date.now() + 3600e3).toISOString()}', 'test', '127.0.0.1')`)
  return { ...headers, cookie: `crm_session=${t}` }
}
const perms = async (h) => (await call('/api/session', h))[1].user.permissions

describe('super admin', { skip: why || false }, () => {
  let superAdmin, admin, staff
  before(() => {
    superAdmin = sessions().staff
    // A plain admin (two-step marked on, as admins must have it) and a member of staff.
    db(`DELETE FROM users WHERE id IN (${ADMIN}, ${STAFF});
        INSERT INTO users (id, email, name, role, totp_at) VALUES (${ADMIN}, 'test-plain-admin@example.invalid', 'Plain Admin Test', 'admin', '2026-01-01T00:00:00Z');
        INSERT INTO users (id, email, name, role) VALUES (${STAFF}, 'test-dev-staff@example.invalid', 'Dev Staff Test', 'staff')`)
    admin = sessionFor(ADMIN, superAdmin)
    staff = sessionFor(STAFF, superAdmin)
  })
  after(() => {
    db(`DELETE FROM sessions WHERE user_id IN (${ADMIN}, ${STAFF}); DELETE FROM users WHERE id IN (${ADMIN}, ${STAFF});
        DELETE FROM roles WHERE name = 'Test role with developer'`)
    cleanup()
  })

  test('an admin has everything but Website developer; a super admin has that too', async () => {
    const mine = await perms(admin)
    assert.ok(mine.includes('users.manage'))
    assert.ok(!mine.includes('website.developer'))
    assert.ok((await perms(superAdmin)).includes('website.developer'))
    const [, s] = await call('/api/session', superAdmin)
    assert.equal(s.user.super_admin, true)
  })

  test('only a super admin gives Website developer, to admins and others alike', async () => {
    let [status, res] = await call(`/api/users/${STAFF}`, admin, 'PATCH', { permissions: { 'website.developer': true } })
    assert.equal(status, 403, 'a plain admin may not')
    assert.match(res.error, /Only a super admin/)
    ;[status, res] = await call(`/api/users/${STAFF}`, superAdmin, 'PATCH', { permissions: { 'website.developer': true } })
    assert.equal(status, 200, res.error)
    assert.ok((await perms(staff)).includes('website.developer'))
    ;[status, res] = await call(`/api/users/${ADMIN}`, superAdmin, 'PATCH', { permissions: { 'website.developer': true } })
    assert.equal(status, 200, res.error)
    assert.equal((await call('/api/cms', admin))[1].website.canDevelop, true)
    ;[status] = await call(`/api/users/${ADMIN}`, admin, 'PATCH', { permissions: {} })
    assert.equal(status, 400, 'nobody changes their own access')
    ;[status, res] = await call(`/api/users/${ADMIN}`, superAdmin, 'PATCH', { permissions: {} })
    assert.equal(status, 200, res.error)
    assert.equal((await call('/api/cms', admin))[1].website.canDevelop, false)
  })

  test('a role can’t carry Website developer', async () => {
    const [status, res] = await call('/api/roles', superAdmin, 'POST', { name: 'Test role with developer', permissions: ['website.edit', 'website.developer'] })
    assert.equal(status, 201, res.error)
    const role = (await call('/api/roles', superAdmin))[1].roles.find((r) => r.key === res.key)
    assert.deepEqual(role.permissions, ['website.edit'])
    assert.ok(!(await call('/api/roles', superAdmin))[1].roles.find((r) => r.key === 'admin').permissions.includes('website.developer'))
  })

  test('only a super admin makes super admins, or changes one’s account', async () => {
    assert.equal((await call(`/api/users/${STAFF}`, admin, 'PATCH', { superAdmin: true }))[0], 403)
    assert.match((await call(`/api/users/${STAFF}`, superAdmin, 'PATCH', { superAdmin: true }))[1].error, /must have the Admin role/)
    // A plain admin can't send a super admin a reset link (it would hand over the account), reset their two-step sign-in, or switch them off.
    assert.equal((await call('/api/users/9100/invite', admin, 'POST'))[0], 403)
    assert.equal((await call('/api/users/9100/two-step', admin, 'DELETE'))[0], 403)
    assert.equal((await call('/api/users/9100', admin, 'PATCH', { active: false }))[0], 403)

    let [status, res] = await call(`/api/users/${ADMIN}`, superAdmin, 'PATCH', { superAdmin: true })
    assert.equal(status, 200, res.error)
    assert.ok((await perms(admin)).includes('website.developer'), 'super admins have Website developer')
    assert.equal((await call(`/api/users/${ADMIN}`, admin, 'PATCH', { superAdmin: false }))[0], 400, 'not your own status')
    ;[status, res] = await call(`/api/users/${ADMIN}`, superAdmin, 'PATCH', { superAdmin: false })
    assert.equal(status, 200, res.error)
    assert.ok(!(await perms(admin)).includes('website.developer'))
  })
})
