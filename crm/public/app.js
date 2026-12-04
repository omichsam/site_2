// Avenyra Portal: the website's forms in one place. Plain JavaScript, no build
// step. Everything shown is set with textContent, so nothing a visitor types
// can run as code here.

// ---------- words ----------
const STATUS = {
  enquiry: { new: 'New', contacted: 'Contacted', in_progress: 'In progress', won: 'Won', lost: 'Lost', closed: 'Closed' },
  cv: { new: 'New', contacted: 'Screening', in_progress: 'Shortlisted', won: 'Placed', lost: 'Not suitable', closed: 'Closed' },
}
const MAIN_STEPS = ['new', 'contacted', 'in_progress']
const OUTCOMES = ['won', 'lost', 'closed']
const FORM_NAME = { enquiry: 'Contact form', cv: 'CV submission' }
const FORM_SHORT = { enquiry: 'Contact', cv: 'CV' }
const TYPES = {
  enquiry: ['Request a consultation', 'Service enquiry', 'Partnership', 'Careers', 'General enquiry'],
  cv: ['Human Resources', 'Finance & Payroll', 'Administration', 'Healthcare', 'Engineering', 'Hospitality', 'General'],
}
const VIEWS = [['needs_reply', 'Needs reply'], ['due', 'Follow-ups'], ['open', 'Open'], ['done', 'Done'], ['all', 'All']]

const app = document.getElementById('app')
const state = { days: 30, user: null, after: null, inviteNotice: null, page: 'overview', form: '', view: 'open', type: '', q: '', items: [], stats: null, overview: null, selected: null, detail: null, mode: 'reply', provider: '', showTable: false }

// ---------- helpers ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k === 'class') el.className = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'text') el.textContent = v
    // Via the style API: the strict Content-Security-Policy blocks style attributes.
    else if (k === 'style') el.style.cssText = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)))
  return el
}
const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  inbox: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  file: 'M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7zM14 3v4h4M9 13h6M9 17h6',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  logout: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z',
  chat: 'M4 20l1.3-3.9A8 8 0 1 1 8 19.3z',
  reply: 'M10 9V5l-7 7 7 7v-4c5 0 8 1.5 11 5-1-5-4-10-11-11z',
  back: 'M15 18l-6-6 6-6',
  check: 'M5 12l5 5 9-11',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  rocket: 'M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1zM12 15l-3-3a22 22 0 0 1 2-3.9A12.9 12.9 0 0 1 22 2c0 2.7-.8 7.5-6 11a22.4 22.4 0 0 1-4 2zM9 12H4s.6-3 2-4c1.6-1.1 5 0 5 0M12 15v5s3-.6 4-2c1.1-1.6 0-5 0-5',
  briefcase: 'M4 8h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18',
  sidebar: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 4v16',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8',
}
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'i'); svg.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS(ns, 'path'); p.setAttribute('d', ICONS[name]); svg.append(p)
  return svg
}
// Put children in an element, leaving out empty (null) parts.
const fill = (el, ...children) => el.replaceChildren(...children.flat().filter((c) => c != null && c !== false))
const me = () => state.user?.name || ''
/** Same fill-in fields as the server: {first_name}, {name}, {ref}, {reply_time}, {company}, {my_name}. */
function fillIn(text, vars = {}) {
  const st = state.settings?.settings || {}
  const map = {
    '{first_name}': (vars.name || '').trim().split(/\s+/)[0] || 'there', '{name}': vars.name || '', '{ref}': vars.ref || '',
    '{reply_time}': st.replyPromise || '', '{company}': st.senderName || '', '{my_name}': vars.me ?? me(),
  }
  return String(text || '').replace(/\{[a-z_]+\}/g, (m) => map[m] ?? m)
}
const tplList = (form) => state.settings?.settings?.templates?.[form] || []
const initials = (name) => (name || '?').replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('') || '?'
const firstName = (name) => (name || '').trim().split(/\s+/)[0] || ''
const label = (form, s) => (STATUS[form] || STATUS.enquiry)[s] || s
async function call(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'content-type': 'application/json', 'x-crm': '1', ...(options.headers || {}) },
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({ ok: false, error: `Error ${res.status}` }))
  if (res.status === 401) { renderLogin('Your session ended. Please sign in again.'); throw new Error('signed out') }
  if (!res.ok || data.ok === false) throw new Error(data.error || `Error ${res.status}`)
  return data
}
function toast(text, bad = false) {
  document.querySelector('.toast')?.remove()
  const t = h('div', { class: `toast${bad ? ' bad' : ''}`, role: 'status' }, bad ? null : icon('check'), text)
  document.body.append(t)
  setTimeout(() => t.remove(), 3500)
}
const ago = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  const diff = (Date.now() - d.getTime()) / 1000
  if (diff < 60) return 'now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}d`
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
const agoLong = (iso) => { const a = ago(iso); return /^\d+[mhd]$/.test(a) ? `${a} ago` : a }
const full = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '')
const dayName = (iso) => {
  const d = new Date(iso); const t = new Date()
  const y = new Date(); y.setDate(t.getDate() - 1)
  if (d.toDateString() === t.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
}
const isoDate = (offsetDays) => { const d = new Date(Date.now() + 3 * 3600e3); d.setUTCDate(d.getUTCDate() + offsetDays); return d.toISOString().slice(0, 10) }
const statusTag = (form, s) => h('span', { class: `tag tag-st-${s}`, text: label(form, s) })
const formTag = (form) => h('span', { class: `tag tag-${form}`, text: FORM_SHORT[form] || form })
const fmtSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const greeting = () => { const hr = new Date().getHours(); return hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening' }

// ---------- sign in, reset, invite, first-time setup ----------
/** POST without the "signed out" redirect: for the screens used before signing in. */
async function post(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-crm': '1' }, body: JSON.stringify(body), credentials: 'same-origin' })
  const data = await res.json().catch(() => ({ ok: false, error: `Error ${res.status}` }))
  if (!res.ok || data.ok === false) throw new Error(data.error || `Error ${res.status}`)
  return data
}

/** A password box with a Show / Hide button. */
function pwField(name, text, autocomplete, extra = {}) {
  const input = h('input', { type: 'password', name, required: true, autocomplete, ...extra })
  const toggle = h('button', { type: 'button', class: 'pw-toggle', 'aria-label': `Show ${text.toLowerCase()}`, onclick: () => {
    const show = input.type === 'password'
    input.type = show ? 'text' : 'password'
    toggle.textContent = show ? 'Hide' : 'Show'
    toggle.setAttribute('aria-label', `${show ? 'Hide' : 'Show'} ${text.toLowerCase()}`)
  }, text: 'Show' })
  return h('label', { class: 'field' }, text, h('span', { class: 'pw' }, input, toggle))
}

/** Live checklist under a new password. */
function pwRules(input, confirm) {
  const rules = [
    ['len', 'At least 10 characters', (v) => v.length >= 10],
    ['match', 'Both passwords match', (v) => !!v && v === confirm.value],
  ]
  const list = h('ul', { class: 'pw-rules', 'aria-live': 'polite' }, ...rules.map(([key, text]) => h('li', { 'data-rule': key, text })))
  const update = () => rules.forEach(([key, , test]) => list.querySelector(`[data-rule=${key}]`).classList.toggle('met', test(input.value)))
  input.addEventListener('input', update); confirm.addEventListener('input', update)
  return list
}

function authLayout(...formChildren) {
  clearInterval(state.timer)
  const form = h('form', { novalidate: false }, h('div', { class: 'logo' }, h('span', { class: 'logo-mark', text: 'A' }), h('span', { style: 'color: var(--indigo)', text: 'Avenyra Portal' })), ...formChildren)
  app.replaceChildren(h('div', { class: 'login' },
    h('aside', { class: 'login-art' },
      h('div', { class: 'logo' }, h('span', { class: 'logo-mark', text: 'A' }), 'Avenyra Global'),
      h('div', {},
        h('h2', { text: 'Every website form, answered on time.' }),
        h('p', { text: 'Contact enquiries and CVs arrive here, with the full email conversation, follow-up dates and numbers that show what is working.' }),
        h('ul', {}, h('li', { text: 'Reply by email from here or from your mailbox' }), h('li', { text: 'Never miss a follow-up' }), h('li', { text: 'See where your enquiries come from' })),
      ),
      h('p', { class: 'fine', style: 'color: rgba(255,255,255,.55)', text: 'People. Potential. Progress.' }),
    ),
    h('main', { class: 'login-main' }, form),
  ))
  setTimeout(() => form.querySelector('input')?.focus(), 0)
  return form
}

/** Runs a form's submit with a busy button and the error shown in .error. */
function onSubmit(form, handler) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const err = form.querySelector('.error')
    const btn = form.querySelector('button[type=submit]')
    err.textContent = ''
    btn.disabled = true
    try { await handler(form) } catch (x) { err.textContent = x.message } finally { btn.disabled = false }
  })
}

function renderLogin(message = '') {
  state.user = null
  if (location.hash && !/^#\/?$/.test(location.hash) && !/^#\/(forgot|set-password)/.test(location.hash)) state.after = location.hash
  const form = authLayout(
    h('h1', { text: 'Sign in' }),
    h('p', { class: 'sub', text: 'Use your work email and your portal password.' }),
    h('label', { class: 'field' }, 'Email', h('input', { type: 'email', name: 'email', required: true, autocomplete: 'username', value: localStorage.getItem('crm-email') || '' })),
    pwField('password', 'Password', 'current-password'),
    h('div', { class: 'row-between' }, h('a', { href: '#/forgot', class: 'fine-link', text: 'Forgot password?' })),
    h('p', { class: 'error', role: 'alert', text: message }),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Sign in' }),
    h('p', { class: 'fine', text: 'New to the portal? Ask your admin for an invitation.' }),
  )
  if (localStorage.getItem('crm-email')) setTimeout(() => form.password.focus(), 0)
  onSubmit(form, async (f) => {
    const res = await post('/api/login', { email: f.email.value, password: f.password.value })
    localStorage.setItem('crm-email', f.email.value.trim().toLowerCase())
    signedIn(res.user)
  })
}

function renderForgot() {
  const form = authLayout(
    h('h1', { text: 'Reset your password' }),
    h('p', { class: 'sub', text: 'Enter your work email. We’ll send you a link to choose a new password.' }),
    h('label', { class: 'field' }, 'Email', h('input', { type: 'email', name: 'email', required: true, autocomplete: 'username', value: localStorage.getItem('crm-email') || '' })),
    h('p', { class: 'error', role: 'alert' }),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Send reset link' }),
    h('a', { href: '#/', class: 'fine-link', text: '← Back to sign in' }),
  )
  onSubmit(form, async (f) => {
    const res = await post('/api/password/forgot', { email: f.email.value })
    fill(form, form.querySelector('.logo'),
      h('h1', { text: 'Check your email' }),
      h('div', { class: 'notice', role: 'status' }, icon('mail'), h('span', { text: res.message })),
      h('p', { class: 'fine', text: 'No email after a few minutes? Check your spam folder, or ask your admin to send you a new link.' }),
      h('a', { href: '#/', class: 'btn btn-quiet btn-block', text: 'Back to sign in' }),
    )
  })
}

async function renderSetPassword(token) {
  let link
  try { link = await post('/api/password/check', { token }) } catch (x) {
    authLayout(
      h('h1', { text: 'This link no longer works' }),
      h('p', { class: 'sub', text: x.message }),
      h('a', { href: '#/forgot', class: 'btn btn-primary btn-block', text: 'Send me a new link' }),
      h('a', { href: '#/', class: 'fine-link', text: '← Back to sign in' }),
    )
    return
  }
  const invite = link.kind === 'invite'
  const pw1 = pwField('password', 'New password', 'new-password', { minlength: 10 })
  const pw2 = pwField('confirm', 'Type it again', 'new-password', { minlength: 10 })
  const form = authLayout(
    h('h1', { text: invite ? `Welcome, ${firstName(link.name)}` : 'Choose a new password' }),
    h('p', { class: 'sub', text: invite ? `Choose a password for ${link.email}. You’ll use it with this email to sign in.` : `For ${link.email}. Every device signed in to this account will be signed out.` }),
    h('input', { type: 'email', name: 'username', value: link.email, autocomplete: 'username', hidden: true, readonly: true }),
    pw1, pw2,
    pwRules(pw1.querySelector('input'), pw2.querySelector('input')),
    h('p', { class: 'error', role: 'alert' }),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: invite ? 'Set password and sign in' : 'Save new password' }),
  )
  onSubmit(form, async (f) => {
    if (f.password.value !== f.confirm.value) throw new Error('The two passwords don’t match.')
    const res = await post('/api/password/set', { token, password: f.password.value })
    localStorage.setItem('crm-email', link.email)
    history.replaceState(null, '', '#/')
    signedIn(res.user, invite ? `Welcome to the portal, ${firstName(res.user.name)}` : 'Password changed')
  })
}

function renderSetup() {
  const pw1 = pwField('password', 'Password', 'new-password', { minlength: 10 })
  const pw2 = pwField('confirm', 'Type it again', 'new-password', { minlength: 10 })
  const form = authLayout(
    h('h1', { text: 'Set up the portal' }),
    h('p', { class: 'sub', text: 'Create the first admin account. You can invite the rest of the team afterwards.' }),
    pwField('setupKey', 'Setup key', 'off'),
    h('p', { class: 'fine', style: 'margin-top: -8px', text: 'The SETUP_KEY secret set when the portal was installed.' }),
    h('label', { class: 'field' }, 'Your name', h('input', { name: 'name', required: true, autocomplete: 'name' })),
    h('label', { class: 'field' }, 'Work email', h('input', { type: 'email', name: 'email', required: true, autocomplete: 'username' })),
    pw1, pw2,
    pwRules(pw1.querySelector('input'), pw2.querySelector('input')),
    h('p', { class: 'error', role: 'alert' }),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Create admin account' }),
  )
  onSubmit(form, async (f) => {
    if (f.password.value !== f.confirm.value) throw new Error('The two passwords don’t match.')
    const res = await post('/api/setup', { setupKey: f.setupKey.value, name: f.name.value, email: f.email.value, password: f.password.value })
    localStorage.setItem('crm-email', f.email.value.trim().toLowerCase())
    signedIn(res.user, 'Your admin account is ready. Invite your team under Users.')
  })
}

