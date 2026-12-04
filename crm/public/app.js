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

async function loadSettings() {
  try { state.settings = await call('/api/settings') } catch { /* templates simply stay empty */ }
}

async function signedIn(user, message) {
  state.user = user
  await loadSettings()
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
    return { page: 'inbox', ref: null, form: path === 'contact' ? 'enquiry' : path === 'cvs' ? 'cv' : '', view: params.get('view'), type: params.get('type') }
  }
  if (['users', 'account', 'settings', 'roadmap'].includes(path)) return { page: path }
  return { page: 'overview' }
}

async function route() {
  if (!document.getElementById('content')) return
  const r = parseHash()
  const pageChanged = r.page !== state.page
  state.page = r.page
  if (r.page === 'inbox' && 'form' in r) {
    if (r.form !== state.form) state.type = ''
    state.form = r.form
    if (r.view) state.view = r.view
    if (r.type != null) state.type = r.type
  }
  state.selected = r.ref ?? null
  // Opened from a link (an email, the Overview): if it belongs to another form, show all submissions.
  const refForm = r.ref ? (r.ref.startsWith('CV-') ? 'cv' : 'enquiry') : null
  if (refForm && state.form && state.form !== refForm) { state.form = ''; state.type = '' }
  updateNav()
  if (r.page === 'overview') { await loadOverview(); return }
  if (r.page === 'users') { await renderUsers(); return }
  if (r.page === 'account') { renderAccount(); return }
  if (r.page === 'settings') { await renderSettings(); return }
  if (r.page === 'roadmap') { renderRoadmap(); return }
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

// ---------- frame ----------
function renderFrame() {
  const navItem = (key, href, ic, text) => h('a', { class: 'nav', href, 'data-nav': key, title: text }, icon(ic), h('span', { class: 'lbl', text }), h('span', { class: 'n', 'data-count': key, hidden: true }))
  const admin = state.user?.role === 'admin'
  app.replaceChildren(h('div', { class: 'app' },
    h('aside', { class: 'side' },
      h('div', { class: 'logo' }, h('span', { class: 'logo-mark', text: 'A' }), h('span', { class: 'logo-text' }, 'Avenyra Portal', h('small', { text: 'Website forms' }))),
      navItem('overview', '#/', 'home', 'Overview'),
      navItem('inbox', '#/inbox', 'inbox', 'All submissions'),
      h('div', { class: 'nav-label', text: 'Forms' }),
      navItem('enquiry', '#/contact', 'mail', 'Contact form'),
      navItem('cv', '#/cvs', 'file', 'CV submissions'),
      h('div', { class: 'nav-label', text: 'Coming soon' }),
      ...[['Job postings', 'file'], ['Insights editor', 'mail'], ['Funnel analytics', 'chart']].map(([text, ic]) =>
        h('a', { class: 'nav soon', href: '#/roadmap', title: `${text}: coming soon` }, icon(ic), h('span', { class: 'lbl', text }), h('span', { class: 'n soon-tag', text: 'Soon' }))),
      navItem('roadmap', '#/roadmap', 'rocket', 'Coming next'),
      admin ? h('div', { class: 'nav-label', text: 'Team' }) : null,
      admin ? navItem('users', '#/users', 'users', 'Users') : null,
      admin ? navItem('settings', '#/settings', 'gear', 'Settings') : null,
      h('div', { class: 'side-foot' },
        h('a', { class: 'nav export', href: '/api/export.csv', title: 'Export CSV' }, icon('download'), h('span', { class: 'lbl', text: 'Export CSV' })),
        h('div', { class: 'who' },
          h('a', { class: 'who-link', href: '#/account', 'data-nav': 'account', title: 'My account' },
            h('span', { class: 'avatar sm', text: initials(me()) }),
            h('div', {}, h('b', { text: me() }), h('span', { text: admin ? 'Admin · My account' : 'My account' }))),
          h('button', { type: 'button', title: 'Sign out', 'aria-label': 'Sign out', onclick: signOut }, icon('logout')),
        ),
      ),
    ),
    h('div', { class: 'main' },
      h('header', { class: 'topbar' },
        h('h1', { id: 'title', text: 'Overview' }),
        state.provider === 'log' ? h('span', { class: 'pill-test', title: 'MAIL_PROVIDER = log: emails are saved here but not sent', text: 'Test mode' }) : null,
        h('label', { class: 'search' }, icon('search'), h('span', { class: 'visually-hidden', text: 'Search submissions' }),
          h('input', { type: 'search', placeholder: 'Search name, email, organisation, reference…', value: state.q,
            oninput: (e) => {
              state.q = e.target.value
              clearTimeout(state.searchT)
              state.searchT = setTimeout(() => { if (state.page !== 'inbox') location.hash = inboxHash(); else refresh() }, 250)
            } })),
        h('a', { class: 'mobile-only me-btn', href: '#/account', 'aria-label': 'My account' }, h('span', { class: 'avatar sm', text: initials(me()) })),
      ),
      h('main', { class: 'content', id: 'content' }),
    ),
    h('nav', { class: 'tabbar', 'aria-label': 'Sections' },
      ...[['overview', '#/', 'home', 'Overview'], ['inbox', '#/inbox', 'inbox', 'All'], ['enquiry', '#/contact', 'mail', 'Contact'], ['cv', '#/cvs', 'file', 'CVs']]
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

function updateNav() {
  const key = ['overview', 'users', 'account', 'settings', 'roadmap'].includes(state.page) ? state.page : state.form || 'inbox'
  document.querySelectorAll('[data-nav]').forEach((a) => a.setAttribute('aria-current', a.dataset.nav === key ? 'page' : 'false'))
  const title = document.getElementById('title')
  if (title) title.textContent = state.page === 'overview' ? 'Overview' : state.page === 'users' ? 'Users' : state.page === 'account' ? 'My account' : state.page === 'settings' ? 'Settings' : state.page === 'roadmap' ? 'Coming next' : state.form ? (state.form === 'cv' ? 'CV submissions' : 'Contact form') : 'All submissions'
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
    const params = new URLSearchParams({ view: state.view, q: state.q, form: state.form, type: state.type })
    const [list, stats] = await Promise.all([call(`/api/enquiries?${params}`), call('/api/stats')])
    state.items = list.items
    state.stats = stats
    updateNav()
    renderFilters()
    renderRows()
  } catch (e) { if (showErrors && e.message !== 'signed out') toast(e.message, true) }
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
  const top = o.team.find((t) => t.replies > 0)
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
        h('div', { class: 'people', 'aria-label': 'Team' }, ...o.team.slice(0, 4).map((t) => h('span', { class: 'person', title: t.name }, h('span', { class: 'avatar xs', text: initials(t.name) }), firstName(t.name))),
          state.user.role === 'admin' ? h('a', { class: 'person add', href: '#/users', title: 'Invite someone', 'aria-label': 'Invite someone', text: '+' }) : null),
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
        top
          ? h('a', { class: 'tile white', href: '#/inbox?view=all' }, h('span', { class: 'k', text: 'Most replies' }), h('span', { class: 'v', text: top.replies }),
            h('span', { class: 'who-mini' }, h('span', { class: 'avatar xs', text: initials(top.name) }), h('span', { class: 'nm', text: top.name }), h('span', { class: 'go', text: '›' })))
          : tile('white', 'Most replies', '–', 'No replies yet'),
        oldest
          ? h('a', { class: 'tile dark', href: `#/${oldest.ref}` }, h('span', { class: 'k', text: 'Waiting longest' }), h('span', { class: 'v', text: agoLong(oldest.since) }),
            h('span', { class: 'who-mini' }, h('span', { class: 'nm', text: oldest.name }), h('span', { class: 'go', text: '›' })))
          : tile('dark', 'Waiting longest', '–', 'Nobody is waiting'),
        tile(`outline${s.needs_reply ? ' hot' : ''}`, 'Needs reply', s.needs_reply, s.due ? `${s.due} follow-ups due` : 'No follow-ups due', '#/inbox?view=needs_reply'),
        tile('outline', 'First reply', fmtHours(r.medianHours), r.answered ? `${pct(r.withinTarget, r.answered + r.waiting)}% within ${r.targetHours} h` : 'No replies yet'),
        tile('outline', 'Win rate', o.winRate == null ? '–' : `${o.winRate}%`, 'Enquiries decided'),
      ),
    ),

    // Where submissions came from: share of the period
    o.pages.length ? h('div', { class: 'share-row' },
      ...o.pages.slice(0, 4).map((p) => h('span', { class: 'share' }, h('span', { class: 'dot-ic', text: p.page === '/' ? '⌂' : p.page.slice(1, 2).toUpperCase() }), h('b', { text: p.page }), h('span', { class: 'n', text: p.n }), h('span', { class: 'p', text: `${pct(p.n, o.total)}%` }))),
      h('a', { class: 'btn btn-dark', href: '#/inbox?view=all', text: 'All submissions' }),
    ) : null,

    h('div', { class: 'dash-grid' },
      h('div', { class: 'col-left' },
        h('div', { class: 'pair' },
          askCard(o),
          pipelineCard(o),
        ),
        trendCard(o),
      ),
      h('div', { class: 'col-right' },
        teamCard(o),
        needsCard(o),
      ),
    ),

    comingCard(),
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
  const per = o.days <= 30 ? 'day' : 'week'
  const avg = o.series.length ? (o.total / o.series.length) : 0
  const busiest = o.series.reduce((a, d) => (d.enquiry + d.cv > a.enquiry + a.cv ? d : a), o.series[0] || { enquiry: 0, cv: 0 })
  return h('section', { class: 'panel trend' },
    h('div', { class: 'accent' },
      h('span', { class: 'k', text: `Average per ${per}` }),
      h('div', { class: 'acc-stat' }, h('span', { text: 'Submissions' }), h('b', { text: avg.toFixed(avg < 10 ? 1 : 0) })),
      h('div', { class: 'acc-stat' }, h('span', { text: 'Contact' }), h('b', { text: o.byForm.enquiry })),
      h('div', { class: 'acc-stat' }, h('span', { text: 'CVs' }), h('b', { text: o.byForm.cv })),
      h('div', { class: 'acc-stat' }, h('span', { text: `Busiest ${per}` }), h('b', { text: busiest && busiest.enquiry + busiest.cv ? shortDate(busiest.date) : '–' })),
    ),
    renderChart(o.series, per),
  )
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
  { title: 'Job postings', area: 'Content', status: 'Next', text: 'Publish and close vacancies from the portal. Each job gets its own application form and appears in Google’s job search.' },
  { title: 'Form funnel analytics', area: 'Analytics', status: 'Next', text: 'How many visitors open each form, start typing and send it, and where they give up.' },
  { title: 'Assignment rules', area: 'Follow-up', status: 'Next', text: 'Give each new submission an owner automatically: by service, by career field or in turn.' },
  { title: 'Insights editor', area: 'Content', status: 'Planned', text: 'Write, preview and publish articles on the website without a developer.' },
  { title: 'Reply-time alerts', area: 'Follow-up', status: 'Planned', text: 'Remind the owner by email or WhatsApp before a submission misses the reply target.' },
  { title: 'Two-step sign-in', area: 'Security', status: 'Planned', text: 'A one-time code at sign-in, for extra protection of the portal.' },
  { title: 'Bulk actions', area: 'Productivity', status: 'Planned', text: 'Assign, move or close many submissions at once, and export just the filtered list.' },
  { title: 'Status page for senders', area: 'Self-service', status: 'Exploring', text: 'Candidates and clients check progress with their reference number, without emailing.' },
  { title: 'Meeting booking', area: 'Follow-up', status: 'Exploring', text: 'A booking link in replies. Booked calls appear on the submission and in the calendar.' },
  { title: 'Monthly report', area: 'Analytics', status: 'Exploring', text: 'A summary of submissions, reply times and wins, emailed to management each month.' },
]
const STATUS_CLASS = { Next: 'st-next', Planned: 'st-planned', Exploring: 'st-exploring' }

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
        h('p', { class: 'muted', text: 'Features planned for the portal, roughly in order. Tell us what would help your team most.' })),
    ),
    h('div', { class: 'roadmap' }, ...['Next', 'Planned', 'Exploring'].map((st) => h('section', { class: 'lane' },
      h('div', { class: 'lane-h' }, h('span', { class: `st ${STATUS_CLASS[st]}`, text: st }),
        h('span', { class: 'fine', text: st === 'Next' ? 'Being built next' : st === 'Planned' ? 'Agreed, later' : 'Ideas being looked at' })),
      ...ROADMAP.filter((f) => f.status === st).map((f) => h('article', { class: 'feature' },
        h('span', { class: 'area', text: f.area }),
        h('b', { text: f.title }),
        h('span', { class: 'muted', text: f.text }),
      )),
    ))),
  ))
}

