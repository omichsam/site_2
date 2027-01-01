// The team's rules for the employer portal: what employers may use, and how far.
//
// Two layers. The standard (settings key employerPortal) is for every employer; a company can have
// its own value for any rule (companies.portal_policy), which wins over the standard. RULES lists every
// rule once, for the control centre and for checking what is saved. This file imports nothing, so the
// unit tests can run it as it is (tests/employer-rules.test.mjs).

export const AI_TASKS = ['screen', 'reply', 'schedule', 'chase', 'brief'] as const
export const AI_MODES = ['off', 'suggest', 'approve', 'auto'] as const
export const PHONE_EVENTS = ['shared', 'booking', 'reply', 'offer'] as const
export type AiTask = (typeof AI_TASKS)[number]
export type AiMode = (typeof AI_MODES)[number]
type PhoneEvent = (typeof PHONE_EVENTS)[number]

/**
 * The team's rules for the employer portal. Employers choose their own settings inside these:
 * an AI task's mode up to the most allowed, their own tone and quiet hours when allowed, and so on.
 */
export interface EmployerPortal {
  ai: { on: boolean; readAdverts: boolean; tasks: Record<AiTask, AiMode>; approveEmails: boolean; dailyLimit: number; tone: 'warm' | 'formal' | 'brief'; ownTone: boolean }
  messages: { on: boolean }
  phone: { on: boolean; whatsapp: boolean; sms: boolean; events: Record<PhoneEvent, boolean> }
  quiet: { on: boolean; from: string; to: string; weekends: boolean; ownHours: boolean }
  summary: { on: boolean; freq: 'instant' | 'daily' | 'weekly'; at: string }
  previews: { careers: boolean; scorecards: boolean; offers: boolean; integrations: boolean }
}

const EP_DEFAULTS: EmployerPortal = {
  ai: { on: true, readAdverts: true, tasks: { screen: 'approve', reply: 'approve', schedule: 'approve', chase: 'approve', brief: 'auto' }, approveEmails: true, dailyLimit: 50, tone: 'warm', ownTone: true },
  messages: { on: true },
  phone: { on: false, whatsapp: true, sms: true, events: { shared: true, booking: true, reply: true, offer: true } },
  quiet: { on: false, from: '19:00', to: '07:00', weekends: true, ownHours: true },
  summary: { on: true, freq: 'instant', at: '08:00' },
  previews: { careers: true, scorecards: true, offers: true, integrations: true },
}
export const AI_LIMITS = [20, 50, 100, 250]

/** The employer portal rules, every value checked and filled in from the defaults. */
export function employerPolicy(raw: unknown): EmployerPortal {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, unknown>>
  const d = EP_DEFAULTS
  const bool = (x: unknown, def: boolean) => (typeof x === 'boolean' ? x : def)
  const one = <T extends string>(x: unknown, list: readonly T[], def: T): T => (list.includes(x as T) ? (x as T) : def)
  const time = (x: unknown, def: string) => (typeof x === 'string' && /^([01]\d|2[0-3]):00$/.test(x) ? x : def)
  const ai = v.ai ?? {}, ph = v.phone ?? {}, q = v.quiet ?? {}, sm = v.summary ?? {}, pv = v.previews ?? {}
  const tasks = (ai.tasks ?? {}) as Record<string, unknown>
  const events = (ph.events ?? {}) as Record<string, unknown>
  return {
    ai: {
      on: bool(ai.on, d.ai.on), readAdverts: bool(ai.readAdverts, d.ai.readAdverts),
      tasks: Object.fromEntries(AI_TASKS.map((k) => [k, one(tasks[k], AI_MODES, d.ai.tasks[k])])) as Record<AiTask, AiMode>,
      approveEmails: bool(ai.approveEmails, d.ai.approveEmails), dailyLimit: AI_LIMITS.includes(Number(ai.dailyLimit)) ? Number(ai.dailyLimit) : d.ai.dailyLimit,
      tone: one(ai.tone, ['warm', 'formal', 'brief'] as const, d.ai.tone), ownTone: bool(ai.ownTone, d.ai.ownTone),
    },
    messages: { on: bool(v.messages?.on, d.messages.on) },
    phone: { on: bool(ph.on, d.phone.on), whatsapp: bool(ph.whatsapp, d.phone.whatsapp), sms: bool(ph.sms, d.phone.sms),
      events: Object.fromEntries(PHONE_EVENTS.map((k) => [k, bool(events[k], d.phone.events[k])])) as Record<PhoneEvent, boolean> },
    quiet: { on: bool(q.on, d.quiet.on), from: time(q.from, d.quiet.from), to: time(q.to, d.quiet.to), weekends: bool(q.weekends, d.quiet.weekends), ownHours: bool(q.ownHours, d.quiet.ownHours) },
    summary: { on: bool(sm.on, d.summary.on), freq: one(sm.freq, ['instant', 'daily', 'weekly'] as const, d.summary.freq), at: time(sm.at, d.summary.at) },
    previews: { careers: bool(pv.careers, d.previews.careers), scorecards: bool(pv.scorecards, d.previews.scorecards), offers: bool(pv.offers, d.previews.offers), integrations: bool(pv.integrations, d.previews.integrations) },
  }
}

