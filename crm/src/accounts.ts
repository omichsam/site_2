// Sign-in, password reset, invitations, user management and personal settings for the portal.
import { feedRoute } from './scheduling'
import {
  accountOpen, checkLinkToken, clearCookie, createLinkToken, createSession, currentUser, endAllSessions, endSession, newPasswordProblem,
  sessionHash, setPassword, sha256, type User, useLinkToken, verifyPassword,
} from './auth'
import { sendMail } from './mail'
import { resolveMail } from './mailconn'
import { logActivity } from './activity'
import { ALL, can, denied, isPersonal, isSuper, loadAccess, overrides, PERMISSIONS, roleOf, roles, within } from './permissions'
import { settings } from './settings'
import { skipTwoStep, startTicket, twoStepStatus } from './twostep'
import { inviteEmail, passwordChangedEmail, passwordLink, resetEmail } from './templates'
import { type Env, clean, clientIp, fail, isEmail, json, nowIso, overLimit } from './util'

const body = async (req: Request) => ((await req.json().catch(() => ({}))) as Record<string, unknown>)
const str = (v: unknown, max: number) => clean(v, max)
/** The password as typed: never trimmed or altered. */
const pw = (v: unknown) => (typeof v === 'string' ? v : '')
const parse = (s: string | null | undefined) => { try { return s ? JSON.parse(s) : null } catch { return null } }

// ---------- personal preferences ----------

