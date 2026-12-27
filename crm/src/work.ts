// Everyday work across the portal: tasks (including interviews), global search and the personal action centre.
import { logActivity } from './activity'
import type { User } from './auth'
import { getEnquiry, logEvent, replyToContact, updateEnquiry, type EnquiryRow } from './enquiries'
import { notify } from './notify'
import { can, canSee, inboxScope } from './permissions'
import { settings } from './settings'
import { type Env, clean, fail, json, nowIso } from './util'

const NAIROBI = 3 * 3600 * 1000
const dayIso = (offset = 0) => new Date(Date.now() + NAIROBI + offset * 86400000).toISOString().slice(0, 10)
const TASK_KINDS = ['task', 'call', 'meeting', 'interview', 'assessment'] as const
const KIND_NAME: Record<string, string> = { task: 'Task', call: 'Call', meeting: 'Meeting', interview: 'Interview', assessment: 'Assessment' }
const like = (q: string) => `%${q.replace(/[%_]/g, '')}%`
const anyInbox = (me: User) => can(me, 'inbox.contact') || can(me, 'inbox.cv')

interface TaskRow { id: number; title: string; kind: string; due_on: string | null; due_time: string | null; location: string | null; notes: string | null; assignee: string | null
  enquiry_id: number | null; contact_id: number | null; company_id: number | null; job_id: number | null; done_at: string | null; created_by: string | null }

const TASK_SELECT = `SELECT t.*, e.ref, e.form, COALESCE(c.name, c2.name) AS person, co.name AS company, j.title AS job
  FROM tasks t LEFT JOIN enquiries e ON e.id = t.enquiry_id LEFT JOIN contacts c ON c.id = e.contact_id LEFT JOIN contacts c2 ON c2.id = t.contact_id
  LEFT JOIN companies co ON co.id = t.company_id LEFT JOIN jobs j ON j.id = COALESCE(t.job_id, e.job_id)`

/** Someone may change a task they own, created, or (with "Everyone's tasks") any task. */
const mayEdit = (me: User, t: TaskRow) => can(me, 'tasks.all') || t.assignee === me.name || t.created_by === me.name

// ---------- tasks ----------

