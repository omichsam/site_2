// Avenyra CRM dashboard. Plain JavaScript, no build step. Everything shown is
// set with textContent, so nothing a visitor types can run as code here.
const STATUS = { new: 'New', contacted: 'Contacted', in_progress: 'In progress', won: 'Won', lost: 'Lost', closed: 'Closed' }
const VIEWS = [
  ['needs_reply', 'Needs reply'], ['due', 'Follow-ups due'], ['open', 'All open'], null,
  ['new', 'New'], ['contacted', 'Contacted'], ['in_progress', 'In progress'], ['won', 'Won'], ['lost', 'Lost'], ['closed', 'Closed'], ['all', 'Everything'],
]
const app = document.getElementById('app')
const state = { view: 'open', q: '', items: [], stats: null, selected: null, detail: null, mode: 'reply', provider: '' }

// ---------- helpers ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k === 'class') el.className = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'text') el.textContent = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)))
  return el
}
const me = () => localStorage.getItem('crm-user') || ''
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
  const t = h('div', { class: `toast${bad ? ' bad' : ''}`, role: 'status', text })
  document.body.append(t)
  setTimeout(() => t.remove(), 3500)
}
const when = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  const diff = (Date.now() - d.getTime()) / 1000
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}
const full = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '')
const chip = (s) => h('span', { class: `chip chip-${s}`, text: STATUS[s] || s })

// ---------- sign in ----------
function renderLogin(message = '') {
  clearInterval(state.timer)
  app.replaceChildren(h('div', { class: 'login' },
    h('form', { onsubmit: async (e) => {
      e.preventDefault()
      const pw = e.target.password.value
      const err = e.target.querySelector('.error')
      err.textContent = ''
      try {
        const res = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }) })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Could not sign in')
        start()
      } catch (x) { err.textContent = x.message }
    } },
      h('h1', { text: 'Avenyra CRM' }),
      h('p', { text: 'Enquiries from the website Contact form.' }),
      h('label', { class: 'field' }, 'Password', h('input', { type: 'password', name: 'password', required: true, autocomplete: 'current-password', autofocus: true })),
      h('p', { class: 'error', role: 'alert', text: message }),
      h('button', { class: 'btn btn-primary', type: 'submit', text: 'Sign in' }),
    ),
  ))
}

// ---------- main ----------
async function start() {
  try {
    const info = await call('/api/me')
    state.provider = info.provider
  } catch { return }
  renderShell()
  await refresh()
  route()
  clearInterval(state.timer)
  state.timer = setInterval(() => refresh(false), 60000)
}

function renderShell() {
  app.replaceChildren(
    h('header', { class: 'top' },
      h('div', { class: 'brand' }, 'Avenyra ', h('span', { text: 'CRM' })),
      h('input', { class: 'search', type: 'search', placeholder: 'Search name, email, organisation, reference…', 'aria-label': 'Search enquiries', value: state.q,
        oninput: (e) => { state.q = e.target.value; clearTimeout(state.searchT); state.searchT = setTimeout(() => refresh(), 250) } }),
      h('label', { class: 'me' }, h('span', { text: 'Your name' }), h('input', { value: me(), placeholder: 'Your name', 'aria-label': 'Your name, shown on replies and notes', onchange: (e) => localStorage.setItem('crm-user', e.target.value.trim()) })),
      h('button', { class: 'btn btn-small', onclick: async () => { await fetch('/api/logout', { method: 'POST' }); renderLogin() }, text: 'Sign out' }),
    ),
    h('div', { class: 'shell', id: 'shell' },
      h('nav', { class: 'views', id: 'views', 'aria-label': 'Views' }),
      h('section', { class: 'list', id: 'list', 'aria-label': 'Enquiries' }),
      h('section', { class: 'detail', id: 'detail', 'aria-label': 'Enquiry' }),
    ),
  )
}

async function refresh(showErrors = true) {
  try {
    const params = new URLSearchParams({ view: state.view, q: state.q })
    const [list, stats] = await Promise.all([call(`/api/enquiries?${params}`), call('/api/stats')])
    state.items = list.items
    state.stats = stats
    renderViews()
    renderList()
  } catch (e) { if (showErrors && e.message !== 'signed out') toast(e.message, true) }
}

function countFor(key) {
  const s = state.stats
  if (!s) return ''
  if (key === 'needs_reply') return s.needs_reply
  if (key === 'due') return s.due
  if (key === 'open') return s.open
  if (key === 'all') return s.total
  return s.byStatus[key] ?? 0
}

