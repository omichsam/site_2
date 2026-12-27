// The recruitment lifecycle after a vacancy is published: candidate profiles, screening and
// shortlisting, interviews with independent scorecards, reference and document checks,
// selection and offers, onboarding, regret emails, the recruitment overview, reports and calendar.
// Scores and AI help people decide; nothing here rejects anyone automatically.
import { logActivity } from './activity'
import type { User } from './auth'
import { createEnquiry, type EnquiryRow, getEnquiry, logEvent, replyToContact, stageOf, updateEnquiry } from './enquiries'
import { tellEmployer } from './employer-mail'
import { notify } from './notify'
import { can, canSee, denied, inboxScope } from './permissions'
import { criteriaOf, OUTCOMES, screeningOf } from './recruitment'
import { type Settings, settings } from './settings'
import { type Env, clean, fail, isEmail, json, nowIso } from './util'

const NAIROBI = 3 * 3600 * 1000
const today = () => new Date(Date.now() + NAIROBI).toISOString().slice(0, 10)
const addDays = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{2}:\d{2}$/
const parse = <T>(s: string | null | undefined, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback } catch { return fallback } }
const RECOMMENDATIONS = ['strong_yes', 'yes', 'maybe', 'no'] as const
export const recruiter = (me: User) => can(me, 'jobs.manage') || can(me, 'inbox.edit')
const seesRecruitment = (me: User) => can(me, 'jobs.view') || can(me, 'jobs.manage') || can(me, 'inbox.cv') || can(me, 'jobs.publish')
const median = (xs: number[]) => { if (!xs.length) return null; const a = [...xs].sort((x, y) => x - y); return Math.round(a[Math.floor((a.length - 1) / 2)] * 10) / 10 }
const days = (from: string, to: string) => (new Date(to).getTime() - new Date(from).getTime()) / 86400e3
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null)

/** An application this person may open. */
export async function application(env: Env, ref: string, me: User) {
  const e = await getEnquiry(env, ref)
  if (!e || !canSee(me, e) || e.form !== 'cv') return null
  return e
}
export const stageWith = (s: Settings, key: string, status: string) =>
  s.recruitment.stages.find((x) => x.key === key)?.key ?? s.recruitment.stages.find((x) => x.status === status)?.key ?? null

/** Fill-ins for candidate emails and offer letters. */
export function fillVars(text: string, s: Settings, v: Record<string, string | null | undefined>) {
  const name = v.name ?? ''
  const map: Record<string, string> = {
    first_name: name.trim().split(/\s+/)[0] || 'there', name, company: s.senderName, reply_time: s.replyPromise,
    date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
  }
  for (const [k, val] of Object.entries(v)) if (val != null && k !== 'name') map[k] = String(val)
  return text.replace(/\{([a-z_]+)\}/g, (m, k: string) => map[k] ?? m)
}
export const longDate = (d: string | null | undefined) => (d && DATE.test(d) ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '')
const moneyText = (n: number | null, currency: string | null, period: string | null) =>
  n ? `${currency || 'KES'} ${n.toLocaleString('en-US')} ${period === 'year' ? 'a year' : 'a month'}` : ''

// ---------- regret emails ----------

/**
 * Tells applicants they were not successful: the email (Settings → Emails & templates → Candidate emails, or the
 * text given), a move to the "not successful" stage, and a note of when. At most 100 per call.
 */
export async function sendRegrets(env: Env, me: User, refs: string[], message = '') {
  const s = await settings(env)
  const out = { sent: 0, failed: 0, left: Math.max(0, refs.length - 100), skipped: 0 }
  const lost = s.recruitment.stages.find((x) => x.status === 'lost')?.key
  for (const ref of refs.slice(0, 100)) {
    const e = await application(env, ref, me)
    if (!e || e.regret_sent_at) { out.skipped++; continue }
    const job = e.job_id ? await env.DB.prepare('SELECT title FROM jobs WHERE id = ?').bind(e.job_id).first<{ title: string }>() : null
    const body = fillVars(message || s.recruitment.emails.regret, s, { name: e.name, job: job?.title ?? 'the position', my_name: me.name, ref: e.ref })
    const sent = await replyToContact(env, e, body, me.name)
    if (sent.status === 'failed') { out.failed++; continue }
    out.sent++
    await env.DB.prepare('UPDATE enquiries SET regret_sent_at = ? WHERE id = ?').bind(nowIso(), e.id).run()
    const fresh = (await getEnquiry(env, ref)) ?? e
    const st = s.recruitment.stages.find((x) => x.key === stageOf(s, fresh))
    if (lost && st && !['won', 'lost', 'closed'].includes(st.status)) await updateEnquiry(env, fresh, { stage: lost }, me.name)
    await logEvent(env, e.id, '“Not successful” email sent', me.name)
  }
  if (out.sent) await logActivity(env, me.name, 'updated', 'job', null, `Sent ${out.sent} “not successful” ${out.sent === 1 ? 'email' : 'emails'}`)
  return out
}

// ---------- the router ----------