export async function tasksRoute(req: Request, env: Env, path: string, url: URL, me: User, ctx: ExecutionContext): Promise<Response> {
  if (path === '/api/tasks' && req.method === 'GET') {
    const where: string[] = []
    const args: unknown[] = []
    const status = url.searchParams.get('status') ?? 'open'
    if (status === 'open') where.push('t.done_at IS NULL')
    else if (status === 'done') where.push('t.done_at IS NOT NULL')
    const kind = url.searchParams.get('kind') ?? ''
    if (kind === 'interviews') where.push(`t.kind IN ('interview','assessment')`)
    else if ((TASK_KINDS as readonly string[]).includes(kind)) { where.push('t.kind = ?'); args.push(kind) }
    // Tasks on one record: anyone who can open the record sees them.
    const ref = clean(url.searchParams.get('ref') ?? '', 20)
    const contact = Number(url.searchParams.get('contact')) || 0
    const job = Number(url.searchParams.get('job')) || 0
    if (ref) {
      const e = await getEnquiry(env, ref)
      if (!e || !canSee(me, e)) return fail('Not found', 404)
      where.push('t.enquiry_id = ?'); args.push(e.id)
    } else if (contact) {
      if (!can(me, 'contacts.view') && !can(me, 'inbox.cv')) return fail('Not found', 404)
      where.push('(t.contact_id = ? OR e.contact_id = ?)'); args.push(contact, contact)
    } else if (job) {
      where.push('(t.job_id = ? OR e.job_id = ?)'); args.push(job, job)
    } else {
      const who = url.searchParams.get('who') ?? 'mine'
      if (who !== 'all' || !can(me, 'tasks.all')) { where.push('(t.assignee = ? OR (t.assignee IS NULL AND t.created_by = ?))'); args.push(me.name, me.name) }
      else if (url.searchParams.get('assignee')) { where.push('t.assignee = ?'); args.push(clean(url.searchParams.get('assignee'), 60)) }
    }
    const order = status === 'done' ? 't.done_at DESC' : 't.due_on IS NULL, t.due_on, t.due_time IS NULL, t.due_time, t.id'
    const rows = await env.DB.prepare(`${TASK_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${order} LIMIT 300`).bind(...args).all()
    return json({ ok: true, items: rows.results, today: dayIso() })
  }

  if (path === '/api/tasks' && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const kind = (TASK_KINDS as readonly string[]).includes(String(b.kind)) ? String(b.kind) : 'task'
    let title = clean(b.title, 200)
    const due = /^\d{4}-\d{2}-\d{2}$/.test(clean(b.due_on, 10)) ? clean(b.due_on, 10) : null
    const time = /^\d{2}:\d{2}$/.test(clean(b.due_time, 5)) ? clean(b.due_time, 5) : null
    const assignee = clean(b.assignee, 60) || me.name
    let e: EnquiryRow | null = null
    if (b.ref) {
      e = await getEnquiry(env, clean(b.ref, 20))
      if (!e || !canSee(me, e)) return fail('That submission could not be found.', 404)
      if (!can(me, 'inbox.edit')) return fail('You can’t schedule work on submissions.', 403)
    }
    if (!title) title = e ? `${KIND_NAME[kind]} with ${e.name}` : ''
    if (!title) return fail('Give the task a title.')
    if ((kind === 'interview' || kind === 'assessment') && !due) return fail(`Choose a date for the ${kind}.`)
    if (assignee !== me.name) {
      const exists = await env.DB.prepare('SELECT id FROM users WHERE name = ? AND active = 1').bind(assignee).first()
      if (!exists) return fail('Choose someone from the team.')
    }
    const contactId = Number(b.contact_id) || e?.contact_id || null
    const res = await env.DB.prepare(`INSERT INTO tasks (title, kind, due_on, due_time, location, notes, assignee, enquiry_id, contact_id, company_id, job_id, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(title, kind, due, time, clean(b.location, 200) || null, clean(b.notes, 2000, true) || null, assignee,
      e?.id ?? null, contactId, Number(b.company_id) || null, Number(b.job_id) || e?.job_id || null, me.name).run()
    const id = Number(res.meta.last_row_id)
    const when = [due, time].filter(Boolean).join(' at ')
    if (e) {
      await logEvent(env, e.id, `${KIND_NAME[kind]} scheduled${when ? ` for ${when}` : ''}${assignee !== me.name ? ` with ${assignee}` : ''}: ${title}`, me.name)
      // Optional: move the application to a stage (for example Interview) at the same time.
      if (typeof b.stage === 'string' && b.stage) { await updateEnquiry(env, e, { stage: b.stage }, me.name, ctx); e = (await getEnquiry(env, e.ref)) ?? e }
      // Optional: email the details to the person.
      if (typeof b.email === 'string' && b.email.trim() && can(me, 'inbox.reply')) {
        const sent = await replyToContact(env, e, clean(b.email, 20000, true), me.name)
        if (sent.status === 'failed') return json({ ok: true, id, warning: `The ${kind} was saved, but the email could not be sent: ${sent.error}` }, 201)
      }
    }
    await logActivity(env, me.name, 'created', e ? 'submission' : 'contact', e?.ref ?? contactId, `${KIND_NAME[kind]}: ${title}${when ? ` (${when})` : ''}`)
    if (assignee !== me.name) await notify(env, { names: [assignee] }, { kind: 'task', title: `${me.name} gave you a ${KIND_NAME[kind].toLowerCase()}: ${title}`, body: when ? `Due ${when}` : undefined, link: e ? `#/${e.ref}` : '#/tasks' }, me.name)
    return json({ ok: true, id }, 201)
  }

  const m = path.match(/^\/api\/tasks\/(\d+)$/)
  if (!m) return fail('Not found', 404)
  const t = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(Number(m[1])).first<TaskRow>()
  if (!t) return fail('Task not found', 404)
  if (!mayEdit(me, t)) return fail('Only the person it is for, or who created it, can change this task.', 403)
  if (req.method === 'PATCH') {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const sets: string[] = []
    const args: unknown[] = []
    const set = (col: string, v: unknown) => { sets.push(`${col} = ?`); args.push(v) }
    if ('title' in b) { const v = clean(b.title, 200); if (!v) return fail('Give the task a title.'); set('title', v) }
    if ('kind' in b && (TASK_KINDS as readonly string[]).includes(String(b.kind))) set('kind', String(b.kind))
    if ('due_on' in b) set('due_on', /^\d{4}-\d{2}-\d{2}$/.test(clean(b.due_on, 10)) ? clean(b.due_on, 10) : null)
    if ('due_time' in b) set('due_time', /^\d{2}:\d{2}$/.test(clean(b.due_time, 5)) ? clean(b.due_time, 5) : null)
    if ('location' in b) set('location', clean(b.location, 200) || null)
    if ('notes' in b) set('notes', clean(b.notes, 2000, true) || null)
    if ('outcome' in b) set('outcome', clean(b.outcome, 2000, true) || null)
    if ('assignee' in b) {
      const a = clean(b.assignee, 60)
      if (a && a !== t.assignee) {
        if (!(await env.DB.prepare('SELECT id FROM users WHERE name = ? AND active = 1').bind(a).first())) return fail('Choose someone from the team.')
        await notify(env, { names: [a] }, { kind: 'task', title: `${me.name} gave you a task: ${t.title}`, link: '#/tasks' }, me.name)
      }
      set('assignee', a || null)
    }
    if ('done' in b) {
      set('done_at', b.done ? nowIso() : null); set('done_by', b.done ? me.name : null)
      if (b.done && t.enquiry_id) await logEvent(env, t.enquiry_id, `${KIND_NAME[t.kind] ?? 'Task'} done: ${t.title}${b.outcome ? ` · ${clean(b.outcome, 300)}` : ''}`, me.name)
      if (b.done && t.created_by && t.created_by !== me.name) await notify(env, { names: [t.created_by] }, { kind: 'done', title: `${me.name} finished: ${t.title}`, link: '#/tasks' }, me.name)
    }
    if (!sets.length) return json({ ok: true })
    set('updated_at', nowIso())
    await env.DB.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).bind(...args, t.id).run()
    return json({ ok: true })
  }
  if (req.method === 'DELETE') {
    if (!can(me, 'tasks.all') && t.created_by !== me.name) return fail('Only the person who created it can delete this task.', 403)
    await env.DB.prepare('DELETE FROM tasks WHERE id = ?').bind(t.id).run()
    if (t.enquiry_id) await logEvent(env, t.enquiry_id, `${KIND_NAME[t.kind] ?? 'Task'} removed: ${t.title}`, me.name)
    return json({ ok: true })
  }
  return fail('Not found', 404)
}

