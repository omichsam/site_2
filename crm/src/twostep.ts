// Two-step sign-in for the team: after the password, a 6-digit code from an authenticator app
// (Google Authenticator, Microsoft Authenticator, 1Password and the like: TOTP, RFC 6238), or one of
// ten single-use recovery codes. Settings → Security decides who must use it: each person's choice,
// admins, or everyone. Someone who must use it and hasn't set it up can do nothing but set it up.
//
// Between the password and the code there is only a ticket (login_tickets, 5 minutes, 5 tries),
// never a session. The authenticator key is stored encrypted with SETTINGS_KEY.
import { logActivity } from './activity'
import { accountOpen, createSession, sha256, type User, verifyPassword } from './auth'
import { decrypt, encrypt } from './mailconn'
import { can, denied, isSuper } from './permissions'
import { settings, type Security } from './settings'
import { type Env, clientIp, fail, json, nowIso, overLimit, randomHex } from './util'

const STEP = 30
const TICKET_MINUTES = 5
const ISSUER = 'Avenyra Portal'
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

const body = async (req: Request) => ((await req.json().catch(() => ({}))) as Record<string, unknown>)
const codeOf = (v: unknown) => String(v ?? '').replace(/[\s-]/g, '').toLowerCase().slice(0, 20)

function base32(bytes: Uint8Array) {
  let bits = 0, value = 0, out = ''
  for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5 } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31]
  return out
}
function unbase32(s: string) {
  let bits = 0, value = 0
  const out: number[] = []
  for (const ch of s.toUpperCase().replace(/=+$/, '')) { const i = B32.indexOf(ch); if (i < 0) continue; value = (value << 5) | i; bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8 } }
  return new Uint8Array(out)
}

/** The 6-digit code for one 30-second step (RFC 6238 with HMAC-SHA1, as every authenticator app uses). */
export async function totp(secret: string, step: number) {
  const key = await crypto.subtle.importKey('raw', unbase32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  const msg = new ArrayBuffer(8)
  new DataView(msg).setUint32(0, Math.floor(step / 2 ** 32)); new DataView(msg).setUint32(4, step >>> 0)
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg))
  const o = h[h.length - 1] & 15
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]
  return String(n % 1_000_000).padStart(6, '0')
}

/** The step a code matches (now, or one step either side for a slow clock), never one already used. */
async function matchStep(secret: string, code: string, last: number | null | undefined) {
  if (!/^\d{6}$/.test(code)) return null
  const now = Math.floor(Date.now() / 1000 / STEP)
  for (const step of [now, now - 1, now + 1]) if (step > (last ?? 0) && (await totp(secret, step)) === code) return step
  return null
}

/** Ten single-use recovery codes, shown once; only their hashes are kept. */
async function newRecoveryCodes() {
  const alpha = 'abcdefghjkmnpqrstuvwxyz23456789'
  const codes = Array.from({ length: 10 }, () => {
    const r = crypto.getRandomValues(new Uint8Array(8))
    const s = [...r].map((b) => alpha[b % alpha.length]).join('')
    return `${s.slice(0, 4)}-${s.slice(4)}`
  })
  return { codes, hashes: await Promise.all(codes.map((c) => sha256(codeOf(c)))) }
}

export const twoStepRequired = (u: Pick<User, 'role'>, sec: Pick<Security, 'twoStep'>) => sec.twoStep === 'everyone' || (sec.twoStep === 'admins' && u.role === 'admin')
/** Must set it up before doing anything else. */
export const mustSetUp = (u: User, sec: Pick<Security, 'twoStep'>) => !u.totp_at && twoStepRequired(u, sec)

/**
 * Local development: sign in without the two-step code. Both are needed: LOCAL_SKIP_TWO_STEP=1 in
 * .dev.vars (never deployed) and the portal opened at http://localhost (127.0.0.1 still asks, for the
 * two-step tests), so the live portal
 * always asks for the code.
 */
export const skipTwoStep = (env: Env, req: Request) => env.LOCAL_SKIP_TWO_STEP === '1' && new URL(req.url).hostname === 'localhost'
/** What the dashboard needs to know, added to the signed-in user. */
export const twoStepStatus = (u: User, sec: Pick<Security, 'twoStep'>, skip = false) => ({
  on: !!u.totp_at, since: u.totp_at ?? null, required: twoStepRequired(u, sec), setUpNow: !skip && mustSetUp(u, sec),
  recoveryLeft: u.totp_at ? (JSON.parse(u.recovery_codes || '[]') as string[]).length : 0,
})