// ---------- start and routing ----------
async function start() {
  const auth = location.hash.match(/^#\/set-password\/([a-f0-9]{64})$/)
  if (auth) { renderSetPassword(auth[1]); return }
  let session
  try {
    session = await fetch('/api/session', { credentials: 'same-origin' }).then((r) => r.json())
  } catch { renderLogin('The portal could not be reached. Check your connection and try again.'); return }
  state.provider = session.provider
  if (session.user) { signedIn(session.user); return }
  if (session.setupNeeded) { renderSetup(); return }
  if (/^#\/forgot/.test(location.hash)) renderForgot()
  else renderLogin()
}

async function loadTeam() {
  try { state.team = (await call('/api/team')).team } catch { state.team = [] }
}

async function loadSettings() {
  try { state.settings = await call('/api/settings') } catch { /* templates simply stay empty */ }
}

async function signedIn(user, message) {
  state.user = user
  await Promise.all([loadSettings(), loadTeam(), loadJobs()])
  if (!state.provider) state.provider = (await call('/api/me').catch(() => ({}))).provider
  renderFrame()
  if (state.after) { const to = state.after; state.after = null; history.replaceState(null, '', to) }
  else if (/^#\/(forgot|set-password)/.test(location.hash)) history.replaceState(null, '', '#/')
  await route()
  if (message) toast(message)
  clearInterval(state.timer)
  state.timer = setInterval(() => refresh(false), 60000)
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '')
  const [path, query = ''] = raw.split('?')
  const params = new URLSearchParams(query)
  if (/^(AVG|CV)-\d+$/.test(path)) return { page: 'inbox', ref: path }
  if (path === 'inbox' || path === 'contact' || path === 'cvs') {
    return { page: 'inbox', ref: null, form: path === 'contact' ? 'enquiry' : path === 'cvs' ? 'cv' : '', view: params.get('view'), type: params.get('type'), owner: params.get('owner'), job: params.get('job') }
  }
  const job = path.match(/^jobs\/(new|\d+)$/)
  if (job) return { page: 'job', id: job[1] }
  if (['users', 'account', 'settings', 'roadmap', 'jobs', 'analytics'].includes(path)) return { page: path }
  return { page: 'overview' }
}

async function route() {
  if (!document.getElementById('content')) return
  const r = parseHash()
  const pageChanged = r.page !== state.page
  state.page = r.page
  state.selectedRefs = state.selectedRefs || new Set()
  if (r.page === 'inbox' && 'form' in r) {
    if (r.form !== state.form) { state.type = ''; state.job = '' }
    state.form = r.form
    state.view = r.view || 'open'
    state.type = r.type || ''
    state.owner = r.owner || ''
    state.job = r.job || ''
    state.selectedRefs.clear()
  }
  state.selected = r.ref ?? null
  // Opened from a link (an email, the Overview): if it belongs to another form, show all submissions.
  const refForm = r.ref ? (r.ref.startsWith('CV-') ? 'cv' : 'enquiry') : null
  if (refForm && state.form && state.form !== refForm) { state.form = ''; state.type = ''; state.job = '' }
  updateNav()
  closeMenus()
  if (r.page === 'overview') { await loadOverview(); return }
  if (r.page === 'users') { await renderUsers(); return }
  if (r.page === 'account') { renderAccount(); return }
  if (r.page === 'settings') { await renderSettings(); return }
  if (r.page === 'roadmap') { renderRoadmap(); return }
  if (r.page === 'jobs') { await renderJobs(); return }
  if (r.page === 'job') { await renderJobEditor(r.id); return }
  if (r.page === 'analytics') { await renderAnalytics(); return }
  if (pageChanged || !document.getElementById('rows')) renderInbox()
  document.getElementById('inbox')?.classList.toggle('has-detail', !!state.selected)
  await refresh()
  if (state.selected) { await loadDetail(state.selected); window.scrollTo(0, 0) }
  else renderDetailEmpty()
}
window.addEventListener('hashchange', () => {
  const auth = location.hash.match(/^#\/set-password\/([a-f0-9]{64})$/)
  if (auth) { renderSetPassword(auth[1]); return }
  if (state.user) { if (!document.getElementById('content')) renderFrame(); route(); return }
  if (/^#\/forgot/.test(location.hash)) renderForgot()
  else start()
})
const inboxHash = (form = state.form) => (form === 'enquiry' ? '#/contact' : form === 'cv' ? '#/cvs' : '#/inbox')

// ---------- frame: side menu, top bar, phone tabs ----------
const PAGE_TITLES = { overview: 'Overview', users: 'Users', account: 'My account', settings: 'Settings', roadmap: 'Coming next', jobs: 'Jobs', job: 'Jobs', analytics: 'Analytics' }

function closeMenus() { document.querySelectorAll('.menu-pop').forEach((m) => { m.hidden = true }); document.querySelectorAll('[aria-expanded="true"].menu-btn').forEach((b) => b.setAttribute('aria-expanded', 'false')) }
document.addEventListener('click', (e) => { if (!e.target.closest?.('.menu-wrap')) closeMenus() })
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeMenus()
  // "/" jumps to search, as in many web apps, unless you are already typing.
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) {
    const s = document.querySelector('.search input'); if (s) { e.preventDefault(); s.focus() }
  }
})

function renderFrame() {
  const admin = state.user?.role === 'admin'
  const collapsed = localStorage.getItem('crm-nav') === 'mini'
  const item = (key, href, ic, text, sub = false) => h('a', { class: `nav${sub ? ' sub' : ''}`, href, 'data-nav': key, title: text },
    sub ? h('span', { class: 'sub-dot', 'aria-hidden': 'true' }) : icon(ic), h('span', { class: 'lbl', text }), h('span', { class: 'n', 'data-count': key, hidden: true }))
  const menuBtn = h('button', { class: 'menu-btn me-chip', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (e) => {
    e.stopPropagation()
    const pop = e.currentTarget.nextElementSibling
    const open = pop.hidden
    closeMenus()
    pop.hidden = !open
    e.currentTarget.setAttribute('aria-expanded', String(open))
    if (open) pop.querySelector('a, button')?.focus()
  } }, h('span', { class: 'avatar xs', text: initials(me()) }), h('span', { class: 'me-name', text: firstName(me()) }), h('span', { class: 'caret', 'aria-hidden': 'true', text: '▾' }))
  const menu = h('div', { class: 'menu-pop', role: 'menu', hidden: true },
    h('div', { class: 'menu-head' }, h('b', { text: me() }), h('span', { text: `${state.user.email} · ${admin ? 'Admin' : 'Staff'}` })),
    h('a', { role: 'menuitem', href: '#/account' }, icon('users'), 'My account'),
    admin ? h('a', { role: 'menuitem', href: '#/settings' }, icon('gear'), 'Settings') : null,
    h('a', { role: 'menuitem', href: '#/roadmap' }, icon('rocket'), 'Coming next'),
    h('a', { role: 'menuitem', href: '/api/export.csv' }, icon('download'), 'Export CSV'),
    h('hr'),
    h('button', { role: 'menuitem', type: 'button', onclick: signOut }, icon('logout'), 'Sign out'),
  )

  app.replaceChildren(h('div', { class: `app${collapsed ? ' mini' : ''}`, id: 'app-shell' },
    h('aside', { class: 'side', 'aria-label': 'Main menu' },
      h('div', { class: 'side-top' },
        h('a', { class: 'logo', href: '#/' }, h('span', { class: 'logo-mark', text: 'A' }), h('span', { class: 'logo-text' }, 'Avenyra', h('small', { text: 'Portal' }))),
        h('button', { class: 'collapse', type: 'button', title: collapsed ? 'Expand menu' : 'Collapse menu', 'aria-label': collapsed ? 'Expand menu' : 'Collapse menu', onclick: () => {
          localStorage.setItem('crm-nav', document.getElementById('app-shell').classList.toggle('mini') ? 'mini' : 'full')
        } }, icon('sidebar')),
      ),
      h('nav', { class: 'nav-list' },
        item('overview', '#/', 'home', 'Overview'),
        item('inbox', '#/inbox', 'inbox', 'Inbox'),
        item('enquiry', '#/contact', '', 'Contact form', true),
        item('cv', '#/cvs', '', 'CVs', true),
        item('jobs', '#/jobs', 'briefcase', 'Jobs'),
        item('analytics', '#/analytics', 'chart', 'Analytics'),
        admin ? h('div', { class: 'nav-label', text: 'Admin' }) : null,
        admin ? item('users', '#/users', 'users', 'Users') : null,
        admin ? item('settings', '#/settings', 'gear', 'Settings') : null,
      ),
      h('div', { class: 'side-foot' },
        item('roadmap', '#/roadmap', 'rocket', 'Coming next'),
        h('a', { class: 'who-link', href: '#/account', 'data-nav': 'account', title: 'My account' },
          h('span', { class: 'avatar sm', text: initials(me()) }),
          h('div', {}, h('b', { text: me() }), h('span', { text: admin ? 'Admin' : 'Staff' }))),
      ),
    ),
    h('div', { class: 'main' },
      h('header', { class: 'topbar' },
        h('div', { class: 'crumb' }, h('span', { class: 'crumb-root', text: 'Portal' }), h('span', { class: 'crumb-sep', 'aria-hidden': 'true', text: '/' }), h('h1', { id: 'title', text: 'Overview' })),
        state.provider === 'log' ? h('span', { class: 'pill-test', title: 'MAIL_PROVIDER = log: emails are saved here but not sent', text: 'Test mode' }) : null,
        h('label', { class: 'search' }, icon('search'), h('span', { class: 'visually-hidden', text: 'Search submissions' }),
          h('input', { type: 'search', placeholder: 'Search people, emails, references…', value: state.q,
            oninput: (e) => {
              state.q = e.target.value
              clearTimeout(state.searchT)
              state.searchT = setTimeout(() => { if (state.page !== 'inbox') location.hash = inboxHash(); else refresh() }, 250)
            } }),
          h('kbd', { 'aria-hidden': 'true', text: '/' })),
        h('div', { class: 'menu-wrap' }, menuBtn, menu),
      ),
      h('main', { class: 'content', id: 'content' }),
    ),
    h('nav', { class: 'tabbar', 'aria-label': 'Sections' },
      ...[['overview', '#/', 'home', 'Overview'], ['inbox', '#/inbox', 'inbox', 'Inbox'], ['jobs', '#/jobs', 'briefcase', 'Jobs'], ['analytics', '#/analytics', 'chart', 'Analytics']]
        .map(([key, href, ic, text]) => h('a', { href, 'data-nav': key }, icon(ic), text, h('span', { class: 'n', 'data-count': key, hidden: true }))),
    ),
  ))
}

async function signOut() {
  await post('/api/logout', {}).catch(() => {})
  clearInterval(state.timer)
  history.replaceState(null, '', '#/')
  renderLogin()
}

// ---------- my account ----------
function renderAccount() {
  const u = state.user
  const pw1 = pwField('password', 'New password', 'new-password', { minlength: 10 })
  const pw2 = pwField('confirm', 'Type it again', 'new-password', { minlength: 10 })
  const profile = h('form', { class: 'card-b stack' },
    h('label', { class: 'field' }, 'Name', h('input', { name: 'name', value: u.name, required: true, autocomplete: 'name' })),
    h('p', { class: 'fine', style: 'margin-top: -6px', text: 'Shown on the replies and notes you write.' }),
    h('label', { class: 'field' }, 'Email', h('input', { value: u.email, readonly: true, disabled: true })),
    h('p', { class: 'error', role: 'alert' }),
    h('div', {}, h('button', { class: 'btn btn-small', type: 'submit', text: 'Save' })),
  )
  onSubmit(profile, async (f) => {
    await call('/api/me', { method: 'PATCH', body: JSON.stringify({ name: f.name.value }) })
    state.user = { ...u, name: f.name.value.trim() }
    renderFrame(); updateNav(); renderAccount(); toast('Saved')
  })
  const pass = h('form', { class: 'card-b stack' },
    h('input', { type: 'email', name: 'username', value: u.email, autocomplete: 'username', hidden: true, readonly: true }),
    pwField('current', 'Current password', 'current-password'),
    pw1, pw2,
    pwRules(pw1.querySelector('input'), pw2.querySelector('input')),
    h('p', { class: 'error', role: 'alert' }),
    h('div', {}, h('button', { class: 'btn btn-primary btn-small', type: 'submit', text: 'Change password' })),
  )
  onSubmit(pass, async (f) => {
    if (f.password.value !== f.confirm.value) throw new Error('The two passwords don’t match.')
    await call('/api/me/password', { method: 'POST', body: JSON.stringify({ current: f.current.value, password: f.password.value }) })
    f.reset(); toast('Password changed. Other devices were signed out.')
  })
  fill(document.getElementById('content'), h('div', { class: 'narrow' },
    h('section', { class: 'card' },
      h('div', { class: 'card-h' }, h('div', { class: 'acct' }, h('span', { class: 'avatar lg', text: initials(u.name) }),
        h('div', {}, h('h2', { text: u.name }), h('span', { class: 'muted', text: `${u.email} · ${u.role === 'admin' ? 'Admin' : 'Staff'}` })))),
      profile,
    ),
    h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: 'Password' })), pass),
    u.role === 'admin' ? h('section', { class: 'card' },
      h('div', { class: 'card-b row-between' },
        h('span', { class: 'muted', text: 'Invite people, change roles and deactivate accounts.' }),
        h('span', { class: 'btn-row' }, h('a', { class: 'btn btn-small', href: '#/users' }, icon('users'), 'Manage users'), h('a', { class: 'btn btn-small', href: '#/settings' }, icon('gear'), 'Settings'))),
    ) : null,
    h('section', { class: 'card' },
      h('div', { class: 'card-b row-between' },
        h('span', { class: 'muted', text: 'Signed in on this device for up to 12 hours.' }),
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: signOut }, icon('logout'), 'Sign out')),
    ),
  ))
}

