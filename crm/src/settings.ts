// Settings that admins change on the portal's Settings page. Stored in D1 as
// JSON; anything not saved yet falls back to the defaults below (which come
// from wrangler.toml where they exist). API keys stay as Wrangler secrets.
import { type Env, clean, isEmail, list, parseAddress } from './util'

export interface Template { name: string; body: string }
/** "When a <form> submission's <match> is <value>, give it to <owner>." */
export interface AssignRule { form: 'enquiry' | 'cv'; match: 'any' | 'type' | 'service' | 'career'; value: string; owner: string }
export interface Assignment {
  enabled: boolean
  rules: AssignRule[]
  /** When no rule matches, take turns between these people (empty: leave unassigned). */
  rotate: string[]
  /** Email the new owner as well as the alert list. */
  notifyOwner: boolean
}
export interface Settings {
  senderName: string
  senderEmail: string
  /** Everyone who gets alerts and the daily digest. */
  teamEmails: string[]
  /** Optional: who gets Contact form alerts instead of the team list. */
  contactEmails: string[]
  /** Optional: who gets CV alerts instead of the team list. */
  cvEmails: string[]
  digest: boolean
  /** Shown to senders, e.g. "within one working day". */
  replyPromise: string
  /** Reply-time target used on the Overview. */
  replyTargetHours: number
  signature: string
  confirmContact: { subject: string; body: string }
  confirmCv: { subject: string; body: string }
  templates: { enquiry: Template[]; cv: Template[] }
  assignment: Assignment
  /** Delete finished submissions (won, lost, closed) this many months after their last activity. 0 keeps them. */
  retentionMonths: number
  /** Delete CV files this many months after they were sent. 0 keeps them. */
  cvMonths: number
}

/** Fill-in fields available in confirmation emails and reply templates. */
export const PLACEHOLDERS = ['{first_name}', '{name}', '{ref}', '{reply_time}', '{company}', '{my_name}'] as const

export function defaults(env: Env): Settings {
  const from = parseAddress(env.MAIL_FROM || 'Avenyra Global <hello@avenyraglobal.com>')
  const company = from.name || 'Avenyra Global'
  return {
    senderName: company,
    senderEmail: from.email,
    teamEmails: list(env.TEAM_EMAIL),
    contactEmails: [],
    cvEmails: [],
    digest: true,
    replyPromise: 'within one working day',
    replyTargetHours: 24,
    signature: `${company}\nPeople. Potential. Progress.\nNairobi, Kenya`,
    confirmContact: {
      subject: 'We’ve received your enquiry ({ref})',
      body: 'Dear {first_name},\n\nThank you for contacting {company}. We have received your enquiry and a member of our team will reply {reply_time}.\n\nYour reference is {ref}. If you want to add anything, simply reply to this email and it will reach the same team.',
    },
    confirmCv: {
      subject: 'We’ve received your CV ({ref})',
      body: 'Dear {first_name},\n\nThank you for sending your CV to {company}. It is now in our talent pool, and our recruitment team will contact you when a suitable role opens.\n\nYour reference is {ref}. To update your details or add anything, simply reply to this email.',
    },
    assignment: { enabled: false, rules: [], rotate: [], notifyOwner: true },
    retentionMonths: 0,
    cvMonths: 0,
    templates: {
      enquiry: [
        { name: 'Suggest a call', body: 'Dear {first_name},\n\nThank you for contacting {company}. I would be glad to discuss this with you. Are you available for a short call this week? Please let me know a day and time that suits you.\n\nKind regards,\n{my_name}' },
        { name: 'Ask for more details', body: 'Dear {first_name},\n\nThank you for your enquiry. So that we can prepare the right proposal, could you tell us a little more about:\n\n- the roles and number of people you need\n- where the team will be based\n- when you would like to start\n\nKind regards,\n{my_name}' },
        { name: 'Follow up on proposal', body: 'Dear {first_name},\n\nI wanted to follow up on the proposal we shared. Do you have any questions, or would it help to go through it together on a short call?\n\nKind regards,\n{my_name}' },
      ],
      cv: [
        { name: 'CV received, in talent pool', body: 'Dear {first_name},\n\nThank you for sending your CV. We have added it to our talent pool and will contact you when a role that matches your experience opens.\n\nKind regards,\n{my_name}' },
        { name: 'Invite to interview', body: 'Dear {first_name},\n\nThank you for your application. We would like to invite you to a short interview. Could you let us know your availability over the next few days?\n\nKind regards,\n{my_name}' },
        { name: 'Not suitable at the moment', body: 'Dear {first_name},\n\nThank you for your interest in working with {company}. We do not have a suitable role for your profile at the moment, but we will keep your CV on file and contact you if that changes.\n\nKind regards,\n{my_name}' },
      ],
    },
  }
}

