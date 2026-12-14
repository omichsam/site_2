// "Check before you do it": a short box that says what is about to happen, with Continue and
// Cancel, before anything is sent, deleted, published, approved, moved or changed. Used by the
// team portal, the employer portal, the job seeker portal and the applicant page, through their
// request helpers, so every action is covered without each button asking on its own.
//
// Each person chooses how often it asks, in the box itself (kept in this browser):
//   important: before sending, deleting, publishing, approving, moving and similar (the default)
//   all: before every change
//   off: never
// An admin can require it for a whole portal (System → Check before changes): then it always asks,
// at that level, and the choice is not offered. boot.js passes the rule in window.__avgCheck.
// A page that already asked (its own confirmation or review) passes { checked: true }.

const KEY = 'avg-check-first'
export const CANCELLED = 'Cancelled'
/** 'important' or 'all' when an admin requires the check here; '' when each person chooses. */
export const requiredLevel = () => { const v = typeof window !== 'undefined' ? window.__avgCheck : ''; return v === 'important' || v === 'all' ? v : '' }
export const checkLevel = () => { if (requiredLevel()) return requiredLevel(); try { return localStorage.getItem(KEY) || 'important' } catch { return 'important' } }
const setLevel = (v) => { try { localStorage.setItem(KEY, v) } catch { /* private mode */ } }

// The same rules are in src/system.ts (confirmNeeded): keep them in step.
// Never asked: signing in and out, reading, searching, previews, drafts kept as you type, marks of what you have seen.
const QUIET = /\/(login|logout|sign-?in|sign-?out|sign-?up|switch|link|oauth|password|code|verify|which|session|heartbeat|seen|read|unread|mark-read|track|preview|search|suggest|extract|draft|drafts|autosave|typing|nav|prefs\/nav|notifications\/seen|calendar\/feed|ping|stats)(\/|$|\?)/i
// Asked in "important" mode. [pattern, what it does in plain words]
const IMPORTANT = [
  [/\/(erase|purge)/i, 'Delete this person’s data for good'],
  [/\/(send|reply|email|message|mail|invite|remind|chase|share|forward)(\/|$|\?|-)/i, 'Send this'],
  [/\/(publish|deploy|rebuild)/i, 'Publish it, so it goes live'],
  [/\/(approve|approval)/i, 'Approve it'],
  [/\/(reject|regret|decline)/i, 'Turn it down'],
  [/\/(accept)/i, 'Accept it'],
  [/\/(withdraw)/i, 'Withdraw it'],
  [/\/(offer|offers)(\/|$)/i, 'Change the offer'],
  [/\/(move|stage|bulk)(\/|$|\?)/i, 'Move it to another stage'],
  [/\/(close|cancel|pause|archive|spam|trash)(\/|$|\?)/i, 'Close or put it away'],
  [/\/(reset|discard|restore|revoke|disconnect)(\/|$|\?)/i, 'Reset it'],
  [/\/(import|upload)(\/|$|\?)/i, 'Bring it in'],
  [/\/(plan|seats|billing|payment|pay)(\/|$|\?)/i, 'Change the plan or payment'],
  [/\/(role|roles|users|accounts|access|permissions)(\/|$|\?)/i, 'Change who can do what'],
]
const VERB = { DELETE: 'Delete this', POST: 'Save this', PUT: 'Save the changes', PATCH: 'Save the changes' }