// ---------- users (admins) ----------
async function renderUsers() {
  const box = document.getElementById('content')
  if (state.user.role !== 'admin') { fill(box, h('div', { class: 'card empty' }, h('span', { text: 'Only admins can manage users.' }))); return }
  let users
  try { users = (await call('/api/users')).users } catch (e) { if (e.message !== 'signed out') toast(e.message, true); return }
  if (state.page !== 'users') return

  const linkBox = h('div', { class: 'invite-link', hidden: true })
  const showLink = (text, link, delivery) => {
    const input = h('input', { value: link, readonly: true, 'aria-label': 'Link' })
    fill(linkBox,
      h('p', {}, h('b', { text }), delivery === 'logged' ? ' Test mode: the email was not sent, so share this link yourself.' : ' You can also share this link yourself, for example on WhatsApp. It works once.'),
      h('div', { class: 'copy' }, input, h('button', { class: 'btn btn-small', type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(link); toast('Link copied') } catch { input.select() }
      }, text: 'Copy link' })),
    )
    linkBox.hidden = false
  }

  const invite = h('form', { class: 'card-b invite' },
    h('label', { class: 'field' }, 'Name', h('input', { name: 'name', required: true, autocomplete: 'off', placeholder: 'Full name' })),
    h('label', { class: 'field' }, 'Work email', h('input', { type: 'email', name: 'email', required: true, autocomplete: 'off', placeholder: 'name@avenyraglobal.com' })),
    h('label', { class: 'field' }, 'Role', h('select', { name: 'role' }, h('option', { value: 'staff', text: 'Staff: handles forms' }), h('option', { value: 'admin', text: 'Admin: also manages users' }))),
    h('div', { class: 'invite-go' }, h('button', { class: 'btn btn-primary', type: 'submit', text: 'Send invite' })),
    h('p', { class: 'error', role: 'alert' }),
  )
  onSubmit(invite, async (f) => {
    const res = await call('/api/users', { method: 'POST', body: JSON.stringify({ name: f.name.value, email: f.email.value, role: f.role.value }) })
    // Shown by the next render, under the invite form.
    state.inviteNotice = [`Invitation sent to ${res.user.email}.`, res.link, res.delivery]
    await renderUsers()
    toast(`Invitation sent to ${res.user.email}`)
  })

  const act = async (u, body, message) => {
    try { await call(`/api/users/${u.id}`, { method: 'PATCH', body: JSON.stringify(body) }); await renderUsers(); toast(message) } catch (x) { toast(x.message, true) }
  }
  const status = (u) => !u.active ? h('span', { class: 'tag tag-st-closed', text: 'Deactivated' })
    : u.invited ? h('span', { class: 'tag tag-due', text: 'Invited' })
      : h('span', { class: 'tag tag-st-won', text: 'Active' })

  if (state.inviteNotice) { showLink(...state.inviteNotice); state.inviteNotice = null }

  fill(box, h('div', { class: 'narrow wide' },
    h('section', { class: 'card' },
      h('div', { class: 'card-h' }, h('h2', { text: 'Invite someone' })),
      h('p', { class: 'fine', style: 'padding: 4px 18px 0', text: 'They get an email with a link to choose their own password. You never need to know it.' }),
      invite,
      h('div', { style: 'padding: 0 18px 16px' }, linkBox),
    ),
    h('section', { class: 'card' },
      h('div', { class: 'card-h' }, h('h2', { text: `Team (${users.filter((u) => u.active).length} active)` })),
      h('ul', { class: 'users' }, ...users.map((u) => {
        const self = u.id === state.user.id
        return h('li', { class: u.active ? '' : 'off' },
          h('span', { class: 'avatar sm', text: initials(u.name) }),
          h('div', { class: 'u-main' },
            h('b', {}, u.name, self ? h('span', { class: 'muted', text: ' (you)' }) : null),
            h('span', { class: 'muted', text: u.email }),
            h('span', { class: 'u-meta' }, status(u), h('span', { class: 'fine', text: u.invited ? `Invited ${agoLong(u.created_at)}` : u.last_login_at ? `Last signed in ${agoLong(u.last_login_at)}` : 'Never signed in' })),
          ),
          h('div', { class: 'u-actions' },
            h('label', { class: 'visually-hidden', for: `role-${u.id}`, text: `Role for ${u.name}` }),
            h('select', { id: `role-${u.id}`, disabled: self || !u.active ? true : null, onchange: (e) => act(u, { role: e.target.value }, `${u.name} is now ${e.target.value === 'admin' ? 'an admin' : 'staff'}`) },
              h('option', { value: 'staff', selected: u.role === 'staff' ? true : null, text: 'Staff' }),
              h('option', { value: 'admin', selected: u.role === 'admin' ? true : null, text: 'Admin' })),
            u.active ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => {
              try {
                const res = await call(`/api/users/${u.id}/invite`, { method: 'POST' })
                const text = res.kind === 'invite' ? `New invitation sent to ${u.email}.` : `Password reset link sent to ${u.email}.`
                toast(text); showLink(text, res.link, res.delivery); linkBox.scrollIntoView({ block: 'center', behavior: 'smooth' })
              } catch (x) { toast(x.message, true) }
            }, text: u.invited ? 'Resend invite' : 'Send reset link' }) : null,
            self ? null : h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => {
              if (u.active && !confirm(`Deactivate ${u.name}? They are signed out straight away and can’t sign in until you reactivate them.`)) return
              act(u, { active: !u.active }, u.active ? `${u.name} deactivated` : `${u.name} reactivated`)
            }, text: u.active ? 'Deactivate' : 'Reactivate' }),
          ),
        )
      })),
    ),
  ))
}

// ---------- overview ----------
async function loadOverview(spinner = true) {
  const box = document.getElementById('content')
  if (spinner && !state.overview) box.replaceChildren(h('p', { class: 'muted', text: 'Loading…' }))
  try {
    const [ov, stats] = await Promise.all([call(`/api/overview?days=${state.days || 30}`), call('/api/stats')])
    state.overview = ov
    state.stats = stats
    updateNav()
    if (state.page === 'overview') renderOverview()
  } catch (e) { if (e.message !== 'signed out') toast(e.message, true) }
}

const fmtHours = (hrs) => (hrs == null ? '–' : hrs < 1 ? `${Math.max(1, Math.round(hrs * 60))} min` : hrs < 48 ? `${hrs.toFixed(hrs < 10 ? 1 : 0)} h` : `${Math.round(hrs / 24)} days`)
const shortDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0)

function renderOverview() {
  const o = state.overview
  const s = state.stats
  const box = document.getElementById('content')
  const r = o.response
  const oldest = o.attention[0]
  const rangeStart = o.series[0]?.date
  const prevLabel = `${o.previous} in the ${o.days} days before`

  const rangeCtl = h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Period' },
    ...[[7, '7 days'], [30, '30 days'], [90, '90 days']].map(([d, text]) => h('button', {
      type: 'button', 'aria-pressed': String((state.days || 30) === d),
      onclick: () => { state.days = d; loadOverview(false) },
    }, text)))

  const tile = (cls, label, value, sub, href) => h(href ? 'a' : 'div', { class: `tile ${cls}`, href },
    h('span', { class: 'k', text: label }), h('span', { class: 'v', text: value }), sub ? h('span', { class: 's', text: sub }) : null)

  fill(box, h('div', { class: 'dash' },
    // Header: title, team, period
    h('div', { class: 'dash-head' },
      h('div', {},
        h('h2', { class: 'dash-title', text: 'Website forms' }),
        h('p', { class: 'muted', text: `${greeting()}, ${firstName(me())}. ${s.needs_reply ? `${s.needs_reply} ${s.needs_reply === 1 ? 'person is' : 'people are'} waiting for a reply.` : 'Everyone has had a reply.'}` }),
      ),
      h('div', { class: 'dash-tools' },
        rangeCtl,
        h('a', { class: 'icon-btn', href: '/api/export.csv', title: 'Export CSV', 'aria-label': 'Export CSV' }, icon('download')),
      ),
    ),

    // Headline number and tiles
    h('div', { class: 'hero-row' },
      h('div', { class: 'headline' },
        h('span', { class: 'k', text: 'Submissions' }),
        h('div', { class: 'big' },
          h('span', { class: 'num', text: o.total }),
          o.change != null ? h('span', { class: `chg ${o.change >= 0 ? 'up' : 'down'}`, text: `${o.change >= 0 ? '▲' : '▼'} ${Math.abs(o.change)}%` }) : h('span', { class: 'chg flat', text: 'New' }),
          h('span', { class: 'chg soft', text: `${o.byForm.enquiry} contact · ${o.byForm.cv} CV` }),
        ),
        h('span', { class: 's', text: `${prevLabel} · since ${rangeStart ? shortDate(rangeStart) : ''}` }),
      ),
      h('div', { class: 'tiles' },
        oldest
          ? h('a', { class: 'tile dark', href: `#/${oldest.ref}` }, h('span', { class: 'k', text: 'Waiting longest' }), h('span', { class: 'v', text: agoLong(oldest.since) }),
            h('span', { class: 'who-mini' }, h('span', { class: 'nm', text: oldest.name }), h('span', { class: 'go', text: '›' })))
          : tile('dark', 'Waiting longest', '–', 'Nobody is waiting'),
        tile(`outline${s.needs_reply ? ' hot' : ''}`, 'Needs reply', s.needs_reply, s.due ? `${s.due} follow-ups due` : 'No follow-ups due', '#/inbox?view=needs_reply'),
        tile('outline', 'First reply', fmtHours(r.medianHours), r.answered ? `${pct(r.withinTarget, r.answered + r.waiting)}% within ${r.targetHours} h` : 'No replies yet'),
        tile('outline', 'Win rate', o.winRate == null ? '–' : `${o.winRate}%`, 'Enquiries decided'),
      ),
    ),

    h('div', { class: 'dash-grid' },
      h('div', { class: 'col-left' },
        needsCard(o),
        trendCard(o),
      ),
      h('div', { class: 'col-right' },
        askCard(o),
        pipelineCard(o),
        teamCard(o),
      ),
    ),
  ))
}

function askCard(o) {
  const rows = o.types.slice(0, 6)
  const max = Math.max(1, ...rows.map((t) => t.n))
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'What people ask about' }),
      h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'sw-enquiry' }), 'Contact'), h('span', {}, h('i', { class: 'sw-cv' }), 'CV'))),
    rows.length ? h('ul', { class: 'ask' }, ...rows.map((t) => h('li', {},
      h('a', { href: `${inboxHash(t.form)}?view=all&type=${encodeURIComponent(t.label)}` },
        h('span', { class: `ic ic-${t.form}`, 'aria-hidden': 'true', text: t.label.slice(0, 1) }),
        h('span', { class: 'lbl', text: t.label }),
        h('b', { text: t.n }),
        h('span', { class: 'p', text: `${pct(t.n, o.total)}%` }),
        h('span', { class: 'track', 'aria-hidden': 'true' }, h('span', { class: `fill sw-${t.form}`, style: `width:${Math.max(6, (t.n / max) * 100)}%` })),
      )))) : h('p', { class: 'muted pad', text: 'No submissions in this period.' }),
  )
}

function pipelineCard(o) {
  const form = state.pipeForm || 'enquiry'
  const data = o.pipeline[form]
  const steps = [...MAIN_STEPS, ...OUTCOMES]
  const max = Math.max(1, ...steps.map((st) => data[st]))
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Pipeline' }),
      h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'Form' }, ...['enquiry', 'cv'].map((f) => h('button', {
        type: 'button', 'aria-pressed': String(form === f), onclick: () => { state.pipeForm = f; renderOverview() },
      }, FORM_SHORT[f])))),
    h('div', { class: 'vbars', role: 'list' }, ...steps.map((st) => {
      const n = data[st]
      return h('a', { class: 'vbar', role: 'listitem', href: `${inboxHash(form)}?view=${st}`, title: `${label(form, st)}: ${n}`, 'aria-label': `${label(form, st)}: ${n}` },
        h('span', { class: 'vbar-n', text: n }),
        h('span', { class: 'vbar-track' }, h('span', { class: `vbar-fill ${n ? `sw-${form}` : 'empty'}`, style: `height:${n ? Math.max(10, (n / max) * 100) : 100}%` })),
        h('span', { class: 'vbar-l', text: label(form, st) }),
      )
    })),
    h('p', { class: 'fine pad-x', text: 'All time. Tap a bar to open that list.' }),
  )
}

function trendCard(o) {
  return h('section', { class: 'panel trend' }, renderChart(o.series, o.days <= 30 ? 'day' : 'week'))
}

function renderChart(series, per = 'day') {
  const total = (d) => d.enquiry + d.cv
  const peak = Math.max(4, ...series.map(total))
  const top = Math.ceil(peak / 4) * 4
  const ticks = [top, (top * 3) / 4, top / 2, top / 4, 0]
  const maxVal = Math.max(...series.map(total))
  const tip = h('div', { class: 'tip', hidden: true })
  const every = series.length > 14 ? Math.ceil(series.length / 10) : 1
  const plot = h('div', { class: 'plot', style: `grid-template-columns: repeat(${series.length}, minmax(0, 1fr))` }, ...series.map((d, i) => {
    const date = new Date(`${d.date}T12:00:00`)
    const name = per === 'week' ? `Week of ${shortDate(d.date)}` : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
    const col = h('button', { class: 'col', type: 'button', 'aria-label': `${name}: ${d.enquiry} contact, ${d.cv} CV` },
      d.enquiry ? h('span', { class: 'seg sw-enquiry', style: `height: calc(${(d.enquiry / top) * 100}% - 2px)` }) : null,
      d.cv ? h('span', { class: 'seg sw-cv', style: `height: calc(${(d.cv / top) * 100}% - 2px)` }) : null,
      // Label only the busiest bar, so the chart stays calm.
      maxVal && total(d) === maxVal ? h('span', { class: 'peak', style: `bottom: calc(${(total(d) / top) * 100}% + 6px)`, text: total(d) }) : null,
      h('span', { class: 'day', text: i % every === 0 ? (per === 'week' ? shortDate(d.date) : date.toLocaleDateString('en-GB', { day: 'numeric' })) : '' }),
    )
    const show = () => {
      tip.replaceChildren(h('b', { text: name }), h('div', {}, h('i', { class: 'sw-enquiry' }), `Contact  ${d.enquiry}`), h('div', {}, h('i', { class: 'sw-cv' }), `CV  ${d.cv}`))
      tip.hidden = false
      const pr = plot.getBoundingClientRect(); const cr = col.getBoundingClientRect()
      const x = Math.min(Math.max(cr.left - pr.left + cr.width / 2, 60), pr.width - 60)
      const segs = col.querySelectorAll('.seg')
      const y = segs.length ? segs[segs.length - 1].getBoundingClientRect().top - pr.top : cr.bottom - pr.top - 22
      tip.style.left = `${x}px`; tip.style.top = `${y}px`
    }
    col.addEventListener('mouseenter', show); col.addEventListener('focus', show)
    col.addEventListener('mouseleave', () => { tip.hidden = true }); col.addEventListener('blur', () => { tip.hidden = true })
    return col
  }), tip)
  const table = h('table', { class: 'data-table' },
    h('thead', {}, h('tr', {}, h('th', { text: per === 'week' ? 'Week of' : 'Day' }), h('th', { class: 'num', text: 'Contact' }), h('th', { class: 'num', text: 'CV' }))),
    h('tbody', {}, ...series.map((d) => h('tr', {}, h('td', { text: shortDate(d.date) }), h('td', { class: 'num', text: d.enquiry }), h('td', { class: 'num', text: d.cv })))))
  return h('div', { class: 'chart-wrap' },
    h('div', { class: 'panel-h' }, h('h3', { text: `Submissions per ${per}` }),
      h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'sw-enquiry' }), 'Contact form'), h('span', {}, h('i', { class: 'sw-cv' }), 'CV'))),
    state.showTable ? table : h('div', { class: 'chart' }, h('div', { class: 'yax', 'aria-hidden': 'true' }, ...ticks.map((t) => h('span', { text: t }))), plot),
    h('button', { class: 'table-toggle', type: 'button', onclick: () => { state.showTable = !state.showTable; renderOverview() }, text: state.showTable ? 'Show as chart' : 'Show as table' }),
  )
}

