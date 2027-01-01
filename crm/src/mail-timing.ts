// When an employer's alert emails go out: as they happen, in a daily or weekly summary, and never in
// their quiet hours. Times are whole hours in Nairobi (UTC+3, no summer time). This file imports nothing,
// so the unit tests can run it as it is (tests/mail-timing.test.mjs).

export const FREQS = ['instant', 'daily', 'weekly'] as const
export type Freq = (typeof FREQS)[number]
export interface Quiet { on: boolean; from: string; to: string; weekends: boolean }
export interface Timing { freq: Freq; at: string; /** Interviews coming up, listed in the summary. */ interviews: boolean; quiet: Quiet }
/** What a person chose, kept in their prefs. Nothing chosen: what the team set as the start. */
export interface TimingPrefs { summary?: { freq: Freq; at: string; interviews: boolean }; quiet?: Quiet }
/** The team's rules this needs (EmployerPortal in employer-rules.ts). */
interface Rules { summary: { on: boolean; freq: Freq; at: string }; quiet: Quiet & { ownHours: boolean } }

/** The hours a summary can go out. */
export const SUMMARY_HOURS = [...Array(15)].map((_, i) => `${String(i + 5).padStart(2, '0')}:00`)
const HOUR = 3600e3
const hourOf = (t: string) => Number(t.slice(0, 2))
/** The same moment with Nairobi's day and hour in the UTC fields. */
const nairobi = (d: Date) => new Date(d.getTime() + 3 * HOUR)

/** One person's timing: their own choices, where the team allows them, on top of what the team set. */
export function timingFor(p: Rules, mine: TimingPrefs): Timing {
  const sum = p.summary.on ? mine.summary ?? { freq: p.summary.freq, at: p.summary.at, interviews: true } : { freq: 'instant' as const, at: p.summary.at, interviews: false }
  const q = (p.quiet.ownHours && mine.quiet) || p.quiet
  return { freq: sum.freq, at: sum.at, interviews: sum.interviews, quiet: { on: q.on, from: q.from, to: q.to, weekends: q.weekends } }
}

export function isQuiet(q: Quiet, when: Date) {
  if (!q.on) return false
  const d = nairobi(when), h = d.getUTCHours(), from = hourOf(q.from), to = hourOf(q.to)
  if (q.weekends && (d.getUTCDay() === 0 || d.getUTCDay() === 6)) return true
  return from < to ? h >= from && h < to : from > to ? h >= from || h < to : false
}

/** When something that happened at `since` is sent: that same moment, or later. */
export function sendAt(t: Timing, since: Date): Date {
  let at = since
  if (t.freq !== 'instant') {
    const d = nairobi(since)
    d.setUTCHours(hourOf(t.at), 0, 0, 0)
    while (d.getTime() - 3 * HOUR <= since.getTime() || (t.freq === 'weekly' && d.getUTCDay() !== 1)) d.setUTCDate(d.getUTCDate() + 1)
    at = new Date(d.getTime() - 3 * HOUR)
  }
  // Quiet hours start and end on the hour: step to the first hour that isn't quiet.
  for (let i = 0; i < 24 * 8 && isQuiet(t.quiet, at); i++) at = new Date((Math.floor(at.getTime() / HOUR) + 1) * HOUR)
  return at
}

/** Checks what someone saved for their summary or quiet hours. Returns the clean value or what is wrong. */
export function readSummary(v: unknown): NonNullable<TimingPrefs['summary']> | string {
  const o = (v ?? {}) as Record<string, unknown>
  if (!FREQS.includes(o.freq as Freq)) return 'Choose how often to get your alerts.'
  if (!SUMMARY_HOURS.includes(String(o.at))) return 'Choose a time for the summary.'
  return { freq: o.freq as Freq, at: String(o.at), interviews: o.interviews !== false }
}
export function readQuiet(v: unknown): Quiet | string {
  const o = (v ?? {}) as Record<string, unknown>
  const ok = (t: unknown): t is string => typeof t === 'string' && /^([01]\d|2[0-3]):00$/.test(t)
  if (!ok(o.from) || !ok(o.to)) return 'Choose when quiet hours start and end.'
  if (o.on === true && o.from === o.to) return 'Quiet hours need different start and end times.'
  return { on: o.on === true, from: o.from, to: o.to, weekends: o.weekends === true }
}
