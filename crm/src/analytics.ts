// Analytics: the overview, website, enquiries and team performance, combined reports and the
// reports emailed on a schedule. Everything here is read from totals and records; nothing is
// written except the activity entries for exports and sent reports.
import { logActivity } from './activity'
import type { User } from './auth'
import { recruitReport } from './hiring'
import { sendMail } from './mail'
import { can, denied } from './permissions'
import { settings } from './settings'
import { siteDay } from './site-stats'
import { type Env, clean, fail, json, statusLabel } from './util'

const NAIROBI = 3 * 3600e3
const DATE = /^\d{4}-\d{2}-\d{2}$/
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10)
/** The first moment of a Nairobi day, as stored (UTC). */
const startOf = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - NAIROBI).toISOString()
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null)
const change = (now: number | null, before: number | null) => (now === null || before === null ? null : before ? Math.round(((now - before) / before) * 1000) / 10 : now ? null : 0)
const hours = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 3600e3
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null)
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return Math.round((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 10) / 10 }

export interface Range { from: string; to: string; days: number; start: string; end: string; prev: { from: string; to: string; start: string; end: string } }

/** ?from&to (Nairobi days) or ?days=7|30|90. The previous period has the same length. */
export function readRange(url: URL): Range {
  const today = siteDay()
  let to = DATE.test(url.searchParams.get('to') ?? '') ? String(url.searchParams.get('to')) : today
  let from = DATE.test(url.searchParams.get('from') ?? '') ? String(url.searchParams.get('from')) : addDays(to, -((Number(url.searchParams.get('days')) || 30) - 1))
  if (from > to) [from, to] = [to, from]
  if (Date.parse(to) - Date.parse(from) > 731 * 86400e3) from = addDays(to, -730)
  return makeRange(from, to)
}
export function makeRange(from: string, to: string): Range {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400e3) + 1
  const pTo = addDays(from, -1), pFrom = addDays(pTo, -(days - 1))
  return { from, to, days, start: startOf(from), end: startOf(addDays(to, 1)), prev: { from: pFrom, to: pTo, start: startOf(pFrom), end: startOf(addDays(pTo, 1)) } }
}

/** Days or weeks (Mondays) for a chart over the range. */
function buckets(r: Range) {
  const out: { label: string; from: string; to: string }[] = []
  if (r.days <= 35) {
    for (let d = r.from; d <= r.to; d = addDays(d, 1)) out.push({ label: d, from: d, to: d })
  } else if (r.days <= 190) {
    let d = r.from
    while (d <= r.to) { const dow = (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7; const end = addDays(d, 6 - dow) < r.to ? addDays(d, 6 - dow) : r.to; out.push({ label: d, from: d, to: end }); d = addDays(end, 1) }
  } else {
    let d = r.from
    while (d <= r.to) { const next = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 1)).toISOString().slice(0, 10); const end = addDays(next, -1) < r.to ? addDays(next, -1) : r.to; out.push({ label: d.slice(0, 7), from: d, to: end }); d = addDays(end, 1) }
  }
  return out
}
/** Nairobi day of a stored time. */
const dayOf = (iso: string) => new Date(Date.parse(iso) + NAIROBI).toISOString().slice(0, 10)
const inBucket = (bs: ReturnType<typeof buckets>, day: string) => bs.findIndex((b) => day >= b.from && day <= b.to)

// ---------- website ----------

async function trackingSince(env: Env) {
  return (await env.DB.prepare('SELECT MIN(day) AS d FROM site_days').first<{ d: string | null }>())?.d ?? null
}
async function siteTotals(env: Env, from: string, to: string) {
  const r = await env.DB.prepare('SELECT COALESCE(SUM(visitors), 0) AS visitors, COALESCE(SUM(views), 0) AS views FROM site_days WHERE day BETWEEN ? AND ?').bind(from, to).first<{ visitors: number; views: number }>()
  return { visitors: r?.visitors ?? 0, views: r?.views ?? 0 }
}
async function formTotals(env: Env, from: string, to: string) {
  const rows = (await env.DB.prepare('SELECT form, type, SUM(count) AS n FROM form_events WHERE day BETWEEN ? AND ? GROUP BY form, type').bind(from, to).all<{ form: string; type: string; n: number }>()).results
  const get = (f: string, t: string) => rows.find((r) => r.form === f && r.type === t)?.n ?? 0
  return Object.fromEntries(['enquiry', 'cv'].map((f) => [f, { view: get(f, 'view'), start: get(f, 'start'), submit: get(f, 'submit') }])) as Record<'enquiry' | 'cv', { view: number; start: number; submit: number }>
}