export async function hiringRoute(req: Request, env: Env, path: string, url: URL, me: User, ctx: ExecutionContext): Promise<Response> {
  if (!seesRecruitment(me)) return denied('recruitment')
  const s = await settings(env)
  const method = req.method
  const body = async () => (await req.json().catch(() => ({}))) as Record<string, unknown>

  if (path === '/api/recruit/overview' && method === 'GET') return overview(env, s, me)
  if (path === '/api/recruit/reports' && method === 'GET') return reports(env, s, url, me)
  if (path === '/api/recruit/calendar' && method === 'GET') return calendar(env, url, me)

  // ---- applications added by the team (referrals, walk-ins, agencies) ----
  if (path === '/api/recruit/applications' && method === 'POST') {
    if (!can(me, 'jobs.manage')) return denied('add applications')
    const b = await body()
    const name = clean(b.name, 120)
    const email = clean(b.email, 254).toLowerCase()
    if (!name) return fail('Enter the candidate’s name.')
    if (!isEmail(email)) return fail('Enter a valid email address.')
    const jobId = Number(b.job_id) || null
    if (jobId) {
      const dup = await env.DB.prepare(`SELECT e.ref FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE c.email = ? AND e.job_id = ?`).bind(email, jobId).first<{ ref: string }>()
      if (dup) return fail(`${name} has already applied for this vacancy (${dup.ref}).`, 409)
    }
    const source = clean(b.source, 60) || 'Other'
    const details: Record<string, string> = { Source: source }
    if (clean(b.location, 120)) details.Location = clean(b.location, 120)
    if (clean(b.referrer, 120)) details['Referred by'] = clean(b.referrer, 120)
    const ref = await createEnquiry(env, {
      form: 'cv', name, email, phone: clean(b.phone, 40), organisation: '', enquiry_type: '', solution: '', roles: '', headcount: '', team_location: '', start_date: '',
      message: clean(b.note, 5000, true), source_page: '', details, job_id: jobId, source, quiet: true,
    }, ctx)
    await logActivity(env, me.name, 'created', 'submission', ref, `${ref}: application added for ${name} (${source})`)
    return json({ ok: true, ref }, 201)
  }

  // ---- candidate profiles ----
  const cand = path.match(/^\/api\/recruit\/candidates\/(\d+)(\/pool)?$/)
  if (cand) return candidateRoute(req, env, s, Number(cand[1]), !!cand[2], me)

  // ---- screening and shortlisting ----
  if ((path === '/api/recruit/screening' || path === '/api/recruit/screening.csv') && method === 'GET') return screeningList(env, s, url, me, path.endsWith('.csv'))
  if (path === '/api/recruit/screening/assign' && method === 'POST') {
    if (!recruiter(me)) return denied('assign screening')
    const b = await body()
    const who = clean(b.screener, 60)
    if (who && !(await env.DB.prepare('SELECT id FROM users WHERE name = ? AND active = 1').bind(who).first())) return fail('Choose someone from the team.')
    const refs = (Array.isArray(b.refs) ? b.refs : []).map((r) => clean(r, 20)).filter(Boolean).slice(0, 200)
    let n = 0
    for (const ref of refs) {
      const e = await application(env, ref, me)
      if (!e) continue
      await env.DB.prepare('UPDATE enquiries SET screener = ? WHERE id = ?').bind(who || null, e.id).run()
      await logEvent(env, e.id, who ? `Screening assigned to ${who}` : 'Screening officer removed', me.name)
      n++
    }
    if (who && n) await notify(env, { names: [who] }, { kind: 'assigned', title: `${me.name} asked you to screen ${n} ${n === 1 ? 'application' : 'applications'}`, link: '#/screening' }, me.name)
    await logActivity(env, me.name, 'updated', 'submission', null, `${n} applications: screening ${who ? `assigned to ${who}` : 'unassigned'}`)
    return json({ ok: true, updated: n })
  }
  const scr = path.match(/^\/api\/enquiries\/((?:CV)-\d+)\/screening$/)
  if (scr && method === 'PUT') return saveScreening(req, env, s, scr[1], me, ctx)

  // ---- regret emails ----
  if (path === '/api/recruit/regret' && method === 'POST') {
    if (!recruiter(me) || !can(me, 'inbox.reply')) return denied('email candidates')
    const b = await body()
    const refs = (Array.isArray(b.refs) ? b.refs : []).map((r) => clean(r, 20)).filter(Boolean)
    if (!refs.length) return fail('Choose the applications first.')
    return json({ ok: true, ...(await sendRegrets(env, me, refs, clean(b.message, 5000, true))) })
  }

  // ---- interviews ----
  if (path === '/api/recruit/interviews' && method === 'GET') return interviewList(env, url, me)
  if (path === '/api/recruit/interviews' && method === 'POST') return saveInterview(req, env, s, null, me, ctx)
  const iv = path.match(/^\/api\/recruit\/interviews\/(\d+)(\/feedback)?$/)
  if (iv) {
    if (iv[2]) return interviewFeedback(req, env, s, Number(iv[1]), me)
    if (method === 'GET') return interviewOne(env, s, Number(iv[1]), me)
    if (method === 'PATCH') return saveInterview(req, env, s, Number(iv[1]), me, ctx)
  }

  // ---- reference checks ----
  const refs = path.match(/^\/api\/enquiries\/(CV-\d+)\/references$/)
  if (refs) {
    const e = await application(env, refs[1], me)
    if (!e) return fail('Application not found', 404)
    if (method === 'POST') {
      if (!recruiter(me)) return denied('record references')
      const b = await body()
      const name = clean(b.name, 120)
      if (!name) return fail('Enter the referee’s name.')
      await env.DB.prepare(`INSERT INTO reference_checks (enquiry_id, name, organisation, relationship, phone, email, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .bind(e.id, name, clean(b.organisation, 120) || null, clean(b.relationship, 120) || null, clean(b.phone, 40) || null, clean(b.email, 254) || null, me.name).run()
      await logEvent(env, e.id, `Referee added: ${name}`, me.name)
    } else if (method !== 'GET') return fail('Not found', 404)
    const rows = await env.DB.prepare('SELECT * FROM reference_checks WHERE enquiry_id = ? ORDER BY id').bind(e.id).all()
    return json({ ok: true, items: rows.results })
  }
  const oneRef = path.match(/^\/api\/recruit\/references\/(\d+)$/)
  if (oneRef) {
    if (!recruiter(me)) return denied('record references')
    const row = await env.DB.prepare('SELECT r.*, e.ref FROM reference_checks r JOIN enquiries e ON e.id = r.enquiry_id WHERE r.id = ?').bind(Number(oneRef[1])).first<{ id: number; enquiry_id: number; ref: string; name: string; status: string }>()
    if (!row || !(await application(env, row.ref, me))) return fail('Reference not found', 404)
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM reference_checks WHERE id = ?').bind(row.id).run()
      await logEvent(env, row.enquiry_id, `Referee removed: ${row.name}`, me.name)
      return json({ ok: true })
    }
    if (method === 'PATCH') {
      const b = await body()
      const status = ['pending', 'contacted', 'received', 'unable'].includes(String(b.status)) ? String(b.status) : row.status
      const outcome = ['positive', 'neutral', 'concerns'].includes(String(b.outcome)) ? String(b.outcome) : null
      await env.DB.prepare(`UPDATE reference_checks SET status = ?, outcome = ?, notes = ?, organisation = COALESCE(?, organisation), relationship = COALESCE(?, relationship),
          phone = COALESCE(?, phone), email = COALESCE(?, email), checked_by = ?, checked_at = ? WHERE id = ?`)
        .bind(status, outcome, clean(b.notes, 3000, true) || null, clean(b.organisation, 120) || null, clean(b.relationship, 120) || null, clean(b.phone, 40) || null,
          clean(b.email, 254) || null, me.name, nowIso(), row.id).run()
      if (status !== row.status || outcome) await logEvent(env, row.enquiry_id, `Reference from ${row.name}: ${status}${outcome ? ` (${outcome})` : ''}`, me.name)
      return json({ ok: true })
    }
  }

  // ---- document verification ----
  const docs = path.match(/^\/api\/enquiries\/(CV-\d+)\/documents$/)
  if (docs) {
    const e = await application(env, docs[1], me)
    if (!e) return fail('Application not found', 404)
    const job = e.job_id ? await env.DB.prepare('SELECT required_docs FROM jobs WHERE id = ?').bind(e.job_id).first<{ required_docs: string | null }>() : null
    const wanted = parse<string[]>(job?.required_docs, []).length ? parse<string[]>(job?.required_docs, []) : s.recruitment.documents
    type Doc = { name: string; status: string; note?: string; by?: string; at?: string }
    let items = parse<Doc[]>(e.documents, [])
    for (const n of wanted) if (!items.some((d) => d.name === n)) items.push({ name: n, status: 'missing' })
    if (method === 'PUT') {
      if (!recruiter(me)) return denied('verify documents')
      const b = await body()
      const incoming = (Array.isArray(b.items) ? b.items : []) as Doc[]
      const next: Doc[] = []
      for (const raw of incoming.slice(0, 30)) {
        const name = clean(raw?.name, 80)
        if (!name || next.some((d) => d.name === name)) continue
        const status = ['missing', 'received', 'verified', 'rejected'].includes(String(raw.status)) ? String(raw.status) : 'missing'
        const before = items.find((d) => d.name === name)
        const changed = !before || before.status !== status || (before.note ?? '') !== clean(raw.note, 300)
        next.push({ name, status, note: clean(raw.note, 300) || undefined, by: changed ? me.name : before?.by, at: changed ? nowIso() : before?.at })
        if (before && before.status !== status) await logEvent(env, e.id, `Document “${name}”: ${status}`, me.name)
      }
      items = next
      await env.DB.prepare('UPDATE enquiries SET documents = ? WHERE id = ?').bind(JSON.stringify(items), e.id).run()
    } else if (method !== 'GET') return fail('Not found', 404)
    const files = parse<{ label?: string; name: string }[]>(e.attachments, []).map((f, i) => ({ index: i, label: f.label ?? f.name, name: f.name }))
    return json({ ok: true, items, files, hasCv: !!e.cv_key })
  }

  // ---- selection and offers ----
  if (path === '/api/recruit/offers' && method === 'GET') return offerList(env, url, me)
  if (path === '/api/recruit/offers' && method === 'POST') return createOffer(req, env, s, me)
  const of = path.match(/^\/api\/recruit\/offers\/(\d+)(?:\/([a-z_]+))?$/)
  if (of) return offerRoute(req, env, s, Number(of[1]), of[2] ?? '', me, ctx)

  return fail('Not found', 404)
}

// ---------- candidate profile ----------

async function candidateRoute(req: Request, env: Env, s: Settings, id: number, pool: boolean, me: User) {
  if (!can(me, 'inbox.cv')) return denied('candidates')
  const contact = await env.DB.prepare('SELECT id, name, email, phone, tags, notes, created_at FROM contacts WHERE id = ?').bind(id).first<{ id: number; name: string; email: string; phone: string | null }>()
  if (!contact) return fail('Candidate not found', 404)
  if (req.method === 'PUT' || req.method === 'POST') {
    if (!recruiter(me)) return denied('edit candidate profiles')
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    await env.DB.prepare('INSERT INTO candidates (contact_id) VALUES (?) ON CONFLICT(contact_id) DO NOTHING').bind(id).run()
    if (pool) {
      const on = b.pool !== false
      await env.DB.prepare(`UPDATE candidates SET pool = ?, pool_note = ?, pool_added_by = CASE WHEN ? THEN ? ELSE pool_added_by END, pool_added_at = CASE WHEN ? THEN ? ELSE pool_added_at END,
          updated_by = ?, updated_at = ? WHERE contact_id = ?`).bind(on ? 1 : 0, clean(b.note, 1000, true) || null, on ? 1 : 0, me.name, on ? 1 : 0, nowIso(), me.name, nowIso(), id).run()
      await logActivity(env, me.name, 'updated', 'contact', id, `${contact.name}: ${on ? 'kept in' : 'removed from'} the talent pool`)
    } else {
      const t = (k: string, max = 2000) => clean(b[k], max, true) || null
      await env.DB.prepare(`UPDATE candidates SET location = ?, education = ?, experience = ?, skills = ?, certifications = ?, linkedin = ?, portfolio = ?, summary = ?,
          updated_by = ?, updated_at = ? WHERE contact_id = ?`).bind(clean(b.location, 120) || null, t('education'), t('experience'), t('skills'), t('certifications'),
        clean(b.linkedin, 300) || null, clean(b.portfolio, 300) || null, t('summary', 3000), me.name, nowIso(), id).run()
      await logActivity(env, me.name, 'updated', 'contact', id, `${contact.name}: candidate profile updated`)
    }
  } else if (req.method !== 'GET') return fail('Not found', 404)

  const profile = await env.DB.prepare('SELECT * FROM candidates WHERE contact_id = ?').bind(id).first<Record<string, unknown>>()
  const scope = inboxScope(me)
  const apps = await env.DB.prepare(`SELECT e.id, e.ref, e.status, e.stage, e.rating, e.owner, e.source, e.created_at, e.details, e.cv_key IS NOT NULL AS has_cv, e.cv_name,
      e.screen_score, e.screen_musts, e.screen_decision, e.screen_reason, e.screened_by, e.regret_sent_at, j.id AS job_id, j.title AS job, j.ref AS job_ref, j.department,
      (SELECT o.status FROM offers o WHERE o.enquiry_id = e.id ORDER BY o.id DESC LIMIT 1) AS offer,
      (SELECT o.id FROM offers o WHERE o.enquiry_id = e.id ORDER BY o.id DESC LIMIT 1) AS offer_id
    FROM enquiries e LEFT JOIN jobs j ON j.id = e.job_id WHERE e.contact_id = ? AND e.form = 'cv'${scope.sql ? ` AND ${scope.sql}` : ''} ORDER BY e.created_at DESC`)
    .bind(id, ...scope.binds).all<Record<string, unknown> & { id: number; details: string | null; stage: string | null; status: 'new' }>()
  // What they told us when they applied fills any gap in the profile.
  const said: Record<string, string> = {}
  for (const a of [...apps.results].reverse()) Object.assign(said, parse<Record<string, string>>(a.details, {}))
  const ids = apps.results.map((a) => a.id)
  const interviews = ids.length ? (await env.DB.prepare(`SELECT t.id, t.title, t.kind, t.round, t.due_on, t.due_time, t.format, t.assignee, t.done_at, t.attendance, e.ref, j.title AS job,
      (SELECT COUNT(*) FROM interview_feedback f WHERE f.task_id = t.id) AS feedback,
      (SELECT ROUND(AVG(CASE f.recommendation WHEN 'strong_yes' THEN 4 WHEN 'yes' THEN 3 WHEN 'maybe' THEN 2 WHEN 'no' THEN 1 END), 1) FROM interview_feedback f WHERE f.task_id = t.id) AS rec
    FROM tasks t JOIN enquiries e ON e.id = t.enquiry_id LEFT JOIN jobs j ON j.id = e.job_id
    WHERE t.enquiry_id IN (${ids.map(() => '?').join(',')}) AND t.kind IN ('interview', 'assessment') ORDER BY t.due_on DESC, t.due_time DESC`).bind(...ids).all()).results : []
  // Possible duplicates: the same phone number or the same name under another email.
  const digits = (contact.phone ?? '').replace(/\D/g, '').slice(-9)
  const dupes = await env.DB.prepare(`SELECT c.id, c.name, c.email, c.phone, (SELECT COUNT(*) FROM enquiries e WHERE e.contact_id = c.id AND e.form = 'cv') AS applications
    FROM contacts c WHERE c.id <> ? AND (LOWER(TRIM(c.name)) = LOWER(TRIM(?)) OR (? <> '' AND LENGTH(?) >= 9 AND REPLACE(REPLACE(REPLACE(c.phone, ' ', ''), '-', ''), '+', '') LIKE '%' || ?)) LIMIT 5`)
    .bind(id, contact.name, digits, digits, digits).all()
  return json({
    ok: true, contact, profile: profile ?? null,
    from_applications: { location: said.Location ?? '', education: said['Highest qualification'] ?? '', experience: said['Years of experience'] ?? '', linkedin: said['LinkedIn or portfolio'] ?? said.LinkedIn ?? '', field: said['Career field'] ?? '' },
    applications: apps.results.map(({ details: _d, ...a }) => ({ ...a, stage: stageOf(s, { form: 'cv', stage: a.stage, status: a.status }) })),
    interviews, duplicates: dupes.results,
    canMerge: can(me, 'contacts.delete'),
  })
}

// ---------- screening ----------

type ScreenResult = Record<string, 'meets' | 'not' | number>
/** Answers hidden in blind screening: anything that points to who the person is rather than what they can do. */
const PERSONAL = /\b(age|born|birth|gender|sex|marital|married|family|children|religio|tribe|ethnic|nationality|citizen|photo|disab|health|name|email|phone|address|linkedin|portfolio)/i

async function screeningList(env: Env, s: Settings, url: URL, me: User, csv: boolean) {
  if (csv && !can(me, 'inbox.export') && !can(me, 'jobs.manage')) return denied('export')
  const jobParam = url.searchParams.get('job') ?? ''
  const job = Number(jobParam) ? await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(Number(jobParam)).first<{ id: number; title: string; ref: string | null; screening: string | null; criteria: string | null; required_docs: string | null; qualifications: string | null; education: string | null; experience: string | null }>() : null
  if (Number(jobParam) && !job) return fail('Vacancy not found', 404)
  const scope = inboxScope(me)
  const where = [`e.form = 'cv'`, job ? 'e.job_id = ?' : 'e.job_id IS NULL']
  const binds: unknown[] = job ? [job.id] : []
  if (scope.sql) { where.push(scope.sql); binds.push(...scope.binds) }
  const show = url.searchParams.get('show') ?? 'active'
  if (show === 'active') where.push(`e.status NOT IN ('won', 'lost', 'closed')`)
  if (show === 'todo') where.push(`e.screened_at IS NULL AND e.status NOT IN ('won', 'lost', 'closed')`)
  if (show === 'shortlist') where.push(`e.screen_decision = 'shortlist'`)
  if (show === 'knockout') where.push(`e.knockouts IS NOT NULL AND e.status NOT IN ('won', 'lost', 'closed')`)
  if (url.searchParams.get('mine') === '1') { where.push('e.screener = ?'); binds.push(me.name) }
  const rows = await env.DB.prepare(`SELECT e.ref, e.status, e.stage, e.rating, e.created_at, e.owner, e.source, e.screener, e.screening, e.screen_score, e.screen_musts, e.screen_decision,
      e.screen_reason, e.screened_by, e.screened_at, e.regret_sent_at, e.cv_key IS NOT NULL AS has_cv, e.details, e.knockouts, c.id AS contact_id, c.name, c.email, c.phone
    FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE ${where.join(' AND ')} ORDER BY e.screened_at IS NOT NULL, e.created_at LIMIT 500`).bind(...binds)
    .all<Record<string, unknown> & { details: string | null; screening: string | null; knockouts: string | null; stage: string | null; status: 'new' }>()
  // Blind screening: no names, contact details or personal answers until the application is screened (never in the CSV).
  const blind = s.recruitment.blindScreening && !csv && url.searchParams.get('reveal') !== '1'
  const criteria = screeningOf(s, job)
  const items = rows.results.map(({ details, screening, knockouts, ...rest }): Record<string, unknown> & { stage: string | null; screening: ScreenResult } => {
    const d = parse<Record<string, string>>(details, {})
    const r: Record<string, unknown> & { status: 'new'; stage: string | null } = rest
    const hide = blind && !r.screened_at
    const answers = Object.fromEntries(Object.entries(d).filter(([k]) => !['Location', 'Highest qualification', 'Years of experience', 'Screening', 'Career field', 'Source'].includes(k) && !(hide && PERSONAL.test(k))))
    return { ...r, stage: stageOf(s, { form: 'cv', stage: r.stage, status: r.status }), screening: parse<ScreenResult>(screening, {}),
      location: hide ? '' : d.Location ?? '', qualification: d['Highest qualification'] ?? '', experience: d['Years of experience'] ?? '', flags: d.Screening ?? '',
      knockouts: parse<string[]>(knockouts, []), answers,
      ...(hide ? { name: `Applicant ${r.ref}`, email: '', phone: '', contact_id: null, blind: true } : {}) }
  })
  if (csv) {
    const head = ['Reference', 'Name', 'Email', 'Phone', 'Location', 'Qualification', 'Experience', 'Source', 'Stage', ...criteria.map((c) => c.label), 'Must-haves met', 'Score (1-5)', 'Decision', 'Reason', 'Screened by', 'Screened on', 'Screening officer']
    const cell = (v: unknown) => { const t = String(v ?? '').replace(/"/g, '""'); return /[",\n]/.test(t) ? `"${t}"` : t }
    const out = [head, ...items.map((r) => [r.ref, r.name, r.email, r.phone, r.location, r.qualification, r.experience, r.source, s.recruitment.stages.find((x) => x.key === r.stage)?.label ?? r.stage,
      ...criteria.map((c) => { const v = r.screening[c.label]; return v === 'meets' ? 'Meets' : v === 'not' ? 'Does not meet' : v ?? '' }),
      r.screen_musts, r.screen_score, r.screen_decision === 'shortlist' ? 'Shortlisted' : r.screen_decision === 'reject' ? 'Not progressing' : r.screen_decision === 'hold' ? 'On hold' : '',
      r.screen_reason, r.screened_by, String(r.screened_at ?? '').slice(0, 10), r.screener])].map((row) => row.map(cell).join(',')).join('\r\n')
    await logActivity(env, me.name, 'exported', 'job', job?.id ?? null, `Exported screening results${job ? ` for ${job.title}` : ''} (${items.length} rows)`)
    return new Response(`﻿${out}`, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="screening-${job?.ref ?? 'general'}-${today()}.csv"` } })
  }
  const jobs = await env.DB.prepare(`SELECT j.id, j.title, j.ref, j.status,
      (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.screened_at IS NULL AND e.status NOT IN ('won','lost','closed')) AS to_screen,
      (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.screen_decision = 'shortlist') AS shortlisted
    FROM jobs j WHERE j.status IN ('open', 'paused', 'closed') ORDER BY CASE j.status WHEN 'open' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, j.published_at DESC LIMIT 100`).all()
  const general = await env.DB.prepare(`SELECT COUNT(*) AS n FROM enquiries WHERE form = 'cv' AND job_id IS NULL AND screened_at IS NULL AND status NOT IN ('won','lost','closed')`).first<{ n: number }>()
  return json({
    ok: true, job: job ? { id: job.id, title: job.title, ref: job.ref, education: job.education, qualifications: job.qualifications, experience: job.experience } : null,
    criteria, items, jobs: jobs.results, generalToScreen: general?.n ?? 0, canEdit: recruiter(me), canEmail: can(me, 'inbox.reply'), blind,
  })
}

