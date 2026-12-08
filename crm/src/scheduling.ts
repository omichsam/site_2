// Scheduling helpers shared by the staff portal and the employer portal:
//  - calendar files (.ics) for interview emails, and a private calendar feed per person that
//    Google Calendar, Outlook and Apple Calendar subscribe to (/api/cal/<token>.ics)
//  - meeting links made for video interviews
//  - report schedules (daily, weekly, monthly): one reader and one "what is due today" for the
//    team's analytics reports and the employers' hiring reports
// Times are Nairobi time (UTC+3, no daylight saving), as everywhere in the portal.
import type { MailFile } from './mail'
import { type Env, clean, fail, isEmail, json, nowIso, randomHex } from './util'

// ---------- calendar files ----------

export interface CalEvent {
  uid: string
  date: string // YYYY-MM-DD
  time: string // HH:MM
  minutes: number
  title: string
  location?: string | null
  description?: string | null
  url?: string | null
  cancelled?: boolean
}

/** 2027-01-15 + 09:30 (Nairobi) → 20270115T063000Z */
export function utcStamp(date: string, time: string, plusMinutes = 0) {
  const t = new Date(`${date}T${time || '00:00'}:00+03:00`).getTime() + plusMinutes * 60e3
  return new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
/** Lines longer than 75 characters are folded, as the calendar format asks. */
const fold = (line: string) => { const out: string[] = []; let s = line; while (s.length > 74) { out.push(s.slice(0, 74)); s = ` ${s.slice(74)}` } out.push(s); return out.join('\r\n') }

export function icsText(events: CalEvent[], name = 'Interviews', method: 'PUBLISH' | 'REQUEST' = 'PUBLISH') {
  const now = utcStamp(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), new Date(Date.now() + 3 * 3600e3).toISOString().slice(11, 16))
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Avenyra Global//Portal//EN', 'CALSCALE:GREGORIAN', `METHOD:${method}`, `X-WR-CALNAME:${esc(name)}`, 'X-WR-TIMEZONE:Africa/Nairobi',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H']
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@avenyraglobal.com`, `DTSTAMP:${now}`, `DTSTART:${utcStamp(e.date, e.time)}`, `DTEND:${utcStamp(e.date, e.time, e.minutes || 45)}`,
      `SUMMARY:${esc(e.title)}`)
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`)
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`)
    if (e.url) lines.push(`URL:${e.url}`)
    lines.push(`STATUS:${e.cancelled ? 'CANCELLED' : 'CONFIRMED'}`, 'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, 'END:VALARM', 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

/** An interview as an email attachment: opening it adds the interview to the calendar. */
export function icsFile(e: CalEvent): MailFile {
  return { name: 'interview.ics', type: 'text/calendar; charset=utf-8; method=PUBLISH', content: new TextEncoder().encode(icsText([e], e.title)) }
}

/** Where an interview happens, in words. */
export const placeOf = (format: string | null, location: string | null, link: string | null) =>
  format === 'virtual' ? (link ? `Video call: ${link}` : 'Video call (link to follow)') : format === 'phone' ? 'Phone call' : location || 'In person'

/** A meeting room for a video interview (Jitsi Meet: free, no account needed for anyone). */
export const meetingLink = () => `https://meet.jit.si/Avenyra-${randomHex(6)}`

// ---------- private calendar feeds ----------

type Owner = { kind: 'user' | 'portal'; id: number }