async function website(env: Env, r: Range) {
  const since = await trackingSince(env)
  const [now, before, daily, pages, sources, referrers, forms, formPages] = await Promise.all([
    siteTotals(env, r.from, r.to), siteTotals(env, r.prev.from, r.prev.to),
    env.DB.prepare('SELECT day, visitors, views FROM site_days WHERE day BETWEEN ? AND ?').bind(r.from, r.to).all<{ day: string; visitors: number; views: number }>(),
    env.DB.prepare('SELECT path, SUM(views) AS views, SUM(entries) AS entries FROM site_pages WHERE day BETWEEN ? AND ? GROUP BY path ORDER BY views DESC LIMIT 300').bind(r.from, r.to).all<{ path: string; views: number; entries: number }>(),
    env.DB.prepare('SELECT source, SUM(visits) AS visits FROM site_sources WHERE day BETWEEN ? AND ? GROUP BY source ORDER BY visits DESC').bind(r.from, r.to).all<{ source: string; visits: number }>(),
    env.DB.prepare(`SELECT source, referrer, SUM(visits) AS visits FROM site_sources WHERE day BETWEEN ? AND ? AND referrer <> '' GROUP BY source, referrer ORDER BY visits DESC LIMIT 12`).bind(r.from, r.to).all<{ source: string; referrer: string; visits: number }>(),
    formTotals(env, r.from, r.to),
    env.DB.prepare('SELECT form, page, type, SUM(count) AS n FROM form_events WHERE day BETWEEN ? AND ? GROUP BY form, page, type').bind(r.from, r.to).all<{ form: string; page: string; type: string; n: number }>(),
  ])
  const bs = buckets(r)
  const series = bs.map((b) => ({ label: b.label, visitors: 0, views: 0 }))
  for (const d of daily.results) { const i = inBucket(bs, d.day); if (i >= 0) { series[i].visitors += d.visitors; series[i].views += d.views } }
  const all = pages.results
  const group = (re: RegExp) => all.filter((p) => re.test(p.path)).slice(0, 8)
  const keys = [...new Set(formPages.results.map((x) => `${x.form}|${x.page}`))]
  const byFormPage = keys.map((k) => {
    const [form, page] = k.split('|')
    const get = (t: string) => formPages.results.find((x) => x.form === form && x.page === page && x.type === t)?.n ?? 0
    return { form, page, view: get('view'), start: get('start'), submit: get('submit') }
  }).sort((a, b) => b.view - a.view).slice(0, 12)
  return {
    tracking: { since, partial: !!since && since > r.from },
    visitors: since ? now.visitors : null, views: since ? now.views : null,
    prev: { visitors: since && since <= r.prev.to ? before.visitors : null, views: since && since <= r.prev.to ? before.views : null },
    pagesPerVisit: now.visitors ? Math.round((now.views / now.visitors) * 10) / 10 : null,
    series, topPages: all.slice(0, 15),
    services: group(/^\/services\/./), industries: group(/^\/industries\/./), careers: group(/^\/careers/), insights: group(/^\/insights\/./),
    sources: sources.results, referrers: referrers.results,
    forms, formPages: byFormPage,
    conversion: { enquiry: pct(forms.enquiry.submit, now.visitors), cv: pct(forms.cv.submit, now.visitors) },
  }
}

// ---------- enquiries ----------

interface EnqRow { id: number; ref: string; status: 'new' | 'contacted' | 'in_progress' | 'won' | 'lost' | 'closed'; owner: string | null; enquiry_type: string | null; solution: string | null; created_at: string; follow_up_on: string | null; company: string | null; industry: string | null; first_out: string | null; resolved_at: string | null; replies: number }

