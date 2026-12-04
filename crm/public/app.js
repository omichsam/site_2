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
const TEMPLATES = {
  enquiry: [
    ['Suggest a call', 'Dear {first},\n\nThank you for contacting Avenyra Global. I would be glad to discuss this with you. Are you available for a short call this week? Please let me know a day and time that suits you.\n\nKind regards,\n{me}'],
    ['Ask for more details', 'Dear {first},\n\nThank you for your enquiry. So that we can prepare the right proposal, could you tell us a little more about:\n\n- the roles and number of people you need\n- where the team will be based\n- when you would like to start\n\nKind regards,\n{me}'],
    ['Follow up on proposal', 'Dear {first},\n\nI wanted to follow up on the proposal we shared. Do you have any questions, or would it help to go through it together on a short call?\n\nKind regards,\n{me}'],
  ],
  cv: [
    ['CV received, in talent pool', 'Dear {first},\n\nThank you for sending your CV. We have added it to our talent pool and will contact you when a role that matches your experience opens.\n\nKind regards,\n{me}'],
    ['Invite to interview', 'Dear {first},\n\nThank you for your application. We would like to invite you to a short interview. Could you let us know your availability over the next few days?\n\nKind regards,\n{me}'],
    ['Not suitable at the moment', 'Dear {first},\n\nThank you for your interest in working with Avenyra Global. We do not have a suitable role for your profile at the moment, but we will keep your CV on file and contact you if that changes.\n\nKind regards,\n{me}'],
  ],
}

const app = document.getElementById('app')
const state = { page: 'overview', form: '', view: 'open', type: '', q: '', items: [], stats: null, overview: null, selected: null, detail: null, mode: 'reply', provider: '', showTable: false }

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
const me = () => localStorage.getItem('crm-user') || ''
const initials = (name) => (name || '?').replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('') || '?'
const firstName = (name) => (name || '').trim().split(/\s+/)[0] || ''
const label = (form, s) => (STATUS[form] || STATUS.enquiry)[s] || s
async function call(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'content-type': 'application/json', 'x-crm': '1', 'x-crm-user': me(), ...(options.headers || {}) },
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({ ok: false, error: `Error ${res.status}` }))
  if (res.status === 401) { renderLogin(); throw new Error('signed out') }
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

// ---------- sign in ----------
function renderLogin(message = '') {
  clearInterval(state.timer)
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
    h('main', { class: 'login-main' },
      h('form', { onsubmit: async (e) => {
        e.preventDefault()
        const f = e.target
        const err = f.querySelector('.error')
        err.textContent = ''
        const btn = f.querySelector('button')
        btn.disabled = true
        try {
          const res = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: f.password.value }) })
          const data = await res.json()
          if (!res.ok) throw new Error(data.error || 'Could not sign in')
          localStorage.setItem('crm-user', f.who.value.trim())
          start()
        } catch (x) { err.textContent = x.message } finally { btn.disabled = false }
      } },
        h('div', { class: 'logo' }, h('span', { class: 'logo-mark', text: 'A' }), h('span', { style: 'color: var(--indigo)', text: 'Avenyra Portal' })),
        h('h1', { text: 'Sign in' }),
        h('p', { class: 'sub', text: 'Website forms: enquiries and CVs.' }),
        h('label', { class: 'field' }, 'Your name', h('input', { name: 'who', required: true, autocomplete: 'name', value: me(), placeholder: 'For example, Grace Wanjiku' })),
        h('label', { class: 'field' }, 'Password', h('input', { type: 'password', name: 'password', required: true, autocomplete: 'current-password' })),
        h('p', { class: 'error', role: 'alert', text: message }),
        h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Sign in' }),
        h('p', { class: 'fine', text: 'Your name is shown on the replies and notes you write.' }),
      ),
    ),
  ))
  setTimeout(() => app.querySelector(me() ? 'input[name=password]' : 'input[name=who]')?.focus(), 0)
}

