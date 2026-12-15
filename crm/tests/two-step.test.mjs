// Two-step sign-in for the team, through the API of the local dev server (start it with `npm run dev`).
import assert from 'node:assert/strict'
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto'
import { after, before, describe, test } from 'node:test'
import { BASE, callAt, cannotRun, db } from './helpers.mjs'

// At 127.0.0.1, not localhost: with LOCAL_SKIP_TWO_STEP=1 in .dev.vars, localhost signs in without
// the code (src/twostep.ts, skipTwoStep), and these tests are about the code.
const call = (...a) => callAt(BASE.replace('//localhost', '//127.0.0.1'), ...a)

const why = await cannotRun()
const ID = 9101, EMAIL = 'test-two-step@example.invalid', PASSWORD = 'Tw0-step test, not a real one!'
const sha = (t) => createHash('sha256').update(t).digest('hex')
const H = { 'x-crm': '1', 'content-type': 'application/json' }

/** The code an authenticator app would show (RFC 6238), for a base32 key and a 30-second step. */
function code(secret, step = Math.floor(Date.now() / 30000)) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0, value = 0
  const bytes = []
  for (const ch of secret.replace(/\s/g, '')) { value = (value << 5) | A.indexOf(ch); bits += 5; if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8 } }
  const msg = Buffer.alloc(8); msg.writeUInt32BE(Math.floor(step / 2 ** 32), 0); msg.writeUInt32BE(step >>> 0, 4)
  const h = createHmac('sha1', Buffer.from(bytes)).update(msg).digest()
  const o = h[h.length - 1] & 15
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0')
}
const signIn = () => call('/api/login', H, 'POST', { email: EMAIL, password: PASSWORD })
const cookieOf = (r) => (r.headers.get('set-cookie') || '').split(';')[0]

describe('two-step sign-in', { skip: why || false }, () => {
  let me, secret, recovery
  before(() => {
    const salt = randomBytes(16)
    db(`DELETE FROM users WHERE id = ${ID};
      INSERT INTO users (id, email, name, role, password_hash, password_salt, password_iterations) VALUES (${ID}, '${EMAIL}', 'Two Step Test', 'staff',
        '${pbkdf2Sync(PASSWORD, salt, 100000, 32, 'sha256').toString('hex')}', '${salt.toString('hex')}', 100000)`)
    const t = randomBytes(32).toString('hex')
    db(`INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip) VALUES ('${sha(t)}', ${ID}, '${new Date(Date.now() + 3600e3).toISOString()}', 'test', '127.0.0.1')`)
    me = { ...H, cookie: `crm_session=${t}` }
  })
  after(() => db(`DELETE FROM sessions WHERE user_id = ${ID}; DELETE FROM login_tickets WHERE user_id = ${ID}; DELETE FROM users WHERE id = ${ID};
    DELETE FROM rate_limits WHERE key LIKE 'two-step%' OR key LIKE 'login%'`))

  test('without it, the password alone signs in', async () => {
    const [s, d, r] = await signIn()
    assert.equal(s, 200, d.error)
    assert.ok(!d.twoStep)
    assert.match(cookieOf(r), /^crm_session=/)
  })

  test('turning it on needs a correct code from the app, and gives ten recovery codes', async () => {
    const [, start] = await call('/api/me/two-step/start', me, 'POST', {})
    secret = start.secret
    assert.match(start.uri, /^otpauth:\/\/totp\//)
    const [bad] = await call('/api/me/two-step/confirm', me, 'POST', { code: '000000' === code(secret) ? '111111' : '000000' })
    assert.equal(bad, 400)
    const [s, d] = await call('/api/me/two-step/confirm', me, 'POST', { code: code(secret) })
    assert.equal(s, 200, d.error)
    assert.equal(d.recoveryCodes.length, 10)
    recovery = d.recoveryCodes
    const [, st] = await call('/api/me/two-step', me)
    assert.equal(st.twoStep.on, true)
  })

  test('then the password alone gives a ticket, not a session', async () => {
    const [s, d, r] = await signIn()
    assert.equal(s, 200)
    assert.equal(d.twoStep, true)
    assert.match(d.ticket, /^[a-f0-9]{64}$/)
    assert.doesNotMatch(cookieOf(r), /crm_session=/)
  })

  test('a wrong code is refused; the right one signs in, once', async () => {
    const [, d] = await signIn()
    const [bad] = await call('/api/login/two-step', H, 'POST', { ticket: d.ticket, code: '000000' === code(secret) ? '111111' : '000000' })
    assert.equal(bad, 400)
    // The step the setup used can't be used again: wait for the next one if needed.
    const used = Number(db(`SELECT totp_last FROM users WHERE id = ${ID}`)[0].totp_last)
    while (Math.floor(Date.now() / 30000) <= used) await new Promise((r) => setTimeout(r, 1000))
    const c = code(secret)
    const [s, ok, r] = await call('/api/login/two-step', H, 'POST', { ticket: d.ticket, code: c })
    assert.equal(s, 200, ok.error)
    assert.match(cookieOf(r), /^crm_session=/)
    const [, d2] = await signIn()
    const [again] = await call('/api/login/two-step', H, 'POST', { ticket: d2.ticket, code: c })
    assert.equal(again, 400, 'the same code works only once')
  })

  test('a recovery code works once', async () => {
    const [, d] = await signIn()
    const [s, ok] = await call('/api/login/two-step', H, 'POST', { ticket: d.ticket, code: recovery[0].toUpperCase() })
    assert.equal(s, 200, ok.error)
    assert.equal(ok.recoveryLeft, 9)
    const [, d2] = await signIn()
    const [again] = await call('/api/login/two-step', H, 'POST', { ticket: d2.ticket, code: recovery[0] })
    assert.equal(again, 400)
  })

  test('a ticket is not a session', async () => {
    const [, d] = await signIn()
    const [s] = await call('/api/me', { ...H, cookie: `crm_session=${d.ticket}` })
    assert.equal(s, 401)
  })

  test('when it is required and not set up, setting it up is all that works', async () => {
    db(`UPDATE users SET totp_secret = NULL, totp_at = NULL, recovery_codes = NULL, role = 'admin' WHERE id = ${ID}`)
    try {
      const [s, d] = await call('/api/team', me)
      assert.equal(s, 403)
      assert.equal(d.setUpTwoStep, true)
      const [s2, st] = await call('/api/session', me)
      assert.equal(s2, 200)
      assert.equal(st.twoStep.setUpNow, true)
      const [s3] = await call('/api/me/two-step/start', me, 'POST', {})
      assert.equal(s3, 200)
    } finally { db(`UPDATE users SET role = 'staff' WHERE id = ${ID}`) }
  })
})