function teamCard(o) {
  const best = (key, low = false) => {
    const rows = o.team.filter((t) => t[key] != null && (low || t[key] > 0))
    if (!rows.length) return null
    return rows.reduce((a, t) => ((low ? t[key] < a[key] : t[key] > a[key]) ? t : a)).name
  }
  const most = best('replies')
  const fastest = best('medianFirstHours', true)
  const winner = best('won')
  state.openTeam = state.openTeam ?? most
  return h('section', { class: 'panel team' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Team' }), h('span', { class: 'fine', text: `Last ${o.days} days` })),
    o.team.length ? h('div', { class: 'tbl', role: 'table', 'aria-label': 'Team performance' },
      h('div', { class: 'tr th', role: 'row' }, ...['Person', 'Replies', 'Owned', 'First reply', 'Won / lost'].map((t) => h('span', { role: 'columnheader', text: t }))),
      ...o.team.map((t) => {
        const open = state.openTeam === t.name
        return h('div', { class: `tr-wrap${open ? ' open' : ''}` },
          h('button', { class: 'tr', type: 'button', role: 'row', 'aria-expanded': String(open), onclick: () => { state.openTeam = open ? null : t.name; renderOverview() } },
            h('span', { class: 'who-cell', role: 'cell' }, h('span', { class: 'avatar xs', text: initials(t.name) }), h('span', { class: 'nm', text: t.name })),
            h('span', { role: 'cell' }, h('b', { class: 'pillnum dark', text: t.replies })),
            h('span', { role: 'cell' }, h('b', { class: 'pillnum', text: t.owned })),
            h('span', { role: 'cell', text: fmtHours(t.medianFirstHours) }),
            h('span', { role: 'cell' }, h('b', { class: 'pillnum ok', text: t.won }), ' ', h('span', { class: 'muted', text: t.lost })),
          ),
          open ? h('div', { class: 'tr-more' },
            h('div', { class: 'chips-row' },
              t.name === most ? h('span', { class: 'badge', text: 'Most replies' }) : null,
              t.name === fastest ? h('span', { class: 'badge', text: 'Fastest first reply' }) : null,
              t.name === winner ? h('span', { class: 'badge', text: 'Most wins' }) : null,
              t.open ? h('span', { class: 'badge soft', text: `${t.open} open` }) : null,
            ),
            h('div', { class: 'mini-stats' },
              h('div', {}, h('span', { text: 'First replies' }), h('b', { text: t.firstReplies })),
              h('div', {}, h('span', { text: 'Typical first reply' }), h('b', { text: fmtHours(t.medianFirstHours) })),
              h('div', {}, h('span', { text: 'Open now' }), h('b', { text: t.open })),
              h('div', {}, h('span', { text: 'Win rate' }), h('b', { text: t.won + t.lost ? `${pct(t.won, t.won + t.lost)}%` : '–' })),
            ),
          ) : null,
        )
      }),
    ) : h('p', { class: 'muted pad', text: 'Team figures appear once people start replying.' }),
  )
}

function needsCard(o) {
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Needs you now' }), h('a', { href: '#/inbox?view=needs_reply', class: 'fine', text: 'See all' })),
    o.attention.length
      ? h('ul', { class: 'todo' }, ...o.attention.slice(0, 5).map((a) => h('li', {}, h('a', { href: `#/${a.ref}` },
        h('span', { class: `avatar sm form-${a.form}`, text: initials(a.name) }),
        h('span', { class: 't' }, h('b', { text: a.name }), h('span', { text: [a.ref, a.organisation, a.label].filter(Boolean).join(' · ') })),
        h('span', { class: 'r' }, h('span', { class: `tag ${a.reason.startsWith('Follow') ? 'tag-due' : 'tag-hot'}`, text: a.reason }), agoLong(a.since)),
      ))))
      : h('div', { class: 'empty' }, icon('check'), h('span', { text: 'Nothing is waiting.' })),
  )
}

// ---------- coming next (features being planned) ----------
const ROADMAP = [
  { title: 'Job postings', area: 'Content', status: 'Live', text: 'Publish and close vacancies from the portal. Candidates apply through the CV form with the job chosen.' },
  { title: 'Form funnel analytics', area: 'Analytics', status: 'Live', text: 'How many visitors see each form, start filling it in and send it.' },
  { title: 'Assignment rules', area: 'Follow-up', status: 'Live', text: 'New submissions get an owner automatically: by type, service or career field, or in turn.' },
  { title: 'Bulk actions', area: 'Productivity', status: 'Live', text: 'Assign, move or set follow-ups for many submissions at once.' },
  { title: 'Insights editor', area: 'Content', status: 'Next', text: 'Write, preview and publish articles on the website without a developer.' },
  { title: 'Reply-time alerts', area: 'Follow-up', status: 'Next', text: 'Remind the owner by email or WhatsApp before a submission misses the reply target.' },
  { title: 'Two-step sign-in', area: 'Security', status: 'Next', text: 'A one-time code at sign-in, for extra protection of the portal.' },
  { title: 'Saved views', area: 'Productivity', status: 'Planned', text: 'Save a filtered list, such as “My open CVs in Finance”, and open it in one click.' },
  { title: 'Job description on the website', area: 'Content', status: 'Planned', text: 'A page for each job with the full description, ready for Google’s job search at build time.' },
  { title: 'Status page for senders', area: 'Self-service', status: 'Exploring', text: 'Candidates and clients check progress with their reference number, without emailing.' },
  { title: 'Meeting booking', area: 'Follow-up', status: 'Exploring', text: 'A booking link in replies. Booked calls appear on the submission and in the calendar.' },
  { title: 'Monthly report', area: 'Analytics', status: 'Exploring', text: 'A summary of submissions, reply times and wins, emailed to management each month.' },
]
const STATUS_CLASS = { Live: 'st-live', Next: 'st-next', Planned: 'st-planned', Exploring: 'st-exploring' }

function comingCard() {
  return h('section', { class: 'panel coming' },
    h('div', { class: 'panel-h' },
      h('h3', {}, icon('rocket'), 'Coming next to the portal'),
      h('a', { href: '#/roadmap', class: 'fine', text: 'See all planned features' })),
    h('div', { class: 'coming-row' }, ...ROADMAP.filter((f) => f.status === 'Next').map((f) => h('a', { class: 'feature', href: '#/roadmap' },
      h('span', { class: `st ${STATUS_CLASS[f.status]}`, text: f.status }),
      h('b', { text: f.title }),
      h('span', { class: 'muted', text: f.text }),
    ))),
  )
}

function renderRoadmap() {
  fill(document.getElementById('content'), h('div', { class: 'dash' },
    h('div', { class: 'dash-head' },
      h('div', {},
        h('h2', { class: 'dash-title', text: 'Coming next' }),
        h('p', { class: 'muted', text: 'What is ready, what comes next and what is being considered. Tell us what would help your team most.' })),
    ),
    h('div', { class: 'roadmap' }, ...['Live', 'Next', 'Planned', 'Exploring'].map((st) => h('section', { class: 'lane' },
      h('div', { class: 'lane-h' }, h('span', { class: `st ${STATUS_CLASS[st]}`, text: st }),
        h('span', { class: 'fine', text: st === 'Live' ? 'Ready to use' : st === 'Next' ? 'Being built next' : st === 'Planned' ? 'Agreed, later' : 'Ideas being looked at' })),
      ...ROADMAP.filter((f) => f.status === st).map((f) => h('article', { class: 'feature' },
        h('span', { class: 'area', text: f.area }),
        h('b', { text: f.title }),
        h('span', { class: 'muted', text: f.text }),
      )),
    ))),
  ))
}

// ---------- settings (admins) ----------
const SETTINGS_TABS = [
  ['email', 'Email', 'mail'], ['alerts', 'Alerts', 'inbox'], ['messages', 'Messages', 'reply'], ['templates', 'Templates', 'file'],
  ['assignment', 'Assignment', 'users'], ['website', 'Website', 'home'], ['data', 'Data & privacy', 'check'], ['system', 'System', 'gear'],
]

