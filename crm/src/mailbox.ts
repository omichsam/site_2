// The email workspace around each conversation (a submission's thread):
//  - mail folders (Inbox, Starred, Snoozed, Sent, Archive, Spam, Trash), unread, labels;
//    kept apart from the workflow (status, recruitment stage), which they never change
//  - writing emails: drafts, CC and BCC, formatting, signatures, attachments, forwarding,
//    "important", sending later and a few seconds to undo
//  - attachments in R2 when it is bound, otherwise in D1 in parts; zip downloads
//  - open tracking (optional) and the conversation as a file
import { deleteBlob, readBlob } from './blobs'
import { prefsOf, type Signature } from './accounts'
import { logActivity } from './activity'
import { fireWebhooks } from './api'
import type { User } from './auth'
import { enterStage, getEnquiry, logEvent, stageByStatus, type EnquiryRow } from './enquiries'
import { sendMail, type MailFile } from './mail'
import { notify } from './notify'
import { can, canSee, denied, inboxScope, loadAccess } from './permissions'
import { settings } from './settings'
import { subjectFor } from './templates'
import { type Env, clean, DONE, escapeHtml, fail, isEmail, json, list, nowIso, randomHex, replyAddress, statusLabel, type Status } from './util'

const REF = '(?:AVG|CV)-[A-Z0-9]+'
const NAIROBI = 3 * 3600 * 1000

// ---------- folders ----------

export const BOXES = ['inbox', 'unread', 'starred', 'snoozed', 'sent', 'archive', 'spam', 'trash'] as const
const NOT_BINNED = `COALESCE(e.mail_folder, '') NOT IN ('spam', 'trash')`

/**
 * The SQL for a mail folder. No folder: the workflow views (Open, Needs reply…), which
 * cover everything except spam and the bin, archived or not.
 */
export function boxWhere(box: string): { sql: string; binds: unknown[]; order: string | null } {
  const now = nowIso()
  switch (box) {
    case 'inbox': return { sql: `e.mail_folder IS NULL AND (e.snoozed_until IS NULL OR e.snoozed_until <= ?)`, binds: [now], order: null }
    case 'unread': return { sql: `e.unread = 1 AND ${NOT_BINNED}`, binds: [], order: null }
    case 'starred': return { sql: `e.starred = 1 AND ${NOT_BINNED}`, binds: [], order: null }
    case 'snoozed': return { sql: `e.snoozed_until > ? AND ${NOT_BINNED}`, binds: [now], order: 'e.snoozed_until ASC' }
    case 'sent': return { sql: `e.last_outbound_at IS NOT NULL AND ${NOT_BINNED}`, binds: [], order: 'e.last_outbound_at DESC' }
    case 'archive': case 'spam': case 'trash': return { sql: 'e.mail_folder = ?', binds: [box], order: box === 'archive' ? null : 'e.folder_at DESC' }
    default: return { sql: NOT_BINNED, binds: [], order: null }
  }
}

/** Advanced search on the list: sender, recipient, subject, attachments, label, and words in any email or note. */
export function searchWhere(url: URL): { sql: string[]; binds: unknown[] } {
  const sql: string[] = []
  const binds: unknown[] = []
  const like = (v: string) => `%${v.replace(/[%_]/g, '')}%`
  const sender = clean(url.searchParams.get('sender') ?? '', 120)
  if (sender) {
    sql.push(`(c.email LIKE ? OR c.name LIKE ? OR EXISTS (SELECT 1 FROM messages m WHERE m.enquiry_id = e.id AND m.kind IN ('in', 'out') AND (m.from_addr LIKE ? OR m.author LIKE ?)))`)
    binds.push(like(sender), like(sender), like(sender), like(sender))
  }
  const recipient = clean(url.searchParams.get('recipient') ?? '', 120)
  if (recipient) {
    sql.push(`EXISTS (SELECT 1 FROM messages m WHERE m.enquiry_id = e.id AND m.kind = 'out' AND (m.to_addr LIKE ? OR m.cc LIKE ? OR m.bcc LIKE ?))`)
    binds.push(like(recipient), like(recipient), like(recipient))
  }
  const subject = clean(url.searchParams.get('subject') ?? '', 120)
  if (subject) {
    sql.push(`(e.enquiry_type LIKE ? OR EXISTS (SELECT 1 FROM messages m WHERE m.enquiry_id = e.id AND m.subject LIKE ?))`)
    binds.push(like(subject), like(subject))
  }
  if (url.searchParams.get('has') === 'attachment') sql.push(`(e.cv_key IS NOT NULL OR e.attachments IS NOT NULL OR EXISTS (SELECT 1 FROM mail_files f WHERE f.enquiry_id = e.id AND f.message_id IS NOT NULL))`)
  const label = Number(url.searchParams.get('label') ?? 0)
  if (label) { sql.push('EXISTS (SELECT 1 FROM enquiry_labels l WHERE l.enquiry_id = e.id AND l.label_id = ?)'); binds.push(label) }
  return { sql, binds }
}

// ---------- formatting ----------