/** A person's feed address (made on first use). reset: a new address, so the old one stops working. */
export async function feedUrl(env: Env, o: Owner, reset = false) {
  let row = await env.DB.prepare('SELECT token FROM calendar_feeds WHERE owner_kind = ? AND owner_id = ?').bind(o.kind, o.id).first<{ token: string }>()
  if (row && reset) { await env.DB.prepare('DELETE FROM calendar_feeds WHERE token = ?').bind(row.token).run(); row = null }
  if (!row) {
    const token = randomHex(20)
    await env.DB.prepare('INSERT INTO calendar_feeds (token, owner_kind, owner_id) VALUES (?, ?, ?)').bind(token, o.kind, o.id).run()
    row = { token }
  }
  return `${env.CRM_URL.replace(/\/$/, '')}/api/cal/${row.token}.ics`
}
export async function feedExists(env: Env, o: Owner) {
  const row = await env.DB.prepare('SELECT token FROM calendar_feeds WHERE owner_kind = ? AND owner_id = ?').bind(o.kind, o.id).first<{ token: string }>()
  return row ? `${env.CRM_URL.replace(/\/$/, '')}/api/cal/${row.token}.ics` : null
}
/** GET / POST (reset: true) for "Calendar sync" in either portal's settings. */
export async function feedRoute(req: Request, env: Env, o: Owner) {
  if (req.method === 'GET') return json({ ok: true, url: await feedExists(env, o) })
  if (req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as { reset?: boolean; off?: boolean }
    if (b.off) { await env.DB.prepare('DELETE FROM calendar_feeds WHERE owner_kind = ? AND owner_id = ?').bind(o.kind, o.id).run(); return json({ ok: true, url: null }) }
    return json({ ok: true, url: await feedUrl(env, o, !!b.reset) })
  }
  return fail('Not found', 404)
}

const FEED_DAYS_BACK = 30