async function renderSettings() {
  const box = document.getElementById('content')
  if (state.user.role !== 'admin') { fill(box, h('div', { class: 'card empty' }, h('span', { text: 'Only admins can change settings.' }))); return }
  await loadSettings()
  if (state.page !== 'settings' || !state.settings) return
  const { settings: saved, defaults: defs, meta } = state.settings
  const draft = JSON.parse(JSON.stringify(saved))
  let dirty = false
  const bar = h('div', { class: 'save-bar', hidden: true },
    h('span', { text: 'You have unsaved changes.' }),
    h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { dirty = false; renderSettings() }, text: 'Discard' }),
    h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: saveAll, text: 'Save changes' }))
  const touch = () => { dirty = true; bar.hidden = false; renderPreview() }
  async function saveAll() {
    try {
      const res = await call('/api/settings', { method: 'PUT', body: JSON.stringify(draft) })
      state.settings.settings = res.settings
      dirty = false
      toast('Settings saved')
      await renderSettings()
    } catch (x) { toast(x.message, true) }
  }
  const lines = (arr) => (arr || []).join('\n')
  const parseLines = (v) => v.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean)
  const input = (lbl, value, onInput, extra = {}) => h('label', { class: 'field' }, lbl, h('input', { value: value ?? '', ...extra, oninput: (e) => { onInput(e.target.value); touch() } }))
  const area = (lbl, value, onInput, extra = {}) => h('label', { class: 'field' }, lbl, h('textarea', { ...extra, oninput: (e) => { onInput(e.target.value); touch() } }, value ?? ''))
  const hint = (text) => h('p', { class: 'fine hint-under', text })
  const updatedNote = (...keys) => {
    const u = keys.map((k) => meta.updated[k]).filter(Boolean).sort((a, b) => (a.at < b.at ? 1 : -1))[0]
    return u ? h('span', { class: 'fine', text: `Changed ${agoLong(u.at)} by ${u.by}` }) : h('span', { class: 'fine', text: 'Using the defaults' })
  }
  const panel = (title, note, ...body) => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: title }), note), ...body)
  const chips = (getEl) => h('div', { class: 'ph-chips' }, h('span', { class: 'fine', text: 'Insert:' }), ...meta.placeholders.map((p) => h('button', { type: 'button', onclick: () => {
    const el = getEl(); if (!el) return
    const [a, b] = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length]
    el.value = el.value.slice(0, a) + p + el.value.slice(b)
    el.dispatchEvent(new Event('input')); el.focus(); el.setSelectionRange(a + p.length, a + p.length)
  }, text: p })))
  const formSwitch = (current, onPick) => {
    const group = h('div', { class: 'seg-ctl mini', role: 'group' })
    for (const f of ['enquiry', 'cv']) group.append(h('button', { type: 'button', 'aria-pressed': String(current === f), onclick: (e) => {
      group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); onPick(f)
    } }, f === 'cv' ? 'CV form' : 'Contact form'))
    return group
  }

  // ---- Messages: confirmation emails with live preview ----
  let confForm = 'enquiry'
  const confKey = () => (confForm === 'cv' ? 'confirmCv' : 'confirmContact')
  const subj = h('input', { value: draft.confirmContact.subject, oninput: (e) => { draft[confKey()].subject = e.target.value; touch() } })
  const body = h('textarea', { rows: 9, oninput: (e) => { draft[confKey()].body = e.target.value; touch() } }, draft.confirmContact.body)
  const sig = h('textarea', { rows: 4, oninput: (e) => { draft.signature = e.target.value; touch() } }, draft.signature)
  const preview = h('div', { class: 'mail-preview', 'aria-live': 'polite' })
  function renderPreview() {
    const sample = confForm === 'cv' ? { name: 'Brian Otieno', ref: 'CV-1043' } : { name: 'Amina Hassan', ref: 'AVG-1042' }
    const keep = state.settings.settings
    state.settings.settings = draft
    const subjText = fillIn(draft[confKey()].subject, sample)
    const bodyText = `${fillIn(draft[confKey()].body, sample)}\n\nWhat you sent us:\nReference: ${sample.ref}\nName: ${sample.name}\n…\n\n${draft.signature || ''}`
    state.settings.settings = keep
    fill(preview, h('div', { class: 'mp-head' }, h('span', { class: 'fine', text: `From: ${draft.senderName} <${draft.senderEmail}>` }), h('b', { text: subjText })), h('div', { class: 'mp-body', text: bodyText.trim() }))
  }

  // ---- Templates ----
  let tplForm = 'enquiry'
  const tplBox = h('div', { class: 'tpl-list' })
  let lastTplArea = null
  function renderTemplates() {
    const list = draft.templates[tplForm]
    fill(tplBox, ...list.map((t, i) => h('div', { class: 'tpl' },
      h('div', { class: 'tpl-top' },
        h('input', { value: t.name, 'aria-label': 'Template name', placeholder: 'Template name', oninput: (e) => { t.name = e.target.value; touch() } }),
        h('button', { type: 'button', class: 'icon-btn sm', title: 'Move up', 'aria-label': `Move ${t.name} up`, disabled: i === 0 ? true : null, onclick: () => { list.splice(i - 1, 0, list.splice(i, 1)[0]); touch(); renderTemplates() }, text: '↑' }),
        h('button', { type: 'button', class: 'icon-btn sm', title: 'Move down', 'aria-label': `Move ${t.name} down`, disabled: i === list.length - 1 ? true : null, onclick: () => { list.splice(i + 1, 0, list.splice(i, 1)[0]); touch(); renderTemplates() }, text: '↓' }),
        h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: () => { list.splice(i, 1); touch(); renderTemplates() }, text: 'Remove' }),
      ),
      h('textarea', { rows: 5, 'aria-label': `${t.name} text`, onfocus: (e) => { lastTplArea = e.target }, oninput: (e) => { t.body = e.target.value; touch() } }, t.body),
    )),
    list.length < 15 ? h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: () => { list.push({ name: 'New template', body: 'Dear {first_name},\n\n\n\nKind regards,\n{my_name}' }); touch(); renderTemplates() }, text: '+ Add template' }) : null)
  }
  renderTemplates()

  // ---- Tab contents ----
  const connBox = h('div', { class: 'stack' }, h('p', { class: 'muted pad', text: 'Loading…' }))
  const inboundBox = h('div', {}, h('p', { class: 'muted pad', text: 'Checking…' }))
  const websiteBox = h('div', { class: 'stack' })
  const systemBox = h('div', { class: 'stack' })

  const tabs = {
    email: [
      panel('Sender', updatedNote('senderName', 'senderEmail'),
        h('div', { class: 'pad grid-form' },
          input('Sender name', draft.senderName, (v) => { draft.senderName = v }, { maxlength: 80 }),
          h('div', {}, input('Sender email', draft.senderEmail, (v) => { draft.senderEmail = v }, { type: 'email' }),
            hint(meta.verifiedDomain ? `Must end in @${meta.verifiedDomain}.` : 'Must be on a domain you can send from.')),
          h('div', { class: 'span-2 row-between' },
            h('span', { class: 'fine', text: 'Sends a sample confirmation to your own address, using the saved settings.' }),
            h('span', { class: 'btn-row' }, ...['enquiry', 'cv'].map((f) => h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => {
              if (dirty) { toast('Save your changes first, then send the test.', true); return }
              try { const res = await call('/api/settings/test', { method: 'POST', body: JSON.stringify({ form: f }) }); toast(res.delivery === 'logged' ? `Test saved for ${res.to} (test mode: not sent)` : `Test email sent to ${res.to}`) } catch (x) { toast(x.message, true) }
            } }, icon('mail'), `Test ${f === 'cv' ? 'CV' : 'contact'} email`))),
          ),
        )),
      panel('Sending: how emails go out', null, connBox),
      panel('Receiving: replies coming back in', null, inboundBox),
    ],
    alerts: [
      panel('Who gets alerts', updatedNote('teamEmails', 'contactEmails', 'cvEmails', 'digest'),
        h('div', { class: 'pad grid-form' },
          h('div', { class: 'span-2' }, area('Team: alerts and the daily digest', lines(draft.teamEmails), (v) => { draft.teamEmails = parseLines(v) }, { rows: 2 }), hint('One address per line. Replies these people send from their mailbox go on to the visitor.')),
          h('div', {}, area('Contact form alerts (optional)', lines(draft.contactEmails), (v) => { draft.contactEmails = parseLines(v) }, { rows: 2, placeholder: 'Leave empty to use the team list' })),
          h('div', {}, area('CV alerts (optional)', lines(draft.cvEmails), (v) => { draft.cvEmails = parseLines(v) }, { rows: 2, placeholder: 'Leave empty to use the team list' })),
          h('label', { class: 'check span-2' }, h('input', { type: 'checkbox', checked: draft.digest ? true : null, onchange: (e) => { draft.digest = e.target.checked; touch() } }),
            h('span', {}, h('b', { text: 'Daily digest' }), ': every morning at 08:00 (Nairobi), email the team what needs a reply or a follow-up.')),
        )),
      panel('Reply times', updatedNote('replyTargetHours', 'replyPromise'),
        h('div', { class: 'pad grid-form' },
          h('div', {}, input('Reply-time target (hours)', draft.replyTargetHours, (v) => { draft.replyTargetHours = Number(v) }, { type: 'number', min: 1, max: 168 }), hint('Used for “answered within” on the Overview.')),
          h('div', {}, input('Reply time promised to senders', draft.replyPromise, (v) => { draft.replyPromise = v }, { maxlength: 80 }), hint('Fills {reply_time} in emails, for example “within one working day”.')),
        )),
    ],
    messages: [
      panel('Confirmation emails', formSwitch('enquiry', (f) => { confForm = f; subj.value = draft[confKey()].subject; body.value = draft[confKey()].body; renderPreview() }),
        h('div', { class: 'pad conf' },
          h('div', { class: 'stack' },
            h('label', { class: 'field' }, 'Subject', subj),
            h('label', { class: 'field' }, 'Message', body),
            chips(() => (document.activeElement === subj ? subj : body)),
            h('label', { class: 'field' }, 'Signature (added to confirmations and replies)', sig),
            h('div', {}, h('button', { class: 'table-toggle', type: 'button', onclick: () => {
              draft[confKey()] = JSON.parse(JSON.stringify(defs[confKey()])); subj.value = draft[confKey()].subject; body.value = draft[confKey()].body; touch()
            }, text: 'Restore the default wording' })),
          ),
          h('div', {}, h('p', { class: 'fine', style: 'margin: 0 0 6px', text: 'Preview' }), preview),
        )),
    ],
    templates: [
      panel('Reply templates', formSwitch('enquiry', (f) => { tplForm = f; renderTemplates() }),
        h('div', { class: 'pad stack' },
          h('p', { class: 'fine', style: 'margin: 0', text: 'The team picks these from “Insert a template” when replying. {first_name} and the other fields are filled in for them.' }),
          chips(() => lastTplArea),
          tplBox,
        )),
    ],
    assignment: [assignmentPanel(draft, touch, updatedNote('assignment'))],
    website: [websiteBox],
    data: [
      panel('Keeping data', updatedNote('retentionMonths', 'cvMonths'),
        h('div', { class: 'pad grid-form' },
          h('label', { class: 'field' }, 'Delete finished submissions',
            h('select', { onchange: (e) => { draft.retentionMonths = Number(e.target.value); touch() } },
              ...[[0, 'Never (keep everything)'], [6, '6 months after the last activity'], [12, '12 months after the last activity'], [24, '2 years after the last activity'], [36, '3 years after the last activity']]
                .map(([v, t]) => h('option', { value: v, selected: draft.retentionMonths === v ? true : null, text: t }))),
            h('span', { class: 'fine', text: 'Only Won, Lost and Closed submissions, with their emails, notes and CV files.' })),
          h('label', { class: 'field' }, 'Delete CV files',
            h('select', { onchange: (e) => { draft.cvMonths = Number(e.target.value); touch() } },
              ...[[0, 'Never (keep the files)'], [6, '6 months after they were sent'], [12, '12 months after they were sent'], [24, '2 years after they were sent']]
                .map(([v, t]) => h('option', { value: v, selected: draft.cvMonths === v ? true : null, text: t }))),
            h('span', { class: 'fine', text: 'The candidate record stays; only the file is removed. Each deletion is noted in its history.' })),
          h('div', { class: 'span-2 status-line warn' }, 'Deletions run every morning with the digest and can’t be undone. Make sure the privacy policy on the website says the same.'),
        )),
      panel('Export and requests', null,
        h('div', { class: 'pad stack' },
          h('div', { class: 'row-between' }, h('span', { class: 'muted', text: 'Download every submission as a spreadsheet (CSV).' }), h('a', { class: 'btn btn-small', href: '/api/export.csv' }, icon('download'), 'Export CSV')),
          h('p', { class: 'fine', style: 'margin: 0', text: 'If someone asks to see or delete their details, search for their email in the Inbox, export or close the submission, and reply from the portal so the request is on record.' }),
        )),
    ],
    system: [systemBox],
  }

  const current = SETTINGS_TABS.some(([k]) => k === state.settingsTab) ? state.settingsTab : 'email'
  const content = h('div', { class: 'tab-body' })
  const tabBar = h('div', { class: 'tabs-bar', role: 'tablist', 'aria-label': 'Settings sections' })
  const show = (key) => {
    state.settingsTab = key
    tabBar.querySelectorAll('[role=tab]').forEach((t) => { const on = t.dataset.tab === key; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1 })
    fill(content, ...tabs[key])
    if (key === 'messages') renderPreview()
  }
  SETTINGS_TABS.forEach(([key, text, ic]) => tabBar.append(h('button', { type: 'button', role: 'tab', 'data-tab': key, onclick: () => show(key),
    onkeydown: (e) => {
      if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return
      const i = SETTINGS_TABS.findIndex(([k]) => k === key)
      const next = SETTINGS_TABS[(i + (e.key === 'ArrowRight' ? 1 : SETTINGS_TABS.length - 1)) % SETTINGS_TABS.length][0]
      show(next); tabBar.querySelector(`[data-tab=${next}]`).focus()
    } }, icon(ic), text)))

  fill(box, h('div', { class: 'settings' },
    pageHead('Settings', 'Email, alerts, wording, assignment and data. Changes apply straight away.'),
    tabBar, content, bar))
  show(current)
  window.onbeforeunload = () => (dirty ? true : undefined)

  // Load the parts that come from the server.
  renderConnection(connBox)
  renderInbound(inboundBox)
  renderSystemTabs(websiteBox, systemBox)
}

/** Settings → Email → Sending: the provider, its key or mailbox, and a test. */
async function renderConnection(box) {
  let data
  try { data = await call('/api/settings/mail') } catch (e) { fill(box, h('p', { class: 'error pad', text: e.message })); return }
  const c = data.connection
  let provider = c.provider
  const PROVIDERS = [
    ['smtp', 'Your mailbox (SMTP)', 'Send from a normal mailbox, such as your cPanel mailbox at Host Pinnacle. No extra account needed.'],
    ['resend', 'Resend', 'A sending service. Free for 3,000 emails a month. Needs your domain verified with Resend.'],
    ['brevo', 'Brevo', 'A sending service. Free for 300 emails a day.'],
    ['log', 'Test mode', 'Emails are saved in the portal but not sent. For trying things out.'],
  ]
  const fields = h('div', { class: 'stack' })
  const status = c.provider === 'log'
    ? h('div', { class: 'status-line warn' }, 'Test mode: emails are saved here but not sent.')
    : c.ready ? h('div', { class: 'status-line ok' }, `Sending through ${PROVIDERS.find((p) => p[0] === c.provider)?.[1]}${c.source === 'wrangler' ? ' (set in wrangler.toml)' : ''}.`)
      : h('div', { class: 'status-line bad' }, 'Sending is not set up completely, so emails can’t go out.')
  const secretInput = (lbl, placeholder) => h('label', { class: 'field' }, lbl, h('span', { class: 'pw' },
    h('input', { type: 'password', name: 'secret', autocomplete: 'new-password', placeholder: c.hasSecret && c.provider === provider ? 'Saved. Leave empty to keep it.' : placeholder })))
  const drawFields = () => {
    if (provider === 'smtp') {
      fill(fields,
        h('div', { class: 'grid-form' },
          h('label', { class: 'field' }, 'Mail server', h('input', { name: 'host', value: c.smtp.host, placeholder: 'mail.avenyraglobal.com' })),
          h('label', { class: 'field' }, 'Security and port', h('select', { name: 'sec' },
            ...[['tls|465', 'SSL/TLS, port 465 (recommended)'], ['starttls|587', 'STARTTLS, port 587'], ['none|2525', 'None, port 2525 (testing only)']]
              .map(([v, t]) => h('option', { value: v, selected: `${c.smtp.security}|${c.smtp.port}` === v ? true : null, text: t })))),
          h('label', { class: 'field' }, 'Username', h('input', { name: 'user', value: c.smtp.user, placeholder: 'hello@avenyraglobal.com', autocomplete: 'off' })),
          secretInput('Password', 'The mailbox password'),
        ),
        h('details', { class: 'help' }, h('summary', { text: 'Where do I find these in cPanel?' }),
          h('ol', { class: 'steps-list' },
            h('li', { text: 'In cPanel, open Email → Email Accounts and create (or choose) the mailbox emails should come from, for example hello@avenyraglobal.com.' }),
            h('li', { text: 'Press Connect Devices next to it. Under “Secure SSL/TLS Settings”, the Outgoing Server is the mail server (often mail.avenyraglobal.com) and the SMTP port is 465.' }),
            h('li', { text: 'The username is the full email address, and the password is the mailbox password.' }),
            h('li', { text: 'Set the sender email (above) to the same address, so mail is not marked as spam.' }))))
    } else if (provider === 'log') {
      fill(fields, h('p', { class: 'fine', style: 'margin: 0', text: 'Nothing to set up. Switch to a real option when you are ready to send.' }))
    } else {
      fill(fields, secretInput(`${provider === 'brevo' ? 'Brevo' : 'Resend'} API key`, provider === 'brevo' ? 'xkeysib-…' : 're_…'))
    }
  }
  const choices = h('div', { class: 'choice-grid', role: 'radiogroup', 'aria-label': 'How emails are sent' }, ...PROVIDERS.map(([k, t, d]) => h('label', { class: 'choice' },
    h('input', { type: 'radio', name: 'provider', value: k, checked: provider === k ? true : null, onchange: () => { provider = k; drawFields() } }),
    h('span', {}, h('b', { text: t }), h('span', { class: 'fine', text: d })))))
  const forward = h('input', { name: 'forwardTo', type: 'email', value: c.forwardTo, placeholder: 'info@avenyraglobal.com' })
  const err = h('p', { class: 'error', role: 'alert' })
  drawFields()
  fill(box,
    h('div', { class: 'pad stack' },
      status,
      !c.canStoreSecrets ? h('div', { class: 'status-line bad' }, 'Set the SETTINGS_KEY secret (npx wrangler secret put SETTINGS_KEY) before saving a key or password.')
        : !c.settingsKeySet ? h('div', { class: 'status-line warn' }, 'Passwords are encrypted with the setup key. For production, set a separate SETTINGS_KEY secret.') : null,
      choices, fields,
      h('label', { class: 'field' }, 'Forward other mail to (optional)', forward,
        h('span', { class: 'fine', text: 'Mail sent to an unknown reply address goes here. It must be a confirmed destination in Cloudflare Email Routing.' })),
      err,
      h('div', { class: 'row-between' },
        h('span', { class: 'fine', text: c.updatedAt ? `Changed ${agoLong(c.updatedAt)} by ${c.updatedBy}` : c.source === 'wrangler' ? 'Using the settings in wrangler.toml' : '' }),
        h('div', { class: 'btn-row' },
          c.source === 'portal' ? h('button', { class: 'link-btn', type: 'button', onclick: async () => {
            if (!confirm('Remove the saved connection and use wrangler.toml again?')) return
            await call('/api/settings/mail', { method: 'DELETE' }); toast('Using wrangler.toml settings'); renderConnection(box)
          }, text: 'Use wrangler.toml instead' }) : null,
          h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: async (e) => {
            const btn = e.currentTarget
            err.textContent = ''
            const q = (n) => box.querySelector(`[name=${n}]`)
            const [security, port] = (q('sec')?.value || 'tls|465').split('|')
            const payload = { provider, forwardTo: forward.value, secret: q('secret')?.value || '', smtp: provider === 'smtp' ? { host: q('host').value, port: Number(port), security, user: q('user').value } : undefined }
            btn.disabled = true
            try { await call('/api/settings/mail', { method: 'PUT', body: JSON.stringify(payload) }); toast('Email connection saved'); renderConnection(box) } catch (x) { err.textContent = x.message } finally { btn.disabled = false }
          }, text: 'Save connection' }),
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => {
            try { const res = await call('/api/settings/test', { method: 'POST', body: JSON.stringify({ form: 'enquiry' }) }); toast(res.delivery === 'logged' ? `Saved for ${res.to} (test mode: not sent)` : `Test email sent to ${res.to}. Check the inbox.`) } catch (x) { err.textContent = x.message }
          } }, icon('mail'), 'Send test email'),
        ),
      ),
    ))
}