async function enquiryRows(env: Env, start: string, end: string, who = '', form = 'enquiry') {
  const finals = (['won', 'lost', 'closed'] as const).map((s) => `Status changed to ${statusLabel(form, s)}`)
  return (await env.DB.prepare(`SELECT e.id, e.ref, e.status, e.owner, e.enquiry_type, e.solution, e.created_at, e.follow_up_on, co.name AS company, co.industry,
      (SELECT MIN(m.created_at) FROM messages m WHERE m.enquiry_id = e.id AND m.kind = 'out') AS first_out,
      (SELECT MIN(m.created_at) FROM messages m WHERE m.enquiry_id = e.id AND m.kind = 'event' AND m.body IN (?, ?, ?)) AS resolved_at,
      (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id AND m.kind = 'out') AS replies
    FROM enquiries e JOIN contacts c ON c.id = e.contact_id LEFT JOIN companies co ON co.id = c.company_id
    WHERE e.form = ? AND e.created_at >= ? AND e.created_at < ? ${who ? 'AND e.owner = ?' : ''}`)
    .bind(...finals, form, start, end, ...(who ? [who] : [])).all<EnqRow>()).results
}

const tally = <T>(rows: T[], key: (r: T) => string | null | undefined, empty = 'Not stated') => {
  const m = new Map<string, number>()
  for (const r of rows) { const k = key(r) || empty; m.set(k, (m.get(k) ?? 0) + 1) }
  return [...m.entries()].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n)
}

async function enquiries(env: Env, r: Range, who = '') {
  const [rows, prevCount, unansweredAll] = await Promise.all([
    enquiryRows(env, r.start, r.end, who),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM enquiries WHERE form = 'enquiry' AND created_at >= ? AND created_at < ? ${who ? 'AND owner = ?' : ''}`).bind(r.prev.start, r.prev.end, ...(who ? [who] : [])).first<{ n: number }>(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM enquiries e WHERE e.form = 'enquiry' AND e.status NOT IN ('won','lost','closed') AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.enquiry_id = e.id AND m.kind = 'out') ${who ? 'AND e.owner = ?' : ''}`).bind(...(who ? [who] : [])).first<{ n: number }>(),
  ])
  const final = (x: EnqRow) => ['won', 'lost', 'closed'].includes(x.status)
  const firstResponse = rows.filter((x) => x.first_out).map((x) => hours(x.created_at, x.first_out!))
  const resolution = rows.filter((x) => final(x) && x.resolved_at).map((x) => hours(x.created_at, x.resolved_at!) / 24)
  const bs = buckets(r)
  const trend = bs.map((b) => ({ label: b.label, received: 0, resolved: 0 }))
  for (const x of rows) {
    const i = inBucket(bs, dayOf(x.created_at)); if (i >= 0) trend[i].received++
    if (x.resolved_at) { const j = inBucket(bs, dayOf(x.resolved_at)); if (j >= 0) trend[j].resolved++ }
  }
  const staff = new Map<string, EnqRow[]>()
  for (const x of rows) staff.set(x.owner || 'Unassigned', [...(staff.get(x.owner || 'Unassigned') ?? []), x])
  const contacted = rows.filter((x) => x.first_out || x.status !== 'new').length
  return {
    total: rows.length, prev: prevCount?.n ?? 0,
    resolved: rows.filter(final).length, open: rows.filter((x) => !final(x)).length,
    unanswered: rows.filter((x) => !x.first_out && !final(x)).length, unansweredAll: unansweredAll?.n ?? 0,
    firstResponse: { average: avg(firstResponse), median: median(firstResponse), n: firstResponse.length },
    resolution: { average: avg(resolution), median: median(resolution), n: resolution.length },
    funnel: { received: rows.length, contacted, inProgress: rows.filter((x) => ['in_progress', 'won', 'lost'].includes(x.status)).length, won: rows.filter((x) => x.status === 'won').length, lost: rows.filter((x) => x.status === 'lost').length, closed: rows.filter((x) => x.status === 'closed').length },
    byStatus: (['new', 'contacted', 'in_progress', 'won', 'lost', 'closed'] as const).map((s) => ({ key: s, label: statusLabel('enquiry', s), n: rows.filter((x) => x.status === s).length })),
    byService: tally(rows, (x) => x.solution), byType: tally(rows, (x) => x.enquiry_type), byIndustry: tally(rows, (x) => x.industry),
    byOrganisation: tally(rows.filter((x) => x.company), (x) => x.company).slice(0, 10),
    byStaff: [...staff.entries()].map(([name, list]) => {
      const fr = list.filter((x) => x.first_out).map((x) => hours(x.created_at, x.first_out!))
      return { name, received: list.length, replied: list.filter((x) => x.first_out).length, resolved: list.filter(final).length, unanswered: list.filter((x) => !x.first_out && !final(x)).length, firstResponse: median(fr) }
    }).sort((a, b) => b.received - a.received),
    trend,
  }
}

