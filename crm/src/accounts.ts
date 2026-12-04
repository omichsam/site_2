// Sign-in, password reset, invitations and user management for the portal.
import {
  checkLinkToken, clearCookie, createLinkToken, createSession, currentUser, endAllSessions, endSession, passwordProblem,
  type Role, setPassword, sha256, type User, useLinkToken, verifyPassword,
} from './auth'
import { sendMail } from './mail'
import { resolveMail } from './mailconn'
import { inviteEmail, passwordChangedEmail, passwordLink, resetEmail } from './templates'
import { type Env, clean, clientIp, fail, isEmail, json, overLimit } from './util'

const ROLES: Role[] = ['admin', 'staff']
const body = async (req: Request) => ((await req.json().catch(() => ({}))) as Record<string, unknown>)
const str = (v: unknown, max: number) => clean(v, max)
/** The password as typed: never trimmed or altered. */
const pw = (v: unknown) => (typeof v === 'string' ? v : '')

/** What the dashboard may see about a user. */
export const publicUser = (u: User) => ({
  id: u.id, email: u.email, name: u.name, role: u.role, active: !!u.active,
  invited: !u.password_hash, created_at: u.created_at, last_login_at: u.last_login_at,
})

const userByEmail = (env: Env, email: string) => env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<User>()
const userById = (env: Env, id: number) => env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<User>()
const userCount = async (env: Env) => (await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>())?.n ?? 0

