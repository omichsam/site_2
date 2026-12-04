// How the portal sends email, set on Settings → Email. Overrides MAIL_PROVIDER and
// the API-key secrets from wrangler.toml when saved. Keys and passwords are stored
// encrypted (AES-GCM) with a key derived from the SETTINGS_KEY secret, and are never
// sent back to the browser.
import { type Env, clean, isEmail, nowIso } from './util'

export type Provider = 'log' | 'resend' | 'brevo' | 'smtp'
export interface MailConnection {
  provider: Provider
  smtp?: { host: string; port: number; security: 'tls' | 'starttls' | 'none'; user: string }
  /** Encrypted API key or SMTP password. */
  secret?: string
  /** Where mail to unknown reply addresses is forwarded (must be a verified Email Routing destination). */
  forwardTo?: string
  updatedAt?: string
  updatedBy?: string
}
export interface ResolvedMail { provider: Provider; key?: string; smtp?: MailConnection['smtp'] & { pass: string }; source: 'portal' | 'wrangler' }

const enc = new TextEncoder()
const dec = new TextDecoder()
const keySecret = (env: Env) => env.SETTINGS_KEY || env.SETUP_KEY || env.ADMIN_PASSWORD || ''

async function aesKey(env: Env) {
  const secret = keySecret(env)
  if (!secret) throw new Error('Set the SETTINGS_KEY secret before saving email passwords or keys.')
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`avenyra-mail:${secret}`))
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
const toB64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export async function encrypt(env: Env, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), enc.encode(text)))
  return `${toB64(iv)}.${toB64(ct)}`
}
export async function decrypt(env: Env, value: string) {
  const [iv, ct] = value.split('.')
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, await aesKey(env), fromB64(ct)))
}

export async function getConnection(env: Env): Promise<MailConnection | null> {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'mailConnection'`).first<{ value: string }>().catch(() => null)
  try { return row ? JSON.parse(row.value) : null } catch { return null }
}

/** The connection in use: the one saved in the portal, otherwise wrangler.toml and its secrets. */
export async function resolveMail(env: Env): Promise<ResolvedMail> {
  const c = await getConnection(env)
  if (c?.provider) {
    const secret = c.secret ? await decrypt(env, c.secret).catch(() => '') : ''
    if (c.provider === 'smtp' && c.smtp) return { provider: 'smtp', smtp: { ...c.smtp, pass: secret }, source: 'portal' }
    return { provider: c.provider, key: secret, source: 'portal' }
  }
  const p = env.MAIL_PROVIDER
  return { provider: p, key: p === 'brevo' ? env.BREVO_API_KEY : p === 'resend' ? env.RESEND_API_KEY : undefined, source: 'wrangler' }
}

/** What the Settings page may see: never the key or password itself. */
export async function connectionForPage(env: Env) {
  const c = await getConnection(env)
  const r = await resolveMail(env)
  return {
    provider: r.provider,
    source: r.source,
    ready: r.provider === 'log' || (r.provider === 'smtp' ? !!r.smtp?.host && !!r.smtp?.pass : !!r.key),
    smtp: c?.smtp ?? { host: '', port: 465, security: 'tls', user: '' },
    hasSecret: !!c?.secret,
    forwardTo: c?.forwardTo ?? '',
    canStoreSecrets: !!keySecret(env),
    settingsKeySet: !!env.SETTINGS_KEY,
    updatedAt: c?.updatedAt ?? null,
    updatedBy: c?.updatedBy ?? null,
  }
}

export async function saveConnection(env: Env, input: Record<string, unknown>, by: string) {
  const old = await getConnection(env)
  const provider = (['log', 'resend', 'brevo', 'smtp'] as const).includes(input.provider as Provider) ? input.provider as Provider : null
  if (!provider) return 'Choose how email is sent.'
  const next: MailConnection = { provider, forwardTo: '', updatedAt: nowIso(), updatedBy: by }
  const forward = clean(input.forwardTo, 254).toLowerCase()
  if (forward && !isEmail(forward)) return 'The forwarding address is not a valid email address.'
  next.forwardTo = forward
  const secretIn = typeof input.secret === 'string' ? input.secret.trim() : ''
  if (provider === 'smtp') {
    const s = (input.smtp ?? {}) as Record<string, unknown>
    const host = clean(s.host, 200).toLowerCase()
    const port = Number(s.port)
    const security = (['tls', 'starttls', 'none'] as const).includes(s.security as 'tls') ? s.security as 'tls' : 'tls'
    const user = clean(s.user, 254)
    if (!/^[a-z0-9.-]+$/.test(host)) return 'Enter the mail server, for example mail.avenyraglobal.com.'
    if (![25, 465, 587, 2525].includes(port)) return 'Use port 465 (SSL) or 587 (STARTTLS).'
    if (port === 25) return 'Port 25 is blocked for outgoing mail on Cloudflare. Use 465 or 587.'
    if (!user) return 'Enter the mailbox username (usually the full email address).'
    next.smtp = { host, port, security, user }
  }
  if (provider !== 'log') {
    const sameKind = old?.provider === provider
    if (secretIn) next.secret = await encrypt(env, secretIn)
    else if (sameKind && old?.secret) next.secret = old.secret
    else return provider === 'smtp' ? 'Enter the mailbox password.' : 'Enter the API key.'
  }
  await env.DB.prepare(`INSERT INTO settings (key, value, updated_by) VALUES ('mailConnection', ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_by = excluded.updated_by`).bind(JSON.stringify(next), by).run()
  return null
}

/** Removes the saved connection, so wrangler.toml and its secrets are used again. */
export async function resetConnection(env: Env) {
  await env.DB.prepare(`DELETE FROM settings WHERE key = 'mailConnection'`).run()
}

/** Checks the reply address's MX records, to show whether replies can come back in. */
export async function inboundStatus(env: Env) {
  const domain = env.REPLY_DOMAIN
  let mx: string[] = []
  let error = ''
  try {
    const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`, { headers: { accept: 'application/dns-json' } })
    const data = await res.json<{ Answer?: { data: string }[] }>()
    mx = (data.Answer ?? []).map((a) => a.data.split(' ').pop()!.replace(/\.$/, '').toLowerCase())
  } catch (e) { error = e instanceof Error ? e.message : String(e) }
  const routing = mx.some((h) => h.endsWith('.mx.cloudflare.net'))
  const last = await env.DB.prepare(`SELECT MAX(created_at) AS t FROM messages WHERE kind = 'in' AND subject NOT IN ('Website enquiry', 'CV submitted on the website')`).first<{ t: string | null }>()
  return { domain, mx, routing, error, lastReply: last?.t ?? null }
}