async function saveScreening(req: Request, env: Env, s: Settings, ref: string, me: User, ctx: ExecutionContext) {
  if (!recruiter(me)) return denied('screen applications')
  let e = await application(env, ref, me)
  if (!e) return fail('Application not found', 404)
  const job = e.job_id ? await env.DB.prepare('SELECT title, screening FROM jobs WHERE id = ?').bind(e.job_id).first<{ title: string; screening: string | null }>() : null
  const criteria = screeningOf(s, job)
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const raw = (b.results ?? {}) as Record<string, unknown>
  const results: ScreenResult = {}
  for (const c of criteria) {
    const v = raw[c.label]
    if (c.kind === 'must' && (v === 'meets' || v === 'not')) results[c.label] = v
    if (c.kind === 'rating' && Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 5) results[c.label] = Number(v)
  }
  const ratings = Object.values(results).filter((v): v is number => typeof v === 'number')
  const musts = criteria.filter((c) => c.kind === 'must')
  const met = musts.filter((c) => results[c.label] === 'meets').length
  const decision = ['shortlist', 'hold', 'reject'].includes(String(b.decision)) ? String(b.decision) : null
  const reason = clean(b.reason, 1000, true)
  if (decision === 'reject' && !reason) return fail('Give a reason for not progressing this application. It is kept for the record.')
  const screener = typeof b.screener === 'string' ? clean(b.screener, 60) : e.screener ?? null
  const score = ratings.length ? Math.round((ratings.reduce((x, y) => x + y, 0) / ratings.length) * 10) / 10 : null
  const before = e.screen_decision ?? null
  const now = nowIso()
  await env.DB.prepare(`UPDATE enquiries SET screening = ?, screen_score = ?, screen_musts = ?, screen_decision = ?, screen_reason = ?, screener = ?, screened_by = ?, screened_at = ?, updated_at = ? WHERE id = ?`)
    .bind(JSON.stringify(results), score, musts.length ? `${met}/${musts.length}` : null, decision, reason || null, screener || null, me.name, now, now, e.id).run()
  const word = decision === 'shortlist' ? 'Shortlisted' : decision === 'reject' ? 'Not progressing' : decision === 'hold' ? 'On hold' : 'Screened'
  await logEvent(env, e.id, `${word}${score != null ? ` · screening score ${score}` : ''}${musts.length ? ` · must-haves ${met}/${musts.length}` : ''}${reason ? ` · ${reason}` : ''}`, me.name)
  await logActivity(env, me.name, 'updated', 'submission', e.ref, `${e.ref}: ${word.toLowerCase()} at screening${reason ? ` (${reason})` : ''}`)
  if (screener && screener !== e.screener && screener !== me.name) await notify(env, { names: [screener] }, { kind: 'assigned', title: `${me.name} asked you to screen ${e.name}`, link: `#/${e.ref}` }, me.name)
  // Move the application along, unless asked not to.
  if (b.move !== false && decision !== before) {
    const cur = s.recruitment.stages.find((x) => x.key === stageOf(s, e!))
    const to = decision === 'shortlist' ? stageWith(s, 'shortlisted', 'in_progress') : decision === 'reject' ? s.recruitment.stages.find((x) => x.status === 'lost')?.key
      : cur?.status === 'new' ? stageWith(s, 'screening', 'contacted') : null
    if (to && to !== cur?.key) { await updateEnquiry(env, e, { stage: to }, me.name, ctx); e = (await getEnquiry(env, e.ref)) ?? e }
  }
  let warning = ''
  if (typeof b.email === 'string' && b.email.trim() && can(me, 'inbox.reply')) {
    const sent = await replyToContact(env, e, clean(b.email, 20000, true), me.name)
    if (sent.status === 'failed') warning = `Saved, but the email could not be sent: ${sent.error}`
    else if (decision === 'reject') await env.DB.prepare('UPDATE enquiries SET regret_sent_at = ? WHERE id = ?').bind(nowIso(), e.id).run()
  }
  return json({ ok: true, score, musts: musts.length ? `${met}/${musts.length}` : null, warning })
}

// ---------- interviews ----------

const IV_SELECT = `SELECT t.*, e.ref, e.contact_id AS cid, c.name AS candidate, c.email AS candidate_email, j.title AS job, j.ref AS job_ref, j.id AS jid,
  (SELECT COUNT(*) FROM interview_feedback f WHERE f.task_id = t.id) AS feedback,
  (SELECT COUNT(*) FROM interview_feedback f WHERE f.task_id = t.id AND f.author = ?) AS mine
  FROM tasks t LEFT JOIN enquiries e ON e.id = t.enquiry_id LEFT JOIN contacts c ON c.id = e.contact_id LEFT JOIN jobs j ON j.id = COALESCE(t.job_id, e.job_id)`