const ALLOWED = new Set(['p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'ul', 'ol', 'li', 'a', 'blockquote', 'h3', 'h4', 'hr', 'sub', 'sup'])
const VOID = new Set(['br', 'hr'])
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&')

/** A safe link target: web, email or phone only. */
export function safeHref(raw: string) {
  const v = decode(raw).replace(/[\u0000-\u001f\u007f\s]+/g, '')
  return /^(https?:\/\/|mailto:|tel:)/i.test(v) ? v : ''
}

/**
 * Formatted text from the editor, reduced to plain formatting: bold, italic, underline,
 * lists, quotes and links. Every attribute except a link's address is dropped, and tags
 * are balanced, so the result is safe to store, send and show.
 */
export function cleanHtml(input: string) {
  const s = String(input ?? '').slice(0, 200000)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|head|title|iframe|object|embed|template|svg|math|noscript|textarea|select|form|button)\b[\s\S]*?<\/\1\s*>/gi, '')
  const out: string[] = []
  const open: string[] = []
  const text = (t: string) => t.replace(/&(?!([a-z]+|#\d+|#x[0-9a-f]+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  let last = 0
  for (const m of s.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^<>]*)>/g)) {
    out.push(text(s.slice(last, m.index)))
    last = m.index! + m[0].length
    let tag = m[2].toLowerCase()
    if (tag === 'strong') tag = 'b'
    if (tag === 'em') tag = 'i'
    if (!ALLOWED.has(tag)) continue
    if (m[1]) {
      const at = open.lastIndexOf(tag)
      if (at === -1) continue
      while (open.length > at) out.push(`</${open.pop()}>`)
      continue
    }
    if (VOID.has(tag)) { out.push(`<${tag}>`); continue }
    if (tag === 'a') {
      const href = m[3].match(/\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i)
      const url = href ? safeHref(href[2] ?? href[3] ?? href[4] ?? '') : ''
      out.push(url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">` : '<a>')
    } else out.push(`<${tag}>`)
    open.push(tag)
  }
  out.push(text(s.slice(last)))
  while (open.length) out.push(`</${open.pop()}>`)
  return out.join('').replace(/(<br>\s*){3,}/g, '<br><br>').trim()
}

/** Plain text from cleaned HTML, for the text part of the email and for search. */
export function htmlToText(html: string) {
  return decode(html
    .replace(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, t: string) => {
      const label = t.replace(/<[^>]+>/g, '')
      const target = decode(href).replace(/^mailto:/i, '')
      return label.includes(target) ? label : `${label} (${target})`
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<hr[^>]*>/gi, '\n———\n')
    .replace(/<\/(p|div|h3|h4|blockquote|ul|ol)>/gi, '\n')
    .replace(/<(p|div|h3|h4|blockquote|ul|ol)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Plain text as simple HTML paragraphs. */
export const textToHtml = (text: string) =>
  text.trim().split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('')

/** The email around the content: readable widths, paragraphs spaced, quotes marked. */
function emailHtml(content: string, footer: string) {
  const styled = content
    .replace(/<p>/g, '<p style="margin:0 0 12px">')
    .replace(/<blockquote>/g, '<blockquote style="margin:0 0 12px;padding:0 0 0 12px;border-left:3px solid #d9d3ea;color:#4a4560">')
    .replace(/<a href=/g, '<a style="color:#4b3fa8" href=')
    .replace(/<(ul|ol)>/g, '<$1 style="margin:0 0 12px;padding-left:22px">')
  return `<!doctype html><html><body style="margin:0;padding:20px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#1c1830;font-size:15px;line-height:1.6"><div style="max-width:640px">${styled}${footer}</div></body></html>`
}

// ---------- signatures ----------

interface Sender { name: string; job_title?: string | null; phone?: string | null; prefs?: string | null }

export function signatureParts(env: Env, u: Sender, company: string, s: Signature = prefsOf(u).signature) {
  const name = s.name || u.name
  const position = s.position || u.job_title || ''
  const phone = s.phone || u.phone || ''
  const website = s.website
  const site = website ? (/^https?:\/\//i.test(website) ? website : `https://${website}`) : ''
  const logo = s.logo ? `${list(env.SITE_ORIGIN)[0]?.replace(/\/$/, '') ?? ''}/logo-512.png` : ''
  const text = ['--', name, [position, company].filter(Boolean).join(', '), [phone, website].filter(Boolean).join(' · ')].filter(Boolean).join('\n')
  const html = `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:20px;border-top:1px solid #e3dff0;padding-top:12px"><tr>${
    logo ? `<td style="padding:12px 12px 0 0;vertical-align:top"><img src="${escapeHtml(logo)}" width="40" height="40" alt="${escapeHtml(company)}" style="display:block;border-radius:8px"></td>` : ''
  }<td style="padding-top:12px;font-size:13px;line-height:1.5;color:#4a4560"><b style="color:#1c1830;font-size:14px">${escapeHtml(name)}</b>${
    position || company ? `<br>${escapeHtml([position, company].filter(Boolean).join(' · '))}` : ''
  }${phone || site ? `<br>${phone ? escapeHtml(phone) : ''}${phone && site ? ' · ' : ''}${site ? `<a href="${escapeHtml(site)}" style="color:#4b3fa8">${escapeHtml(website)}</a>` : ''}` : ''}</td></tr></table>`
  return { text, html, name, position, company, phone, website }
}

// ---------- attachments ----------

const PART = 1_000_000
/** Kept in D1 (no R2): smaller files only, so the database stays small. */
const DB_MAX = 5 * 1024 * 1024
const TYPES: Record<string, { mime: string; magic?: number[] }> = {
  pdf: { mime: 'application/pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  doc: { mime: 'application/msword', magic: [0xd0, 0xcf, 0x11, 0xe0] },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: [0x50, 0x4b, 0x03, 0x04] },
  xls: { mime: 'application/vnd.ms-excel', magic: [0xd0, 0xcf, 0x11, 0xe0] },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', magic: [0x50, 0x4b, 0x03, 0x04] },
  ppt: { mime: 'application/vnd.ms-powerpoint', magic: [0xd0, 0xcf, 0x11, 0xe0] },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', magic: [0x50, 0x4b, 0x03, 0x04] },
  csv: { mime: 'text/csv' },
  txt: { mime: 'text/plain' },
  png: { mime: 'image/png', magic: [0x89, 0x50, 0x4e, 0x47] },
  jpg: { mime: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
  jpeg: { mime: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
  gif: { mime: 'image/gif', magic: [0x47, 0x49, 0x46, 0x38] },
  webp: { mime: 'image/webp', magic: [0x52, 0x49, 0x46, 0x46] },
}
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
const safeName = (n: string, ext = 'bin') => n.replace(/[^\w.\- ()]+/g, '_').replace(/^\.+/, '').slice(-120) || `file.${ext}`

interface FileRow { id: number; enquiry_id: number | null; message_id: number | null; draft_id: number | null; user_id: number | null; direction: string; name: string; type: string; size: number; store: string; r2_key: string | null; created_at: string }
const fileOut = (f: FileRow) => ({ id: f.id, name: f.name, type: f.type, size: f.size, direction: f.direction, message_id: f.message_id })

/** Stores bytes and returns the new file's id. */
async function storeFile(env: Env, bytes: Uint8Array, meta: { name: string; type: string; enquiryId?: number | null; messageId?: number | null; draftId?: number | null; userId?: number | null; direction: 'in' | 'out' }) {
  const useR2 = !!env.FILES
  const key = useR2 ? `mail/${new Date().toISOString().slice(0, 7)}/${randomHex(16)}` : null
  if (useR2) await env.FILES!.put(key!, bytes, { httpMetadata: { contentType: meta.type }, customMetadata: { name: meta.name } })
  const r = await env.DB.prepare('INSERT INTO mail_files (enquiry_id, message_id, draft_id, user_id, direction, name, type, size, store, r2_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(meta.enquiryId ?? null, meta.messageId ?? null, meta.draftId ?? null, meta.userId ?? null, meta.direction, meta.name, meta.type, bytes.length, useR2 ? 'r2' : 'db', key).run()
  const id = Number(r.meta.last_row_id)
  if (!useR2) {
    const parts = []
    for (let i = 0, n = 0; i < bytes.length || n === 0; i += PART, n++) parts.push(env.DB.prepare('INSERT INTO mail_file_parts (file_id, n, data) VALUES (?, ?, ?)').bind(id, n, bytes.slice(i, i + PART)))
    await env.DB.batch(parts)
  }
  return id
}

async function fileBytes(env: Env, f: FileRow): Promise<Uint8Array | null> {
  if (f.store === 'r2') {
    const obj = f.r2_key ? await env.FILES?.get(f.r2_key) : null
    return obj ? new Uint8Array(await obj.arrayBuffer()) : null
  }
  const parts = await env.DB.prepare('SELECT data FROM mail_file_parts WHERE file_id = ? ORDER BY n').bind(f.id).all<{ data: ArrayBuffer | number[] }>()
  if (!parts.results.length) return null
  const chunks = parts.results.map((p) => (p.data instanceof ArrayBuffer ? new Uint8Array(p.data) : Uint8Array.from(p.data as number[])))
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0))
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.length }
  return out
}

async function dropFiles(env: Env, rows: Pick<FileRow, 'id' | 'store' | 'r2_key'>[]) {
  for (const f of rows) if (f.store === 'r2' && f.r2_key) await env.FILES?.delete(f.r2_key)
  const ids = rows.map((f) => f.id)
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50)
    const q = chunk.map(() => '?').join(',')
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM mail_file_parts WHERE file_id IN (${q})`).bind(...chunk),
      env.DB.prepare(`DELETE FROM mail_files WHERE id IN (${q})`).bind(...chunk),
    ])
  }
}

/** Everything the email workspace keeps about these conversations: files, labels, drafts. For deletions elsewhere. */
export async function deleteMailData(env: Env, enquiryIds: number[]) {
  if (!enquiryIds.length) return
  const q = enquiryIds.map(() => '?').join(',')
  const files = await env.DB.prepare(`SELECT id, store, r2_key FROM mail_files WHERE enquiry_id IN (${q}) OR draft_id IN (SELECT id FROM mail_drafts WHERE enquiry_id IN (${q}))`).bind(...enquiryIds, ...enquiryIds).all<FileRow>()
  await dropFiles(env, files.results)
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM enquiry_labels WHERE enquiry_id IN (${q})`).bind(...enquiryIds),
    env.DB.prepare(`DELETE FROM mail_drafts WHERE enquiry_id IN (${q})`).bind(...enquiryIds),
  ])
}

/** Files received with an email from the contact (Cloudflare Email Routing). */
export async function saveInboundFiles(env: Env, enquiryId: number, messageId: number, files: { filename?: string | null; mimeType?: string; content: ArrayBuffer | Uint8Array | string }[]) {
  const max = (await settings(env)).inbox.attachMaxMb * 1024 * 1024
  const names: string[] = []
  for (const a of files.slice(0, 10)) {
    const bytes = typeof a.content === 'string' ? new TextEncoder().encode(a.content) : a.content instanceof Uint8Array ? a.content : new Uint8Array(a.content)
    if (!bytes.length || bytes.length > max || (!env.FILES && bytes.length > DB_MAX)) continue
    const ext = (a.filename ?? '').split('.').pop()?.toLowerCase() ?? ''
    const name = safeName(a.filename ?? '', ext || 'bin')
    // Types we know keep their type; anything else is stored as a plain download.
    const type = TYPES[ext]?.mime ?? 'application/octet-stream'
    await storeFile(env, bytes, { name, type, enquiryId, messageId, direction: 'in' })
    names.push(name)
  }
  return names
}

// ---------- zip (stored, not compressed: attachments are mostly compressed already) ----------

const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 }
  return t
})()
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

