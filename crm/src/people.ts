// Contacts (one per email address) and the companies they write from.
import { diff, logActivity } from './activity'

const CONTACT_LABELS = { name: 'Name', phone: 'Phone', job_title: 'Job title', company: 'Organisation', tags: 'Tags', notes: 'Notes' }
const COMPANY_LABELS = { name: 'Name', website: 'Website', industry: 'Industry', phone: 'Phone', location: 'Location', notes: 'Notes' }
import type { User } from './auth'
import { stageOf, stageLabel } from './enquiries'
import { can } from './permissions'
import { settings } from './settings'
import { type Env, clean, fail, isEmail, json, nowIso } from './util'

const like = (q: string) => `%${q.replace(/[%_]/g, '')}%`
/** Phone numbers compared by their last nine digits, so 0712… and +254712… match. */
const phoneKey = (p: unknown) => String(p ?? '').replace(/\D/g, '').slice(-9)
/** Company names compared without case, punctuation or endings such as Ltd and Limited. */
export const companyKey = (n: unknown) => String(n ?? '').toLowerCase().replace(/&/g, 'and').replace(/\b(ltd|limited|plc|llc|inc|co|company|group|kenya)\b/g, '').replace(/[^a-z0-9]/g, '')

/** People who may be the same as this one: the same phone number, or the same name. */
async function duplicatesOf(env: Env, c: { id: number; name: string; phone: string | null }) {
  const rows = await env.DB.prepare(`SELECT c.id, c.name, c.email, c.phone, co.name AS company, (SELECT COUNT(*) FROM enquiries e WHERE e.contact_id = c.id) AS submissions
    FROM contacts c LEFT JOIN companies co ON co.id = c.company_id WHERE c.id != ? AND (c.name = ? COLLATE NOCASE OR (? != '' AND c.phone IS NOT NULL)) LIMIT 200`)
    .bind(c.id, c.name, phoneKey(c.phone)).all<{ id: number; name: string; phone: string | null }>()
  const key = phoneKey(c.phone)
  return rows.results.filter((r) => r.name.toLowerCase() === c.name.toLowerCase() || (key.length >= 7 && phoneKey(r.phone) === key)).slice(0, 5)
}