// ---------- settings (admins) ----------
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
    h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => renderSettings(), text: 'Discard' }),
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
  /** Buttons that insert {first_name} and the other fields where the cursor is. */
  const chips = (getEl) => h('div', { class: 'ph-chips' }, h('span', { class: 'fine', text: 'Insert:' }), ...meta.placeholders.map((p) => h('button', { type: 'button', onclick: () => {
    const el = getEl(); if (!el) return
    const [a, b] = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length]
    el.value = el.value.slice(0, a) + p + el.value.slice(b)
    el.dispatchEvent(new Event('input')); el.focus(); el.setSelectionRange(a + p.length, a + p.length)
  }, text: p })))

  // Provider status
  const provider = meta.provider === 'log'
    ? h('div', { class: 'status-line warn' }, 'Test mode: emails are saved in the portal but not sent (MAIL_PROVIDER = log).')
    : meta.providerReady
      ? h('div', { class: 'status-line ok' }, `Connected to ${meta.provider === 'brevo' ? 'Brevo' : 'Resend'}. Emails are sent.`)
      : h('div', { class: 'status-line bad' }, `${meta.provider === 'brevo' ? 'BREVO_API_KEY' : 'RESEND_API_KEY'} is not set, so emails can’t be sent. See the README.`)

  // Confirmation editor (Contact / CV)
  const confForm = state.confForm || 'enquiry'
  const confKey = confForm === 'cv' ? 'confirmCv' : 'confirmContact'
  const subj = h('input', { value: draft[confKey].subject, oninput: (e) => { draft[confKey].subject = e.target.value; touch() } })
  const body = h('textarea', { rows: 9, oninput: (e) => { draft[confKey].body = e.target.value; touch() } }, draft[confKey].body)
  const sig = h('textarea', { rows: 4, oninput: (e) => { draft.signature = e.target.value; touch() } }, draft.signature)
  const preview = h('div', { class: 'mail-preview', 'aria-live': 'polite' })
  function renderPreview() {
    const sample = confForm === 'cv'
      ? { name: 'Brian Otieno', ref: 'CV-1043' }
      : { name: 'Amina Hassan', ref: 'AVG-1042' }
    const saveSettings = state.settings.settings
    state.settings.settings = draft // preview with what is being typed
    const subjText = fillIn(draft[confKey].subject, sample)
    const bodyText = `${fillIn(draft[confKey].body, sample)}\n\nWhat you sent us:\nReference: ${sample.ref}\nName: ${sample.name}\n…\n\n${draft.signature || ''}`
    state.settings.settings = saveSettings
    fill(preview,
      h('div', { class: 'mp-head' }, h('span', { class: 'fine', text: `From: ${draft.senderName} <${draft.senderEmail}>` }), h('b', { text: subjText })),
      h('div', { class: 'mp-body', text: bodyText.trim() }))
  }

  // Templates editor
  const tplForm = state.tplForm || 'enquiry'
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

  const tabs = (current, key, rerender) => h('div', { class: 'seg-ctl mini', role: 'group' }, ...['enquiry', 'cv'].map((f) => h('button', {
    type: 'button', 'aria-pressed': String(current === f),
    onclick: () => { if (dirty && !confirm('Switching keeps your unsaved changes on this page. Continue?')) return; state[key] = f; rerender() },
  }, f === 'cv' ? 'CV form' : 'Contact form')))

  fill(box, h('div', { class: 'settings' },
    h('div', { class: 'dash-head' }, h('div', {},
      h('h2', { class: 'dash-title', text: 'Settings' }),
      h('p', { class: 'muted', text: 'Email sending, alerts, and the wording of emails and reply templates. Changes apply straight away.' }))),

    h('section', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('h3', { text: 'Sending' }), updatedNote('senderName', 'senderEmail')),
      h('div', { class: 'pad grid-form' },
        provider,
        input('Sender name', draft.senderName, (v) => { draft.senderName = v }, { maxlength: 80 }),
        h('div', {}, input('Sender email', draft.senderEmail, (v) => { draft.senderEmail = v }, { type: 'email' }),
          hint(meta.verifiedDomain ? `Must end in @${meta.verifiedDomain}, the domain verified for sending.` : 'Must be on a domain verified with your email provider.')),
        h('div', { class: 'span-2 row-between' },
          h('span', { class: 'fine', text: `Visitors reply to reply+…@${meta.replyDomain}, so their answers come back into the portal.` }),
          h('span', { class: 'btn-row' }, ...['enquiry', 'cv'].map((f) => h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => {
            if (dirty) { toast('Save your changes first, then send the test.', true); return }
            try { const res = await call('/api/settings/test', { method: 'POST', body: JSON.stringify({ form: f }) }); toast(res.delivery === 'logged' ? `Test saved (test mode, not sent) for ${res.to}` : `Test email sent to ${res.to}`) } catch (x) { toast(x.message, true) }
          } }, icon('mail'), `Test ${f === 'cv' ? 'CV' : 'contact'} confirmation`))),
        ),
      ),
    ),

    h('section', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('h3', { text: 'Alerts and follow-up' }), updatedNote('teamEmails', 'contactEmails', 'cvEmails', 'digest', 'replyTargetHours', 'replyPromise')),
      h('div', { class: 'pad grid-form' },
        h('div', { class: 'span-2' }, area('Team: alerts and the daily digest', lines(draft.teamEmails), (v) => { draft.teamEmails = parseLines(v) }, { rows: 2 }), hint('One email address per line. Replies these people send from their mailbox go on to the visitor.')),
        h('div', {}, area('Contact form alerts (optional)', lines(draft.contactEmails), (v) => { draft.contactEmails = parseLines(v) }, { rows: 2, placeholder: 'Leave empty to use the team list' })),
        h('div', {}, area('CV alerts (optional)', lines(draft.cvEmails), (v) => { draft.cvEmails = parseLines(v) }, { rows: 2, placeholder: 'Leave empty to use the team list' })),
        h('div', {}, input('Reply-time target (hours)', draft.replyTargetHours, (v) => { draft.replyTargetHours = Number(v) }, { type: 'number', min: 1, max: 168 }), hint('Used for “answered within” on the Overview.')),
        h('div', {}, input('Reply time promised to senders', draft.replyPromise, (v) => { draft.replyPromise = v }, { maxlength: 80 }), hint('Fills {reply_time}, e.g. “within one working day”.')),
        h('label', { class: 'check span-2' }, h('input', { type: 'checkbox', checked: draft.digest ? true : null, onchange: (e) => { draft.digest = e.target.checked; touch() } }),
          h('span', {}, h('b', { text: 'Daily digest' }), ': every morning at 08:00, email the team what needs a reply or a follow-up.')),
      ),
    ),

    h('section', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('h3', { text: 'Confirmation emails' }), tabs(confForm, 'confForm', renderSettings)),
      h('div', { class: 'pad conf' },
        h('div', { class: 'stack' },
          h('label', { class: 'field' }, 'Subject', subj),
          h('label', { class: 'field' }, 'Message', body),
          chips(() => (document.activeElement === subj ? subj : body)),
          h('label', { class: 'field' }, 'Signature (added to confirmations and replies)', sig),
          h('div', {}, h('button', { class: 'table-toggle', type: 'button', onclick: () => {
            draft[confKey] = JSON.parse(JSON.stringify(defs[confKey])); subj.value = draft[confKey].subject; body.value = draft[confKey].body; touch()
          }, text: 'Restore the default wording' })),
        ),
        h('div', {}, h('p', { class: 'fine', style: 'margin: 0 0 6px', text: 'Preview' }), preview),
      ),
    ),

    h('section', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('h3', { text: 'Reply templates' }), tabs(tplForm, 'tplForm', renderSettings)),
      h('div', { class: 'pad stack' },
        h('p', { class: 'fine', style: 'margin: 0', text: 'The team picks these from “Insert a template” when replying. {first_name} and the other fields are filled in for them.' }),
        chips(() => lastTplArea),
        tplBox,
      ),
    ),
    bar,
  ))
  renderPreview()
  window.onbeforeunload = () => (dirty ? true : undefined)
}

