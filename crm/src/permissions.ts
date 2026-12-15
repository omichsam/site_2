// Roles and permissions: what each person can see and do in the portal.
//  - Every user has one role. A role is a named set of permissions.
//  - The Admin role always has every permission and can't be changed, except the personal ones below.
//  - Personal permissions (Website developer) never come with a role: a super admin gives them
//    to one person at a time. Super admins (an admin with users.super_admin) have them.
//  - On top of the role, an admin can allow or deny single permissions for one person.
//  - Without "inbox.all", someone sees only submissions assigned to them or to no one.
import type { User } from './auth'
import { type Env, clean, fail, json } from './util'
import { logActivity } from './activity'

/** [key, group, label, description] */
export const PERMISSIONS = [
  ['inbox.contact', 'Inbox', 'Contact form submissions', 'Read enquiries people send through the website’s Contact form.'],
  ['inbox.cv', 'Inbox', 'CV submissions', 'Read CVs and job applications, and see the Candidates list.'],
  ['inbox.all', 'Inbox', 'See everyone’s submissions', 'Also submissions assigned to colleagues. Without it: only their own and unassigned ones.'],
  ['inbox.edit', 'Inbox', 'Move and assign submissions', 'Change the stage, the person responsible and the follow-up date.'],
  ['inbox.reply', 'Inbox', 'Reply to enquiries', 'Send emails from the portal to the people who wrote in.'],
  ['inbox.note', 'Inbox', 'Add internal notes', 'Write notes on a submission that only the team can see.'],
  ['inbox.bulk', 'Inbox', 'Bulk actions', 'Select many submissions and change them in one go.'],
  ['inbox.cv_download', 'Inbox', 'Download CV files', 'Open and download the CV files candidates attached.'],
  ['inbox.export', 'Inbox', 'Export to CSV', 'Download submissions as a spreadsheet (CSV).'],
  ['contacts.view', 'People', 'See contacts and companies', 'Look up the people and organisations who have been in touch.'],
  ['contacts.edit', 'People', 'Edit contacts and companies', 'Add people and companies, and change their details, tags and notes.'],
  ['contacts.delete', 'People', 'Merge and delete', 'Merge duplicate contacts and delete companies (their people are kept).'],
  ['jobs.view', 'Recruitment', 'See vacancies', 'Open vacancies and see who applied.'],
  ['jobs.manage', 'Recruitment', 'Run recruitment', 'Write vacancies, screen and shortlist candidates, schedule interviews and move them through the stages.'],
  ['jobs.publish', 'Recruitment', 'Approve vacancies and hiring decisions', 'Approve, publish, pause and close vacancies, and approve the selected candidate. Without it, these wait for approval.'],
  ['recruit.offers', 'Recruitment', 'Offers and salaries', 'Prepare and send job offers, see offered salaries and track onboarding.'],
  ['recruit.privacy', 'Recruitment', 'Candidate data requests', 'Export everything held about a candidate, and delete it when they ask or when it is no longer needed.'],
  ['recruit.delete', 'Recruitment', 'Delete applications', 'Delete a finished application (not successful or withdrawn), giving a reason. Open and hired applications can’t be deleted.'],
  ['tasks.all', 'Recruitment', 'Everyone’s tasks', 'See and change tasks and interviews of the whole team, not only their own.'],
  ['analytics.view', 'Reports', 'Analytics', 'Charts of submissions, where they come from and how quickly the team replies.'],
  ['analytics.team', 'Reports', 'Team performance', 'Workload and service delivery per team member: assignments, replies, response times, tasks and interviews.'],
  ['reports.export', 'Reports', 'Reports and exports', 'Download analytics reports (Excel, PDF) and set up reports sent by email.'],
  ['activity.view', 'Reports', 'Activity log', 'A list of who did what in the portal, and when.'],
  ['audit.security', 'Reports', 'Security events and audit exports', 'Sign-ins, failed sign-ins and other security events, with addresses, and exporting the activity log.'],
  ['website.edit', 'Website', 'Edit website content', 'Change website text, pages and sections. Changes stay as drafts.'],
  ['website.developer', 'Website', 'Website developer', 'Change links, web addresses, layout and site settings, add or remove sections and pages, and write beyond the word limits. Without it, editors change only the words and photos.'],
  ['website.publish', 'Website', 'Publish to the live website', 'Put draft changes live on the public website.'],
  ['media.manage', 'Website', 'Manage images', 'Upload, rename and delete images used on the website.'],
  ['website.connection', 'Website', 'Publishing connection', 'The technical link that rebuilds the website. Rarely needed.'],
  ['users.manage', 'Administration', 'Manage users', 'Invite people, change their role and switch accounts off.'],
  ['roles.manage', 'Administration', 'Manage roles', 'Create roles like this one and choose what each can do.'],
  ['billing.manage', 'Administration', 'Billing', 'Invoices, payments and what employers pay.'],
  ['settings.manage', 'Administration', 'Portal settings', 'Email, messages, forms, recruitment options, security and data.'],
  ['api.manage', 'Administration', 'API keys and webhooks', 'Connect other systems with API keys and webhooks. Technical.'],
] as const

