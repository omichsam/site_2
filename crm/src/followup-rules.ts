// The follow-up agent's settings, its hours and what it is told.
// This file imports nothing, so the unit tests can run it as it is (tests/followup-rules.test.mjs).

export interface FollowUpConfig {
  on: boolean
  /** The hour it starts, in Nairobi. */
  at: number
  /** How long a candidate must have been waiting, in hours. */
  waitHours: number
  /** The most emails it looks at in a day. */
  perDay: number
  weekends: boolean
}
export const AT = [5, 6, 7, 8, 9, 10, 11]
export const WAIT = [2, 12, 24, 48]
export const PER_DAY = [5, 10, 20, 50]
export const FOLLOWUP_DEFAULTS: FollowUpConfig = { on: false, at: 7, waitHours: 12, perDay: 20, weekends: false }
/** Older emails are left alone: after a month, a sudden answer needs a person's judgement. */
export const OLDEST_DAYS = 30
/** It works for this many hours from its start, a few emails a minute, then waits for the next day. */
const HOURS = 3

const pick = (v: unknown, from: number[], or: number) => (from.includes(Number(v)) ? Number(v) : or)
/** Saved or sent settings, with anything missing or wrong taken from `base`. */
export function readFollowUp(v: unknown, base = FOLLOWUP_DEFAULTS): FollowUpConfig {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const bool = (x: unknown, or: boolean) => (typeof x === 'boolean' ? x : or)
  return { on: bool(o.on, base.on), at: pick(o.at, AT, base.at), waitHours: pick(o.waitHours, WAIT, base.waitHours), perDay: pick(o.perDay, PER_DAY, base.perDay), weekends: bool(o.weekends, base.weekends) }
}

const nairobi = (now: number) => new Date(now + 3 * 3600e3)
/** The day in Nairobi, YYYY-MM-DD. */
export const dayOf = (now: number) => nairobi(now).toISOString().slice(0, 10)
/** Midnight in Nairobi, as it is stored in the database. */
export const dayStart = (now: number) => new Date(Date.parse(`${dayOf(now)}T00:00:00Z`) - 3 * 3600e3).toISOString()
/** Is it time for the morning round? */
export function isTime(c: FollowUpConfig, now: number) {
  const d = nairobi(now), hour = d.getUTCHours(), day = d.getUTCDay()
  return c.on && hour >= c.at && hour < c.at + HOURS && (c.weekends || (day !== 0 && day !== 6))
}

/** Added to the usual instructions for a draft (reply-rules.ts): here nobody has looked at the email yet. */
export const AGENT_SYSTEM = `

Nobody has read this candidate's latest email yet. First decide how to handle it, in "handle":
- "reply": a short, safe answer can be written from the facts you were given. Write it in "reply".
- "person": a person must write or decide this one. Leave "reply" empty. Choose this when the candidate complains, is upset or mentions legal action; asks why they were not chosen or for feedback; negotiates pay or an offer; asks for an adjustment, shares health or other sensitive details; asks for their information to be deleted or corrected; withdraws; wants to change or cancel an interview; or when most of the answer would be gaps.
- "nothing": the email needs no answer, such as a simple thank you or an automatic out-of-office message. Leave "reply" empty.
When unsure, choose "person". Say why in "why" in at most 15 words, without repeating health or other sensitive details.`

/** Which pile an answer goes in. A reply without text is left to a person. */
export function sortAnswer(d: { handle: string; why: string; reply: string }) {
  const why = String(d.why ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
  if (d.handle === 'nothing') return { kind: 'nothing' as const, why: why || 'It doesn’t seem to need an answer.' }
  if (d.handle === 'reply' && d.reply.trim()) return { kind: 'reply' as const, why: '' }
  return { kind: 'person' as const, why: why || 'The agent couldn’t write a safe answer.' }
}