export interface Prefs {
  /** The page shown after signing in. */
  home: 'overview' | 'inbox' | 'contact' | 'cvs' | 'contacts' | 'jobs' | 'website'
  /** The tab the inbox opens on. */
  inboxView: 'needs_reply' | 'due' | 'open' | 'done' | 'all'
  /** Email me when a submission is assigned to me. */
  emailAssigned: boolean
  /** Send me the daily digest (when I am on the alert list). */
  emailDigest: boolean
  /** Tighter rows and spacing. auto: the portal's default (Settings → General). */
  density: 'auto' | 'comfortable' | 'compact'
  /** Inbox views this person saved: a name and the inbox address with its filters. */
  savedViews: { name: string; link: string }[]
  /** Email signature added under emails written in the portal. Empty fields use the profile (name, job title, phone). */
  signature: Signature
  /** The Overview: a ready-made version, or the person's own choice of sections and their order. */
  dashboard: Dashboard
}
export interface Dashboard { view: string; order: string[]; hidden: string[] }
const DASH_VIEWS = ['all', 'management', 'recruitment', 'money', 'myday', 'custom']
const DASH_SECTIONS = ['pulse', 'insights', 'money', 'recruit', 'website', 'system', 'work', 'board']
export interface Signature { on: boolean; name: string; position: string; phone: string; website: string; logo: boolean }
export const SIGNATURE_DEFAULTS: Signature = { on: true, name: '', position: '', phone: '', website: '', logo: true }
export const PREF_DEFAULTS: Prefs = { home: 'overview', inboxView: 'open', emailAssigned: true, emailDigest: true, density: 'auto', savedViews: [], signature: SIGNATURE_DEFAULTS, dashboard: { view: 'all', order: [], hidden: [] } }
const sigText = (v: unknown, max: number) => String(v ?? '').replace(/[<>\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
const HOMES = ['overview', 'inbox', 'contact', 'cvs', 'contacts', 'jobs', 'website'] as const
const VIEWS = ['needs_reply', 'due', 'open', 'done', 'all'] as const

export function prefsOf(u: Pick<User, 'prefs'>): Prefs {
  const p = (parse(u.prefs) ?? {}) as Partial<Prefs>
  return {
    home: HOMES.includes(p.home as Prefs['home']) ? p.home! : PREF_DEFAULTS.home,
    inboxView: VIEWS.includes(p.inboxView as Prefs['inboxView']) ? p.inboxView! : PREF_DEFAULTS.inboxView,
    emailAssigned: p.emailAssigned !== false,
    emailDigest: p.emailDigest !== false,
    density: p.density === 'compact' || p.density === 'comfortable' ? p.density : 'auto',
    savedViews: (Array.isArray(p.savedViews) ? p.savedViews : []).map((v) => ({ name: String(v?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40), link: String(v?.link ?? '').trim().slice(0, 300) }))
      .filter((v) => v.name && /^#\/(inbox|contact|cvs)(\?[\w=&%.\-+]*)?$/.test(v.link)).slice(0, 12),
    dashboard: (() => {
      const d = (p.dashboard ?? {}) as Partial<Dashboard>
      const ok = (l: unknown) => [...new Set((Array.isArray(l) ? l : []).map(String).filter((x) => DASH_SECTIONS.includes(x)))]
      return { view: DASH_VIEWS.includes(String(d.view)) ? String(d.view) : 'all', order: ok(d.order), hidden: ok(d.hidden) }
    })(),
    signature: (() => {
      const s = (p.signature ?? {}) as Partial<Signature>
      const site = sigText(s.website, 120)
      return {
        on: s.on !== false, logo: s.logo !== false,
        name: sigText(s.name, 80), position: sigText(s.position, 80), phone: sigText(s.phone, 40),
        // Only a plain web address, so the link in the signature can't be anything else.
        website: /^(https?:\/\/)?[\w-]+(\.[\w-]+)+([/?#][^\s"'<>]*)?$/i.test(site) ? site : '',
      }
    })(),
  }
}

// ---------- what the dashboard may see ----------

/** About a user, for themselves and for people who manage users. */
export const publicUser = (u: User) => ({
  id: u.id, email: u.email, name: u.name, role: u.role, roleName: u.roleName ?? u.role, active: !!u.active,
  invited: !u.password_hash, created_at: u.created_at, last_login_at: u.last_login_at, password_changed_at: u.password_changed_at,
  job_title: u.job_title ?? '', phone: u.phone ?? '', expires_on: u.expires_on ?? null,
  permissions: u.perms ? ALL.filter((p) => can(u, p)) : [],
  super_admin: isSuper(u),
  prefs: prefsOf(u),
  two_step: !!u.totp_at,
})

const userByEmail = (env: Env, email: string) => env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<User>()
const userById = (env: Env, id: number) => env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<User>()
const userCount = async (env: Env) => (await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>())?.n ?? 0
const rules = async (env: Env) => (await settings(env)).security

async function keyMatches(env: Env, given: string) {
  const key = env.SETUP_KEY || env.ADMIN_PASSWORD
  if (!key || !given) return false
  const [a, b] = await Promise.all([sha256(given), sha256(key)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

const minutesText = (m: number) => (m % 60 === 0 ? `${m / 60} hour${m === 60 ? '' : 's'}` : `${m} minutes`)

/**
 * Routes that work without a session. Returns null when the path is not one of them.
 * Every POST must carry the dashboard's x-crm header (checked by the caller).
 */
export async function publicAccountRoute(req: Request, env: Env, path: string): Promise<Response | null> {
  const ip = clientIp(req)

  if (path === '/api/session' && req.method === 'GET') {
    const user = await currentUser(env, req)
    const sec = await rules(env)
    return json({
      ok: true, user: user ? publicUser(await loadAccess(env, user)) : null, twoStep: user ? twoStepStatus(user, sec, skipTwoStep(env, req)) : null, setupNeeded: !user && (await userCount(env)) === 0,
      provider: (await resolveMail(env)).provider, passwordRules: { min: sec.passwordMin, mix: sec.passwordMix },
    })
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
    const problem = await newPasswordProblem(pw(b.password), email, await rules(env))
    if (problem) return fail(problem)
    // The person who sets up the portal is its first super admin.
    const res = await env.DB.prepare(`INSERT INTO users (email, name, role, super_admin) VALUES (?, ?, 'admin', 1)`).bind(email, name).run()
    await setPassword(env, Number(res.meta.last_row_id), pw(b.password))
    const user = await loadAccess(env, (await userById(env, Number(res.meta.last_row_id)))!)
    return json({ ok: true, user: publicUser(user) }, 201, { 'set-cookie': await createSession(env, user, req) })
  }

  // One sign-in form for everyone: which sides (team, employer, job seeker) this email or username
  // and password open. Nothing is signed in here: the page then signs in to the side chosen through
  // that side's own sign-in, with its own limits and records. A wrong password, or no account,
  // gets the same answer, and the work is the same either way.
  if (path === '/api/login/which' && req.method === 'POST') {
    const b = await body(req)
    const login = str(b.login ?? b.email, 254).toLowerCase()
    const password = pw(b.password)
    if (!login || !password) return fail('Enter your email or username, and your password.')
    if (await overLimit(env, `which:${ip}`, 30, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    if (await overLimit(env, `which-account:${login}`, 10, 900)) return fail('Too many attempts for this account. Try again in 15 minutes, or use “Forgot password?”.', 429)
    const sides: string[] = []
    const staff = login.includes('@') ? await userByEmail(env, login) : null
    if (await verifyPassword(staff && accountOpen(staff) ? staff : null, password)) sides.push('team')
    const col = login.includes('@') ? 'email' : 'username'
    const portal = (await env.DB.prepare(`SELECT kind, password_hash, password_salt, password_iterations FROM portal_accounts WHERE ${col} = ? AND status = 'active' AND password_hash IS NOT NULL`).bind(login)
      .all<{ kind: string; password_hash: string; password_salt: string; password_iterations: number | null }>()).results
    for (const kind of ['client', 'applicant']) {
      const a = portal.find((x) => x.kind === kind)
      if (await verifyPassword((a ?? null) as unknown as User | null, password)) sides.push(kind)
    }
    if (!sides.length) return fail('The email, username or password is not correct.', 401)
    return json({ ok: true, sides })
  }

  if (path === '/api/login' && req.method === 'POST') {
    const b = await body(req)
    const sec = await rules(env)
    const email = str(b.email, 254).toLowerCase()
    const wait = `Try again in ${minutesText(sec.lockoutMinutes)}`
    // Limit per connection and per account, so one address can't be guessed from many places.
    // Security events: who, from which address, and whether it worked. An unknown email is not recorded.
    const known = email ? await userByEmail(env, email) : null
    const failed = (action: string, why: string) => logActivity(env, known?.name ?? 'Unknown account', action, 'user', known?.id ?? null, why, { outcome: 'failure', category: 'security' })
    if (await overLimit(env, `login:${ip}`, Math.max(sec.lockoutAttempts, 10), sec.lockoutMinutes * 60)) { await failed('locked out', `Sign-ins from this address paused after too many attempts${known ? ` (last try: ${known.name})` : ''}`); return fail(`Too many attempts. ${wait}.`, 429) }
    if (email && (await overLimit(env, `login-account:${email}`, sec.lockoutAttempts, sec.lockoutMinutes * 60))) { if (known) await failed('locked out', `${known.name}: account locked for ${minutesText(sec.lockoutMinutes)} after too many failed sign-ins`); return fail(`Too many attempts for this account. ${wait}, or reset your password.`, 429) }
    const user = known
    const ok = await verifyPassword(user && accountOpen(user) ? user : null, pw(b.password))
    if (!ok || !user) { await failed('sign-in failed', user ? `${user.name}: ${accountOpen(user) ? 'wrong password' : 'account switched off or expired'}` : 'Sign-in with an email that has no account'); return fail('The email or password is not correct.', 401) }
    // Unused for too long (Settings → Security): switched off, an admin can turn it back on.
    if (sec.inactiveDays > 0 && user.role !== 'admin') {
      const last = Date.parse(user.last_login_at ?? user.password_changed_at ?? user.created_at)
      if (Date.now() - last > sec.inactiveDays * 86400e3) {
        await env.DB.prepare('UPDATE users SET active = 0 WHERE id = ?').bind(user.id).run()
        await logActivity(env, 'System', 'deactivated', 'user', user.id, `${user.name} was deactivated: not used for ${sec.inactiveDays} days`)
        return fail('This account was switched off because it had not been used for a while. Ask an admin to turn it back on.', 403)
      }
    }
    // Two-step sign-in on: the password was right, now the code (POST /api/login/two-step, twostep.ts).
    if (user.totp_at && !skipTwoStep(env, req)) return json({ ok: true, twoStep: true, ticket: await startTicket(env, user) })
    await env.DB.prepare('DELETE FROM rate_limits WHERE key = ?').bind(`login-account:${email}`).run()
    await logActivity(env, user.name, 'signed in', 'user', user.id, `${user.name} signed in`)
    return json({ ok: true, user: publicUser(await loadAccess(env, user)) }, 200, { 'set-cookie': await createSession(env, user, req) })
  }

  if (path === '/api/logout' && req.method === 'POST') {
    const who = await currentUser(env, req).catch(() => null)
    await endSession(env, req)
    if (who) await logActivity(env, who.name, 'signed out', 'user', who.id, `${who.name} signed out`)
    return json({ ok: true }, 200, { 'set-cookie': clearCookie() })
  }

  if (path === '/api/password/forgot' && req.method === 'POST') {
    const sec = await rules(env)
    const done = json({ ok: true, message: `If that email has an account, a reset link is on its way. It works for ${minutesText(sec.resetMinutes)}.` })
    if (await overLimit(env, `forgot:${ip}`, 5, 900)) return fail('Too many requests. Try again in 15 minutes.', 429)
    const email = str((await body(req)).email, 254).toLowerCase()
    if (!isEmail(email) || (await overLimit(env, `forgot-account:${email}`, 3, 900))) return done
    const user = await userByEmail(env, email)
    // Same answer whether or not the account exists, so the form can't be used to find accounts.
    if (!user || !accountOpen(user)) return done
    const token = await createLinkToken(env, user.id, user.password_hash ? 'reset' : 'invite')
    const mail = user.password_hash ? resetEmail(env, user.name, token, sec.resetMinutes) : inviteEmail(env, user.name, 'Your portal admin', token, sec.inviteDays)
    await sendMail(env, { to: user.email, subject: mail.subject, text: mail.text })
    return done
  }

  if (path === '/api/password/check' && req.method === 'POST') {
    if (await overLimit(env, `link:${ip}`, 30, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    const link = await checkLinkToken(env, str((await body(req)).token, 64))
    if (!link) return fail('This link has expired or has already been used. Ask for a new one.', 410)
    const sec = await rules(env)
    return json({ ok: true, kind: link.kind, name: link.name, email: link.email, passwordRules: { min: sec.passwordMin, mix: sec.passwordMix } })
  }

  if (path === '/api/password/set' && req.method === 'POST') {
    if (await overLimit(env, `link:${ip}`, 30, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    const b = await body(req)
    const token = str(b.token, 64)
    const link = await checkLinkToken(env, token)
    if (!link) return fail('This link has expired or has already been used. Ask for a new one.', 410)
    const problem = await newPasswordProblem(pw(b.password), link.email, await rules(env))
    if (problem) return fail(problem)
    await useLinkToken(env, token)
    await setPassword(env, link.id, pw(b.password))
    await endAllSessions(env, link.id)
    await logActivity(env, link.name, link.kind === 'reset' ? 'reset password' : 'set password', 'user', link.id, link.kind === 'reset' ? `${link.name} reset their password with an emailed link` : `${link.name} accepted the invitation and set a password`, { category: 'security' })
    if (link.kind === 'reset') {
      const mail = passwordChangedEmail(env, link.name)
      await sendMail(env, { to: link.email, subject: mail.subject, text: mail.text })
    }
    const user = await loadAccess(env, (await userById(env, link.id))!)
    // With two-step sign-in on, an emailed link alone never signs anyone in: they sign in with the new password and their code.
    if (user.totp_at) return json({ ok: true, signIn: true })
    return json({ ok: true, user: publicUser(user) }, 200, { 'set-cookie': await createSession(env, user, req) })
  }

  return null
}

// ---------- sessions ----------

interface SessionRow { token_hash: string; created_at: string; expires_at: string; last_seen_at: string | null; user_agent: string | null; ip: string | null }
const sessionsOf = (env: Env, userId: number) => env.DB.prepare('SELECT token_hash, created_at, expires_at, last_seen_at, user_agent, ip FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY COALESCE(last_seen_at, created_at) DESC')
  .bind(userId, nowIso()).all<SessionRow>()
/** A short, non-secret id for a session: the start of its hash. */
const sid = (hash: string) => hash.slice(0, 16)
const showSession = (s: SessionRow, current: string) => ({
  id: sid(s.token_hash), current: s.token_hash === current, created_at: s.created_at, expires_at: s.expires_at, last_seen_at: s.last_seen_at ?? s.created_at,
  device: device(s.user_agent ?? ''), ip: s.ip,
})
/** "Chrome on Windows" from a browser's user agent. */
function device(ua: string) {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ua ? 'A browser' : 'Unknown'
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? `${browser} on ${os}` : browser
}

// ---------- signed in ----------

function cleanPrefs(input: unknown, current: Prefs): Prefs {
  const p = (input ?? {}) as Record<string, unknown>
  return prefsOf({ prefs: JSON.stringify({ ...current, ...p }) })
}

function cleanOverrides(input: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  if (input && typeof input === 'object') for (const [k, v] of Object.entries(input as Record<string, unknown>)) if ((ALL as string[]).includes(k) && typeof v === 'boolean') out[k] = v
  return out
}

const dateOk = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

/** Routes for a signed-in user. Returns null when the path is not one of them. */
export async function accountRoute(req: Request, env: Env, path: string, me: User): Promise<Response | null> {
  if (path === '/api/me' && req.method === 'GET') {
    return json({ ok: true, user: publicUser(me), provider: (await resolveMail(env)).provider, catalogue: PERMISSIONS.map(([key, group, label, description]) => ({ key, group, label, description })) })
  }

  if (path === '/api/me' && req.method === 'PATCH') {
    const b = await body(req)
    // Settings → People: whether people may change their own details.
    if (!(await settings(env)).userDefaults.selfEdit && me.role !== 'admin' && (b.name !== undefined || b.job_title !== undefined || b.phone !== undefined)) {
      return fail('Your details are managed by an admin. Ask them to change them.', 403)
    }
    const name = b.name === undefined ? me.name : str(b.name, 80)
    if (!name) return fail('Enter your name.')
    const job = b.job_title === undefined ? me.job_title ?? '' : str(b.job_title, 80)
    const phone = b.phone === undefined ? me.phone ?? '' : str(b.phone, 40)
    const prefs = b.prefs === undefined ? prefsOf(me) : cleanPrefs(b.prefs, prefsOf(me))
    await env.DB.prepare('UPDATE users SET name = ?, job_title = ?, phone = ?, prefs = ? WHERE id = ?').bind(name, job || null, phone || null, JSON.stringify(prefs), me.id).run()
    return json({ ok: true, user: publicUser({ ...me, name, job_title: job, phone, prefs: JSON.stringify(prefs) }) })
  }

  if (path === '/api/me/calendar') return feedRoute(req, env, { kind: 'user', id: me.id })
  if (path === '/api/me/password' && req.method === 'POST') {
    const b = await body(req)
    if (await overLimit(env, `change-pw:${me.id}`, 10, 900)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    if (!(await verifyPassword(me, pw(b.current)))) return fail('Your current password is not correct.', 400)
    const problem = await newPasswordProblem(pw(b.password), me.email, await rules(env))
    if (problem) return fail(problem)
    await setPassword(env, me.id, pw(b.password))
    // Sign out everywhere else; keep this browser signed in with a fresh session.
    await endAllSessions(env, me.id)
    const mail = passwordChangedEmail(env, me.name)
    await sendMail(env, { to: me.email, subject: mail.subject, text: mail.text })
    await logActivity(env, me.name, 'changed password', 'user', me.id, `${me.name} changed their password`)
    return json({ ok: true }, 200, { 'set-cookie': await createSession(env, me, req) })
  }

  if (path === '/api/me/sessions' && req.method === 'GET') {
    const current = await sessionHash(req)
    return json({ ok: true, sessions: (await sessionsOf(env, me.id)).results.map((s) => showSession(s, current)) })
  }
  if (path === '/api/me/sessions/others' && req.method === 'POST') {
    const current = await sessionHash(req)
    const res = await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(me.id, current).run()
    return json({ ok: true, ended: res.meta.changes ?? 0 })
  }
  const ms = path.match(/^\/api\/me\/sessions\/([a-f0-9]{16})$/)
  if (ms && req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND substr(token_hash, 1, 16) = ?').bind(me.id, ms[1]).run()
    return json({ ok: true })
  }

  if (!path.startsWith('/api/users')) return null
  if (!can(me, 'users.manage')) return denied('user management')

  if (path === '/api/users' && req.method === 'GET') {
    const rows = await env.DB.prepare(`SELECT u.*, (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS sessions,
      (SELECT MAX(COALESCE(s.last_seen_at, s.created_at)) FROM sessions s WHERE s.user_id = u.id) AS last_seen
      FROM users u ORDER BY u.active DESC, u.name COLLATE NOCASE`).bind(nowIso()).all<User & { sessions: number; last_seen: string | null }>()
    const out = []
    for (const u of rows.results) {
      await loadAccess(env, u)
      out.push({ ...publicUser(u), sessions: u.sessions, last_seen: u.last_seen, exceptions: Object.keys(overrides(u)).length })
    }
    return json({ ok: true, users: out })
  }

  if (path === '/api/users' && req.method === 'POST') {
    const b = await body(req)
    const sec = await rules(env)
    const name = str(b.name, 80)
    const email = str(b.email, 254).toLowerCase()
    const roleKey = str(b.role, 40) || 'staff'
    const role = await roleOf(env, roleKey)
    if (!name) return fail('Enter their name.')
    if (!isEmail(email)) return fail('Enter a valid email address.')
    if (sec.allowedDomains.length && !sec.allowedDomains.includes(email.split('@')[1])) return fail(`Only addresses at ${sec.allowedDomains.map((d) => `@${d}`).join(', ')} can be invited (Settings → Security).`)
    if (!role) return fail('Choose a role.')
    if (me.role !== 'admin' && (role.key === 'admin' || !within(me, role.permissions))) return fail('You can only give someone a role with access you have yourself.', 403)
    if (await userByEmail(env, email)) return fail('Someone with that email already has an account.', 409)
    const expires = str(b.expires_on, 10)
    if (expires && !dateOk(expires)) return fail('Choose a valid end date.')
    const res = await env.DB.prepare('INSERT INTO users (email, name, role, job_title, expires_on) VALUES (?, ?, ?, ?, ?)')
      .bind(email, name, role.key, str(b.job_title, 80) || null, expires || null).run()
    const id = Number(res.meta.last_row_id)
    const token = await createLinkToken(env, id, 'invite')
    const mail = inviteEmail(env, name, me.name, token, sec.inviteDays, (await settings(env)).userDefaults.inviteNote)
    const sent = await sendMail(env, { to: email, subject: mail.subject, text: mail.text })
    await logActivity(env, me.name, 'invited', 'user', id, `Invited ${name} as ${role.name}`)
    // The admin also gets the link, to pass on another way if the email doesn't arrive.
    return json({ ok: true, user: publicUser(await loadAccess(env, (await userById(env, id))!)), link: passwordLink(env, token), delivery: sent.status }, 201)
  }

  const m = path.match(/^\/api\/users\/(\d+)(\/invite|\/signout|\/sessions)?$/)
  if (!m) return fail('Not found', 404)
  const user = await userById(env, Number(m[1]))
  if (!user) return fail('User not found', 404)
  await loadAccess(env, user)
  const self = user.id === me.id
  // Only admins change admins.
  if (user.role === 'admin' && me.role !== 'admin' && req.method !== 'GET') return fail('Only an admin can change another admin’s account.', 403)
  // Only super admins change super admins (a reset link, for one, would hand over their account).
  if (isSuper(user) && !isSuper(me) && req.method !== 'GET') return fail('Only a super admin can change a super admin’s account.', 403)

  if (!m[2] && req.method === 'GET') {
    const sessions = (await sessionsOf(env, user.id)).results.map((s) => showSession(s, ''))
    const role = await roleOf(env, user.role)
    return json({ ok: true, user: { ...publicUser(user), notes: user.notes ?? '' }, overrides: overrides(user), rolePermissions: role?.permissions ?? [], sessions })
  }

  if (m[2] === '/invite' && req.method === 'POST') {
    // Invite again (no password yet) or send a reset link.
    const sec = await rules(env)
    const kind = user.password_hash ? 'reset' : 'invite'
    const token = await createLinkToken(env, user.id, kind)
    const mail = kind === 'reset' ? resetEmail(env, user.name, token, sec.resetMinutes) : inviteEmail(env, user.name, me.name, token, sec.inviteDays, (await settings(env)).userDefaults.inviteNote)
    const sent = await sendMail(env, { to: user.email, subject: mail.subject, text: mail.text })
    await logActivity(env, me.name, kind === 'reset' ? 'sent reset link' : 're-invited', 'user', user.id, `${kind === 'reset' ? 'Sent a password reset link to' : 'Invited again:'} ${user.name}`)
    return json({ ok: true, link: passwordLink(env, token), kind, delivery: sent.status })
  }

  if ((m[2] === '/signout' && req.method === 'POST') || (m[2] === '/sessions' && req.method === 'DELETE')) {
    if (self) return fail('Use My account to sign out your own devices.')
    await endAllSessions(env, user.id)
    await logActivity(env, me.name, 'signed out', 'user', user.id, `Signed ${user.name} out everywhere`)
    return json({ ok: true })
  }

  if (!m[2] && req.method === 'PATCH') {
    const b = await body(req)
    const roleKey = b.role === undefined ? user.role : str(b.role, 40)
    const role = await roleOf(env, roleKey)
    const active = b.active === undefined ? !!user.active : b.active === true
    const name = b.name === undefined ? user.name : str(b.name, 80)
    const job = b.job_title === undefined ? user.job_title ?? '' : str(b.job_title, 80)
    const phone = b.phone === undefined ? user.phone ?? '' : str(b.phone, 40)
    const notes = b.notes === undefined ? user.notes ?? '' : clean(b.notes, 2000, true)
    const expires = b.expires_on === undefined ? user.expires_on ?? '' : str(b.expires_on, 10)
    const before = overrides(user)
    const ov = b.permissions === undefined ? before : cleanOverrides(b.permissions)
    const superBefore = isSuper(user)
    const superAfter = b.superAdmin === undefined ? superBefore && roleKey === 'admin' : b.superAdmin === true
    if (!role) return fail('Unknown role')
    if (!name) return fail('Enter their name.')
    if (expires && !dateOk(expires)) return fail('Choose a valid end date.')
    if (self && (role.key !== user.role || !active || expires !== (user.expires_on ?? '') || JSON.stringify(ov) !== JSON.stringify(before))) {
      return fail('You can’t change your own role, access or account dates. Ask another admin.')
    }
    if (self && superAfter !== superBefore) return fail('You can’t change your own super admin status. Ask another super admin.')
    // Website developer (and any other personal permission) and super admin: only a super admin gives or takes them.
    const personalChanged = Object.keys({ ...before, ...ov }).some((k) => isPersonal(k) && before[k] !== ov[k])
    if ((personalChanged || superAfter !== superBefore) && !isSuper(me)) return fail('Only a super admin can give or take away Website developer, or make someone a super admin.', 403)
    if (superAfter && role.key !== 'admin') return fail('A super admin must have the Admin role.')
    if (superBefore && (!superAfter || !active)) {
      const supers = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND super_admin = 1 AND active = 1`).first<{ n: number }>())?.n ?? 0
      if (supers <= 1) return fail('The portal needs at least one super admin. Make someone else a super admin first.')
    }
    if (me.role !== 'admin') {
      if (role.key === 'admin' && user.role !== 'admin') return fail('Only an admin can make someone an admin.', 403)
      if (role.key !== user.role && !within(me, role.permissions)) return fail('You can only give someone a role with access you have yourself.', 403)
      const changed = Object.keys({ ...before, ...ov }).filter((k) => before[k] !== ov[k])
      if (!within(me, changed)) return fail('You can only allow or deny access you have yourself.', 403)
    }
    if (user.role === 'admin' && user.active && (role.key !== 'admin' || !active || (expires && expires < nowIso().slice(0, 10)))) {
      const admins = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1`).first<{ n: number }>())?.n ?? 0
      if (admins <= 1) return fail('The portal needs at least one admin.')
    }
    await env.DB.prepare('UPDATE users SET name = ?, role = ?, active = ?, job_title = ?, phone = ?, notes = ?, expires_on = ?, permissions = ?, super_admin = ? WHERE id = ?')
      .bind(name, role.key, active ? 1 : 0, job || null, phone || null, notes || null, expires || null, Object.keys(ov).length ? JSON.stringify(ov) : null, superAfter ? 1 : 0, user.id).run()
    if (!active) await endAllSessions(env, user.id)
    const all = await roles(env)
    const ovText = (o: Record<string, boolean>) => Object.entries(o).map(([k, v]) => `${v ? '+' : '-'}${k}`).sort().join(' ')
    const what = [
      name !== user.name && `renamed to ${name}`,
      role.key !== user.role && `role ${all.get(user.role)?.name ?? user.role} → ${role.name}`,
      active !== !!user.active && (active ? 'reactivated' : 'deactivated'),
      expires !== (user.expires_on ?? '') && (expires ? `access until ${expires}` : 'no end date'),
      ovText(ov) !== ovText(before) && `access exceptions: ${ovText(ov) || 'none'}`,
      superAfter !== superBefore && (superAfter ? 'made a super admin' : 'no longer a super admin'),
      (job !== (user.job_title ?? '') || phone !== (user.phone ?? '') || notes !== (user.notes ?? '')) && 'profile details',
    ].filter(Boolean)
    const changes = [
      { field: 'Name', from: user.name, to: name },
      { field: 'Role', from: all.get(user.role)?.name ?? user.role, to: role.name },
      { field: 'Account', from: user.active ? 'Active' : 'Switched off', to: active ? 'Active' : 'Switched off' },
      { field: 'Access until', from: user.expires_on, to: expires || null },
      { field: 'Access exceptions', from: ovText(before) || null, to: ovText(ov) || null },
      { field: 'Super admin', from: superBefore ? 'Yes' : 'No', to: superAfter ? 'Yes' : 'No' },
      { field: 'Job title', from: user.job_title, to: job || null },
      { field: 'Phone', from: user.phone, to: phone || null },
    ]
    // A change of role or access is a security event too.
    const sensitive = role.key !== user.role || active !== !!user.active || ovText(ov) !== ovText(before) || superAfter !== superBefore
    if (what.length) await logActivity(env, me.name, 'updated', 'user', user.id, `${user.name}: ${what.join(', ')}`, { changes, category: sensitive ? 'security' : 'users' })
    return json({ ok: true })
  }

  if (!m[2] && req.method === 'DELETE') {
    // Only invitations nobody accepted: people who have worked in the portal are deactivated instead, so their history stays.
    if (user.password_hash) return fail('People who have signed in can’t be deleted, so their history stays. Deactivate them instead.')
    await env.DB.batch([
      env.DB.prepare('DELETE FROM password_tokens WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
    ])
    await logActivity(env, me.name, 'deleted', 'user', user.id, `Withdrew the invitation for ${user.name} (${user.email})`)
    return json({ ok: true })
  }

  return fail('Not found', 404)
}
