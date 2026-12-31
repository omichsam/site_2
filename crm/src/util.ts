export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  /** R2 bucket for CVs, documents and email attachments. Without it they are kept in the database (up to 5 MB a file, src/blobs.ts). */
  FILES?: R2Bucket
  SITE_ORIGIN: string
  CRM_URL: string
  MAIL_FROM: string
  REPLY_DOMAIN: string
  TEAM_EMAIL: string
  MAIL_PROVIDER: 'resend' | 'brevo' | 'log'
  /** One-time key for creating the first admin account. ADMIN_PASSWORD is accepted too, for older setups. */
  SETUP_KEY?: string
  /** Encrypts email keys and passwords saved on Settings → Email. */
  SETTINGS_KEY?: string
  ADMIN_PASSWORD?: string
  /** Local development only (.dev.vars): "1" signs in without the two-step code on localhost. Never set it on the live portal. */
  LOCAL_SKIP_TWO_STEP?: string
  RESEND_API_KEY?: string
  BREVO_API_KEY?: string
  TURNSTILE_SECRET?: string
  /** Optional: Anthropic API key for the vacancy assistant (a key saved in Settings → AI services wins). */
  ANTHROPIC_API_KEY?: string
  /** Tests only (.dev.vars): the address of a stand-in for the AI services on this computer (ai.ts). Never set it on the live portal. */
  AI_TEST_URL?: string
  /** Optional: "Continue with Google" on the applicant account and client portal (an OAuth web client; see crm/README.md). */
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  /** Optional: "Continue with LinkedIn" (a LinkedIn app with "Sign In with LinkedIn using OpenID Connect"). */
  LINKEDIN_CLIENT_ID?: string
  LINKEDIN_CLIENT_SECRET?: string
}

export const STATUSES = ['new', 'contacted', 'in_progress', 'won', 'lost', 'closed'] as const
export type Status = (typeof STATUSES)[number]
export const STATUS_LABEL: Record<Status, string> = {
  new: 'New',
  contacted: 'Contacted',
  in_progress: 'In progress',
  won: 'Won',
  lost: 'Lost',
  closed: 'Closed',
}
/** The website forms that feed the CRM. */
export const FORMS = ['enquiry', 'cv'] as const
export type FormKind = (typeof FORMS)[number]
/** CVs move through the same statuses: each is a group of recruitment stages (Settings → Hiring process), named
 *  so that it fits every stage in it. "In progress" holds Shortlisted, Interview, Assessment and Offer. */
export const CV_STATUS_LABEL: Record<Status, string> = {
  new: 'New',
  contacted: 'Screening',
  in_progress: 'In progress',
  won: 'Hired',
  lost: 'Not successful',
  closed: 'Closed',
}
export const statusLabel = (form: string | null | undefined, s: Status) => (form === 'cv' ? CV_STATUS_LABEL : STATUS_LABEL)[s]
/** Statuses that need no further action. */
export const DONE: Status[] = ['won', 'lost', 'closed']

export const nowIso = () => new Date().toISOString()

export function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  })
}

export const fail = (message: string, status = 400, headers: HeadersInit = {}) => json({ ok: false, error: message }, status, headers)

export function randomHex(bytes = 16) {
  const a = crypto.getRandomValues(new Uint8Array(bytes))
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const list = (value: string | undefined) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean)

/** Text from a form field: trimmed, single line unless multiline, cut to max length. */
export function clean(value: unknown, max: number, multiline = false) {
  if (typeof value !== 'string') return ''
  let s = value.replace(/\u0000/g, '').trim()
  // One-line fields (names, organisations, titles): drop anything that looks like an HTML tag,
  // so text such as "<img ...>" never shows up in the portal or in emails.
  if (!multiline) s = s.replace(/[\r\n\t]+/g, ' ').replace(/<\/?[a-z!][^>]*>/gi, ' ').replace(/\s{2,}/g, ' ').trim()
  return s.slice(0, max)
}

export const isEmail = (s: string) => s.length <= 254 && /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/.test(s)

/** "Name <a@b.c>" → { name, email } */
export function parseAddress(value: string) {
  const m = value.match(/^\s*(.*?)\s*<([^>]+)>\s*$/)
  return m ? { name: m[1].replace(/^"|"$/g, ''), email: m[2].trim() } : { name: '', email: value.trim() }
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export const replyAddress = (env: Env, token: string) => `reply+${token}@${env.REPLY_DOMAIN}`

/** Fixed-window counter in D1. Returns true when the caller is over the limit. */
export async function overLimit(env: Env, key: string, max: number, windowSeconds: number) {
  const now = Math.floor(Date.now() / 1000)
  // One database trip: count this request (starting a new window when the last one has ended) and
  // read the total back. The (max + 1)th request in a window is refused, as before.
  const row = await env.DB.prepare(`INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
    ON CONFLICT(key) DO UPDATE SET
      count = CASE WHEN ?2 - window_start >= ?3 THEN 1 ELSE count + 1 END,
      window_start = CASE WHEN ?2 - window_start >= ?3 THEN ?2 ELSE window_start END
    RETURNING count`).bind(key, now, windowSeconds).first<{ count: number }>()
  return (row?.count ?? 1) > max
}

export const clientIp = (req: Request) => req.headers.get('cf-connecting-ip') ?? 'local'