/** After a correct password, for someone with two-step sign-in on: a ticket for the second step. */
export async function startTicket(env: Env, u: User) {
  const token = randomHex(32)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM login_tickets WHERE user_id = ? OR expires_at < ?').bind(u.id, nowIso()),
    env.DB.prepare('INSERT INTO login_tickets (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), u.id, new Date(Date.now() + TICKET_MINUTES * 60e3).toISOString()),
  ])
  return token
}

/** A code or a recovery code, checked against the account. Saves the step used, or spends the recovery code. */
async function checkCode(env: Env, u: User, given: unknown): Promise<'code' | 'recovery' | null> {
  const code = codeOf(given)
  if (!u.totp_secret || !code) return null
  if (/^\d{6}$/.test(code)) {
    const step = await matchStep(await decrypt(env, u.totp_secret), code, u.totp_last)
    if (step === null) return null
    // Only one sign-in can use a given step, even if two arrive at once.
    const r = await env.DB.prepare('UPDATE users SET totp_last = ? WHERE id = ? AND COALESCE(totp_last, 0) < ?').bind(step, u.id, step).run()
    return r.meta.changes ? 'code' : null
  }
  const hashes = JSON.parse(u.recovery_codes || '[]') as string[]
  const h = await sha256(code)
  if (!hashes.includes(h)) return null
  const left = hashes.filter((x) => x !== h)
  const r = await env.DB.prepare('UPDATE users SET recovery_codes = ? WHERE id = ? AND recovery_codes = ?').bind(JSON.stringify(left), u.id, u.recovery_codes ?? '[]').run()
  return r.meta.changes ? 'recovery' : null
}