/** The public feed: interviews for a team member (theirs, on their panels, on vacancies they recruit for), or for an employer's company. */
export async function calendarFeed(env: Env, file: string) {
  const token = clean(file.replace(/\.ics$/, ''), 64)
  const row = token ? await env.DB.prepare('SELECT owner_kind, owner_id FROM calendar_feeds WHERE token = ?').bind(token).first<{ owner_kind: string; owner_id: number }>() : null
  if (!row) return new Response('Not found', { status: 404 })
  await env.DB.prepare('UPDATE calendar_feeds SET last_used_at = ? WHERE token = ?').bind(nowIso(), token).run()
  const from = new Date(Date.now() + 3 * 3600e3 - FEED_DAYS_BACK * 864e5).toISOString().slice(0, 10)
  const site = env.CRM_URL.replace(/\/$/, '')
  let events: CalEvent[] = []
  let name = 'Interviews'
  if (row.owner_kind === 'user') {
    const u = await env.DB.prepare('SELECT name FROM users WHERE id = ? AND active = 1').bind(row.owner_id).first<{ name: string }>()
    if (!u) return new Response('Not found', { status: 404 })
    name = 'Avenyra interviews'
    const like = `%${JSON.stringify(u.name).slice(1, -1).replace(/[%_\\]/g, (m) => `\\${m}`)}%`
    const rows = await env.DB.prepare(`SELECT t.id, t.title, t.due_on, t.due_time, t.format, t.location, t.meeting_link, t.notes, t.attendance, e.ref, j.title AS job,
        COALESCE((SELECT s.minutes FROM interview_slots s WHERE s.task_id = t.id LIMIT 1), 45) AS minutes
      FROM tasks t LEFT JOIN enquiries e ON e.id = t.enquiry_id LEFT JOIN jobs j ON j.id = COALESCE(t.job_id, e.job_id)
      WHERE t.kind IN ('interview', 'assessment') AND t.due_on >= ? AND t.due_time IS NOT NULL
        AND (t.assignee = ? OR t.panel LIKE ? ESCAPE '\\' OR j.recruiter = ? OR j.hiring_manager = ?)
      ORDER BY t.due_on, t.due_time LIMIT 500`).bind(from, u.name, like, u.name, u.name)
      .all<{ id: number; title: string; due_on: string; due_time: string; format: string | null; location: string | null; meeting_link: string | null; notes: string | null; attendance: string | null; ref: string | null; job: string | null; minutes: number }>()
    events = rows.results.map((t) => ({ uid: `task-${t.id}`, date: t.due_on, time: t.due_time, minutes: t.minutes, title: t.title, location: placeOf(t.format, t.location, t.meeting_link),
      description: [t.job, t.ref ? `Application ${t.ref}` : '', t.notes].filter(Boolean).join('\n'), url: t.meeting_link || `${site}/#/interviews/${t.id}`, cancelled: t.attendance === 'cancelled' }))
  } else {
    const a = await env.DB.prepare(`SELECT p.company_id, c.name, c.portal_access FROM portal_accounts p JOIN companies c ON c.id = p.company_id WHERE p.id = ? AND p.kind = 'client' AND p.status = 'active'`)
      .bind(row.owner_id).first<{ company_id: number; name: string; portal_access: string }>()
    if (!a) return new Response('Not found', { status: 404 })
    name = `${a.name} interviews`
    const rows = await env.DB.prepare(`SELECT s.id, s.starts_on, s.starts_at, s.minutes, s.format, s.location, s.meeting_link, s.panel, ct.name, e.ref, j.title AS job
      FROM interview_slots s JOIN enquiries e ON e.id = s.enquiry_id JOIN jobs j ON j.id = e.job_id JOIN contacts ct ON ct.id = e.contact_id
      WHERE j.client_company_id = ? AND s.starts_on >= ?${a.portal_access === 'full' ? '' : ' AND e.client_shared_at IS NOT NULL'}
      ORDER BY s.starts_on, s.starts_at LIMIT 500`).bind(a.company_id, from)
      .all<{ id: number; starts_on: string; starts_at: string; minutes: number; format: string | null; location: string | null; meeting_link: string | null; panel: string | null; name: string; ref: string; job: string }>()
    events = rows.results.map((s) => ({ uid: `slot-${s.id}`, date: s.starts_on, time: s.starts_at, minutes: s.minutes, title: `Interview: ${s.name} (${s.job})`, location: placeOf(s.format, s.location, s.meeting_link),
      description: [`${s.job} · ${s.ref}`, (() => { try { const p = JSON.parse(s.panel || '[]') as string[]; return p.length ? `Interviewers: ${p.join(', ')}` : '' } catch { return '' } })()].filter(Boolean).join('\n'),
      url: s.meeting_link || `${site}/client#candidates/${s.ref}` }))
  }
  return new Response(icsText(events, name), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, max-age=300', 'content-disposition': 'inline; filename="interviews.ics"' } })
}

// ---------- report schedules ----------

export interface Schedule { daily: boolean; weekly: boolean; monthly: boolean; recipients: string[] }

/** A schedule from a settings form, or what's wrong with it. */
export function readSchedule(input: unknown, maxRecipients = 20): Schedule | string {
  const r = (input ?? {}) as Record<string, unknown>
  const recipients = [...new Set((Array.isArray(r.recipients) ? r.recipients : String(r.recipients ?? '').split(/[\s,;]+/)).map((x) => clean(x, 254).toLowerCase()).filter(Boolean))]
  if (recipients.length > maxRecipients) return `Send to at most ${maxRecipients} addresses.`
  const bad = recipients.find((e) => !isEmail(e))
  if (bad) return `“${bad}” is not a valid email address.`
  const on = { daily: !!r.daily, weekly: !!r.weekly, monthly: !!r.monthly }
  if ((on.daily || on.weekly || on.monthly) && !recipients.length) return 'Add at least one email address to send the reports to.'
  return { ...on, recipients }
}

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** The reports due today (Nairobi): daily (yesterday), weekly on Mondays (the past week), monthly on the 1st (the past month). */
export function dueReports(today: string, rs: Schedule, sent: Record<string, string> = {}) {
  const due: { kind: 'daily' | 'weekly' | 'monthly'; title: string; from: string; to: string }[] = []
  if (rs.daily) due.push({ kind: 'daily', title: 'Daily report', from: addDays(today, -1), to: addDays(today, -1) })
  if (rs.weekly && new Date(`${today}T00:00:00Z`).getUTCDay() === 1) due.push({ kind: 'weekly', title: 'Weekly report', from: addDays(today, -7), to: addDays(today, -1) })
  if (rs.monthly && today.endsWith('-01')) { const end = addDays(today, -1); due.push({ kind: 'monthly', title: `Monthly report: ${MONTHS[Number(end.slice(5, 7)) - 1]} ${end.slice(0, 4)}`, from: `${end.slice(0, 7)}-01`, to: end }) }
  return due.filter((d) => sent[d.kind] !== today)
}
