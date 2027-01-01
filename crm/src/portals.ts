// Portals for people outside the team (pages in public/: account.html, client.html).
//
// Ways in (both portals). The default is an email address or username with a password; people
// create one with "Create account" (name, email, username, password), confirmed by a link we email.
// Also: a one-click link and 6-digit code by email (also the way back in after a forgotten
// password), and Google or LinkedIn (matched by the provider's verified email address).
// Any first sign-in creates the account.
//
// Employers can sign up themselves: their client account starts with no company ("pending"). They
// can only send their company details until the team links the account to a company
// (Companies → Employer sign-ups), so nobody sees a company's candidates without the team's say.
//
//  - Applicants: anyone signs in with their email (a code, link, password, Google or LinkedIn). They see all
//    their applications, keep a profile and a CV, apply to open vacancies with them, and choose job
//    alerts. Each application still opens on its private page (/my-application#<token>).
//  - Client employers: people at a client company, invited by the team (Contacts → company →
//    Client portal). They see only their company's vacancies, the candidates the team has shared,
//    give feedback on them, and ask for a new vacancy.
//
// Sessions: a random token in an HttpOnly, Secure, SameSite=Lax cookie (avg_portal), stored as a
// hash, separate from staff sessions. Changes need the header x-portal: 1, which other sites
// can't send without permission. Codes are 6 digits, kept as a hash, valid for 10 minutes and
// 5 tries; requests are rate-limited by connection and by address.
import { aiFor } from './ai'
import { feedRoute } from './scheduling'
import { logActivity } from './activity'
import { type User, hashPassword, newPasswordProblem, sha256, verifyPassword } from './auth'
import { deleteBlob, fileLimit, openBlob, putBlob } from './blobs'
import { getEnquiry, logEvent, stageOf, type EnquiryRow } from './enquiries'
import { addMonths, publicStep, today as nairobiToday, wantedDocs } from './ats'
import { MAIL_EVENTS, PERSON_DEFAULTS, tellEmployer, type MailPrefs } from './employer-mail'
import { clientBilling } from './payments'
import { draftFirstJob, firstJobInput, postFirstJob, companyPlan, companySettings, saveCompanySettings, demoCandidate, demoEmployer, demoEmployerList, employerData, employerRoute } from './employer'
import { sendMail } from './mail'
import { readQuiet, readSummary, timingFor, type TimingPrefs } from './mail-timing'
import { phoneRoute, phoneStatus } from './phone'
import { notify } from './notify'
import { can, denied } from './permissions'
import { AI_LIMITS, cleanPageSet, companyPolicy, employerPolicy, hiddenSettings, ownRules, ruleAccepts, RULES, ruleValue, ruleWords, PLAN_FEATURES, PORTAL_PAGES, save as saveSettings, settings, type EmployerPlan, type PlanFeature, type PortalPageSet, type Settings } from './settings'
import { type Env, clean, clientIp, fail, isEmail, json, nowIso, overLimit, randomHex } from './util'

type Kind = 'applicant' | 'client'
export interface Account {
  id: number; kind: Kind; email: string; name: string | null; contact_id: number | null; company_id: number | null; job_title: string | null
  status: string; prefs: string | null; alerts_sent_at: string | null; invited_by: string | null; created_at: string; last_seen_at: string | null
  password_hash: string | null; password_salt: string | null; password_iterations: number | null; password_set_at: string | null
  signup: string | null; signup_at: string | null; username: string | null; demo: number; client_role: string
  photo: string | null; photo_at: string | null
  /** Set when a team member opened this portal as the person ("Open as"): who they are. */
  staff_id?: number | null; staff_name?: string | null
}
type Submit = (env: Env, ctx: ExecutionContext, data: FormData, opts: { savedCv?: { key: string; name: string; size: number; type: string } | null; source?: string }) =>
  Promise<{ ref: string; contactId: number | null } | { error: string; status: number }>

const COOKIE = 'avg_portal'
const DAYS: Record<Kind, number> = { applicant: 30, client: 7 }
const CODE_MINUTES = 10
const parse = <T>(s: string | null | undefined, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback } catch { return fallback } }
const crm = (env: Env) => env.CRM_URL.replace(/\/$/, '')
const site = (env: Env) => (env.SITE_ORIGIN ?? '').split(',')[0]?.trim().replace(/\/$/, '') || crm(env)
const CV_TYPES: Record<string, { mime: string; magic: number[] }> = {
  pdf: { mime: 'application/pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: [0x50, 0x4b, 0x03, 0x04] },
  doc: { mime: 'application/msword', magic: [0xd0, 0xcf, 0x11, 0xe0] },
}
const fileHeaders = (name: string, type: string) => ({
  'content-type': type, 'content-disposition': `attachment; filename="${name.replace(/["\\\r\n]/g, '_')}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store',
})
/** How a person outside the team is named in the log and on the conversation. */
const who = (a: Account, company = '') => `${a.name || a.email} (${a.kind === 'client' ? company || 'client' : 'applicant'})${a.staff_name ? `, by ${a.staff_name} (team)` : ''}`

/**
 * The pages this person's portal shows (Admin → Portals → Portal pages). Employers: their company's own
 * choice when the team made one (which pages; names add to the defaults), otherwise the defaults.
 */
async function pagesFor(env: Env, s: Settings, a: Account): Promise<PortalPageSet> {
  const base = cleanPageSet(a.kind, s.portalPages?.[a.kind])
  if (a.kind !== 'client' || !a.company_id) return base
  const row = await env.DB.prepare('SELECT portal_pages FROM companies WHERE id = ?').bind(a.company_id).first<{ portal_pages: string | null }>()
  if (!row?.portal_pages) return base
  let own: PortalPageSet
  try { own = cleanPageSet('client', JSON.parse(row.portal_pages)) } catch { return base }
  return { hidden: own.hidden, labels: { ...base.labels, ...own.labels } }
}

// ---------------- sessions ----------------

const cookieValue = (req: Request) => (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? ''
const setCookie = (token: string, days: number) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${days * 86400}`
const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`

async function currentAccount(env: Env, req: Request): Promise<Account | null> {
  const token = cookieValue(req)
  if (!/^[a-f0-9]{64}$/.test(token)) return null
  const a = await env.DB.prepare(`SELECT a.*, s.staff_id, s.staff_name FROM portal_sessions s JOIN portal_accounts a ON a.id = s.account_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND a.status = 'active'`).bind(await sha256(token), nowIso()).first<Account>()
  // A team member looking in ("Open as") doesn't count as the person being active.
  if (a && !a.staff_id && (!a.last_seen_at || Date.now() - Date.parse(a.last_seen_at) > 3600e3)) await env.DB.prepare('UPDATE portal_accounts SET last_seen_at = ? WHERE id = ?').bind(nowIso(), a.id).run()
  return a
}

async function startSession(env: Env, a: Account, req: Request) {
  const token = randomHex(32)
  const days = DAYS[a.kind]
  await env.DB.batch([
    env.DB.prepare('INSERT INTO portal_sessions (token_hash, account_id, expires_at, user_agent) VALUES (?, ?, ?, ?)')
      .bind(await sha256(token), a.id, new Date(Date.now() + days * 86400e3).toISOString(), (req.headers.get('user-agent') ?? '').slice(0, 200)),
    env.DB.prepare('UPDATE portal_accounts SET last_seen_at = ? WHERE id = ?').bind(nowIso(), a.id),
    // At most 5 devices: the oldest sign-ins end.
    env.DB.prepare(`DELETE FROM portal_sessions WHERE account_id = ? AND token_hash NOT IN (SELECT token_hash FROM portal_sessions WHERE account_id = ? ORDER BY created_at DESC LIMIT 5)`).bind(a.id, a.id),
  ])
  return setCookie(token, days)
}

const codeHash = (kind: Kind, email: string, code: string) => sha256(`${kind}:${email}:${code}`)

/** Emails a sign-in code and a one-click link. Anyone may ask: signing in the first time creates the account. */
async function sendCode(req: Request, env: Env, b: Record<string, unknown>) {
  const kind: Kind = b.kind === 'client' ? 'client' : 'applicant'
  const email = clean(b.email, 254).toLowerCase()
  if (!isEmail(email)) return fail('Enter a valid email address.')
  if (await overLimit(env, `pcode-ip:${clientIp(req)}`, 20, 3600)) return fail('Too many codes asked for from this connection. Please try again later.', 429)
  if (await overLimit(env, `pcode:${kind}:${email}`, 5, 900)) return fail('Several codes have already been sent to this address. Please check your email, or try again in 15 minutes.', 429)
  const done = json({ ok: true, sent: true })
  if (isDemo(email)) return done
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM portal_codes WHERE kind = ? AND email = ? AND id NOT IN (SELECT id FROM portal_codes WHERE kind = ? AND email = ? ORDER BY id DESC LIMIT 2)`).bind(kind, email, kind, email),
    env.DB.prepare('INSERT INTO portal_codes (kind, email, code_hash, expires_at) VALUES (?, ?, ?, ?)').bind(kind, email, await codeHash(kind, email, code), new Date(Date.now() + CODE_MINUTES * 60e3).toISOString()),
  ])
  // The same email carries a one-click link: a separate single-use token, kept as a hash.
  const link = randomHex(32)
  await env.DB.prepare('INSERT INTO portal_links (token_hash, kind, email, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(link), kind, email, new Date(Date.now() + CODE_MINUTES * 60e3).toISOString()).run()
  const s = await settings(env)
  const page = kind === 'client' ? 'client portal' : 'applicant account'
  const url = `${crm(env)}/${kind === 'client' ? 'client' : 'account'}#signin=${link}`
  await sendMail(env, {
    to: email,
    subject: `${code} is your ${s.senderName} sign-in code`,
    text: `Your code to sign in to your ${s.senderName} ${page} is:\n\n${code}\n\nOr sign in with one click:\n${url}\n\nThe code and the link work for ${CODE_MINUTES} minutes, once. If you didn't ask for them, you can ignore this email: nobody can sign in without them.\n\n${s.senderName}`,
  }).catch((err) => console.error('portal code', err))
  return done
}

async function verifyCode(req: Request, env: Env, b: Record<string, unknown>) {
  const kind: Kind = b.kind === 'client' ? 'client' : 'applicant'
  const email = clean(b.email, 254).toLowerCase()
  const code = clean(b.code, 12).replace(/\D/g, '')
  if (!isEmail(email) || code.length !== 6) return fail('Enter the 6-digit code from the email.')
  if (await overLimit(env, `pverify-ip:${clientIp(req)}`, 30, 3600)) return fail('Too many tries from this connection. Please try again later.', 429)
  const rows = (await env.DB.prepare('SELECT id, code_hash, attempts FROM portal_codes WHERE kind = ? AND email = ? AND expires_at > ? ORDER BY id DESC LIMIT 3')
    .bind(kind, email, nowIso()).all<{ id: number; code_hash: string; attempts: number }>()).results
  const usable = rows.filter((r) => r.attempts < 5)
  const hash = await codeHash(kind, email, code)
  if (!usable.some((r) => r.code_hash === hash)) {
    if (rows.length) await env.DB.prepare(`UPDATE portal_codes SET attempts = attempts + 1 WHERE kind = ? AND email = ?`).bind(kind, email).run()
    return fail(rows.length && !usable.length ? 'Too many wrong tries. Ask for a new code.' : 'That code is not right, or it has expired. Check the latest email, or ask for a new code.')
  }
  await env.DB.prepare('DELETE FROM portal_codes WHERE kind = ? AND email = ?').bind(kind, email).run()
  const r = await finishSignIn(env, req, kind, email, 'an emailed code')
  return 'error' in r ? fail(r.error, r.status) : json({ ok: true, kind }, 200, { 'set-cookie': r.cookie })
}

const PAUSED = 'Access for this address is paused. Please contact us if you think this is a mistake.'

/**
 * The end of every sign-in method, once the email address is proven. The first sign-in creates the
 * account: an applicant's is linked to their contact record; a new employer's starts pending.
 */
async function finishSignIn(env: Env, req: Request, kind: Kind, email: string, method: string, name = ''): Promise<{ error: string; status: number } | { cookie: string; account: Account }> {
  if (kind === 'applicant') {
    await env.DB.prepare(`INSERT INTO portal_accounts (kind, email, contact_id, name) VALUES ('applicant', ?, (SELECT id FROM contacts WHERE email = ?), COALESCE((SELECT name FROM contacts WHERE email = ?), NULLIF(?, '')))
      ON CONFLICT(kind, email) DO UPDATE SET contact_id = COALESCE(portal_accounts.contact_id, excluded.contact_id), name = COALESCE(portal_accounts.name, excluded.name)`).bind(email, email, email, name).run()
  } else {
    await env.DB.prepare(`INSERT INTO portal_accounts (kind, email, name) VALUES ('client', ?, NULLIF(?, '')) ON CONFLICT(kind, email) DO NOTHING`).bind(email, name).run()
  }
  const a = await env.DB.prepare(`SELECT * FROM portal_accounts WHERE kind = ? AND email = ? AND status = 'active'`).bind(kind, email).first<Account>()
  if (!a) return { error: PAUSED, status: 403 }
  const cookie = await startSession(env, a, req)
  if (a.demo) return { cookie, account: a }
  await logActivity(env, who(a), 'login', kind === 'client' ? 'company' : 'contact', kind === 'client' ? a.company_id : a.contact_id,
    `Signed in to the ${kind === 'client' ? (a.company_id ? 'client portal' : 'client portal (sign-up waiting for approval)') : 'applicant account'} with ${method}`, { source: 'website' })
  return { cookie, account: a }
}