// ---------- start and routing ----------
async function start() {
  try {
    const info = await call('/api/me')
    state.provider = info.provider
  } catch { return }
  if (!me()) { renderLogin(); return }
  renderFrame()
  await route()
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
  if (pageChanged || !document.getElementById('rows')) renderInbox()
  document.getElementById('inbox')?.classList.toggle('has-detail', !!state.selected)
  await refresh()
  if (state.selected) { await loadDetail(state.selected); window.scrollTo(0, 0) }
  else renderDetailEmpty()
}
window.addEventListener('hashchange', () => route())
const inboxHash = (form = state.form) => (form === 'enquiry' ? '#/contact' : form === 'cv' ? '#/cvs' : '#/inbox')

// ---------- frame ----------
function renderFrame() {
  const navItem = (key, href, ic, text) => h('a', { class: 'nav', href, 'data-nav': key, title: text }, icon(ic), h('span', { class: 'lbl', text }), h('span', { class: 'n', 'data-count': key, hidden: true }))
  app.replaceChildren(h('div', { class: 'app' },
    h('aside', { class: 'side' },
      h('div', { class: 'logo' }, h('span', { class: 'logo-mark', text: 'A' }), h('span', { class: 'logo-text' }, 'Avenyra Portal', h('small', { text: 'Website forms' }))),
      navItem('overview', '#/', 'home', 'Overview'),
      navItem('inbox', '#/inbox', 'inbox', 'All submissions'),
      h('div', { class: 'nav-label', text: 'Forms' }),
      navItem('enquiry', '#/contact', 'mail', 'Contact form'),
      navItem('cv', '#/cvs', 'file', 'CV submissions'),
      h('div', { class: 'side-foot' },
        h('a', { class: 'nav export', href: '/api/export.csv', title: 'Export CSV' }, icon('download'), h('span', { class: 'lbl', text: 'Export CSV' })),
        h('div', { class: 'who' },
          h('span', { class: 'avatar sm', text: initials(me()) }),
          h('div', {}, h('b', { text: me() }), h('span', { text: 'Signed in' })),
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
        h('button', { class: 'btn btn-quiet btn-small mobile-only', type: 'button', 'aria-label': 'Sign out', onclick: signOut }, icon('logout')),
      ),
      h('main', { class: 'content', id: 'content' }),
    ),
    h('nav', { class: 'tabbar', 'aria-label': 'Sections' },
      ...[['overview', '#/', 'home', 'Overview'], ['inbox', '#/inbox', 'inbox', 'All'], ['enquiry', '#/contact', 'mail', 'Contact'], ['cv', '#/cvs', 'file', 'CVs']]
        .map(([key, href, ic, text]) => h('a', { href, 'data-nav': key }, icon(ic), text, h('span', { class: 'n', 'data-count': key, hidden: true }))),
    ),
  ))
}
async function signOut() { await fetch('/api/logout', { method: 'POST' }); renderLogin() }

function updateNav() {
  const key = state.page === 'overview' ? 'overview' : state.form || 'inbox'
  document.querySelectorAll('[data-nav]').forEach((a) => a.setAttribute('aria-current', a.dataset.nav === key ? 'page' : 'false'))
  const title = document.getElementById('title')
  if (title) title.textContent = state.page === 'overview' ? 'Overview' : state.form ? (state.form === 'cv' ? 'CV submissions' : 'Contact form') : 'All submissions'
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
    const [ov, stats] = await Promise.all([call('/api/overview'), call('/api/stats')])
    state.overview = ov
    state.stats = stats
    updateNav()
    if (state.page === 'overview') renderOverview()
  } catch (e) { if (e.message !== 'signed out') toast(e.message, true) }
}