// ---------- team performance ----------

async function team(env: Env, r: Range, who = '') {
  const users = (await env.DB.prepare('SELECT name, role, job_title FROM users WHERE active = 1 ORDER BY name COLLATE NOCASE').all<{ name: string; role: string; job_title: string | null }>()).results
    .filter((u) => !who || u.name === who)
  const today = siteDay()
  const q = <T>(sql: string, ...b: unknown[]) => env.DB.prepare(sql).bind(...b).all<T>().then((x) => x.results)
  const [assigned, replies, responses, overdue, tasksDone, tasksLate, vacancies, interviews] = await Promise.all([
    q<{ owner: string; n: number }>(`SELECT owner, COUNT(*) AS n FROM enquiries WHERE owner IS NOT NULL AND created_at >= ? AND created_at < ? GROUP BY owner`, r.start, r.end),
    q<{ author: string; n: number }>(`SELECT author, COUNT(*) AS n FROM messages WHERE kind = 'out' AND author IS NOT NULL AND created_at >= ? AND created_at < ? GROUP BY author`, r.start, r.end),
    q<{ owner: string; created_at: string; first_out: string }>(`SELECT e.owner, e.created_at, (SELECT MIN(m.created_at) FROM messages m WHERE m.enquiry_id = e.id AND m.kind = 'out') AS first_out
      FROM enquiries e WHERE e.owner IS NOT NULL AND e.created_at >= ? AND e.created_at < ?`, r.start, r.end),
    q<{ owner: string; n: number }>(`SELECT owner, COUNT(*) AS n FROM enquiries WHERE owner IS NOT NULL AND follow_up_on < ? AND status NOT IN ('won','lost','closed') GROUP BY owner`, today),
    q<{ who: string; n: number }>(`SELECT COALESCE(done_by, assignee) AS who, COUNT(*) AS n FROM tasks WHERE done_at >= ? AND done_at < ? GROUP BY who`, r.start, r.end),
    q<{ assignee: string; n: number }>(`SELECT assignee, COUNT(*) AS n FROM tasks WHERE done_at IS NULL AND due_on < ? AND assignee IS NOT NULL GROUP BY assignee`, today),
    q<{ who: string; n: number }>(`SELECT COALESCE(recruiter, created_by) AS who, COUNT(*) AS n FROM jobs WHERE status IN ('open','paused','pending','approved') OR (closed_at >= ? AND closed_at < ?) OR (created_at >= ? AND created_at < ?) GROUP BY who`, r.start, r.end, r.start, r.end),
    q<{ assignee: string | null; panel: string | null }>(`SELECT assignee, panel FROM tasks WHERE kind IN ('interview','assessment') AND due_on BETWEEN ? AND ? AND due_on <= ? AND COALESCE(attendance, '') NOT IN ('cancelled', 'no_show')`, r.from, r.to, today),
  ])
  const n = <T extends { n: number }>(rows: T[], key: keyof T, name: string) => rows.find((x) => x[key] === name)?.n ?? 0
  return users.map((u) => {
    const fr = responses.filter((x) => x.owner === u.name && x.first_out).map((x) => hours(x.created_at, x.first_out))
    const iv = interviews.filter((t) => { try { return t.assignee === u.name || (JSON.parse(t.panel || '[]') as string[]).includes(u.name) } catch { return t.assignee === u.name } }).length
    return { name: u.name, role: u.role, jobTitle: u.job_title, assigned: n(assigned, 'owner', u.name), replies: n(replies, 'author', u.name), firstResponse: median(fr), responses: fr.length,
      overdueFollowUps: n(overdue, 'owner', u.name), tasksDone: n(tasksDone, 'who', u.name), tasksOverdue: n(tasksLate, 'assignee', u.name), vacancies: n(vacancies, 'who', u.name), interviews: iv }
  })
}