export type Permission = (typeof PERMISSIONS)[number][0]
export const ALL: Permission[] = PERMISSIONS.map((p) => p[0])
const KNOWN = new Set<string>(ALL)
/** Given person by person, by a super admin; never part of a role, not even Admin. */
export const PERSONAL: readonly Permission[] = ['website.developer']
export const isPersonal = (p: string) => (PERSONAL as readonly string[]).includes(p)
/** An admin who may also give personal permissions and change other super admins. */
export const isSuper = (u: Pick<User, 'role' | 'super_admin'>) => u.role === 'admin' && !!u.super_admin

export interface Role { key: string; name: string; description: string; permissions: Permission[]; builtin: number; locked: boolean }

// ---------- loading ----------

const CACHE_MS = 15_000
let cache: { at: number; roles: Map<string, Role> } | null = null
const parse = (s: string | null | undefined): unknown => { try { return s ? JSON.parse(s) : null } catch { return null } }
const onlyKnown = (arr: unknown) => [...new Set((Array.isArray(arr) ? arr : []).filter((p): p is Permission => KNOWN.has(String(p))))]
/** What a role can carry: everything but the personal permissions. */
const forRole = (arr: unknown) => onlyKnown(arr).filter((p) => !isPersonal(p))
const ROLE_ALL = ALL.filter((p) => !isPersonal(p))

export async function roles(env: Env): Promise<Map<string, Role>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.roles
  const rows = await env.DB.prepare('SELECT key, name, description, permissions, builtin FROM roles ORDER BY sort, name COLLATE NOCASE')
    .all<{ key: string; name: string; description: string; permissions: string; builtin: number }>()
    .catch(() => ({ results: [] as { key: string; name: string; description: string; permissions: string; builtin: number }[] }))
  const map = new Map<string, Role>()
  for (const r of rows.results) {
    const locked = r.key === 'admin'
    map.set(r.key, { ...r, description: r.description ?? '', permissions: locked ? [...ROLE_ALL] : forRole(parse(r.permissions)), locked })
  }
  // Before the roles migration: admin = everything, staff = the old staff access.
  if (!map.has('admin')) map.set('admin', { key: 'admin', name: 'Admin', description: '', permissions: [...ROLE_ALL], builtin: 1, locked: true })
  cache = { at: Date.now(), roles: map }
  return map
}
const clearCache = () => { cache = null }

/** Per-person exceptions to their role: { permission: true (allow) | false (deny) }. */
export function overrides(u: User): Record<string, boolean> {
  const raw = parse(u.permissions) as Record<string, unknown> | null
  const out: Record<string, boolean> = {}
  if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) if (KNOWN.has(k) && typeof v === 'boolean') out[k] = v
  return out
}