export function zip(files: { name: string; data: Uint8Array }[]) {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  const used = new Set<string>()
  let offset = 0
  for (const f of files) {
    let name = f.name
    for (let i = 2; used.has(name.toLowerCase()); i++) name = f.name.replace(/(\.[^.]*)?$/, (ext) => ` (${i})${ext}`)
    used.add(name.toLowerCase())
    const nb = enc.encode(name)
    const crc = crc32(f.data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(12, 0x21, true)
    local.setUint32(14, crc, true); local.setUint32(18, f.data.length, true); local.setUint32(22, f.data.length, true); local.setUint16(26, nb.length, true)
    parts.push(new Uint8Array(local.buffer), nb, f.data)
    const c = new DataView(new ArrayBuffer(46))
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(14, 0x21, true)
    c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, offset, true)
    central.push(new Uint8Array(c.buffer), nb)
    offset += 30 + nb.length + f.data.length
  }
  const size = central.reduce((a, b) => a + b.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, offset, true)
  const all = [...parts, ...central, new Uint8Array(end.buffer)]
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0))
  let at = 0
  for (const p of all) { out.set(p, at); at += p.length }
  return out
}

const download = (body: BodyInit, name: string, type: string, inline = false) => new Response(body, {
  headers: {
    'content-type': type,
    'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${name.replace(/["\\\r\n]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'x-content-type-options': 'nosniff',
    'cache-control': 'private, no-store',
    // Shown in the browser (images, PDFs): no scripts, no forms, nothing from elsewhere.
    ...(inline ? { 'content-security-policy': "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; plugin-types application/pdf" } : {}),
  },
})

// ---------- addresses ----------

/** "a@b.com, Name <c@d.com>; e@f" → valid, lower-case, unique addresses (or the first bad one). */
export function addresses(value: unknown): { ok: string[]; bad?: string } {
  const raw = Array.isArray(value) ? value.map(String) : String(value ?? '').split(/[,;\n]+/)
  const out: string[] = []
  for (const part of raw) {
    const v = part.trim()
    if (!v) continue
    const email = (v.match(/<([^>]+)>/)?.[1] ?? v).trim().toLowerCase()
    if (!isEmail(email)) return { ok: out, bad: v }
    if (!out.includes(email)) out.push(email)
  }
  return { ok: out }
}

// ---------- drafts and sending ----------

interface DraftRow {
  id: number; user_id: number; author: string; enquiry_id: number | null; kind: string
  to_addrs: string; cc: string; bcc: string; subject: string; html: string; important: number; signature: number
  quote_id: number | null; status: string; send_at: string | null; undo_window: number; message_id: number | null; error: string | null
  created_at: string; updated_at: string
}
const KINDS = ['reply', 'reply_all', 'forward', 'new']
const MAX_RECIPIENTS = 30

async function draftOut(env: Env, d: DraftRow) {
  const files = await env.DB.prepare('SELECT * FROM mail_files WHERE draft_id = ? AND message_id IS NULL ORDER BY id').bind(d.id).all<FileRow>()
  const e = d.enquiry_id ? await env.DB.prepare('SELECT e.ref, e.form, c.name, c.email FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE e.id = ?').bind(d.enquiry_id).first<{ ref: string; form: string; name: string; email: string }>() : null
  return { ...d, ref: e?.ref ?? null, form: e?.form ?? null, contact: e?.name ?? null, files: files.results.map(fileOut) }
}

/** The fields of a draft from the composer, cleaned. Addresses are checked only when sending. */
function draftFields(b: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const k of ['to_addrs', 'cc', 'bcc'] as const) if (k in b) out[k] = clean(Array.isArray(b[k]) ? (b[k] as unknown[]).join(', ') : b[k], 4000)
  if ('subject' in b) out.subject = clean(b.subject, 200)
  if ('html' in b) out.html = cleanHtml(String(b.html ?? ''))
  if ('important' in b) out.important = b.important ? 1 : 0
  if ('signature' in b) out.signature = b.signature === false ? 0 : 1
  return out
}

/** The conversation a new email belongs to: the person's latest one, or a new conversation. */
async function startConversation(env: Env, email: string, author: string) {
  const name = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  await env.DB.prepare(`INSERT INTO contacts (email, name) VALUES (?, ?) ON CONFLICT(email) DO NOTHING`).bind(email, name).run()
  const contact = await env.DB.prepare('SELECT id FROM contacts WHERE email = ?').bind(email).first<{ id: number }>()
  const token = randomHex(12)
  const r = await env.DB.prepare(`INSERT INTO enquiries (ref, form, contact_id, message, reply_token, source) VALUES (?, 'enquiry', ?, ?, ?, 'Email')`)
    .bind(`tmp-${token}`, contact!.id, 'Conversation started by email from the portal.', token).run()
  const id = Number(r.meta.last_row_id)
  const ref = `AVG-${1000 + id}`
  await env.DB.prepare('UPDATE enquiries SET ref = ? WHERE id = ?').bind(ref, id).run()
  await logEvent(env, id, `Conversation started by email by ${author}`, author)
  return (await getEnquiry(env, ref))!
}

/** After a reply: a follow-up some days later (Settings → Inbox & forms → Follow-ups & reminders), unless one is set. */
export async function autoFollowUp(env: Env, e: Pick<EnquiryRow, 'id' | 'follow_up_on' | 'status'>) {
  const days = (await settings(env)).inbox.followUpDays
  if (days <= 0 || e.follow_up_on || DONE.includes(e.status)) return null
  const date = new Date(Date.now() + NAIROBI + days * 86400000).toISOString().slice(0, 10)
  await env.DB.prepare('UPDATE enquiries SET follow_up_on = ? WHERE id = ?').bind(date, e.id).run()
  await logEvent(env, e.id, `Follow-up set for ${date} (automatic, ${days} ${days === 1 ? 'day' : 'days'} after the reply)`, 'Portal')
  return date
}

/** Checks a draft can go: recipients, subject, size. Returns an error message, or null. */
async function readyToSend(env: Env, d: DraftRow) {
  const to = addresses(d.to_addrs); const cc = addresses(d.cc); const bcc = addresses(d.bcc)
  const bad = to.bad ?? cc.bad ?? bcc.bad
  if (bad) return `“${bad}” is not a valid email address.`
  if (!to.ok.length) return 'Add at least one recipient in To.'
  if (to.ok.length + cc.ok.length + bcc.ok.length > MAX_RECIPIENTS) return `Send to at most ${MAX_RECIPIENTS} people at once.`
  if (!d.subject.trim()) return 'Add a subject.'
  if (!htmlToText(d.html).trim() && d.kind !== 'forward') return 'Write something first.'
  const files = await env.DB.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM mail_files WHERE draft_id = ? AND message_id IS NULL').bind(d.id).first<{ n: number }>()
  if ((files?.n ?? 0) > 25 * 1024 * 1024) return 'The attachments add up to more than 25 MB. Remove some, or share a link instead.'
  return null
}

/**
 * Sends a draft that is due. It is claimed first (scheduled → sending), so it is sent once
 * even if the minute job and a browser ask at the same time. quiet: whoever calls tells the person if it fails.
 */
