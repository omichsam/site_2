// Payments: invoices to employers and paying them.
//
// - Invoices: plan subscriptions (an employer renews or changes plan in their portal, or the team
//   raises one) and placement fees (raised by the team for a hired candidate), plus anything else.
// - Paying: M-Pesa through Safaricom Daraja (an STK push: the payer gets a prompt on their phone and
//   enters their PIN), or by card through Paystack (a hosted payment page). The team can also record
//   a bank transfer or cheque by hand.
// - Nothing is marked paid on the page's word: only when the provider confirms it to the server
//   (M-Pesa's callback, checked again with Daraja's status query; Paystack's signed webhook or its
//   verify call). A paid plan invoice extends or changes the employer's plan.
//
// Keys are stored encrypted (like the mail, AI and WhatsApp keys) and never sent back.

import { logActivity } from './activity'
import type { User } from './auth'
import { sendMail } from './mail'
import { decrypt, encrypt } from './mailconn'
import { notify } from './notify'
export { carryOver, placementFee } from './billing-calc'
import { carryOver, isoDay, placementFee, reminderDue } from './billing-calc'
import { Pdf, hex } from './pdf'
import { can } from './permissions'
import { settings } from './settings'
import { type Env, clean, fail, json, nowIso } from './util'

// ---------- stored settings ----------

type Mpesa = { env: 'sandbox' | 'live'; type: 'paybill' | 'till'; shortcode: string; till: string; key: string; secret: string; passkey: string; by: string; at: string }
type Card = { publicKey: string; secret: string; by: string; at: string }
interface PayConnection { mpesa?: Mpesa; card?: Card }
export interface BillingTerms {
  currency: string
  /** Price of each plan for one month, by plan key. 0 or missing: not sold online. */
  planPrices: Record<string, number>
  /** The months an employer can pay for at once. */
  terms: number[]
  /** Placement fee: a percentage of the yearly salary, or a fixed amount. */
  placementFee: { kind: 'percent' | 'fixed'; value: number }
  /** Never less than this for a placement (0: no minimum). */
  placementMin: number
  dueDays: number
  /** Email reminders before and after the due date. */
  reminders: boolean
  vatPercent: number
  prefix: string
  /** Shown on every invoice: bank details, PIN, how else to pay. */
  note: string
}
const TERMS_DEFAULT: BillingTerms = { currency: 'KES', planPrices: {}, terms: [1, 3, 6, 12], placementFee: { kind: 'percent', value: 15 }, placementMin: 0, dueDays: 14, reminders: true, vatPercent: 16, prefix: 'INV', note: '' }

