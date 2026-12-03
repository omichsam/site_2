// Dashboard sign-in: one shared password (ADMIN_PASSWORD), and a signed,
// HttpOnly session cookie that lasts 12 hours. Changing SESSION_SECRET signs
// everyone out. For named accounts, put Cloudflare Access in front (README).
import { type Env } from './util'

const COOKIE = 'crm_session'
const SESSION_SECONDS = 12 * 60 * 60
const enc = new TextEncoder()

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)))
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Compares two strings in time independent of where they differ. */
async function safeEqual(a: string, b: string) {
  const k = crypto.getRandomValues(new Uint8Array(32)).join('')
  const [x, y] = await Promise.all([hmac(k, a), hmac(k, b)])
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i)
  return diff === 0
}

export function configured(env: Env) {
  return !!env.ADMIN_PASSWORD && !!env.SESSION_SECRET && env.SESSION_SECRET.length >= 16
}

export async function checkPassword(env: Env, password: string) {
  return configured(env) && (await safeEqual(password, env.ADMIN_PASSWORD!))
}

export async function sessionCookie(env: Env) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS
  const value = `${expires}.${await hmac(env.SESSION_SECRET!, String(expires))}`
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_SECONDS}`
}

export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`

export async function signedIn(env: Env, req: Request) {
  if (!configured(env)) return false
  const cookie = req.headers.get('cookie') ?? ''
  const value = cookie.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)
  if (!value) return false
  const [expires, sig] = value.split('.')
  if (!expires || !sig || Number(expires) < Date.now() / 1000) return false
  return safeEqual(sig, await hmac(env.SESSION_SECRET!, expires))
}
