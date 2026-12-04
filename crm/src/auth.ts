// Portal accounts: email + password for each person, database sessions,
// and one-time links for password reset and invitations.
//  - Passwords: PBKDF2-SHA256 with a random salt (100,000 rounds, the Workers maximum).
//  - Sessions: a random token in an HttpOnly, Secure, SameSite=Strict cookie;
//    only its SHA-256 hash is stored, and a password reset ends every session.
//  - Links: random tokens, stored hashed, single use, short-lived.
import { type Env, nowIso, randomHex } from './util'

const COOKIE = 'crm_session'
export const SESSION_HOURS = 12
const ITERATIONS = 100_000
const enc = new TextEncoder()

export type Role = 'admin' | 'staff'
export interface User {
  id: number
  email: string
  name: string
  role: Role
  active: number
  password_hash: string | null
  password_salt: string | null
  password_iterations: number | null
  created_at: string
  password_changed_at: string | null
  last_login_at: string | null
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => new Uint8Array(s.match(/../g)!.map((b) => parseInt(b, 16)))
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)))

async function pbkdf2(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256))
}

/** Compares two hex strings in time independent of where they differ. */
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return { hash: await pbkdf2(password, salt, ITERATIONS), salt: hex(salt.buffer), iterations: ITERATIONS }
}

const DUMMY_SALT = '00112233445566778899aabbccddeeff'
/** Checks a password. Without a user it still does the work, so timing doesn't reveal which emails have accounts. */
export async function verifyPassword(user: User | null, password: string) {
  if (!user?.password_hash || !user.password_salt) {
    await pbkdf2(password, unhex(DUMMY_SALT), ITERATIONS)
    return false
  }
  return safeEqual(await pbkdf2(password, unhex(user.password_salt), user.password_iterations ?? ITERATIONS), user.password_hash)
}

/** Why a new password is not acceptable, or null when it is. */
export function passwordProblem(password: string, email = '') {
  if (password.length < 10) return 'Use at least 10 characters.'
  if (password.length > 200) return 'Use at most 200 characters.'
  if (email && password.toLowerCase().includes(email.split('@')[0].toLowerCase()) && email.split('@')[0].length >= 4) return 'Don’t use your email address in your password.'
  if (/^(.)\1+$/.test(password) || /^(?:0123456789|1234567890|password|qwertyuiop)/i.test(password)) return 'Choose something harder to guess.'
  return null
}

export async function setPassword(env: Env, userId: number, password: string) {
  const p = await hashPassword(password)
  await env.DB.prepare('UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?, password_changed_at = ? WHERE id = ?')
    .bind(p.hash, p.salt, p.iterations, nowIso(), userId).run()
}

// ---------- sessions ----------

const cookieValue = (req: Request) =>
  (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? ''

export async function createSession(env: Env, user: User, req: Request) {
  const token = randomHex(32)
  const expires = new Date(Date.now() + SESSION_HOURS * 3600e3).toISOString()
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, user_agent) VALUES (?, ?, ?, ?)')
      .bind(await sha256(token), user.id, expires, (req.headers.get('user-agent') ?? '').slice(0, 200)),
    env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(nowIso(), user.id),
  ])
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}`
}

export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`

/** The signed-in, active user for this request, or null. */
export async function currentUser(env: Env, req: Request) {
  const token = cookieValue(req)
  if (!/^[a-f0-9]{64}$/.test(token)) return null
  return env.DB.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`).bind(await sha256(token), nowIso()).first<User>()
}

export async function endSession(env: Env, req: Request) {
  const token = cookieValue(req)
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run()
}

export async function endAllSessions(env: Env, userId: number) {
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run()
}

// ---------- one-time links ----------

const LINK_MINUTES = { reset: 30, invite: 7 * 24 * 60 } as const
export type LinkKind = keyof typeof LINK_MINUTES

/** A new single-use link token. Earlier unused links of the same kind stop working. */
export async function createLinkToken(env: Env, userId: number, kind: LinkKind) {
  const token = randomHex(32)
  const expires = new Date(Date.now() + LINK_MINUTES[kind] * 60e3).toISOString()
  await env.DB.batch([
    env.DB.prepare(`UPDATE password_tokens SET used_at = ? WHERE user_id = ? AND kind = ? AND used_at IS NULL`).bind(nowIso(), userId, kind),
    env.DB.prepare('INSERT INTO password_tokens (token_hash, user_id, kind, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256(token), userId, kind, expires),
  ])
  return token
}

/** The user a valid, unused link belongs to (without using it up), or null. */
export async function checkLinkToken(env: Env, token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null
  return env.DB.prepare(`SELECT t.kind, u.* FROM password_tokens t JOIN users u ON u.id = t.user_id
    WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > ? AND u.active = 1`).bind(await sha256(token), nowIso()).first<User & { kind: LinkKind }>()
}

export async function useLinkToken(env: Env, token: string) {
  await env.DB.prepare('UPDATE password_tokens SET used_at = ? WHERE token_hash = ?').bind(nowIso(), await sha256(token)).run()
}
