// Sending email through a free transactional provider. Every message is also
// written to the outbox table, so a failed send is visible in the CRM.
import { settings } from './settings'
import { type Env, escapeHtml } from './util'

export interface Mail {
  to: string
  subject: string
  /** Plain text. Paragraphs are separated by blank lines. */
  text: string
  replyTo?: string
}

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
  let result: SendResult
  // Sender name and address come from the Settings page.
  const s = await settings(env)
  const fromName = s.senderName.replace(/[<>"\r\n]/g, '')
  try {
    if (env.MAIL_PROVIDER === 'log') {
      result = { status: 'logged' }
    } else if (env.MAIL_PROVIDER === 'brevo') {
      if (!env.BREVO_API_KEY) throw new Error('BREVO_API_KEY is not set')
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { name: fromName, email: s.senderEmail },
          to: [{ email: mail.to }],
          subject,
          textContent: mail.text,
          htmlContent: toHtml(mail.text),
          ...(mail.replyTo ? { replyTo: { email: mail.replyTo } } : {}),
        }),
      })
      const body = await res.json<{ messageId?: string; message?: string }>().catch(() => ({} as { messageId?: string; message?: string }))
      result = res.ok ? { status: 'sent', id: body.messageId } : { status: 'failed', error: body.message ?? `Brevo ${res.status}` }
    } else {
      if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set')
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          from: `${fromName} <${s.senderEmail}>`,
          to: [mail.to],
          subject,
          text: mail.text,
          html: toHtml(mail.text),
          ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
        }),
      })
      const body = await res.json<{ id?: string; message?: string }>().catch(() => ({} as { id?: string; message?: string }))
      result = res.ok ? { status: 'sent', id: body.id } : { status: 'failed', error: body.message ?? `Resend ${res.status}` }
    }
  } catch (err) {
    result = { status: 'failed', error: err instanceof Error ? err.message : String(err) }
  }
  await env.DB.prepare('INSERT INTO outbox (to_addr, subject, body, reply_to, status, error) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(mail.to, subject, mail.text, mail.replyTo ?? null, result.status, result.error ?? null)
    .run()
  if (result.status === 'failed') console.error('mail failed', mail.to, result.error)
  return result
}