// ---------- the rules, one by one ----------

type RuleValue = boolean | string | number
export interface Rule {
  /** Its place in EmployerPortal, such as "ai.tasks.screen". */
  key: string
  /** The section of the employer's Settings it belongs to. */
  section: 'email' | 'notifications' | 'careers' | 'scorecards' | 'offers' | 'ai' | 'integrations'
  label: string
  hint?: string
  /** The choices, for a rule that isn't on or off. */
  options?: [RuleValue, string][]
  /** False: saved, but nothing in the portal acts on it yet. Change it when the feature is built. */
  works: boolean
}
const HOURS: [string, string][] = [...Array(24)].map((_, i) => { const t = `${String(i).padStart(2, '0')}:00`; return [t, t] })
const MODE_NAMES: [AiMode, string][] = [['off', 'Off'], ['suggest', 'Suggest only'], ['approve', 'Act with their OK'], ['auto', 'Act on its own']]
const task = (k: AiTask, label: string, hint = 'The furthest they may let the assistant go.', works = false): Rule => ({ key: `ai.tasks.${k}`, section: 'ai', label, hint, options: MODE_NAMES, works })
const event = (k: PhoneEvent, label: string): Rule => ({ key: `phone.events.${k}`, section: 'notifications', label: `Phone alert: ${label}`, works: false })
const preview = (k: keyof EmployerPortal['previews'], label: string): Rule => ({ key: `previews.${k}`, section: k, label: `Show “${label}”`, hint: 'A preview: they can look around, but nothing is saved there. Off removes it from their Settings.', works: true })

export const RULES: Rule[] = [
  { key: 'messages.on', section: 'email', label: 'Message candidates', hint: 'From a candidate’s page; sent from our address with their name. Their plan must include messaging too.', works: true },
  { key: 'summary.on', section: 'notifications', label: 'Daily or weekly summary', hint: 'Each person may choose one email with everything new, instead of one per alert. Off: everyone gets each alert as it happens.', works: true },
  { key: 'summary.freq', section: 'notifications', label: 'How they get alerts to start with', hint: 'For people who haven’t chosen for themselves.', options: [['instant', 'Each alert as it happens'], ['daily', 'Once a day'], ['weekly', 'Once a week']], works: true },
  { key: 'summary.at', section: 'notifications', label: 'Summary: sent at', hint: 'Nairobi time; a weekly summary goes out on Mondays. For people who haven’t chosen for themselves.', options: HOURS.slice(5, 20), works: true },
  { key: 'phone.on', section: 'notifications', label: 'WhatsApp and SMS alerts', works: false },
  { key: 'phone.whatsapp', section: 'notifications', label: 'Phone alerts by WhatsApp', works: false },
  { key: 'phone.sms', section: 'notifications', label: 'Phone alerts by SMS', works: false },
  event('shared', 'a candidate shared with them'), event('booking', 'an interview booked'), event('reply', 'a candidate’s reply'), event('offer', 'an offer accepted or declined'),
  { key: 'quiet.on', section: 'notifications', label: 'Quiet hours to start with', hint: 'Alert emails wait until quiet hours end. For people who haven’t set their own.', works: true },
  { key: 'quiet.from', section: 'notifications', label: 'Quiet hours: from', options: HOURS, works: true },
  { key: 'quiet.to', section: 'notifications', label: 'Quiet hours: until', options: HOURS, works: true },
  { key: 'quiet.weekends', section: 'notifications', label: 'Quiet hours: weekends too', works: true },
  { key: 'quiet.ownHours', section: 'notifications', label: 'They can set their own quiet hours', hint: 'Off: everyone keeps the hours set here.', works: true },
  preview('careers', 'Careers page'), preview('scorecards', 'Scorecards'), preview('offers', 'Offer letters'),
  { key: 'ai.on', section: 'ai', label: 'AI for this employer', hint: 'Off: adverts aren’t read with AI, replies aren’t drafted, and the assistant’s preview leaves their Settings.', works: true },
  { key: 'ai.readAdverts', section: 'ai', label: 'Read job adverts', hint: 'Fills the vacancy form from a pasted advert, Word file or PDF.', works: true },
  task('screen', 'Assistant: screen new applicants'), task('reply', 'Draft replies to candidates', 'Off: no AI drafts. Any other choice: they can ask for a draft in a candidate’s Messages, and always check and send it themselves. Needs a service for it in Settings → AI services.', true), task('schedule', 'Assistant: arrange interviews'),
  task('chase', 'Assistant: follow up'), task('brief', 'Assistant: weekly hiring brief'),
  { key: 'ai.approveEmails', section: 'ai', label: 'Assistant: always ask before emailing candidates', works: false },
  { key: 'ai.dailyLimit', section: 'ai', label: 'Most AI drafts a day', hint: 'For the whole company.', options: AI_LIMITS.map((n) => [n, String(n)]), works: true },
  { key: 'ai.tone', section: 'ai', label: 'Tone of AI drafts', options: [['warm', 'Warm'], ['formal', 'Formal'], ['brief', 'Brief']], works: true },
  { key: 'ai.ownTone', section: 'ai', label: 'They can choose their own tone', hint: 'Off: drafts always use the tone above.', works: true },
  preview('integrations', 'Integrations'),
]