/** POST /api/login/two-step { ticket, code }: the second step of signing in. No session needed. */
export async function twoStepLoginRoute(req: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/login/two-step' || req.method !== 'POST') return null
  const ip = clientIp(req)
  if (await overLimit(env, `two-step:${ip}`, 20, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
  const b = await body(req)
  const ticket = String(b.ticket ?? '')
  if (!/^[a-f0-9]{64}$/.test(ticket)) return fail('Sign in again.', 401)
  const hash = await sha256(ticket)
  const t = await env.DB.prepare('SELECT user_id, expires_at, tries FROM login_tickets WHERE token_hash = ?').bind(hash).first<{ user_id: number; expires_at: string; tries: number }>()
  if (!t || t.expires_at < nowIso() || t.tries >= 5) {
    if (t) await env.DB.prepare('DELETE FROM login_tickets WHERE token_hash = ?').bind(hash).run()
    return fail('That took too long, or there were too many wrong codes. Sign in again.', 401)
  }
  const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(t.user_id).first<User>()
  if (!u || !accountOpen(u) || !u.totp_at) return fail('Sign in again.', 401)
  const how = await checkCode(env, u, b.code)
  if (!how) {
    await env.DB.prepare('UPDATE login_tickets SET tries = tries + 1 WHERE token_hash = ?').bind(hash).run()
    await logActivity(env, u.name, 'sign-in failed', 'user', u.id, `${u.name}: wrong two-step code`, { outcome: 'failure', category: 'security' })
    return fail(t.tries >= 4 ? 'That code is not correct. Sign in again.' : 'That code is not correct. Check the newest code in your app, or use a recovery code.', 400)
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM login_tickets WHERE token_hash = ?').bind(hash),
    env.DB.prepare('DELETE FROM rate_limits WHERE key = ?').bind(`login-account:${u.email}`),
  ])
  const left = how === 'recovery' ? (JSON.parse((await env.DB.prepare('SELECT recovery_codes FROM users WHERE id = ?').bind(u.id).first<{ recovery_codes: string }>())?.recovery_codes || '[]') as string[]).length : null
  await logActivity(env, u.name, 'signed in', 'user', u.id, how === 'recovery' ? `${u.name} signed in with a recovery code (${left} left)` : `${u.name} signed in`, how === 'recovery' ? { category: 'security' } : undefined)
  return json({ ok: true, recoveryLeft: left }, 200, { 'set-cookie': await createSession(env, u, req) })
}

/** Paths someone who must set up two-step sign-in can still use. */
export const SET_UP_PATHS = ['/api/session', '/api/me', '/api/me/two-step', '/api/me/two-step/start', '/api/me/two-step/confirm', '/api/logout']

/**
 * Signed in: /api/me/two-step (GET status, POST start, POST confirm, POST recovery, DELETE off),
 * and DELETE /api/users/:id/two-step for someone who manages users, when a phone is lost.
 */
export async function twoStepRoute(req: Request, env: Env, path: string, me: User): Promise<Response | null> {
  const sec = (await settings(env)).security
  if (path === '/api/me/two-step' && req.method === 'GET') return json({ ok: true, twoStep: twoStepStatus(me, sec, skipTwoStep(env, req)) })

  if (path === '/api/me/two-step/start' && req.method === 'POST') {
    if (me.totp_at) return fail('Two-step sign-in is already on. Turn it off first to move it to another app.')
    const secret = base32(crypto.getRandomValues(new Uint8Array(20)))
    await env.DB.prepare('UPDATE users SET totp_pending = ? WHERE id = ?').bind(await encrypt(env, secret), me.id).run()
    const label = encodeURIComponent(`${ISSUER}:${me.email}`)
    return json({ ok: true, secret: secret.replace(/(.{4})/g, '$1 ').trim(), uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=${STEP}` })
  }

  if (path === '/api/me/two-step/confirm' && req.method === 'POST') {
    if (await overLimit(env, `two-step-setup:${me.id}`, 10, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    if (me.totp_at) return fail('Two-step sign-in is already on.')
    if (!me.totp_pending) return fail('Start again: the setup was not found.')
    const secret = await decrypt(env, me.totp_pending)
    const step = await matchStep(secret, codeOf((await body(req)).code), null)
    if (step === null) return fail('That code is not correct. Type the 6-digit code your app shows now.')
    const { codes, hashes } = await newRecoveryCodes()
    await env.DB.prepare('UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_at = ?, totp_last = ?, recovery_codes = ? WHERE id = ?')
      .bind(nowIso(), step, JSON.stringify(hashes), me.id).run()
    await logActivity(env, me.name, 'turned on two-step sign-in', 'user', me.id, `${me.name} turned on two-step sign-in`, { category: 'security' })
    return json({ ok: true, recoveryCodes: codes })
  }

  if (path === '/api/me/two-step/recovery' && req.method === 'POST') {
    if (await overLimit(env, `two-step-setup:${me.id}`, 10, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    if (!me.totp_at) return fail('Two-step sign-in is off.')
    if ((await checkCode(env, me, (await body(req)).code)) !== 'code') return fail('That code is not correct. Type the 6-digit code your app shows now.')
    const { codes, hashes } = await newRecoveryCodes()
    await env.DB.prepare('UPDATE users SET recovery_codes = ? WHERE id = ?').bind(JSON.stringify(hashes), me.id).run()
    await logActivity(env, me.name, 'made new recovery codes', 'user', me.id, `${me.name} made new two-step recovery codes`, { category: 'security' })
    return json({ ok: true, recoveryCodes: codes })
  }

  if (path === '/api/me/two-step' && req.method === 'DELETE') {
    if (twoStepRequired(me, sec)) return fail('Two-step sign-in is required for your account, so it can’t be turned off. To move it to a new phone, ask an admin to reset it.', 403)
    if (await overLimit(env, `two-step-setup:${me.id}`, 10, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    const given = (await body(req)).password
    if (!(await verifyPassword(me, typeof given === 'string' ? given : ''))) return fail('Your password is not correct.')
    await env.DB.prepare('UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_at = NULL, totp_last = NULL, recovery_codes = NULL WHERE id = ?').bind(me.id).run()
    await logActivity(env, me.name, 'turned off two-step sign-in', 'user', me.id, `${me.name} turned off two-step sign-in`, { category: 'security' })
    return json({ ok: true })
  }

  const m = path.match(/^\/api\/users\/(\d+)\/two-step$/)
  if (m && req.method === 'DELETE') {
    if (!can(me, 'users.manage')) return denied('user management')
    const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(Number(m[1])).first<User>()
    if (!u) return fail('Not found', 404)
    if (u.role === 'admin' && me.role !== 'admin') return denied('admins’ sign-in')
    if (isSuper(u) && !isSuper(me)) return denied('a super admin’s sign-in')
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_at = NULL, totp_last = NULL, recovery_codes = NULL WHERE id = ?').bind(u.id),
      // Signed out everywhere: if a lost phone was the reason, nobody keeps a session from it.
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
    ])
    await logActivity(env, me.name, 'reset two-step sign-in', 'user', u.id, `${me.name} reset two-step sign-in for ${u.name}`, { category: 'security' })
    return json({ ok: true })
  }
  return null
}