export async function sendDraft(env: Env, id: number, force = false, quiet = false): Promise<{ ok: boolean; error?: string; ref?: string; delivery?: string; followUp?: string | null }> {
  const now = nowIso()
  const d = await env.DB.prepare(`UPDATE mail_drafts SET status = 'sending', updated_at = ? WHERE id = ? AND status = 'scheduled' AND (? OR send_at <= ?) RETURNING *`)
    .bind(now, id, force ? 1 : 0, now).first<DraftRow>()
  if (!d) return { ok: false, error: 'This email is not waiting to be sent.' }
  const failWith = async (error: string) => {
    await env.DB.prepare(`UPDATE mail_drafts SET status = 'failed', error = ?, undo_window = 0, updated_at = ? WHERE id = ?`).bind(error, nowIso(), d.id).run()
    if (!quiet) await notify(env, { names: [d.author] }, { kind: 'mail', title: 'An email could not be sent', body: `${d.subject} · ${error}`.slice(0, 200), link: '#/inbox?box=drafts' })
    return { ok: false, error }
  }
  try {
    const problem = await readyToSend(env, d)
    if (problem) return failWith(problem)
    const user = await env.DB.prepare('SELECT * FROM users WHERE id = ? AND active = 1').bind(d.user_id).first<User>()
    if (!user) return failWith('The person who wrote it no longer has an active account.')
    const s = await settings(env)
    const to = addresses(d.to_addrs).ok; const cc = addresses(d.cc).ok; const bcc = addresses(d.bcc).ok
    let e = d.enquiry_id ? await env.DB.prepare('SELECT e.*, c.name, c.email, c.phone, c.organisation FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE e.id = ?').bind(d.enquiry_id).first<EnquiryRow>() : null
    if (d.enquiry_id && !e) return failWith('The conversation no longer exists.')
    if (!e) {
      e = await startConversation(env, to[0], d.author)
      await env.DB.batch([
        env.DB.prepare('UPDATE mail_drafts SET enquiry_id = ? WHERE id = ?').bind(e.id, d.id),
        env.DB.prepare('UPDATE mail_files SET enquiry_id = ? WHERE draft_id = ?').bind(e.id, d.id),
      ])
    }

    // What goes with it: the files added to the draft and, when forwarding, the original's files (and CV).
    const own = (await env.DB.prepare('SELECT * FROM mail_files WHERE draft_id = ? AND message_id IS NULL ORDER BY id').bind(d.id).all<FileRow>()).results
    const quote = d.quote_id ? await env.DB.prepare('SELECT * FROM messages WHERE id = ? AND enquiry_id = ?').bind(d.quote_id, e.id).first<{ id: number; kind: string; author: string | null; from_addr: string | null; to_addr: string | null; cc: string | null; subject: string | null; body: string; html: string | null; created_at: string }>() : null
    const carried = d.kind === 'forward' && quote ? (await env.DB.prepare('SELECT * FROM mail_files WHERE message_id = ? ORDER BY id').bind(quote.id).all<FileRow>()).results : []
    const attachments: MailFile[] = []
    for (const f of [...own, ...carried]) {
      const bytes = await fileBytes(env, f)
      if (!bytes) return failWith(`The attachment “${f.name}” could not be read.`)
      attachments.push({ name: f.name, type: f.type, content: bytes })
    }
    const firstIn = quote ? await env.DB.prepare(`SELECT MIN(id) AS id FROM messages WHERE enquiry_id = ? AND kind = 'in'`).bind(e.id).first<{ id: number }>() : null
    if (d.kind === 'forward' && quote && firstIn?.id === quote.id && e.cv_key && can(await loadAccess(env, user), 'inbox.cv_download')) {
      const cv = await readBlob(env, e.cv_key)
      if (cv) attachments.push({ name: e.cv_name ?? 'cv.pdf', type: e.cv_type ?? 'application/pdf', content: cv })
    }

    // The body: what they wrote, the signature, and the forwarded message below.
    let content = d.html
    if (d.kind === 'forward' && quote) {
      const when = new Date(Date.parse(quote.created_at) + NAIROBI).toISOString().replace('T', ' ').slice(0, 16)
      const from = quote.kind === 'in' ? `${quote.author ?? ''} <${quote.from_addr ?? e.email}>` : `${quote.author ?? s.senderName} <${s.senderEmail}>`
      const head = ['---------- Forwarded message ----------', `From: ${from}`, `Date: ${when} (Nairobi)`, `Subject: ${quote.subject ?? subjectFor(s, e.ref, e.form)}`, `To: ${quote.kind === 'in' ? s.senderEmail : quote.to_addr ?? e.email}`]
      const original = quote.html ? cleanHtml(quote.html) : textToHtml(quote.body)
      content += `<br><div>${head.map(escapeHtml).join('<br>')}</div><br><blockquote>${original}</blockquote>`
    }
    const sig = d.signature ? signatureParts(env, user, s.senderName) : null
    const trackToken = s.inbox.trackOpens ? randomHex(16) : null
    const pixel = trackToken ? `<img src="${env.CRM_URL.replace(/\/$/, '')}/api/t/${trackToken}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">` : ''
    const footer = `${sig?.html ?? ''}<p style="margin:16px 0 0;font-size:12px;color:#8a85a0">Reference: ${escapeHtml(e.ref)}</p>${pixel}`
    const text = `${htmlToText(content)}${sig ? `\n\n${sig.text}` : ''}\n\nReference: ${e.ref}`
    const sent = await sendMail(env, { to, cc, bcc, subject: d.subject, text, html: emailHtml(content, footer), replyTo: replyAddress(env, e.reply_token), attachments, important: !!d.important })
    if (sent.status === 'failed') return failWith(sent.error ?? 'The email could not be sent.')

    // Into the conversation.
    const stamp = nowIso()
    const newStatus: Status = e.status === 'new' ? 'contacted' : e.status
    const stage = e.form === 'cv' && newStatus !== e.status ? stageByStatus(s, newStatus, e.stage) : null
    const msg = await env.DB.prepare(`INSERT INTO messages (enquiry_id, kind, author, from_addr, to_addr, cc, bcc, subject, body, html, important, delivery, provider_id, track_token, created_at)
      VALUES (?, 'out', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(e.id, d.author, s.senderEmail, to.join(', '), cc.join(', ') || null, bcc.join(', ') || null, d.subject, htmlToText(content) || '(no text)', content, d.important, sent.status, sent.id ?? null, trackToken, stamp).run()
    const messageId = Number(msg.meta.last_row_id)
    await env.DB.batch([
      env.DB.prepare('UPDATE mail_files SET message_id = ?, enquiry_id = ? WHERE draft_id = ? AND message_id IS NULL').bind(messageId, e.id, d.id),
      // Forwarded files are listed on the new email too (the same stored file, not a copy).
      ...carried.map((f) => env.DB.prepare(`INSERT INTO mail_files (enquiry_id, message_id, draft_id, user_id, direction, name, type, size, store, r2_key, created_at)
        SELECT enquiry_id, ?, ?, user_id, 'fwd', name, type, size, 'ref', CAST(id AS TEXT), created_at FROM mail_files WHERE id = ?`).bind(messageId, d.id, f.id)),
      env.DB.prepare(`UPDATE mail_drafts SET status = 'sent', message_id = ?, error = NULL, undo_window = 0, updated_at = ? WHERE id = ?`).bind(messageId, stamp, d.id),
      env.DB.prepare('UPDATE enquiries SET last_outbound_at = ?, status = ?, stage = COALESCE(?, stage), updated_at = ? WHERE id = ?').bind(stamp, newStatus, stage, stamp, e.id),
    ])
    if (newStatus !== e.status) await logEvent(env, e.id, `Status changed to ${statusLabel(e.form, newStatus)}`, d.author)
    if (stage && stage !== e.stage) await enterStage(env, e.id, stage, d.author)
    const followUp = await autoFollowUp(env, e)
    const what = d.kind === 'forward' ? 'Forwarded' : 'Emailed'
    await logActivity(env, d.author, d.kind === 'forward' ? 'forwarded' : 'replied', 'submission', e.ref, `${what} ${e.ref} to ${[...to, ...cc].join(', ')}${attachments.length ? ` with ${attachments.length} attachment${attachments.length === 1 ? '' : 's'}` : ''}`)
    await fireWebhooks(env, 'submission.replied', { ref: e.ref, form: e.form, by: d.author, body: htmlToText(d.html), delivery: sent.status })
    return { ok: true, ref: e.ref, delivery: sent.status, followUp }
  } catch (err) {
    console.error('send draft', err)
    return failWith(err instanceof Error ? err.message : String(err))
  }
}

let lastSweep = 0
/**
 * Sends emails that are due (scheduled, or past their undo window) and brings snoozed
 * conversations back. Runs every minute (wrangler.toml), and also while the portal is in use.
 */
export async function sendDue(env: Env) {
  lastSweep = Date.now()
  const now = nowIso()
  // Anything stuck "sending" for 10 minutes was interrupted: offer it again as a failed draft.
  await env.DB.prepare(`UPDATE mail_drafts SET status = 'failed', error = 'Sending was interrupted. Check it and send it again.', updated_at = ? WHERE status = 'sending' AND updated_at < ?`)
    .bind(now, new Date(Date.now() - 600000).toISOString()).run()
  const due = await env.DB.prepare(`SELECT id FROM mail_drafts WHERE status = 'scheduled' AND send_at <= ? ORDER BY send_at LIMIT 20`).bind(now).all<{ id: number }>()
  for (const d of due.results) await sendDraft(env, d.id)
  // Snoozes that ended: back in the Inbox, marked unread, and the owner is told.
  const woke = await env.DB.prepare(`UPDATE enquiries SET snoozed_until = NULL, unread = 1 WHERE snoozed_until IS NOT NULL AND snoozed_until <= ? RETURNING id, ref, owner`).bind(now).all<{ id: number; ref: string; owner: string | null }>()
  for (const w of woke.results) {
    await logEvent(env, w.id, 'Back in the Inbox after a snooze')
    if (w.owner) await notify(env, { names: [w.owner] }, { kind: 'mail', title: 'A snoozed conversation is back', body: w.ref, link: `#/${w.ref}` })
  }
}
/** While people use the portal: at most every 30 seconds. */
export const sweepSoon = (env: Env, ctx: ExecutionContext) => { if (Date.now() - lastSweep > 30000) { lastSweep = Date.now(); ctx.waitUntil(sendDue(env).catch((err) => console.error('mail sweep', err))) } }

// ---------- open tracking (public) ----------

const GIF = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), (c) => c.charCodeAt(0))
export async function trackOpen(env: Env, token: string) {
  if (/^[a-f0-9]{32}$/.test(token)) {
    await env.DB.prepare('UPDATE messages SET opened_at = COALESCE(opened_at, ?), open_count = open_count + 1 WHERE track_token = ?').bind(nowIso(), token).run()
  }
  return new Response(GIF, { headers: { 'content-type': 'image/gif', 'cache-control': 'no-store, max-age=0', 'x-content-type-options': 'nosniff' } })
}