function renderOverview() {
  const o = state.overview
  const s = state.stats
  const box = document.getElementById('content')
  const r = o.response
  const firstReply = r.medianHours == null ? '–' : r.medianHours < 1 ? `${Math.max(1, Math.round(r.medianHours * 60))} min` : `${r.medianHours.toFixed(r.medianHours < 10 ? 1 : 0)} h`
  const kpi = (k, v, sub, href, alert) => h(href ? 'a' : 'div', { class: `kpi${alert ? ' alert' : ''}`, href },
    h('span', { class: 'k', text: k }), h('span', { class: 'v', text: v }), h('span', { class: 's', text: sub }))

  fill(box, 
    h('div', { class: 'hello' },
      h('h2', { text: `${greeting()}, ${firstName(me())}` }),
      h('p', { text: s.needs_reply ? `${s.needs_reply} ${s.needs_reply === 1 ? 'person is' : 'people are'} waiting for a reply.` : 'Everyone has had a reply. Nice work.' }),
    ),
    h('div', { class: 'kpis' },
      kpi('Waiting for a reply', s.needs_reply, s.needs_reply ? 'Open the list' : 'All answered', '#/inbox?view=needs_reply', s.needs_reply > 0),
      kpi('New today', o.newToday, `${o.last30.total} in the last 30 days`, null, false),
      kpi('Follow-ups due', s.due, s.due ? 'Due today or earlier' : 'Nothing due', '#/inbox?view=due', s.due > 0),
      kpi('Typical first reply', firstReply, r.answered ? `${r.within24} of ${r.answered + r.waiting} answered within 24 h` : 'No replies yet', null, false),
      kpi('Enquiries won', o.winRate == null ? '–' : `${o.winRate}%`, 'Of enquiries decided', null, false),
    ),
    h('div', { class: 'grid-2' },
      h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h2', { text: 'Needs you now' }), h('a', { href: '#/inbox?view=needs_reply', class: 'fine', text: 'See all' })),
        o.attention.length
          ? h('ul', { class: 'todo', style: 'margin-top: 8px' }, ...o.attention.map((a) => h('li', {}, h('a', { href: `#/${a.ref}` },
            h('span', { class: `avatar sm form-${a.form}`, text: initials(a.name) }),
            h('span', { class: 't' }, h('b', { text: a.name }), h('span', { text: [a.ref, a.organisation, a.label].filter(Boolean).join(' · ') })),
            h('span', { class: 'r' }, h('span', { class: `tag ${a.reason.startsWith('Follow') ? 'tag-due' : 'tag-hot'}`, text: a.reason }), agoLong(a.since)),
          ))))
          : h('div', { class: 'empty' }, icon('check'), h('span', { text: 'Nothing is waiting. New submissions will appear here.' })),
      ),
      renderChart(o.series),
    ),
    h('div', { class: 'grid-3' },
      breakdown('What people ask about', 'Last 30 days', o.types.map((t) => ({ label: t.label, n: t.n, form: t.form, href: `${inboxHash(t.form)}?view=all&type=${encodeURIComponent(t.label)}` }))),
      breakdown('Where they found the form', 'Page the form was sent from', o.pages.map((p) => ({ label: p.page, n: p.n }))),
      h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h3', { text: 'Pipeline' })),
        h('div', { class: 'card-b' }, ...['enquiry', 'cv'].map((f) => h('div', { class: 'pipe' },
          h('h4', {}, formTag(f), FORM_NAME[f]),
          h('div', { class: 'stage-row' }, ...[...MAIN_STEPS, ...OUTCOMES].map((st) => h('a', { class: 'stage', href: `${inboxHash(f)}?view=${st}` }, h('b', { text: o.pipeline[f][st] }), h('span', { text: label(f, st) })))),
        ))),
      ),
    ),
  )
}

function breakdown(title, sub, rows) {
  const max = Math.max(1, ...rows.map((r) => r.n))
  const forms = ['enquiry', 'cv'].filter((f) => rows.some((r) => r.form === f))
  return h('section', { class: 'card' },
    h('div', { class: 'card-h' }, h('h3', { text: title }),
      forms.length > 1 ? h('div', { class: 'legend' }, ...forms.map((f) => h('span', {}, h('i', { class: `sw-${f}` }), FORM_SHORT[f]))) : null),
    h('div', { class: 'card-b' },
      h('p', { class: 'fine', style: 'margin-bottom: 10px', text: sub }),
      rows.length
        ? h('ul', { class: 'bars' }, ...rows.slice(0, 7).map((r) => h('li', {},
          h(r.href ? 'a' : 'span', { class: 'lbl', href: r.href, style: r.href ? 'color: inherit; text-decoration: none' : null }, h('span', { text: r.label })),
          h('span', { class: 'val', text: r.n }),
          h('span', { class: 'track', 'aria-hidden': 'true' }, h('span', { class: `fill sw-${r.form || 'enquiry'}`, style: `display:block; width:${Math.max(4, (r.n / max) * 100)}%` })),
        )))
        : h('p', { class: 'muted', text: 'No submissions yet.' }),
    ),
  )
}