type Interview = { id: number; title: string; kind: string; assignee: string | null; panel: string | null; created_by: string | null; enquiry_id: number | null; job_id: number | null; jid: number | null; ref: string | null; candidate: string | null; due_on: string | null; due_time: string | null; round: string | null; done_at: string | null }
const panelOf = (t: { panel: string | null; assignee: string | null }) => [...new Set([t.assignee, ...parse<string[]>(t.panel, [])].filter(Boolean) as string[])]
const onPanel = (t: { panel: string | null; assignee: string | null }, me: User) => panelOf(t).includes(me.name)
const seesAllInterviews = (me: User) => can(me, 'tasks.all') || can(me, 'jobs.manage')

async function interviewList(env: Env, url: URL, me: User) {
  const where = [`t.kind IN ('interview', 'assessment')`]
  const binds: unknown[] = [me.name]
  const when = url.searchParams.get('when') ?? 'upcoming'
  const d = today()
  if (when === 'upcoming') { where.push(`t.done_at IS NULL AND COALESCE(t.attendance, '') <> 'cancelled' AND (t.due_on IS NULL OR t.due_on >= ?)`); binds.push(addDays(d, -1)) }
  if (when === 'feedback') where.push(`t.due_on <= '${d}' AND COALESCE(t.attendance, '') NOT IN ('cancelled', 'no_show')`)
  if (when === 'past') { where.push(`(t.done_at IS NOT NULL OR t.due_on < ? OR t.attendance = 'cancelled')`); binds.push(d) }
  const job = Number(url.searchParams.get('job')) || 0
  if (job) { where.push('COALESCE(t.job_id, e.job_id) = ?'); binds.push(job) }
  const round = clean(url.searchParams.get('round') ?? '', 40)
  if (round) { where.push('t.round = ?'); binds.push(round) }
  if (url.searchParams.get('who') !== 'all' || !seesAllInterviews(me)) { where.push(`(t.assignee = ? OR t.panel LIKE ? OR t.created_by = ?)`); binds.push(me.name, `%${JSON.stringify(me.name)}%`, me.name) }
  const order = when === 'past' ? 't.due_on DESC, t.due_time DESC' : 't.due_on IS NULL, t.due_on, t.due_time'
  const rows = await env.DB.prepare(`${IV_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 300`).bind(...binds).all<Interview & { feedback: number; mine: number }>()
  let items = rows.results.map((t) => ({ ...t, panel: panelOf(t), onPanel: onPanel(t, me) }))
  // "Needs feedback": interviews that happened where I'm on the panel and haven't written mine.
  if (when === 'feedback') items = items.filter((t) => t.onPanel && !t.mine)
  return json({ ok: true, items, today: d, canSchedule: recruiter(me), all: seesAllInterviews(me) })
}

async function interviewOne(env: Env, s: Settings, id: number, me: User) {
  const t = await env.DB.prepare(`${IV_SELECT} WHERE t.id = ?`).bind(me.name, id).first<Interview & { feedback: number; mine: number }>()
  if (!t || !['interview', 'assessment'].includes(t.kind)) return fail('Interview not found', 404)
  if (!seesAllInterviews(me) && !onPanel(t, me) && t.created_by !== me.name) return fail('Interview not found', 404)
  const job = t.jid ? await env.DB.prepare('SELECT criteria FROM jobs WHERE id = ?').bind(t.jid).first<{ criteria: string | null }>() : null
  const all = (await env.DB.prepare('SELECT author, scores, recommendation, notes, updated_at FROM interview_feedback WHERE task_id = ? ORDER BY updated_at').bind(id).all<{ author: string; scores: string }>()).results
    .map((f) => ({ ...f, scores: parse<Record<string, number>>(f.scores, {}) }))
  const mine = all.find((f) => f.author === me.name) ?? null
  // Interviewers score on their own first: others' feedback shows once yours is in (managers see all).
  const visible = mine || can(me, 'jobs.manage') || can(me, 'jobs.publish') ? all : []
  return json({ ok: true, interview: { ...t, panel: panelOf(t), onPanel: onPanel(t, me) }, criteria: criteriaOf(s, job), feedback: visible, hidden: all.length - visible.length, mine,
    canEdit: recruiter(me) || t.assignee === me.name || t.created_by === me.name, canFeedback: onPanel(t, me) || can(me, 'jobs.manage') })
}