// ---------- global search ----------

/** GET /api/search?q= : grouped results from every part of the portal this person can open. */
export async function search(env: Env, url: URL, me: User) {
  const q = clean(url.searchParams.get('q') ?? '', 80)
  if (q.length < 2) return { groups: [] }
  const L = like(q)
  const groups: { key: string; title: string; items: { title: string; sub: string; link: string; tag?: string }[] }[] = []
  const add = (key: string, title: string, items: { title: string; sub: string; link: string; tag?: string }[]) => { if (items.length) groups.push({ key, title, items }) }
  const jobs: Promise<void>[] = []

  if (anyInbox(me)) jobs.push((async () => {
    const scope = inboxScope(me)
    const rows = await env.DB.prepare(`SELECT e.ref, e.form, e.status, e.enquiry_type, c.name, c.email, c.organisation, j.title AS job FROM enquiries e JOIN contacts c ON c.id = e.contact_id LEFT JOIN jobs j ON j.id = e.job_id
      WHERE (e.ref LIKE ? OR c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? OR c.organisation LIKE ?)${scope.sql ? ` AND ${scope.sql}` : ''}
      ORDER BY e.created_at DESC LIMIT 6`).bind(L, L, L, L, L, ...scope.binds).all<{ ref: string; form: string; enquiry_type: string | null; name: string; email: string; organisation: string | null; job: string | null }>()
    add('submissions', 'Submissions', rows.results.map((r) => ({ title: r.name, sub: [r.ref, r.job ?? r.enquiry_type ?? (r.form === 'cv' ? 'CV' : 'Contact form'), r.organisation].filter(Boolean).join(' · '), link: `#/${r.ref}`, tag: r.form === 'cv' ? 'CV' : 'Contact' })))
  })())
  if (can(me, 'contacts.view')) jobs.push((async () => {
    const rows = await env.DB.prepare(`SELECT c.id, c.name, c.email, c.phone, co.name AS company FROM contacts c LEFT JOIN companies co ON co.id = c.company_id
      WHERE c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? OR c.tags LIKE ? ORDER BY c.updated_at DESC LIMIT 6`).bind(L, L, L, L).all<{ id: number; name: string; email: string; company: string | null }>()
    add('contacts', 'Contacts', rows.results.map((r) => ({ title: r.name, sub: [r.email, r.company].filter(Boolean).join(' · '), link: `#/contacts/${r.id}` })))
    const cos = await env.DB.prepare(`SELECT id, name, industry, location FROM companies WHERE name LIKE ? OR industry LIKE ? ORDER BY name COLLATE NOCASE LIMIT 4`).bind(L, L).all<{ id: number; name: string; industry: string | null; location: string | null }>()
    add('companies', 'Companies', cos.results.map((r) => ({ title: r.name, sub: [r.industry, r.location].filter(Boolean).join(' · ') || 'Company', link: `#/companies/${r.id}` })))
  })())
  if (can(me, 'jobs.view') || can(me, 'jobs.manage') || can(me, 'inbox.cv')) jobs.push((async () => {
    const rows = await env.DB.prepare(`SELECT id, title, status, location, field FROM jobs WHERE title LIKE ? OR field LIKE ? OR department LIKE ? OR location LIKE ? ORDER BY updated_at DESC LIMIT 4`).bind(L, L, L, L).all<{ id: number; title: string; status: string; location: string | null; field: string | null }>()
    add('jobs', 'Vacancies', rows.results.map((r) => ({ title: r.title, sub: [r.field, r.location].filter(Boolean).join(' · '), link: `#/jobs/${r.id}`, tag: r.status })))
  })())
  jobs.push((async () => {
    const mine = can(me, 'tasks.all') ? '' : ' AND (assignee = ? OR created_by = ?)'
    const rows = await env.DB.prepare(`SELECT id, title, kind, due_on, assignee FROM tasks WHERE title LIKE ? AND done_at IS NULL${mine} ORDER BY due_on LIMIT 4`).bind(L, ...(mine ? [me.name, me.name] : [])).all<{ id: number; title: string; kind: string; due_on: string | null; assignee: string | null }>()
    add('tasks', 'Tasks', rows.results.map((r) => ({ title: r.title, sub: [KIND_NAME[r.kind], r.due_on ? `Due ${r.due_on}` : '', r.assignee].filter(Boolean).join(' · '), link: '#/tasks' })))
  })())
  if (can(me, 'users.manage')) jobs.push((async () => {
    const rows = await env.DB.prepare(`SELECT id, name, email, role FROM users WHERE name LIKE ? OR email LIKE ? ORDER BY name LIMIT 4`).bind(L, L).all<{ id: number; name: string; email: string; role: string }>()
    add('users', 'Team', rows.results.map((r) => ({ title: r.name, sub: `${r.email} · ${r.role}`, link: `#/users/${r.id}` })))
  })())
  await Promise.all(jobs)
  const order = ['submissions', 'contacts', 'jobs', 'companies', 'tasks', 'users']
  groups.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
  return { groups }
}