// A short cache, so each request doesn't re-read settings. Saving clears it here;
// other running copies of the Worker pick changes up within CACHE_MS.
const CACHE_MS = 15_000
let cache: { at: number; value: Settings } | null = null

export async function settings(env: Env): Promise<Settings> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value
  const rows = await env.DB.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>().catch(() => ({ results: [] as { key: string; value: string }[] }))
  const value = defaults(env) as unknown as Record<string, unknown>
  for (const r of rows.results) {
    if (!(r.key in value)) continue
    try { value[r.key] = JSON.parse(r.value) } catch { /* keep the default */ }
  }
  cache = { at: Date.now(), value: value as unknown as Settings }
  return cache.value
}

/** The domain emails can be sent from: the one verified with the mail provider (from MAIL_FROM). */
export const verifiedDomain = (env: Env) => parseAddress(env.MAIL_FROM || '').email.split('@')[1]?.toLowerCase() ?? ''

/** Checks and cleans what the Settings page sent. Returns the clean values or an error message. */
export function validate(env: Env, input: Record<string, unknown>): { ok: true; value: Partial<Settings> } | { ok: false; error: string } {
  const out: Partial<Settings> = {}
  const emails = (v: unknown, label: string, required = false): string[] | string => {
    const arr = (Array.isArray(v) ? v : String(v ?? '').split(/[\s,;]+/)).map((s) => clean(s, 254).toLowerCase()).filter(Boolean)
    const bad = arr.find((e) => !isEmail(e))
    if (bad) return `“${bad}” in ${label} is not a valid email address.`
    if (required && !arr.length) return `${label} needs at least one email address.`
    if (arr.length > 20) return `${label} can have at most 20 addresses.`
    return [...new Set(arr)]
  }
  const text = (v: unknown, max: number) => clean(v, max, true)

  if ('senderName' in input) {
    const v = clean(input.senderName, 80).replace(/[<>"]/g, '')
    if (!v) return { ok: false, error: 'Enter the sender name.' }
    out.senderName = v
  }
  if ('senderEmail' in input) {
    const v = clean(input.senderEmail, 254).toLowerCase()
    const domain = verifiedDomain(env)
    if (!isEmail(v)) return { ok: false, error: 'Enter a valid sender email address.' }
    if (domain && v.split('@')[1] !== domain) return { ok: false, error: `The sender email must end in @${domain}, the domain verified for sending.` }
    out.senderEmail = v
  }
  for (const [key, label, required] of [['teamEmails', 'Team alerts', true], ['contactEmails', 'Contact form alerts', false], ['cvEmails', 'CV alerts', false]] as const) {
    if (!(key in input)) continue
    const r = emails(input[key], label, required)
    if (typeof r === 'string') return { ok: false, error: r }
    out[key] = r
  }
  if ('digest' in input) out.digest = input.digest === true
  if ('replyPromise' in input) out.replyPromise = clean(input.replyPromise, 80) || 'within one working day'
  if ('replyTargetHours' in input) {
    const n = Number(input.replyTargetHours)
    if (!Number.isFinite(n) || n < 1 || n > 168) return { ok: false, error: 'The reply-time target must be between 1 and 168 hours.' }
    out.replyTargetHours = Math.round(n)
  }
  if ('signature' in input) out.signature = text(input.signature, 1000)
  for (const key of ['confirmContact', 'confirmCv'] as const) {
    if (!(key in input)) continue
    const v = (input[key] ?? {}) as Record<string, unknown>
    const subject = clean(v.subject, 160)
    const body = text(v.body, 5000)
    if (!subject || !body) return { ok: false, error: 'Confirmation emails need a subject and a message.' }
    out[key] = { subject, body }
  }
  if ('templates' in input) {
    const t = (input.templates ?? {}) as Record<string, unknown>
    const one = (arr: unknown) => (Array.isArray(arr) ? arr : []).slice(0, 15)
      .map((x) => ({ name: clean((x as Template)?.name, 60), body: text((x as Template)?.body, 5000) }))
      .filter((x) => x.name && x.body)
    out.templates = { enquiry: one(t.enquiry), cv: one(t.cv) }
  }
  for (const key of ['retentionMonths', 'cvMonths'] as const) {
    if (!(key in input)) continue
    const n = Number(input[key])
    if (!Number.isInteger(n) || n < 0 || n > 120) return { ok: false, error: 'Keep-for periods must be whole months between 0 and 120.' }
    if (n > 0 && n < 3) return { ok: false, error: 'Keep things for at least 3 months, so follow-ups are not lost.' }
    out[key] = n
  }
  if ('assignment' in input) {
    const a = (input.assignment ?? {}) as Record<string, unknown>
    const rules = (Array.isArray(a.rules) ? a.rules : []).slice(0, 40).map((r) => {
      const x = r as Record<string, unknown>
      return {
        form: x.form === 'cv' ? 'cv' : 'enquiry',
        match: (['any', 'type', 'service', 'career'] as const).includes(x.match as AssignRule['match']) ? x.match as AssignRule['match'] : 'any',
        value: clean(x.value, 120),
        owner: clean(x.owner, 60),
      } as AssignRule
    }).filter((r) => r.owner && (r.match === 'any' || r.value))
    const rotate = [...new Set((Array.isArray(a.rotate) ? a.rotate : []).map((n) => clean(n, 60)).filter(Boolean))].slice(0, 30)
    out.assignment = { enabled: a.enabled === true, rules, rotate, notifyOwner: a.notifyOwner !== false }
  }
  return { ok: true, value: out }
}

/**
 * The owner for a new submission under the assignment rules, or null.
 * Rules are checked in order; the first match wins. Otherwise people in the rotation take turns.
 */
export async function autoAssign(env: Env, s: Settings, sub: { form: string; enquiry_type?: string; solution?: string; career?: string }) {
  const a = s.assignment
  if (!a?.enabled) return null
  const active = new Set((await env.DB.prepare('SELECT name FROM users WHERE active = 1').all<{ name: string }>()).results.map((u) => u.name))
  const value = (m: AssignRule['match']) => (m === 'type' ? sub.enquiry_type : m === 'service' ? sub.solution : m === 'career' ? sub.career : '') ?? ''
  for (const r of a.rules) {
    if (r.form !== sub.form || !active.has(r.owner)) continue
    if (r.match === 'any' || value(r.match).toLowerCase() === r.value.toLowerCase()) return { owner: r.owner, how: 'rule' as const }
  }
  const pool = a.rotate.filter((n) => active.has(n))
  if (!pool.length) return null
  // A shared counter in the settings table, so turns continue across requests.
  const row = await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('rotateIndex', '1')
    ON CONFLICT(key) DO UPDATE SET value = CAST(value AS INTEGER) + 1 RETURNING value`).first<{ value: string }>()
  return { owner: pool[(Number(row?.value ?? 1) - 1) % pool.length], how: 'rotation' as const }
}

export async function save(env: Env, value: Partial<Settings>, by: string) {
  const stmts = Object.entries(value).map(([key, v]) =>
    env.DB.prepare(`INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`).bind(key, JSON.stringify(v), by))
  if (stmts.length) await env.DB.batch(stmts)
  cache = null
}

/** Fills {first_name}, {ref} and the other fields. Unknown {words} are left as they are. */
export function fillIn(text: string, s: Settings, vars: { name?: string; ref?: string; me?: string }) {
  const map: Record<string, string> = {
    '{first_name}': (vars.name ?? '').trim().split(/\s+/)[0] || 'there',
    '{name}': vars.name ?? '',
    '{ref}': vars.ref ?? '',
    '{reply_time}': s.replyPromise,
    '{company}': s.senderName,
    '{my_name}': vars.me ?? '',
  }
  return text.replace(/\{[a-z_]+\}/g, (m) => map[m] ?? m)
}

/** Who gets alerts for a form: its own list if set, otherwise the team list. */
export const alertRecipients = (s: Settings, form: string) => {
  const own = form === 'cv' ? s.cvEmails : s.contactEmails
  return own.length ? own : s.teamEmails
}

/** Addresses whose mailbox replies are sent on to the visitor (besides portal users). */
export const teamAddresses = (env: Env, s: Settings) =>
  [...new Set([...s.teamEmails, ...s.contactEmails, ...s.cvEmails, ...list(env.TEAM_EMAIL)].map((e) => e.toLowerCase()))]