function renderViews() {
  const views = document.getElementById('views')
  views.replaceChildren(
    ...VIEWS.map((v) => {
      if (!v) return h('hr')
      const [key, label] = v
      const n = countFor(key)
      const alert = (key === 'needs_reply' || key === 'due') && n > 0
      return h('button', { 'aria-current': state.view === key ? 'true' : null, onclick: () => { state.view = key; refresh() } },
        h('span', { text: label }), h('span', { class: `count${alert ? ' alert' : ''}`, text: n }))
    }),
    h('div', { class: 'tools' }, h('a', { class: 'btn btn-small', href: '/api/export.csv', text: 'Export CSV' })),
  )
}

function renderList() {
  const list = document.getElementById('list')
  if (!state.items.length) {
    list.replaceChildren(h('p', { class: 'list-empty', text: state.q ? 'No enquiries match your search.' : 'Nothing here right now.' }))
    return
  }
  list.replaceChildren(...state.items.map((e) => h('button', {
    class: 'row', 'aria-current': state.selected === e.ref ? 'true' : null,
    onclick: () => { location.hash = `#/${e.ref}` },
  },
    h('span', { class: 'row-top' },
      e.needs_reply ? h('span', { class: 'dot', title: 'Needs a reply' }, h('span', { class: 'visually-hidden', text: 'Needs a reply' })) : null,
      h('span', { class: 'row-name', text: e.name }),
      h('span', { class: 'row-time', text: when(e.last_inbound_at || e.created_at) }),
    ),
    h('span', { class: 'row-sub', text: [e.ref, e.organisation, e.enquiry_type].filter(Boolean).join(' · ') }),
    h('span', { class: 'row-top' }, chip(e.status), e.owner ? h('span', { class: 'row-sub', text: `· ${e.owner}` }) : null, e.follow_up_on ? h('span', { class: 'row-sub', text: `· follow up ${e.follow_up_on}` }) : null),
  )))
}