/** The one-click link from the code email: single use, same lifetime as the code. */
async function verifyLink(req: Request, env: Env, b: Record<string, unknown>) {
  const token = clean(b.token, 80)
  if (!/^[a-f0-9]{64}$/.test(token)) return fail('This sign-in link is not complete. Please ask for a new one.')
  if (await overLimit(env, `plink-ip:${clientIp(req)}`, 30, 3600)) return fail('Too many tries from this connection. Please try again later.', 429)
  const hash = await sha256(token)
  const row = await env.DB.prepare('SELECT kind, email, data FROM portal_links WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?').bind(hash, nowIso()).first<{ kind: Kind; email: string; data: string | null }>()
  if (!row) return fail('This link has expired or was already used. Please sign in, or create your account again.')
  await env.DB.batch([
    env.DB.prepare('UPDATE portal_links SET used_at = ? WHERE token_hash = ?').bind(nowIso(), hash),
    // The code sent with it is spent too.
    env.DB.prepare('DELETE FROM portal_codes WHERE kind = ? AND email = ?').bind(row.kind, row.email),
  ])
  const su = parse<SignupData | null>(row.data, null)
  const r = await finishSignIn(env, req, row.kind, row.email, su ? 'the link confirming their new account' : 'an emailed link', su?.name ?? '')
  if ('error' in r) return fail(r.error, r.status)
  let usernameTaken = false
  if (su) {
    // The account now exists: give it the username and password chosen when signing up.
    const a = r.account
    usernameTaken = !!(await env.DB.prepare('SELECT 1 FROM portal_accounts WHERE kind = ? AND username = ? AND id <> ?').bind(a.kind, su.username, a.id).first())
    await env.DB.prepare(`UPDATE portal_accounts SET name = COALESCE(name, NULLIF(?, '')), username = CASE WHEN ? THEN username ELSE ? END,
      password_hash = ?, password_salt = ?, password_iterations = ?, password_set_at = ? WHERE id = ?`)
      .bind(su.name, usernameTaken ? 1 : 0, su.username, su.hash, su.salt, su.iterations, nowIso(), a.id).run()
  }
  return json({ ok: true, kind: row.kind, created: !!su, usernameTaken }, 200, { 'set-cookie': r.cookie })
}

// ---------------- create an account (username and password) ----------------

interface SignupData { name: string; username: string; hash: string; salt: string; iterations: number }
const SIGNUP_MINUTES = 60
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,29}$/
const usernameProblem = (u: string) => !USERNAME.test(u) ? 'Choose a username of 3 to 30 letters or numbers (dots, dashes and underscores are fine too).' : null

/**
 * "Create account": checks the details, then emails a link to confirm the address. Nothing is
 * created until the link is opened (verifyLink). The answer never says whether the address is
 * already registered: that email simply signs them in and sets the new password.
 */
