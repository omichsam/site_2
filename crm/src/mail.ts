// Sending email: Resend, Brevo, your own mailbox over SMTP (for example a cPanel
// mailbox), or test mode. Chosen on Settings → Email, otherwise MAIL_PROVIDER in
// wrangler.toml. Every message is also written to the outbox table, so a failed
// send is visible in the portal.
import { resolveMail } from './mailconn'
import { settings } from './settings'
import { smtpSend } from './smtp'
import { type Env, escapeHtml } from './util'

export interface MailFile { name: string; type: string; content: Uint8Array }
export interface Mail {
  /** One address, or several. */
  to: string | string[]
  cc?: string[]
  bcc?: string[]
  subject: string
  /** Plain text. Paragraphs are separated by blank lines. */
  text: string
  /** Formatted version (already cleaned). Without it, one is made from the text. */
  html?: string
  replyTo?: string
  attachments?: MailFile[]
  /** Marked important (high priority) in the recipient's mail program. */
  important?: boolean
}

/** Base64 of bytes, in chunks so large files don't overflow the call stack. */
export function bytesToBase64(bytes: Uint8Array) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const PRIORITY_HEADERS = { 'X-Priority': '1 (Highest)', Importance: 'high', Priority: 'urgent' }

export interface SendResult {
  status: 'sent' | 'failed' | 'logged'
  id?: string
  error?: string
}

/** A simple, readable HTML version of the plain text. */
export function toHtml(text: string) {
  const paragraphs = text.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('')
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#faf8fb;font-family:Arial,Helvetica,sans-serif;color:#1c1830;font-size:15px;line-height:1.6"><div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #e3dff0;border-radius:12px;padding:28px">${paragraphs}</div></body></html>`
}

export async function sendMail(env: Env, mail: Mail): Promise<SendResult> {
  const subject = mail.subject.replace(/[\r\n]+/g, ' ').slice(0, 200)
  const to = Array.isArray(mail.to) ? mail.to : [mail.to]
  const cc = mail.cc ?? []
  const bcc = mail.bcc ?? []
  const html = mail.html ?? toHtml(mail.text)
  const files = mail.attachments ?? []
  let result: SendResult
  // The sender's name and address come from Settings → Sending.
  const s = await settings(env)
  const fromName = s.senderName.replace(/[<>"\r\n]/g, '')
  try {
    const conn = await resolveMail(env)
    if (conn.provider === 'log') {
      result = { status: 'logged' }
    } else if (conn.provider === 'smtp') {
      if (!conn.smtp?.host || !conn.smtp.pass) throw new Error('The mailbox (SMTP) connection is not complete. See Settings → Email.')
      const id = await smtpSend(conn.smtp, { fromName, fromEmail: s.senderEmail, to, cc, bcc, subject, text: mail.text, html, replyTo: mail.replyTo, attachments: files, important: mail.important })
      result = { status: 'sent', id }
    } else if (conn.provider === 'brevo') {
      if (!conn.key) throw new Error('The Brevo API key is not set. See Settings → Email.')
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': conn.key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { name: fromName, email: s.senderEmail },
          to: to.map((email) => ({ email })),
          ...(cc.length ? { cc: cc.map((email) => ({ email })) } : {}),
          ...(bcc.length ? { bcc: bcc.map((email) => ({ email })) } : {}),
          subject,
          textContent: mail.text,
          htmlContent: html,
          ...(mail.replyTo ? { replyTo: { email: mail.replyTo } } : {}),
          ...(files.length ? { attachment: files.map((f) => ({ name: f.name, content: bytesToBase64(f.content) })) } : {}),
          ...(mail.important ? { headers: PRIORITY_HEADERS } : {}),
        }),
      })
      const body = await res.json<{ messageId?: string; message?: string }>().catch(() => ({} as { messageId?: string; message?: string }))
      result = res.ok ? { status: 'sent', id: body.messageId } : { status: 'failed', error: body.message ?? `Brevo ${res.status}` }
    } else {
      if (!conn.key) throw new Error('The Resend API key is not set. See Settings → Email.')
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${conn.key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          from: `${fromName} <${s.senderEmail}>`,
          to,
          ...(cc.length ? { cc } : {}),
          ...(bcc.length ? { bcc } : {}),
          subject,
          text: mail.text,
          html,
          ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
          ...(files.length ? { attachments: files.map((f) => ({ filename: f.name, content: bytesToBase64(f.content), content_type: f.type })) } : {}),
          ...(mail.important ? { headers: PRIORITY_HEADERS } : {}),
        }),
      })
      const body = await res.json<{ id?: string; message?: string }>().catch(() => ({} as { id?: string; message?: string }))
      result = res.ok ? { status: 'sent', id: body.id } : { status: 'failed', error: body.message ?? `Resend ${res.status}` }
    }
  } catch (err) {
    result = { status: 'failed', error: err instanceof Error ? err.message : String(err) }
  }
  await env.DB.prepare('INSERT INTO outbox (to_addr, subject, body, reply_to, status, error) VALUES (?, ?, ?, ?, ?, ?)')
    .bind([...to, ...cc, ...bcc].join(', '), subject, files.length ? `${mail.text}\n\n[Attachments: ${files.map((f) => f.name).join(', ')}]` : mail.text, mail.replyTo ?? null, result.status, result.error ?? null)
    .run()
  if (result.status === 'failed') console.error('mail failed', to.join(', '), result.error)
  return result
}
