// Email arriving at reply+<token>@domain through Cloudflare Email Routing.
//  - From the visitor: saved to the thread, and the team is alerted.
//  - From a team address or a portal user (someone replied to an alert in their mailbox):
//    sent on to the visitor from Avenyra Global and saved to the thread.
import PostalMime from 'postal-mime'
import { getByToken, logEvent, recordInbound, replyToContact } from './enquiries'
import { getConnection } from './mailconn'
import { saveInboundFiles } from './mailbox'
import { tellEmployer } from './employer-mail'
import { settings, teamAddresses } from './settings'
import { type Env, list } from './util'

const MAX_BYTES = 5 * 1024 * 1024

/** The new text of a reply, without the quoted earlier messages. */
export function stripQuoted(text: string) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  for (const line of lines) {
    if (/^\s*>/.test(line)) break
    if (/^On .+wrote:\s*$/i.test(line.trim())) break
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(line.trim())) break
    if (/^From:\s.+/i.test(line.trim()) && out.length) break
    if (/^_{8,}\s*$/.test(line.trim())) break
    out.push(line)
  }
  const body = out.join('\n').trim()
  return body || text.trim()
}

const htmlToText = (html: string) =>
  html.replace(/<(br|\/p|\/div|\/li)\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n{3,}/g, '\n\n')

export async function handleEmail(message: ForwardableEmailMessage, env: Env) {
  if (message.rawSize > MAX_BYTES) {
    message.setReject('Message too large')
    return
  }
  const token = message.to.match(/^reply\+([a-f0-9]{16,64})@/i)?.[1]
  const enquiry = token ? await getByToken(env, token.toLowerCase()) : null
  if (!enquiry) {
    // Not a CRM thread: pass it to the team mailbox (must be a verified destination).
    const conn = await getConnection(env)
    const first = conn?.forwardTo || list(env.TEAM_EMAIL)[0]
    if (first) await message.forward(first).catch(() => message.setReject('Unknown recipient'))
    else message.setReject('Unknown recipient')
    return
  }

  const parsed = await PostalMime.parse(message.raw)
  const from = (parsed.from?.address ?? message.from).toLowerCase()
  const subject = parsed.subject ?? ''
  const raw = parsed.text ?? (parsed.html ? htmlToText(parsed.html) : '')
  const body = stripQuoted(raw).slice(0, 20000)
  if (!body) return

  // From the team: a TEAM_EMAIL address, or any active portal user's own email.
  const team = teamAddresses(env, await settings(env))
  const staff = await env.DB.prepare('SELECT name FROM users WHERE email = ? AND active = 1').bind(from).first<{ name: string }>()
  if (staff || team.includes(from)) {
    const sent = await replyToContact(env, enquiry, body, staff?.name ?? from)
    if (sent.status === 'failed') await logEvent(env, enquiry.id, `Reply from ${from} could not be sent: ${sent.error}`)
    return
  }
  const cc = (parsed.cc ?? []).flatMap((a) => (a.address ? [a.address.toLowerCase()] : (a.group ?? []).map((g) => g.address?.toLowerCase() ?? ''))).filter(Boolean)
  const messageId = await recordInbound(env, enquiry, from, subject, body, cc)
  // A candidate's reply about a client's vacancy also goes to the employer's own email, if they asked for it.
  if (enquiry.form === 'cv' && enquiry.job_id) await tellEmployer(env, enquiry.id, 'reply', { body })
  // Attachments they sent: kept with the email in the conversation.
  if (parsed.attachments?.length && messageId) {
    try {
      const saved = await saveInboundFiles(env, enquiry.id, messageId, parsed.attachments.filter((a) => a.disposition !== 'inline' || a.filename))
      if (saved.length < parsed.attachments.length) await logEvent(env, enquiry.id, `${parsed.attachments.length - saved.length} attachment(s) not kept (too large, or more than 10)`)
    } catch (err) { console.error('inbound files', err) }
  }
}