/** A company's own value for a rule: what, who set it and when. */
export interface OwnRule { v: RuleValue; by: string; at: string }

/** Is this a value the rule can have? */
export const ruleAccepts = (r: Rule, v: unknown): v is RuleValue => (r.options ? r.options.some(([x]) => x === v) : typeof v === 'boolean')
/** A value in words: "On", "Once a day". */
export const ruleWords = (r: Rule, v: RuleValue) => (r.options ? r.options.find(([x]) => x === v)?.[1] ?? String(v) : v ? 'On' : 'Off')

/** The company's own values, from its portal_policy; rules that no longer exist and values no longer offered are left out. */
export function ownRules(text: string | null | undefined): Record<string, OwnRule> {
  let raw: Record<string, Partial<OwnRule> | null> = {}
  try { const v = JSON.parse(text || '{}'); if (v && typeof v === 'object') raw = v } catch { /* nothing usable: the standard */ }
  const out: Record<string, OwnRule> = {}
  for (const r of RULES) {
    const o = raw[r.key]
    if (o && ruleAccepts(r, o.v)) out[r.key] = { v: o.v, by: String(o.by ?? ''), at: String(o.at ?? '') }
  }
  return out
}

export function ruleValue(p: EmployerPortal, key: string): RuleValue {
  return key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], p) as RuleValue
}

/** The rules for one company: the standard, with its own values on top. */
export function companyPolicy(standard: unknown, own: string | null | undefined): EmployerPortal {
  const p = employerPolicy(standard)
  for (const [key, o] of Object.entries(ownRules(own))) {
    const path = key.split('.'), last = path.pop()!
    const at = path.reduce<Record<string, unknown>>((x, k) => x[k] as Record<string, unknown>, p as unknown as Record<string, unknown>)
    at[last] = o.v
  }
  return p
}

/**
 * The parts of the employer's Settings these rules switch off: "ai", or a tab as "notifications/phone".
 * They leave the menu, so nobody opens a page only to read that it is switched off.
 */
export function hiddenSettings(p: EmployerPortal): string[] {
  const tabs = [
    !p.summary.on && 'notifications/summary',
    (!p.phone.on || (!p.phone.whatsapp && !p.phone.sms)) && 'notifications/phone',
    // Hours the team set for everyone still show, so people know why an alert came later.
    !p.quiet.ownHours && !p.quiet.on && 'notifications/quiet',
  ].filter((x): x is string => !!x)
  return [...tabs, ...(tabs.length === 3 ? ['notifications'] : []), ...(p.ai.on ? [] : ['ai']),
    ...(['careers', 'scorecards', 'offers', 'integrations'] as const).filter((k) => !p.previews[k])]
}