/** Works out and attaches what this user may do. Admins always get everything. */
export async function loadAccess(env: Env, u: User) {
  const all = await roles(env)
  const role = all.get(u.role)
  const set = new Set<string>(role?.permissions ?? [])
  // Admins have everything but the personal permissions; for them only those exceptions count.
  for (const [k, v] of Object.entries(overrides(u))) {
    if (u.role === 'admin' && !isPersonal(k)) continue
    if (v) set.add(k); else set.delete(k)
  }
  if (isSuper(u)) for (const p of PERSONAL) set.add(p)
  u.perms = set
  u.roleName = role?.name ?? u.role
  return u
}

export const can = (u: User, p: Permission) => (u.role === 'admin' && !isPersonal(p)) || !!u.perms?.has(p)
export const denied = (what = 'do that') => fail(`You don’t have access to ${what}. Ask an admin.`, 403)

/** Which forms this person may see. */
export const formsFor = (u: User) => (['enquiry', 'cv'] as const).filter((f) => can(u, f === 'cv' ? 'inbox.cv' : 'inbox.contact'))

/** SQL (for enquiries aliased "e") limiting submissions to what this person may see. */
export function inboxScope(u: User): { sql: string; binds: unknown[] } {
  const parts: string[] = []
  const binds: unknown[] = []
  const forms = formsFor(u)
  if (forms.length < 2) parts.push(forms.length ? `e.form = '${forms[0]}'` : '0')
  if (!can(u, 'inbox.all')) { parts.push(`(e.owner = ? OR e.owner IS NULL OR e.owner = '')`); binds.push(u.name) }
  return { sql: parts.join(' AND '), binds }
}

/** Can this person see this one submission? */
export const canSee = (u: User, e: { form: string; owner: string | null }) =>
  formsFor(u).includes(e.form as 'enquiry' | 'cv') && (can(u, 'inbox.all') || !e.owner || e.owner === u.name)

/** Someone who isn't an admin can only hand out access they have themselves; personal permissions only a super admin hands out. */
export const within = (u: User, perms: Iterable<string>) => [...perms].every((p) => (isPersonal(p) ? isSuper(u) : u.role === 'admin' || u.perms?.has(p)))

// ---------- roles page ----------

const body = async (req: Request) => ((await req.json().catch(() => ({}))) as Record<string, unknown>)

function cleanRole(b: Record<string, unknown>) {
  const name = clean(b.name, 40)
  const description = clean(b.description, 200)
  const permissions = forRole(b.permissions)
  return { name, description, permissions }
}