/** What a request would do, in plain words; null when it is not worth asking. */
export function describe(method, path, body, level = checkLevel()) {
  method = String(method || 'GET').toUpperCase()
  if (method === 'GET' || method === 'HEAD' || level === 'off' || QUIET.test(path)) return null
  const hit = IMPORTANT.find(([re]) => re.test(path))
  if (method === 'DELETE') return { title: hit && /erase|purge/i.test(path) ? hit[1] : 'Delete this', detail: details(body), danger: true }
  if (!hit && level !== 'all') return null
  return { title: hit ? hit[1] : VERB[method] || 'Do this', detail: details(body), danger: !!hit && /delete|turn it down|withdraw|reset/i.test(hit[1]) }
}
// Field and setting names as people know them. Anything else: "clientCompanyId" → "Client company".
const LABELS = {
  // Settings groups (Settings page)
  senderName: 'Sender name', senderEmail: 'Sender address', teamEmails: 'Team alert addresses', contactEmails: 'Enquiry alert addresses', cvEmails: 'Application alert addresses', digest: 'Daily summary',
  replyPromise: 'Reply promise', replyTargetHours: 'Reply-time target', signature: 'Company signature', confirmContact: 'Enquiry confirmation email', confirmCv: 'CV confirmation email', confirmApply: 'Job application confirmation email',
  templates: 'Reply templates', assignment: 'Assignment rules', retentionMonths: 'Keeping submissions', cvMonths: 'Keeping CVs', auditMonths: 'Keeping the activity log', reports: 'Scheduled reports',
  inbox: 'Inbox', security: 'Security', general: 'General', intake: 'Website forms', userDefaults: 'Defaults for new users', api: 'API access', recruitment: 'Recruitment', setup: 'Setup guide',
  portalAccess: 'Portal access', portalPages: 'Portal pages', employerPortal: 'Employer portal', employerPlans: 'Employer plans', settingsAccess: 'Who changes settings',
  stageEmails: 'Stage emails', stages: 'Stages', employmentTypes: 'Types of work', workModes: 'Work modes', departments: 'Departments', locations: 'Locations', requireApproval: 'Approval before publishing',
  formFields: 'Application form fields', defaultQuestions: 'Default questions', criteria: 'Scorecard criteria', knockout: 'Must-have questions',
  // Records
  client_company_id: 'Employer', company_id: 'Company', job_id: 'Vacancy', contact_id: 'Contact', owner: 'Owner', owner_id: 'Owner', assignee: 'Assigned to', due_on: 'Due date', due_at: 'Due time',
  starts_at: 'Start time', ends_at: 'End time', salary_min: 'Lowest salary', salary_max: 'Highest salary', salary_period: 'Salary period', show_salary: 'Show the salary', closing_date: 'Closing date', closes_on: 'Closing date',
  work_mode: 'Work mode', employment_type: 'Type of work', html: 'Content', body: 'Text', text: 'Text', subject: 'Subject', status: 'Status', stage: 'Stage', rating: 'Rating', notes: 'Notes', note: 'Note',
  tags: 'Tags', role: 'Role', permissions: 'Permissions', email: 'Email address', phone: 'Phone', name: 'Name', title: 'Title', description: 'Description', location: 'Location', plan: 'Plan', plan_until: 'Plan end date',
  seats: 'Team places', amount: 'Amount', months: 'Months', reason: 'Reason', message: 'Message', password: 'Password', apply: 'How people apply', form: 'Application form', questions: 'Questions',
}
const fieldName = (k) => LABELS[k] || String(k).replace(/_?(id|ids)$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase().replace(/^./, (c) => c.toUpperCase()) || k
function details(body) {
  if (!body || typeof body !== 'object' || body instanceof FormData) return ''
  const bits = []
  if (Array.isArray(body.refs) && body.refs.length) bits.push(`${body.refs.length} ${body.refs.length === 1 ? 'item' : 'items'}`)
  if (Array.isArray(body.ids) && body.ids.length) bits.push(`${body.ids.length} ${body.ids.length === 1 ? 'item' : 'items'}`)
  if (typeof body.stage === 'string' && body.stage) bits.push(`to “${body.stage.replace(/_/g, ' ')}”`)
  if (typeof body.to === 'string' && body.to) bits.push(`to ${body.to}`)
  if (body.email === true) bits.push('with an email')
  // Otherwise: what is being changed, by name (settings saved send only the parts changed).
  if (!bits.length) {
    const skip = /^(id|ids|ref|refs|token|csrf|checked|_.*)$/i
    const keys = Object.keys(body).filter((k) => !skip.test(k) && body[k] !== undefined)
    if (keys.length) {
      const names = [...new Set(keys.map(fieldName))]
      bits.push(`Changes: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ` and ${names.length - 6} more` : ''}`)
    }
  }
  return bits.join(' · ')
}

// A native confirm() answered a moment ago already asked: don't ask twice.
let askedAt = 0
if (typeof window !== 'undefined' && !window.__checkFirstWrapped) {
  const native = window.confirm.bind(window)
  window.confirm = (m) => { const ok = native(m); askedAt = Date.now(); return ok }
  window.__checkFirstWrapped = true
}
let open = null

/**
 * Resolves to go ahead or not: 'asked' when the person saw a box and chose Continue (or a page's own
 * confirmation a moment ago), true when there was nothing to ask, false when they cancelled.
 * force: ask even if the rules here say it isn't needed (the server asked for it).
 */
export function checkFirst(method, path, body, { checked = false, what = '', force = false } = {}) {
  if (checked) return Promise.resolve(true)
  if (Date.now() - askedAt < 2500) return Promise.resolve('asked')
  const d = describe(method, path, body) || (force ? { title: VERB[String(method || '').toUpperCase()] || 'Do this', detail: details(body), danger: String(method).toUpperCase() === 'DELETE' } : null)
  if (!d) return Promise.resolve(true)
  if (open) return open
  open = new Promise((resolve) => {
    const prev = document.activeElement
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
    const wrap = el('div', 'cf-back')
    const box = el('div', `cf-box${d.danger ? ' danger' : ''}`)
    box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-modal', 'true')
    const h = el('h2', 'cf-title', what || d.title)
    h.id = `cf-${Date.now()}`; box.setAttribute('aria-labelledby', h.id)
    const p = el('p', 'cf-text', d.danger ? 'This can’t easily be undone. Check before you continue.' : 'Check this is what you want before it happens.')
    const det = d.detail ? el('p', 'cf-detail', d.detail) : null
    const row = el('div', 'cf-row')
    const go = el('button', `cf-go${d.danger ? ' danger' : ''}`, d.danger ? 'Yes, continue' : 'Continue')
    const no = el('button', 'cf-no', 'Cancel')
    go.type = no.type = 'button'
    row.append(go, no)
    // Required by an admin: a note in place of the choice.
    const required = requiredLevel()
    const pref = required ? el('p', 'cf-pref cf-required', required === 'all' ? 'Your admin asks everyone to check every change first.' : 'Your admin asks everyone to check important actions first.') : el('label', 'cf-pref')
    const sel = required ? null : el('select')
    if (sel) {
      for (const [v, t] of [['important', 'Ask before important actions'], ['all', 'Ask before every change'], ['off', 'Don’t ask me']]) { const o = el('option', null, t); o.value = v; if (v === checkLevel()) o.selected = true; sel.append(o) }
      sel.onchange = () => setLevel(sel.value)
      pref.append(el('span', null, 'In future:'), sel)
    }
    box.append(h, p, ...(det ? [det] : []), row, pref)
    wrap.append(box)
    const done = (ok) => { wrap.remove(); document.removeEventListener('keydown', key, true); open = null; askedAt = Date.now(); prev?.focus?.(); resolve(ok ? 'asked' : false) }
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(false) } if (e.key === 'Tab') { const f = [go, no, sel].filter(Boolean); const i = f.indexOf(document.activeElement); if (i >= 0) { e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus() } } }
    go.onclick = () => done(true); no.onclick = () => done(false)
    wrap.onclick = (e) => { if (e.target === wrap) done(false) }
    document.addEventListener('keydown', key, true)
    document.body.append(wrap)
    ;(d.danger ? no : go).focus()
  })
  return open
}

const cancelled = () => { const e = new Error(CANCELLED); e.cancelled = true; return e }

/**
 * Asks when needed, then sends. doFetch(extraHeaders) makes the request. A change the person confirmed
 * carries the header x-confirmed: 1. When an admin requires the check (System → Check before changes),
 * the server refuses a change without it (428, with the rule): this page then learns the rule, asks,
 * and sends it again, so a page opened before the rule changed still asks. Throws CANCELLED on Cancel.
 */
export async function confirmAndSend(method, path, body, doFetch, { checked = false, what = '' } = {}) {
  const ok = await checkFirst(method, path, body, { checked, what })
  if (!ok) throw cancelled()
  let res = await doFetch(ok === 'asked' || checked ? { 'x-confirmed': '1' } : {})
  if (res.status === 428) {
    const d = await res.clone().json().catch(() => ({}))
    if (d.confirm && typeof window !== 'undefined') window.__avgCheck = d.confirm
    if (!(await checkFirst(method, path, body, { force: true, what }))) throw cancelled()
    res = await doFetch({ 'x-confirmed': '1' })
  }
  return res
}
