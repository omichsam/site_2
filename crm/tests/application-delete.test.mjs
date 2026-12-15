// Deleting job applications: the rules for deleting by hand, and which applications the automatic
// rules would delete. Uses the local dev server (`npm run dev`).
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { after, before, describe, test } from 'node:test'
import { call, cannotRun, cleanup, db, keepSettings, q, sessions } from './helpers.mjs'

const why = await cannotRun()
const STAFF = 9103
const sha = (t) => createHash('sha256').update(t).digest('hex')
const ago = (months) => new Date(Date.now() - months * 30.5 * 86400e3).toISOString()
const now = new Date().toISOString()

describe('deleting job applications', { skip: why || false }, () => {
  let admin, staff, restore
  const ids = { open: 9301, closed: 9302 }
  const contact = 9311, other = 9312
  const app = (id, ref, status, job, updated) =>
    `INSERT INTO enquiries (id, ref, contact_id, form, message, status, reply_token, job_id, created_at, updated_at) VALUES (${id}, ${q(ref)}, ${id === 9325 ? other : contact}, 'cv', '', ${q(status)}, ${q(randomBytes(8).toString('hex'))}, ${job ?? 'NULL'}, ${q(updated)}, ${q(updated)})`
  const wipe = () => db(`DELETE FROM stage_history WHERE enquiry_id BETWEEN 9321 AND 9329; DELETE FROM enquiries WHERE id BETWEEN 9321 AND 9329;
    DELETE FROM candidates WHERE contact_id IN (${contact}, ${other}); DELETE FROM contacts WHERE id IN (${contact}, ${other}); DELETE FROM jobs WHERE id IN (${ids.open}, ${ids.closed}); DELETE FROM sessions WHERE user_id = ${STAFF}; DELETE FROM users WHERE id = ${STAFF}`)
  const putRules = async (rules) => {
    const [, cur] = await call('/api/settings', admin)
    const [st, d] = await call('/api/settings', admin, 'PUT', { recruitment: { ...cur.settings.recruitment, deleteRules: { ...cur.settings.recruitment.deleteRules, ...rules } } })
    assert.equal(st, 200, d.error)
  }

  before(async () => {
    admin = sessions().staff
    restore = keepSettings('recruitment')
    wipe()
    db(`INSERT INTO contacts (id, email, name) VALUES (${contact}, 'del-test@example.invalid', 'Delete Test Person'), (${other}, 'del-test2@example.invalid', 'Only Once');
      INSERT INTO jobs (id, slug, title, status) VALUES (${ids.open}, 'del-test-open', 'Delete Test Open', 'open');
      INSERT INTO jobs (id, slug, title, status, closed_at) VALUES (${ids.closed}, 'del-test-closed', 'Delete Test Closed', 'closed', ${q(ago(8))});
      ${app(9321, 'CV-T9321', 'lost', ids.open, now)};
      ${app(9322, 'CV-T9322', 'won', ids.closed, now)};
      ${app(9323, 'CV-T9323', 'new', ids.open, now)};
      ${app(9324, 'CV-T9324', 'lost', ids.closed, ago(8))};
      INSERT INTO stage_history (enquiry_id, stage, entered_at) VALUES (9324, 'rejected', ${q(ago(8))});
      ${app(9325, 'CV-T9325', 'closed', null, now)};
      INSERT INTO users (id, email, name, role) VALUES (${STAFF}, 'test-del-staff@example.invalid', 'Del Staff Test', 'staff')`)
    const t = randomBytes(32).toString('hex')
    db(`INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip) VALUES ('${sha(t)}', ${STAFF}, '${new Date(Date.now() + 3600e3).toISOString()}', 'test', '127.0.0.1')`)
    staff = { ...admin, cookie: `crm_session=${t}` }
    await putRules({ manual: true, unsuccessfulMonths: 0, withdrawnMonths: 0, waitForClose: true })
  })
  after(async () => { wipe(); restore(); await call('/api/settings', admin); cleanup() })

  const del = (who, ref, body = { confirm: ref, reason: 'Duplicate application' }) => call(`/api/recruit/applications/${ref}`, who, 'DELETE', body)

  test('needs the permission, a finished application and the vacancy closed', async () => {
    assert.equal((await del(staff, 'CV-T9325'))[0], 403)
    let [st, d] = await del(admin, 'CV-T9323')
    assert.equal(st, 409); assert.match(d.error, /Only finished/)
    ;[st, d] = await del(admin, 'CV-T9322')
    assert.equal(st, 409); assert.match(d.error, /Hired/)
    ;[st, d] = await del(admin, 'CV-T9321')
    assert.equal(st, 409); assert.match(d.error, /still open/)
    ;[st, d] = await del(admin, 'CV-T9325', { confirm: 'CV-WRONG', reason: 'x' })
    assert.equal(st, 400)
    ;[st, d] = await del(admin, 'CV-T9325', { confirm: 'CV-T9325', reason: '' })
    assert.equal(st, 400)
  })

  test('deletes one application, the profile when nothing is left, and logs the reason without the name', async () => {
    const [st, d] = await del(admin, 'CV-T9325')
    assert.equal(st, 200, d.error)
    assert.equal(d.profileDeleted, true)
    assert.equal(db(`SELECT COUNT(*) AS n FROM enquiries WHERE id = 9325`)[0].n, 0)
    assert.equal(db(`SELECT COUNT(*) AS n FROM contacts WHERE id = ${other}`)[0].n, 0)
    const log = db(`SELECT summary FROM activity WHERE ref = 'CV-T9325' ORDER BY id DESC LIMIT 1`)[0]
    assert.match(log.summary, /Duplicate application/)
    assert.doesNotMatch(log.summary, /Only Once/)
  })

  test('without the vacancy rule, an application to an open vacancy can go; the person stays while they have others', async () => {
    await putRules({ waitForClose: false })
    const [st, d] = await del(admin, 'CV-T9321')
    assert.equal(st, 200, d.error)
    assert.equal(d.profileDeleted, false)
    assert.equal(db(`SELECT COUNT(*) AS n FROM contacts WHERE id = ${contact}`)[0].n, 1)
  })

  test('switched off: nobody deletes by hand', async () => {
    await putRules({ manual: false })
    db(`UPDATE enquiries SET status = 'closed' WHERE id = 9323`)
    assert.equal((await del(admin, 'CV-T9323'))[0], 403)
    await putRules({ manual: true })
  })

  test('the automatic rules list what they would delete, never hires or open ones', async () => {
    let [, d] = await call('/api/recruit/privacy', admin)
    assert.ok(!d.appsDue.some((a) => a.ref === 'CV-T9324'), 'nothing is due while the periods are off')
    await putRules({ unsuccessfulMonths: 6, waitForClose: true })
    ;[, d] = await call('/api/recruit/privacy', admin)
    const refs = d.appsDue.map((a) => a.ref)
    assert.ok(refs.includes('CV-T9324'), 'not successful 8 months ago, vacancy closed: due')
    assert.ok(!refs.includes('CV-T9322'), 'hired: never')
    assert.ok(!refs.includes('CV-T9323'), 'withdrawn: its own period is off')
  })
})