// ---------- the overview ----------

async function overview(env: Env, r: Range) {
  const count = (form: string, start: string, end: string) => env.DB.prepare('SELECT COUNT(*) AS n FROM enquiries WHERE form = ? AND created_at >= ? AND created_at < ?').bind(form, start, end).first<{ n: number }>().then((x) => x?.n ?? 0)
  const since = await trackingSince(env)
  const [site, sitePrev, enq, enqPrev, apps, appsPrev, published, publishedPrev, openNow, daily, enqDays, appDays, attention] = await Promise.all([
    siteTotals(env, r.from, r.to), siteTotals(env, r.prev.from, r.prev.to),
    count('enquiry', r.start, r.end), count('enquiry', r.prev.start, r.prev.end), count('cv', r.start, r.end), count('cv', r.prev.start, r.prev.end),
    env.DB.prepare('SELECT COUNT(*) AS n FROM jobs WHERE published_at >= ? AND published_at < ?').bind(r.start, r.end).first<{ n: number }>().then((x) => x?.n ?? 0),
    env.DB.prepare('SELECT COUNT(*) AS n FROM jobs WHERE published_at >= ? AND published_at < ?').bind(r.prev.start, r.prev.end).first<{ n: number }>().then((x) => x?.n ?? 0),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM jobs WHERE status = 'open'`).first<{ n: number }>().then((x) => x?.n ?? 0),
    env.DB.prepare('SELECT day, visitors FROM site_days WHERE day BETWEEN ? AND ?').bind(r.from, r.to).all<{ day: string; visitors: number }>(),
    env.DB.prepare(`SELECT created_at FROM enquiries WHERE form = 'enquiry' AND created_at >= ? AND created_at < ?`).bind(r.start, r.end).all<{ created_at: string }>(),
    env.DB.prepare(`SELECT created_at FROM enquiries WHERE form = 'cv' AND created_at >= ? AND created_at < ?`).bind(r.start, r.end).all<{ created_at: string }>(),
    env.DB.prepare(`SELECT
        (SELECT COUNT(*) FROM enquiries e WHERE e.status NOT IN ('won','lost','closed') AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.enquiry_id = e.id AND m.kind = 'out') AND e.form = 'enquiry') AS unanswered,
        (SELECT COUNT(*) FROM enquiries WHERE follow_up_on < ? AND status NOT IN ('won','lost','closed')) AS overdue,
        (SELECT COUNT(*) FROM jobs WHERE status = 'pending') AS approvals,
        (SELECT COUNT(*) FROM enquiries WHERE form = 'cv' AND screened_at IS NULL AND status NOT IN ('won','lost','closed') AND job_id IS NOT NULL) AS toScreen`).bind(siteDay()).first<Record<string, number>>(),
  ])
  const bs = buckets(r)
  const trend = bs.map((b) => ({ label: b.label, visitors: since ? 0 : null as number | null, enquiries: 0, applications: 0 }))
  for (const d of daily.results) { const i = inBucket(bs, d.day); if (i >= 0) trend[i].visitors = (trend[i].visitors ?? 0) + d.visitors }
  for (const x of enqDays.results) { const i = inBucket(bs, dayOf(x.created_at)); if (i >= 0) trend[i].enquiries++ }
  for (const x of appDays.results) { const i = inBucket(bs, dayOf(x.created_at)); if (i >= 0) trend[i].applications++ }
  const prevKnown = !!since && since <= r.prev.to
  const kpis = {
    visitors: { value: since ? site.visitors : null, prev: prevKnown ? sitePrev.visitors : null, change: prevKnown ? change(site.visitors, sitePrev.visitors) : null },
    enquiries: { value: enq, prev: enqPrev, change: change(enq, enqPrev) },
    applications: { value: apps, prev: appsPrev, change: change(apps, appsPrev) },
    vacancies: { value: published, prev: publishedPrev, change: change(published, publishedPrev), open: openNow },
  }
  // Plain-language notes, only where the numbers are big enough to mean something.
  const insights: { tone: 'up' | 'down' | 'warn' | 'info'; text: string }[] = []
  const trendNote = (label: string, k: { value: number | null; prev: number | null }) => {
    if (k.value === null || k.prev === null || k.value + k.prev < 10) return
    const c = change(k.value, k.prev)
    if (c !== null && c >= 15) insights.push({ tone: 'up', text: `${label} rose ${c}% on the previous ${r.days} days (${k.prev} → ${k.value}).` })
    if (c !== null && c <= -15) insights.push({ tone: 'down', text: `${label} fell ${Math.abs(c)}% on the previous ${r.days} days (${k.prev} → ${k.value}).` })
  }
  trendNote('Website visitors', kpis.visitors); trendNote('Enquiries', kpis.enquiries); trendNote('Job applications', kpis.applications)
  if (attention?.unanswered) insights.push({ tone: 'warn', text: `${attention.unanswered} ${attention.unanswered === 1 ? 'enquiry has' : 'enquiries have'} not had a reply yet.` })
  if (attention?.overdue) insights.push({ tone: 'warn', text: `${attention.overdue} follow-up${attention.overdue === 1 ? ' is' : 's are'} overdue.` })
  if (attention?.approvals) insights.push({ tone: 'info', text: `${attention.approvals} vacanc${attention.approvals === 1 ? 'y is' : 'ies are'} waiting for approval.` })
  if (attention?.toScreen) insights.push({ tone: 'info', text: `${attention.toScreen} application${attention.toScreen === 1 ? ' is' : 's are'} waiting to be screened.` })
  if (!since) insights.push({ tone: 'info', text: 'Website visits are not counted yet: they start once the website is published with this version.' })
  return { kpis, trend, insights, attention, tracking: { since, partial: !!since && since > r.from } }
}

// ---------- routes ----------

/**
 * GET /api/analytics/overview|website|enquiries|team ?from&to|days &who
 * GET /api/reports/summary   everything in one report (reports.export)
 */
export async function analyticsRoute(req: Request, env: Env, url: URL, me: User) {
  if (req.method !== 'GET') return fail('Not found', 404)
  const path = url.pathname.replace(/\/$/, '')
  const r = readRange(url)
  const who = clean(url.searchParams.get('who') ?? '', 60)
  const head = { ok: true, from: r.from, to: r.to, days: r.days, prevFrom: r.prev.from, prevTo: r.prev.to }
  if (path === '/api/analytics/team') {
    if (!can(me, 'analytics.team')) return denied('team performance')
    return json({ ...head, people: await team(env, r, who) })
  }
  if (path === '/api/reports/summary') {
    if (!can(me, 'reports.export')) return denied('reports')
    const out = await summary(env, r, url, can(me, 'analytics.team'), who)
    if (url.searchParams.get('log') === '1') await logActivity(env, me.name, 'exported', 'report', null, `Downloaded the analytics report (${r.from} to ${r.to}${who ? `, ${who}` : ''})`, { category: 'settings' })
    return json({ ...head, ...out })
  }
  if (!can(me, 'analytics.view')) return denied('analytics')
  if (path === '/api/analytics/overview') return json({ ...head, ...(await overview(env, r)) })
  if (path === '/api/analytics/website') return json({ ...head, ...(await website(env, r)) })
  if (path === '/api/analytics/enquiries') {
    const people = (await env.DB.prepare(`SELECT DISTINCT owner FROM enquiries WHERE owner IS NOT NULL AND form = 'enquiry' ORDER BY owner`).all<{ owner: string }>()).results.map((x) => x.owner)
    return json({ ...head, ...(await enquiries(env, r, who)), people })
  }
  return fail('Not found', 404)
}

async function summary(env: Env, r: Range, url: URL, withTeam: boolean, who = '') {
  const ru = new URL('https://x/')
  ru.searchParams.set('from', r.from); ru.searchParams.set('to', r.to)
  const dept = clean(url.searchParams.get('department') ?? '', 80)
  if (dept) ru.searchParams.set('department', dept)
  if (who) ru.searchParams.set('recruiter', who)
  const [ov, web, enq, rec, people] = await Promise.all([overview(env, r), website(env, r), enquiries(env, r, who), recruitReport(env, ru), withTeam ? team(env, r, who) : Promise.resolve(null)])
  return { overview: ov, website: web, enquiries: enq, recruitment: { metrics: rec.metrics, bySource: rec.bySource, byDepartment: rec.byDepartment, byOfficer: rec.byOfficer, byVacancy: rec.byVacancy }, team: people }
}

// ---------- reports by email ----------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const longDay = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`
const hrs = (h: number | null) => (h === null ? '–' : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${Math.round(h * 10) / 10} h` : `${Math.round(h / 24)} days`)
const delta = (c: number | null) => (c === null ? '' : ` (${c > 0 ? '+' : ''}${c}%)`)

/** Daily at 08:00 Nairobi (wrangler.toml cron): sends the reports chosen in Settings → Data and privacy → Reports. */
export async function sendScheduledReports(env: Env) {
  const s = await settings(env)
  const rs = s.reports
  if (!rs || !rs.recipients.length || !(rs.daily || rs.weekly || rs.monthly)) return
  const today = siteDay()
  const sentRow = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'reportsSent'`).first<{ value: string }>()
  const sent = sentRow ? JSON.parse(sentRow.value) as Record<string, string> : {}
  const due: [string, string, Range][] = []
  if (rs.daily) due.push(['daily', 'Daily report', makeRange(addDays(today, -1), addDays(today, -1))])
  if (rs.weekly && new Date(`${today}T00:00:00Z`).getUTCDay() === 1) due.push(['weekly', 'Weekly report', makeRange(addDays(today, -7), addDays(today, -1))])
  if (rs.monthly && today.endsWith('-01')) { const end = addDays(today, -1); due.push(['monthly', `Monthly report: ${MONTHS[Number(end.slice(5, 7)) - 1]} ${end.slice(0, 4)}`, makeRange(`${end.slice(0, 7)}-01`, end)]) }
  for (const [kind, title, r] of due) {
    if (sent[kind] === today) continue // already sent today
    const url = new URL('https://x/')
    const sm = await summary(env, r, url, true)
    const k = sm.overview.kpis
    const m = sm.recruitment.metrics
    const e = sm.enquiries
    const period = r.from === r.to ? longDay(r.from) : `${longDay(r.from)} to ${longDay(r.to)}`
    const lines = [
      `${title} for ${s.general?.portalName || 'the portal'}: ${period}.`,
      ['AT A GLANCE',
        `Website visitors: ${k.visitors.value ?? 'not counted yet'}${delta(k.visitors.change)}`,
        `Enquiries received: ${k.enquiries.value}${delta(k.enquiries.change)}`,
        `Job applications: ${k.applications.value}${delta(k.applications.change)}`,
        `Vacancies published: ${k.vacancies.value} (${k.vacancies.open} open now)`].join('\n'),
      ['ENQUIRIES',
        `Resolved: ${e.resolved} of ${e.total} · Still open: ${e.open}`,
        `Waiting for a first reply (all time): ${e.unansweredAll}`,
        `First reply, median: ${hrs(e.firstResponse.median)}${e.firstResponse.n < 5 ? ` (only ${e.firstResponse.n} replied: too few to judge)` : ''}`].join('\n'),
      ['RECRUITMENT',
        `Applications: ${m.applications} · Shortlisted: ${m.shortlisted} · Interviewed: ${m.interviewed}`,
        `Offers: ${m.offers} · Hired: ${m.filled}${m.timeToHire !== null ? ` · Median days to hire: ${m.timeToHire}` : ''}`].join('\n'),
      sm.overview.insights.length ? ['WORTH A LOOK', ...sm.overview.insights.map((x) => `• ${x.text}`)].join('\n') : '',
      `Open the full analytics: ${env.CRM_URL.replace(/\/$/, '')}/#/analytics`,
      'You get this because you are on the report list in Settings → Data and privacy → Reports.',
    ].filter(Boolean)
    for (const to of rs.recipients) await sendMail(env, { to, subject: `${title}: ${period}`, text: lines.join('\n\n') })
    sent[kind] = today
    await logActivity(env, 'System', 'sent', 'report', null, `Sent the ${kind} analytics report to ${rs.recipients.length} ${rs.recipients.length === 1 ? 'person' : 'people'}`, { category: 'communication' })
  }
  await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('reportsSent', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(sent)).run()
}