// ---------- one enquiry ----------
function route() {
  const ref = location.hash.match(/^#\/(AVG-\d+)$/)?.[1] ?? null
  state.selected = ref
  document.getElementById('shell')?.classList.toggle('has-detail', !!ref)
  renderList()
  if (ref) loadDetail(ref)
  else document.getElementById('detail').replaceChildren(h('div', { class: 'detail-empty', text: 'Choose an enquiry to see the conversation.' }))
}
window.addEventListener('hashchange', () => { if (document.getElementById('shell')) route() })

async function loadDetail(ref) {
  const box = document.getElementById('detail')
  try {
    state.detail = await call(`/api/enquiries/${ref}`)
    renderDetail()
  } catch (e) {
    if (e.message !== 'signed out') box.replaceChildren(h('p', { class: 'detail-empty', text: e.message }))
  }
}

function renderDetail() {
  const { enquiry: e, messages, others } = state.detail
  const box = document.getElementById('detail')
  const facts = [
    ['Enquiry type', e.enquiry_type], ['Solution of interest', e.solution], ['Roles needed', e.roles], ['Number of people', e.headcount],
    ['Team location', e.team_location], ['Intended start', e.start_date], ['Received', full(e.created_at)], ['From page', e.source_page],
  ].filter(([, v]) => v)

  const status = h('select', { name: 'status' }, ...Object.entries(STATUS).map(([k, v]) => h('option', { value: k, selected: k === e.status ? true : null, text: v })))
  const owner = h('input', { name: 'owner', value: e.owner || '', placeholder: 'Unassigned' })
  const follow = h('input', { name: 'follow', type: 'date', value: e.follow_up_on || '' })
  const textarea = h('textarea', { 'aria-label': 'Message', placeholder: '' })
  const sendBtn = h('button', { class: 'btn btn-primary', type: 'button' })

  const setMode = (mode) => {
    state.mode = mode
    textarea.placeholder = mode === 'reply' ? `Write to ${e.name}…` : 'Internal note: only your team sees this.'
    sendBtn.textContent = mode === 'reply' ? 'Send email' : 'Add note'
    tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)))
    hint.textContent = mode === 'reply'
      ? `Emailed to ${e.email} from Avenyra Global. Their reply comes back into this thread.`
      : 'Notes are never emailed.'
  }
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Message type' },
    h('button', { type: 'button', 'data-mode': 'reply', onclick: () => setMode('reply'), text: 'Reply by email' }),
    h('button', { type: 'button', 'data-mode': 'note', onclick: () => setMode('note'), text: 'Internal note' }),
  )
  const hint = h('span', { class: 'hint' })
  sendBtn.addEventListener('click', async () => {
    const body = textarea.value.trim()
    if (!body) { textarea.focus(); return }
    if (state.mode === 'reply' && !me()) { toast('Add your name at the top first, so the visitor knows who replied.', true); return }
    sendBtn.disabled = true
    try {
      const path = `/api/enquiries/${e.ref}/${state.mode === 'reply' ? 'reply' : 'notes'}`
      const res = await call(path, { method: 'POST', body: JSON.stringify({ body }) })
      textarea.value = ''
      toast(state.mode === 'reply' ? (res.delivery === 'logged' ? 'Saved (test mode: no email sent)' : 'Email sent') : 'Note added')
      await Promise.all([loadDetail(e.ref), refresh(false)])
    } catch (x) { toast(x.message, true); await loadDetail(e.ref) } finally { sendBtn.disabled = false }
  })

  // Empty sections are null: leave them out rather than printing "null".
  box.replaceChildren(...[
    h('button', { class: 'btn btn-small back', onclick: () => { location.hash = '' }, text: '← All enquiries' }),
    state.provider === 'log' ? h('p', { class: 'banner', text: 'Test mode: emails are saved here but not sent (MAIL_PROVIDER = log).' }) : null,
    h('div', { class: 'head' },
      h('div', {},
        h('div', { class: 'meta' }, `${e.ref} · `, chip(e.status), e.needs_reply ? h('b', { text: ' · needs a reply', style: null }) : null),
        h('h2', { text: e.name }),
        e.organisation ? h('div', { class: 'meta', text: e.organisation }) : null,
        h('div', { class: 'contact-links' },
          h('a', { href: `mailto:${e.email}`, text: e.email }),
          e.phone ? h('a', { href: `tel:${e.phone.replace(/\s/g, '')}`, text: e.phone }) : null,
        ),
      ),
    ),
    h('form', { class: 'controls', onsubmit: async (ev) => {
      ev.preventDefault()
      try {
        await call(`/api/enquiries/${e.ref}`, { method: 'PATCH', body: JSON.stringify({ status: status.value, owner: owner.value, follow_up_on: follow.value }) })
        toast('Saved')
        await Promise.all([loadDetail(e.ref), refresh(false)])
      } catch (x) { toast(x.message, true) }
    } },
      h('label', { class: 'field' }, 'Status', status),
      h('label', { class: 'field' }, 'Owner', owner),
      h('label', { class: 'field' }, 'Follow up on', follow),
      h('button', { class: 'btn', type: 'submit', text: 'Save' }),
    ),
    facts.length ? h('dl', { class: 'facts' }, ...facts.map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', { text: v })))) : null,
    h('div', { class: 'thread' }, ...messages.map(renderMessage)),
    h('div', { class: 'composer' }, tabs, textarea, h('div', { class: 'composer-foot' }, hint, sendBtn)),
    others.length ? h('p', { class: 'others' }, 'Other enquiries from this person: ', ...others.flatMap((o, i) => [i ? ', ' : '', h('a', { href: `#/${o.ref}`, text: `${o.ref} (${STATUS[o.status]})` })])) : null,
  ].filter(Boolean))
  setMode(state.mode)
}

function renderMessage(m) {
  if (m.kind === 'event') return h('div', { class: 'event' }, `${full(m.created_at)} · ${m.body}`, m.author && m.author !== 'System' ? ` · ${m.author}` : '')
  const label = m.kind === 'in' ? `${m.author || m.from_addr}` : m.kind === 'out' ? `${m.author} → ${m.to_addr}` : `Note by ${m.author}`
  return h('article', { class: `msg msg-${m.kind}` },
    h('div', { class: 'msg-head' },
      h('b', { text: label }),
      h('span', { text: full(m.created_at) }),
      m.kind === 'out' && m.delivery ? h('span', { class: `delivery delivery-${m.delivery}`, text: m.delivery === 'sent' ? 'Emailed' : m.delivery === 'logged' ? 'Test mode, not emailed' : 'Email failed' }) : null,
    ),
    h('div', { class: 'msg-body', text: m.body }),
  )
}

start().catch(() => renderLogin())