/** /api/roles: list, create, change and remove roles. Needs roles.manage (reading also for users.manage). */
export async function rolesRoute(req: Request, env: Env, path: string, me: User): Promise<Response> {
  const counts = async () => Object.fromEntries((await env.DB.prepare('SELECT role, COUNT(*) AS n FROM users WHERE active = 1 GROUP BY role').all<{ role: string; n: number }>()).results.map((r) => [r.role, r.n]))

  if (path === '/api/roles' && req.method === 'GET') {
    if (!can(me, 'roles.manage') && !can(me, 'users.manage')) return denied('roles')
    const n = await counts()
    return json({
      ok: true,
      roles: [...(await roles(env)).values()].map((r) => ({ ...r, members: n[r.key] ?? 0 })),
      catalogue: PERMISSIONS.map(([key, group, label, description]) => ({ key, group, label, description, personal: isPersonal(key) })),
    })
  }
  if (!can(me, 'roles.manage')) return denied('roles')

  if (path === '/api/roles' && req.method === 'POST') {
    const r = cleanRole(await body(req))
    if (!r.name) return fail('Give the role a name.')
    if (!within(me, r.permissions)) return fail('You can only give a role access you have yourself.', 403)
    const base = r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'role'
    const all = await roles(env)
    if ([...all.values()].some((x) => x.name.toLowerCase() === r.name.toLowerCase())) return fail('A role with that name already exists.', 409)
    let key = base
    for (let i = 2; all.has(key); i++) key = `${base}-${i}`
    await env.DB.prepare('INSERT INTO roles (key, name, description, permissions, builtin, sort) VALUES (?, ?, ?, ?, 0, 50)')
      .bind(key, r.name, r.description, JSON.stringify(r.permissions)).run()
    clearCache()
    await logActivity(env, me.name, 'created', 'role', `role:${key}`, `Created the role ${r.name} (${r.permissions.length} permissions)`)
    return json({ ok: true, key }, 201)
  }

  const m = path.match(/^\/api\/roles\/([a-z0-9-]+)$/)
  if (!m) return fail('Not found', 404)
  const all = await roles(env)
  const role = all.get(m[1])
  if (!role) return fail('Role not found', 404)
  if (role.locked) return fail('The Admin role always has full access and can’t be changed.')

  if (req.method === 'PATCH') {
    const r = cleanRole(await body(req))
    if (!r.name) return fail('Give the role a name.')
    if ([...all.values()].some((x) => x.key !== role.key && x.name.toLowerCase() === r.name.toLowerCase())) return fail('A role with that name already exists.', 409)
    // Changing a role must not raise access beyond your own, nor take away access you can't give back.
    const changed = [...ALL.filter((p) => r.permissions.includes(p) !== role.permissions.includes(p))]
    if (!within(me, changed)) return fail('You can only add or remove access you have yourself.', 403)
    await env.DB.prepare(`UPDATE roles SET name = ?, description = ?, permissions = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE key = ?`)
      .bind(r.name, r.description, JSON.stringify(r.permissions), role.key).run()
    clearCache()
    const added = r.permissions.filter((p) => !role.permissions.includes(p))
    const removed = role.permissions.filter((p) => !r.permissions.includes(p))
    const what = [added.length && `+${added.join(', +')}`, removed.length && `-${removed.join(', -')}`, r.name !== role.name && `renamed to ${r.name}`].filter(Boolean).join('; ')
    const label = (p: string) => { const x = PERMISSIONS.find((y) => y[0] === p); return x ? `${x[1]}: ${x[2]}` : p }
    const changes = [
      ...(r.name !== role.name ? [{ field: 'Name', from: role.name, to: r.name }] : []),
      ...(r.description !== role.description ? [{ field: 'Description', from: role.description, to: r.description }] : []),
      ...added.map((p) => ({ field: label(p), from: 'Not allowed', to: 'Allowed' })),
      ...removed.map((p) => ({ field: label(p), from: 'Allowed', to: 'Not allowed' })),
    ]
    await logActivity(env, me.name, 'updated', 'role', `role:${role.key}`, `Changed the role ${role.name}${what ? `: ${what}` : ''}`, { changes })
    return json({ ok: true })
  }

  if (req.method === 'DELETE') {
    const moveTo = clean(new URL(req.url).searchParams.get('moveTo') ?? '', 40)
    const members = (await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE role = ?').bind(role.key).first<{ n: number }>())?.n ?? 0
    if (members) {
      const target = all.get(moveTo)
      if (!target || target.key === role.key) return fail(`${members} ${members === 1 ? 'person has' : 'people have'} this role. Choose a role to move them to.`)
      if (!within(me, target.permissions)) return fail('You can only move people to a role with access you have yourself.', 403)
      await env.DB.prepare('UPDATE users SET role = ? WHERE role = ?').bind(target.key, role.key).run()
    }
    await env.DB.prepare('DELETE FROM roles WHERE key = ?').bind(role.key).run()
    clearCache()
    await logActivity(env, me.name, 'deleted', 'role', `role:${role.key}`, `Deleted the role ${role.name}${members ? ` and moved ${members} to ${all.get(moveTo)?.name}` : ''}`)
    return json({ ok: true })
  }
  return fail('Not found', 404)
}

/** Whether a role key exists (for invites and role changes). */
export const roleExists = async (env: Env, key: string) => (await roles(env)).has(key)
export const roleOf = async (env: Env, key: string) => (await roles(env)).get(key)