async function getKey<T>(env: Env, key: string, fallback: T): Promise<T> {
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>().catch(() => null)
  try { return row ? ({ ...fallback, ...JSON.parse(row.value) } as T) : fallback } catch { return fallback }
}
async function putKey(env: Env, key: string, value: unknown, by = '') {
  await env.DB.prepare(`INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
    .bind(key, JSON.stringify(value), nowIso(), by).run()
}
const loadConn = (env: Env) => getKey<PayConnection>(env, 'paymentConnection', {})
export const billingTerms = (env: Env) => getKey<BillingTerms>(env, 'billingTerms', TERMS_DEFAULT)

/** What the pages may see: which methods are ready, and who set them up. No keys. */
export async function payMethods(env: Env) {
  const c = await loadConn(env)
  return {
    mpesa: c.mpesa ? { ready: true, env: c.mpesa.env, type: c.mpesa.type, shortcode: c.mpesa.shortcode, till: c.mpesa.till, by: c.mpesa.by, at: c.mpesa.at } : { ready: false },
    card: c.card ? { ready: true, publicKey: c.card.publicKey, test: c.card.publicKey.startsWith('pk_test'), by: c.card.by, at: c.card.at } : { ready: false },
  }
}

// ---------- small helpers ----------

const crmUrl = (env: Env) => env.CRM_URL.replace(/\/$/, '')
const money = (n: number, cur = 'KES') => `${cur} ${Math.round(n).toLocaleString('en-KE')}`
const randomHex = (bytes = 16) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
const nairobiStamp = () => new Date(Date.now() + 3 * 3600000).toISOString().replace(/[-:T]/g, '').slice(0, 14)
/** 07… or +2547… to 2547…, the form M-Pesa wants. */
export const mpesaPhone = (raw: string) => { let d = String(raw || '').replace(/\D/g, ''); if (d.startsWith('0')) d = `254${d.slice(1)}`; if (d.length === 9 && /^[71]/.test(d)) d = `254${d}`; return /^254[17]\d{8}$/.test(d) ? d : '' }
async function hmacHex(secret: string, body: string, hash: 'SHA-512' | 'SHA-256' = 'SHA-512') {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const sameText = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0 }

export interface Invoice {
  id: number; number: string | null; company_id: number; kind: 'plan' | 'placement' | 'other'; description: string; plan: string | null; months: number | null
  enquiry_id: number | null; amount: number; tax: number; currency: string; status: 'draft' | 'open' | 'paid' | 'void' | 'refunded'; due_on: string | null; note: string | null
  created_by: string | null; sent_at: string | null; paid_at: string | null; voided_at: string | null; void_reason: string | null; created_at: string; updated_at: string
}
interface Payment {
  id: number; invoice_id: number; method: 'mpesa' | 'card' | 'manual'; reference: string; receipt: string | null; amount: number; currency: string
  status: 'pending' | 'paid' | 'failed'; phone: string | null; checkout_id: string | null; callback_token: string | null; failure: string | null
  account_id: number | null; recorded_by: string | null; created_at: string; updated_at: string; paid_at: string | null
  refund_of?: number | null; note?: string | null
}
const invoiceById = (env: Env, id: number) => env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(id).first<Invoice>()
const paidSoFar = async (env: Env, id: number) => (await env.DB.prepare(`SELECT COALESCE(SUM(amount), 0) AS n FROM payments WHERE invoice_id = ? AND status = 'paid'`).bind(id).first<{ n: number }>())?.n ?? 0
const overdue = (i: Invoice) => i.status === 'open' && !!i.due_on && i.due_on < isoDay()

/** An invoice as the pages show it: with what is paid, what is left, and its payments. */
async function invoiceView(env: Env, i: Invoice, withPayments = true) {
  const paid = await paidSoFar(env, i.id)
  const pays = withPayments ? (await env.DB.prepare(`SELECT p.id, p.method, p.reference, p.receipt, p.amount, p.currency, p.status, p.failure, p.created_at, p.paid_at, p.recorded_by, p.refund_of, p.note,
      p.amount + COALESCE((SELECT SUM(r.amount) FROM payments r WHERE r.refund_of = p.id AND r.status = 'paid'), 0) AS refundable
    FROM payments p WHERE p.invoice_id = ? ORDER BY p.id DESC`).bind(i.id).all()).results : undefined
  const refunded = (await env.DB.prepare(`SELECT COALESCE(-SUM(amount), 0) AS n FROM payments WHERE invoice_id = ? AND status = 'paid' AND amount < 0`).bind(i.id).first<{ n: number }>())?.n ?? 0
  const co = await env.DB.prepare('SELECT name FROM companies WHERE id = ?').bind(i.company_id).first<{ name: string }>()
  return { ...i, company: co?.name ?? '', paid, refunded, due: i.status === 'open' ? Math.max(0, i.amount - paid) : 0, overdue: overdue(i), payments: pays }
}

// ---------- making invoices ----------

/** Creates an invoice (draft or open) and gives it a number. Returns it, or an error. */
export async function createInvoice(env: Env, x: { company_id: number; kind: Invoice['kind']; description: string; amount: number; plan?: string | null; months?: number | null; enquiry_id?: number | null; status?: 'draft' | 'open'; due_on?: string | null; note?: string | null; by: string }): Promise<Invoice | string> {
  const t = await billingTerms(env)
  const amount = Math.round(Number(x.amount))
  if (!Number.isFinite(amount) || amount < 1) return 'Enter an amount of at least 1.'
  if (amount > 100_000_000) return 'That amount is too large.'
  const co = await env.DB.prepare('SELECT id FROM companies WHERE id = ?').bind(x.company_id).first()
  if (!co) return 'Choose the employer.'
  if (x.enquiry_id) {
    const dup = await env.DB.prepare(`SELECT number FROM invoices WHERE enquiry_id = ? AND status != 'void'`).bind(x.enquiry_id).first<{ number: string }>()
    if (dup) return `This placement is already on invoice ${dup.number}.`
  }
  const tax = t.vatPercent > 0 ? Math.round(amount - amount / (1 + t.vatPercent / 100)) : 0
  const status = x.status ?? 'draft'
  const due = x.due_on && /^\d{4}-\d{2}-\d{2}$/.test(x.due_on) ? x.due_on : isoDay(t.dueDays)
  const r = await env.DB.prepare(`INSERT INTO invoices (company_id, kind, description, plan, months, enquiry_id, amount, tax, currency, status, due_on, note, created_by, sent_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(x.company_id, x.kind, clean(x.description, 300) || 'Services', x.plan ?? null, x.months ?? null, x.enquiry_id ?? null, amount, tax, t.currency, status, due, clean(x.note, 1000, true) || null, x.by, status === 'open' ? nowIso() : null).run()
  const id = Number(r.meta.last_row_id)
  const number = `${t.prefix || 'INV'}-${isoDay().slice(0, 4)}-${String(id).padStart(4, '0')}`
  await env.DB.prepare('UPDATE invoices SET number = ? WHERE id = ?').bind(number, id).run()
  await logActivity(env, x.by, 'created', 'company', x.company_id, `Invoice ${number}: ${money(amount, t.currency)} (${x.description})`, { category: 'settings' })
  return (await invoiceById(env, id))!
}

/** Emails the employer's managers that an invoice is ready, with the link to pay it. */
async function emailInvoice(env: Env, i: Invoice) {
  const [s, t] = await Promise.all([settings(env), billingTerms(env)])
  const to = (await env.DB.prepare(`SELECT email FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND client_role != 'viewer' AND status = 'active'`).bind(i.company_id).all<{ email: string }>()).results.map((r) => r.email)
  if (!to.length) return 0
  await sendMail(env, {
    to, subject: `Invoice ${i.number} from ${s.senderName}: ${money(i.amount, i.currency)}`,
    text: `Hello,\n\nInvoice ${i.number} for ${i.description} is ready: ${money(i.amount, i.currency)}${i.due_on ? `, due ${i.due_on}` : ''}.\n\nPay it by M-Pesa or card in your hiring portal: ${crmUrl(env)}/client#plan\n${t.note ? `\n${t.note}\n` : ''}\nThank you,\n${s.senderName}`,
  }).catch(() => null)
  return to.length
}

// ---------- when money arrives ----------

/** Marks a payment paid (once), and the invoice when it is covered; a plan invoice changes or extends the plan. */
async function settle(env: Env, p: Payment, receipt: string | null, amount: number) {
  const done = await env.DB.prepare(`UPDATE payments SET status = 'paid', receipt = COALESCE(?, receipt), amount = ?, paid_at = ?, updated_at = ? WHERE id = ? AND status != 'paid'`)
    .bind(receipt, Math.round(amount), nowIso(), nowIso(), p.id).run()
  if (!done.meta.changes) return // already settled (callbacks can arrive twice)
  const i = await invoiceById(env, p.invoice_id)
  if (!i) return
  const paid = await paidSoFar(env, i.id)
  const covered = paid >= i.amount
  let carried = 0
  if (covered && i.status !== 'paid') {
    await env.DB.prepare(`UPDATE invoices SET status = 'paid', paid_at = ?, updated_at = ? WHERE id = ?`).bind(nowIso(), nowIso(), i.id).run()
    if (i.kind === 'plan' && i.plan && i.months) {
      const co = await env.DB.prepare('SELECT plan, plan_until FROM companies WHERE id = ?').bind(i.company_id).first<{ plan: string; plan_until: string | null }>()
      const c = carryOver(await billingTerms(env), co, i.plan)
      const d = new Date(`${c.from}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + i.months); d.setUTCDate(d.getUTCDate() + c.days)
      await env.DB.prepare('UPDATE companies SET plan = ?, plan_until = ?, updated_at = ? WHERE id = ?').bind(i.plan, d.toISOString().slice(0, 10), nowIso(), i.company_id).run()
      carried = c.days
    }
  }
  const s = await settings(env)
  const co = await env.DB.prepare('SELECT name FROM companies WHERE id = ?').bind(i.company_id).first<{ name: string }>()
  await logActivity(env, 'Payments', 'paid', 'company', i.company_id, `${money(amount, p.currency)} received for ${i.number} by ${p.method === 'mpesa' ? 'M-Pesa' : p.method === 'card' ? 'card' : 'bank or cheque'}${receipt ? ` (${receipt})` : ''}`, { category: 'settings' })
  await notify(env, { perm: 'billing.manage' }, { kind: 'payment', title: `${co?.name ?? 'An employer'} paid ${money(amount, p.currency)}`, body: `${i.number}${covered ? ' is now paid in full.' : `: ${money(i.amount - paid, p.currency)} still due.`}`, link: '#/billing' })
  // A receipt to the employer's managers.
  const to = (await env.DB.prepare(`SELECT email FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND client_role != 'viewer' AND status = 'active'`).bind(i.company_id).all<{ email: string }>()).results.map((r) => r.email)
  if (to.length) {
    await sendMail(env, {
      to, subject: `Receipt: ${money(amount, p.currency)} for invoice ${i.number}`,
      text: `Hello,\n\nThank you. We received ${money(amount, p.currency)} for invoice ${i.number} (${i.description}) by ${p.method === 'mpesa' ? 'M-Pesa' : p.method === 'card' ? 'card' : 'bank transfer or cheque'}${receipt ? `, reference ${receipt}` : ''}.\n${covered ? '\nThe invoice is now paid in full.' : `\nStill due on this invoice: ${money(i.amount - paid, p.currency)}.`}${i.kind === 'plan' && covered ? `\nYour ${i.plan} plan has been updated for ${i.months} month${i.months === 1 ? '' : 's'}${carried ? `, plus ${carried} day${carried === 1 ? '' : 's'} carried over from the time left on your previous plan` : ''}.` : ''}\n\nSee your invoices: ${crmUrl(env)}/client#plan\n\n${s.senderName}`,
    }).catch(() => null)
  }
}

// ---------- invoices as PDF ----------

/** The invoice as a PDF: "Invoice" while open, "Receipt" once paid. */
async function invoicePdf(env: Env, i: Invoice) {
  const [s, t, v] = await Promise.all([settings(env), billingTerms(env), invoiceView(env, i)])
  const co = await env.DB.prepare('SELECT name, location, phone, website FROM companies WHERE id = ?').bind(i.company_id).first<Record<string, string | null>>()
  const pdf = new Pdf()
  const ink = hex('#1C1830'), soft = hex('#5A5478'), indigo = hex('#271E60'), orange = hex('#DF6E28'), line = hex('#E7E3F0')
  const L = 50, R = pdf.width - 50
  const paidDoc = i.status === 'paid' || i.status === 'refunded'
  const day = (iso: string | null) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Nairobi' }) : '')
  pdf.rect(0, 0, pdf.width, 8, orange)
  pdf.text(L, 62, s.senderName || 'Avenyra Global', { size: 20, bold: true, color: indigo })
  pdf.text(L, 80, crmUrl(env).replace(/^https?:\/\//, ''), { size: 9, color: soft })
  pdf.text(R, 58, paidDoc ? 'RECEIPT' : i.status === 'void' ? 'CANCELLED INVOICE' : 'INVOICE', { size: 18, bold: true, color: paidDoc ? hex('#1f7a46') : indigo, align: 'right' })
  pdf.text(R, 76, i.number || '', { size: 11, color: soft, align: 'right' })
  let y = 120
  pdf.text(L, y, 'BILL TO', { size: 8, bold: true, color: soft })
  pdf.text(330, y, 'DETAILS', { size: 8, bold: true, color: soft })
  y += 16
  pdf.text(L, y, co?.name || v.company, { size: 11.5, bold: true })
  const addr = [co?.location, co?.phone, co?.website].filter(Boolean) as string[]
  addr.forEach((a, k) => pdf.text(L, y + 15 + k * 13, a, { size: 9.5, color: soft }))
  const meta: [string, string][] = [['Issued', day(i.sent_at || i.created_at)], ...(i.due_on && !paidDoc ? [['Due', day(i.due_on)] as [string, string]] : []), ...(paidDoc && i.paid_at ? [['Paid', day(i.paid_at)] as [string, string]] : []), ['Currency', i.currency]]
  meta.forEach(([k, val], n) => { pdf.text(330, y + n * 14, k, { size: 9.5, color: soft }); pdf.text(R, y + n * 14, val, { size: 9.5, align: 'right' }) })
  y += Math.max(addr.length * 13 + 15, meta.length * 14) + 26
  // The line
  pdf.rect(L, y, R - L, 24, hex('#F6F4FA'))
  pdf.text(L + 10, y + 16, 'Description', { size: 9, bold: true, color: soft })
  pdf.text(R - 10, y + 16, 'Amount', { size: 9, bold: true, color: soft, align: 'right' })
  y += 40
  const descLines = pdf.wrap(i.description, 10.5, 330)
  descLines.forEach((d, k) => pdf.text(L + 10, y + k * 14, d, { size: 10.5 }))
  pdf.text(R - 10, y, money(i.amount, i.currency), { size: 10.5, align: 'right' })
  y += descLines.length * 14 + 12
  pdf.line(L, y, R, y, line)
  y += 20
  const row = (k: string, val: string, bold = false, color = ink) => { pdf.text(340, y, k, { size: bold ? 11 : 10, bold, color: bold ? ink : soft }); pdf.text(R - 10, y, val, { size: bold ? 11 : 10, bold, color, align: 'right' }); y += bold ? 20 : 16 }
  if (i.tax) { row(`Before VAT`, money(i.amount - i.tax, i.currency)); row(`VAT (${t.vatPercent}%)`, money(i.tax, i.currency)) }
  row('Total', money(i.amount, i.currency), true)
  if (v.paid || v.refunded) row('Paid', money(v.paid + v.refunded, i.currency))
  if (v.refunded) row('Refunded', `-${money(v.refunded, i.currency)}`)
  if (i.status === 'open') row('Still due', money(v.due, i.currency), true, orange)
  // Payments
  const pays = ((v.payments ?? []) as { method: string; amount: number; currency: string; status: string; receipt: string | null; paid_at: string | null }[]).filter((p) => p.status === 'paid')
  if (pays.length) {
    y += 14
    pdf.text(L, y, 'PAYMENTS', { size: 8, bold: true, color: soft })
    y += 16
    for (const p of pays.slice(0, 12)) {
      pdf.text(L, y, day(p.paid_at), { size: 9.5, color: soft })
      pdf.text(L + 120, y, `${p.amount < 0 ? 'Refund' : p.method === 'mpesa' ? 'M-Pesa' : p.method === 'card' ? 'Card' : 'Bank or cheque'}${p.receipt ? ` · ${p.receipt}` : ''}`, { size: 9.5 })
      pdf.text(R - 10, y, `${p.amount < 0 ? '-' : ''}${money(Math.abs(p.amount), p.currency)}`, { size: 9.5, align: 'right' })
      y += 14
    }
  }
  // How to pay, and the note
  y += 22
  if (i.status === 'open') {
    pdf.text(L, y, 'HOW TO PAY', { size: 8, bold: true, color: soft })
    y += 15
    pdf.text(L, y, `By M-Pesa or card in your hiring portal: ${crmUrl(env).replace(/^https?:\/\//, '')}/client#plan`, { size: 9.5 })
    y += 16
  }
  const note = [i.note, t.note].filter(Boolean).join('\n')
  if (note) for (const ln of pdf.wrap(note, 9.5, R - L)) { pdf.text(L, y, ln, { size: 9.5, color: soft }); y += 13 }
  pdf.line(L, pdf.height - 60, R, pdf.height - 60, line)
  pdf.text(L, pdf.height - 44, `${s.senderName || 'Avenyra Global'} · ${i.number}`, { size: 8.5, color: soft })
  pdf.text(R, pdf.height - 44, paidDoc ? 'Thank you for your payment.' : 'Thank you for your business.', { size: 8.5, color: soft, align: 'right' })
  const name = `${i.number || `invoice-${i.id}`}${paidDoc ? '-receipt' : ''}.pdf`
  return new Response(pdf.bytes(`${paidDoc ? 'Receipt' : 'Invoice'} ${i.number}`), { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } })
}

// ---------- reminders ----------

/**
 * Once a day (the daily cron): emails the employer's managers about open invoices 3 days before the
 * due date, on the day, then 7, 14 and 30 days after (and every 30 days from then), and tells the
 * team the first time an invoice is overdue. Settings: Billing → Payment settings → Reminders.
 */
export async function billingReminders(env: Env) {
  const t = await billingTerms(env)
  if (!t.reminders) return 0
  const today = isoDay()
  const rows = (await env.DB.prepare(`SELECT * FROM invoices WHERE status = 'open' AND due_on IS NOT NULL AND (reminded_at IS NULL OR substr(reminded_at, 1, 10) < ?)`).bind(today).all<Invoice & { reminded_at: string | null; reminders: number }>()).results
  const s = await settings(env)
  let sent = 0
  for (const i of rows) {
    const { days, send } = reminderDue(i.due_on as string, today)
    const after = -days
    if (!send) continue
    const due = i.amount - (await paidSoFar(env, i.id))
    if (due < 1) continue
    const to = (await env.DB.prepare(`SELECT email FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND client_role != 'viewer' AND status = 'active'`).bind(i.company_id).all<{ email: string }>()).results.map((r) => r.email)
    if (to.length) {
      const when = days > 0 ? `is due in ${days} days, on ${i.due_on}` : days === 0 ? 'is due today' : `was due on ${i.due_on} (${after} days ago)`
      await sendMail(env, {
        to, subject: `${days >= 0 ? 'Reminder' : 'Overdue'}: invoice ${i.number}, ${money(due, i.currency)}`,
        text: `Hello,\n\nA friendly reminder that invoice ${i.number} for ${i.description} ${when}. Still to pay: ${money(due, i.currency)}.\n\nPay it by M-Pesa or card in your hiring portal: ${crmUrl(env)}/client#plan\n${t.note ? `\n${t.note}\n` : ''}\nIf you have already paid, thank you, and please ignore this email.\n\n${s.senderName}`,
      }).catch(() => null)
      sent++
    }
    await env.DB.prepare('UPDATE invoices SET reminded_at = ?, reminders = reminders + 1 WHERE id = ?').bind(nowIso(), i.id).run()
    await logActivity(env, 'Payments', 'reminded', 'company', i.company_id, `Payment reminder for ${i.number} (${days >= 0 ? `due in ${days} days` : `${after} days overdue`})${to.length ? '' : ': no managers to email'}`, { category: 'settings', source: 'system' })
    if (after === 7) await notify(env, { perm: 'billing.manage' }, { kind: 'payment', title: `${i.number} is a week overdue`, body: `${money(due, i.currency)} still to pay.`, link: '#/billing' })
  }
  return sent
}

/** Calls to M-Pesa and Paystack: never wait more than 15 seconds, so a slow provider can't hang a page. */
const provider = (url: string, init: RequestInit = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(15000) })

// ---------- M-Pesa (Daraja) ----------

const darajaHost = (m: Mpesa) => (m.env === 'live' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke')
async function darajaToken(env: Env, m: Mpesa) {
  const auth = btoa(`${await decrypt(env, m.key)}:${await decrypt(env, m.secret)}`)
  const r = await provider(`${darajaHost(m)}/oauth/v1/generate?grant_type=client_credentials`, { headers: { authorization: `Basic ${auth}` } })
  const d = (await r.json().catch(() => ({}))) as { access_token?: string; errorMessage?: string }
  if (!r.ok || !d.access_token) throw new Error(`M-Pesa refused the keys${d.errorMessage ? `: ${d.errorMessage}` : ''}. Check the consumer key and secret, and sandbox or live.`)
  return d.access_token
}
async function darajaPassword(env: Env, m: Mpesa) {
  const ts = nairobiStamp()
  return { ts, password: btoa(`${m.shortcode}${await decrypt(env, m.passkey)}${ts}`) }
}

/** Sends the payment prompt to the payer's phone. Returns the pending payment, or an error. */
async function mpesaPush(env: Env, i: Invoice, phoneRaw: string, accountId: number | null, by: string): Promise<Payment | string> {
  const c = await loadConn(env)
  if (!c.mpesa) return 'M-Pesa isn’t set up yet.'
  const phone = mpesaPhone(phoneRaw)
  if (!phone) return 'Enter an M-Pesa number, such as 0712 345 678.'
  const due = i.amount - (await paidSoFar(env, i.id))
  if (due < 1) return 'This invoice is already paid.'
  const m = c.mpesa
  const token = await darajaToken(env, m)
  const { ts, password } = await darajaPassword(env, m)
  const cb = randomHex(20)
  const reference = `MP-${i.id}-${randomHex(4)}`
  const r = await provider(`${darajaHost(m)}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      BusinessShortCode: m.shortcode, Password: password, Timestamp: ts,
      TransactionType: m.type === 'till' ? 'CustomerBuyGoodsOnline' : 'CustomerPayBillOnline',
      Amount: Math.ceil(due), PartyA: phone, PartyB: m.type === 'till' ? m.till || m.shortcode : m.shortcode, PhoneNumber: phone,
      CallBackURL: `${crmUrl(env)}/api/pay/mpesa/${cb}`,
      AccountReference: (i.number || `INV${i.id}`).replace(/[^A-Za-z0-9]/g, '').slice(0, 12), TransactionDesc: `Invoice ${i.number}`.slice(0, 13),
    }),
  })
  const d = (await r.json().catch(() => ({}))) as { CheckoutRequestID?: string; ResponseCode?: string; errorMessage?: string; CustomerMessage?: string }
  if (!r.ok || d.ResponseCode !== '0' || !d.CheckoutRequestID) return `M-Pesa couldn’t send the prompt${d.errorMessage ? `: ${d.errorMessage}` : ''}.`
  await env.DB.prepare(`INSERT INTO payments (invoice_id, method, reference, amount, currency, status, phone, checkout_id, callback_token, account_id, recorded_by) VALUES (?, 'mpesa', ?, ?, ?, 'pending', ?, ?, ?, ?, ?)`)
    .bind(i.id, reference, Math.ceil(due), i.currency, phone, d.CheckoutRequestID, cb, accountId, by).run()
  return (await env.DB.prepare('SELECT * FROM payments WHERE reference = ?').bind(reference).first<Payment>())!
}

/** Asks Daraja how a prompt ended: 'paid', 'failed' (with why), or 'pending'. */
async function mpesaQuery(env: Env, p: Payment): Promise<{ state: 'paid' | 'failed' | 'pending'; why?: string }> {
  const c = await loadConn(env)
  if (!c.mpesa || !p.checkout_id) return { state: 'pending' }
  try {
    const token = await darajaToken(env, c.mpesa)
    const { ts, password } = await darajaPassword(env, c.mpesa)
    const r = await provider(`${darajaHost(c.mpesa)}/mpesa/stkpushquery/v1/query`, {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ BusinessShortCode: c.mpesa.shortcode, Password: password, Timestamp: ts, CheckoutRequestID: p.checkout_id }),
    })
    const d = (await r.json().catch(() => ({}))) as { ResultCode?: string | number; ResultDesc?: string; errorCode?: string }
    if (d.ResultCode === undefined) return { state: 'pending' } // still processing
    return String(d.ResultCode) === '0' ? { state: 'paid' } : { state: 'failed', why: d.ResultDesc || 'The payment was not completed.' }
  } catch { return { state: 'pending' } }
}

/** POST /api/pay/mpesa/:token: Daraja's callback. The token in the address is the payment's own secret. */
export async function mpesaCallback(req: Request, env: Env, token: string) {
  const ok = json({ ResultCode: 0, ResultDesc: 'Accepted' })
  if (!/^[a-f0-9]{40}$/.test(token)) return ok
  const p = await env.DB.prepare('SELECT * FROM payments WHERE callback_token = ?').bind(token).first<Payment>()
  if (!p || p.status === 'paid') return ok
  const b = (await req.json().catch(() => ({}))) as { Body?: { stkCallback?: { CheckoutRequestID?: string; ResultCode?: number; ResultDesc?: string; CallbackMetadata?: { Item?: { Name: string; Value?: string | number }[] } } } }
  const cb = b.Body?.stkCallback
  if (!cb || cb.CheckoutRequestID !== p.checkout_id) return ok
  if (cb.ResultCode !== 0) {
    await env.DB.prepare(`UPDATE payments SET status = 'failed', failure = ?, updated_at = ? WHERE id = ? AND status = 'pending'`).bind(clean(cb.ResultDesc, 200) || 'Not completed', nowIso(), p.id).run()
    return ok
  }
  const item = (n: string) => cb.CallbackMetadata?.Item?.find((x) => x.Name === n)?.Value
  // Checked with Daraja before money is counted: a callback alone could be imitated.
  const q = await mpesaQuery(env, p)
  if (q.state !== 'paid') return ok
  // The amount is the one we asked for: a prompt can only be paid in full, and the status query doesn't repeat the amount.
  await settle(env, p, String(item('MpesaReceiptNumber') ?? '') || null, p.amount)
  return ok
}

// ---------- card (Paystack) ----------

async function cardStart(env: Env, i: Invoice, email: string, accountId: number | null, by: string): Promise<{ url: string; reference: string } | string> {
  const c = await loadConn(env)
  if (!c.card) return 'Card payments aren’t set up yet.'
  const due = i.amount - (await paidSoFar(env, i.id))
  if (due < 1) return 'This invoice is already paid.'
  const reference = `CD-${i.id}-${randomHex(6)}`
  const r = await provider('https://api.paystack.co/transaction/initialize', {
    method: 'POST', headers: { authorization: `Bearer ${await decrypt(env, c.card.secret)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ email, amount: Math.ceil(due) * 100, currency: i.currency, reference, callback_url: `${crmUrl(env)}/client#plan/paid=${reference}`, metadata: { invoice: i.number } }),
  })
  const d = (await r.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: { authorization_url?: string } }
  if (!r.ok || !d.status || !d.data?.authorization_url) return `The card payment couldn’t start${d.message ? `: ${d.message}` : ''}.`
  await env.DB.prepare(`INSERT INTO payments (invoice_id, method, reference, amount, currency, status, account_id, recorded_by) VALUES (?, 'card', ?, ?, ?, 'pending', ?, ?)`)
    .bind(i.id, reference, Math.ceil(due), i.currency, accountId, by).run()
  return { url: d.data.authorization_url, reference }
}

/** Asks Paystack how a card payment ended, and settles it if paid. */
async function cardVerify(env: Env, p: Payment) {
  const c = await loadConn(env)
  if (!c.card || p.status === 'paid') return
  const r = await provider(`https://api.paystack.co/transaction/verify/${encodeURIComponent(p.reference)}`, { headers: { authorization: `Bearer ${await decrypt(env, c.card.secret)}` } })
  const d = (await r.json().catch(() => ({}))) as { data?: { status?: string; amount?: number; currency?: string; id?: number; gateway_response?: string } }
  const st = d.data?.status
  if (st === 'success' && d.data?.currency === p.currency) await settle(env, p, d.data.id ? String(d.data.id) : null, (d.data.amount ?? 0) / 100)
  else if (st === 'failed' || st === 'abandoned') await env.DB.prepare(`UPDATE payments SET status = 'failed', failure = ?, updated_at = ? WHERE id = ? AND status = 'pending'`).bind(d.data?.gateway_response || st, nowIso(), p.id).run()
}

/** POST /api/pay/card/webhook: Paystack's signed notice. */
export async function cardWebhook(req: Request, env: Env) {
  const c = await loadConn(env)
  const raw = await req.text()
  if (!c.card) return json({ ok: true })
  const sig = req.headers.get('x-paystack-signature') || ''
  if (!sameText(await hmacHex(await decrypt(env, c.card.secret), raw), sig)) return fail('Bad signature', 401)
  const ev = (JSON.parse(raw || '{}') as { event?: string; data?: { reference?: string } })
  if (ev.event === 'charge.success' && ev.data?.reference) {
    const p = await env.DB.prepare('SELECT * FROM payments WHERE reference = ?').bind(ev.data.reference).first<Payment>()
    if (p) await cardVerify(env, p) // the amount is taken from Paystack's own record
  }
  return json({ ok: true })
}

/** A pending payment's latest state (asking the provider if needed). */
async function paymentState(env: Env, reference: string) {
  let p = await env.DB.prepare('SELECT * FROM payments WHERE reference = ?').bind(reference).first<Payment>()
  if (!p) return null
  if (p.status === 'pending') {
    // Provider unreachable: the payment simply stays pending and is asked about again next time.
    if (p.method === 'card') await cardVerify(env, p).catch(() => undefined)
    // M-Pesa: give the callback a moment; after 20 seconds, ask Daraja.
    else if (p.method === 'mpesa' && Date.now() - Date.parse(p.created_at) > 20000) {
      const q = await mpesaQuery(env, p)
      if (q.state === 'paid') await settle(env, p, null, p.amount)
      if (q.state === 'failed') await env.DB.prepare(`UPDATE payments SET status = 'failed', failure = ?, updated_at = ? WHERE id = ? AND status = 'pending'`).bind(q.why ?? 'Not completed', nowIso(), p.id).run()
    }
    p = await env.DB.prepare('SELECT * FROM payments WHERE reference = ?').bind(reference).first<Payment>()
  }
  return p ? { reference: p.reference, status: p.status, method: p.method, amount: p.amount, currency: p.currency, receipt: p.receipt, failure: p.failure, invoice_id: p.invoice_id } : null
}

// ---------- the employer's side: /api/p/client/billing… ----------

/** The employer's plan now, with its monthly price, for working out what carries over to a new plan. */
async function currentPlan(env: Env, companyId: number, t: BillingTerms) {
  const co = await env.DB.prepare('SELECT plan, plan_until FROM companies WHERE id = ?').bind(companyId).first<{ plan: string | null; plan_until: string | null }>()
  return { key: co?.plan ?? null, until: co?.plan_until ?? null, monthly: t.planPrices[co?.plan ?? ''] || 0, today: isoDay() }
}

/** Plans an employer can buy online: those with a monthly price. */
async function buyablePlans(env: Env) {
  const [s, t] = await Promise.all([settings(env), billingTerms(env)])
  return s.employerPlans.filter((p) => (t.planPrices[p.key] ?? 0) > 0).map((p) => ({ key: p.key, name: p.name, monthly: t.planPrices[p.key], seats: p.seats }))
}

export async function clientBilling(req: Request, env: Env, sub: string, a: { id: number; email: string; company_id: number | null; client_role: string; name: string | null }, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  if (!sub.startsWith('/billing') || !a.company_id) return null
  const manager = a.client_role !== 'viewer'
  const who = `${a.name || a.email} (employer)`
  const get = req.method === 'GET'
  if (sub === '/billing' && get) {
    const [rows, methods, plans, t] = await Promise.all([
      env.DB.prepare(`SELECT * FROM invoices WHERE company_id = ? AND status != 'draft' ORDER BY (status = 'open') DESC, id DESC LIMIT 50`).bind(a.company_id).all<Invoice>(),
      payMethods(env), buyablePlans(env), billingTerms(env),
    ])
    const invoices = await Promise.all(rows.results.map((i) => invoiceView(env, i)))
    return json({ ok: true, invoices, methods: { mpesa: methods.mpesa.ready, card: methods.card.ready, test: !!(methods.mpesa as { env?: string }).env?.startsWith('sandbox') || !!(methods.card as { test?: boolean }).test },
      plans, terms: t.terms, currency: t.currency, note: t.note, canPay: manager, current: await currentPlan(env, a.company_id, t) })
  }
  const pdfm = sub.match(/^\/billing\/(\d+)\/pdf$/)
  if (pdfm && get) {
    const i = await invoiceById(env, Number(pdfm[1]))
    if (!i || i.company_id !== a.company_id || i.status === 'draft') return fail('Not found', 404)
    return invoicePdf(env, i)
  }
  if (!manager) return fail('Only managers can pay or change the plan.', 403)
  // Renew or change plan: an invoice for the months chosen, ready to pay.
  if (sub === '/billing/plan' && req.method === 'POST') {
    const b = await body()
    const t = await billingTerms(env)
    const plan = (await buyablePlans(env)).find((p) => p.key === b.plan)
    const months = Number(b.months)
    if (!plan) return fail('Choose a plan.')
    if (!t.terms.includes(months)) return fail('Choose how many months.')
    const open = await env.DB.prepare(`SELECT id FROM invoices WHERE company_id = ? AND kind = 'plan' AND status = 'open' AND plan = ? AND months = ?`).bind(a.company_id, plan.key, months).first<{ id: number }>()
    const inv = open ? await invoiceById(env, open.id) : await createInvoice(env, { company_id: a.company_id, kind: 'plan', plan: plan.key, months, amount: plan.monthly * months, description: `${plan.name} plan, ${months} month${months === 1 ? '' : 's'}`, status: 'open', due_on: isoDay(), by: who })
    if (typeof inv === 'string') return fail(inv)
    return json({ ok: true, invoice: await invoiceView(env, inv!) })
  }
  const m = sub.match(/^\/billing\/(\d+)\/(mpesa|card)$/)
  if (m && req.method === 'POST') {
    const i = await invoiceById(env, Number(m[1]))
    if (!i || i.company_id !== a.company_id || i.status !== 'open') return fail('This invoice can’t be paid now.', 404)
    const b = await body()
    try {
      if (m[2] === 'mpesa') {
        const p = await mpesaPush(env, i, String(b.phone ?? ''), a.id, who)
        return typeof p === 'string' ? fail(p) : json({ ok: true, reference: p.reference, message: 'Check your phone and enter your M-Pesa PIN.' })
      }
      const r = await cardStart(env, i, a.email, a.id, who)
      return typeof r === 'string' ? fail(r) : json({ ok: true, ...r })
    } catch (e) { return fail(e instanceof Error ? e.message : 'The payment couldn’t start.', 502) }
  }
  const st = sub.match(/^\/billing\/payment\/([A-Za-z0-9-]{6,40})$/)
  if (st && get) {
    const p = await paymentState(env, st[1])
    if (!p) return fail('Not found', 404)
    const i = await invoiceById(env, p.invoice_id)
    if (!i || i.company_id !== a.company_id) return fail('Not found', 404)
    return json({ ok: true, payment: p, invoice: await invoiceView(env, i, false) })
  }
  return fail('Not found', 404)
}

// ---------- the team's side: /api/billing… ----------

const asMpesa = (b: Record<string, unknown>) => ({
  env: b.env === 'live' ? 'live' as const : 'sandbox' as const, type: b.type === 'till' ? 'till' as const : 'paybill' as const,
  shortcode: clean(b.shortcode, 12).replace(/\D/g, ''), till: clean(b.till, 12).replace(/\D/g, ''),
  key: clean(b.key, 200), secret: clean(b.secret, 200), passkey: clean(b.passkey, 200),
})

export async function billingRoute(req: Request, env: Env, path: string, me: User): Promise<Response> {
  if (!can(me, 'billing.manage')) return fail('You don’t have access to billing.', 403)
  const get = req.method === 'GET'
  const body = async () => (await req.json().catch(() => ({}))) as Record<string, unknown>
  const admin = me.role === 'admin'

  // Summary: collected, owed and overdue, month by month, and placements not yet invoiced.
  if (path === '/api/billing' && get) {
    const url = new URL(req.url)
    const status = url.searchParams.get('status') || ''
    const company = Number(url.searchParams.get('company')) || 0
    const where = [status === 'overdue' ? `status = 'open' AND due_on < '${isoDay()}'` : status ? 'status = ?' : '1=1', company ? 'company_id = ?' : '1=1'].join(' AND ')
    const binds = [...(status && status !== 'overdue' ? [status] : []), ...(company ? [company] : [])]
    const [rows, paidRows, owed, hired, companies, t, methods] = await Promise.all([
      env.DB.prepare(`SELECT * FROM invoices WHERE ${where} ORDER BY id DESC LIMIT 200`).bind(...binds).all<Invoice>(),
      env.DB.prepare(`SELECT amount, paid_at, method FROM payments WHERE status = 'paid' AND paid_at >= ?`).bind(`${Number(isoDay().slice(0, 4)) - 1}-01-01`).all<{ amount: number; paid_at: string; method: string }>(),
      env.DB.prepare(`SELECT i.id, i.amount, i.due_on, i.amount - COALESCE((SELECT SUM(amount) FROM payments p WHERE p.invoice_id = i.id AND p.status = 'paid'), 0) AS left FROM invoices i WHERE i.status = 'open'`).all<{ id: number; amount: number; due_on: string | null; left: number }>(),
      // Hired candidates on an employer's vacancy, with no invoice yet.
      env.DB.prepare(`SELECT e.id, e.ref, c.name, j.title, j.client_company_id AS company_id, co.name AS company, e.updated_at,
          (SELECT o.salary FROM offers o WHERE o.enquiry_id = e.id ORDER BY o.id DESC LIMIT 1) AS salary,
          (SELECT o.salary_period FROM offers o WHERE o.enquiry_id = e.id ORDER BY o.id DESC LIMIT 1) AS period,
          j.salary_min AS job_min, j.salary_max AS job_max, j.salary_period AS job_period
        FROM enquiries e JOIN contacts c ON c.id = e.contact_id JOIN jobs j ON j.id = e.job_id JOIN companies co ON co.id = j.client_company_id
        WHERE e.form = 'cv' AND e.status = 'won' AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.enquiry_id = e.id AND i.status != 'void')
        ORDER BY e.updated_at DESC LIMIT 50`).all<{ id: number; ref: string; name: string; title: string; company_id: number; company: string; updated_at: string; salary: number | null; period: string | null; job_min: number | null; job_max: number | null; job_period: string | null }>(),
      env.DB.prepare('SELECT id, name FROM companies ORDER BY name COLLATE NOCASE').all<{ id: number; name: string }>(),
      billingTerms(env), payMethods(env),
    ])
    const month = isoDay().slice(0, 7), year = isoDay().slice(0, 4)
    const sum = (f: (x: { amount: number; paid_at: string }) => boolean) => paidRows.results.filter(f).reduce((n, x) => n + x.amount, 0)
    const months = Array.from({ length: 12 }, (_, k) => { const d = new Date(`${month}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - (11 - k)); return d.toISOString().slice(0, 7) })
    return json({
      ok: true,
      invoices: await Promise.all(rows.results.map((i) => invoiceView(env, i, false))),
      totals: {
        month: sum((x) => x.paid_at.slice(0, 7) === month), year: sum((x) => x.paid_at.slice(0, 4) === year),
        owed: owed.results.reduce((n, x) => n + Math.max(0, x.left), 0),
        overdue: owed.results.filter((x) => x.due_on && x.due_on < isoDay()).reduce((n, x) => n + Math.max(0, x.left), 0),
        overdueCount: owed.results.filter((x) => x.due_on && x.due_on < isoDay()).length,
      },
      months: months.map((m) => ({ month: m, collected: sum((x) => x.paid_at.slice(0, 7) === m) })),
      byMethod: ['mpesa', 'card', 'manual'].map((k) => ({ method: k, amount: paidRows.results.filter((x) => x.method === k && x.paid_at.slice(0, 4) === year).reduce((n, x) => n + x.amount, 0) })),
      toInvoice: hired.results.map((x) => { const f = placementFee(t, x); return { ...x, suggested: f.fee, basis: f.basis } }),
      companies: companies.results, terms: t, methods, canSetUp: admin,
      plans: (await settings(env)).employerPlans.map((p) => ({ key: p.key, name: p.name })),
    })
  }
  if (path === '/api/billing/invoices' && req.method === 'POST') {
    const b = await body()
    const kind = b.kind === 'plan' || b.kind === 'placement' ? b.kind : 'other'
    const inv = await createInvoice(env, {
      company_id: Number(b.company_id), kind, description: String(b.description ?? ''), amount: Number(b.amount),
      plan: kind === 'plan' ? clean(b.plan, 40) : null, months: kind === 'plan' ? Math.max(1, Math.min(36, Number(b.months) || 1)) : null,
      enquiry_id: kind === 'placement' ? Number(b.enquiry_id) || null : null, status: b.send === true ? 'open' : 'draft', due_on: clean(b.due_on, 10), note: String(b.note ?? ''), by: me.name,
    })
    if (typeof inv === 'string') return fail(inv)
    const emailed = inv.status === 'open' ? await emailInvoice(env, inv) : 0
    return json({ ok: true, invoice: await invoiceView(env, inv), emailed })
  }
  // A refund: Paystack card payments are refunded through Paystack; M-Pesa and bank are recorded here
  // once the money has been sent back.
  const rf = path.match(/^\/api\/billing\/payments\/(\d+)\/refund$/)
  if (rf && req.method === 'POST') {
    const p = await env.DB.prepare('SELECT * FROM payments WHERE id = ?').bind(Number(rf[1])).first<Payment>()
    if (!p || p.status !== 'paid' || p.amount <= 0) return fail('Only a received payment can be refunded.', 404)
    const i = await invoiceById(env, p.invoice_id)
    if (!i) return fail('Not found', 404)
    const back = (await env.DB.prepare(`SELECT COALESCE(-SUM(amount), 0) AS n FROM payments WHERE refund_of = ? AND status = 'paid'`).bind(p.id).first<{ n: number }>())?.n ?? 0
    const b = await body()
    const amount = Math.round(Number(b.amount))
    if (!(amount >= 1) || amount > p.amount - back) return fail(`Enter an amount up to ${money(p.amount - back, p.currency)}.`)
    const reason = clean(b.reason, 300)
    if (!reason) return fail('Say why it is refunded.')
    let receipt = clean(b.receipt, 60) || null
    if (p.method === 'card') {
      const c = await loadConn(env)
      if (!c.card) return fail('Card payments aren’t connected, so Paystack can’t refund this.')
      const r = await provider('https://api.paystack.co/refund', { method: 'POST', headers: { authorization: `Bearer ${await decrypt(env, c.card.secret)}`, 'content-type': 'application/json' }, body: JSON.stringify({ transaction: p.reference, amount: amount * 100, merchant_note: reason.slice(0, 200) }) })
      const d = (await r.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: { id?: number } }
      if (!r.ok || !d.status) return fail(`Paystack couldn’t refund it${d.message ? `: ${d.message}` : ''}.`, 502)
      receipt = d.data?.id ? `Paystack refund ${d.data.id}` : receipt
    } else if (!receipt) return fail(p.method === 'mpesa' ? 'Send the money back from your M-Pesa business account first, then enter its transaction code.' : 'Enter the bank reference of the money sent back.')
    const reference = `RF-${p.id}-${randomHex(4)}`
    await env.DB.prepare(`INSERT INTO payments (invoice_id, method, reference, receipt, amount, currency, status, refund_of, note, recorded_by, paid_at) VALUES (?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?, ?)`)
      .bind(i.id, p.method, reference, receipt, -amount, p.currency, p.id, reason, me.name, nowIso()).run()
    const net = await paidSoFar(env, i.id)
    if (net <= 0 && i.status === 'paid') await env.DB.prepare(`UPDATE invoices SET status = 'refunded', updated_at = ? WHERE id = ?`).bind(nowIso(), i.id).run()
    await logActivity(env, me.name, 'refunded', 'company', i.company_id, `Refunded ${money(amount, p.currency)} of ${i.number}: ${reason}`, { category: 'settings' })
    const to = (await env.DB.prepare(`SELECT email FROM portal_accounts WHERE kind = 'client' AND company_id = ? AND client_role != 'viewer' AND status = 'active'`).bind(i.company_id).all<{ email: string }>()).results.map((r) => r.email)
    if (to.length) {
      const s = await settings(env)
      await sendMail(env, { to, subject: `Refund: ${money(amount, p.currency)} for invoice ${i.number}`, text: `Hello,\n\nWe have refunded ${money(amount, p.currency)} of your payment for invoice ${i.number} (${i.description})${receipt ? `, reference ${receipt}` : ''}.\nReason: ${reason}\n\n${p.method === 'card' ? 'Card refunds usually reach your account within 5 to 10 working days.\n\n' : ''}${s.senderName}` }).catch(() => null)
    }
    return json({ ok: true, invoice: await invoiceView(env, (await invoiceById(env, i.id))!) })
  }

  const one = path.match(/^\/api\/billing\/invoices\/(\d+)(?:\/(send|void|record|check|pdf))?$/)
  if (one) {
    const i = await invoiceById(env, Number(one[1]))
    if (!i) return fail('Not found', 404)
    if (one[2] === 'pdf' && get) return invoicePdf(env, i)
    if (!one[2] && get) return json({ ok: true, invoice: await invoiceView(env, i) })
    if (one[2] === 'send' && req.method === 'POST') {
      if (i.status === 'paid' || i.status === 'void' || i.status === 'refunded') return fail('This invoice is closed.')
      await env.DB.prepare(`UPDATE invoices SET status = 'open', sent_at = ?, updated_at = ? WHERE id = ?`).bind(nowIso(), nowIso(), i.id).run()
      const emailed = await emailInvoice(env, (await invoiceById(env, i.id))!)
      await logActivity(env, me.name, 'sent', 'company', i.company_id, `Sent invoice ${i.number}${emailed ? ` to ${emailed} manager${emailed === 1 ? '' : 's'}` : ''}`, { category: 'settings' })
      return json({ ok: true, emailed, invoice: await invoiceView(env, (await invoiceById(env, i.id))!) })
    }
    if (one[2] === 'void' && req.method === 'POST') {
      if (i.status === 'paid') return fail('A paid invoice can’t be cancelled.')
      if (await paidSoFar(env, i.id)) return fail('Part of this invoice is paid. Record a refund with your provider first.')
      const reason = clean((await body()).reason, 200)
      await env.DB.prepare(`UPDATE invoices SET status = 'void', voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).bind(nowIso(), reason || null, nowIso(), i.id).run()
      await logActivity(env, me.name, 'cancelled', 'company', i.company_id, `Cancelled invoice ${i.number}${reason ? `: ${reason}` : ''}`, { category: 'settings' })
      return json({ ok: true })
    }
    // A bank transfer or cheque, recorded by hand.
    if (one[2] === 'record' && req.method === 'POST') {
      if (i.status !== 'open') return fail('Send the invoice first.')
      const b = await body()
      const amount = Math.round(Number(b.amount))
      if (!(amount >= 1)) return fail('Enter the amount received.')
      const receipt = clean(b.receipt, 60)
      if (!receipt) return fail('Enter the bank or cheque reference.')
      const reference = `MN-${i.id}-${randomHex(4)}`
      await env.DB.prepare(`INSERT INTO payments (invoice_id, method, reference, amount, currency, status, recorded_by) VALUES (?, 'manual', ?, ?, ?, 'pending', ?)`).bind(i.id, reference, amount, i.currency, me.name).run()
      await settle(env, (await env.DB.prepare('SELECT * FROM payments WHERE reference = ?').bind(reference).first<Payment>())!, receipt, amount)
      return json({ ok: true, invoice: await invoiceView(env, (await invoiceById(env, i.id))!) })
    }
    // Asks the providers about payments still waiting on this invoice.
    if (one[2] === 'check' && req.method === 'POST') {
      const waiting = (await env.DB.prepare(`SELECT reference FROM payments WHERE invoice_id = ? AND status = 'pending'`).bind(i.id).all<{ reference: string }>()).results
      await Promise.all(waiting.map((w) => paymentState(env, w.reference)))
      return json({ ok: true, invoice: await invoiceView(env, (await invoiceById(env, i.id))!) })
    }
  }

  // ---- set-up: admins only ----
  if (path === '/api/billing/terms' && req.method === 'PUT') {
    if (!admin) return fail('Only an admin can change payment settings.', 403)
    const b = await body()
    const t = await billingTerms(env)
    const prices = (b.planPrices && typeof b.planPrices === 'object' ? b.planPrices : {}) as Record<string, unknown>
    const next: BillingTerms = {
      currency: /^[A-Z]{3}$/.test(String(b.currency ?? '')) ? String(b.currency) : t.currency,
      planPrices: Object.fromEntries(Object.entries(prices).map(([k, v]) => [clean(k, 40), Math.max(0, Math.round(Number(v) || 0))]).filter(([k]) => k)),
      terms: (Array.isArray(b.terms) ? b.terms : t.terms).map(Number).filter((n) => [1, 3, 6, 12, 24].includes(n)).sort((x, y) => x - y),
      placementFee: { kind: (b.placementFee as { kind?: string })?.kind === 'fixed' ? 'fixed' : 'percent', value: Math.max(0, Number((b.placementFee as { value?: unknown })?.value) || 0) },
      placementMin: Math.max(0, Math.round(Number(b.placementMin) || 0)),
      dueDays: Math.max(0, Math.min(90, Math.round(Number(b.dueDays) || 0))),
      reminders: b.reminders !== false,
      vatPercent: Math.max(0, Math.min(30, Number(b.vatPercent) || 0)),
      prefix: clean(b.prefix, 8).replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'INV',
      note: clean(b.note, 1000, true),
    }
    if (!next.terms.length) next.terms = [1]
    await putKey(env, 'billingTerms', next, me.name)
    await logActivity(env, me.name, 'updated', 'settings', 'billing', 'Changed payment settings (prices, fees, terms)', { category: 'settings' })
    return json({ ok: true, terms: next })
  }
  const conn = path.match(/^\/api\/billing\/(mpesa|card)$/)
  if (conn && (req.method === 'PUT' || req.method === 'DELETE')) {
    if (!admin) return fail('Only an admin can connect payment providers.', 403)
    const c = await loadConn(env)
    if (req.method === 'DELETE') { delete c[conn[1] as 'mpesa' | 'card']; await putKey(env, 'paymentConnection', c, me.name); await logActivity(env, me.name, 'disconnected', 'settings', conn[1], `Disconnected ${conn[1] === 'mpesa' ? 'M-Pesa' : 'card payments'}`, { category: 'security' }); return json({ ok: true, methods: await payMethods(env) }) }
    const b = await body()
    if (conn[1] === 'mpesa') {
      const x = asMpesa(b)
      const old = c.mpesa
      if (!/^\d{5,7}$/.test(x.shortcode)) return fail('Enter the paybill or store number (5 to 7 digits).')
      if (x.type === 'till' && !/^\d{5,8}$/.test(x.till)) return fail('Enter the till number.')
      if (!old && (!x.key || !x.secret || !x.passkey)) return fail('Enter the consumer key, consumer secret and passkey from the Daraja portal.')
      const m: Mpesa = { env: x.env, type: x.type, shortcode: x.shortcode, till: x.till, by: me.name, at: nowIso(),
        key: x.key ? await encrypt(env, x.key) : old!.key, secret: x.secret ? await encrypt(env, x.secret) : old!.secret, passkey: x.passkey ? await encrypt(env, x.passkey) : old!.passkey }
      try { await darajaToken(env, m) } catch (e) { return fail(e instanceof Error ? e.message : 'M-Pesa refused the keys.') }
      c.mpesa = m
    } else {
      const pub = clean(b.publicKey, 120), sec = clean(b.secret, 200)
      if (!/^pk_(test|live)_/.test(pub)) return fail('Enter the Paystack public key (pk_test_… or pk_live_…).')
      if (!sec && !c.card) return fail('Enter the Paystack secret key (sk_test_… or sk_live_…).')
      if (sec && !/^sk_(test|live)_/.test(sec)) return fail('The secret key starts with sk_test_ or sk_live_.')
      if (sec && pub.slice(3, 7) !== sec.slice(3, 7)) return fail('Use a test public key with a test secret key, or live with live.')
      if (sec) {
        const r = await provider('https://api.paystack.co/balance', { headers: { authorization: `Bearer ${sec}` } }).catch(() => null)
        if (!r || r.status === 401) return fail('Paystack refused the secret key.')
      }
      c.card = { publicKey: pub, secret: sec ? await encrypt(env, sec) : c.card!.secret, by: me.name, at: nowIso() }
    }
    await putKey(env, 'paymentConnection', c, me.name)
    await logActivity(env, me.name, 'connected', 'settings', conn[1], `Connected ${conn[1] === 'mpesa' ? 'M-Pesa' : 'card payments (Paystack)'}`, { category: 'security' })
    return json({ ok: true, methods: await payMethods(env) })
  }
  return fail('Not found', 404)
}

/** Money for the Overview: collected each month (for the months given) and what is owed. */
export async function revenueByMonth(env: Env, months: string[]) {
  if (!months.length) return { collected: {} as Record<string, number>, owed: 0, currency: (await billingTerms(env)).currency }
  const [rows, owed, t] = await Promise.all([
    env.DB.prepare(`SELECT substr(paid_at, 1, 7) AS m, SUM(amount) AS n FROM payments WHERE status = 'paid' AND paid_at >= ? GROUP BY m`).bind(`${months[0]}-01`).all<{ m: string; n: number }>().catch(() => ({ results: [] as { m: string; n: number }[] })),
    env.DB.prepare(`SELECT COALESCE(SUM(i.amount - COALESCE((SELECT SUM(amount) FROM payments p WHERE p.invoice_id = i.id AND p.status = 'paid'), 0)), 0) AS n FROM invoices i WHERE i.status = 'open'`).first<{ n: number }>().catch(() => null),
    billingTerms(env),
  ])
  return { collected: Object.fromEntries(rows.results.map((r) => [r.m, r.n])), owed: owed?.n ?? 0, currency: t.currency }
}