async function saveInterview(req: Request, env: Env, s: Settings, id: number | null, me: User, ctx: ExecutionContext) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const existing = id ? await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(id).first<Interview & { enquiry_id: number | null }>() : null
  if (id && (!existing || !['interview', 'assessment'].includes(existing.kind))) return fail('Interview not found', 404)
  if (existing ? !(recruiter(me) || existing.assignee === me.name || existing.created_by === me.name) : !recruiter(me)) return denied('schedule interviews')
  let e: EnquiryRow | null = null
  if (!existing) {
    e = await application(env, clean(b.ref, 20), me)
    if (!e) return fail('Choose the application first.', 404)
  }
  const round = s.recruitment.rounds.find((r) => r.key === b.round)
  const kind = round?.key === 'assessment' || b.kind === 'assessment' ? 'assessment' : 'interview'
  const date = clean(b.date, 10)
  const time = clean(b.time, 5)
  if (!existing && !DATE.test(date)) return fail('Choose the date.')
  if (time && !TIME.test(time)) return fail('Enter the time as HH:MM.')
  const team = new Set((await env.DB.prepare('SELECT name FROM users WHERE active = 1').all<{ name: string }>()).results.map((u) => u.name))
  const lead = clean(b.lead, 60) || existing?.assignee || me.name
  if (!team.has(lead)) return fail('Choose who leads the interview from the team.')
  const panel = [...new Set((Array.isArray(b.panel) ? b.panel : []).map((x) => clean(x, 60)).filter((n) => n && team.has(n) && n !== lead))].slice(0, 10)
  const format = ['physical', 'virtual', 'phone'].includes(String(b.format)) ? String(b.format) : 'physical'
  const link = clean(b.link, 500)
  if (link && !/^https?:\/\//i.test(link)) return fail('The meeting link should start with https://')
  const fields = {
    kind, round: round?.key ?? null, due_on: DATE.test(date) ? date : existing?.due_on ?? null, due_time: time || null, format, meeting_link: link || null,
    location: clean(b.location, 200) || null, panel: JSON.stringify(panel), assignee: lead, questions: clean(b.questions, 4000, true) || null, notes: clean(b.notes, 2000, true) || null,
  }
  const label = round?.label ?? (kind === 'assessment' ? 'Assessment' : 'Interview')
  if (existing) {
    const attendance = ['attended', 'no_show', 'cancelled'].includes(String(b.attendance)) ? String(b.attendance) : b.attendance === '' ? null : undefined
    const sets = Object.keys(fields).map((k) => `${k} = ?`)
    const vals: unknown[] = Object.values(fields)
    if (attendance !== undefined) { sets.push('attendance = ?', 'done_at = CASE WHEN ? IN (\'attended\', \'no_show\', \'cancelled\') THEN COALESCE(done_at, ?) ELSE NULL END', 'done_by = ?'); vals.push(attendance, attendance, nowIso(), me.name) }
    await env.DB.prepare(`UPDATE tasks SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).bind(...vals, nowIso(), existing.id).run()
    const newly = [lead, ...panel].filter((n) => !panelOf(existing).includes(n) && n !== me.name)
    if (newly.length) await notify(env, { names: newly }, { kind: 'task', title: `${me.name} added you to an interview: ${existing.title}`, body: [fields.due_on, fields.due_time].filter(Boolean).join(' at '), link: `#/interviews/${existing.id}` }, me.name)
    if (existing.enquiry_id) {
      const what = attendance === 'cancelled' ? `${label} cancelled` : attendance === 'no_show' ? `${label}: did not attend` : attendance === 'attended' ? `${label} took place` : `${label} updated (${[fields.due_on, fields.due_time].filter(Boolean).join(' at ')})`
      await logEvent(env, existing.enquiry_id, what, me.name)
    }
    if (existing.ref) await logActivity(env, me.name, 'updated', 'submission', existing.ref, `${existing.ref}: ${label.toLowerCase()} updated`)
    return json({ ok: true, id: existing.id })
  }
  const title = clean(b.title, 200) || `${label}: ${e!.name}`
  const res = await env.DB.prepare(`INSERT INTO tasks (title, kind, round, due_on, due_time, format, meeting_link, location, panel, assignee, questions, notes, enquiry_id, contact_id, job_id, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(title, kind, fields.round, fields.due_on, fields.due_time, format, fields.meeting_link, fields.location, fields.panel, lead,
    fields.questions, fields.notes, e!.id, e!.contact_id, e!.job_id, me.name).run()
  const newId = Number(res.meta.last_row_id)
  const when = [fields.due_on, fields.due_time].filter(Boolean).join(' at ')
  await logEvent(env, e!.id, `${label} scheduled for ${when}${panel.length ? ` · panel: ${[lead, ...panel].join(', ')}` : ` with ${lead}`}`, me.name)
  await logActivity(env, me.name, 'created', 'submission', e!.ref, `${e!.ref}: ${label.toLowerCase()} scheduled (${when})`)
  await notify(env, { names: [lead, ...panel] }, { kind: 'task', title: `${label} with ${e!.name}`, body: `${when}${e!.job_id ? '' : ''} · you are on the panel`, link: `#/interviews/${newId}` }, me.name)
  // The application moves to the interview (or assessment) stage, unless asked not to.
  if (b.move !== false) {
    const to = kind === 'assessment' ? stageWith(s, 'assessment', 'in_progress') : stageWith(s, 'interview', 'in_progress')
    const cur = s.recruitment.stages.find((x) => x.key === stageOf(s, e!))
    if (to && to !== cur?.key && cur && !['won', 'lost', 'closed'].includes(cur.status)) { await updateEnquiry(env, e!, { stage: to }, me.name, ctx); e = (await getEnquiry(env, e!.ref)) ?? e }
  }
  let warning = ''
  if (typeof b.email === 'string' && b.email.trim() && can(me, 'inbox.reply')) {
    const sent = await replyToContact(env, e!, clean(b.email, 20000, true), me.name)
    if (sent.status === 'failed') warning = `The interview was saved, but the invitation could not be sent: ${sent.error}`
  }
  return json({ ok: true, id: newId, warning }, 201)
}

async function interviewFeedback(req: Request, env: Env, s: Settings, id: number, me: User) {
  const t = await env.DB.prepare(`SELECT t.*, e.ref, e.id AS eid, COALESCE(t.job_id, e.job_id) AS jid FROM tasks t LEFT JOIN enquiries e ON e.id = t.enquiry_id WHERE t.id = ?`).bind(id)
    .first<Interview & { eid: number | null }>()
  if (!t || !['interview', 'assessment'].includes(t.kind)) return fail('Interview not found', 404)
  if (req.method !== 'PUT') return interviewOne(env, s, id, me)
  if (!onPanel(t, me) && !can(me, 'jobs.manage')) return denied('give feedback on this interview')
  const job = t.jid ? await env.DB.prepare('SELECT criteria FROM jobs WHERE id = ?').bind(t.jid).first<{ criteria: string | null }>() : null
  const criteria = criteriaOf(s, job)
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const raw = (b.scores ?? {}) as Record<string, unknown>
  const scores = Object.fromEntries(criteria.map((c) => [c, Number(raw[c])]).filter(([, v]) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5))
  const recommendation = RECOMMENDATIONS.find((r) => r === b.recommendation) ?? null
  const notes = clean(b.notes, 4000, true)
  if (!Object.keys(scores).length && !recommendation && !notes) return fail('Add scores, a recommendation or notes.')
  await env.DB.prepare(`INSERT INTO interview_feedback (task_id, author, scores, recommendation, notes) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(task_id, author) DO UPDATE SET scores = excluded.scores, recommendation = excluded.recommendation, notes = excluded.notes, updated_at = ?`)
    .bind(id, me.name, JSON.stringify(scores), recommendation, notes || null, nowIso()).run()
  // The interview has happened once feedback arrives.
  await env.DB.prepare(`UPDATE tasks SET attendance = COALESCE(attendance, 'attended') WHERE id = ?`).bind(id).run()
  if (t.eid) await logEvent(env, t.eid, `Interview feedback from ${me.name}${recommendation ? `: ${recommendation.replace('_', ' ')}` : ''}`, me.name)
  if (t.ref) await logActivity(env, me.name, 'updated', 'submission', t.ref, `${t.ref}: interview feedback submitted`)
  if (t.created_by && t.created_by !== me.name) await notify(env, { names: [t.created_by] }, { kind: 'done', title: `${me.name} sent feedback: ${t.title}`, link: `#/interviews/${id}` }, me.name)
  return interviewOne(env, s, id, me)
}

// ---------- offers ----------

const OFFER_NAME: Record<string, string> = { selection: 'Pending selection', approval: 'Awaiting approval', prepared: 'Offer prepared', sent: 'Offer sent', accepted: 'Offer accepted', declined: 'Offer declined', withdrawn: 'Withdrawn' }
export type OfferRow = { id: number; enquiry_id: number; job_id: number | null; status: string; position: string | null; salary: number | null; currency: string | null; salary_period: string | null
  start_date: string | null; expiry_date: string | null; recommendation: string | null; recommended_by: string | null; approver: string | null; approved_by: string | null
  letter: string | null; onboarding: string | null; created_by: string | null; ref: string; name: string; email: string; job: string | null; department: string | null }
export const OFFER_SELECT = `SELECT o.*, e.ref, e.contact_id, c.name, c.email, j.title AS job, j.ref AS job_ref, j.department FROM offers o JOIN enquiries e ON e.id = o.enquiry_id
  JOIN contacts c ON c.id = e.contact_id LEFT JOIN jobs j ON j.id = o.job_id`

async function offerList(env: Env, url: URL, me: User) {
  if (!can(me, 'recruit.offers') && !can(me, 'jobs.publish')) return denied('offers')
  const status = clean(url.searchParams.get('status') ?? '', 20)
  const where: string[] = []
  const binds: unknown[] = []
  if (status === 'active') where.push(`o.status IN ('selection', 'approval', 'prepared', 'sent')`)
  else if (status === 'onboarding') where.push(`o.status = 'accepted' AND o.completed_at IS NULL`)
  else if (OFFER_NAME[status]) { where.push('o.status = ?'); binds.push(status) }
  const rows = await env.DB.prepare(`${OFFER_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY o.updated_at DESC LIMIT 300`).bind(...binds).all<OfferRow>()
  const counts = await env.DB.prepare(`SELECT status, COUNT(*) AS n, SUM(CASE WHEN status = 'accepted' AND completed_at IS NULL THEN 1 ELSE 0 END) AS onboarding FROM offers GROUP BY status`).all<{ status: string; n: number; onboarding: number }>()
  const salaries = can(me, 'recruit.offers')
  return json({ ok: true, items: rows.results.map((o) => ({ ...o, letter: undefined, onboarding: parse(o.onboarding, []), salary: salaries ? o.salary : null })), counts: counts.results, names: OFFER_NAME,
    canManage: can(me, 'recruit.offers'), canApprove: can(me, 'jobs.publish') })
}

async function createOffer(req: Request, env: Env, s: Settings, me: User) {
  if (!can(me, 'recruit.offers') && !can(me, 'jobs.manage')) return denied('select candidates')
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const e = await application(env, clean(b.ref, 20), me)
  if (!e) return fail('Application not found', 404)
  const open = await env.DB.prepare(`SELECT id FROM offers WHERE enquiry_id = ? AND status IN ('selection', 'approval', 'prepared', 'sent', 'accepted')`).bind(e.id).first<{ id: number }>()
  if (open) return json({ ok: true, id: open.id, existing: true })
  const job = e.job_id ? await env.DB.prepare('SELECT title, currency, salary_period, salary_max, approver FROM jobs WHERE id = ?').bind(e.job_id).first<{ title: string; currency: string | null; salary_period: string | null; salary_max: number | null; approver: string | null }>() : null
  const recommendation = clean(b.recommendation, 3000, true)
  if (!recommendation) return fail('Write why this candidate is recommended. It is kept with the decision.')
  const res = await env.DB.prepare(`INSERT INTO offers (enquiry_id, job_id, status, position, currency, salary_period, recommendation, recommended_by, approver, created_by)
    VALUES (?, ?, 'selection', ?, ?, ?, ?, ?, ?, ?)`).bind(e.id, e.job_id, clean(b.position, 120) || job?.title || null, job?.currency || s.recruitment.currency, job?.salary_period || 'month',
    recommendation, me.name, clean(b.approver, 60) || job?.approver || null, me.name).run()
  const id = Number(res.meta.last_row_id)
  await logEvent(env, e.id, `Selected as the preferred candidate${job ? ` for ${job.title}` : ''}: ${recommendation}`, me.name)
  await logActivity(env, me.name, 'created', 'submission', e.ref, `${e.ref}: selected as the preferred candidate`)
  return json({ ok: true, id }, 201)
}

async function offerRoute(req: Request, env: Env, s: Settings, id: number, action: string, me: User, ctx: ExecutionContext) {
  if (!can(me, 'recruit.offers') && !can(me, 'jobs.publish') && !can(me, 'jobs.manage')) return denied('offers')
  const o = await env.DB.prepare(`${OFFER_SELECT} WHERE o.id = ?`).bind(id).first<OfferRow>()
  if (!o) return fail('Offer not found', 404)
  const e = await application(env, o.ref, me)
  if (!e) return fail('Offer not found', 404)
  const manage = can(me, 'recruit.offers')
  const approve = can(me, 'jobs.publish')
  const b = req.method === 'GET' ? {} : ((await req.json().catch(() => ({}))) as Record<string, unknown>)
  const now = nowIso()
  const vars = (x: OfferRow) => ({ name: x.name, position: x.position ?? x.job ?? '', department: x.department ?? '', salary: moneyText(x.salary, x.currency, x.salary_period),
    start_date: longDate(x.start_date), expiry_date: longDate(x.expiry_date), my_name: me.name, ref: x.ref, job: x.job ?? x.position ?? '' })
  const set = async (sql: string, ...v: unknown[]) => env.DB.prepare(`UPDATE offers SET ${sql}, updated_at = ? WHERE id = ?`).bind(...v, now, id).run()
  const team = [o.created_by, o.recommended_by]
  const say = async (text: string) => { await logEvent(env, o.enquiry_id, text, me.name); await logActivity(env, me.name, 'updated', 'submission', o.ref, `${o.ref}: ${text}`) }

  if (req.method === 'GET' && !action) {
    if (!manage && !approve) return denied('offers')
    const onboarding = parse<{ item: string; done: boolean }[]>(o.onboarding, [])
    return json({ ok: true, offer: { ...o, salary: manage || approve ? o.salary : null, onboarding }, names: OFFER_NAME, canManage: manage, canApprove: approve,
      needsApproval: s.recruitment.offerApproval, draftLetter: fillVars(s.recruitment.offerLetter, s, vars(o)), draftEmail: fillVars(s.recruitment.emails.offer, s, vars(o)) })
  }
  if (req.method === 'PATCH' && !action) {
    if (!manage) return denied('change offers')
    if (!['selection', 'approval', 'prepared'].includes(o.status)) return fail('An offer that was sent can’t be changed. Withdraw it and make a new one.')
    const salary = Math.round(Number(String(b.salary ?? '').replace(/[^\d.]/g, '')))
    const date = (k: string) => (DATE.test(clean(b[k], 10)) ? clean(b[k], 10) : null)
    if (date('expiry_date') && date('expiry_date')! < today()) return fail('The offer expiry date has passed.')
    await set(`position = ?, salary = ?, currency = ?, salary_period = ?, start_date = ?, expiry_date = ?, recommendation = COALESCE(?, recommendation), approver = ?, letter = COALESCE(?, letter)`,
      clean(b.position, 120) || o.position, salary > 0 ? salary : null, clean(b.currency, 6).toUpperCase() || o.currency, b.salary_period === 'year' ? 'year' : 'month',
      date('start_date'), date('expiry_date'), clean(b.recommendation, 3000, true) || null, clean(b.approver, 60) || null, typeof b.letter === 'string' ? clean(b.letter, 20000, true) || null : null)
    return json({ ok: true })
  }
  if (req.method === 'PUT' && action === 'onboarding') {
    if (!manage) return denied('track onboarding')
    if (o.status !== 'accepted') return fail('Onboarding starts once the offer is accepted.')
    const before = parse<{ item: string; done: boolean; by?: string; at?: string; note?: string }[]>(o.onboarding, [])
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 40).map((raw) => {
      const x = (raw ?? {}) as Record<string, unknown>
      const item = clean(x.item, 120)
      const was = before.find((p) => p.item === item)
      const done = x.done === true
      return item ? { item, done, note: clean(x.note, 300) || undefined, by: done ? (was?.done ? was.by : me.name) : undefined, at: done ? (was?.done ? was.at : now) : undefined } : null
    }).filter(Boolean)
    await set('onboarding = ?', JSON.stringify(items))
    return json({ ok: true, items })
  }
  if (req.method !== 'POST') return fail('Not found', 404)
  const note = clean(b.note, 1000, true)
  const letterNow = o.letter || fillVars(s.recruitment.offerLetter, s, vars(o))
  switch (action) {
    case 'submit': {
      if (!manage) return denied('prepare offers')
      if (o.status !== 'selection') return fail('This offer is not waiting to be submitted.')
      if (!o.salary || !o.start_date) return fail('Add the salary and the expected start date first.')
      if (!s.recruitment.offerApproval || approve) {
        await set(`status = 'prepared', approved_by = ?, approved_at = ?, letter = ?`, me.name, now, letterNow)
        await say(`Offer prepared${approve && s.recruitment.offerApproval ? ' and approved' : ''}`)
        return json({ ok: true, status: 'prepared' })
      }
      await set(`status = 'approval'`)
      await say(`Selection sent for approval${note ? `: ${note}` : ''}`)
      const n = { kind: 'approval', title: `Approve the selection: ${o.name} for ${o.position ?? o.job ?? 'a vacancy'}`, body: `Sent by ${me.name}`, link: `#/offers/${id}` }
      if (o.approver) await notify(env, { names: [o.approver] }, n, me.name)
      else await notify(env, { perm: 'jobs.publish' }, n, me.name)
      return json({ ok: true, status: 'approval' })
    }
    case 'approve': case 'reject': {
      if (!approve) return denied('approve hiring decisions')
      if (o.status !== 'approval' && !(o.status === 'selection' && action === 'approve')) return fail('This selection is not waiting for approval.')
      if (action === 'approve') {
        if (!o.salary || !o.start_date) return fail('Add the salary and the expected start date first.')
        await set(`status = 'prepared', approved_by = ?, approved_at = ?, approval_note = ?, letter = ?`, me.name, now, note || null, letterNow)
        await say(`Selection approved${note ? `: ${note}` : ''}`)
        await notify(env, { names: team }, { kind: 'approved', title: `Approved: offer to ${o.name}`, body: 'The offer letter is ready to send.', link: `#/offers/${id}` }, me.name)
        return json({ ok: true, status: 'prepared' })
      }
      if (!note) return fail('Say why, so the recruiter knows what to change.')
      await set(`status = 'selection', approval_note = ?`, note)
      await say(`Selection returned: ${note}`)
      await notify(env, { names: team }, { kind: 'returned', title: `Returned: selection of ${o.name}`, body: note, link: `#/offers/${id}` }, me.name)
      return json({ ok: true, status: 'selection' })
    }
    case 'send': {
      if (!manage) return denied('send offers')
      if (o.status !== 'prepared') return fail(o.status === 'approval' ? 'The selection is still waiting for approval.' : 'Prepare the offer first.')
      if (!o.expiry_date) return fail('Set the date the offer expires.')
      const letter = typeof b.letter === 'string' && b.letter.trim() ? clean(b.letter, 20000, true) : letterNow
      let warning = ''
      if (b.email !== false) {
        if (!can(me, 'inbox.reply')) return denied('email candidates')
        const text = `${clean(b.message, 5000, true) || fillVars(s.recruitment.emails.offer, s, vars(o))}\n\n---\n\n${letter}`
        const sent = await replyToContact(env, e, text, me.name)
        if (sent.status === 'failed') return fail(`The offer could not be emailed: ${sent.error}`)
      } else warning = 'Marked as sent. Nothing was emailed.'
      await set(`status = 'sent', sent_at = ?, letter = ?`, now, letter)
      const offerStage = stageWith(s, 'offer', 'in_progress')
      if (offerStage && offerStage !== stageOf(s, e)) await updateEnquiry(env, e, { stage: offerStage }, me.name, ctx)
      await say(`Offer sent${b.email === false ? ' (outside the portal)' : ' by email'} · expires ${o.expiry_date}`)
      return json({ ok: true, status: 'sent', warning })
    }
    case 'accept': case 'decline': {
      if (!manage) return denied('record offer responses')
      if (o.status !== 'sent') return fail('Only a sent offer can be accepted or declined.')
      return json({ ok: true, ...(await respondToOffer(env, s, o, e, action === 'accept', note, me.name, ctx)) })
    }
    case 'withdraw': {
      if (!manage) return denied('withdraw offers')
      if (['accepted', 'declined', 'withdrawn'].includes(o.status)) return fail('This offer is already final.')
      if (!note) return fail('Say why the offer is withdrawn.')
      await set(`status = 'withdrawn', response_note = ?`, note)
      await say(`${o.status === 'sent' ? 'Offer' : 'Selection'} withdrawn: ${note}`)
      return json({ ok: true, status: 'withdrawn' })
    }
    case 'complete': {
      if (!manage) return denied('complete onboarding')
      if (o.status !== 'accepted') return fail('Only an accepted offer can be completed.')
      await set('completed_at = ?', now)
      await say('Recruitment completed: onboarding finished')
      return json({ ok: true })
    }
  }
  return fail('Not found', 404)
}

/**
 * The candidate's answer to a sent offer, recorded by the team or given by the candidate from their
 * link (by = the candidate's name). Accepting marks them hired and starts the onboarding checklist.
 */
export async function respondToOffer(env: Env, s: Settings, o: OfferRow, e: EnquiryRow, accept: boolean, note: string, by: string, ctx?: ExecutionContext, fromCandidate = false) {
  const now = nowIso()
  const team = [o.created_by, o.recommended_by]
  const via = fromCandidate ? ' (by the candidate, from their link)' : ''
  const say = async (text: string) => { await logEvent(env, o.enquiry_id, text, by); await logActivity(env, by, 'updated', 'submission', o.ref, `${o.ref}: ${text}`, fromCandidate ? { source: 'website' } : {}) }
  // The employer hears the answer too, without the candidate's note.
  const tell = () => { const p = tellEmployer(env, o.enquiry_id, 'offer', { accepted: accept }); if (ctx) ctx.waitUntil(p); return ctx ? undefined : p }
  if (accept) {
    const items = s.recruitment.onboarding.map((item) => ({ item, done: false }))
    await env.DB.prepare(`UPDATE offers SET status = 'accepted', responded_at = ?, response_note = ?, onboarding = ?, updated_at = ? WHERE id = ?`).bind(now, note || null, JSON.stringify(items), now, o.id).run()
    const hired = s.recruitment.stages.find((x) => x.status === 'won')?.key
    // The employer hears of the answer below, so not also that the stage they asked for is set.
    if (hired) await updateEnquiry(env, { ...e, stage_request: null }, { stage: hired }, by, ctx)
    await say(`Offer accepted${via}${o.start_date ? ` · starts ${o.start_date}` : ''}`)
    await notify(env, { names: team }, { kind: 'approved', title: `${o.name} accepted the offer`, body: o.position ?? o.job ?? '', link: `#/offers/${o.id}` }, fromCandidate ? '' : by)
    await tell()
    // All positions filled? Suggest closing the vacancy.
    const job = o.job_id ? await env.DB.prepare(`SELECT openings, status, (SELECT COUNT(*) FROM offers x WHERE x.job_id = jobs.id AND x.status = 'accepted') AS filled FROM jobs WHERE id = ?`).bind(o.job_id).first<{ openings: number | null; status: string; filled: number }>() : null
    return { status: 'accepted', allFilled: !!job && job.status !== 'closed' && job.filled >= (job.openings || 1), jobId: o.job_id }
  }
  await env.DB.prepare(`UPDATE offers SET status = 'declined', responded_at = ?, response_note = ?, updated_at = ? WHERE id = ?`).bind(now, note || null, now, o.id).run()
  await say(`Offer declined${via}${note ? `: ${note}` : ''}`)
  await notify(env, { names: team }, { kind: 'returned', title: `${o.name} declined the offer`, body: note || undefined, link: `#/offers/${o.id}` }, fromCandidate ? '' : by)
  await tell()
  return { status: 'declined' }
}

// ---------- the recruitment overview ----------

async function overview(env: Env, s: Settings, me: User) {
  const d = today()
  const scope = inboxScope(me)
  const sc = scope.sql ? ` AND ${scope.sql}` : ''
  const q = <T>(sql: string, ...b: unknown[]) => env.DB.prepare(sql).bind(...b).first<T>()
  const [jobs, apps, interviews, offers] = await Promise.all([
    q<{ total: number; active: number; pending: number; approved: number; drafts: number; closing: number }>(`SELECT COUNT(*) AS total, SUM(status = 'open') AS active, SUM(status = 'pending') AS pending,
      SUM(status = 'approved') AS approved, SUM(status = 'draft') AS drafts, SUM(status = 'open' AND closing_date BETWEEN ? AND ?) AS closing FROM jobs`, d, addDays(d, 7)),
    q<{ total: number; screening: number; shortlisted: number; hired: number; fresh: number }>(`SELECT COUNT(*) AS total,
      SUM(e.screened_at IS NULL AND e.status NOT IN ('won','lost','closed')) AS screening,
      SUM(e.screen_decision = 'shortlist') AS shortlisted, SUM(e.status = 'won') AS hired, SUM(e.created_at >= ?) AS fresh
      FROM enquiries e WHERE e.form = 'cv'${sc}`, addDays(d, -7), ...scope.binds),
    q<{ upcoming: number; interviewed: number; today: number }>(`SELECT SUM(t.done_at IS NULL AND COALESCE(t.attendance,'') <> 'cancelled' AND t.due_on >= ?) AS upcoming,
      COUNT(DISTINCT CASE WHEN COALESCE(t.attendance,'') NOT IN ('cancelled') THEN t.enquiry_id END) AS interviewed, SUM(t.due_on = ? AND t.done_at IS NULL) AS today
      FROM tasks t WHERE t.kind IN ('interview','assessment')`, d, d),
    q<{ issued: number; accepted: number; approval: number; expiring: number }>(`SELECT SUM(status IN ('sent','accepted','declined')) AS issued, SUM(status = 'accepted') AS accepted,
      SUM(status = 'approval') AS approval, SUM(status = 'sent' AND expiry_date BETWEEN ? AND ?) AS expiring FROM offers`, d, addDays(d, 3)),
  ])
  // Upcoming recruitment activities, soonest first.
  const ivWhere = seesAllInterviews(me) ? '' : ` AND (t.assignee = ? OR t.panel LIKE ? OR t.created_by = ?)`
  const ivBinds = seesAllInterviews(me) ? [] : [me.name, `%${JSON.stringify(me.name)}%`, me.name]
  const iv = await env.DB.prepare(`${IV_SELECT} WHERE t.kind IN ('interview','assessment') AND t.done_at IS NULL AND COALESCE(t.attendance,'') <> 'cancelled' AND t.due_on BETWEEN ? AND ?${ivWhere}
    ORDER BY t.due_on, t.due_time LIMIT 12`).bind(me.name, d, addDays(d, 14), ...ivBinds).all<Interview>()
  const toScreen = await env.DB.prepare(`SELECT j.id, j.title, COUNT(*) AS n, MIN(e.created_at) AS oldest FROM enquiries e JOIN jobs j ON j.id = e.job_id
    WHERE e.form = 'cv' AND e.screened_at IS NULL AND e.status NOT IN ('won','lost','closed')${sc} GROUP BY j.id ORDER BY n DESC LIMIT 6`).bind(...scope.binds).all<{ id: number; title: string; n: number; oldest: string }>()
  const closing = await env.DB.prepare(`SELECT id, title, closing_date FROM jobs WHERE status = 'open' AND closing_date BETWEEN ? AND ? ORDER BY closing_date LIMIT 5`).bind(d, addDays(d, 7)).all<{ id: number; title: string; closing_date: string }>()
  const waiting = await env.DB.prepare(`SELECT id, title, status, submitted_at FROM jobs WHERE status IN ('pending','approved') ORDER BY submitted_at LIMIT 5`).all<{ id: number; title: string; status: string; submitted_at: string | null }>()
  const offerItems = can(me, 'recruit.offers') || can(me, 'jobs.publish') ? (await env.DB.prepare(`${OFFER_SELECT} WHERE o.status IN ('approval','sent','selection') OR (o.status = 'accepted' AND o.completed_at IS NULL AND o.start_date <= ?)
    ORDER BY o.updated_at DESC LIMIT 8`).bind(addDays(d, 14)).all<OfferRow>()).results : []
  const myFeedback = await env.DB.prepare(`SELECT COUNT(*) AS n FROM tasks t WHERE t.kind IN ('interview','assessment') AND t.due_on <= ? AND COALESCE(t.attendance,'') NOT IN ('cancelled','no_show')
    AND (t.assignee = ? OR t.panel LIKE ?) AND NOT EXISTS (SELECT 1 FROM interview_feedback f WHERE f.task_id = t.id AND f.author = ?)`).bind(d, me.name, `%${JSON.stringify(me.name)}%`, me.name).first<{ n: number }>()

  type Act = { kind: string; title: string; sub: string; when: string; date: string | null; link: string; tone?: string }
  const acts: Act[] = []
  for (const t of iv.results) acts.push({ kind: 'interview', title: s.recruitment.rounds.find((r) => r.key === t.round)?.label ?? (t.kind === 'assessment' ? 'Assessment' : 'Interview'),
    sub: [t.candidate, (t as unknown as { job: string | null }).job].filter(Boolean).join(' · '), when: t.due_time ?? '', date: t.due_on, link: `#/interviews/${t.id}` })
  if (myFeedback?.n) acts.push({ kind: 'feedback', title: 'Interview feedback', sub: `${myFeedback.n} ${myFeedback.n === 1 ? 'interview needs' : 'interviews need'} your scorecard`, when: '', date: null, link: '#/interviews?when=feedback', tone: 'warn' })
  for (const j of toScreen.results) acts.push({ kind: 'screening', title: 'Application screening', sub: `${j.title} · ${j.n} ${j.n === 1 ? 'application' : 'applications'} pending`, when: '', date: null, link: `#/screening?job=${j.id}`, tone: 'pending' })
  for (const j of waiting.results) acts.push({ kind: 'approval', title: j.status === 'pending' ? 'Vacancy approval' : 'Ready to publish', sub: j.title, when: '', date: null, link: `#/jobs/${j.id}`, tone: 'pending' })
  for (const j of closing.results) acts.push({ kind: 'closing', title: 'Vacancy closes', sub: j.title, when: '', date: j.closing_date, link: `#/jobs/${j.id}` })
  for (const o of offerItems) acts.push({ kind: 'offer', title: OFFER_NAME[o.status] === 'Offer accepted' ? 'Starting soon' : OFFER_NAME[o.status], sub: `${o.name} · ${o.position ?? o.job ?? ''}`, when: '',
    date: o.status === 'sent' ? o.expiry_date : o.status === 'accepted' ? o.start_date : null, link: `#/offers/${o.id}`, tone: o.status === 'approval' ? 'pending' : undefined })

  const n = (v: number | null | undefined) => Number(v || 0)
  const interviewed = n(interviews?.interviewed)
  // Where every application is now, by the one shared stage (the same stage the employer portal and the application show).
  const byStage = (await env.DB.prepare(`SELECT e.stage, e.status, COUNT(*) AS n FROM enquiries e
    WHERE e.form = 'cv' AND COALESCE(e.mail_folder, '') NOT IN ('spam', 'trash')${sc} GROUP BY e.stage, e.status`).bind(...scope.binds).all<{ stage: string | null; status: EnquiryRow['status']; n: number }>()).results
  const stageCount = new Map<string, number>()
  for (const r of byStage) { const k = stageOf(s, { form: 'cv', stage: r.stage, status: r.status }); if (k) stageCount.set(k, (stageCount.get(k) ?? 0) + r.n) }
  const stages = s.recruitment.stages.map((x) => ({ key: x.key, label: x.label, status: x.status, n: stageCount.get(x.key) ?? 0 }))
  return json({
    ok: true, today: d,
    kpis: { vacancies: n(jobs?.total), active: n(jobs?.active), applications: n(apps?.total), newThisWeek: n(apps?.fresh), shortlisted: n(apps?.shortlisted), interviews: n(interviews?.upcoming),
      interviewsToday: n(interviews?.today), offers: n(offers?.issued), hired: n(apps?.hired), pendingApproval: n(jobs?.pending) + n(offers?.approval) },
    pipeline: [
      { key: 'received', label: 'Applications received', n: n(apps?.total) },
      { key: 'screening', label: 'Under screening', n: n(apps?.screening) },
      { key: 'shortlisted', label: 'Shortlisted', n: n(apps?.shortlisted) },
      { key: 'interview', label: 'Interview stage', n: interviewed },
      { key: 'offers', label: 'Offers issued', n: n(offers?.issued) },
      { key: 'hired', label: 'Hired', n: n(apps?.hired) },
    ],
    stages,
    activities: acts.slice(0, 20),
    vacancies: (await env.DB.prepare(`SELECT j.id, j.title, j.ref, j.department, j.closing_date, j.openings,
        (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id) AS applications,
        (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.screen_decision = 'shortlist') AS shortlisted,
        (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.status = 'won') AS hired
      FROM jobs j WHERE j.status IN ('open','paused') ORDER BY j.closing_date IS NULL, j.closing_date LIMIT 10`).all()).results,
  })
}

// ---------- reports ----------

async function reports(env: Env, s: Settings, url: URL, me: User) {
  if (!can(me, 'analytics.view') && !can(me, 'jobs.manage') && !can(me, 'jobs.publish')) return denied('recruitment reports')
  const result = await recruitReport(env, url)
  const { from, to, byVacancy } = result
  if (url.searchParams.get('format') === 'csv') {
    const cell = (v: unknown) => { const t = String(v ?? '').replace(/"/g, '""'); return /[",\n]/.test(t) ? `"${t}"` : t }
    const head = ['Reference', 'Vacancy', 'Department', 'Recruitment officer', 'Status', 'Outcome', 'Positions', 'Days open', 'Applications', 'Shortlisted', 'Interviewed', 'Offers', 'Hired', 'Interview rate %', 'Median days to hire']
    const rows = byVacancy.map((v) => [v.ref, v.title, v.department, v.officer, v.status, v.outcome, v.openings, v.daysOpen, v.applications, v.shortlisted, v.interviewed, v.offers, v.hired, v.interviewRate, v.timeToHire])
    await logActivity(env, me.name, 'exported', 'job', null, `Exported the recruitment report (${from} to ${to})`)
    return new Response(`﻿${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}`, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="recruitment-${from}-to-${to}.csv"` } })
  }
  return json(result)
}

/** The recruitment report's numbers: ?from&to&department&job&recruiter. Also used by Analytics and the emailed reports. */
/**
 * For each stage: how many applications reached it, how long they stayed (median and average days,
 * counting only stays that ended), how many are there now, and how many ended there (left the process
 * from this stage: not successful or withdrawn).
 */
async function stageTimes(env: Env, s: Promise<Settings>, ids: number[]) {
  const st = (await s).recruitment.stages
  if (!ids.length) return st.map((x) => ({ key: x.key, label: x.label, status: x.status, reached: 0, now: 0, endedHere: 0, medianDays: null, averageDays: null, measured: 0 }))
  const rows: { enquiry_id: number; stage: string; entered_at: string }[] = []
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90)
    rows.push(...(await env.DB.prepare(`SELECT enquiry_id, stage, entered_at FROM stage_history WHERE enquiry_id IN (${part.map(() => '?').join(',')}) ORDER BY enquiry_id, entered_at, id`).bind(...part).all<{ enquiry_id: number; stage: string; entered_at: string }>()).results)
  }
  const byApp = new Map<number, typeof rows>()
  for (const r of rows) byApp.set(r.enquiry_id, [...(byApp.get(r.enquiry_id) ?? []), r])
  const final = new Set(st.filter((x) => ['won', 'lost', 'closed'].includes(x.status)).map((x) => x.key))
  const leaving = new Set(st.filter((x) => ['lost', 'closed'].includes(x.status)).map((x) => x.key))
  const acc = new Map(st.map((x) => [x.key, { reached: new Set<number>(), now: 0, endedHere: 0, stays: [] as number[] }]))
  for (const [id, list] of byApp) {
    list.forEach((h, i) => {
      const a = acc.get(h.stage)
      if (!a) return
      a.reached.add(id)
      const next = list[i + 1]
      if (next) {
        a.stays.push(days(h.entered_at, next.entered_at))
        if (leaving.has(next.stage) && !final.has(h.stage)) a.endedHere++
      } else if (!final.has(h.stage)) a.now++
    })
  }
  return st.map((x) => {
    const a = acc.get(x.key)!
    const avg = a.stays.length ? Math.round((a.stays.reduce((p, q) => p + q, 0) / a.stays.length) * 10) / 10 : null
    return { key: x.key, label: x.label, status: x.status, reached: a.reached.size, now: a.now, endedHere: a.endedHere, medianDays: median(a.stays), averageDays: avg, measured: a.stays.length }
  })
}

export async function recruitReport(env: Env, url: URL) {
  const s0 = () => settings(env)
  const from = DATE.test(url.searchParams.get('from') ?? '') ? String(url.searchParams.get('from')) : addDays(today(), -365)
  const to = DATE.test(url.searchParams.get('to') ?? '') ? String(url.searchParams.get('to')) : today()
  const dept = clean(url.searchParams.get('department') ?? '', 80)
  const jobId = Number(url.searchParams.get('job')) || 0
  const officer = clean(url.searchParams.get('recruiter') ?? '', 60)
  const jw: string[] = []
  const jb: unknown[] = []
  if (dept) { jw.push('j.department = ?'); jb.push(dept) }
  if (jobId) { jw.push('j.id = ?'); jb.push(jobId) }
  if (officer) { jw.push('COALESCE(j.recruiter, j.created_by) = ?'); jb.push(officer) }
  const jFilter = jw.length ? ` AND ${jw.join(' AND ')}` : ''
  const end = `${to}T23:59:59.999Z`
  // Applications in the period (to the vacancies in the filter; general CVs only without one).
  const apps = (await env.DB.prepare(`SELECT e.id, e.ref, e.status, e.source, e.created_at, e.screen_decision, e.job_id, j.title AS job, j.department, COALESCE(j.recruiter, j.created_by) AS officer,
      EXISTS (SELECT 1 FROM tasks t WHERE t.enquiry_id = e.id AND t.kind IN ('interview','assessment') AND COALESCE(t.attendance,'') <> 'cancelled') AS interviewed,
      (SELECT o.status FROM offers o WHERE o.enquiry_id = e.id ORDER BY o.id DESC LIMIT 1) AS offer,
      (SELECT o.responded_at FROM offers o WHERE o.enquiry_id = e.id AND o.status = 'accepted' ORDER BY o.id DESC LIMIT 1) AS accepted_at
    FROM enquiries e LEFT JOIN jobs j ON j.id = e.job_id WHERE e.form = 'cv' AND e.created_at BETWEEN ? AND ?${jw.length ? jFilter : ''}`).bind(from, end, ...jb)
    .all<{ id: number; ref: string; status: string; source: string | null; created_at: string; screen_decision: string | null; job_id: number | null; job: string | null; department: string | null; officer: string | null; interviewed: number; offer: string | null; accepted_at: string | null }>()).results
  const jobs = (await env.DB.prepare(`SELECT j.id, j.ref, j.title, j.department, COALESCE(j.recruiter, j.created_by) AS officer, j.status, j.outcome, j.openings, j.created_at, j.published_at, j.closed_at
    FROM jobs j WHERE (j.created_at BETWEEN ? AND ? OR j.status IN ('open','paused','pending','approved') OR j.closed_at BETWEEN ? AND ?)${jFilter} ORDER BY j.created_at DESC`).bind(from, end, from, end, ...jb)
    .all<{ id: number; ref: string | null; title: string; department: string | null; officer: string | null; status: string; outcome: string | null; openings: number | null; created_at: string; published_at: string | null; closed_at: string | null }>()).results
  const offered = (x: { offer: string | null }) => ['sent', 'accepted', 'declined'].includes(x.offer ?? '')
  const hired = (x: { status: string }) => x.status === 'won'
  const hireDays = (list: typeof apps) => list.filter((a) => a.accepted_at).map((a) => days(a.created_at, a.accepted_at!))
  const sum = (list: typeof apps) => {
    const n = list.length
    const inter = list.filter((a) => a.interviewed).length
    return { applications: n, shortlisted: list.filter((a) => a.screen_decision === 'shortlist').length, interviewed: inter, offers: list.filter(offered).length,
      hired: list.filter(hired).length, interviewRate: pct(inter, n), hireRate: pct(list.filter(hired).length, n), timeToHire: median(hireDays(list)) }
  }
  const closedWithOutcome = jobs.filter((j) => j.status === 'closed' && j.outcome)
  const group = <K extends string>(keyOf: (a: (typeof apps)[number]) => K) => {
    const m = new Map<string, typeof apps>()
    for (const a of apps) { const k = keyOf(a) || '—'; m.set(k, [...(m.get(k) ?? []), a]) }
    return [...m.entries()].map(([key, list]) => ({ key, ...sum(list) })).sort((a, b) => b.applications - a.applications)
  }
  const byVacancy = jobs.map((j) => {
    const list = apps.filter((a) => a.job_id === j.id)
    return { id: j.id, ref: j.ref, title: j.title, department: j.department, officer: j.officer, status: j.status, outcome: j.outcome ? OUTCOMES[j.outcome] : null, openings: j.openings || 1,
      daysOpen: j.published_at ? Math.round(days(j.published_at, j.closed_at ?? new Date().toISOString())) : null, ...sum(list) }
  })
  const months = new Map<string, number>()
  for (const a of apps) months.set(a.created_at.slice(0, 7), (months.get(a.created_at.slice(0, 7)) ?? 0) + 1)
  // The trend: a week each for periods up to about four months, a month each beyond. Every bucket
  // in the period is listed, empty ones too, so the line shows the quiet weeks.
  const span = Math.round(days(`${from}T00:00:00Z`, `${to}T00:00:00Z`))
  const unit: 'week' | 'month' = span <= 124 ? 'week' : 'month'
  const keyOf = (dateStr: string) => {
    if (unit === 'month') return dateStr.slice(0, 7)
    const i = Math.floor(days(`${from}T00:00:00Z`, `${dateStr}T00:00:00Z`) / 7)
    return addDays(from, i * 7)
  }
  const trendKeys: string[] = []
  if (unit === 'week') for (let d = from; d <= to; d = addDays(d, 7)) trendKeys.push(d)
  else for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 15)).toISOString().slice(0, 7)) trendKeys.push(m)
  const trendMap = new Map(trendKeys.map((k) => [k, { start: k, applications: 0, interviewed: 0 }]))
  for (const a of apps) {
    const t = trendMap.get(keyOf(new Date(Date.parse(a.created_at) + NAIROBI).toISOString().slice(0, 10)))
    if (t) { t.applications++; if (a.interviewed) t.interviewed++ }
  }
  // One vacancy chosen: its own facts for the header.
  const jobRow = jobId ? await env.DB.prepare(`SELECT j.id, j.ref, j.title, j.department, COALESCE(j.recruiter, j.created_by) AS officer, j.status, j.outcome, j.openings, j.location,
      j.published_at, j.closing_date, j.closed_at, j.created_at,
      (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.form = 'cv') AS allApplications,
      (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id AND e.form = 'cv' AND e.status NOT IN ('won','lost','closed')) AS inProgress,
      (SELECT MIN(created_at) FROM enquiries e WHERE e.job_id = j.id AND e.form = 'cv') AS firstApplication
    FROM jobs j WHERE j.id = ?`).bind(jobId).first<Record<string, string | number | null>>() : null
  const total = sum(apps)
  const result = {
    ok: true, from, to,
    metrics: {
      vacancies: jobs.filter((j) => j.created_at >= from && j.created_at <= end).length, active: jobs.filter((j) => j.status === 'open').length,
      applications: total.applications, shortlisted: total.shortlisted, interviewed: total.interviewed, interviewRate: total.interviewRate, offers: total.offers,
      offersAccepted: apps.filter((a) => a.offer === 'accepted').length, filled: total.hired, timeToHire: total.timeToHire,
      successRate: pct(closedWithOutcome.filter((j) => j.outcome === 'filled' || j.outcome === 'partly').length, closedWithOutcome.length),
      offerAcceptance: pct(apps.filter((a) => a.offer === 'accepted').length, total.offers),
    },
    bySource: group((a) => a.source ?? 'Company website'),
    byDepartment: group((a) => a.department ?? (a.job_id ? 'No department' : 'General CVs')),
    byOfficer: group((a) => a.officer ?? (a.job_id ? '—' : 'General CVs')),
    byVacancy,
    byMonth: [...months.entries()].sort().map(([month, n]) => ({ month, n })),
    trend: { unit, rows: [...trendMap.values()] },
    job: jobRow ? { ...jobRow, outcome: jobRow.outcome ? OUTCOMES[String(jobRow.outcome)] ?? jobRow.outcome : null, daysOpen: jobRow.published_at ? Math.round(days(String(jobRow.published_at), String(jobRow.closed_at ?? new Date().toISOString()))) : null } : null,
    stages: await stageTimes(env, s0(), apps.map((a) => a.id)),
    filters: {
      departments: (await env.DB.prepare(`SELECT DISTINCT department FROM jobs WHERE department IS NOT NULL ORDER BY department`).all<{ department: string }>()).results.map((r) => r.department),
      officers: (await env.DB.prepare(`SELECT DISTINCT COALESCE(recruiter, created_by) AS o FROM jobs WHERE COALESCE(recruiter, created_by) IS NOT NULL ORDER BY o`).all<{ o: string }>()).results.map((r) => r.o),
      jobs: (await env.DB.prepare(`SELECT id, title, ref FROM jobs ORDER BY created_at DESC LIMIT 200`).all()).results,
    },
  }
  return result
}

// ---------- calendar ----------

async function calendar(env: Env, url: URL, me: User) {
  const from = DATE.test(url.searchParams.get('from') ?? '') ? String(url.searchParams.get('from')) : today().slice(0, 8) + '01'
  const to = DATE.test(url.searchParams.get('to') ?? '') ? String(url.searchParams.get('to')) : addDays(from, 41)
  const ivWhere = seesAllInterviews(me) ? '' : ` AND (t.assignee = ? OR t.panel LIKE ? OR t.created_by = ?)`
  const ivBinds = seesAllInterviews(me) ? [] : [me.name, `%${JSON.stringify(me.name)}%`, me.name]
  const iv = await env.DB.prepare(`${IV_SELECT} WHERE t.kind IN ('interview','assessment') AND t.due_on BETWEEN ? AND ?${ivWhere} ORDER BY t.due_on, t.due_time`).bind(me.name, from, to, ...ivBinds)
    .all<Interview & { attendance: string | null; job: string | null }>()
  const jobs = await env.DB.prepare(`SELECT id, title, opening_date, closing_date, interview_from, interview_to FROM jobs WHERE status IN ('open','paused','approved','pending')
    AND (closing_date BETWEEN ? AND ? OR opening_date BETWEEN ? AND ? OR interview_from <= ? AND interview_to >= ?)`).bind(from, to, from, to, to, from)
    .all<{ id: number; title: string; opening_date: string | null; closing_date: string | null; interview_from: string | null; interview_to: string | null }>()
  const events: { date: string; time?: string | null; kind: string; title: string; sub?: string; link: string; end?: string | null; muted?: boolean }[] = []
  for (const t of iv.results) events.push({ date: t.due_on!, time: t.due_time, kind: t.kind, title: t.candidate ?? t.title, sub: t.job ?? '', link: `#/interviews/${t.id}`, muted: t.attendance === 'cancelled' })
  for (const j of jobs.results) {
    if (j.closing_date && j.closing_date >= from && j.closing_date <= to) events.push({ date: j.closing_date, kind: 'closing', title: `Closes: ${j.title}`, link: `#/jobs/${j.id}` })
    if (j.opening_date && j.opening_date >= from && j.opening_date <= to) events.push({ date: j.opening_date, kind: 'opening', title: `Opens: ${j.title}`, link: `#/jobs/${j.id}` })
    if (j.interview_from) events.push({ date: j.interview_from < from ? from : j.interview_from, end: j.interview_to, kind: 'window', title: `Interviews: ${j.title}`, link: `#/jobs/${j.id}` })
  }
  if (can(me, 'recruit.offers') || can(me, 'jobs.publish')) {
    const offers = await env.DB.prepare(`${OFFER_SELECT} WHERE (o.status = 'sent' AND o.expiry_date BETWEEN ? AND ?) OR (o.status = 'accepted' AND o.start_date BETWEEN ? AND ?)`).bind(from, to, from, to).all<OfferRow>()
    for (const o of offers.results) events.push(o.status === 'sent'
      ? { date: o.expiry_date!, kind: 'offer', title: `Offer expires: ${o.name}`, sub: o.position ?? '', link: `#/offers/${o.id}` }
      : { date: o.start_date!, kind: 'start', title: `Starts: ${o.name}`, sub: o.position ?? '', link: `#/offers/${o.id}` })
  }
  return json({ ok: true, from, to, events })
}