function renderChart(series) {
  const total = (d) => d.enquiry + d.cv
  const peak = Math.max(4, ...series.map(total))
  const top = Math.ceil(peak / 4) * 4
  const ticks = [top, (top * 3) / 4, top / 2, top / 4, 0]
  const tip = h('div', { class: 'tip', hidden: true })
  const plot = h('div', { class: 'plot' }, ...series.map((d) => {
    const date = new Date(`${d.date}T12:00:00`)
    const dayLabel = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    const col = h('button', { class: 'col', type: 'button', 'aria-label': `${dayLabel}: ${d.enquiry} contact, ${d.cv} CV` },
      // Each segment is a share of the column; 2px gaps keep the stack readable.
      d.enquiry ? h('span', { class: 'seg sw-enquiry', style: `height: calc(${(d.enquiry / top) * 100}% - 2px)` }) : null,
      d.cv ? h('span', { class: 'seg sw-cv', style: `height: calc(${(d.cv / top) * 100}% - 2px)` }) : null,
      h('span', { class: 'day', text: date.toLocaleDateString('en-GB', { day: 'numeric' }) }),
    )
    const show = () => {
      tip.replaceChildren(h('b', { text: date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) }),
        h('div', {}, h('i', { class: 'sw-enquiry' }), `Contact  ${d.enquiry}`), h('div', {}, h('i', { class: 'sw-cv' }), `CV  ${d.cv}`))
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
    h('thead', {}, h('tr', {}, h('th', { text: 'Day' }), h('th', { class: 'num', text: 'Contact' }), h('th', { class: 'num', text: 'CV' }))),
    h('tbody', {}, ...series.map((d) => h('tr', {}, h('td', { text: new Date(`${d.date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) }), h('td', { class: 'num', text: d.enquiry }), h('td', { class: 'num', text: d.cv })))))
  const sum = series.reduce((a, d) => a + total(d), 0)
  return h('section', { class: 'card' },
    h('div', { class: 'card-h' }, h('h2', { text: 'Submissions, last 14 days' }),
      h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'sw-enquiry' }), 'Contact form'), h('span', {}, h('i', { class: 'sw-cv' }), 'CV'))),
    h('div', { class: 'card-b' },
      h('p', { class: 'fine', text: `${sum} in total` }),
      state.showTable ? table : h('div', { class: 'chart' }, h('div', { class: 'yax', 'aria-hidden': 'true' }, ...ticks.map((t) => h('span', { text: t }))), plot),
      h('button', { class: 'table-toggle', type: 'button', onclick: () => { state.showTable = !state.showTable; renderOverview() }, text: state.showTable ? 'Show as chart' : 'Show as table' }),
    ),
  )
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
    const t = TEMPLATES[form][Number(ev.target.value)]
    ev.target.value = ''
    if (!t) return
    textarea.value = t[1].replace('{first}', firstName(e.name)).replace('{me}', me())
    textarea.focus()
  } }, h('option', { value: '', text: 'Insert a template…' }), ...TEMPLATES[form].map(([name], i) => h('option', { value: i, text: name })))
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
          e.has_cv ? h('a', { class: 'btn btn-quiet btn-small', href: `/api/enquiries/${e.ref}/cv?by=${encodeURIComponent(me())}`, download: e.cv_name || 'cv' }, icon('download'), 'CV') : null,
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
        h('div', { class: 'card-b' }, h('a', { class: 'file', href: `/api/enquiries/${e.ref}/cv?by=${encodeURIComponent(me())}`, download: e.cv_name || 'cv' },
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