/** Settings → Email → Receiving: are reply emails able to come back in? */
async function renderInbound(box) {
  let d
  try { d = await call('/api/settings/inbound') } catch (e) { fill(box, h('p', { class: 'error pad', text: e.message })); return }
  fill(box, h('div', { class: 'pad stack' },
    d.routing ? h('div', { class: 'status-line ok' }, `Replies are set up: ${d.domain} receives mail through Cloudflare Email Routing.`)
      : h('div', { class: 'status-line bad' }, d.mx.length ? `${d.domain} receives mail elsewhere (${d.mx.join(', ')}), so replies don’t reach the portal yet.` : `${d.domain} has no mail (MX) records yet, so replies don’t reach the portal.`),
    h('dl', { class: 'facts cols' },
      h('div', {}, h('dt', { text: 'Reply address' }), h('dd', { text: `reply+…@${d.domain}` })),
      h('div', {}, h('dt', { text: 'Last reply received' }), h('dd', { text: d.lastReply ? `${agoLong(d.lastReply)} (${full(d.lastReply)})` : 'None yet' })),
    ),
    d.routing ? null : h('details', { class: 'help', open: true }, h('summary', { text: 'How to turn on receiving' }),
      h('ol', { class: 'steps-list' },
        h('li', { text: 'The domain’s DNS must be on Cloudflare (free). Your website and cPanel mailboxes keep working: keep their A and MX records as they are.' }),
        h('li', { text: `In Cloudflare, open Email → Email Routing, and enable it for the subdomain ${d.domain}. Only that subdomain changes.` }),
        h('li', { text: 'Under Routing rules → Catch-all, choose Send to a Worker and pick avenyra-crm.' }),
        h('li', { text: 'Come back here and press Check again.' }))),
    h('div', {}, h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { fill(box, h('p', { class: 'muted pad', text: 'Checking…' })); renderInbound(box) }, text: 'Check again' })),
  ))
}

/** Settings → Website and System: read-only information about how things are connected. */
async function renderSystemTabs(websiteBox, systemBox) {
  let d
  try { d = await call('/api/settings/system') } catch (e) { fill(websiteBox, h('p', { class: 'error', text: e.message })); return }
  const row = (k, v, ok) => h('div', { class: 'kv' }, h('span', { class: 'k', text: k }), h('span', { class: `v${ok === true ? ' good' : ok === false ? ' warn' : ''}`, text: v }))
  const copy = (text) => h('button', { class: 'link-btn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('Copied') } catch { /* ignore */ } }, text: 'Copy' })
  fill(websiteBox,
    h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Connecting the website' })),
      h('div', { class: 'pad stack' },
        h('p', { class: 'fine', style: 'margin: 0', text: 'The website sends its forms, job applications and funnel counts here. Set this as the CRM_API variable in GitHub (Settings → Secrets and variables → Actions → Variables), then deploy.' }),
        h('div', { class: 'copy' }, h('input', { value: d.config.crmUrl, readonly: true, 'aria-label': 'Portal address' }), copy(d.config.crmUrl)),
        row('Website addresses allowed to send forms', d.config.siteOrigins.join(', ')),
        row('Last form submission', d.last.submission ? agoLong(d.last.submission) : 'None yet', !!d.last.submission),
        row('Last funnel count from the website', d.last.event ? d.last.event : 'None yet: the website may not be connected', !!d.last.event),
        row('Open jobs shown on the Careers page', String(d.counts.openJobs)),
        row('Spam check (Turnstile)', d.config.turnstile ? 'On' : 'Off: only the hidden trap field and limits are used', d.config.turnstile),
        h('p', { class: 'fine', style: 'margin: 0', text: 'To add another website address (for example a staging site), edit SITE_ORIGIN in crm/wrangler.toml and deploy.' }),
      )))
  fill(systemBox,
    h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'In the portal' })),
      h('div', { class: 'stat-grid pad' }, ...[['Submissions', d.counts.submissions], ['People', d.counts.contacts], ['CV files', d.counts.cvFiles], ['Active users', d.counts.users], ['Jobs', d.counts.jobs], ['Failed emails (7 days)', d.counts.outboxFailed]]
        .map(([k, v]) => h('div', { class: `stat${k.startsWith('Failed') && v ? ' bad' : ''}` }, h('b', { text: v }), h('span', { text: k }))))),
    h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Health' })),
      h('div', { class: 'pad stack' },
        row('Daily digest last sent', d.last.digest ? agoLong(d.last.digest) : 'Not yet (it is only sent when something needs attention)'),
        row('Encryption key for email passwords', d.config.settingsKey ? 'SETTINGS_KEY is set' : 'Not set: using the setup key', d.config.settingsKey),
        row('Failed emails in the last 7 days', String(d.counts.outboxFailed), d.counts.outboxFailed === 0),
        row('Portal address', d.config.crmUrl),
        row('Reply address domain', d.config.replyDomain),
      )))
}

function updateNav() {
  const key = state.page === 'inbox' ? state.form || 'inbox' : state.page === 'job' ? 'jobs' : state.page
  document.querySelectorAll('[data-nav]').forEach((a) => a.setAttribute('aria-current', a.dataset.nav === key ? 'page' : 'false'))
  const title = document.getElementById('title')
  if (title) title.textContent = PAGE_TITLES[state.page] || (state.form ? (state.form === 'cv' ? 'CVs' : 'Contact form') : 'Inbox')
  document.title = `${title?.textContent || 'Portal'} · Avenyra Portal`
  const s = state.stats
  if (!s) return
  const counts = { inbox: s.needs_reply, enquiry: s.forms.enquiry.needs_reply, cv: s.forms.cv.needs_reply }
  document.querySelectorAll('[data-count]').forEach((el) => {
    const n = counts[el.dataset.count]
    el.hidden = !n
    el.textContent = n || ''
    el.classList.toggle('hot', !!n)
    el.title = n ? `${n} waiting for a reply` : ''
  })
}

async function refresh(showErrors = true) {
  try {
    if (state.page === 'overview') {
      await loadOverview(false)
      return
    }
    if (state.page !== 'inbox') return
    const params = new URLSearchParams({ view: state.view, q: state.q, form: state.form, type: state.type, owner: state.owner === 'me' ? me() : state.owner || '', job: state.job || '' })
    const [list, stats] = await Promise.all([call(`/api/enquiries?${params}`), call('/api/stats')])
    state.items = list.items
    state.stats = stats
    // Forget selections that are no longer in the list.
    const visible = new Set(state.items.map((e) => e.ref))
    for (const r of [...state.selectedRefs]) if (!visible.has(r)) state.selectedRefs.delete(r)
    updateNav()
    renderFilters()
    renderRows()
  } catch (e) { if (showErrors && e.message !== 'signed out') toast(e.message, true) }
}

// ---------- inbox ----------
function renderInbox() {
  document.getElementById('content').replaceChildren(h('div', { class: 'inbox', id: 'inbox' },
    h('section', { class: 'card listcol', 'aria-label': 'Submissions' },
      h('div', { class: 'filters', id: 'filters' }),
      h('div', { class: 'bulk', id: 'bulk', hidden: true }),
      h('div', { class: 'rows', id: 'rows' }),
      h('div', { class: 'list-foot', id: 'list-foot' }),
    ),
    h('section', { class: 'detail', id: 'detail', 'aria-label': 'Submission' }),
  ))
}

function viewCount(key) {
  const s = state.stats
  if (!s || state.owner || state.job || state.type) return null
  const f = state.form && s.forms[state.form]
  if (key === 'needs_reply') return f ? f.needs_reply : s.needs_reply
  if (key === 'open') return f ? f.open : s.open
  if (key === 'due' && !f) return s.due
  if (key === 'all') return f ? f.total : s.total
  return null
}

function inboxLink(changes) {
  const cur = { view: state.view, type: state.type, owner: state.owner, job: state.job, ...changes }
  const p = new URLSearchParams()
  if (cur.view && cur.view !== 'open') p.set('view', cur.view)
  if (cur.type) p.set('type', cur.type)
  if (cur.owner) p.set('owner', cur.owner)
  if (cur.job) p.set('job', cur.job)
  return `${inboxHash()}${p.toString() ? `?${p}` : ''}`
}

function renderFilters() {
  const box = document.getElementById('filters')
  if (!box) return
  const go = (changes) => { location.hash = inboxLink(changes) }
  const isStatus = !VIEWS.some(([k]) => k === state.view)
  const job = state.job && (state.jobs || []).find((j) => String(j.id) === String(state.job))
  fill(box,
    h('div', { class: 'seg-ctl', role: 'group', 'aria-label': 'Show' }, ...VIEWS.map(([key, text]) => {
      const n = viewCount(key)
      return h('button', { type: 'button', 'aria-pressed': String(state.view === key), onclick: () => go({ view: key }) },
        text, n != null ? h('span', { class: `c${key === 'needs_reply' && n ? ' hot' : ''}`, text: n }) : null)
    })),
    h('div', { class: 'filter-row' },
      h('label', { class: 'mini-select' }, h('span', { text: 'Owner' }),
        h('select', { 'aria-label': 'Owner', onchange: (e) => go({ owner: e.target.value }) },
          h('option', { value: '', selected: !state.owner ? true : null, text: 'Anyone' }),
          h('option', { value: 'me', selected: state.owner === 'me' ? true : null, text: 'Me' }),
          h('option', { value: '-', selected: state.owner === '-' ? true : null, text: 'Unassigned' }),
          ...(state.team || []).filter((t) => t.name !== me()).map((t) => h('option', { value: t.name, selected: state.owner === t.name ? true : null, text: t.name })))),
      state.form ? h('label', { class: 'mini-select' }, h('span', { text: state.form === 'cv' ? 'Field' : 'Type' }),
        h('select', { 'aria-label': state.form === 'cv' ? 'Career field' : 'Enquiry type', onchange: (e) => go({ type: e.target.value }) },
          h('option', { value: '', text: 'All' }),
          ...TYPES[state.form].map((t) => h('option', { value: t, selected: state.type === t ? true : null, text: t })))) : null,
    ),
    isStatus || job ? h('div', { class: 'chips' },
      isStatus ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ view: 'open' }) }, `${label(state.form || 'enquiry', state.view)} ✕`) : null,
      job ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ job: '' }) }, `Job: ${job.title} ✕`) : null,
    ) : null,
  )
}

function renderBulk() {
  const bar = document.getElementById('bulk')
  if (!bar) return
  const n = state.selectedRefs.size
  bar.hidden = !n
  if (!n) return
  const apply = async (change, message) => {
    try {
      const res = await call('/api/enquiries/bulk', { method: 'POST', body: JSON.stringify({ refs: [...state.selectedRefs], ...change }) })
      toast(`${message} (${res.updated})`)
      state.selectedRefs.clear()
      await refresh(false)
      if (state.selected) await loadDetail(state.selected)
    } catch (x) { toast(x.message, true) }
  }
  const form = state.form || (state.items.find((e) => state.selectedRefs.has(e.ref))?.form ?? 'enquiry')
  fill(bar,
    h('span', { class: 'bulk-n', text: `${n} selected` }),
    h('select', { 'aria-label': 'Assign selected to', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) apply({ owner: v === '-' ? '' : v }, v === '-' ? 'Unassigned' : `Assigned to ${v}`) } },
      h('option', { value: '', text: 'Assign to…' }), h('option', { value: '-', text: 'Nobody (unassign)' }),
      ...(state.team || []).map((t) => h('option', { value: t.name, text: t.name }))),
    h('select', { 'aria-label': 'Move selected to', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) apply({ status: v }, `Moved to ${label(form, v)}`) } },
      h('option', { value: '', text: 'Move to…' }), ...[...MAIN_STEPS, ...OUTCOMES].map((st) => h('option', { value: st, text: label(form, st) }))),
    h('select', { 'aria-label': 'Follow up selected', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) apply({ follow_up_on: v === 'clear' ? '' : isoDate(Number(v)) }, v === 'clear' ? 'Follow-up cleared' : 'Follow-up set') } },
      h('option', { value: '', text: 'Follow up…' }), h('option', { value: '1', text: 'Tomorrow' }), h('option', { value: '3', text: 'In 3 days' }), h('option', { value: '7', text: 'Next week' }), h('option', { value: 'clear', text: 'Clear' })),
    h('button', { class: 'link-btn', type: 'button', onclick: () => { state.selectedRefs.clear(); renderRows() }, text: 'Clear' }),
  )
}