async function signUp(req: Request, env: Env, b: Record<string, unknown>) {
  const kind: Kind = b.kind === 'client' ? 'client' : 'applicant'
  const name = clean(b.name, 120)
  const email = clean(b.email, 254).toLowerCase()
  const username = clean(b.username, 30).toLowerCase()
  const password = typeof b.password === 'string' ? b.password : ''
  if (!name) return fail('Enter your full name.')
  if (!isEmail(email)) return fail('Enter a valid email address.')
  if (isDemo(email) || username.startsWith('demo.')) return fail('Please choose another username and email address.')
  const uProblem = usernameProblem(username)
  if (uProblem) return fail(uProblem)
  const problem = await newPasswordProblem(password, email)
  if (problem) return fail(problem)
  if (await overLimit(env, `psignup-ip:${clientIp(req)}`, 10, 3600)) return fail('Too many sign-ups from this connection. Please try again later.', 429)
  if (await overLimit(env, `psignup:${kind}:${email}`, 4, 3600)) return fail('We have already sent several emails to this address. Please check your inbox, or try again in an hour.', 429)
  const taken = await env.DB.prepare('SELECT 1 FROM portal_accounts WHERE kind = ? AND username = ? AND email <> ?').bind(kind, username, email).first()
  if (taken) return fail('That username is taken. Please choose another.')
  const h = await hashPassword(password)
  const data: SignupData = { name, username, hash: h.hash, salt: h.salt, iterations: h.iterations }
  const token = randomHex(32)
  await env.DB.prepare('INSERT INTO portal_links (token_hash, kind, email, expires_at, data) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), kind, email, new Date(Date.now() + SIGNUP_MINUTES * 60e3).toISOString(), JSON.stringify(data)).run()
  const s = await settings(env)
  const url = `${crm(env)}/${kind === 'client' ? 'client' : 'account'}#signin=${token}`
  const page = kind === 'client' ? 'employer account' : 'applicant account'
  await sendMail(env, {
    to: email,
    subject: `Confirm your email for ${s.senderName}`,
    text: `Dear ${name.split(/\s+/)[0]},\n\nWelcome to ${s.senderName}. Please confirm your email address to finish creating your ${page}:\n\n${url}\n\nThe link works for ${SIGNUP_MINUTES} minutes, once. Afterwards you can sign in with your username (${username}) or this email address, and your password.${kind === 'client' ? ' We then ask a few questions about your company and confirm your access by hand.' : ''}\n\nIf you didn't create an account, you can ignore this email.\n\n${s.senderName}`,
  }).catch((err) => console.error('portal signup', err))
  return json({ ok: true, sent: true })
}

/** People who set a password can use it instead of a code. Same answer for unknown addresses. */
async function passwordSignIn(req: Request, env: Env, b: Record<string, unknown>) {
  const kind: Kind = b.kind === 'client' ? 'client' : 'applicant'
  // An email address or a username.
  const login = clean(b.login ?? b.email, 254).toLowerCase()
  const password = typeof b.password === 'string' ? b.password : ''
  if (!login || !password) return fail('Enter your email or username, and your password.')
  if (await overLimit(env, `ppw-ip:${clientIp(req)}`, 30, 3600)) return fail('Too many tries from this connection. Please try again later.', 429)
  if (await overLimit(env, `ppw:${login}`, 8, 900)) return fail('Too many tries for this account. Use “Forgot password?” to get a sign-in link, or try again in 15 minutes.', 429)
  const a = await env.DB.prepare(`SELECT * FROM portal_accounts WHERE kind = ? AND ${login.includes('@') ? 'email' : 'username'} = ? AND status = 'active'`).bind(kind, login).first<Account>()
  const email = a?.email ?? ''
  // verifyPassword does the same work without a password, so timing doesn't reveal accounts.
  const ok = await verifyPassword((a?.password_hash ? a : null) as unknown as User | null, password)
  if (!ok || !a) return fail('The email, username or password is not correct. Forgot your password? Get a sign-in link instead.', 401)
  const r = await finishSignIn(env, req, kind, email, 'a password')
  return 'error' in r ? fail(r.error, r.status) : json({ ok: true, kind }, 200, { 'set-cookie': r.cookie })
}

// ---------------- Google and LinkedIn ----------------
// Standard OAuth 2.0 / OpenID Connect code flow. A random state, kept in a short-lived HttpOnly
// cookie with the portal and where to return, protects the round trip. Only an email address the
// provider marks as verified is accepted; nothing else from the provider is stored.

type Provider = 'google' | 'linkedin'
const PROVIDERS: Record<Provider, { label: string; auth: string; token: string; userinfo: string; scope: string; id: (e: Env) => string | undefined; secret: (e: Env) => string | undefined }> = {
  google: {
    label: 'Google', auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
    userinfo: 'https://openidconnect.googleapis.com/v1/userinfo', scope: 'openid email profile',
    id: (e) => e.GOOGLE_CLIENT_ID, secret: (e) => e.GOOGLE_CLIENT_SECRET,
  },
  linkedin: {
    label: 'LinkedIn', auth: 'https://www.linkedin.com/oauth/v2/authorization', token: 'https://www.linkedin.com/oauth/v2/accessToken',
    userinfo: 'https://api.linkedin.com/v2/userinfo', scope: 'openid profile email',
    id: (e) => e.LINKEDIN_CLIENT_ID, secret: (e) => e.LINKEDIN_CLIENT_SECRET,
  },
}
const OAUTH_COOKIE = 'avg_oauth'
const providerOn = (env: Env, p: Provider) => !!(PROVIDERS[p].id(env) && PROVIDERS[p].secret(env))
const callbackUrl = (env: Env, p: Provider) => `${crm(env)}/api/p/oauth/${p}/callback`
const portalPage = (env: Env, kind: Kind) => `${crm(env)}/${kind === 'client' ? 'client' : 'account'}`

/** Which sign-in methods the pages should offer. */
export const signInMethods = (env: Env) => ({ google: providerOn(env, 'google'), linkedin: providerOn(env, 'linkedin') })

async function oauthStart(req: Request, env: Env, p: Provider, url: URL) {
  const kind: Kind = url.searchParams.get('kind') === 'client' ? 'client' : 'applicant'
  if (!providerOn(env, p)) return Response.redirect(`${portalPage(env, kind)}#signin-error=${encodeURIComponent(`Signing in with ${PROVIDERS[p].label} is not set up.`)}`, 302)
  if (await overLimit(env, `poauth-ip:${clientIp(req)}`, 30, 3600)) return Response.redirect(`${portalPage(env, kind)}#signin-error=${encodeURIComponent('Too many tries from this connection. Please try again later.')}`, 302)
  // Where to land afterwards: a tab or #apply=<slug>, nothing else.
  const back = (url.searchParams.get('back') ?? '').replace(/[^\w=-]/g, '').slice(0, 100)
  const state = randomHex(16)
  const q = new URLSearchParams({ response_type: 'code', client_id: PROVIDERS[p].id(env)!, redirect_uri: callbackUrl(env, p), scope: PROVIDERS[p].scope, state })
  if (p === 'google') q.set('prompt', 'select_account')
  return new Response(null, {
    status: 302,
    headers: {
      location: `${PROVIDERS[p].auth}?${q}`,
      'set-cookie': `${OAUTH_COOKIE}=${state}.${kind}.${p}.${back}; Path=/api/p/oauth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
      'cache-control': 'no-store',
    },
  })
}

async function oauthCallback(req: Request, env: Env, p: Provider, url: URL) {
  const raw = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${OAUTH_COOKIE}=`))?.slice(OAUTH_COOKIE.length + 1) ?? ''
  const [state, kindRaw, provider, back = ''] = raw.split('.')
  const kind: Kind = kindRaw === 'client' ? 'client' : 'applicant'
  const clear = `${OAUTH_COOKIE}=; Path=/api/p/oauth; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
  const bounce = (msg: string) => new Response(null, { status: 302, headers: { location: `${portalPage(env, kind)}#signin-error=${encodeURIComponent(msg)}`, 'set-cookie': clear, 'cache-control': 'no-store' } })
  if (url.searchParams.get('error')) return bounce(`Signing in with ${PROVIDERS[p].label} was cancelled.`)
  const code = url.searchParams.get('code') ?? ''
  if (!state || provider !== p || url.searchParams.get('state') !== state || !code || !providerOn(env, p)) return bounce('That sign-in took too long or was interrupted. Please try again.')
  try {
    const tok = await fetch(PROVIDERS[p].token, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: callbackUrl(env, p), client_id: PROVIDERS[p].id(env)!, client_secret: PROVIDERS[p].secret(env)! }),
    }).then((r) => r.json() as Promise<{ access_token?: string }>)
    if (!tok.access_token) return bounce(`${PROVIDERS[p].label} did not confirm the sign-in. Please try again.`)
    const me = await fetch(PROVIDERS[p].userinfo, { headers: { authorization: `Bearer ${tok.access_token}` } })
      .then((r) => r.json() as Promise<{ email?: string; email_verified?: boolean | string; name?: string }>)
    const email = clean(me.email, 254).toLowerCase()
    if (!isEmail(email) || !(me.email_verified === true || me.email_verified === 'true')) return bounce(`Your ${PROVIDERS[p].label} account has no verified email address. Please sign in with an emailed code instead.`)
    const r = await finishSignIn(env, req, kind, email, PROVIDERS[p].label, clean(me.name, 120))
    if ('error' in r) return bounce(r.error)
    const headers = new Headers({ location: `${portalPage(env, kind)}${back ? `#${back}` : ''}`, 'cache-control': 'no-store' })
    headers.append('set-cookie', r.cookie)
    headers.append('set-cookie', clear)
    return new Response(null, { status: 302, headers })
  } catch (err) {
    console.error('oauth', p, err)
    return bounce(`We couldn't reach ${PROVIDERS[p].label}. Please try again, or sign in with an emailed code.`)
  }
}

// ---------------- the public routes ----------------

export async function portalRoute(req: Request, env: Env, url: URL, ctx: ExecutionContext, submit: Submit): Promise<Response> {
  const path = url.pathname.replace(/\/$/, '')
  const get = req.method === 'GET'
  if (!get && req.headers.get('x-portal') !== '1') return fail('Not allowed', 403)
  // A ceiling per connection against floods (sign-in, codes and sign-up have their own, tighter ones).
  // Not counted: "who is signed in?", which every page of every portal asks once, the team's included.
  // An office shares one connection, so the ceiling allows for a team working at once.
  const lookup = get && (path === '/api/p/me' || path === '/api/p/methods')
  if (!lookup && (await overLimit(env, `portal:${clientIp(req)}`, 3000, 3600))) return fail('Too many requests. Please try again in a while.', 429)
  const body = async () => (req.headers.get('content-type')?.includes('application/json') ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {})

  if (path === '/api/p/code' && req.method === 'POST') return sendCode(req, env, await body())
  if (path === '/api/p/verify' && req.method === 'POST') return verifyCode(req, env, await body())
  if (path === '/api/p/link' && req.method === 'POST') return verifyLink(req, env, await body())
  if (path === '/api/p/password' && req.method === 'POST') return passwordSignIn(req, env, await body())
  if (path === '/api/p/signup' && req.method === 'POST') return signUp(req, env, await body())
  if (path === '/api/p/methods' && get) return json({ ok: true, ...signInMethods(env), site: site(env) })
  const oauth = path.match(/^\/api\/p\/oauth\/(google|linkedin)\/(start|callback)$/)
  if (oauth && get) return oauth[2] === 'start' ? oauthStart(req, env, oauth[1] as Provider, url) : oauthCallback(req, env, oauth[1] as Provider, url)
  if (path === '/api/p/signout' && req.method === 'POST') {
    const token = cookieValue(req)
    if (/^[a-f0-9]{64}$/.test(token)) await env.DB.prepare('DELETE FROM portal_sessions WHERE token_hash = ?').bind(await sha256(token)).run()
    return json({ ok: true }, 200, { 'set-cookie': clearCookie() })
  }
  const a = await currentAccount(env, req)
  // Who is signed in (kind null: nobody). Asked by the pages before anything else, so it never fails.
  if (path === '/api/p/me' && get) {
    if (!a) return json({ ok: true, kind: null })
    const s = await settings(env)
    const dual = !a.demo && s.portalAccess.dualProfiles
    const o = dual ? await otherProfile(env, a) : null
    return json({ ok: true, kind: a.kind, email: a.email, name: a.name, dual, other: o ? { kind: o.kind, pending: o.kind === 'client' && !o.company_id, paused: o.status !== 'active' } : null,
      staff: a.staff_name || null, pages: await pagesFor(env, s, a), ...meSettings(a) })
  }
  if (!a) return fail('Please sign in.', 401, { 'set-cookie': clearCookie() })
  // Demo accounts look at things but never change anything.
  if (a.demo) return demoRoute(req, env, path, a)
  // A team member using "Open as" acts for the person, but can't change how they sign in, close
  // their account or switch them to another profile: those stay the person's own.
  if (a.staff_id && (/\/password$/.test(path) || (path === '/api/p/applicant' && req.method === 'DELETE') || path === '/api/p/switch')) {
    return fail('Only the person can do this themselves. You opened this portal as them from the team portal.', 403)
  }
  if (path === '/api/p/switch' && req.method === 'POST') return switchProfile(req, env, a, await body())
  const mine = await settingsRoute(req, env, path, a, body)
  if (mine) return mine
  if (a.kind === 'applicant' && path.startsWith('/api/p/applicant')) return applicantRoute(req, env, path, a, ctx, submit, body)
  if (a.kind === 'client' && path.startsWith('/api/p/client')) return clientRoute(req, env, path, a, body)
  return fail('Not found', 404)
}

/**
 * An optional password, as another way in (POST sets or changes it, DELETE removes it). The other
 * ways to sign in keep working either way. Returns an error response, or null when done.
 */
async function passwordChange(env: Env, req: Request, a: Account, body: () => Promise<Record<string, unknown>>, me: string): Promise<Response | null> {
  const target = a.kind === 'client' ? 'company' : 'contact'
  const id = a.kind === 'client' ? a.company_id : a.contact_id
  if (req.method === 'DELETE') {
    await env.DB.prepare('UPDATE portal_accounts SET password_hash = NULL, password_salt = NULL, password_iterations = NULL, password_set_at = NULL WHERE id = ?').bind(a.id).run()
    a.password_hash = null; a.password_set_at = null
    await logActivity(env, me, 'updated', target, id, 'Removed their portal password', { source: 'website' })
    return null
  }
  const b = await body()
  const password = typeof b.password === 'string' ? b.password : ''
  const problem = await newPasswordProblem(password, a.email)
  if (problem) return fail(problem)
  const h = await hashPassword(password)
  const at = nowIso()
  await env.DB.prepare('UPDATE portal_accounts SET password_hash = ?, password_salt = ?, password_iterations = ?, password_set_at = ? WHERE id = ?')
    .bind(h.hash, h.salt, h.iterations, at, a.id).run()
  a.password_hash = h.hash; a.password_set_at = at
  await logActivity(env, me, 'updated', target, id, 'Set a portal password', { source: 'website' })
  return null
}
const passwordInfo = (a: Account) => ({ set: !!a.password_hash, at: a.password_set_at, username: a.username })

/** Choosing or changing the username they can sign in with. Returns an error response, or null. */
async function usernameChange(env: Env, a: Account, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const username = clean((await body()).username, 30).toLowerCase()
  const problem = usernameProblem(username)
  if (problem) return fail(problem)
  if (await env.DB.prepare('SELECT 1 FROM portal_accounts WHERE kind = ? AND username = ? AND id <> ?').bind(a.kind, username, a.id).first()) return fail('That username is taken. Please choose another.')
  await env.DB.prepare('UPDATE portal_accounts SET username = ? WHERE id = ?').bind(username, a.id).run()
  a.username = username
  return null
}

// ---------------- two profiles on one email ----------------
// When an admin allows it (Settings → Demo accounts → "Job seeker and employer on one sign-in"),
// someone signed in can open, or create, the other profile on the same email address. The address
// is already proven by the current session, so no second sign-in is needed; a new employer profile
// still starts pending and waits for the team's approval.

const otherProfile = (env: Env, a: Account) =>
  env.DB.prepare('SELECT * FROM portal_accounts WHERE email = ? AND kind <> ? AND demo = 0').bind(a.email, a.kind).first<Account>()

async function switchProfile(req: Request, env: Env, a: Account, b: Record<string, unknown>) {
  if (!(await settings(env)).portalAccess.dualProfiles) return fail('Switching between a job seeker and an employer profile is not available.', 403)
  const kind: Kind = b.kind === 'client' ? 'client' : 'applicant'
  if (kind === a.kind) return json({ ok: true, kind })
  const other = await otherProfile(env, a)
  if (!other && b.create !== true) return fail('You have no profile of that kind yet.', 404)
  const r = await finishSignIn(env, req, kind, a.email, other ? 'a switch from their other profile' : 'a new profile added to their sign-in', a.name ?? '')
  if ('error' in r) return fail(r.error, r.status)
  // Copy the sign-in details over to a new profile, so the same username and password work for both.
  if (!other) {
    const taken = a.username ? await env.DB.prepare('SELECT 1 FROM portal_accounts WHERE kind = ? AND username = ? AND id <> ?').bind(kind, a.username, r.account.id).first() : null
    await env.DB.prepare(`UPDATE portal_accounts SET username = COALESCE(username, ?), password_hash = COALESCE(password_hash, ?), password_salt = COALESCE(password_salt, ?),
      password_iterations = COALESCE(password_iterations, ?), password_set_at = COALESCE(password_set_at, ?) WHERE id = ?`)
      .bind(taken ? null : a.username, a.password_hash, a.password_salt, a.password_iterations, a.password_set_at, r.account.id).run()
  }
  const token = cookieValue(req)
  if (token) await env.DB.prepare('DELETE FROM portal_sessions WHERE token_hash = ?').bind(await sha256(token)).run()
  return json({ ok: true, kind, created: !other }, 200, { 'set-cookie': r.cookie })
}

// ---------------- applicants ----------------

interface Profile { name: string; phone: string; location: string; education: string; experience: string; skills: string; linkedin: string; summary: string }
const PROFILE_FIELDS = ['location', 'education', 'experience', 'skills', 'linkedin', 'summary'] as const
type CandRow = Record<(typeof PROFILE_FIELDS)[number], string | null> & { pool_consent: number; erase_requested_at: string | null; keep_until: string | null
  profile_cv_key: string | null; profile_cv_name: string | null; profile_cv_type: string | null; profile_cv_size: number | null; profile_cv_at: string | null }
type Alerts = { on: boolean; fields: string[]; words: string }

/** The contact record for this account, made from the account when there is none yet. */
async function ensureContact(env: Env, a: Account, name?: string, phone?: string) {
  const nm = name || a.name || a.email.split('@')[0]
  await env.DB.prepare(`INSERT INTO contacts (email, name, phone) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET
      name = CASE WHEN ? <> '' THEN excluded.name ELSE contacts.name END, phone = COALESCE(excluded.phone, contacts.phone), updated_at = ?`)
    .bind(a.email, nm, phone || null, name ?? '', nowIso()).run()
  const c = await env.DB.prepare('SELECT id FROM contacts WHERE email = ?').bind(a.email).first<{ id: number }>()
  if (!c) throw new Error('contact')
  await env.DB.prepare('INSERT INTO candidates (contact_id) VALUES (?) ON CONFLICT(contact_id) DO NOTHING').bind(c.id).run()
  if (a.contact_id !== c.id || (name && a.name !== name)) await env.DB.prepare('UPDATE portal_accounts SET contact_id = ?, name = COALESCE(?, name) WHERE id = ?').bind(c.id, name || null, a.id).run()
  a.contact_id = c.id
  if (name) a.name = name
  return c.id
}

async function applicantData(env: Env, s: Settings, a: Account) {
  const contact = a.contact_id ? await env.DB.prepare('SELECT id, name, phone FROM contacts WHERE id = ?').bind(a.contact_id).first<{ id: number; name: string; phone: string | null }>() : null
  const cand = contact ? await env.DB.prepare('SELECT * FROM candidates WHERE contact_id = ?').bind(contact.id).first<CandRow>() : null
  const apps = contact ? (await env.DB.prepare(`SELECT e.*, j.title AS job_title, j.ref AS job_ref, j.slug AS job_slug, j.location AS job_location
      FROM enquiries e LEFT JOIN jobs j ON j.id = e.job_id
      WHERE e.contact_id = ? AND e.form = 'cv' AND COALESCE(e.mail_folder, '') NOT IN ('spam', 'trash') ORDER BY e.created_at DESC LIMIT 100`)
    .bind(contact.id).all<EnquiryRow & { applicant_token: string | null; job_title: string | null; job_ref: string | null; job_slug: string | null; job_location: string | null }>()).results : []
  const applications = []
  for (const e of apps) {
    if (!e.applicant_token) {
      e.applicant_token = randomHex(16)
      await env.DB.prepare('UPDATE enquiries SET applicant_token = ? WHERE id = ? AND applicant_token IS NULL').bind(e.applicant_token, e.id).run()
    }
    const step = publicStep(s, stageOf(s, e), e)
    const todo: string[] = []
    if (!step.final) {
      const offer = await env.DB.prepare(`SELECT 1 FROM offers WHERE enquiry_id = ? AND status = 'sent' LIMIT 1`).bind(e.id).first()
      if (offer) todo.push('Reply to your job offer')
      const slots = await env.DB.prepare(`SELECT 1 FROM slot_invites i WHERE i.enquiry_id = ? AND NOT EXISTS (SELECT 1 FROM interview_slots b WHERE b.batch = i.batch AND b.enquiry_id = ?)
          AND EXISTS (SELECT 1 FROM interview_slots sl WHERE sl.batch = i.batch AND sl.enquiry_id IS NULL AND sl.starts_on >= ?) LIMIT 1`).bind(e.id, e.id, nairobiToday()).first()
      if (slots && e.status !== 'lost') todo.push('Choose an interview time')
      if ((await wantedDocs(env, s, e)).some((d) => d.status === 'missing' || d.status === 'rejected')) todo.push('Send documents')
    }
    applications.push({
      ref: e.ref, applied: e.created_at, step, todo,
      job: e.job_title ? { title: e.job_title, ref: e.job_ref, slug: e.job_slug, location: e.job_location } : null,
      link: s.recruitment.applicantLink ? `/my-application#${e.applicant_token}` : null,
    })
  }
  const prefs = parse<{ alerts?: Alerts; saved?: string[] }>(a.prefs, {})
  const fields = (await env.DB.prepare(`SELECT DISTINCT field FROM jobs WHERE field IS NOT NULL AND field <> '' AND status IN ('open', 'closed', 'paused') ORDER BY field LIMIT 60`).all<{ field: string }>()).results.map((r) => r.field)
  return {
    company: s.senderName, contactEmail: s.senderEmail, email: a.email, site: site(env),
    profile: {
      name: contact?.name ?? a.name ?? '', phone: contact?.phone ?? '',
      ...(Object.fromEntries(PROFILE_FIELDS.map((k) => [k, cand?.[k] ?? ''])) as Record<(typeof PROFILE_FIELDS)[number], string>),
      cv: cand?.profile_cv_key ? { name: cand.profile_cv_name, size: cand.profile_cv_size, at: cand.profile_cv_at } : null,
    },
    applications,
    applied: applications.filter((x) => x.job?.slug && !['withdrawn'].includes(x.step.key)).map((x) => x.job!.slug),
    alerts: { on: false, fields: [], words: '', ...(prefs.alerts ?? {}) }, fields, saved: prefs.saved ?? [],
    password: passwordInfo(a),
    privacy: { pool: !!cand?.pool_consent, keepUntil: cand?.keep_until ?? null, eraseRequested: !!cand?.erase_requested_at, poolMonths: s.recruitment.poolMonths },
    cvMaxMb: Math.floor(fileLimit(env, s.intake.cvMaxMb * 1024 * 1024) / 1048576),
    me: meSettings(a),
  }
}

async function applicantRoute(req: Request, env: Env, path: string, a: Account, ctx: ExecutionContext, submit: Submit, body: () => Promise<Record<string, unknown>>): Promise<Response> {
  const s = await settings(env)
  const sub = path.slice('/api/p/applicant'.length)
  const me = who(a)
  if (sub === '' && req.method === 'GET') return json({ ok: true, ...(await applicantData(env, s, a)) })

  if (sub === '/profile' && req.method === 'PUT') {
    const b = await body()
    const p: Profile = {
      name: clean(b.name, 120), phone: clean(b.phone, 40), location: clean(b.location, 120), education: clean(b.education, 2000, true), experience: clean(b.experience, 2000, true),
      skills: clean(b.skills, 2000, true), linkedin: clean(b.linkedin, 200), summary: clean(b.summary, 2000, true),
    }
    if (!p.name) return fail('Enter your full name.')
    if (p.linkedin && !/^https?:\/\/[^\s<>"]+$/i.test(p.linkedin)) return fail('Enter the LinkedIn or portfolio link as a full web address (https://…).')
    const cid = await ensureContact(env, a, p.name, p.phone)
    await env.DB.prepare(`UPDATE candidates SET ${PROFILE_FIELDS.map((k) => `${k} = ?`).join(', ')}, updated_by = ?, updated_at = ? WHERE contact_id = ?`)
      .bind(...PROFILE_FIELDS.map((k) => p[k] || null), `${p.name} (applicant)`, nowIso(), cid).run()
    await logActivity(env, me, 'updated', 'contact', cid, 'Profile updated by the applicant in their account', { source: 'website' })
    return json({ ok: true, ...(await applicantData(env, s, a)) })
  }

  if (sub === '/cv' && req.method === 'POST') {
    const max = fileLimit(env, s.intake.cvMaxMb * 1024 * 1024)
    if (Number(req.headers.get('content-length') ?? 0) > max + 64 * 1024) return fail(`The file is too large. The limit is ${Math.floor(max / 1048576)} MB.`, 413)
    if (await overLimit(env, `pcv:${a.id}`, 20, 86400)) return fail('You have changed your CV many times today. Please try again tomorrow.', 429)
    const data = await req.formData().catch(() => null)
    const file = data?.get('file')
    if (!file || typeof file === 'string' || !file.size) return fail('Choose your CV file.')
    if (file.size > max) return fail(`The file is too large. The limit is ${Math.floor(max / 1048576)} MB.`, 413)
    const ext = (file.name.split('.').pop() ?? '').toLowerCase()
    const kind = CV_TYPES[ext]
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
    if (!kind || !kind.magic.every((x, i) => head[i] === x)) return fail('Please choose a PDF or Word file (.pdf, .docx or .doc).')
    const name = file.name.replace(/[^\w.\- ()]+/g, '_').slice(-120) || `cv.${ext}`
    const cid = await ensureContact(env, a)
    const old = await env.DB.prepare('SELECT profile_cv_key FROM candidates WHERE contact_id = ?').bind(cid).first<{ profile_cv_key: string | null }>()
    const key = await putBlob(env, 'profile-cv', file, { name, type: kind.mime, ext })
    await env.DB.prepare('UPDATE candidates SET profile_cv_key = ?, profile_cv_name = ?, profile_cv_type = ?, profile_cv_size = ?, profile_cv_at = ? WHERE contact_id = ?')
      .bind(key, name, kind.mime, file.size, nowIso(), cid).run()
    await deleteBlob(env, old?.profile_cv_key)
    return json({ ok: true, ...(await applicantData(env, s, a)) })
  }
  if (sub === '/cv' && (req.method === 'GET' || req.method === 'DELETE')) {
    const c = a.contact_id ? await env.DB.prepare('SELECT profile_cv_key, profile_cv_name, profile_cv_type FROM candidates WHERE contact_id = ?').bind(a.contact_id).first<{ profile_cv_key: string | null; profile_cv_name: string | null; profile_cv_type: string | null }>() : null
    if (!c?.profile_cv_key) return fail('There is no CV in your account.', 404)
    if (req.method === 'DELETE') {
      await deleteBlob(env, c.profile_cv_key)
      await env.DB.prepare('UPDATE candidates SET profile_cv_key = NULL, profile_cv_name = NULL, profile_cv_type = NULL, profile_cv_size = NULL, profile_cv_at = NULL WHERE contact_id = ?').bind(a.contact_id).run()
      return json({ ok: true, ...(await applicantData(env, s, a)) })
    }
    const file = await openBlob(env, c.profile_cv_key)
    if (!file) return fail('The file could not be found. Please upload it again.', 404)
    return new Response(file, { headers: fileHeaders(c.profile_cv_name ?? 'cv', c.profile_cv_type ?? 'application/octet-stream') })
  }

  if (sub === '/apply' && req.method === 'POST') {
    if (!s.intake.cvOpen) return fail(s.intake.closedMessage, 503)
    if (await overLimit(env, `papply:${a.id}`, 15, 86400)) return fail('You have sent many applications today. Please try again tomorrow.', 429)
    const data = await req.formData().catch(() => null)
    if (!data) return fail('Invalid request')
    const slug = clean(data.get('job'), 80)
    if (!slug) return fail('Choose the vacancy to apply for.')
    const mine = await applicantData(env, s, a)
    if (mine.applied.includes(slug)) return fail('You have already applied for this vacancy. You can follow it under “My applications”.')
    if (!mine.profile.name) return fail('Add your full name to your profile first.')
    // Who they are comes from the account, not from the form; profile answers fill what wasn't typed.
    data.set('fullName', mine.profile.name)
    data.set('email', a.email)
    const fill: [string, string][] = [['phone', mine.profile.phone], ['location', String(mine.profile.location ?? '')], ['linkedin', String(mine.profile.linkedin ?? '')]]
    for (const [k, v] of fill) if (!clean(data.get(k), 200) && v) data.set(k, v)
    const cand = a.contact_id ? await env.DB.prepare('SELECT profile_cv_key, profile_cv_name, profile_cv_type, profile_cv_size FROM candidates WHERE contact_id = ?').bind(a.contact_id)
      .first<{ profile_cv_key: string | null; profile_cv_name: string | null; profile_cv_type: string | null; profile_cv_size: number | null }>() : null
    const saved = cand?.profile_cv_key ? { key: cand.profile_cv_key, name: cand.profile_cv_name ?? 'cv.pdf', type: cand.profile_cv_type ?? 'application/pdf', size: cand.profile_cv_size ?? 0 } : null
    const r = await submit(env, ctx, data, { savedCv: saved, source: 'Applicant account' })
    if ('error' in r) return fail(r.error, r.status)
    if (r.contactId && a.contact_id !== r.contactId) await env.DB.prepare('UPDATE portal_accounts SET contact_id = ? WHERE id = ?').bind(r.contactId, a.id).run()
    a.contact_id = r.contactId ?? a.contact_id
    return json({ ok: true, ref: r.ref, ...(await applicantData(env, s, a)) }, 201)
  }

  // Saved (bookmarked) vacancies, by slug.
  if (sub === '/saved' && req.method === 'POST') {
    const b = await body()
    const slug = clean(b.slug, 120)
    if (!/^[\w-]+$/.test(slug)) return fail('Choose a vacancy.')
    const prefs = parse<Record<string, unknown> & { saved?: string[] }>(a.prefs, {})
    const saved = (prefs.saved ?? []).filter((x) => x !== slug)
    if (b.saved !== false) saved.unshift(slug)
    prefs.saved = saved.slice(0, 100)
    await env.DB.prepare('UPDATE portal_accounts SET prefs = ? WHERE id = ?').bind(JSON.stringify(prefs), a.id).run()
    a.prefs = JSON.stringify(prefs)
    return json({ ok: true, ...(await applicantData(env, s, a)) })
  }
  if (sub === '/alerts' && req.method === 'PUT') {
    const b = await body()
    const fields = Array.isArray(b.fields) ? [...new Set(b.fields.map((x) => clean(x, 80)).filter(Boolean))].slice(0, 20) : []
    const alerts: Alerts = { on: b.on === true, fields, words: clean(b.words, 200) }
    const prefs = { ...parse<Record<string, unknown>>(a.prefs, {}), alerts }
    // Turning alerts on starts from now: no flood of older vacancies.
    await env.DB.prepare('UPDATE portal_accounts SET prefs = ?, alerts_sent_at = CASE WHEN ? THEN COALESCE(alerts_sent_at, ?) ELSE alerts_sent_at END WHERE id = ?')
      .bind(JSON.stringify(prefs), alerts.on ? 1 : 0, nowIso(), a.id).run()
    a.prefs = JSON.stringify(prefs)
    return json({ ok: true, ...(await applicantData(env, s, a)) })
  }

  if (sub === '/password' && (req.method === 'POST' || req.method === 'DELETE')) {
    return (await passwordChange(env, req, a, body, me)) ?? json({ ok: true, ...(await applicantData(env, s, a)) })
  }
  if (sub === '/username' && req.method === 'POST') return (await usernameChange(env, a, body)) ?? json({ ok: true, ...(await applicantData(env, s, a)) })

  if (sub === '/privacy' && req.method === 'POST') {
    const b = await body()
    const cid = await ensureContact(env, a)
    if (b.erase === true) {
      await env.DB.prepare('UPDATE candidates SET erase_requested_at = COALESCE(erase_requested_at, ?), pool_consent = 0 WHERE contact_id = ?').bind(nowIso(), cid).run()
      await logActivity(env, me, 'updated', 'contact', cid, 'The applicant asked for their data to be deleted (from their account)', { source: 'website' })
      await notify(env, { perm: 'recruit.privacy' }, { kind: 'approval', title: `Data deletion request: ${a.name || a.email}`, body: 'Delete their data from the candidate profile (Candidates → profile → Delete data).', link: `#/candidates/${cid}` })
    } else {
      const keep = b.pool === true
      const months = s.recruitment.poolMonths
      const until = keep && months ? addMonths(nairobiToday(), months) : null
      await env.DB.prepare('UPDATE candidates SET pool_consent = ?, consent_at = ?, keep_until = ?, renewal_sent_at = NULL, updated_at = ? WHERE contact_id = ?').bind(keep ? 1 : 0, nowIso(), until, nowIso(), cid).run()
      await logActivity(env, me, 'updated', 'contact', cid, `Talent pool consent ${keep ? 'given' : 'withdrawn'} by the applicant (from their account)`, { source: 'website' })
    }
    return json({ ok: true, ...(await applicantData(env, s, a)) })
  }

  // Closing the account: the sign-in, alerts and saved CV go. Applications stay with the team
  // (they follow the usual retention), unless the applicant also asks for their data to be deleted.
  if (sub === '' && req.method === 'DELETE') {
    if (a.contact_id) {
      const c = await env.DB.prepare('SELECT profile_cv_key FROM candidates WHERE contact_id = ?').bind(a.contact_id).first<{ profile_cv_key: string | null }>()
      await deleteBlob(env, c?.profile_cv_key)
      await env.DB.prepare('UPDATE candidates SET profile_cv_key = NULL, profile_cv_name = NULL, profile_cv_type = NULL, profile_cv_size = NULL, profile_cv_at = NULL WHERE contact_id = ?').bind(a.contact_id).run()
    }
    await env.DB.batch([
      env.DB.prepare('DELETE FROM portal_sessions WHERE account_id = ?').bind(a.id),
      env.DB.prepare('DELETE FROM portal_accounts WHERE id = ?').bind(a.id),
    ])
    await logActivity(env, me, 'deleted', 'contact', a.contact_id, 'The applicant closed their account', { source: 'website' })
    return json({ ok: true }, 200, { 'set-cookie': clearCookie() })
  }
  return fail('Not found', 404)
}

/**
 * Every morning: new vacancies that match each applicant's alerts, in one email.
 * Runs from the every-minute timer, a small batch at a time, from 05:00 UTC (08:00 in Nairobi)
 * until everyone with alerts on has been seen today, so there is no ceiling on how many get them
 * and no single run sends more emails than a Worker may.
 */
export async function jobAlerts(env: Env, batch = 25) {
  const now = new Date()
  if (now.getUTCHours() < 5) return
  const today = now.toISOString().slice(0, 10)
  const accounts = (await env.DB.prepare(`SELECT * FROM portal_accounts WHERE kind = 'applicant' AND status = 'active' AND demo = 0 AND prefs LIKE '%"on":true%'
      AND (alerts_sent_at IS NULL OR alerts_sent_at < ?) ORDER BY COALESCE(alerts_sent_at, created_at) LIMIT ?`).bind(today, batch).all<Account>()).results
  if (!accounts.length) return
  const jobs = (await env.DB.prepare(`SELECT slug, title, field, location, summary, employment_type, published_at, closing_date FROM jobs
      WHERE status = 'open' AND (closing_date IS NULL OR closing_date >= ?) AND published_at > ? ORDER BY published_at DESC`).bind(nairobiToday(), new Date(Date.now() - 14 * 86400e3).toISOString())
    .all<{ slug: string; title: string; field: string | null; location: string | null; summary: string | null; employment_type: string | null; published_at: string; closing_date: string | null }>()).results
  const s = await settings(env)
  for (const a of accounts) {
    const al = parse<{ alerts?: Alerts }>(a.prefs, {}).alerts
    // Matched "on":true somewhere else in the preferences: mark it seen today, or it would come back every minute.
    if (!al?.on) { await env.DB.prepare('UPDATE portal_accounts SET alerts_sent_at = ? WHERE id = ?').bind(nowIso(), a.id).run(); continue }
    const since = a.alerts_sent_at ?? a.created_at
    const words = al.words.toLowerCase().split(/[,;]+|\s+/).map((w) => w.trim()).filter((w) => w.length > 1)
    const match = jobs.filter((j) => j.published_at > since
      && (!al.fields.length || (j.field && al.fields.includes(j.field)))
      && (!words.length || words.some((w) => `${j.title} ${j.summary ?? ''} ${j.field ?? ''} ${j.location ?? ''}`.toLowerCase().includes(w))))
    if (match.length) {
      const lines = match.slice(0, 15).map((j) => `• ${j.title}${j.location ? `, ${j.location}` : ''}${j.closing_date ? ` (closes ${j.closing_date})` : ''}\n  ${site(env)}/careers`)
      await sendMail(env, {
        to: a.email,
        subject: match.length === 1 ? `New vacancy: ${match[0].title}` : `${match.length} new vacancies at ${s.senderName}`,
        text: `Hello${a.name ? ` ${a.name.split(/\s+/)[0]}` : ''},\n\nNew vacancies that match your job alerts:\n\n${lines.join('\n\n')}\n\nApply in a few clicks from your account, with your saved CV: ${crm(env)}/account\n\nTo change or stop these emails, open Job alerts in your account.\n\n${s.senderName}`,
      }).catch((err) => console.error('job alert', err))
    }
    await env.DB.prepare('UPDATE portal_accounts SET alerts_sent_at = ? WHERE id = ?').bind(nowIso(), a.id).run()
  }
}

/** Every morning: expired sign-ins and codes. */
export const prunePortal = (env: Env) => env.DB.batch([
  env.DB.prepare('DELETE FROM portal_sessions WHERE expires_at < ?').bind(nowIso()),
  env.DB.prepare('DELETE FROM portal_codes WHERE expires_at < ?').bind(nowIso()),
  env.DB.prepare('DELETE FROM portal_links WHERE expires_at < ?').bind(nowIso()),
])

// ---------------- client employers ----------------

const DECISIONS: Record<string, string> = { interview: 'Would like to interview', maybe: 'Maybe', decline: 'Not for us' }
async function clientRoute(req: Request, env: Env, path: string, a: Account, body: () => Promise<Record<string, unknown>>): Promise<Response> {
  const s = await settings(env)
  const sub = path.slice('/api/p/client'.length)
  if (!a.company_id) return pendingRoute(req, env, s, sub, a, body)
  const company = (await env.DB.prepare('SELECT name FROM companies WHERE id = ?').bind(a.company_id).first<{ name: string }>())?.name ?? ''
  if (!company) return fail('Your company is no longer set up in the portal. Please contact us.', 403)
  const me = who(a, company)
  if (sub === '/password' && (req.method === 'POST' || req.method === 'DELETE')) {
    return (await passwordChange(env, req, a, body, me)) ?? json({ ok: true, ...(await employerData(env, s, a)) })
  }
  if (sub === '/username' && req.method === 'POST') return (await usernameChange(env, a, body)) ?? json({ ok: true, ...(await employerData(env, s, a)) })
  const paid = await clientBilling(req, env, sub, a, body)
  if (paid) return paid
  const r = await employerRoute(req, env, s, sub, a, body)
  if (r) return r

  return fail('Not found', 404)
}

// ---------------- employer sign-up (pending client accounts) ----------------

interface Signup { company: string; website: string; phone: string; jobTitle: string; size: string; needs: string
  /** A vacancy written while waiting for approval (the employer portal's fields); posted for review on approval. */
  firstJob?: Record<string, unknown> | null }
const SIZES = ['1–10', '11–50', '51–200', '201–1,000', 'More than 1,000']

function pendingData(s: Settings, a: Account) {
  return {
    pending: true, stage: a.signup_at ? 'review' : 'details', sentAt: a.signup_at,
    signup: { company: '', website: '', phone: '', jobTitle: a.job_title ?? '', size: '', needs: '', firstJob: null, ...parse<Partial<Signup>>(a.signup, {}) },
    sizes: SIZES, agency: s.senderName, contactEmail: s.senderEmail, me: { name: a.name, email: a.email }, password: passwordInfo(a),
  }
}

/** A new employer, before the team approves them: they send their details and wait. */
async function pendingRoute(req: Request, env: Env, s: Settings, sub: string, a: Account, body: () => Promise<Record<string, unknown>>): Promise<Response> {
  const me = who(a, parse<Partial<Signup>>(a.signup, {}).company || 'new employer')
  if (sub === '' && req.method === 'GET') return json({ ok: true, ...pendingData(s, a) })
  if (sub === '/password' && (req.method === 'POST' || req.method === 'DELETE')) return (await passwordChange(env, req, a, body, me)) ?? json({ ok: true, ...pendingData(s, a) })
  if (sub === '/username' && req.method === 'POST') return (await usernameChange(env, a, body)) ?? json({ ok: true, ...pendingData(s, a) })
  // While they wait: their first vacancy, kept with the sign-up and sent to our team for review once we approve them.
  if (sub === '/first-job' && (req.method === 'POST' || req.method === 'DELETE')) {
    if (!a.signup_at) return fail('Send your company details first.')
    const d = parse<Partial<Signup>>(a.signup, {})
    if (req.method === 'POST') {
      const b = await body()
      const v = firstJobInput(b)
      if (typeof v === 'string') return fail(v)
      if (await overLimit(env, `pfirstjob:${a.id}`, 20, 86400)) return fail('You have changed this vacancy several times today. Please try again tomorrow.', 429)
      // Kept in the employer portal's own field names, so it is checked again on approval exactly as written.
      d.firstJob = Object.fromEntries(Object.entries(b).filter(([k]) => ['title', 'location', 'employmentType', 'workMode', 'openings', 'closingDate', 'summary', 'description', 'responsibilities', 'qualifications'].includes(k)).map(([k, x]) => [k, typeof x === 'string' ? x.slice(0, 8000) : x]))
    } else d.firstJob = null
    // Only this field, so company details saved at the same moment are kept.
    const saved = await env.DB.prepare(`UPDATE portal_accounts SET signup = json_set(COALESCE(signup, '{}'), '$.firstJob', json(?)) WHERE id = ? AND company_id IS NULL RETURNING signup`).bind(JSON.stringify(d.firstJob), a.id).first<{ signup: string }>()
    if (!saved) return fail('Your account has just been approved. Reload the page to post vacancies.', 409)
    a.signup = saved.signup
    await logActivity(env, me, 'updated', 'company', null, `${a.name || a.email} ${req.method === 'POST' ? `wrote a first vacancy while waiting for approval: ${String(d.firstJob?.title ?? '')}` : 'removed the first vacancy from their sign-up'}`, { source: 'website' })
    return json({ ok: true, ...pendingData(s, a) })
  }
  if (sub === '/signup' && req.method === 'POST') {
    const b = await body()
    const name = clean(b.name, 120)
    const d: Signup = { company: clean(b.company, 160), website: clean(b.website, 200), phone: clean(b.phone, 40), jobTitle: clean(b.jobTitle, 80), size: SIZES.includes(String(b.size)) ? String(b.size) : '', needs: clean(b.needs, 2000, true) }
    if (!name) return fail('Enter your full name.')
    if (!d.company) return fail('Enter your company’s name.')
    if (!d.phone) return fail('Enter a phone number we can reach you on.')
    if (d.website && !/^https?:\/\//i.test(d.website)) d.website = `https://${d.website}`
    if (await overLimit(env, `psignup:${a.id}`, 10, 86400)) return fail('You have changed your details several times today. Please contact us directly.', 429)
    const first = !a.signup_at
    const at = a.signup_at ?? nowIso()
    // The first vacancy stays as it is in the database, so one saved at the same moment is kept.
    const saved = await env.DB.prepare(`UPDATE portal_accounts SET name = ?, job_title = ?, signup = json_set(?, '$.firstJob', json(json_extract(signup, '$.firstJob'))), signup_at = ? WHERE id = ? RETURNING signup`)
      .bind(name, d.jobTitle || null, JSON.stringify(d), at, a.id).first<{ signup: string }>()
    Object.assign(a, { name, job_title: d.jobTitle || null, signup: saved?.signup ?? JSON.stringify(d), signup_at: at })
    const who2 = who(a, d.company)
    await logActivity(env, who2, first ? 'created' : 'updated', 'company', null, `${first ? 'New employer sign-up' : 'Employer sign-up updated'}: ${name} at ${d.company}`, { source: 'website' })
    if (first) {
      await notify(env, { perm: 'jobs.manage' }, { kind: 'approval', title: `New employer sign-up: ${d.company}`, body: `${name}${d.jobTitle ? `, ${d.jobTitle}` : ''} · ${a.email}. Approve it under Companies.`, link: '#/companies' })
      await sendMail(env, { to: a.email, subject: `${s.senderName}: we have your details`,
        text: `Dear ${name.split(/\s+/)[0]},\n\nThank you for creating an employer account with ${s.senderName}. We check every new account by hand, so that only the right people at ${d.company} see your candidates. We'll email you as soon as your client portal is ready, usually within one working day.\n\nIn the meantime, you can reply to this email or write to ${s.senderEmail} with anything you'd like us to know about your hiring.\n\n${s.senderName}` }).catch((err) => console.error('signup email', err))
    }
    return json({ ok: true, ...pendingData(s, a) })
  }
  return fail('Your account is waiting for our approval. We’ll email you as soon as it’s ready.', 403)
}

// ---------------- the team's side (signed in) ----------------

async function emailClient(env: Env, to: string, subject: string, text: string) {
  await sendMail(env, { to, subject, text }).catch((err) => console.error('client email', err))
}

/** /api/clients/…: client portal access per company, and sharing candidates with clients. */
/** A portal person's email choices, with defaults. */
function personMail(prefs: string | null) {
  const p = parse<Prefs>(prefs, {})
  return { to: p.mail?.to ?? '', copyMe: !!p.mail?.copyMe, notify: Object.fromEntries(MAIL_EVENTS.map((k) => [k, p.mail?.notify?.[k] ?? PERSON_DEFAULTS[k]])) }
}

/** Every employer rule for one company: the standard, its own value if it has one, and what that hides from its Settings. */
function rulesFor(s: Settings, own: string | null) {
  const standard = employerPolicy(s.employerPortal), mine = ownRules(own)
  return { rules: RULES.map((r) => ({ ...r, standard: ruleValue(standard, r.key), own: mine[r.key] ?? null })), hidden: hiddenSettings(companyPolicy(s.employerPortal, own)) }
}

export async function clientsStaffRoute(req: Request, env: Env, path: string, me: User): Promise<Response> {
  const s = await settings(env)
  const b = req.method === 'GET' ? {} : ((await req.json().catch(() => ({}))) as Record<string, unknown>)

  // "Open as": an admin opens an employer's or job seeker's portal as them, in this browser, to see
  // exactly what they see and act for them. Lasts 2 hours; the portal shows a banner, and the log
  // names the admin on everything done there.
  const openAs = path.match(/^\/api\/clients\/open-as\/(\d+)$/)
  if (openAs && req.method === 'POST') {
    if (me.role !== 'admin') return denied('opening portals as someone')
    const a = await env.DB.prepare('SELECT * FROM portal_accounts WHERE id = ?').bind(Number(openAs[1])).first<Account>()
    if (!a) return fail('That account no longer exists.', 404)
    if (a.status !== 'active') return fail('This account is paused. Reactivate it first.', 409)
    // Staff see personal data there: a reason is required and kept in the security log.
    const reason = clean(typeof b.reason === 'string' ? b.reason : '', 240)
    if (reason.length < 5) return fail('Say why you are opening their portal.')
    const token = randomHex(32)
    await env.DB.prepare('INSERT INTO portal_sessions (token_hash, account_id, expires_at, user_agent, staff_id, staff_name) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(await sha256(token), a.id, new Date(Date.now() + 2 * 3600e3).toISOString(), (req.headers.get('user-agent') ?? '').slice(0, 200), me.id, me.name).run()
    await logActivity(env, me.name, 'portal.open_as', 'user', a.id, `Opened the ${a.kind === 'client' ? 'employer' : 'job seeker'} portal as ${a.name || a.email}. Reason: ${reason}`, { category: 'security' })
    return json({ ok: true, side: a.kind }, 200, { 'set-cookie': `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${2 * 3600}` })
  }

  // Portal pages (admins): which pages the employer portal and job seeker accounts show, and their
  // names, for everyone; and for one company (null: back to the defaults).
  if (path === '/api/clients/portal-pages') {
    if (me.role !== 'admin') return denied('portal pages')
    if (req.method === 'PUT') {
      const next = { client: cleanPageSet('client', (b.portalPages as Record<string, unknown>)?.client), applicant: cleanPageSet('applicant', (b.portalPages as Record<string, unknown>)?.applicant) }
      await saveSettings(env, { portalPages: next }, me.name)
      await logActivity(env, me.name, 'updated', 'settings', 'portalPages', 'Changed the portal pages', { category: 'settings' })
    }
    const fresh = await settings(env)
    const own = (await env.DB.prepare('SELECT id, name, portal_pages FROM companies WHERE portal_pages IS NOT NULL ORDER BY name COLLATE NOCASE').all<{ id: number; name: string; portal_pages: string }>()).results
    return json({ ok: true, catalogue: PORTAL_PAGES, portalPages: { client: cleanPageSet('client', fresh.portalPages?.client), applicant: cleanPageSet('applicant', fresh.portalPages?.applicant) },
      companies: own.map((c) => { let v: PortalPageSet = { hidden: [], labels: {} }; try { v = cleanPageSet('client', JSON.parse(c.portal_pages)) } catch {} return { id: c.id, name: c.name, ...v } }) })
  }
  const coPages = path.match(/^\/api\/clients\/company\/(\d+)\/pages$/)
  if (coPages && req.method === 'PUT') {
    if (me.role !== 'admin') return denied('portal pages')
    const co = await env.DB.prepare('SELECT id, name FROM companies WHERE id = ?').bind(Number(coPages[1])).first<{ id: number; name: string }>()
    if (!co) return fail('Not found', 404)
    const v = b.pages === null ? null : cleanPageSet('client', b.pages)
    await env.DB.prepare('UPDATE companies SET portal_pages = ? WHERE id = ?').bind(v ? JSON.stringify(v) : null, co.id).run()
    await logActivity(env, me.name, 'updated', 'company', co.id, v ? `Set ${co.name}'s own employer portal pages` : `${co.name}'s employer portal pages are back to the defaults`)
    return json({ ok: true, pages: v })
  }

  // Settings → Portals → Standard for all employers (admins): what employers may use, and the WhatsApp / SMS connection.
  if (path === '/api/clients/employer-features') {
    if (me.role !== 'admin') return denied('employer portal features')
    if (req.method === 'PUT') {
      const next = employerPolicy(b.policy)
      await saveSettings(env, { employerPortal: next }, me.name)
      await logActivity(env, me.name, 'updated', 'settings', 'employerPortal', 'Changed what employers can use (AI and messaging)', { category: 'settings' })
    }
    const fresh = await settings(env)
    // Companies with values of their own: a change to the standard doesn't reach those.
    const own = (await env.DB.prepare('SELECT id, name, portal_policy FROM companies WHERE portal_policy IS NOT NULL ORDER BY name COLLATE NOCASE').all<{ id: number; name: string; portal_policy: string }>()).results
      .map((c) => ({ id: c.id, name: c.name, rules: Object.keys(ownRules(c.portal_policy)) })).filter((c) => c.rules.length)
    return json({ ok: true, policy: employerPolicy(fresh.employerPortal), phone: await phoneStatus(env), aiKey: !!(await aiFor(env, fresh, 'advert')), limits: AI_LIMITS, own })
  }
  if (path.startsWith('/api/clients/phone')) {
    if (me.role !== 'admin') return denied('WhatsApp and SMS settings')
    return phoneRoute(req, env, path, me, b)
  }

  // Settings → Portals (admins): a company's employer portal settings — the same ones its hiring
  // managers change under Settings in their portal — and each portal person's email choices.
  // One rule for one company (the control centre): its own value, or null to go back to the standard.
  const coRule = path.match(/^\/api\/clients\/company\/(\d+)\/rules$/)
  if (coRule) {
    if (me.role !== 'admin') return denied('employer portal settings')
    if (req.method !== 'PUT') return fail('Not found', 404)
    const co = await env.DB.prepare('SELECT id, name, portal_policy FROM companies WHERE id = ?').bind(Number(coRule[1])).first<{ id: number; name: string; portal_policy: string | null }>()
    if (!co) return fail('Not found', 404)
    const rule = RULES.find((r) => r.key === b.key)
    if (!rule) return fail('That setting doesn’t exist.')
    if (b.value !== null && !ruleAccepts(rule, b.value)) return fail('Choose one of the values offered.')
    // Only this rule is written, so two admins changing different rules at once both keep theirs.
    const at = `$."${rule.key}"`
    const saved = b.value === null
      ? await env.DB.prepare(`UPDATE companies SET portal_policy = NULLIF(json_remove(COALESCE(portal_policy, '{}'), ?), '{}') WHERE id = ? RETURNING portal_policy`).bind(at, co.id).first<{ portal_policy: string | null }>()
      : await env.DB.prepare(`UPDATE companies SET portal_policy = json_set(COALESCE(portal_policy, '{}'), ?, json(?)) WHERE id = ? RETURNING portal_policy`)
        .bind(at, JSON.stringify({ v: b.value, by: me.name, at: nowIso() }), co.id).first<{ portal_policy: string | null }>()
    const std = ruleWords(rule, ruleValue(employerPolicy(s.employerPortal), rule.key))
    await logActivity(env, me.name, 'updated', 'company', co.id, b.value === null ? `${co.name}, ${rule.label}: back to the standard (${std})` : `${co.name}, ${rule.label}: ${ruleWords(rule, b.value as string | number | boolean)} (standard: ${std})`, { category: 'settings' })
    return json({ ok: true, ...rulesFor(s, saved?.portal_policy ?? null) })
  }

  const coSet = path.match(/^\/api\/clients\/company\/(\d+)\/(settings|logo)$/)
  if (coSet) {
    if (me.role !== 'admin') return denied('employer portal settings')
    const co = await env.DB.prepare('SELECT id, name, portal_access, plan, plan_until, plan_features, plan_seats, logo, logo_at, portal_settings, portal_policy FROM companies WHERE id = ?').bind(Number(coSet[1]))
      .first<{ id: number; name: string; portal_access: string; plan: string; plan_until: string | null; plan_features: string | null; plan_seats: number | null; logo: string | null; logo_at: string | null; portal_settings: string | null; portal_policy: string | null }>()
    if (!co) return fail('Not found', 404)
    if (coSet[2] === 'logo') return req.method === 'GET' ? servePicture(co.logo) : fail('Not found', 404)
    if (req.method === 'PUT') {
      const err = await saveCompanySettings(env, co, b, { name: me.name, team: true })
      if (err) return fail(err)
      if ('logo' in b) co.logo_at = b.logo ? nowIso() : null
      await logActivity(env, me.name, 'updated', 'company', co.id, `Changed ${co.name}'s employer portal settings`, { category: 'settings' })
    }
    const plan = companyPlan(s, co)
    const people = (await env.DB.prepare(`SELECT id, name, email, job_title, client_role, status, prefs, last_seen_at FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND demo = 0 ORDER BY status, name COLLATE NOCASE`).bind(co.id)
      .all<{ id: number; name: string | null; email: string; job_title: string | null; client_role: string | null; status: string; prefs: string | null; last_seen_at: string | null }>()).results
    // Read after the save, so the names on what just changed are right.
    const changes = (await env.DB.prepare('SELECT portal_changes FROM companies WHERE id = ?').bind(co.id).first<{ portal_changes: string | null }>())?.portal_changes ?? null
    const pol = companyPolicy(s.employerPortal, co.portal_policy)
    const waiting = (await env.DB.prepare('SELECT account_id AS id, COUNT(*) AS n FROM employer_mail_queue WHERE company_id = ? GROUP BY account_id').bind(co.id).all<{ id: number; n: number }>()).results
    const std = await env.DB.prepare(`SELECT updated_at AS at, updated_by AS by FROM settings WHERE key = 'employerPortal'`).first<{ at: string; by: string | null }>()
    return json({ ok: true, company: { id: co.id, name: co.name, logo: co.logo_at, plan: plan.name, reports: plan.features.reports, messages: plan.features.messages, access: co.portal_access === 'full' ? 'full' : 'shortlist' },
      settings: companySettings(co), changes: parse<Record<string, unknown>>(changes, {}), events: MAIL_EVENTS,
      ...rulesFor(s, co.portal_policy), standardChanged: std ?? null,
      people: people.map(({ prefs, ...p }) => { const x = parse<Prefs>(prefs, {}); return { ...p, phone: x.profile?.phone ?? '', mail: personMail(prefs), mailChanged: x.mailChanged ?? null,
        timing: { ...timingFor(pol, x), ownSummary: pol.summary.on && !!x.summary, ownQuiet: pol.quiet.ownHours && !!x.quiet }, waiting: waiting.find((q) => q.id === p.id)?.n ?? 0 } }) })
  }
  if (path === '/api/clients/portal-companies' && req.method === 'GET') {
    if (me.role !== 'admin') return denied('employer portal settings')
    const rows = (await env.DB.prepare(`SELECT co.id, co.name, co.portal_access, (SELECT COUNT(*) FROM portal_accounts a WHERE a.company_id = co.id AND a.kind = 'client' AND a.demo = 0) AS people
      FROM companies co WHERE co.portal_access IN ('full', 'shortlist') OR EXISTS (SELECT 1 FROM portal_accounts a WHERE a.company_id = co.id AND a.kind = 'client' AND a.demo = 0)
      ORDER BY co.name COLLATE NOCASE LIMIT 500`).all()).results
    return json({ ok: true, companies: rows })
  }
  const acctSet = path.match(/^\/api\/clients\/accounts\/(\d+)\/settings$/)
  if (acctSet) {
    if (me.role !== 'admin') return denied('portal accounts')
    const a = await env.DB.prepare('SELECT * FROM portal_accounts WHERE id = ?').bind(Number(acctSet[1])).first<Account>()
    if (!a) return fail('That account no longer exists.', 404)
    const p = parse<Record<string, unknown> & Prefs & { alerts?: Alerts }>(a.prefs, {})
    if (req.method === 'PUT') {
      if (a.kind === 'client' && b.mail && typeof b.mail === 'object') {
        const m = b.mail as Record<string, unknown>
        const to = clean(m.to, 254).toLowerCase()
        if (to && !isEmail(to)) return fail('Enter a valid email address, or leave it empty to use their sign-in address.')
        const n = (m.notify && typeof m.notify === 'object' ? m.notify : {}) as Record<string, unknown>
        p.mail = { to, copyMe: m.copyMe === true, notify: Object.fromEntries(MAIL_EVENTS.map((k) => [k, typeof n[k] === 'boolean' ? n[k] : (p.mail?.notify?.[k] ?? PERSON_DEFAULTS[k])])) }
        p.mailChanged = { by: me.name, at: nowIso(), team: true }
      }
      if (a.kind === 'applicant' && b.alerts && typeof b.alerts === 'object') {
        const al = b.alerts as Record<string, unknown>
        const fields = Array.isArray(al.fields) ? [...new Set(al.fields.map((x) => clean(x, 80)).filter(Boolean))].slice(0, 20) : []
        p.alerts = { on: al.on === true, fields, words: clean(al.words, 200) }
      }
      await env.DB.prepare('UPDATE portal_accounts SET prefs = ?, alerts_sent_at = CASE WHEN ? THEN COALESCE(alerts_sent_at, ?) ELSE alerts_sent_at END WHERE id = ?')
        .bind(JSON.stringify(p), p.alerts?.on ? 1 : 0, nowIso(), a.id).run()
      await logActivity(env, me.name, 'updated', 'user', a.id, `Changed the portal email settings of ${a.name || a.email}`, { category: 'settings' })
    }
    const fields = a.kind === 'applicant' ? (await env.DB.prepare(`SELECT DISTINCT field FROM jobs WHERE field IS NOT NULL AND field <> '' AND status IN ('open', 'closed', 'paused') ORDER BY field LIMIT 60`).all<{ field: string }>()).results.map((r) => r.field) : []
    return json({ ok: true, kind: a.kind, mail: personMail(a.prefs === null ? null : JSON.stringify(p)), alerts: { on: false, fields: [], words: '', ...(p.alerts ?? {}) }, fields })
  }

  // Portal accounts (admins): every job seeker and employer account, with what the team can do to
  // them — pause or restore, send a sign-in link, delete. Employers are managed per company too.
  if (path === '/api/clients/accounts' && req.method === 'GET') {
    if (me.role !== 'admin') return denied('portal accounts')
    const u = new URL(req.url)
    const kind = u.searchParams.get('kind') === 'client' ? 'client' : 'applicant'
    const q = clean(u.searchParams.get('q'), 120).toLowerCase()
    const status = u.searchParams.get('status') || ''
    const offset = Math.max(0, Number(u.searchParams.get('offset')) || 0)
    const where = ['a.kind = ?', 'a.demo = 0']
    const args: unknown[] = [kind]
    if (q) { where.push('(LOWER(a.email) LIKE ? OR LOWER(COALESCE(a.name, \'\')) LIKE ? OR LOWER(COALESCE(a.username, \'\')) LIKE ? OR LOWER(COALESCE(co.name, \'\')) LIKE ?)'); args.push(...Array(4).fill(`%${q}%`)) }
    if (status === 'active' || status === 'disabled') { where.push('a.status = ?'); args.push(status) }
    if (status === 'pending') where.push('a.company_id IS NULL')
    if (status === 'recent') { where.push('a.last_seen_at > ?'); args.push(new Date(Date.now() - 30 * 86400e3).toISOString()) }
    const from = `FROM portal_accounts a LEFT JOIN companies co ON co.id = a.company_id WHERE ${where.join(' AND ')}`
    const total = (await env.DB.prepare(`SELECT COUNT(*) AS n ${from}`).bind(...args).first<{ n: number }>())?.n ?? 0
    const rows = (await env.DB.prepare(`SELECT a.id, a.kind, a.email, a.name, a.username, a.status, a.client_role, a.company_id, co.name AS company, a.job_title,
        a.created_at, a.last_seen_at, a.password_set_at, a.contact_id,
        (SELECT COUNT(*) FROM enquiries e WHERE a.contact_id IS NOT NULL AND e.contact_id = a.contact_id AND e.form = 'cv') AS applications
      ${from} ORDER BY COALESCE(a.last_seen_at, a.created_at) DESC LIMIT 50 OFFSET ?`).bind(...args, offset).all()).results
    const counts = (await env.DB.prepare(`SELECT kind, COUNT(*) AS n, SUM(status = 'disabled') AS paused FROM portal_accounts WHERE demo = 0 GROUP BY kind`).all<{ kind: string; n: number; paused: number }>()).results
    return json({ ok: true, kind, total, offset, accounts: rows, counts: Object.fromEntries(counts.map((c) => [c.kind, { total: c.n, paused: c.paused }])) })
  }
  const acct = path.match(/^\/api\/clients\/accounts\/(\d+)(\/link)?$/)
  if (acct) {
    if (me.role !== 'admin') return denied('portal accounts')
    const a = await env.DB.prepare('SELECT * FROM portal_accounts WHERE id = ? AND demo = 0').bind(Number(acct[1])).first<Account>()
    if (!a) return fail('That account no longer exists.', 404)
    const label = `${a.name || a.email} (${a.kind === 'client' ? 'employer' : 'job seeker'} portal)`
    if (acct[2] && req.method === 'POST') {
      if (a.status !== 'active') return fail('This account is paused. Reactivate it first.', 409)
      const r = await sendCode(req, env, { kind: a.kind, email: a.email })
      if (r.status === 200) await logActivity(env, me.name, 'updated', 'user', a.id, `Sent a sign-in link to ${label}`, { category: 'security' })
      return r
    }
    if (!acct[2] && req.method === 'PATCH') {
      const status = b.status === 'disabled' ? 'disabled' : 'active'
      await env.DB.prepare('UPDATE portal_accounts SET status = ? WHERE id = ?').bind(status, a.id).run()
      if (status === 'disabled') await env.DB.prepare('DELETE FROM portal_sessions WHERE account_id = ?').bind(a.id).run()
      await logActivity(env, me.name, 'updated', 'user', a.id, `${status === 'disabled' ? 'Paused' : 'Reactivated'} ${label}`, { category: 'security' })
      return json({ ok: true })
    }
    if (!acct[2] && req.method === 'DELETE') {
      // Like the person closing it themselves: the sign-in goes; applications stay with the team.
      await env.DB.batch([env.DB.prepare('DELETE FROM portal_sessions WHERE account_id = ?').bind(a.id), env.DB.prepare('DELETE FROM portal_accounts WHERE id = ?').bind(a.id)])
      await logActivity(env, me.name, 'deleted', 'user', a.id, `Deleted ${label}. Their applications stay with the team.`, { category: 'security' })
      return json({ ok: true })
    }
  }

  if (path === '/api/clients/companies' && req.method === 'GET') {
    if (!(can(me, 'jobs.view') || can(me, 'jobs.manage') || can(me, 'contacts.view'))) return denied('client companies')
    const rows = await env.DB.prepare(`SELECT co.id, co.name, (SELECT COUNT(*) FROM portal_accounts a WHERE a.kind = 'client' AND a.company_id = co.id AND a.status = 'active') AS users
      FROM companies co ORDER BY co.name COLLATE NOCASE LIMIT 1000`).all()
    return json({ ok: true, companies: rows.results })
  }

  if (path === '/api/clients/signups' && req.method === 'GET') {
    if (!(can(me, 'jobs.manage') || can(me, 'contacts.view'))) return denied('employer sign-ups')
    const rows = (await env.DB.prepare(`SELECT id, email, name, job_title, signup, signup_at, created_at FROM portal_accounts
      WHERE kind = 'client' AND company_id IS NULL AND signup_at IS NOT NULL AND status = 'active' ORDER BY signup_at DESC LIMIT 200`)
      .all<{ id: number; email: string; name: string | null; job_title: string | null; signup: string | null; signup_at: string; created_at: string }>()).results
    const out = []
    for (const r of rows) {
      const d = parse<Partial<Signup>>(r.signup, {})
      // Companies it may belong to: the same name, or the same email domain among existing contacts.
      const domain = r.email.split('@')[1] ?? ''
      const match = (await env.DB.prepare(`SELECT id, name FROM companies WHERE name = ? COLLATE NOCASE
        UNION SELECT co.id, co.name FROM companies co JOIN contacts c ON c.company_id = co.id WHERE c.email LIKE ? AND ? NOT IN ('gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com') LIMIT 3`)
        .bind(d.company ?? '', `%@${domain}`, domain).all<{ id: number; name: string }>()).results
      out.push({ id: r.id, email: r.email, name: r.name, at: r.signup_at, ...d, matches: match })
    }
    return json({ ok: true, signups: out, canManage: can(me, 'jobs.manage') })
  }
  const su = path.match(/^\/api\/clients\/signups\/(\d+)$/)
  if (su) {
    if (!can(me, 'jobs.manage')) return denied('approve employer sign-ups')
    const u = await env.DB.prepare(`SELECT * FROM portal_accounts WHERE id = ? AND kind = 'client' AND company_id IS NULL`).bind(Number(su[1])).first<Account & { signup: string | null }>()
    if (!u) return fail('This sign-up was already handled.', 404)
    const d = parse<Partial<Signup>>(u.signup, {})
    const name = u.name || u.email
    if (req.method === 'POST') {
      let companyId = Number(b.companyId) || 0
      if (companyId) {
        if (!(await env.DB.prepare('SELECT id FROM companies WHERE id = ?').bind(companyId).first())) return fail('Choose a company.')
      } else {
        const cname = clean(b.companyName, 160) || d.company
        if (!cname) return fail('Enter the company name.')
        await env.DB.prepare(`INSERT INTO companies (name, website, phone, notes) VALUES (?, ?, ?, ?) ON CONFLICT(name) DO NOTHING`)
          .bind(cname, d.website || null, d.phone || null, [d.size ? `Size: ${d.size} people.` : '', d.needs ? `Hiring needs (from their sign-up): ${d.needs}` : ''].filter(Boolean).join('\n') || null).run()
        companyId = (await env.DB.prepare('SELECT id FROM companies WHERE name = ? COLLATE NOCASE').bind(cname).first<{ id: number }>())!.id
      }
      const company = (await env.DB.prepare('SELECT name FROM companies WHERE id = ?').bind(companyId).first<{ name: string }>())!.name
      // Only one approval can link the account, so two people approving at once post the first vacancy once.
      const linked = await env.DB.prepare('UPDATE portal_accounts SET company_id = ?, invited_by = ? WHERE id = ? AND company_id IS NULL RETURNING signup').bind(companyId, me.name, u.id).first<{ signup: string | null }>()
      if (!linked) return fail('This sign-up was already handled.', 404)
      const firstJob = parse<Partial<Signup>>(linked.signup, {}).firstJob
      await logActivity(env, me.name, 'updated', 'company', companyId, `Employer sign-up approved: ${name} now has client portal access for ${company}`)
      // The vacancy they wrote while waiting goes to Recruitment → Vacancies for review, like any an employer posts.
      // When that fails, it is kept as a draft in their portal: the approval stands, so it can't be tried again here.
      const owner = { ...u, company_id: companyId }
      const first = firstJob ? await postFirstJob(env, s, owner, firstJob).catch((err) => { console.error('first vacancy', err); return 'a technical problem' }) : null
      let drafted = false
      if (typeof first === 'string') {
        drafted = await draftFirstJob(env, owner, firstJob!).then(() => true, (err) => { console.error('first vacancy draft', err); return false })
        await logActivity(env, me.name, 'updated', 'company', companyId, `${company}: the vacancy written at sign-up could not be sent for review (${first}); ${drafted ? 'it is a draft in their portal, for them to finish and send' : 'ask them to post it from their portal'}`)
      }
      await emailClient(env, u.email, `${s.senderName}: your client portal is ready`,
        `Dear ${(u.name || '').split(/\s+/)[0] || 'there'},\n\nYour ${s.senderName} client portal for ${company} is ready. There you can follow your vacancies, see the candidates we put forward, tell us what you think of them, and ask for a new vacancy.${typeof first === 'number' ? `\n\nThe vacancy you wrote while waiting, ${String(firstJob?.title ?? '')}, is now with our team for review. You can follow it under Vacancies.` : drafted ? `\n\nThe vacancy you wrote while waiting, ${String(firstJob?.title ?? '')}, is saved as a draft under Vacancies. Please check it and send it to us.` : ''}\n\nSign in at ${crm(env)}/client with this email address.\n\n${s.senderName}`)
      return json({ ok: true, companyId })
    }
    if (req.method === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM portal_sessions WHERE account_id = ?').bind(u.id), env.DB.prepare('DELETE FROM portal_accounts WHERE id = ?').bind(u.id)])
      await logActivity(env, me.name, 'deleted', 'company', null, `Employer sign-up declined: ${name}${d.company ? ` (${d.company})` : ''}`)
      if (b.notify !== false) await emailClient(env, u.email, `${s.senderName}: your employer account`,
        `Dear ${(u.name || '').split(/\s+/)[0] || 'there'},\n\nThank you for your interest in ${s.senderName}. We were not able to set up a client portal for this address. If you'd like to work with us, please reply to this email or write to ${s.senderEmail}, and we'll be glad to talk.\n\n${s.senderName}`)
      return json({ ok: true })
    }
    return fail('Not found', 404)
  }

  const co = path.match(/^\/api\/clients\/company\/(\d+)(\/users)?$/)
  if (co) {
    const id = Number(co[1])
    const company = await env.DB.prepare('SELECT id, name, portal_access, plan, plan_until, plan_features, plan_seats, plan_note FROM companies WHERE id = ?').bind(id)
      .first<{ id: number; name: string; portal_access: string; plan: string; plan_until: string | null; plan_features: string | null; plan_seats: number | null; plan_note: string | null }>()
    if (!company) return fail('Company not found', 404)
    // The subscription: plan, paid until, and per-company switches. Admins only.
    if (req.method === 'PATCH' && !co[2] && b.plan !== undefined) {
      if (me.role !== 'admin') return denied('change client plans')
      const plan = s.employerPlans.find((p) => p.key === b.plan)
      if (!plan) return fail('Choose a plan.')
      const until = /^\d{4}-\d{2}-\d{2}$/.test(String(b.until ?? '')) ? String(b.until) : null
      const raw = (b.features && typeof b.features === 'object' ? b.features : {}) as Record<string, unknown>
      const features = Object.fromEntries(Object.keys(PLAN_FEATURES).filter((k) => typeof raw[k] === 'boolean').map((k) => [k, raw[k]]))
      const seats = Number(b.seats) > 0 ? Math.min(999, Math.trunc(Number(b.seats))) : null
      await env.DB.prepare('UPDATE companies SET plan = ?, plan_until = ?, plan_features = ?, plan_seats = ?, plan_note = ? WHERE id = ?')
        .bind(plan.key, until, Object.keys(features).length ? JSON.stringify(features) : null, seats, clean(b.note, 500, true) || null, id).run()
      const extra = Object.entries(features).map(([k, v]) => `${v ? '+' : '−'} ${PLAN_FEATURES[k as PlanFeature]}`).join(', ')
      await logActivity(env, me.name, 'updated', 'company', id, `${company.name}: ${plan.name} plan${until ? ` paid until ${until}` : ''}${seats ? `, ${seats} people` : ''}${extra ? ` (${extra})` : ''}`)
      return json({ ok: true })
    }
    // What the employer sees of the applicants: 'shortlist' (only those we share) or 'full' (all, with contact details).
    if (req.method === 'PATCH' && !co[2]) {
      if (!can(me, 'jobs.manage')) return denied('change client access')
      const access = b.access === 'full' ? 'full' : 'shortlist'
      await env.DB.prepare('UPDATE companies SET portal_access = ? WHERE id = ?').bind(access, id).run()
      await logActivity(env, me.name, 'updated', 'company', id, access === 'full'
        ? `${company.name} can now see every applicant to their vacancies in the employer portal, with contact details and CVs`
        : `${company.name} now sees only the candidates we share in the employer portal`)
      return json({ ok: true, access })
    }
    if (req.method === 'GET' && !co[2]) {
      if (!(can(me, 'contacts.view') || can(me, 'jobs.view') || can(me, 'jobs.manage'))) return denied('client access')
      const users = await env.DB.prepare(`SELECT id, name, email, job_title, status, client_role, invited_by, created_at, last_seen_at FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND demo = 0 ORDER BY status, name`).bind(id).all()
      const jobs = await env.DB.prepare(`SELECT id, ref, title, status, (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = jobs.id AND e.client_shared_at IS NOT NULL) AS shared FROM jobs WHERE client_company_id = ? ORDER BY created_at DESC LIMIT 50`).bind(id).all()
      const eff = companyPlan(s, company)
      return json({ ok: true, users: users.results, jobs: jobs.results, access: company.portal_access === 'full' ? 'full' : 'shortlist',
        plan: { key: company.plan, until: company.plan_until, features: parse<Record<string, boolean>>(company.plan_features, {}), seats: company.plan_seats, note: company.plan_note,
          effective: { name: eff.name, expired: eff.expired, features: eff.features, seats: eff.seats } },
        plans: s.employerPlans, featureNames: PLAN_FEATURES, canPlan: me.role === 'admin', portal: `${crm(env)}/client`, canManage: can(me, 'jobs.manage') })
    }
    if (req.method === 'POST' && co[2]) {
      if (!can(me, 'jobs.manage')) return denied('invite client users')
      const email = clean(b.email, 254).toLowerCase()
      const name = clean(b.name, 120)
      if (!name) return fail('Enter their name.')
      if (!isEmail(email) || isDemo(email)) return fail('Enter a valid email address.')
      const other = await env.DB.prepare(`SELECT company_id FROM portal_accounts WHERE kind = 'client' AND email = ?`).bind(email).first<{ company_id: number | null }>()
      if (other?.company_id && other.company_id !== id) return fail('This address already has client access for another company. Remove it there first.')
      // A pending employer sign-up from this address is approved by the invitation.
      await env.DB.prepare(`INSERT INTO portal_accounts (kind, email, name, company_id, job_title, status, invited_by) VALUES ('client', ?, ?, ?, ?, 'active', ?)
        ON CONFLICT(kind, email) DO UPDATE SET name = excluded.name, job_title = excluded.job_title, company_id = excluded.company_id, status = 'active', invited_by = excluded.invited_by`)
        .bind(email, name, id, clean(b.jobTitle, 80) || null, me.name).run()
      await logActivity(env, me.name, 'created', 'company', id, `Client portal access for ${name} at ${company.name}`)
      await emailClient(env, email, `${s.senderName}: your client portal`,
        `Dear ${name.split(/\s+/)[0]},\n\n${me.name} has given you access to the ${s.senderName} client portal for ${company.name}. There you can follow your vacancies, see the candidates we put forward, tell us what you think of them, and ask for a new vacancy.\n\nOpen ${crm(env)}/client and sign in with this email address: with a link we email you, with Google or LinkedIn, or with a password you set once you are in.\n\n${s.senderName}`)
      return json({ ok: true })
    }
    return fail('Not found', 404)
  }

  // The plans themselves: names, prices, people and tools. Admins only.
  if (path === '/api/clients/plans') {
    if (req.method === 'GET') return json({ ok: true, plans: s.employerPlans, featureNames: PLAN_FEATURES, canEdit: me.role === 'admin',
      counts: (await env.DB.prepare('SELECT plan, COUNT(*) AS n FROM companies GROUP BY plan').all<{ plan: string; n: number }>()).results })
    if (req.method !== 'PUT') return fail('Not found', 404)
    if (me.role !== 'admin') return denied('change employer plans')
    const list = Array.isArray(b.plans) ? b.plans as Record<string, unknown>[] : []
    const plans: EmployerPlan[] = []
    for (const p of list.slice(0, 12)) {
      const name = clean(p.name, 40)
      const key = clean(p.key, 30).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      if (!name || !key || plans.some((x) => x.key === key)) return fail(`Each plan needs a name, different from the others${name ? ` (“${name}”)` : ''}.`)
      const f = (p.features ?? {}) as Record<string, unknown>
      plans.push({ key, name, price: clean(p.price, 60), seats: Math.min(999, Math.max(1, Math.trunc(Number(p.seats) || 1))),
        features: Object.fromEntries(Object.keys(PLAN_FEATURES).map((k) => [k, f[k] === true])) as Record<PlanFeature, boolean> })
    }
    if (!plans.length) return fail('Keep at least one plan: the first one is what companies have without a subscription.')
    const gone = s.employerPlans.filter((p) => !plans.some((x) => x.key === p.key)).map((p) => p.key)
    if (gone.length) {
      const used = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM companies WHERE plan IN (${gone.map(() => '?').join(',')})`).bind(...gone).first<{ n: number }>())?.n ?? 0
      if (used) return fail(`${used} compan${used === 1 ? 'y is' : 'ies are'} on a plan you removed. Move them to another plan first.`)
    }
    await saveSettings(env, { employerPlans: plans }, me.name)
    await logActivity(env, me.name, 'updated', 'settings', null, `Employer plans: ${plans.map((p) => p.name).join(', ')}`)
    return json({ ok: true, plans })
  }

  const user = path.match(/^\/api\/clients\/users\/(\d+)$/)
  if (user) {
    if (!can(me, 'jobs.manage')) return denied('change client access')
    const u = await env.DB.prepare(`SELECT a.*, co.name AS company FROM portal_accounts a LEFT JOIN companies co ON co.id = a.company_id WHERE a.id = ? AND a.kind = 'client'`).bind(Number(user[1])).first<Account & { company: string | null }>()
    if (!u) return fail('Not found', 404)
    if (req.method === 'PATCH') {
      const status = b.status === undefined ? u.status : b.status === 'disabled' ? 'disabled' : 'active'
      const role = b.role === undefined ? u.client_role : b.role === 'viewer' ? 'viewer' : 'manager'
      await env.DB.prepare('UPDATE portal_accounts SET status = ?, client_role = ? WHERE id = ?').bind(status, role, u.id).run()
      if (role !== u.client_role) {
        await logActivity(env, me.name, 'updated', 'company', u.company_id, `${u.name || u.email} is now ${role === 'viewer' ? 'a viewer' : 'a manager'} in the employer portal`)
        return json({ ok: true })
      }
      if (status === 'disabled') await env.DB.prepare('DELETE FROM portal_sessions WHERE account_id = ?').bind(u.id).run()
      await logActivity(env, me.name, 'updated', 'company', u.company_id, `Client portal access ${status === 'disabled' ? 'paused' : 'restored'} for ${u.name || u.email}`)
      return json({ ok: true })
    }
    if (req.method === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM portal_sessions WHERE account_id = ?').bind(u.id), env.DB.prepare('DELETE FROM portal_accounts WHERE id = ?').bind(u.id)])
      await logActivity(env, me.name, 'deleted', 'company', u.company_id, `Client portal access removed for ${u.name || u.email}`)
      return json({ ok: true })
    }
  }

  const fb = path.match(/^\/api\/clients\/application\/([A-Z]+-\d+)$/)
  if (fb) {
    if (!can(me, 'inbox.cv')) return denied('applications')
    const e = await getEnquiry(env, fb[1]) as (EnquiryRow & { client_cv: number }) | null
    if (!e || e.form !== 'cv') return fail('Not found', 404)
    const job = e.job_id ? await env.DB.prepare('SELECT j.client_company_id, co.name FROM jobs j LEFT JOIN companies co ON co.id = j.client_company_id WHERE j.id = ?').bind(e.job_id).first<{ client_company_id: number | null; name: string | null }>() : null
    if (req.method === 'GET') {
      const feedback = await env.DB.prepare(`SELECT author, decision, note, created_at FROM client_feedback WHERE enquiry_id = ?
          UNION ALL SELECT author, CASE WHEN rating IS NULL THEN 'note' ELSE 'rating' || rating END, note, created_at FROM client_notes WHERE enquiry_id = ? ORDER BY created_at DESC`).bind(e.id, e.id)
        .all<{ author: string; decision: string; note: string | null; created_at: string }>()
      const users = job?.client_company_id ? await env.DB.prepare(`SELECT COUNT(*) AS n FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND status = 'active'`).bind(job.client_company_id).first<{ n: number }>() : null
      return json({
        ok: true, client: job?.client_company_id ? { id: job.client_company_id, name: job.name, users: users?.n ?? 0 } : null,
        shared: !!e.client_shared_at, sharedAt: e.client_shared_at, sharedBy: e.client_shared_by, cv: !!e.client_cv, hasCv: !!e.cv_key,
        feedback: feedback.results.map((f) => ({ ...f, label: DECISIONS[f.decision] ?? (f.decision.startsWith('rating') ? '★'.repeat(Number(f.decision.slice(6))) : 'Note') })),
        canShare: can(me, 'jobs.manage'), canShareCv: can(me, 'jobs.manage') && can(me, 'inbox.cv_download'),
      })
    }
    if (req.method === 'PUT') {
      if (!can(me, 'jobs.manage')) return denied('share candidates with clients')
      if (!job?.client_company_id) return fail('Link this vacancy to a client company first (vacancy → Job information → Client company).')
      const share = b.share === true
      const withCv = share && b.cv === true && !!e.cv_key
      if (withCv && !can(me, 'inbox.cv_download')) return denied('share CVs')
      const first = share && !e.client_shared_at
      await env.DB.prepare('UPDATE enquiries SET client_shared_at = ?, client_shared_by = ?, client_cv = ?, updated_at = ? WHERE id = ?')
        .bind(share ? e.client_shared_at ?? nowIso() : null, share ? me.name : null, withCv ? 1 : 0, nowIso(), e.id).run()
      await logEvent(env, e.id, share ? `Shared with ${job.name} in the client portal${withCv ? ', with the CV' : ', without the CV'}` : `No longer shared with ${job.name}`, me.name)
      await logActivity(env, me.name, 'updated', 'submission', e.ref, `${e.ref}: ${share ? `shared with client ${job.name}${withCv ? ' (with CV)' : ''}` : `unshared from client ${job.name}`}`)
      // The employer hears about it by email, at the addresses they chose (hiring portal → Settings → Email).
      if (first) await tellEmployer(env, e.id, 'shared', { cv: withCv })
      return json({ ok: true })
    }
  }
  return fail('Not found', 404)
}

// ---------------- demo accounts ----------------
// One applicant and one employer for trying the portals, switched on and off by an admin
// (Settings → Demo accounts). They are read-only: every change is refused before anything runs,
// nothing is emailed or logged, and the employer sees the sample company below, never real data.

const DEMO_DOMAIN = '@demo.invalid'
const isDemo = (email: string) => email.toLowerCase().endsWith(DEMO_DOMAIN)
const DEMO_NO = 'This is a demo account, so nothing is saved. Create your own account to do this for real.'

async function demoRoute(req: Request, env: Env, path: string, a: Account): Promise<Response> {
  if (req.method !== 'GET') return fail(DEMO_NO, 403)
  const s = await settings(env)
  if (a.kind === 'applicant' && path === '/api/p/applicant') return json({ ok: true, ...demoApplicant(await applicantData(env, s, a)), demo: true })
  if (a.kind === 'client' && path === '/api/p/client') return json({ ok: true, ...demoEmployer(s, a), demo: true })
  if (a.kind === 'client' && (path === '/api/p/client/candidates' || path === '/api/p/client/board')) return json(demoEmployerList(path.slice('/api/p/client'.length), new URL(req.url)))
  const dc = path.match(/^\/api\/p\/client\/candidate\/([A-Z0-9-]{3,24})$/)
  const cand = dc && a.kind === 'client' ? demoCandidate(dc[1]) : null
  if (cand) return json({ ok: true, candidate: cand, answers: [['Notice period', '1 month'], ['Expected salary', 'KES 140,000']], message: 'A made-up cover letter for the demo.',
    notes: cand.rating ? [{ author: 'Demo Employer', note: 'Made-up note: strong answers on team leadership.', rating: cand.rating, at: daysAgo(1) }] : [], slots: cand.interview ? [{ ...cand.interview, minutes: 45, format: 'virtual', location: null, link: 'https://meet.example.com/demo' }] : [] })
  return fail('Files are not available in the demo.', 404)
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86400e3).toISOString()

function demoApplicant(d: Awaited<ReturnType<typeof applicantData>>) {
  return {
    ...d,
    profile: { ...d.profile, name: 'Demo Applicant', phone: '+254 700 000 000', location: 'Nairobi', education: 'BCom, University of Nairobi', experience: '4 years in customer operations', skills: 'Customer service, Excel, CRM tools', linkedin: '', summary: 'A sample profile for trying the applicant account.', cv: { name: 'Demo-CV.pdf', size: 184320, at: daysAgo(12) } },
    applications: [
      { ref: 'DEMO-1', applied: daysAgo(9), step: { key: 'interview', label: 'Interview', final: false }, todo: ['Choose an interview time'], job: { title: 'Customer Success Lead (sample)', ref: 'DEMO-J1', slug: null, location: 'Nairobi' }, link: null },
      { ref: 'DEMO-2', applied: daysAgo(21), step: { key: 'review', label: 'Under review', final: false }, todo: [], job: { title: 'Operations Analyst (sample)', ref: 'DEMO-J2', slug: null, location: 'Remote' }, link: null },
      { ref: 'DEMO-3', applied: daysAgo(60), step: { key: 'unsuccessful', label: 'Not successful', final: true }, todo: [], job: { title: 'Payroll Officer (sample)', ref: 'DEMO-J3', slug: null, location: 'Mombasa' }, link: null },
    ],
    applied: [],
  }
}

/** /api/demo: the admin switch for the demo accounts. Switching on (or a new password) shows a fresh password once. */
export async function demoStaffRoute(req: Request, env: Env, path: string, me: User): Promise<Response> {
  if (me.role !== 'admin') return denied('demo accounts')
  const list = async () => (await env.DB.prepare(`SELECT id, kind, email, username, status, password_set_at, last_seen_at FROM portal_accounts WHERE demo = 1 ORDER BY kind`).all()).results
  const both = async () => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM (SELECT email FROM portal_accounts WHERE demo = 0 GROUP BY email HAVING COUNT(DISTINCT kind) = 2)`).first<{ n: number }>())?.n ?? 0
  if (path === '/api/demo' && req.method === 'GET') return json({ ok: true, accounts: await list(), portal: crm(env), dualProfiles: (await settings(env)).portalAccess.dualProfiles, both: await both() })
  if (path === '/api/demo/access' && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const on = b.dualProfiles === true
    await saveSettings(env, { portalAccess: { dualProfiles: on } }, me.name)
    await logActivity(env, me.name, 'updated', 'settings', null, `Job seeker and employer on one sign-in: ${on ? 'allowed' : 'not allowed'}`, { category: 'settings' })
    return json({ ok: true, dualProfiles: on })
  }
  const m = path.match(/^\/api\/demo\/(applicant|client)$/)
  if (!m || req.method !== 'POST') return fail('Not found', 404)
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const a = await env.DB.prepare('SELECT * FROM portal_accounts WHERE demo = 1 AND kind = ?').bind(m[1]).first<Account>()
  if (!a) return fail('The demo accounts are missing. Apply the database migrations (0019).', 404)
  const label = m[1] === 'client' ? 'employer' : 'applicant'
  if (b.on === false) {
    await env.DB.batch([
      env.DB.prepare(`UPDATE portal_accounts SET status = 'disabled', password_hash = NULL, password_salt = NULL, password_iterations = NULL, password_set_at = NULL WHERE id = ?`).bind(a.id),
      env.DB.prepare('DELETE FROM portal_sessions WHERE account_id = ?').bind(a.id),
    ])
    await logActivity(env, me.name, 'updated', 'settings', null, `Demo ${label} account switched off`, { category: 'security' })
    return json({ ok: true, accounts: await list() })
  }
  // On, or a new password: readable, random, shown once. Old sessions end.
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789'
  const pick = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => abc[x % abc.length]).join('')
  const password = `demo-${pick(4)}-${pick(4)}-${pick(4)}`
  const h = await hashPassword(password)
  await env.DB.batch([
    env.DB.prepare(`UPDATE portal_accounts SET status = 'active', password_hash = ?, password_salt = ?, password_iterations = ?, password_set_at = ? WHERE id = ?`).bind(h.hash, h.salt, h.iterations, nowIso(), a.id),
    env.DB.prepare('DELETE FROM portal_sessions WHERE account_id = ?').bind(a.id),
  ])
  await logActivity(env, me.name, 'updated', 'settings', null, `Demo ${label} account ${a.status === 'active' ? 'given a new password' : 'switched on'}`, { category: 'security' })
  return json({ ok: true, accounts: await list(), password, username: a.username, page: `${crm(env)}/${m[1] === 'client' ? 'client' : 'account'}` })
}

// ---------------- settings shared by both portals: photo, profile, display and email ----------------

type Display = { density?: 'comfortable' | 'compact'; side?: 'full' | 'mini'; layout?: 'list' | 'board'; size?: number; confirm?: 'all' | 'risky' }
type Prefs = Record<string, unknown> & { display?: Display; mail?: MailPrefs; profile?: { phone?: string } } & TimingPrefs
const photoUrl = (a: Pick<Account, 'id' | 'photo_at'>) => (a.photo_at ? `/api/p/photo/${a.id}?v=${Date.parse(a.photo_at)}` : null)

/** What the pages need to know about the person's own settings. */
export function meSettings(a: Account) {
  const p = parse<Prefs>(a.prefs, {})
  return {
    photo: photoUrl(a), title: a.job_title ?? '', phone: p.profile?.phone ?? '',
    display: { density: 'comfortable', side: 'full', layout: 'list', size: 25, confirm: 'all', ...(p.display ?? {}) },
    mail: { to: p.mail?.to ?? '', copyMe: !!p.mail?.copyMe, notify: Object.fromEntries(MAIL_EVENTS.map((k) => [k, p.mail?.notify?.[k] ?? PERSON_DEFAULTS[k]])) },
    // What they chose themselves; null: what the team set (policy).
    summary: p.summary ?? null, quiet: p.quiet ?? null,
  }
}

/** A small picture sent by the page as a data URL (the page shrinks it first). */
export function imageData(v: unknown, max = 220_000): string | null | false {
  if (v === null || v === '') return null
  const d = String(v ?? '')
  return d.length <= max && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(d) ? d : false
}
/** Serves a stored data-URL picture as an image. */
export function servePicture(d: string | null) {
  const m = d?.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/)
  if (!m) return fail('Not found', 404)
  const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))
  return new Response(bin, { headers: { 'content-type': m[1], 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } })
}

async function settingsRoute(req: Request, env: Env, path: string, a: Account, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  // Calendar sync (Settings → Email & calendar): employers' interviews in their own calendar app.
  if (path === '/api/p/me/calendar' && a.kind === 'client' && a.company_id) return feedRoute(req, env, { kind: 'portal', id: a.id })
  const ph = path.match(/^\/api\/p\/photo\/(\d+)$/)
  if (ph && req.method === 'GET') {
    const id = Number(ph[1])
    const row = await env.DB.prepare('SELECT photo, company_id FROM portal_accounts WHERE id = ?').bind(id).first<{ photo: string | null; company_id: number | null }>()
    // Your own photo, or a colleague's at the same company.
    if (!row || (id !== a.id && !(a.kind === 'client' && a.company_id && row.company_id === a.company_id))) return fail('Not found', 404)
    return servePicture(row.photo)
  }
  if (!path.startsWith('/api/p/me/') || req.method !== 'POST') return null
  const me = `${a.name || a.email} (${a.kind === 'client' ? 'employer' : 'applicant'} portal)`
  const done = async () => {
    const fresh = await env.DB.prepare('SELECT * FROM portal_accounts WHERE id = ?').bind(a.id).first<Account>()
    return json({ ok: true, ...meSettings(fresh ?? a), name: fresh?.name ?? a.name })
  }
  if (path === '/api/p/me/photo') {
    const b = await body()
    const d = imageData(b.data)
    if (d === false) return fail('Choose a JPG, PNG or WebP picture.')
    if (await overLimit(env, `pphoto:${a.id}`, 30, 3600)) return fail('Too many changes. Please try again later.', 429)
    await env.DB.prepare('UPDATE portal_accounts SET photo = ?, photo_at = ? WHERE id = ?').bind(d, d ? nowIso() : null, a.id).run()
    return done()
  }
  if (path === '/api/p/me/profile') {
    const b = await body()
    const p = parse<Prefs>(a.prefs, {})
    const name = clean(b.name, 120)
    if (a.kind === 'client' && name.length < 2) return fail('Enter your name.')
    p.profile = { ...(p.profile ?? {}), phone: clean(b.phone, 40) }
    if (a.kind === 'client') await env.DB.prepare('UPDATE portal_accounts SET name = ?, job_title = ?, prefs = ? WHERE id = ?').bind(name, clean(b.title, 80) || null, JSON.stringify(p), a.id).run()
    else await env.DB.prepare('UPDATE portal_accounts SET prefs = ? WHERE id = ?').bind(JSON.stringify(p), a.id).run()
    return done()
  }
  if (path === '/api/p/me/prefs') {
    const b = await body()
    const p = parse<Prefs>(a.prefs, {})
    if (b.display && typeof b.display === 'object') {
      const d = b.display as Record<string, unknown>
      p.display = {
        ...(p.display ?? {}),
        ...(d.density === 'compact' || d.density === 'comfortable' ? { density: d.density } : {}),
        ...(d.side === 'mini' || d.side === 'full' ? { side: d.side } : {}),
        ...(d.layout === 'list' || d.layout === 'board' ? { layout: d.layout } : {}),
        ...([25, 50, 100].includes(Number(d.size)) ? { size: Number(d.size) } : {}),
        ...(d.confirm === 'all' || d.confirm === 'risky' ? { confirm: d.confirm } : {}),
      }
    }
    if (b.mail && typeof b.mail === 'object') {
      const m = b.mail as Record<string, unknown>
      const to = clean(m.to, 254).toLowerCase()
      if (to && !isEmail(to)) return fail('Enter a valid email address, or leave it empty to use your sign-in address.')
      const notify = (m.notify && typeof m.notify === 'object' ? m.notify : {}) as Record<string, unknown>
      p.mail = { to, copyMe: m.copyMe === true, notify: Object.fromEntries(MAIL_EVENTS.map((k) => [k, typeof notify[k] === 'boolean' ? notify[k] : (p.mail?.notify?.[k] ?? PERSON_DEFAULTS[k])])) }
      p.mailChanged = { by: a.staff_name || a.name || a.email, at: nowIso(), team: !!a.staff_name }
    }
    // Settings → Notifications: a summary, and quiet hours, where our team allows them.
    if ((b.summary || b.quiet) && a.kind === 'client' && a.company_id) {
      const own = await env.DB.prepare('SELECT portal_policy FROM companies WHERE id = ?').bind(a.company_id).first<{ portal_policy: string | null }>()
      const pol = companyPolicy((await settings(env)).employerPortal, own?.portal_policy)
      if (b.summary) {
        if (!pol.summary.on) return fail('Summaries are switched off for your company. Please contact us if you need them.', 403)
        const v = readSummary(b.summary)
        if (typeof v === 'string') return fail(v)
        p.summary = v
      }
      if (b.quiet) {
        if (!pol.quiet.ownHours) return fail('Quiet hours are set by our team for your company.', 403)
        const v = readQuiet(b.quiet)
        if (typeof v === 'string') return fail(v)
        p.quiet = v
      }
    }
    await env.DB.prepare('UPDATE portal_accounts SET prefs = ? WHERE id = ?').bind(JSON.stringify(p), a.id).run()
    return done()
  }
  if (path === '/api/p/me/test-mail') {
    if (await overLimit(env, `ptestmail:${a.id}`, 5, 3600)) return fail('You have sent several test emails. Please try again later.', 429)
    const p = parse<Prefs>(a.prefs, {})
    const to = p.mail?.to && isEmail(p.mail.to) ? p.mail.to : a.email
    const s = await settings(env)
    const r = await sendMail(env, { to, subject: `Test email from the ${s.senderName} portal`, text: `This is a test. Emails from your ${s.senderName} portal will arrive at this address.\n\nSent at your request (${me}).` })
    if (r.status === 'failed') return fail(`The email could not be sent: ${r.error ?? 'unknown error'}`, 502)
    return json({ ok: true, to })
  }
  return fail('Not found', 404)
}