// ---------- the conversation as a file ----------

async function exportConversation(env: Env, e: EnquiryRow, withNotes: boolean) {
  const s = await settings(env)
  const msgs = (await env.DB.prepare(`SELECT * FROM messages WHERE enquiry_id = ? AND kind IN (${withNotes ? "'in','out','note'" : "'in','out'"}) ORDER BY created_at, id`).bind(e.id).all<{ id: number; kind: string; author: string | null; from_addr: string | null; to_addr: string | null; cc: string | null; subject: string | null; body: string; html: string | null; created_at: string }>()).results
  const files = (await env.DB.prepare('SELECT * FROM mail_files WHERE enquiry_id = ? AND message_id IS NOT NULL').bind(e.id).all<FileRow>()).results
  const when = (iso: string) => new Date(Date.parse(iso) + NAIROBI).toISOString().replace('T', ' ').slice(0, 16)
  const block = (m: typeof msgs[number]) => {
    const who = m.kind === 'in' ? `${m.author ?? ''} &lt;${escapeHtml(m.from_addr ?? e.email)}&gt;` : m.kind === 'out' ? `${escapeHtml(m.author ?? s.senderName)} (${escapeHtml(s.senderName)})` : `Internal note by ${escapeHtml(m.author ?? '')}`
    const att = files.filter((f) => f.message_id === m.id).map((f) => escapeHtml(f.name))
    return `<article class="${m.kind}"><header><b>${who}</b><span>${when(m.created_at)}</span></header>${
      m.kind === 'out' ? `<p class="meta">To: ${escapeHtml(m.to_addr ?? '')}${m.cc ? ` · Cc: ${escapeHtml(m.cc)}` : ''}</p>` : ''}${
      m.subject ? `<p class="meta">Subject: ${escapeHtml(m.subject)}</p>` : ''}<div class="body">${m.html ? cleanHtml(m.html) : textToHtml(m.body)}</div>${
      att.length ? `<p class="meta">Attachments: ${att.join(', ')}</p>` : ''}</article>`
  }
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(e.ref)} · ${escapeHtml(e.name)}</title><style>
body{font:15px/1.6 Arial,Helvetica,sans-serif;color:#1c1830;max-width:760px;margin:24px auto;padding:0 16px}
h1{font-size:20px;margin:0 0 4px}.sub{color:#5d5873;margin:0 0 20px}article{border:1px solid #e3dff0;border-radius:10px;padding:12px 16px;margin:0 0 12px;break-inside:avoid}
article.out{background:#f8f6fd}article.note{background:#fff8ec}header{display:flex;justify-content:space-between;gap:12px}header span,.meta{color:#5d5873;font-size:13px}.meta{margin:2px 0}
blockquote{margin:0 0 8px;padding-left:12px;border-left:3px solid #d9d3ea;color:#4a4560}p{margin:0 0 10px}</style></head><body>
<h1>${escapeHtml(e.name)} · ${escapeHtml(e.ref)}</h1><p class="sub">${escapeHtml(e.email)}${e.organisation ? ` · ${escapeHtml(e.organisation)}` : ''} · exported ${when(nowIso())} (Nairobi) from ${escapeHtml(s.senderName)}</p>
${msgs.map(block).join('\n')}</body></html>`
  return download(html, `${e.ref} conversation.html`, 'text/html; charset=utf-8')
}

// ---------- routes ----------

const anyInbox = (me: User) => can(me, 'inbox.contact') || can(me, 'inbox.cv')
const LABEL_COLORS = ['peri', 'green', 'orange', 'red', 'blue', 'teal', 'grey', 'pink']

async function myDraft(env: Env, me: User, id: number) {
  return env.DB.prepare('SELECT * FROM mail_drafts WHERE id = ? AND user_id = ?').bind(id, me.id).first<DraftRow>()
}

/** May this person open this file? Their own unsent attachments, or files in a conversation they can see. */
async function fileAllowed(env: Env, me: User, f: FileRow) {
  if (f.enquiry_id) {
    const e = await env.DB.prepare('SELECT form, owner FROM enquiries WHERE id = ?').bind(f.enquiry_id).first<{ form: string; owner: string | null }>()
    if (e && canSee(me, e) && (e.form !== 'cv' || f.direction === 'out' || can(me, 'inbox.cv_download'))) return true
  }
  return !f.message_id && f.user_id === me.id
}

/** /api/mail/… and the conversation extras under /api/enquiries/<ref>/… */
export async function mailRoute(req: Request, env: Env, path: string, url: URL, me: User, ctx: ExecutionContext): Promise<Response | null> {
  const method = req.method
  const body = async () => ((await req.json().catch(() => ({}))) as Record<string, unknown>)

  // Folder counts, labels and drafts for the menu.
  if (path === '/api/mail/summary' && method === 'GET') {
    if (!anyInbox(me)) return denied('the inbox')
    sweepSoon(env, ctx)
    const scope = inboxScope(me)
    const and = scope.sql ? ` AND ${scope.sql}` : ''
    const now = nowIso()
    const c = await env.DB.prepare(`SELECT
        SUM(CASE WHEN e.mail_folder IS NULL AND (e.snoozed_until IS NULL OR e.snoozed_until <= ?) THEN 1 ELSE 0 END) AS inbox,
        SUM(CASE WHEN e.mail_folder IS NULL AND (e.snoozed_until IS NULL OR e.snoozed_until <= ?) AND e.unread = 1 THEN 1 ELSE 0 END) AS inbox_unread,
        SUM(CASE WHEN e.unread = 1 AND ${NOT_BINNED} THEN 1 ELSE 0 END) AS unread,
        SUM(CASE WHEN e.starred = 1 AND ${NOT_BINNED} THEN 1 ELSE 0 END) AS starred,
        SUM(CASE WHEN e.snoozed_until > ? AND ${NOT_BINNED} THEN 1 ELSE 0 END) AS snoozed,
        SUM(CASE WHEN e.mail_folder = 'archive' THEN 1 ELSE 0 END) AS archive,
        SUM(CASE WHEN e.mail_folder = 'spam' THEN 1 ELSE 0 END) AS spam,
        SUM(CASE WHEN e.mail_folder = 'trash' THEN 1 ELSE 0 END) AS trash
      FROM enquiries e WHERE 1${and}`).bind(now, now, now, ...scope.binds).first<Record<string, number | null>>()
    const drafts = await env.DB.prepare(`SELECT SUM(CASE WHEN status IN ('draft', 'failed') THEN 1 ELSE 0 END) AS drafts, SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN status = 'scheduled' AND undo_window = 0 THEN 1 ELSE 0 END) AS scheduled FROM mail_drafts WHERE user_id = ?`).bind(me.id).first<Record<string, number | null>>()
    const labels = await env.DB.prepare(`SELECT l.id, l.name, l.color, (SELECT COUNT(*) FROM enquiry_labels x JOIN enquiries e ON e.id = x.enquiry_id WHERE x.label_id = l.id AND ${NOT_BINNED}${and}) AS n
      FROM mail_labels l ORDER BY l.name COLLATE NOCASE`).bind(...scope.binds).all()
    const counts = Object.fromEntries(Object.entries({ ...c, ...drafts }).map(([k, v]) => [k, Number(v ?? 0)]))
    return json({ ok: true, counts, labels: labels.results, storage: env.FILES ? 'r2' : 'db' })
  }

  // ---- labels ----
  if (path === '/api/mail/labels' && method === 'GET') return json({ ok: true, labels: (await env.DB.prepare('SELECT id, name, color FROM mail_labels ORDER BY name COLLATE NOCASE').all()).results })
  if (path === '/api/mail/labels' && method === 'POST') {
    if (!can(me, 'inbox.edit')) return denied('add labels')
    const b = await body()
    const name = clean(b.name, 40)
    if (!name) return fail('Give the label a name.')
    const color = LABEL_COLORS.includes(String(b.color)) ? String(b.color) : 'peri'
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM mail_labels').first<{ n: number }>()
    if ((count?.n ?? 0) >= 40) return fail('You can have up to 40 labels.')
    const r = await env.DB.prepare('INSERT INTO mail_labels (name, color) VALUES (?, ?) ON CONFLICT(name) DO NOTHING').bind(name, color).run()
    if (!r.meta.changes) return fail(`There is already a label called “${name}”.`)
    await logActivity(env, me.name, 'created', 'settings', null, `Added the email label “${name}”`)
    return json({ ok: true, id: r.meta.last_row_id })
  }
  const lab = path.match(/^\/api\/mail\/labels\/(\d+)$/)
  if (lab) {
    const l = await env.DB.prepare('SELECT * FROM mail_labels WHERE id = ?').bind(Number(lab[1])).first<{ id: number; name: string; color: string }>()
    if (!l) return fail('Label not found', 404)
    if (method === 'PATCH') {
      if (!can(me, 'inbox.edit')) return denied('change labels')
      const b = await body()
      const name = 'name' in b ? clean(b.name, 40) : l.name
      if (!name) return fail('Give the label a name.')
      const color = LABEL_COLORS.includes(String(b.color)) ? String(b.color) : l.color
      const clash = await env.DB.prepare('SELECT id FROM mail_labels WHERE name = ? AND id != ?').bind(name, l.id).first()
      if (clash) return fail(`There is already a label called “${name}”.`)
      await env.DB.prepare('UPDATE mail_labels SET name = ?, color = ? WHERE id = ?').bind(name, color, l.id).run()
      if (name !== l.name) await logActivity(env, me.name, 'renamed', 'settings', null, `Renamed the email label “${l.name}” to “${name}”`)
      return json({ ok: true })
    }
    if (method === 'DELETE') {
      if (!can(me, 'settings.manage')) return denied('delete labels')
      await env.DB.batch([env.DB.prepare('DELETE FROM enquiry_labels WHERE label_id = ?').bind(l.id), env.DB.prepare('DELETE FROM mail_labels WHERE id = ?').bind(l.id)])
      await logActivity(env, me.name, 'deleted', 'settings', null, `Deleted the email label “${l.name}”`)
      return json({ ok: true })
    }
  }

  // ---- folders, stars, read, snooze and labels, for one conversation or many ----
  if (path === '/api/mail/conversations' && method === 'POST') {
    const b = await body()
    const refs = (Array.isArray(b.refs) ? b.refs : []).map(String).filter((r) => new RegExp(`^${REF}$`).test(r)).slice(0, 200)
    const action = String(b.action ?? '')
    if (!refs.length) return fail('Choose at least one conversation.')
    const personal = action === 'star' || action === 'read'
    if (!personal && !can(me, 'inbox.edit')) return denied('move conversations')
    if (action === 'delete' && !can(me, 'settings.manage')) return denied('delete conversations for good')
    const stamp = nowIso()
    let snooze: string | null = null
    if (action === 'snooze' && b.value) {
      const t = Date.parse(String(b.value))
      if (!Number.isFinite(t) || t < Date.now() + 60000 || t > Date.now() + 366 * 86400000) return fail('Choose a time in the future, within a year.')
      snooze = new Date(t).toISOString()
    }
    const folder = action === 'folder' ? String(b.value ?? '') : ''
    if (action === 'folder' && !['inbox', 'archive', 'spam', 'trash'].includes(folder)) return fail('Unknown folder.')
    const labelId = action === 'label' ? Number((b.value as { id?: unknown })?.id ?? 0) : 0
    if (action === 'label' && !(await env.DB.prepare('SELECT id FROM mail_labels WHERE id = ?').bind(labelId).first())) return fail('Label not found.')
    const labelOn = action === 'label' && (b.value as { on?: unknown })?.on !== false
    if (!['star', 'read', 'folder', 'snooze', 'label', 'delete'].includes(action)) return fail('Unknown action.')
    const FOLDER_NAME: Record<string, string> = { inbox: 'Inbox', archive: 'Archive', spam: 'Spam', trash: 'Trash' }
    let done = 0
    const gone: number[] = []
    const goneRefs: string[] = []
    for (const ref of refs) {
      const e = await getEnquiry(env, ref)
      if (!e || !canSee(me, e)) continue
      if (action === 'star') await env.DB.prepare('UPDATE enquiries SET starred = ? WHERE id = ?').bind(b.value === false ? 0 : 1, e.id).run()
      else if (action === 'read') await env.DB.prepare('UPDATE enquiries SET unread = ? WHERE id = ?').bind(b.value === false ? 1 : 0, e.id).run()
      else if (action === 'folder') {
        const to = folder === 'inbox' ? null : folder
        if ((e.mail_folder ?? null) === to) { done++; continue }
        await env.DB.prepare('UPDATE enquiries SET mail_folder = ?, folder_at = ?, snoozed_until = CASE WHEN ? IS NULL THEN snoozed_until ELSE NULL END WHERE id = ?').bind(to, stamp, to, e.id).run()
        await logEvent(env, e.id, `Moved to ${FOLDER_NAME[folder]}${e.mail_folder ? ` (was in ${FOLDER_NAME[e.mail_folder]})` : ''}`, me.name)
      } else if (action === 'snooze') {
        await env.DB.prepare('UPDATE enquiries SET snoozed_until = ?, mail_folder = CASE WHEN ? IS NULL THEN mail_folder ELSE NULL END WHERE id = ?').bind(snooze, snooze, e.id).run()
        await logEvent(env, e.id, snooze ? `Snoozed until ${new Date(Date.parse(snooze) + NAIROBI).toISOString().replace('T', ' ').slice(0, 16)}` : 'Snooze removed', me.name)
      } else if (action === 'label') {
        const l = await env.DB.prepare('SELECT name FROM mail_labels WHERE id = ?').bind(labelId).first<{ name: string }>()
        const r = labelOn
          ? await env.DB.prepare('INSERT INTO enquiry_labels (enquiry_id, label_id) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(e.id, labelId).run()
          : await env.DB.prepare('DELETE FROM enquiry_labels WHERE enquiry_id = ? AND label_id = ?').bind(e.id, labelId).run()
        if (r.meta.changes) await logEvent(env, e.id, `${labelOn ? 'Label added' : 'Label removed'}: ${l?.name}`, me.name)
      } else if (action === 'delete') {
        if (e.mail_folder !== 'trash') continue
        gone.push(e.id); goneRefs.push(e.ref)
      }
      done++
    }
    if (gone.length) {
      await purgeConversations(env, gone)
      await logActivity(env, me.name, 'deleted', 'submission', null, `Deleted ${gone.length} conversation${gone.length === 1 ? '' : 's'} from Trash for good`, { changes: [{ field: 'refs', from: goneRefs.join(', '), to: null }] })
    } else if (!personal && done) {
      const what = action === 'folder' ? `Moved ${done} to ${FOLDER_NAME[folder]}` : action === 'snooze' ? (snooze ? `Snoozed ${done}` : `Unsnoozed ${done}`) : `${labelOn ? 'Labelled' : 'Unlabelled'} ${done}`
      await logActivity(env, me.name, 'updated', 'submission', refs.length === 1 ? refs[0] : null, `${what} conversation${done === 1 ? '' : 's'}`)
    }
    return json({ ok: true, updated: done })
  }

  // Who an address belongs to, for a new email: their conversations to add it to.
  if (path === '/api/mail/lookup' && method === 'GET') {
    if (!can(me, 'inbox.reply')) return denied('write emails')
    const email = clean(url.searchParams.get('email') ?? '', 254).toLowerCase()
    if (!isEmail(email)) return json({ ok: true, contact: null, conversations: [] })
    const contact = await env.DB.prepare('SELECT id, name, organisation FROM contacts WHERE email = ?').bind(email).first()
    const scope = inboxScope(me)
    const rows = contact ? (await env.DB.prepare(`SELECT e.ref, e.form, e.status, e.enquiry_type, e.created_at, j.title AS job FROM enquiries e LEFT JOIN jobs j ON j.id = e.job_id
      WHERE e.contact_id = ? AND ${NOT_BINNED}${scope.sql ? ` AND ${scope.sql}` : ''} ORDER BY COALESCE(e.last_inbound_at, e.last_outbound_at, e.created_at) DESC LIMIT 8`).bind((contact as { id: number }).id, ...scope.binds).all()).results : []
    return json({ ok: true, contact, conversations: rows })
  }

  // ---- drafts ----
  if (path === '/api/mail/drafts' && method === 'GET') {
    if (!can(me, 'inbox.reply')) return denied('write emails')
    sweepSoon(env, ctx)
    const which = url.searchParams.get('status') === 'scheduled' ? `status = 'scheduled' AND undo_window = 0` : `status IN ('draft', 'failed')`
    const ref = url.searchParams.get('ref') ?? ''
    const e = ref ? await getEnquiry(env, ref) : null
    const rows = await env.DB.prepare(`SELECT * FROM mail_drafts WHERE user_id = ? AND ${which}${e ? ' AND enquiry_id = ?' : ''} ORDER BY COALESCE(send_at, updated_at) ${which.startsWith("status = 'sch") ? 'ASC' : 'DESC'} LIMIT 200`)
      .bind(me.id, ...(e ? [e.id] : [])).all<DraftRow>()
    return json({ ok: true, drafts: await Promise.all(rows.results.map((d) => draftOut(env, d))) })
  }
  if (path === '/api/mail/drafts' && method === 'POST') {
    if (!can(me, 'inbox.reply')) return denied('write emails')
    const b = await body()
    const kind = KINDS.includes(String(b.kind)) ? String(b.kind) : 'new'
    let enquiryId: number | null = null
    if (b.ref) {
      const e = await getEnquiry(env, String(b.ref))
      if (!e || !canSee(me, e)) return fail('Conversation not found', 404)
      enquiryId = e.id
    }
    const quoteId = Number(b.quote_id ?? 0) || null
    if (quoteId && !(enquiryId && (await env.DB.prepare(`SELECT id FROM messages WHERE id = ? AND enquiry_id = ? AND kind IN ('in', 'out')`).bind(quoteId, enquiryId).first()))) return fail('The email to reply to or forward was not found.')
    const mine = await env.DB.prepare(`SELECT COUNT(*) AS n FROM mail_drafts WHERE user_id = ? AND status IN ('draft', 'failed')`).bind(me.id).first<{ n: number }>()
    if ((mine?.n ?? 0) >= 200) return fail('You have 200 drafts. Send or delete some first.')
    const f = draftFields(b)
    const r = await env.DB.prepare(`INSERT INTO mail_drafts (user_id, author, enquiry_id, kind, quote_id, to_addrs, cc, bcc, subject, html, important, signature) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(me.id, me.name, enquiryId, kind, quoteId, f.to_addrs ?? '', f.cc ?? '', f.bcc ?? '', f.subject ?? '', f.html ?? '', f.important ?? 0, f.signature ?? 1).run()
    const d = await myDraft(env, me, Number(r.meta.last_row_id))
    return json({ ok: true, draft: await draftOut(env, d!) }, 201)
  }
  const dm = path.match(/^\/api\/mail\/drafts\/(\d+)(\/send|\/cancel|\/now)?$/)
  if (dm) {
    if (!can(me, 'inbox.reply')) return denied('write emails')
    const d = await myDraft(env, me, Number(dm[1]))
    if (!d) return fail('Draft not found', 404)
    const editable = d.status === 'draft' || d.status === 'failed'
    if (!dm[2] && method === 'GET') return json({ ok: true, draft: await draftOut(env, d) })
    if (!dm[2] && method === 'PUT') {
      if (!editable) return fail(d.status === 'sent' ? 'This email has already been sent.' : 'This email is waiting to be sent. Cancel the sending first to change it.', 409)
      const b = await body()
      const f = draftFields(b)
      if ('ref' in b) {
        if (b.ref) {
          const e = await getEnquiry(env, String(b.ref))
          if (!e || !canSee(me, e)) return fail('Conversation not found', 404)
          f.enquiry_id = e.id
        } else if (d.kind === 'new') f.enquiry_id = null
      }
      const keys = Object.keys(f)
      if (keys.length) await env.DB.prepare(`UPDATE mail_drafts SET ${keys.map((k) => `${k} = ?`).join(', ')}, status = 'draft', error = NULL, updated_at = ? WHERE id = ?`).bind(...keys.map((k) => f[k]), nowIso(), d.id).run()
      return json({ ok: true, draft: await draftOut(env, (await myDraft(env, me, d.id))!) })
    }
    if (!dm[2] && method === 'DELETE') {
      if (d.status === 'sending' || d.status === 'sent') return fail('This email has already gone.', 409)
      const files = await env.DB.prepare('SELECT * FROM mail_files WHERE draft_id = ? AND message_id IS NULL').bind(d.id).all<FileRow>()
      await dropFiles(env, files.results)
      await env.DB.prepare('DELETE FROM mail_drafts WHERE id = ?').bind(d.id).run()
      return json({ ok: true })
    }
    if (dm[2] === '/send' && method === 'POST') {
      if (!editable) return fail(d.status === 'sent' ? 'This email has already been sent.' : 'This email is already waiting to be sent.', 409)
      const b = await body()
      // Save the last changes, then check it can go.
      const f = draftFields(b)
      const keys = Object.keys(f)
      if (keys.length) await env.DB.prepare(`UPDATE mail_drafts SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...keys.map((k) => f[k]), d.id).run()
      const fresh = (await myDraft(env, me, d.id))!
      const problem = await readyToSend(env, fresh)
      if (problem) return fail(problem)
      if (fresh.enquiry_id) {
        const e = await env.DB.prepare('SELECT form, owner FROM enquiries WHERE id = ?').bind(fresh.enquiry_id).first<{ form: string; owner: string | null }>()
        if (!e || !canSee(me, e)) return fail('Conversation not found', 404)
      }
      const s = await settings(env)
      let at: number | null = null
      if (b.at) {
        at = Date.parse(String(b.at))
        if (!Number.isFinite(at) || at < Date.now() + 60000) return fail('Choose a time at least a minute from now.')
        if (at > Date.now() + 366 * 86400000) return fail('Choose a time within a year.')
      }
      const undo = at ? 0 : s.inbox.undoSeconds
      const sendAt = new Date(at ?? Date.now() + undo * 1000).toISOString()
      await env.DB.prepare(`UPDATE mail_drafts SET status = 'scheduled', send_at = ?, undo_window = ?, error = NULL, updated_at = ? WHERE id = ?`).bind(sendAt, at ? 0 : 1, nowIso(), d.id).run()
      if (at) return json({ ok: true, scheduled: sendAt })
      if (!undo) {
        const r = await sendDraft(env, d.id, true)
        return r.ok ? json({ ...r, ok: true, sent: true }) : fail(r.error ?? 'The email could not be sent.', 502)
      }
      // Sent when the undo time is up: by the browser (…/now), or by the minute job if the page was closed.
      return json({ ok: true, undo, sendAt })
    }
    if (dm[2] === '/cancel' && method === 'POST') {
      const r = await env.DB.prepare(`UPDATE mail_drafts SET status = 'draft', send_at = NULL, undo_window = 0, updated_at = ? WHERE id = ? AND status = 'scheduled'`).bind(nowIso(), d.id).run()
      if (!r.meta.changes) return fail(d.status === 'sent' || d.status === 'sending' ? 'Too late: the email has already gone.' : 'This email is not waiting to be sent.', 409)
      return json({ ok: true, draft: await draftOut(env, (await myDraft(env, me, d.id))!) })
    }
    if (dm[2] === '/now' && method === 'POST') {
      if (d.status === 'sent') return json({ ok: true, sent: true, ref: null })
      const r = await sendDraft(env, d.id, true)
      return r.ok ? json({ ...r, ok: true, sent: true }) : fail(r.error ?? 'The email could not be sent.', 502)
    }
  }

  // ---- attachments ----
  if (path === '/api/mail/files' && method === 'POST') {
    if (!can(me, 'inbox.reply')) return denied('write emails')
    const s = await settings(env)
    const max = Math.min(s.inbox.attachMaxMb * 1024 * 1024, env.FILES ? Infinity : DB_MAX)
    const limitMb = Math.round(max / 1024 / 1024)
    if (Number(req.headers.get('content-length') ?? 0) > max + 64 * 1024) return fail(`The file is too large. The limit is ${limitMb} MB.`, 413)
    const data = await req.formData().catch(() => null)
    const file = data?.get('file')
    const draft = data ? await myDraft(env, me, Number(data.get('draft') ?? 0)) : null
    if (!draft) return fail('Save the email as a draft first.')
    if (draft.status !== 'draft' && draft.status !== 'failed') return fail('This email is already on its way.', 409)
    if (!file || typeof file === 'string' || !file.size) return fail('Choose a file.')
    if (file.size > max) return fail(`“${file.name}” is too large. The limit is ${limitMb} MB${env.FILES ? '' : ' until file storage (R2) is switched on'}.`, 413)
    const ext = (file.name.split('.').pop() ?? '').toLowerCase()
    const kind = TYPES[ext]
    if (!kind) return fail(`“${file.name}”: attach PDF, Word, Excel, PowerPoint, text, CSV or image files.`)
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (kind.magic && !kind.magic.every((x, i) => bytes[i] === x)) return fail(`“${file.name}” is not a real .${ext} file.`)
    const count = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS total FROM mail_files WHERE draft_id = ? AND message_id IS NULL').bind(draft.id).first<{ n: number; total: number }>()
    if ((count?.n ?? 0) >= 10) return fail('Attach at most 10 files to one email.')
    if ((count?.total ?? 0) + bytes.length > 25 * 1024 * 1024) return fail('The attachments would add up to more than 25 MB.')
    const id = await storeFile(env, bytes, { name: safeName(file.name, ext), type: kind.mime, enquiryId: draft.enquiry_id, draftId: draft.id, userId: me.id, direction: 'out' })
    const f = await env.DB.prepare('SELECT * FROM mail_files WHERE id = ?').bind(id).first<FileRow>()
    return json({ ok: true, file: fileOut(f!) }, 201)
  }
  const fm = path.match(/^\/api\/mail\/files\/(\d+)$/)
  if (fm) {
    let f = await env.DB.prepare('SELECT * FROM mail_files WHERE id = ?').bind(Number(fm[1])).first<FileRow>()
    if (!f || !(await fileAllowed(env, me, f))) return fail('File not found', 404)
    if (method === 'DELETE') {
      if (f.message_id || f.user_id !== me.id) return fail('Only attachments of your own unsent emails can be removed.', 403)
      await dropFiles(env, [f])
      return json({ ok: true })
    }
    if (method === 'GET') {
      // A forwarded file points at the original.
      if (f.store === 'ref') f = (await env.DB.prepare('SELECT * FROM mail_files WHERE id = ?').bind(Number(f.r2_key)).first<FileRow>()) ?? f
      const bytes = f.store === 'ref' ? null : await fileBytes(env, f)
      if (!bytes) return fail('The file could not be found.', 404)
      const inline = url.searchParams.get('inline') === '1' && (IMAGE_TYPES.includes(f.type) || f.type === 'application/pdf')
      return download(bytes, f.name, f.type, inline)
    }
  }
  // Every file of one email, or of the whole conversation, as a zip.
  if (path === '/api/mail/zip' && method === 'GET') {
    const ref = url.searchParams.get('ref') ?? ''
    const e = await getEnquiry(env, ref)
    if (!e || !canSee(me, e)) return fail('Conversation not found', 404)
    if (e.form === 'cv' && !can(me, 'inbox.cv_download')) return denied('CV and document files')
    const msg = Number(url.searchParams.get('message') ?? 0)
    const rows = (await env.DB.prepare(`SELECT * FROM mail_files WHERE enquiry_id = ? AND message_id IS NOT NULL ${msg ? 'AND message_id = ?' : ''} ORDER BY id`).bind(e.id, ...(msg ? [msg] : [])).all<FileRow>()).results
    const files: { name: string; data: Uint8Array }[] = []
    let total = 0
    const seen = new Set<number>()
    for (let f of rows) {
      if (f.store === 'ref') f = (await env.DB.prepare('SELECT * FROM mail_files WHERE id = ?').bind(Number(f.r2_key)).first<FileRow>()) ?? f
      if (seen.has(f.id)) continue
      seen.add(f.id)
      const data = f.store === 'ref' ? null : await fileBytes(env, f)
      if (!data) continue
      total += data.length
      if (total > 60 * 1024 * 1024) return fail('Too much to put in one download. Download the files one by one.', 413)
      files.push({ name: f.name, data })
    }
    if (!msg && e.cv_key && can(me, 'inbox.cv_download')) {
      const cv = await readBlob(env, e.cv_key)
      if (cv) files.push({ name: e.cv_name ?? 'cv.pdf', data: cv })
    }
    if (!files.length) return fail('There are no files to download.', 404)
    await logEvent(env, e.id, `Attachments downloaded (${files.length})`, me.name)
    return download(zip(files), `${e.ref} attachments.zip`, 'application/zip')
  }

  // The conversation as a file (download), with or without internal notes.
  const ex = path.match(new RegExp(`^/api/enquiries/(${REF})/export$`))
  if (ex && method === 'GET') {
    const e = await getEnquiry(env, ex[1])
    if (!e || !canSee(me, e)) return fail('Not found', 404)
    const withNotes = url.searchParams.get('notes') === '1'
    await logActivity(env, me.name, 'exported', 'submission', e.ref, `Downloaded the conversation ${e.ref}${withNotes ? ' with notes' : ''}`)
    return exportConversation(env, e, withNotes)
  }
  return null
}

/** Deletes conversations for good (from Trash): files, emails, notes, labels, drafts and the submission. */
export async function purgeConversations(env: Env, ids: number[]) {
  const rows = (await env.DB.prepare(`SELECT id, ref, cv_key, attachments FROM enquiries WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ id: number; ref: string; cv_key: string | null; attachments: string | null }>()).results
  for (const r of rows) {
    await deleteBlob(env, r.cv_key)
    try { for (const a of JSON.parse(r.attachments ?? '[]') as { key: string }[]) await deleteBlob(env, a.key) } catch { /* no files */ }
  }
  await deleteMailData(env, ids)
  for (const r of rows) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM messages WHERE enquiry_id = ?').bind(r.id),
      env.DB.prepare('DELETE FROM evaluations WHERE enquiry_id = ?').bind(r.id),
      env.DB.prepare('DELETE FROM stage_history WHERE enquiry_id = ?').bind(r.id),
      env.DB.prepare('UPDATE tasks SET enquiry_id = NULL WHERE enquiry_id = ?').bind(r.id),
      env.DB.prepare('UPDATE interview_slots SET enquiry_id = NULL, task_id = NULL WHERE enquiry_id = ?').bind(r.id),
      env.DB.prepare('DELETE FROM notifications WHERE link = ?').bind(`#/${r.ref}`),
      env.DB.prepare('DELETE FROM enquiries WHERE id = ?').bind(r.id),
    ])
  }
}

/** For the conversation view: files per email, labels, and the subject to reply with. */
export async function conversationExtras(env: Env, e: EnquiryRow) {
  const s = await settings(env)
  const files = (await env.DB.prepare('SELECT * FROM mail_files WHERE enquiry_id = ? AND message_id IS NOT NULL ORDER BY id').bind(e.id).all<FileRow>()).results
  const labels = (await env.DB.prepare('SELECT label_id FROM enquiry_labels WHERE enquiry_id = ?').bind(e.id).all<{ label_id: number }>()).results.map((r) => r.label_id)
  const drafts = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM mail_drafts WHERE enquiry_id = ? AND status IN ('draft', 'failed')`).bind(e.id).first<{ n: number }>())?.n ?? 0
  return { files: files.map(fileOut), labels, subject: `Re: ${subjectFor(s, e.ref, e.form)}`, drafts, from: s.senderEmail, senderName: s.senderName }
}