function renderRows() {
  const rows = document.getElementById('rows')
  if (!rows) return
  const foot = document.getElementById('list-foot')
  const all = state.items.length > 0 && state.items.every((e) => state.selectedRefs.has(e.ref))
  fill(foot,
    state.items.length ? h('label', { class: 'select-all' }, h('input', { type: 'checkbox', checked: all ? true : null, onchange: (e) => {
      state.items.forEach((x) => (e.target.checked ? state.selectedRefs.add(x.ref) : state.selectedRefs.delete(x.ref))); renderRows()
    } }), 'Select all') : null,
    h('span', { text: state.items.length ? `${state.items.length} shown${state.items.length === 200 ? ' (the most recent 200)' : ''}` : '' }),
  )
  renderBulk()
  if (!state.items.length) {
    rows.replaceChildren(h('div', { class: 'empty' }, icon('inbox'), h('span', { text: state.q ? 'Nothing matches your search.' : state.view === 'needs_reply' ? 'No one is waiting for a reply.' : 'Nothing here yet.' })))
    return
  }
  rows.replaceChildren(...state.items.map((e) => h('div', { class: `row-item${state.selectedRefs.has(e.ref) ? ' picked' : ''}` },
    h('label', { class: 'pick', title: 'Select' },
      h('input', { type: 'checkbox', 'aria-label': `Select ${e.ref}`, checked: state.selectedRefs.has(e.ref) ? true : null, onchange: (ev) => {
        if (ev.target.checked) state.selectedRefs.add(e.ref); else state.selectedRefs.delete(e.ref)
        renderRows()
      } })),
    h('button', {
      class: `row${e.needs_reply ? ' unread' : ''}`, type: 'button', 'aria-current': state.selected === e.ref ? 'true' : null,
      onclick: () => { location.hash = `#/${e.ref}` },
    },
      h('span', { class: `avatar form-${e.form}`, text: initials(e.name) }),
      h('span', { class: 'body' },
        h('span', { class: 'l1' },
          h('span', { class: 'name', text: e.name }),
          h('span', { class: 'time', title: full(e.last_inbound_at || e.created_at), text: ago(e.last_inbound_at || e.created_at) }),
        ),
        h('span', { class: 'l2', text: [e.organisation, e.form === 'cv' ? e.career_field : e.enquiry_type, e.snippet].filter(Boolean).join(' · ') }),
        h('span', { class: 'l3' },
          state.form ? null : formTag(e.form),
          e.needs_reply ? h('span', { class: 'tag tag-hot', text: 'Needs reply' }) : statusTag(e.form, e.status),
          e.follow_up_on ? h('span', { class: `tag ${e.follow_up_on <= isoDate(0) ? 'tag-due' : ''}`, text: `Follow up ${new Date(`${e.follow_up_on}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` }) : null,
          e.has_cv ? h('span', { class: 'tag tag-cv', text: 'CV' }) : null,
          e.owner ? h('span', { class: 'owner', text: `· ${e.owner}` }) : h('span', { class: 'owner muted', text: '· Unassigned' }),
        ),
      ),
    ),
  )))
  // Keep the chosen row visible inside the list, without scrolling the page.
  const cur = rows.querySelector('[aria-current="true"]')?.parentElement
  if (cur && (cur.offsetTop < rows.scrollTop || cur.offsetTop + cur.offsetHeight > rows.scrollTop + rows.clientHeight)) rows.scrollTop = cur.offsetTop - 8
}

// ---------- one submission ----------
function renderDetailEmpty() {
  document.getElementById('detail')?.replaceChildren(h('div', { class: 'card empty detail-empty' }, icon('inbox'), h('span', { text: 'Choose a submission to see the conversation.' })))
}

async function loadDetail(ref) {
  const box = document.getElementById('detail')
  try {
    state.detail = await call(`/api/enquiries/${ref}`)
    renderDetail()
  } catch (e) {
    if (e.message !== 'signed out') box.replaceChildren(h('div', { class: 'card empty' }, h('span', { text: e.message })))
  }
}

async function patch(e, body, message = 'Saved') {
  try {
    await call(`/api/enquiries/${e.ref}`, { method: 'PATCH', body: JSON.stringify(body) })
    toast(message)
    await Promise.all([loadDetail(e.ref), refresh(false)])
  } catch (x) { toast(x.message, true) }
}

function renderDetail() {
  const { enquiry: e, messages, others } = state.detail
  const box = document.getElementById('detail')
  const form = e.form || 'enquiry'
  const phoneDigits = (e.phone || '').replace(/[^\d+]/g, '')
  const wa = phoneDigits.replace(/^\+/, '').replace(/^0/, '254')

  // ---- composer ----
  const textarea = h('textarea', { 'aria-label': 'Message' })
  const sendBtn = h('button', { class: 'btn btn-primary', type: 'button' })
  const hint = h('span', { class: 'hint' })
  const composer = h('div', { class: 'card composer' })
  const tpl = h('select', { 'aria-label': 'Insert a template', onchange: (ev) => {
    const t = tplList(form)[Number(ev.target.value)]
    ev.target.value = ''
    if (!t) return
    textarea.value = fillIn(t.body, { name: e.name, ref: e.ref })
    textarea.focus()
  } }, h('option', { value: '', text: 'Insert a template…' }), ...tplList(form).map((t, i) => h('option', { value: i, text: t.name })))
  const modes = h('div', { class: 'seg-ctl', role: 'group', 'aria-label': 'Message type', style: 'flex: none' },
    h('button', { type: 'button', 'data-mode': 'reply', onclick: () => setMode('reply') }, 'Reply by email'),
    h('button', { type: 'button', 'data-mode': 'note', onclick: () => setMode('note') }, 'Internal note'),
  )
  const tplWrap = h('label', { class: 'templates' }, tpl)
  const setMode = (mode) => {
    state.mode = mode
    composer.classList.toggle('note', mode === 'note')
    textarea.placeholder = mode === 'reply' ? `Write to ${firstName(e.name)}…` : 'Only your team sees notes.'
    sendBtn.textContent = mode === 'reply' ? 'Send email' : 'Add note'
    modes.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)))
    tplWrap.hidden = mode !== 'reply'
    hint.textContent = mode === 'reply' ? `To ${e.email}. Their reply comes back here. Ctrl + Enter sends.` : 'Notes are never emailed.'
  }
  const send = async () => {
    const body = textarea.value.trim()
    if (!body) { textarea.focus(); return }
    sendBtn.disabled = true
    try {
      const path = `/api/enquiries/${e.ref}/${state.mode === 'reply' ? 'reply' : 'notes'}`
      const res = await call(path, { method: 'POST', body: JSON.stringify({ body }) })
      textarea.value = ''
      toast(state.mode === 'reply' ? (res.delivery === 'logged' ? 'Saved (test mode: no email sent)' : 'Email sent') : 'Note added')
      await Promise.all([loadDetail(e.ref), refresh(false)])
    } catch (x) { toast(x.message, true); await loadDetail(e.ref) } finally { sendBtn.disabled = false }
  }
  sendBtn.addEventListener('click', send)
  textarea.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); send() } })
  composer.append(h('div', { class: 'composer-top' }, modes, tplWrap), textarea, h('div', { class: 'composer-foot' }, hint, sendBtn))

  // ---- status stepper ----
  const isOutcome = OUTCOMES.includes(e.status)
  const curIndex = MAIN_STEPS.indexOf(e.status)
  const step = (st, i) => h('button', {
    type: 'button',
    class: `step ${st}${(isOutcome || (i != null && i < curIndex)) && MAIN_STEPS.includes(st) ? ' done' : ''}`,
    'aria-pressed': String(e.status === st),
    onclick: () => { if (e.status !== st) patch(e, { status: st }, `Moved to ${label(form, st)}`) },
  }, i != null ? h('i', { text: (isOutcome || i < curIndex) ? '✓' : i + 1 }) : null, label(form, st))
  const stepper = h('div', { class: 'stepper', role: 'group', 'aria-label': 'Stage' },
    ...MAIN_STEPS.flatMap((st, i) => [i ? h('span', { class: 'step-sep', 'aria-hidden': 'true' }) : null, step(st, i)]),
    h('div', { class: 'outcomes' }, ...OUTCOMES.map((st) => step(st, null))),
  )

  // ---- follow-up card ----
  const teamNames = (state.team || []).map((t) => t.name)
  const owner = h('select', { name: 'owner', onchange: () => patch(e, { owner: owner.value }, owner.value ? `Assigned to ${owner.value}` : 'Unassigned') },
    h('option', { value: '', text: 'Unassigned' }),
    ...[...new Set([...teamNames, ...(e.owner ? [e.owner] : [])])].map((n) => h('option', { value: n, selected: e.owner === n ? true : null, text: n })))
  const follow = h('input', { name: 'follow', type: 'date', value: e.follow_up_on || '', onchange: () => patch(e, { follow_up_on: follow.value }) })
  const quickDate = (text, days) => h('button', { type: 'button', onclick: () => patch(e, { follow_up_on: days == null ? '' : isoDate(days) }, days == null ? 'Follow-up cleared' : 'Follow-up set'), text })

  const facts = [
    ['Enquiry type', e.enquiry_type], ['Service of interest', e.solution], ['Roles needed', e.roles], ['Number of people', e.headcount],
    ['Team location', e.team_location], ['Intended start', e.start_date],
    ...Object.entries(e.details || {}),
    ['Received', full(e.created_at)], ['Sent from page', e.source_page],
  ].filter(([, v]) => v)

  // ---- thread with day separators ----
  let lastDay = ''
  const thread = []
  for (const m of messages) {
    const d = dayName(m.created_at)
    if (d !== lastDay) { thread.push(h('div', { class: 'day-sep', text: d })); lastDay = d }
    thread.push(renderMessage(m))
  }

  fill(box,
    h('div', { class: 'maincol' },
      h('button', { class: 'btn btn-quiet btn-small back', type: 'button', onclick: () => { location.hash = inboxHash() } }, icon('back'), 'Back'),
      h('section', { class: 'card hero' },
        h('div', { class: 'hero-top' },
          h('span', { class: `avatar lg form-${form}`, text: initials(e.name) }),
          h('div', { class: 'who2' },
            h('div', { class: 'meta' }, formTag(form), h('span', { text: e.ref }), e.needs_reply ? h('span', { class: 'tag tag-hot', text: 'Needs reply' }) : null),
            h('h2', { text: e.name }),
            h('div', { class: 'meta' }, ...[e.organisation, e.email, e.phone].filter(Boolean).map((t) => h('span', { text: t }))),
          ),
        ),
        h('div', { class: 'actions' },
          h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => { setMode('reply'); textarea.focus(); textarea.scrollIntoView({ block: 'center', behavior: 'smooth' }) } }, icon('reply'), 'Reply'),
          h('a', { class: 'btn btn-quiet btn-small', href: `mailto:${e.email}` }, icon('mail'), 'Email'),
          phoneDigits ? h('a', { class: 'btn btn-quiet btn-small', href: `tel:${phoneDigits}` }, icon('phone'), 'Call') : null,
          wa.length >= 9 ? h('a', { class: 'btn btn-quiet btn-small', href: `https://wa.me/${wa}`, target: '_blank', rel: 'noopener noreferrer' }, icon('chat'), 'WhatsApp') : null,
          e.has_cv ? h('a', { class: 'btn btn-quiet btn-small', href: `/api/enquiries/${e.ref}/cv`, download: e.cv_name || 'cv' }, icon('download'), 'CV') : null,
        ),
        stepper,
      ),
      h('div', { class: 'thread' }, ...thread),
      composer,
    ),
    h('aside', { class: 'aside' },
      h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h3', { text: 'Follow-up' })),
        h('div', { class: 'card-b' },
          h('label', { class: 'field' }, 'Owner', owner),
          me() && e.owner !== me() ? h('div', { class: 'quick' }, h('button', { type: 'button', onclick: () => patch(e, { owner: me() }, 'Assigned to you'), text: 'Assign to me' })) : null,
          h('label', { class: 'field' }, 'Follow up on', follow),
          h('div', { class: 'quick' }, quickDate('Tomorrow', 1), quickDate('In 3 days', 3), quickDate('Next week', 7), e.follow_up_on ? quickDate('Clear', null) : null),
        ),
      ),
      e.has_cv ? h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h3', { text: 'CV' })),
        h('div', { class: 'card-b' }, h('a', { class: 'file', href: `/api/enquiries/${e.ref}/cv`, download: e.cv_name || 'cv' },
          h('span', { class: 'ic', text: (e.cv_name || '').split('.').pop().toUpperCase().slice(0, 4) || 'FILE' }),
          h('span', {}, h('b', { text: e.cv_name || 'CV' }), h('span', { text: `${e.cv_size ? fmtSize(e.cv_size) : ''} · Download` })),
        )),
      ) : null,
      h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h3', { text: form === 'cv' ? 'Candidate details' : 'Enquiry details' })),
        h('div', { class: 'card-b' }, h('dl', { class: 'facts' }, ...facts.map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', { text: v }))))),
      ),
      others.length ? h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h3', { text: 'Earlier from this person' })),
        h('div', { class: 'card-b' }, h('ul', { class: 'history' }, ...others.map((o) => h('li', {}, h('a', { href: `#/${o.ref}` }, h('span', { text: `${o.ref} · ${FORM_SHORT[o.form] || ''}` }), statusTag(o.form, o.status)))))),
      ) : null,
    ),
  )
  setMode(state.mode)
}

function renderMessage(m) {
  const time = new Date(m.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  if (m.kind === 'event') return h('div', { class: 'event', title: full(m.created_at) }, `${m.body}${m.author && m.author !== 'System' ? ` · ${m.author}` : ''} · ${time}`)
  const who = m.kind === 'in' ? (m.author || m.from_addr) : m.kind === 'out' ? m.author : `Note by ${m.author}`
  return h('article', { class: `msg msg-${m.kind}` },
    h('div', { class: 'msg-head' },
      h('b', { text: who }),
      m.kind === 'out' ? h('span', { text: `to ${m.to_addr}` }) : null,
      h('span', { title: full(m.created_at), text: time }),
      m.kind === 'out' && m.delivery ? h('span', { class: `delivery delivery-${m.delivery}`, text: m.delivery === 'sent' ? '✓ Emailed' : m.delivery === 'logged' ? 'Test mode, not emailed' : 'Email failed' }) : null,
    ),
    h('div', { class: 'msg-body', text: m.body }),
  )
}

// ---------- jobs ----------
const JOB_STATUS = { draft: 'Draft', open: 'Open', closed: 'Closed' }
const EMPLOYMENT = ['Permanent', 'Contract', 'Temporary', 'Internship']

async function loadJobs() {
  try { state.jobs = (await call('/api/portal/jobs')).jobs } catch (e) { if (e.message !== 'signed out') toast(e.message, true) }
  return state.jobs || []
}

function pageHead(title, sub, ...actions) {
  return h('div', { class: 'page-head' },
    h('div', {}, h('h2', { text: title }), sub ? h('p', { class: 'muted', text: sub }) : null),
    actions.length ? h('div', { class: 'btn-row' }, ...actions) : null)
}

async function renderJobs() {
  const box = document.getElementById('content')
  const jobs = await loadJobs()
  if (state.page !== 'jobs') return
  const filter = state.jobFilter || 'all'
  const shown = jobs.filter((j) => filter === 'all' || j.status === filter)
  const count = (st) => jobs.filter((j) => j.status === st).length
  fill(box, h('div', { class: 'page' },
    pageHead('Jobs', 'Vacancies on the Careers page. Open jobs show on the website and accept applications through the CV form.',
      h('a', { class: 'btn btn-primary', href: '#/jobs/new' }, '+ New job')),
    h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Show' }, ...[['all', `All ${jobs.length}`], ['open', `Open ${count('open')}`], ['draft', `Drafts ${count('draft')}`], ['closed', `Closed ${count('closed')}`]]
      .map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(filter === k), onclick: () => { state.jobFilter = k; renderJobs() } }, t))),
    shown.length ? h('ul', { class: 'job-list' }, ...shown.map((j) => {
      const expired = j.status === 'open' && j.closing_date && j.closing_date < isoDate(0)
      return h('li', { class: 'job-row' },
        h('a', { class: 'job-main', href: `#/jobs/${j.id}` },
          h('span', { class: 'job-top' },
            h('span', { class: `st job-${j.status}`, text: expired ? 'Closed (date passed)' : JOB_STATUS[j.status] }),
            j.field ? h('span', { class: 'muted', text: j.field }) : null),
          h('b', { text: j.title }),
          h('span', { class: 'muted', text: [j.location, j.employment_type, j.closing_date ? `Closes ${shortDate(j.closing_date)}` : 'No closing date'].filter(Boolean).join(' · ') }),
        ),
        h('a', { class: 'job-apps', href: `#/cvs?view=all&job=${j.id}`, title: 'See applications' },
          h('b', { text: j.applications }), h('span', { text: j.applications === 1 ? 'application' : 'applications' }),
          j.new_applications ? h('span', { class: 'tag tag-hot', text: `${j.new_applications} new` }) : null),
      )
    })) : h('div', { class: 'card empty' }, icon('briefcase'),
      h('span', { text: jobs.length ? 'No jobs in this list.' : 'No jobs yet. Create one, then open it to show it on the Careers page.' }),
      h('a', { class: 'btn btn-small', href: '#/jobs/new', text: 'Create a job' })),
  ))
}