export async function peopleRoute(req: Request, env: Env, path: string, url: URL, me: User): Promise<Response> {
  const who = me.name

  // ----- contacts -----
  if (path === '/api/contacts' && req.method === 'GET') {
    const q = (url.searchParams.get('q') ?? '').trim()
    const company = Number(url.searchParams.get('company')) || 0
    const where: string[] = []
    const args: unknown[] = []
    if (q) { where.push('(c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? OR co.name LIKE ? OR c.tags LIKE ?)'); args.push(...Array(5).fill(like(q))) }
    if (company) { where.push('c.company_id = ?'); args.push(company) }
    const rows = await env.DB.prepare(`SELECT c.id, c.name, c.email, c.phone, c.job_title, c.tags, c.created_at, c.company_id, co.name AS company,
        (SELECT COUNT(*) FROM enquiries e WHERE e.contact_id = c.id) AS submissions,
        (SELECT COUNT(*) FROM enquiries e WHERE e.contact_id = c.id AND e.status NOT IN ('won','lost','closed')) AS open,
        (SELECT MAX(COALESCE(e.last_inbound_at, e.created_at)) FROM enquiries e WHERE e.contact_id = c.id) AS last_contact
      FROM contacts c LEFT JOIN companies co ON co.id = c.company_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY last_contact DESC NULLS LAST, c.id DESC LIMIT 500`).bind(...args).all()
    return json({ ok: true, items: rows.results })
  }
  // A new contact, typed in by the team. One contact per email address; a match by phone is offered too.
  if (path === '/api/contacts' && req.method === 'POST') {
    const input = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const name = clean(input.name, 120)
    const email = clean(input.email, 254).toLowerCase()
    if (!name) return fail('A contact needs a name.')
    if (!isEmail(email)) return fail('Enter a valid email address.')
    const same = await env.DB.prepare('SELECT id, name FROM contacts WHERE email = ?').bind(email).first<{ id: number; name: string }>()
    if (same) return json({ ok: false, error: `${same.name} already has this email address.`, existing: same.id }, 409)
    const phone = clean(input.phone, 40)
    if (phone && input.force !== true) {
      const key = phoneKey(phone)
      const rows = await env.DB.prepare('SELECT id, name, phone FROM contacts WHERE phone IS NOT NULL').all<{ id: number; name: string; phone: string }>()
      const hit = key.length >= 7 ? rows.results.find((r) => phoneKey(r.phone) === key) : undefined
      if (hit) return json({ ok: false, error: `${hit.name} already has this phone number. Is it the same person?`, existing: hit.id, canForce: true }, 409)
    }
    let companyId: number | null = null
    const companyName = clean(input.company, 160)
    if (companyName) companyId = await companyFor(env, companyName)
    const res = await env.DB.prepare('INSERT INTO contacts (email, name, phone, organisation, company_id, job_title, tags, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(email, name, phone || null, companyName || null, companyId, clean(input.job_title, 120) || null, clean(input.tags, 300) || null, clean(input.notes, 5000, true) || null).run()
    await logActivity(env, who, 'created', 'contact', res.meta.last_row_id, `Added contact ${name}`)
    return json({ ok: true, id: res.meta.last_row_id }, 201)
  }
  // Merge another contact into this one: their submissions, tasks and notes move here.
  const merge = path.match(/^\/api\/contacts\/(\d+)\/merge$/)
  if (merge && req.method === 'POST') {
    if (!can(me, 'contacts.delete')) return fail('Merging needs the “Delete companies” permission, as one record is removed.', 403)
    const keep = Number(merge[1])
    const from = Number(((await req.json().catch(() => ({}))) as { from?: unknown }).from)
    if (!from || from === keep) return fail('Choose the contact to merge in.')
    const [a, b] = await Promise.all([
      env.DB.prepare('SELECT * FROM contacts WHERE id = ?').bind(keep).first<Record<string, string | number | null>>(),
      env.DB.prepare('SELECT * FROM contacts WHERE id = ?').bind(from).first<Record<string, string | number | null>>()])
    if (!a || !b) return fail('Contact not found', 404)
    const pick = (k: string) => a[k] ?? b[k] ?? null
    const notes = [a.notes, b.notes].filter(Boolean).join('\n\n') || null
    const tags = [...new Set([a.tags, b.tags].filter(Boolean).join(',').split(',').map((t) => t.trim()).filter(Boolean))].join(', ') || null
    await env.DB.batch([
      env.DB.prepare('UPDATE enquiries SET contact_id = ? WHERE contact_id = ?').bind(keep, from),
      env.DB.prepare('UPDATE tasks SET contact_id = ? WHERE contact_id = ?').bind(keep, from),
      // Their candidate profile (and talent-pool place) moves too, unless this person already has one.
      env.DB.prepare('UPDATE OR IGNORE candidates SET contact_id = ? WHERE contact_id = ?').bind(keep, from),
      env.DB.prepare('UPDATE contacts SET phone = ?, organisation = ?, company_id = ?, job_title = ?, notes = ?, tags = ?, updated_at = ? WHERE id = ?')
        .bind(pick('phone'), pick('organisation'), pick('company_id'), pick('job_title'), notes, tags, nowIso(), keep),
      env.DB.prepare('DELETE FROM contacts WHERE id = ?').bind(from),
    ])
    await logActivity(env, who, 'merged', 'contact', keep, `Merged ${String(b.name)} (${String(b.email)}) into ${String(a.name)}`)
    return json({ ok: true })
  }
  const c = path.match(/^\/api\/contacts\/(\d+)$/)
  if (c) {
    const id = Number(c[1])
    const contact = await env.DB.prepare(`SELECT c.*, co.name AS company FROM contacts c LEFT JOIN companies co ON co.id = c.company_id WHERE c.id = ?`).bind(id).first<Record<string, unknown>>()
    if (!contact) return fail('Contact not found', 404)
    if (req.method === 'GET') {
      const s = await settings(env)
      const subs = await env.DB.prepare(`SELECT e.id, e.ref, e.form, e.status, e.stage, e.rating, e.owner, e.enquiry_type, e.solution, e.created_at, e.follow_up_on, e.details, j.title AS job, j.id AS job_id
        FROM enquiries e LEFT JOIN jobs j ON j.id = e.job_id WHERE e.contact_id = ? ORDER BY e.created_at DESC`).bind(id).all<{ id: number; ref: string; form: string; stage: string | null; status: 'new'; details: string | null }>()
      const submissions = subs.results.map(({ details, ...r }) => {
        const st = stageOf(s, r)
        let d: Record<string, string> = {}
        try { d = details ? JSON.parse(details) : {} } catch { /* none */ }
        return { ...r, stage: st, stage_label: st ? stageLabel(s, st) : null, details: d }
      })
      const tasks = await env.DB.prepare(`SELECT t.*, e.ref FROM tasks t LEFT JOIN enquiries e ON e.id = t.enquiry_id WHERE t.contact_id = ? OR e.contact_id = ? ORDER BY t.done_at IS NOT NULL, t.due_on LIMIT 50`).bind(id, id).all()
      // One timeline across every submission: emails in and out, notes and events.
      const timeline = await env.DB.prepare(`SELECT m.kind, m.author, m.subject, m.body, m.delivery, m.created_at, e.ref
          FROM messages m JOIN enquiries e ON e.id = m.enquiry_id WHERE e.contact_id = ? ORDER BY m.created_at DESC LIMIT 200`).bind(id).all()
      const activity = await env.DB.prepare(`SELECT * FROM activity WHERE (entity_type = 'contact' AND entity_id = ?) OR (entity_type = 'submission' AND entity_id IN (SELECT ref FROM enquiries WHERE contact_id = ?)) ORDER BY id DESC LIMIT 50`).bind(String(id), id).all()
      const duplicates = await duplicatesOf(env, { id, name: String(contact.name), phone: (contact.phone as string | null) ?? null })
      return json({ ok: true, contact, submissions, timeline: timeline.results, activity: activity.results, tasks: tasks.results, duplicates, stages: s.recruitment.stages })
    }
    if (req.method === 'PATCH') {
      const input = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const name = clean(input.name ?? contact.name, 120)
      if (!name) return fail('A contact needs a name.')
      let companyId = contact.company_id as number | null
      if ('company' in input) {
        const companyName = clean(input.company, 160)
        if (!companyName) companyId = null
        else companyId = await companyFor(env, companyName)
      }
      const withCompany = 'SELECT c.name, c.phone, c.job_title, c.notes, c.tags, co.name AS company FROM contacts c LEFT JOIN companies co ON co.id = c.company_id WHERE c.id = ?'
      const before = await env.DB.prepare(withCompany).bind(id).first<Record<string, unknown>>()
      await env.DB.prepare(`UPDATE contacts SET name = ?, phone = ?, job_title = ?, notes = ?, tags = ?, company_id = ?, updated_at = ? WHERE id = ?`)
        .bind(name, clean(input.phone ?? contact.phone, 40) || null, clean(input.job_title ?? contact.job_title, 120) || null,
          clean(input.notes ?? contact.notes, 5000, true) || null, clean(input.tags ?? contact.tags, 300) || null, companyId, nowIso(), id).run()
      const after = await env.DB.prepare(withCompany).bind(id).first<Record<string, unknown>>()
      await logActivity(env, who, 'updated', 'contact', id, `Updated contact ${name}`, { changes: diff(before, after ?? {}, CONTACT_LABELS) })
      return json({ ok: true })
    }
    return fail('Not found', 404)
  }

  // ----- companies -----
  if (path === '/api/companies' && req.method === 'GET') {
    const q = (url.searchParams.get('q') ?? '').trim()
    const rows = await env.DB.prepare(`SELECT co.*,
        (SELECT COUNT(*) FROM contacts c WHERE c.company_id = co.id) AS contacts,
        (SELECT COUNT(*) FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE c.company_id = co.id) AS submissions,
        (SELECT COUNT(*) FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE c.company_id = co.id AND e.status NOT IN ('won','lost','closed')) AS open,
        (SELECT MAX(e.created_at) FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE c.company_id = co.id) AS last_contact
      FROM companies co ${q ? 'WHERE co.name LIKE ? OR co.industry LIKE ? OR co.location LIKE ?' : ''}
      ORDER BY last_contact DESC NULLS LAST, co.name COLLATE NOCASE LIMIT 500`).bind(...(q ? [like(q), like(q), like(q)] : [])).all()
    return json({ ok: true, items: rows.results })
  }
  if (path === '/api/companies' && req.method === 'POST') {
    const input = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const name = clean(input.name, 160)
    if (!name) return fail('A company needs a name.')
    const exists = await similarCompany(env, name)
    if (exists) return json({ ok: false, error: exists.name.toLowerCase() === name.toLowerCase() ? 'A company with that name already exists.' : `This looks like ${exists.name}, which is already saved.`, existing: exists.id }, 409)
    const res = await env.DB.prepare('INSERT INTO companies (name, website, industry, phone, location, notes) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(name, website(input.website), clean(input.industry, 120) || null, clean(input.phone, 40) || null, clean(input.location, 120) || null, clean(input.notes, 5000, true) || null).run()
    await logActivity(env, who, 'created', 'company', res.meta.last_row_id, `Added company ${name}`)
    return json({ ok: true, id: res.meta.last_row_id }, 201)
  }
  const co = path.match(/^\/api\/companies\/(\d+)$/)
  if (co) {
    const id = Number(co[1])
    const company = await env.DB.prepare('SELECT * FROM companies WHERE id = ?').bind(id).first<Record<string, unknown>>()
    if (!company) return fail('Company not found', 404)
    if (req.method === 'GET') {
      const contacts = await env.DB.prepare(`SELECT c.id, c.name, c.email, c.phone, c.job_title,
          (SELECT COUNT(*) FROM enquiries e WHERE e.contact_id = c.id) AS submissions FROM contacts c WHERE c.company_id = ? ORDER BY c.name COLLATE NOCASE`).bind(id).all()
      const subs = await env.DB.prepare(`SELECT e.ref, e.form, e.status, e.owner, e.enquiry_type, e.solution, e.created_at, c.name
          FROM enquiries e JOIN contacts c ON c.id = e.contact_id WHERE c.company_id = ? ORDER BY e.created_at DESC`).bind(id).all()
      const activity = await env.DB.prepare(`SELECT * FROM activity WHERE entity_type = 'company' AND entity_id = ? ORDER BY id DESC LIMIT 30`).bind(String(id)).all()
      return json({ ok: true, company, contacts: contacts.results, submissions: subs.results, activity: activity.results })
    }
    if (req.method === 'PATCH') {
      const input = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const name = clean(input.name ?? company.name, 160)
      if (!name) return fail('A company needs a name.')
      const clash = await env.DB.prepare('SELECT id FROM companies WHERE name = ? COLLATE NOCASE AND id != ?').bind(name, id).first()
      if (clash) return fail('Another company already has that name.', 409)
      const before = { ...company }
      await env.DB.prepare('UPDATE companies SET name = ?, website = ?, industry = ?, phone = ?, location = ?, notes = ?, updated_at = ? WHERE id = ?')
        .bind(name, website(input.website ?? company.website), clean(input.industry ?? company.industry, 120) || null, clean(input.phone ?? company.phone, 40) || null,
          clean(input.location ?? company.location, 120) || null, clean(input.notes ?? company.notes, 5000, true) || null, nowIso(), id).run()
      const after = await env.DB.prepare('SELECT * FROM companies WHERE id = ?').bind(id).first<Record<string, unknown>>()
      await logActivity(env, who, 'updated', 'company', id, `Updated company ${name}`, { changes: diff(before, after ?? {}, COMPANY_LABELS) })
      return json({ ok: true })
    }
    if (req.method === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare('UPDATE contacts SET company_id = NULL WHERE company_id = ?').bind(id),
        env.DB.prepare('DELETE FROM companies WHERE id = ?').bind(id),
      ])
      await logActivity(env, who, 'deleted', 'company', id, `Deleted company ${String(company.name)} (its contacts were kept)`)
      return json({ ok: true })
    }
  }
  return fail('Not found', 404)
}

function website(v: unknown) {
  const s = clean(v, 200)
  if (!s) return null
  return /^https?:\/\//i.test(s) ? s : `https://${s}`
}

/** A saved company whose name matches, ignoring case, punctuation and endings such as Ltd. */
async function similarCompany(env: Env, name: string) {
  const key = companyKey(name)
  if (!key) return null
  const rows = await env.DB.prepare('SELECT id, name FROM companies').all<{ id: number; name: string }>()
  return rows.results.find((r) => companyKey(r.name) === key) ?? null
}

/** The company for a typed name: an existing one that matches, or a new one. */
export async function companyFor(env: Env, name: string) {
  const hit = await similarCompany(env, name)
  if (hit) return hit.id
  const res = await env.DB.prepare('INSERT OR IGNORE INTO companies (name) VALUES (?)').bind(name).run()
  return Number(res.meta.last_row_id) || (await env.DB.prepare('SELECT id FROM companies WHERE name = ? COLLATE NOCASE').bind(name).first<{ id: number }>())?.id || null
}