async function keyMatches(env: Env, given: string) {
  const key = env.SETUP_KEY || env.ADMIN_PASSWORD
  if (!key || !given) return false
  const [a, b] = await Promise.all([sha256(given), sha256(key)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/**
 * Routes that work without a session. Returns null when the path is not one of them.
 * Every POST must carry the dashboard's x-crm header (checked by the caller).
 */
export async function publicAccountRoute(req: Request, env: Env, path: string): Promise<Response | null> {
  const ip = clientIp(req)

  if (path === '/api/session' && req.method === 'GET') {
    const user = await currentUser(env, req)
    return json({ ok: true, user: user ? publicUser(user) : null, setupNeeded: !user && (await userCount(env)) === 0, provider: (await resolveMail(env)).provider })
  }

  if (path === '/api/setup' && req.method === 'POST') {
    if ((await userCount(env)) > 0) return fail('The portal is already set up. Sign in instead.', 409)
    if (await overLimit(env, `setup:${ip}`, 10, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    const b = await body(req)
    if (!(env.SETUP_KEY || env.ADMIN_PASSWORD)) return fail('Set the SETUP_KEY secret first (see README).', 503)
    if (!(await keyMatches(env, pw(b.setupKey)))) return fail('The setup key is not correct.', 401)
    const name = str(b.name, 80)
    const email = str(b.email, 254).toLowerCase()
    if (!name) return fail('Enter your name.')
    if (!isEmail(email)) return fail('Enter a valid email address.')
    const problem = passwordProblem(pw(b.password), email)
    if (problem) return fail(problem)
    const res = await env.DB.prepare(`INSERT INTO users (email, name, role) VALUES (?, ?, 'admin')`).bind(email, name).run()
    await setPassword(env, Number(res.meta.last_row_id), pw(b.password))
    const user = (await userById(env, Number(res.meta.last_row_id)))!
    return json({ ok: true, user: publicUser(user) }, 201, { 'set-cookie': await createSession(env, user, req) })
  }

  if (path === '/api/login' && req.method === 'POST') {
    const b = await body(req)
    const email = str(b.email, 254).toLowerCase()
    // Limit per connection and per account, so one address can't be guessed from many places.
    if (await overLimit(env, `login:${ip}`, 10, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    if (email && (await overLimit(env, `login-account:${email}`, 10, 900))) return fail('Too many attempts for this account. Try again in 15 minutes, or reset your password.', 429)
    const user = email ? await userByEmail(env, email) : null
    const ok = await verifyPassword(user && user.active ? user : null, pw(b.password))
    if (!ok || !user) return fail('The email or password is not correct.', 401)
    return json({ ok: true, user: publicUser(user) }, 200, { 'set-cookie': await createSession(env, user, req) })
  }

  if (path === '/api/logout' && req.method === 'POST') {
    await endSession(env, req)
    return json({ ok: true }, 200, { 'set-cookie': clearCookie() })
  }

  if (path === '/api/password/forgot' && req.method === 'POST') {
    const done = json({ ok: true, message: 'If that email has an account, a reset link is on its way. It works for 30 minutes.' })
    if (await overLimit(env, `forgot:${ip}`, 5, 900)) return fail('Too many requests. Try again in 15 minutes.', 429)
    const email = str((await body(req)).email, 254).toLowerCase()
    if (!isEmail(email) || (await overLimit(env, `forgot-account:${email}`, 3, 900))) return done
    const user = await userByEmail(env, email)
    // Same answer whether or not the account exists, so the form can't be used to find accounts.
    if (!user || !user.active) return done
    const token = await createLinkToken(env, user.id, user.password_hash ? 'reset' : 'invite')
    const mail = user.password_hash ? resetEmail(env, user.name, token) : inviteEmail(env, user.name, 'Your portal admin', token)
    await sendMail(env, { to: user.email, subject: mail.subject, text: mail.text })
    return done
  }

  if (path === '/api/password/check' && req.method === 'POST') {
    if (await overLimit(env, `link:${ip}`, 30, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    const link = await checkLinkToken(env, str((await body(req)).token, 64))
    if (!link) return fail('This link has expired or has already been used. Ask for a new one.', 410)
    return json({ ok: true, kind: link.kind, name: link.name, email: link.email })
  }

  if (path === '/api/password/set' && req.method === 'POST') {
    if (await overLimit(env, `link:${ip}`, 30, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    const b = await body(req)
    const token = str(b.token, 64)
    const link = await checkLinkToken(env, token)
    if (!link) return fail('This link has expired or has already been used. Ask for a new one.', 410)
    const problem = passwordProblem(pw(b.password), link.email)
    if (problem) return fail(problem)
    await useLinkToken(env, token)
    await setPassword(env, link.id, pw(b.password))
    await endAllSessions(env, link.id)
    if (link.kind === 'reset') {
      const mail = passwordChangedEmail(env, link.name)
      await sendMail(env, { to: link.email, subject: mail.subject, text: mail.text })
    }
    const user = (await userById(env, link.id))!
    return json({ ok: true, user: publicUser(user) }, 200, { 'set-cookie': await createSession(env, user, req) })
  }

  return null
}

/** Routes for a signed-in user. Returns null when the path is not one of them. */
export async function accountRoute(req: Request, env: Env, path: string, me: User): Promise<Response | null> {
  if (path === '/api/me' && req.method === 'GET') return json({ ok: true, user: publicUser(me), provider: (await resolveMail(env)).provider })

  if (path === '/api/me' && req.method === 'PATCH') {
    const name = str((await body(req)).name, 80)
    if (!name) return fail('Enter your name.')
    await env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, me.id).run()
    return json({ ok: true })
  }

  if (path === '/api/me/password' && req.method === 'POST') {
    const b = await body(req)
    if (await overLimit(env, `change-pw:${me.id}`, 10, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    if (!(await verifyPassword(me, pw(b.current)))) return fail('Your current password is not correct.', 400)
    const problem = passwordProblem(pw(b.password), me.email)
    if (problem) return fail(problem)
    await setPassword(env, me.id, pw(b.password))
    // Sign out everywhere else; keep this browser signed in with a fresh session.
    await endAllSessions(env, me.id)
    const mail = passwordChangedEmail(env, me.name)
    await sendMail(env, { to: me.email, subject: mail.subject, text: mail.text })
    return json({ ok: true }, 200, { 'set-cookie': await createSession(env, me, req) })
  }

  if (!path.startsWith('/api/users')) return null
  if (me.role !== 'admin') return fail('Only admins can manage users.', 403)

  if (path === '/api/users' && req.method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM users ORDER BY active DESC, name COLLATE NOCASE').all<User>()
    return json({ ok: true, users: rows.results.map(publicUser) })
  }

  if (path === '/api/users' && req.method === 'POST') {
    const b = await body(req)
    const name = str(b.name, 80)
    const email = str(b.email, 254).toLowerCase()
    const role = ROLES.includes(b.role as Role) ? (b.role as Role) : 'staff'
    if (!name) return fail('Enter their name.')
    if (!isEmail(email)) return fail('Enter a valid email address.')
    if (await userByEmail(env, email)) return fail('Someone with that email already has an account.', 409)
    const res = await env.DB.prepare('INSERT INTO users (email, name, role) VALUES (?, ?, ?)').bind(email, name, role).run()
    const id = Number(res.meta.last_row_id)
    const token = await createLinkToken(env, id, 'invite')
    const mail = inviteEmail(env, name, me.name, token)
    const sent = await sendMail(env, { to: email, subject: mail.subject, text: mail.text })
    // The admin also gets the link, to pass on another way if the email doesn't arrive.
    return json({ ok: true, user: publicUser((await userById(env, id))!), link: passwordLink(env, token), delivery: sent.status }, 201)
  }

  const m = path.match(/^\/api\/users\/(\d+)(\/invite)?$/)
  if (!m) return fail('Not found', 404)
  const user = await userById(env, Number(m[1]))
  if (!user) return fail('User not found', 404)

  if (m[2] && req.method === 'POST') {
    // Invite again (no password yet) or send a reset link.
    const kind = user.password_hash ? 'reset' : 'invite'
    const token = await createLinkToken(env, user.id, kind)
    const mail = kind === 'reset' ? resetEmail(env, user.name, token) : inviteEmail(env, user.name, me.name, token)
    const sent = await sendMail(env, { to: user.email, subject: mail.subject, text: mail.text })
    return json({ ok: true, link: passwordLink(env, token), kind, delivery: sent.status })
  }

  if (!m[2] && req.method === 'PATCH') {
    const b = await body(req)
    const role = b.role === undefined ? user.role : (b.role as Role)
    const active = b.active === undefined ? !!user.active : b.active === true
    const name = b.name === undefined ? user.name : str(b.name, 80)
    if (!ROLES.includes(role)) return fail('Unknown role')
    if (!name) return fail('Enter their name.')
    if (user.id === me.id && (role !== 'admin' || !active)) return fail('You can’t remove your own admin access. Ask another admin.')
    if (user.role === 'admin' && user.active && (role !== 'admin' || !active)) {
      const admins = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1`).first<{ n: number }>())?.n ?? 0
      if (admins <= 1) return fail('The portal needs at least one admin.')
    }
    await env.DB.prepare('UPDATE users SET name = ?, role = ?, active = ? WHERE id = ?').bind(name, role, active ? 1 : 0, user.id).run()
    if (!active) await endAllSessions(env, user.id)
    return json({ ok: true })
  }

  return fail('Not found', 404)
}