async function renderJobEditor(id) {
  const box = document.getElementById('content')
  let job = { title: '', field: '', location: 'Nairobi, Kenya', employment_type: 'Permanent', summary: '', description: '', closing_date: '', status: 'draft' }
  let apps = []
  if (id !== 'new') {
    try { const res = await call(`/api/portal/jobs/${id}`); job = res.job; apps = res.applications } catch (e) { if (e.message !== 'signed out') fill(box, h('div', { class: 'card empty' }, h('span', { text: e.message }))); return }
  }
  if (state.page !== 'job') return
  const f = h('form', { class: 'panel pad stack job-form' })
  const field = (lbl, el, hint) => h('label', { class: 'field' }, lbl, el, hint ? h('span', { class: 'fine', text: hint }) : null)
  const title = h('input', { name: 'title', required: true, maxlength: 120, value: job.title, placeholder: 'For example, Payroll Officer' })
  const cat = h('select', { name: 'field' }, h('option', { value: '', text: 'Choose a field' }), ...TYPES.cv.map((t) => h('option', { value: t, selected: job.field === t ? true : null, text: t })))
  const loc = h('input', { name: 'location', maxlength: 120, value: job.location || '' })
  const type = h('select', { name: 'employmentType' }, ...EMPLOYMENT.map((t) => h('option', { value: t, selected: job.employment_type === t ? true : null, text: t })))
  const close = h('input', { name: 'closingDate', type: 'date', value: job.closing_date || '', min: isoDate(0) })
  const summary = h('textarea', { name: 'summary', rows: 3, maxlength: 400 }, job.summary || '')
  const desc = h('textarea', { name: 'description', rows: 10, maxlength: 8000 }, job.description || '')
  let status = job.status
  const statusCtl = h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Status' }, ...Object.entries(JOB_STATUS).map(([k, t]) => h('button', {
    type: 'button', 'aria-pressed': String(status === k), onclick: (e) => {
      status = k
      e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)))
      statusHint.textContent = STATUS_HINT[k]
    } }, t)))
  const STATUS_HINT = { draft: 'Only the team can see drafts.', open: 'Shown on the Careers page, and the CV form offers it in “Applying for”.', closed: 'Hidden from the website. Applications stay in the portal.' }
  const statusHint = h('span', { class: 'fine', text: STATUS_HINT[status] })
  const err = h('p', { class: 'error', role: 'alert' })
  f.append(
    field('Job title', title),
    h('div', { class: 'grid-form' }, field('Career field', cat), field('Location', loc), field('Employment type', type), field('Closing date', close, 'After this date the job stops showing on the website.')),
    field('Short summary', summary, 'One or two sentences, shown on the job card. Needed before the job can be opened.'),
    field('Full description', desc, 'Duties, requirements and how to apply. Shown when someone opens the job.'),
    h('div', { class: 'field' }, 'Status', statusCtl, statusHint),
    err,
    h('div', { class: 'row-between' },
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', type: 'submit', text: id === 'new' ? 'Create job' : 'Save changes' }),
        h('a', { class: 'btn btn-quiet', href: '#/jobs', text: 'Cancel' })),
      id !== 'new' && !apps.length ? h('button', { class: 'link-btn danger', type: 'button', onclick: async () => {
        if (!confirm(`Delete “${job.title}”? This can’t be undone.`)) return
        try { await call(`/api/portal/jobs/${id}`, { method: 'DELETE' }); toast('Job deleted'); location.hash = '#/jobs' } catch (x) { toast(x.message, true) }
      }, text: 'Delete job' }) : null),
  )
  f.addEventListener('submit', async (e) => {
    e.preventDefault()
    err.textContent = ''
    const body = { title: title.value, field: cat.value, location: loc.value, employmentType: type.value, closingDate: close.value, summary: summary.value, description: desc.value, status }
    try {
      if (id === 'new') {
        const res = await call('/api/portal/jobs', { method: 'POST', body: JSON.stringify(body) })
        toast(status === 'open' ? 'Job created and shown on the website' : 'Job saved as a draft')
        location.hash = `#/jobs/${res.id}`
      } else {
        await call(`/api/portal/jobs/${id}`, { method: 'PUT', body: JSON.stringify(body) })
        toast('Job saved'); renderJobEditor(id)
      }
    } catch (x) { err.textContent = x.message }
  })
  fill(box, h('div', { class: 'page' },
    h('a', { class: 'back-link', href: '#/jobs' }, icon('back'), 'All jobs'),
    pageHead(id === 'new' ? 'New job' : job.title, id === 'new' ? 'Save it as a draft first if you are not ready to publish.' : `Created by ${job.created_by || 'the team'} · ${JOB_STATUS[job.status]}`),
    h('div', { class: 'job-layout' },
      f,
      id === 'new' ? h('aside', { class: 'panel pad stack' }, h('h3', { text: 'How jobs work' }),
        h('ol', { class: 'steps-list' },
          h('li', { text: 'Create the job as a draft and check the wording.' }),
          h('li', { text: 'Set it to Open. It appears on the Careers page within a minute.' }),
          h('li', { text: 'Candidates press Apply, which opens the CV form with this job chosen.' }),
          h('li', { text: 'Applications arrive under CVs, linked to the job.' }),
          h('li', { text: 'Close the job when it is filled. Its applications stay here.' })))
        : h('aside', { class: 'panel' },
          h('div', { class: 'panel-h' }, h('h3', { text: `Applications (${apps.length})` }), apps.length ? h('a', { class: 'fine', href: `#/cvs?view=all&job=${id}`, text: 'Open in CVs' }) : null),
          apps.length ? h('ul', { class: 'todo' }, ...apps.map((a) => h('li', {}, h('a', { href: `#/${a.ref}` },
            h('span', { class: 'avatar sm form-cv', text: initials(a.name) }),
            h('span', { class: 't' }, h('b', { text: a.name }), h('span', { text: `${a.ref} · ${agoLong(a.created_at)}${a.owner ? ` · ${a.owner}` : ''}` })),
            h('span', { class: 'r' }, statusTag('cv', a.status)),
          )))) : h('p', { class: 'muted pad', text: job.status === 'open' ? 'No applications yet.' : 'Open the job to start receiving applications.' })),
    ),
  ))
}

// ---------- analytics: the form funnel ----------
async function renderAnalytics() {
  const box = document.getElementById('content')
  let data
  try { data = await call(`/api/funnel?days=${state.days || 30}`) } catch (e) { if (e.message !== 'signed out') toast(e.message, true); return }
  if (state.page !== 'analytics') return
  const rangeCtl = h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Period' },
    ...[[7, '7 days'], [30, '30 days'], [90, '90 days']].map(([d, text]) => h('button', {
      type: 'button', 'aria-pressed': String((state.days || 30) === d), onclick: () => { state.days = d; renderAnalytics() } }, text)))
  const funnelCard = (form) => {
    const f = data.forms[form]
    const steps = [['view', 'Saw the form', f.view], ['start', 'Started filling it in', f.start], ['submit', 'Sent it', f.submit]]
    const top = Math.max(1, f.view, f.start, f.submit)
    const dropped = f.start ? Math.max(0, f.start - f.submit) : 0
    return h('section', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('h3', {}, formTag(form), FORM_NAME[form]), h('span', { class: 'fine', text: f.view ? `${pct(f.submit, f.view)}% of viewers sent it` : 'No data yet' })),
      h('div', { class: 'pad funnel' }, ...steps.map(([k, text, n], i) => h('div', { class: 'f-step' },
        h('div', { class: 'f-lbl' }, h('span', { text }), h('b', { text: n }),
          i ? h('span', { class: 'f-rate', text: steps[i - 1][2] ? `${pct(n, steps[i - 1][2])}% of previous` : '' }) : null),
        h('div', { class: 'f-track', 'aria-hidden': 'true' }, h('span', { class: `f-fill sw-${form}`, style: `width:${n ? Math.max(3, (n / top) * 100) : 0}%` })),
      )),
      f.start ? h('p', { class: 'f-note', text: dropped ? `${dropped} ${dropped === 1 ? 'person' : 'people'} (${pct(dropped, f.start)}%) started but didn’t send. Fewer or clearer questions usually help.` : 'Everyone who started also sent it.' }) : null),
    )
  }
  const anyData = data.pages.length > 0
  fill(box, h('div', { class: 'page' },
    pageHead('Analytics', 'How many visitors see each form, start filling it in and send it. Counts only: nothing about the visitor is stored.', rangeCtl),
    anyData ? null : h('div', { class: 'status-line warn' }, 'No form activity yet. Counting starts once the website is built with VITE_CRM_API pointing at this portal.'),
    h('div', { class: 'pair' }, funnelCard('enquiry'), funnelCard('cv')),
    h('section', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('h3', { text: 'By page' }), h('span', { class: 'fine', text: `Last ${data.days} days` })),
      anyData ? h('div', { class: 'table-wrap' }, h('table', { class: 'data-table' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Page' }), h('th', { text: 'Form' }), h('th', { class: 'num', text: 'Saw' }), h('th', { class: 'num', text: 'Started' }), h('th', { class: 'num', text: 'Sent' }), h('th', { class: 'num', text: 'Sent / saw' }))),
        h('tbody', {}, ...data.pages.map((p) => h('tr', {},
          h('td', { text: p.page }), h('td', {}, formTag(p.form)), h('td', { class: 'num', text: p.view }), h('td', { class: 'num', text: p.start }), h('td', { class: 'num', text: p.submit }),
          h('td', { class: 'num', text: p.view ? `${pct(p.submit, p.view)}%` : '–' })))))) : h('p', { class: 'muted pad', text: 'Pages appear here as visitors use the forms.' }),
    ),
    h('p', { class: 'fine', text: 'Reply times, sources and the team table are on the Overview.' }),
  ))
}

/** Settings → Assignment: rules that give new submissions an owner, and an optional rotation. */
function assignmentPanel(draft, touch, note) {
  draft.assignment = draft.assignment || { enabled: false, rules: [], rotate: [], notifyOwner: true }
  const a = draft.assignment
  const team = (state.team || []).map((t) => t.name)
  const MATCH = { enquiry: [['any', 'Any submission'], ['type', 'Enquiry type is'], ['service', 'Service is']], cv: [['any', 'Any CV'], ['career', 'Career field is']] }
  // The website's four service pillars (src/content/pillars.ts), as offered in the Contact form.
  const SERVICES = ['Global Workforce Solutions', 'Remote Staffing & Managed Workforce', 'Human Capital & HR Solutions', 'Workforce Technology & Transformation', 'Help me choose']
  const valuesFor = (r) => (r.match === 'type' ? TYPES.enquiry : r.match === 'career' ? TYPES.cv : r.match === 'service' ? SERVICES : [])
  const box = h('div', { class: 'rules' })
  const draw = () => {
    fill(box, ...a.rules.map((r, i) => {
      const values = valuesFor(r)
      return h('div', { class: 'rule' },
        h('span', { class: 'muted', text: 'When' }),
        h('select', { 'aria-label': 'Form', onchange: (e) => { r.form = e.target.value; r.match = 'any'; r.value = ''; touch(); draw() } },
          h('option', { value: 'enquiry', selected: r.form === 'enquiry' ? true : null, text: 'Contact form' }),
          h('option', { value: 'cv', selected: r.form === 'cv' ? true : null, text: 'CV form' })),
        h('select', { 'aria-label': 'Condition', onchange: (e) => { r.match = e.target.value; r.value = ''; touch(); draw() } },
          ...MATCH[r.form].map(([k, t]) => h('option', { value: k, selected: r.match === k ? true : null, text: t }))),
        r.match === 'any' ? h('span', {}) : h('select', { 'aria-label': 'Value', onchange: (e) => { r.value = e.target.value; touch() } },
          h('option', { value: '', text: 'Choose…' }), ...values.map((v) => h('option', { value: v, selected: r.value === v ? true : null, text: v }))),
        h('span', { class: 'muted', text: 'give it to' }),
        h('select', { 'aria-label': 'Owner', onchange: (e) => { r.owner = e.target.value; touch() } },
          h('option', { value: '', text: 'Choose a person' }), ...team.map((n) => h('option', { value: n, selected: r.owner === n ? true : null, text: n }))),
        h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove rule', 'aria-label': 'Remove rule', onclick: () => { a.rules.splice(i, 1); touch(); draw() }, text: '✕' }),
      )
    }),
    h('div', {}, h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: () => { a.rules.push({ form: 'enquiry', match: 'any', value: '', owner: '' }); touch(); draw() }, text: '+ Add rule' })))
  }
  draw()
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Assignment' }), note),
    h('div', { class: 'pad stack' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: a.enabled ? true : null, onchange: (e) => { a.enabled = e.target.checked; touch() } }),
        h('span', {}, h('b', { text: 'Assign new submissions automatically' }), ': each new enquiry or CV gets an owner as soon as it arrives.')),
      h('p', { class: 'fine', style: 'margin: 0', text: 'Rules are checked from top to bottom; the first that matches decides the owner.' }),
      box,
      h('div', { class: 'field' }, 'When no rule matches, take turns between',
        team.length ? h('div', { class: 'rotate' }, ...team.map((n) => h('label', {},
          h('input', { type: 'checkbox', checked: a.rotate.includes(n) ? true : null, onchange: (e) => {
            a.rotate = e.target.checked ? [...new Set([...a.rotate, n])] : a.rotate.filter((x) => x !== n); touch()
          } }), n))) : h('span', { class: 'fine', text: 'Invite people under Users first.' }),
        h('span', { class: 'fine', text: 'Leave everyone unticked to keep unmatched submissions unassigned.' })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: a.notifyOwner ? true : null, onchange: (e) => { a.notifyOwner = e.target.checked; touch() } }),
        h('span', {}, h('b', { text: 'Email the new owner' }), ' as well as the alert list.')),
    ),
  )
}

start().catch(() => renderLogin())