// ---------- inbox ----------
function renderInbox() {
  document.getElementById('content').replaceChildren(h('div', { class: 'inbox', id: 'inbox' },
    h('section', { class: 'card listcol', 'aria-label': 'Submissions' },
      h('div', { class: 'filters', id: 'filters' }),
      h('div', { class: 'rows', id: 'rows' }),
      h('div', { class: 'list-foot', id: 'list-foot' }),
    ),
    h('section', { class: 'detail', id: 'detail', 'aria-label': 'Submission' }),
  ))
}

function viewCount(key) {
  const s = state.stats
  if (!s) return null
  const f = state.form && s.forms[state.form]
  if (key === 'needs_reply') return f ? f.needs_reply : s.needs_reply
  if (key === 'open') return f ? f.open : s.open
  if (key === 'due' && !f) return s.due
  if (key === 'all') return f ? f.total : s.total
  return null
}

function renderFilters() {
  const box = document.getElementById('filters')
  if (!box) return
  const setHash = (view, type) => {
    const p = new URLSearchParams()
    if (view && view !== 'open') p.set('view', view)
    if (type) p.set('type', type)
    location.hash = `${inboxHash()}${p.toString() ? `?${p}` : ''}`
  }
  const isStatus = !VIEWS.some(([k]) => k === state.view)
  fill(box, 
    h('div', { class: 'seg-ctl', role: 'group', 'aria-label': 'Show' }, ...VIEWS.map(([key, text]) => {
      const n = viewCount(key)
      return h('button', { type: 'button', 'aria-pressed': String(state.view === key), onclick: () => setHash(key, state.type) },
        text, n != null ? h('span', { class: `c${key === 'needs_reply' && n ? ' hot' : ''}`, text: n }) : null)
    })),
    isStatus ? h('div', { class: 'chips' }, h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => setHash('open', state.type) }, `${label(state.form || 'enquiry', state.view)} ✕`)) : null,
    state.form ? h('div', { class: 'chips', role: 'group', 'aria-label': state.form === 'cv' ? 'Career field' : 'Enquiry type' },
      h('button', { type: 'button', 'aria-pressed': String(!state.type), onclick: () => setHash(state.view, ''), text: 'All' }),
      ...TYPES[state.form].map((t) => h('button', { type: 'button', 'aria-pressed': String(state.type === t), onclick: () => setHash(state.view, t), text: t }))) : null,
  )
}

function renderRows() {
  const rows = document.getElementById('rows')
  if (!rows) return
  const foot = document.getElementById('list-foot')
  foot.textContent = state.items.length ? `${state.items.length} shown${state.items.length === 200 ? ' (the most recent 200)' : ''}` : ''
  if (!state.items.length) {
    rows.replaceChildren(h('div', { class: 'empty' }, icon('inbox'), h('span', { text: state.q ? 'Nothing matches your search.' : state.view === 'needs_reply' ? 'No one is waiting for a reply.' : 'Nothing here yet.' })))
    return
  }
  rows.replaceChildren(...state.items.map((e) => h('button', {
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
        e.has_cv ? h('span', { class: 'tag tag-cv', text: 'CV attached' }) : null,
        e.owner ? h('span', { class: 'owner', text: `· ${e.owner}` }) : null,
      ),
    ),
  )))
  // Keep the chosen row visible inside the list, without scrolling the page.
  const cur = rows.querySelector('[aria-current="true"]')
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
  const owner = h('input', { name: 'owner', value: e.owner || '', placeholder: 'Unassigned', onchange: () => patch(e, { owner: owner.value }) })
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

start().catch(() => renderLogin())