// ---------- the personal home: key figures and the action centre ----------

const NEEDS_REPLY = `e.status NOT IN ('won','lost','closed') AND e.last_inbound_at IS NOT NULL AND (e.last_outbound_at IS NULL OR e.last_inbound_at > e.last_outbound_at)`

/** GET /api/home?days= : what this person needs to know and do, limited to what they can open. */
export async function home(env: Env, url: URL, me: User) {
  const days = [7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30
  const since = new Date(Date.now() - days * 86400000).toISOString()
  const prevSince = new Date(Date.now() - days * 2 * 86400000).toISOString()
  const today = dayIso()
  const db = env.DB
  const scope = inboxScope(me)
  const and = scope.sql ? ` AND ${scope.sql}` : ''
  const sb = scope.binds
  const one = async (sql: string, ...args: unknown[]) => (await db.prepare(sql).bind(...args).first<{ n: number }>())?.n ?? 0
  const kpis: Record<string, unknown> = {}
  const groups: { key: string; title: string; more?: string; items: { title: string; sub: string; link: string; tone: string; when?: string; ref?: string; form?: string }[] }[] = []
  const work: Promise<void>[] = []

  if (can(me, 'inbox.contact')) work.push((async () => {
    const [cur, prev] = await Promise.all([
      one(`SELECT COUNT(*) AS n FROM enquiries e WHERE e.form = 'enquiry' AND e.created_at >= ?${and}`, since, ...sb),
      one(`SELECT COUNT(*) AS n FROM enquiries e WHERE e.form = 'enquiry' AND e.created_at >= ? AND e.created_at < ?${and}`, prevSince, since, ...sb)])
    kpis.enquiries = { value: cur, previous: prev }
  })())
  if (can(me, 'inbox.cv')) work.push((async () => {
    const [cur, prev, active] = await Promise.all([
      one(`SELECT COUNT(*) AS n FROM enquiries e WHERE e.form = 'cv' AND e.created_at >= ?${and}`, since, ...sb),
      one(`SELECT COUNT(*) AS n FROM enquiries e WHERE e.form = 'cv' AND e.created_at >= ? AND e.created_at < ?${and}`, prevSince, since, ...sb),
      one(`SELECT COUNT(*) AS n FROM enquiries e WHERE e.form = 'cv' AND e.status IN ('contacted','in_progress')${and}`, ...sb)])
    kpis.applicants = { value: cur, previous: prev, active }
  })())
  if (anyInbox(me)) work.push((async () => {
    const [waiting, oldest, due, overdue] = await Promise.all([
      one(`SELECT COUNT(*) AS n FROM enquiries e WHERE ${NEEDS_REPLY}${and}`, ...sb),
      db.prepare(`SELECT e.ref, e.last_inbound_at, c.name FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE ${NEEDS_REPLY}${and} ORDER BY e.last_inbound_at LIMIT 1`).bind(...sb).first<{ ref: string; last_inbound_at: string; name: string }>(),
      one(`SELECT COUNT(*) AS n FROM enquiries e WHERE e.status NOT IN ('won','lost','closed') AND e.follow_up_on <= ?${and}`, today, ...sb),
      one(`SELECT COUNT(*) AS n FROM enquiries e WHERE e.status NOT IN ('won','lost','closed') AND e.follow_up_on < ?${and}`, today, ...sb)])
    kpis.pending = { value: waiting, oldest }
    kpis.followUps = { value: due, overdue }

    // Mine: waiting for my reply, my follow-ups, and (for people who assign work) new and unassigned.
    const mine = await db.prepare(`SELECT e.ref, e.form, e.status, e.follow_up_on, e.last_inbound_at, e.last_outbound_at, e.created_at, e.enquiry_type, c.name, c.organisation, j.title AS job
      FROM enquiries e JOIN contacts c ON c.id = e.contact_id LEFT JOIN jobs j ON j.id = e.job_id
      WHERE e.owner = ? AND e.status NOT IN ('won','lost','closed') AND ((${NEEDS_REPLY}) OR e.follow_up_on <= ?)
      ORDER BY COALESCE(e.follow_up_on, e.last_inbound_at) LIMIT 8`).bind(me.name, today).all<Record<string, string | null>>()
    const items = mine.results.map((r) => {
      const waitingReply = r.last_inbound_at && (!r.last_outbound_at || r.last_inbound_at > r.last_outbound_at)
      return { title: String(r.name), sub: [r.ref, r.job ?? r.enquiry_type ?? (r.form === 'cv' ? 'CV' : 'Contact form'), r.organisation].filter(Boolean).join(' · '),
        link: `#/${r.ref}`, ref: String(r.ref), form: String(r.form), tone: waitingReply ? 'hot' : r.follow_up_on && r.follow_up_on < today ? 'bad' : 'due',
        when: waitingReply ? `Waiting since ${r.last_inbound_at}` : `Follow-up ${r.follow_up_on}` }
    })
    if (items.length) groups.push({ key: 'mine', title: 'Your submissions', more: '#/inbox?owner=me', items })
    if (can(me, 'inbox.edit')) {
      const un = await db.prepare(`SELECT e.ref, e.form, e.created_at, e.enquiry_type, c.name, c.organisation, j.title AS job FROM enquiries e JOIN contacts c ON c.id = e.contact_id LEFT JOIN jobs j ON j.id = e.job_id
        WHERE (e.owner IS NULL OR e.owner = '') AND e.status = 'new'${and} ORDER BY e.created_at LIMIT 5`).bind(...sb).all<Record<string, string | null>>()
      const n = await one(`SELECT COUNT(*) AS n FROM enquiries e WHERE (e.owner IS NULL OR e.owner = '') AND e.status = 'new'${and}`, ...sb)
      kpis.unassigned = n
      if (un.results.length) groups.push({ key: 'unassigned', title: `New and unassigned (${n})`, more: '#/inbox?owner=-&view=open', items: un.results.map((r) => ({
        title: String(r.name), sub: [r.ref, r.job ?? r.enquiry_type ?? (r.form === 'cv' ? 'CV' : 'Contact form'), r.organisation].filter(Boolean).join(' · '),
        link: `#/${r.ref}`, ref: String(r.ref), form: String(r.form), tone: 'new', when: `Received ${r.created_at}` })) })
    }
  })())

  // Employers asking for a move to Offer or Hired: they wait for our team.
  if (can(me, 'inbox.edit') && can(me, 'inbox.cv')) work.push((async () => {
    const asked = (await db.prepare(`SELECT e.ref, e.stage_request, e.stage_request_at, c.name, j.title AS job, co.name AS company FROM enquiries e JOIN contacts c ON c.id = e.contact_id JOIN jobs j ON j.id = e.job_id
      LEFT JOIN companies co ON co.id = j.client_company_id WHERE e.stage_request IS NOT NULL AND e.withdrawn_at IS NULL AND COALESCE(e.mail_folder, '') NOT IN ('spam', 'trash')${and} ORDER BY e.stage_request_at LIMIT 50`)
      .bind(...sb).all<{ ref: string; stage_request: string; stage_request_at: string; name: string; job: string; company: string | null }>()).results
    if (asked.length) groups.unshift({ key: 'stage-requests', title: 'Employer requests to answer', items: asked.map((r) => ({
      title: `${r.name} to ${r.stage_request === 'hired' ? 'Hired' : 'Offer'}`, sub: [r.company, r.job, r.ref].filter(Boolean).join(' · '), link: `#/${r.ref}`, tone: 'hot', when: `Waiting since ${r.stage_request_at}` })) })
  })())

  // Tasks and interviews: mine, due by tomorrow.
  work.push((async () => {
    const rows = await db.prepare(`${TASK_SELECT} WHERE t.done_at IS NULL AND t.assignee = ? AND (t.due_on IS NULL OR t.due_on <= ?) ORDER BY t.due_on IS NULL, t.due_on, t.due_time LIMIT 8`)
      .bind(me.name, dayIso(1)).all<Record<string, string | null>>()
    const open = await one(`SELECT COUNT(*) AS n FROM tasks WHERE done_at IS NULL AND assignee = ?`, me.name)
    const overdue = await one(`SELECT COUNT(*) AS n FROM tasks WHERE done_at IS NULL AND assignee = ? AND due_on < ?`, me.name, today)
    const interviews = await one(`SELECT COUNT(*) AS n FROM tasks WHERE done_at IS NULL AND kind IN ('interview','assessment') AND due_on BETWEEN ? AND ?${can(me, 'tasks.all') ? '' : ' AND assignee = ?'}`,
      today, dayIso(7), ...(can(me, 'tasks.all') ? [] : [me.name]))
    kpis.tasks = { value: open, overdue }
    kpis.interviews = { value: interviews }
    if (rows.results.length) groups.unshift({ key: 'tasks', title: 'Your tasks and interviews', more: '#/tasks', items: rows.results.map((t) => ({
      title: String(t.title), sub: [KIND_NAME[String(t.kind)], t.person, t.ref, t.due_time].filter(Boolean).join(' · '), link: t.ref ? `#/${t.ref}` : '#/tasks',
      tone: !t.due_on ? 'soft' : t.due_on < today ? 'bad' : t.due_on === today ? 'due' : 'soft', when: t.due_on ? `Due ${t.due_on}` : '' })) })
  })())

  // Vacancies: waiting for my approval, and closing soon.
  if (can(me, 'jobs.view') || can(me, 'jobs.manage') || can(me, 'jobs.publish')) work.push((async () => {
    const [open, pending, closing, drafts] = await Promise.all([
      one(`SELECT COUNT(*) AS n FROM jobs WHERE status = 'open' AND (closing_date IS NULL OR closing_date >= ?)`, today),
      db.prepare(`SELECT id, title, created_by, updated_at FROM jobs WHERE status = 'pending' ORDER BY updated_at`).all<{ id: number; title: string; created_by: string | null; updated_at: string }>(),
      db.prepare(`SELECT j.id, j.title, j.closing_date, (SELECT COUNT(*) FROM enquiries e WHERE e.job_id = j.id) AS apps FROM jobs j WHERE j.status = 'open' AND j.closing_date BETWEEN ? AND ? ORDER BY j.closing_date`)
        .bind(today, dayIso(7)).all<{ id: number; title: string; closing_date: string; apps: number }>(),
      one(`SELECT COUNT(*) AS n FROM jobs WHERE status = 'draft'`)])
    kpis.vacancies = { value: open, pending: pending.results.length, closingSoon: closing.results.length, drafts }
    if (can(me, 'jobs.publish') && pending.results.length) groups.unshift({ key: 'approve', title: 'Vacancies to approve', more: '#/jobs', items: pending.results.map((j) => ({
      title: j.title, sub: `Sent by ${j.created_by ?? 'the team'}`, link: `#/jobs/${j.id}`, tone: 'hot', when: `Waiting since ${j.updated_at}` })) })
    if (can(me, 'jobs.manage') && closing.results.length) groups.push({ key: 'closing', title: 'Vacancies closing this week', more: '#/jobs', items: closing.results.map((j) => ({
      title: j.title, sub: `${j.apps} ${j.apps === 1 ? 'application' : 'applications'}`, link: `#/jobs/${j.id}`, tone: 'due', when: `Closes ${j.closing_date}` })) })
  })())

  // Hiring decisions waiting for my approval (named as the approver, or any approver when none is named).
  if (can(me, 'jobs.publish')) work.push((async () => {
    const rows = (await db.prepare(`SELECT o.id, o.position, o.approver, o.updated_at, c.name, j.title AS job FROM offers o JOIN enquiries e ON e.id = o.enquiry_id
      JOIN contacts c ON c.id = e.contact_id LEFT JOIN jobs j ON j.id = o.job_id WHERE o.status = 'approval' AND (o.approver IS NULL OR o.approver = '' OR o.approver = ?)
      ORDER BY o.updated_at LIMIT 8`).bind(me.name).all<{ id: number; position: string | null; approver: string | null; updated_at: string; name: string; job: string | null }>()).results
    if (rows.length) groups.unshift({ key: 'offers', title: 'Offers to approve', more: '#/offers?status=approval', items: rows.map((o) => ({
      title: o.name, sub: o.position ?? o.job ?? 'Offer', link: `#/offers/${o.id}`, tone: 'hot', when: `Waiting since ${o.updated_at}` })) })
  })())

  await Promise.all(work)

  // First-time setup, for people who manage settings.
  let setup = null
  if (can(me, 'settings.manage')) setup = await setupStatus(env)
  return { days, today, kpis, groups, setup }
}

/** The setup checklist: each step is done when the portal shows it, or when someone marked it done. */
export async function setupStatus(env: Env) {
  const s = await settings(env)
  const db = env.DB
  const saved = new Set((await db.prepare('SELECT key FROM settings').all<{ key: string }>()).results.map((r) => r.key))
  const users = (await db.prepare('SELECT COUNT(*) AS n FROM users WHERE active = 1').first<{ n: number }>())?.n ?? 0
  const jobs = (await db.prepare('SELECT COUNT(*) AS n FROM jobs').first<{ n: number }>())?.n ?? 0
  const mailTest = (await db.prepare(`SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '[Test]%'`).first<{ n: number }>())?.n ?? 0
  const done = new Set(s.setup.done)
  const steps = [
    { key: 'organisation', title: 'Name the portal', text: 'The name your team sees, and how lists look.', link: '#/settings/general', done: saved.has('general') },
    { key: 'team', title: 'Who gets alerts', text: 'Sender name and the team addresses for new submissions.', link: '#/settings/inbox/alerts', done: saved.has('teamEmails') || saved.has('senderName') },
    { key: 'email', title: 'Send a test email', text: 'Check that emails reach people.', link: '#/settings/email', done: mailTest > 0 },
    { key: 'people', title: 'Invite your team', text: 'Give each person a role.', link: '#/users', done: users > 1 },
    { key: 'recruitment', title: 'Recruitment stages and form', text: 'The steps candidates go through, and what the application form asks.', link: '#/settings/hiring', done: saved.has('recruitment') },
    { key: 'forms', title: 'Website forms', text: 'Which forms are open, and limits.', link: '#/settings/inbox/forms', done: saved.has('intake') },
    { key: 'job', title: 'Post your first vacancy', text: 'Write it, publish it, and it appears on the Careers page.', link: '#/jobs/new', done: jobs > 0 },
  ].map((st) => ({ ...st, done: st.done || done.has(st.key) }))
  return { dismissed: s.setup.dismissed, steps, complete: steps.every((x) => x.done) }
}
