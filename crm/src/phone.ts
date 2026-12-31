// WhatsApp and SMS: the team's connection to a sending service, set up by an admin in
// Settings → Email & phone → WhatsApp & SMS. Keys are stored encrypted (like the mail and AI keys) and
// never sent back. sendPhone() is what the portal uses to send a short message.
//
// WhatsApp: the WhatsApp Business Cloud API (Meta): a phone number ID and an access token.
// SMS: Africa's Talking (username, API key, optional sender ID) or Twilio (account SID, auth token, from number).

import { logActivity } from './activity'
import type { User } from './auth'
import { decrypt, encrypt } from './mailconn'
import { type Env, clean, fail, json, nowIso } from './util'

type Sms = { provider: 'africastalking' | 'twilio'; user: string; secret: string; from: string; by: string; at: string }
type Wa = { phoneId: string; secret: string; by: string; at: string }
interface PhoneConnection { whatsapp?: Wa; sms?: Sms }

async function load(env: Env): Promise<PhoneConnection> {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'phoneConnection'`).first<{ value: string }>().catch(() => null)
  try { return row ? (JSON.parse(row.value) as PhoneConnection) : {} } catch { return {} }
}
async function store(env: Env, c: PhoneConnection) {
  await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('phoneConnection', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(c)).run()
}

/** What the settings page may see: who set each channel up, and when. No keys. */
export async function phoneStatus(env: Env) {
  const c = await load(env)
  return {
    whatsapp: c.whatsapp ? { ready: true, phoneId: c.whatsapp.phoneId, by: c.whatsapp.by, at: c.whatsapp.at } : { ready: false },
    sms: c.sms ? { ready: true, provider: c.sms.provider, user: c.sms.user, from: c.sms.from, by: c.sms.by, at: c.sms.at } : { ready: false },
  }
}

/** A phone number as digits with the country code (07… becomes 2547…). */
export function phoneDigits(raw: string, country = '254') {
  let d = raw.replace(/\D/g, '')
  if (d.startsWith('0')) d = country + d.slice(1)
  return /^\d{9,15}$/.test(d) ? d : ''
}

/** Sends one short message. Returns null when sent, else what went wrong. */
export async function sendPhone(env: Env, channel: 'whatsapp' | 'sms', to: string, text: string, opts: { template?: boolean } = {}): Promise<string | null> {
  const c = await load(env)
  const num = phoneDigits(to)
  if (!num) return 'Enter a phone number with its country code, such as +254 712 345 678.'
  try {
    if (channel === 'whatsapp') {
      if (!c.whatsapp) return 'WhatsApp isn’t connected yet.'
      const token = await decrypt(env, c.whatsapp.secret)
      // Outside a 24-hour conversation WhatsApp only delivers approved templates; hello_world is the one every account has.
      const message = opts.template ? { type: 'template', template: { name: 'hello_world', language: { code: 'en_US' } } } : { type: 'text', text: { body: text.slice(0, 4000) } }
      const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(c.whatsapp.phoneId)}/messages`, {
        method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', to: num, ...message }),
      })
      if (!r.ok) { const e = (await r.json().catch(() => ({}))) as { error?: { message?: string } }; return `WhatsApp said: ${e.error?.message || r.statusText}` }
      return null
    }
    if (!c.sms) return 'SMS isn’t connected yet.'
    const key = await decrypt(env, c.sms.secret)
    if (c.sms.provider === 'africastalking') {
      const host = c.sms.user === 'sandbox' ? 'api.sandbox.africastalking.com' : 'api.africastalking.com'
      const form = new URLSearchParams({ username: c.sms.user, to: `+${num}`, message: text.slice(0, 900) })
      if (c.sms.from) form.set('from', c.sms.from)
      const r = await fetch(`https://${host}/version1/messaging`, { method: 'POST', headers: { apiKey: key, accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' }, body: form })
      const d = (await r.json().catch(() => ({}))) as { SMSMessageData?: { Message?: string; Recipients?: { status?: string }[] } }
      const st = d.SMSMessageData?.Recipients?.[0]?.status
      if (!r.ok || (st && st !== 'Success')) return `Africa’s Talking said: ${st || d.SMSMessageData?.Message || r.statusText}`
      return null
    }
    const form = new URLSearchParams({ To: `+${num}`, From: c.sms.from, Body: text.slice(0, 900) })
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(c.sms.user)}/Messages.json`, {
      method: 'POST', headers: { authorization: `Basic ${btoa(`${c.sms.user}:${key}`)}`, 'content-type': 'application/x-www-form-urlencoded' }, body: form,
    })
    if (!r.ok) { const e = (await r.json().catch(() => ({}))) as { message?: string }; return `Twilio said: ${e.message || r.statusText}` }
    return null
  } catch (err) {
    return err instanceof Error ? `Could not send: ${err.message}` : 'Could not send.'
  }
}

/** GET|PUT|DELETE /api/clients/phone[/whatsapp|/sms], POST /api/clients/phone/test. Admins only (checked by the caller). */
export async function phoneRoute(req: Request, env: Env, path: string, me: User, b: Record<string, unknown>): Promise<Response> {
  const ch = path.match(/^\/api\/clients\/phone\/(whatsapp|sms)$/)?.[1] as 'whatsapp' | 'sms' | undefined
  if (path === '/api/clients/phone' && req.method === 'GET') return json({ ok: true, ...(await phoneStatus(env)) })
  if (ch && req.method === 'PUT') {
    const c = await load(env)
    const secretIn = clean(b.secret, 500)
    const keep = ch === 'whatsapp' ? c.whatsapp?.secret : c.sms?.secret
    if (!secretIn && !keep) return fail(ch === 'whatsapp' ? 'Paste the access token.' : 'Paste the API key or auth token.')
    let secret = keep ?? ''
    if (secretIn) { try { secret = await encrypt(env, secretIn) } catch (err) { return fail(err instanceof Error ? err.message : 'Could not save the key.') } }
    if (ch === 'whatsapp') {
      const phoneId = clean(b.phoneId, 40)
      if (!/^\d{6,30}$/.test(phoneId)) return fail('The phone number ID is the long number shown in Meta’s WhatsApp settings (not the phone number itself).')
      c.whatsapp = { phoneId, secret, by: me.name, at: nowIso() }
    } else {
      const provider = b.provider === 'twilio' ? 'twilio' : 'africastalking'
      const user = clean(b.user, 80)
      const from = clean(b.from, 20)
      if (!user) return fail(provider === 'twilio' ? 'Enter the account SID.' : 'Enter the Africa’s Talking username (sandbox for testing).')
      if (provider === 'twilio' && !/^\+?\d{7,15}$/.test(from.replace(/\s/g, ''))) return fail('Enter the Twilio number messages come from, with its country code.')
      c.sms = { provider, user, secret, from, by: me.name, at: nowIso() }
    }
    await store(env, c)
    await logActivity(env, me.name, 'updated', 'settings', 'phone', `Connected ${ch === 'whatsapp' ? 'WhatsApp' : 'SMS'} for portal alerts`, { category: 'settings' })
    return json({ ok: true, ...(await phoneStatus(env)) })
  }
  if (ch && req.method === 'DELETE') {
    const c = await load(env)
    delete c[ch]
    await store(env, c)
    await logActivity(env, me.name, 'updated', 'settings', 'phone', `Disconnected ${ch === 'whatsapp' ? 'WhatsApp' : 'SMS'}`, { category: 'settings' })
    return json({ ok: true, ...(await phoneStatus(env)) })
  }
  if (path === '/api/clients/phone/test' && req.method === 'POST') {
    const channel = b.channel === 'sms' ? 'sms' : 'whatsapp'
    const err = await sendPhone(env, channel, clean(b.to, 30), `Test message from the ${me.name.split(/\s+/)[0]}'s portal settings. If you can read this, ${channel === 'sms' ? 'SMS' : 'WhatsApp'} alerts work.`, { template: channel === 'whatsapp' })
    if (err) return fail(err, 502)
    return json({ ok: true, message: channel === 'whatsapp' ? 'Sent. WhatsApp’s standard test message (“Hello World”) should arrive in a moment.' : 'Sent. The text should arrive in a moment.' })
  }
  return fail('Not found', 404)
}
