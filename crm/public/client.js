// The employer portal: /client. For people at a client company.
//  - Dashboard: figures, what needs attention, upcoming interviews.
//  - Vacancies: follow them, post a new one (our team reviews it before it goes live), close one.
//  - Candidates: a pipeline board (drag cards between stages; on phones, "Move to"), each
//    candidate's profile, notes and star ratings, and proposing interview times.
//  - Interviews, Team (invite colleagues as managers or viewers), Account.
// Which applicants they see is set by our team per company: only those we share, or all of them.
// New employers sign up here too: they send their company details, then wait for the team to
// link their account to a company (until then they see only the sign-up steps).
import {
  afterSignIn, ago, api, appShell, authShell, busy, closePanel, day, demoBanner, empty, flash, h, ICON, initials, kpi, pageHead, panel, passwordCard,
  profileSwitch, signInPage, signOut, starPicker, stars, svg, when,
} from './portal-kit.js'

const app = document.getElementById('app')
let data = null
let editing = false
const PAGES = ['dashboard', 'jobs', 'candidates', 'interviews', 'reports', 'team', 'account']
const view = { job: '', q: '', layout: localStorage.getItem('avg-board') || 'board', jobStatus: 'all' }

/** #page, #page/arg, e.g. #jobs/new, #jobs/12, #candidates/AVG-1234 */
const route = () => {
  const [page, ...rest] = location.hash.slice(1).split('/')
  return { page: PAGES.includes(page) ? page : 'dashboard', arg: decodeURIComponent(rest.join('/')) }
}
const go = (hash) => { if (location.hash !== `#${hash}`) location.hash = hash; else render() }
const manager = () => data.me.role === 'manager'
/** Whether the company's plan includes a tool, and whether this person may use it. */
const can = (f) => !!data.plan?.features?.[f]
const mgr = (f) => manager() && can(f)
const planName = () => (data.plan?.expired ? data.plan.free : data.plan?.name) || 'current'
const locked = (what) => h('p', { class: 'locked' }, svg(ICON.lock, 15), `${what}: not included in your ${planName()} plan. `,
  h('a', { href: `mailto:${data.contactEmail}?subject=${encodeURIComponent(`${data.company.name}: adding to our hiring plan`)}`, text: 'Ask us to add it' }))
const stageLabel = (k) => data.stages.find((s) => s.key === k)?.label ?? k
const FORMAT = { virtual: 'Video call', phone: 'Phone call', physical: 'In person' }
const ACTIVE = ['new', 'shortlisted', 'interview', 'offer']

async function start() {
  try {
    const me = await api('/me')
    if (me.kind !== 'client') { const e = new Error('Please sign in.'); e.signedOut = true; throw e }
    data = await api('/client')
    data.pending ? drawPending() : render()
  } catch (e) {
    if (e.signedOut) app.replaceChildren(signInPage('client', afterSignIn('client', start)))
    else app.replaceChildren(h('section', { class: 'card' }, h('h1', { text: 'Something went wrong' }), h('p', { text: e.message })))
  }
}

/** Saves the server's answer and draws again. */
const take = (r, msg) => { if (r && r.ok) { const keep = data.demo; data = r; data.demo = keep; render(); if (msg) flash(msg) } return r }

function render() {
  if (!data || data.pending) return
  const { page, arg } = route()
  const waiting = data.candidates.filter((c) => c.stage === 'shortlisted' && !c.notes).length
  const upcoming = data.interviews.filter((i) => i.date >= today()).length
  const nav = [
    { key: 'dashboard', label: 'Dashboard', icon: 'grid', primary: true },
    { key: 'jobs', label: 'Vacancies', icon: 'employer', primary: true },
    { key: 'candidates', label: 'Candidates', icon: 'board', badge: waiting || null, primary: true },
    { key: 'interviews', label: 'Interviews', icon: 'calendar', badge: upcoming || null, primary: true },
    { key: 'reports', label: 'Reports', icon: 'spark' },
    { key: 'team', label: 'Team', icon: 'people' },
    { key: 'account', label: 'Account', icon: 'user' },
  ]
  const main = page === 'jobs' ? (arg === 'new' ? jobEditor(null) : arg && /^\d+$/.test(arg) ? jobEditor(data.jobs.find((j) => String(j.id) === arg)) : jobs())
    : page === 'candidates' ? candidates() : page === 'interviews' ? interviews() : page === 'reports' ? reports() : page === 'team' ? team() : page === 'account' ? account() : dashboard()
  app.replaceChildren(appShell({
    title: data.company.name, sub: `Hiring with ${data.agency}`, nav, current: page,
    user: { name: data.me.name, email: data.me.email, line: data.me.role === 'manager' ? 'Hiring manager' : 'Viewer' },
    banner: [demoBanner(data.demo), data.plan?.expired ? h('div', { class: 'demo-banner plan-banner', role: 'note' }, h('b', { text: `Your ${data.plan.name} plan ended on ${when(data.plan.until)}. ` }),
      `You’re on ${data.plan.free} for now. `, h('a', { href: `mailto:${data.contactEmail}?subject=${encodeURIComponent(`${data.company.name}: renewing our plan`)}`, text: 'Renew with us' })) : ''], main,
  }))
  document.title = `${nav.find((n) => n.key === page)?.label ?? 'Portal'} · ${data.company.name}`
  if (page === 'candidates' && arg) openCandidate(arg)
  else closePanel()
}
const today = () => new Date().toISOString().slice(0, 10)

// ---------------- dashboard ----------------

function dashboard() {
  const c = data.candidates
  const live = data.jobs.filter((j) => j.status === 'open')
  const inPlay = c.filter((x) => ACTIVE.includes(x.stage))
  const soon = data.interviews.filter((i) => i.date >= today()).slice(0, 5)
  const hired = c.filter((x) => x.stage === 'hired').length
  const first = (data.me.name || '').split(/\s+/)[0]
  const todo = [
    ...c.filter((x) => x.stage === 'shortlisted' && !x.notes).slice(0, 4).map((x) => ({ icon: 'people', t: `Review ${x.name}`, s: `${x.job} · shortlisted ${ago(x.shared || x.applied)}`, href: `#candidates/${x.ref}` })),
    ...(data.company.access === 'full' ? c.filter((x) => x.stage === 'new').slice(0, 3).map((x) => ({ icon: 'user', t: `New applicant: ${x.name}`, s: `${x.job} · applied ${ago(x.applied)}`, href: `#candidates/${x.ref}` })) : []),
    ...c.filter((x) => x.interview && !x.interview.booked).slice(0, 3).map((x) => ({ icon: 'clock', t: `${x.name} hasn’t picked an interview time yet`, s: `First time offered: ${day(x.interview.date)} ${x.interview.time}`, href: `#candidates/${x.ref}` })),
    ...data.jobs.filter((j) => j.status === 'pending').map((j) => ({ icon: 'employer', t: `${j.title} is waiting for our review`, s: `Posted ${ago(j.created)}. We’ll publish it or get in touch.`, href: `#jobs/${j.id}` })),
  ]
  const counts = data.stages.map((s) => [s, c.filter((x) => x.stage === s.key).length])
  const total = Math.max(1, counts.reduce((n, [, v]) => n + v, 0))
  return h('div', { class: 'stack-lg' },
    pageHead(`${greeting()}${first ? `, ${first}` : ''}`, `Here’s how hiring at ${data.company.name} is going.`,
      mgr('postJobs') ? h('a', { class: 'btn primary', href: '#jobs/new' }, svg(ICON.plus, 18), 'Post a vacancy') : null),
    h('div', { class: 'kpis' },
      kpi(live.length, 'Live vacancies', { icon: 'employer', href: '#jobs' }),
      kpi(inPlay.length, 'Candidates in play', { icon: 'board', href: '#candidates' }),
      kpi(soon.length, 'Upcoming interviews', { icon: 'calendar', href: '#interviews' }),
      kpi(hired, 'Hired', { icon: 'check' })),
    h('div', { class: 'dash-grid' },
      h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: 'Needs your attention' })),
        todo.length ? h('ul', { class: 'task-list' }, ...todo.slice(0, 8).map((t) => h('li', {}, h('a', { href: t.href },
          h('span', { class: 'task-ic' }, svg(ICON[t.icon], 18)), h('span', { class: 't' }, h('b', { text: t.t }), h('small', { text: t.s })), svg(ICON.arrow, 16)))))
          : empty('check', 'You’re all caught up', 'New candidates and anything waiting for you will show here.')),
      h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: 'Upcoming interviews' }), h('a', { class: 'link', href: '#interviews', text: 'All' })),
        soon.length ? h('ul', { class: 'agenda' }, ...soon.map(agendaItem)) : empty('calendar', 'No interviews booked', 'Open a candidate and choose “Propose interview times”.'))),
    h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: 'Pipeline' }), h('a', { class: 'link', href: '#candidates', text: 'Open the board' })),
      h('div', { class: 'funnel', role: 'img', 'aria-label': counts.map(([s, n]) => `${s.label}: ${n}`).join(', ') },
        ...counts.filter(([, n]) => n).map(([s, n]) => h('span', { class: `seg st-${s.key}`, style: `flex:${n}`, title: `${s.label}: ${n}` }))),
      h('ul', { class: 'legend' }, ...counts.map(([s, n]) => h('li', {}, h('span', { class: `dot st-${s.key}` }), `${s.label} `, h('b', { text: String(n) })))),
      total === 1 && !c.length ? h('p', { class: 'fine', text: accessNote() }) : null),
    live.length ? h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: 'Live vacancies' }), h('a', { class: 'link', href: '#jobs', text: 'All vacancies' })),
      h('div', { class: 'job-mini' }, ...live.slice(0, 4).map((j) => h('a', { href: '#candidates', onclick: () => { view.job = String(j.id) } },
        h('b', { text: j.title }), h('small', { text: [j.location, `${j.applications} applied`, `published ${ago(j.published)}`].filter(Boolean).join(' · ') }))))) : null,
    h('p', { class: 'fine foot' }, accessNote(), ' Questions: ', h('a', { href: `mailto:${data.contactEmail}`, text: data.contactEmail })))
}
const greeting = () => { const hr = new Date().getHours(); return hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening' }
const accessNote = () => data.company.access === 'full'
  ? 'You see every applicant to your vacancies.'
  : `You see the candidates ${data.agency} shortlists for you.`

function agendaItem(i) {
  return h('li', {},
    h('span', { class: 'when' }, h('b', { text: day(i.date) }), h('span', { text: i.time })),
    h('span', { class: 't' },
      h('a', { href: `#candidates/${i.candidate.ref}`, text: i.candidate.name }),
      h('small', { text: [i.job, FORMAT[i.format] || '', `${i.minutes} min`].filter(Boolean).join(' · ') })),
    i.booked ? (i.link ? h('a', { class: 'btn quiet small', href: i.link, target: '_blank', rel: 'noopener' }, svg(ICON.video, 16), 'Join') : h('span', { class: 'pill ok', text: 'Booked' }))
      : h('span', { class: 'pill wait', text: 'Offered' }))
}

// ---------------- vacancies ----------------

const JOB_TONE = { open: 'ok', pending: 'wait', approved: 'wait', draft: 'bad', paused: '', closed: 'muted' }

function jobs() {
  const filters = [['all', 'All'], ['open', 'Live'], ['review', 'In review'], ['closed', 'Closed']]
  const match = (j) => view.jobStatus === 'all' || (view.jobStatus === 'review' ? ['pending', 'approved', 'draft'].includes(j.status) : view.jobStatus === 'closed' ? ['closed', 'paused'].includes(j.status) : j.status === view.jobStatus)
  const list = data.jobs.filter(match)
  return h('div', { class: 'stack-lg' },
    pageHead('Vacancies', `${data.jobs.filter((j) => j.status === 'open').length} live · new vacancies are checked by ${data.agency} before they go live.`,
      mgr('postJobs') ? h('a', { class: 'btn primary', href: '#jobs/new' }, svg(ICON.plus, 18), 'Post a vacancy') : null),
    h('div', { class: 'chips', role: 'tablist' }, ...filters.map(([k, l]) => h('button', { type: 'button', role: 'tab', class: `chip${view.jobStatus === k ? ' on' : ''}`, 'aria-selected': String(view.jobStatus === k), onclick: () => { view.jobStatus = k; render() } },
      l, h('span', { class: 'n', text: String(k === 'all' ? data.jobs.length : data.jobs.filter((j) => { const o = view.jobStatus; view.jobStatus = k; const m = match(j); view.jobStatus = o; return m }).length) })))),
    list.length ? h('div', { class: 'job-cards' }, ...list.map(jobCard))
      : empty('employer', data.jobs.length ? 'Nothing here' : 'No vacancies yet', data.jobs.length ? 'Try another filter.' : 'Post your first vacancy. We check it and publish it on our careers page.',
        mgr('postJobs') && !data.jobs.length ? h('a', { class: 'btn primary', href: '#jobs/new' }, svg(ICON.plus, 18), 'Post a vacancy') : null))
}

function jobCard(j) {
  const st = data.stages.map((s) => [s, j.byStage[s.key] || 0])
  return h('article', { class: 'card job-card' },
    h('div', { class: 'job-top' },
      h('div', {}, h('h3', { text: j.title }), h('p', { class: 'fine', text: [j.ref, j.location, j.workMode, j.type, j.openings ? `${j.openings} position${j.openings === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') })),
      h('span', { class: `pill ${JOB_TONE[j.status] ?? ''}`, text: j.statusLabel })),
    j.status === 'draft' ? h('p', { class: 'note warn', text: `${data.agency} sent this back with questions. We’ll be in touch; change it and send it again when you’re ready.` }) : null,
    j.status === 'pending' ? h('p', { class: 'note', text: `${data.agency} is reviewing this vacancy. You can still change it until it’s published.` }) : null,
    h('div', { class: 'job-stats' },
      h('span', {}, h('b', { text: String(j.applications) }), ' applied'),
      ...st.filter(([s]) => s.key !== 'new' && s.key !== 'declined').map(([s, n]) => h('span', {}, h('b', { text: String(n) }), ` ${s.label.toLowerCase()}`))),
    h('div', { class: 'job-foot' },
      h('span', { class: 'fine', text: j.published ? `Published ${when(j.published)}${j.closing ? ` · closes ${when(j.closing)}` : ''}` : `Posted ${when(j.created)}` }),
      h('span', { class: 'btns' },
        ['open', 'paused', 'closed'].includes(j.status) ? h('a', { class: 'btn quiet small', href: '#candidates', onclick: () => { view.job = String(j.id) } }, 'Candidates') : null,
        j.slug && j.status === 'open' ? h('a', { class: 'btn quiet small', href: `/jobs#role/${j.slug}`, target: '_blank', rel: 'noopener' }, 'View advert') : null,
        mgr('postJobs') && j.editable ? h('a', { class: 'btn quiet small', href: `#jobs/${j.id}`, text: 'Edit' }) : null,
        mgr('postJobs') && j.status === 'open' ? h('button', { class: 'btn quiet small danger', type: 'button', text: 'Close', onclick: async (e) => {
          if (!confirm(`Close “${j.title}”? It comes off the website and no one else can apply.`)) return
          take(await busy(e.target, () => api(`/client/jobs/${j.id}/close`, { method: 'POST' })), 'Vacancy closed.')
        } }) : null)))
}

const WORK_MODES = ['On site', 'Hybrid', 'Remote']
const TYPES = ['Permanent', 'Fixed-term contract', 'Temporary', 'Part-time', 'Internship', 'Consultancy']

function jobEditor(j) {
  if (j === undefined || (j && !j.editable) || !mgr('postJobs')) {
    if (manager() && !can('postJobs')) return h('div', { class: 'stack-lg' }, pageHead('Post a vacancy', ''), locked('Posting vacancies'))
    return h('div', { class: 'stack-lg' }, pageHead('Vacancy', ''), empty('employer', 'This vacancy can’t be changed here', `Once published, ask ${data.agency} for any change.`, h('a', { class: 'btn quiet', href: '#jobs', text: 'Back to vacancies' })))
  }
  const v = j || {}
  const f = (name, label, attrs = {}, hint = '') => h('label', { class: attrs.wide ? 'span2' : null }, h('span', { class: 'lbl' }, label, hint ? h('small', { text: hint }) : null),
    attrs.rows ? h('textarea', { name, rows: attrs.rows, maxlength: attrs.max || 4000, placeholder: attrs.placeholder, required: attrs.required, value: attrs.value ?? v[attrs.key || name] ?? '' })
      : attrs.options ? h('select', { name }, h('option', { value: '', text: 'Choose…' }), ...attrs.options.map((o) => h('option', { value: o, text: o, selected: (v[attrs.key || name] || '') === o })))
      : h('input', { name, type: attrs.type || 'text', maxlength: attrs.max || 120, min: attrs.min, max: attrs.maxv, list: attrs.list, placeholder: attrs.placeholder, required: attrs.required, value: attrs.value ?? v[attrs.key || name] ?? '' }))
  const fields = h('datalist', { id: 'field-list' }, ...(data.fields || []).map((x) => h('option', { value: x })))
  const send = h('button', { class: 'btn primary', type: 'submit' }, j ? 'Save and send for review' : 'Send for review')
  const form = h('form', { class: 'editor' },
    h('section', { class: 'card' }, h('h2', { text: 'The basics' }),
      h('div', { class: 'grid2' },
        f('title', 'Job title', { required: true, wide: true, placeholder: 'e.g. Customer Success Lead' }),
        f('field', 'Field', { list: 'field-list', max: 80, placeholder: 'e.g. Finance' }), fields,
        f('location', 'Location', { placeholder: 'e.g. Nairobi' }),
        f('work_mode', 'Work mode', { options: WORK_MODES, key: 'workMode' }),
        f('employment_type', 'Type of employment', { options: TYPES, key: 'type' }),
        f('salary', 'Salary', { placeholder: 'e.g. KES 120,000 – 150,000 a month' }, 'optional, shown on the advert'),
        f('openings', 'Positions', { type: 'number', min: 1, maxv: 999, value: v.openings ?? 1 }),
        f('closing_date', 'Closing date', { type: 'date', key: 'closing' }, 'optional'))),
    h('section', { class: 'card' }, h('h2', { text: 'About the role' }),
      f('summary', 'Summary', { rows: 2, max: 400, placeholder: 'One or two sentences for the job list.' }),
      f('description', 'Description', { rows: 7, max: 8000, placeholder: 'What the job is, the team, why it matters.' })),
    h('section', { class: 'card' }, h('h2', { text: 'Details' }), h('p', { class: 'fine', text: 'One item per line.' }),
      h('div', { class: 'grid2' },
        f('responsibilities', 'Responsibilities', { rows: 6 }), f('qualifications', 'Qualifications', { rows: 6 }),
        f('skills', 'Skills', { rows: 5, max: 2000 }), f('benefits', 'Benefits', { rows: 5, max: 2000 }))),
    h('div', { class: 'editor-foot' },
      h('p', { class: 'fine' }, svg(ICON.shield, 16), ` ${data.agency} checks every vacancy before it goes live, and may contact you about it.`),
      h('span', { class: 'btns' }, h('a', { class: 'btn quiet', href: '#jobs', text: 'Cancel' }), send)))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!form.reportValidity()) return
    const body = Object.fromEntries(new FormData(form).entries())
    const r = await busy(send, () => api(j ? `/client/jobs/${j.id}` : '/client/jobs', { method: j ? 'PUT' : 'POST', body }))
    if (r) { history.replaceState(null, '', '#jobs'); take(r, j ? 'Saved. It’s with our team for review.' : `Thank you. “${body.title}” is with ${data.agency} for review.`) }
  })
  return h('div', { class: 'stack-lg' },
    h('a', { class: 'back-link', href: '#jobs' }, svg(ICON.back, 16), 'Vacancies'),
    pageHead(j ? `Edit: ${j.title}` : 'Post a vacancy', 'Tell candidates about the role. The more detail, the better the applications.'),
    form)
}

// ---------------- candidates ----------------

function candidates() {
  const jobsWith = data.jobs.filter((j) => data.candidates.some((c) => String(c.jobId) === String(j.id)))
  if (view.job && !jobsWith.some((j) => String(j.id) === view.job)) view.job = ''
  const q = view.q.trim().toLowerCase()
  const list = data.candidates.filter((c) => (!view.job || String(c.jobId) === view.job) && (!q || `${c.name} ${c.job} ${c.location} ${c.skills} ${c.education}`.toLowerCase().includes(q)))
  const search = h('input', { type: 'search', placeholder: 'Search candidates', 'aria-label': 'Search candidates', value: view.q })
  search.addEventListener('input', () => { view.q = search.value; const b = document.getElementById('cand-body'); if (b) b.replaceChildren(candBody()) })
  const jobSel = h('select', { 'aria-label': 'Vacancy', onchange: (e) => { view.job = e.target.value; render() } },
    h('option', { value: '', text: `All vacancies (${data.candidates.length})` }),
    ...jobsWith.map((j) => h('option', { value: String(j.id), selected: view.job === String(j.id), text: `${j.title} (${data.candidates.filter((c) => c.jobId === j.id).length})` })))
  const layout = h('div', { class: 'seg-ctl', role: 'group', 'aria-label': 'Layout' }, ...[['board', 'Board', 'board'], ['list', 'List', 'menu']].map(([k, l, ic]) =>
    h('button', { type: 'button', class: view.layout === k ? 'on' : null, 'aria-pressed': String(view.layout === k), onclick: () => { view.layout = k; localStorage.setItem('avg-board', k); render() } }, svg(ICON[ic], 16), l)))
  const candBody = () => {
    const q2 = view.q.trim().toLowerCase()
    const l2 = data.candidates.filter((c) => (!view.job || String(c.jobId) === view.job) && (!q2 || `${c.name} ${c.job} ${c.location} ${c.skills} ${c.education}`.toLowerCase().includes(q2)))
    return view.layout === 'list' ? candTable(l2) : board(l2)
  }
  return h('div', { class: 'stack-lg cand-page' },
    pageHead('Candidates', `${accessNote()}${mgr('pipeline') ? ' Drag a card, or use “Move to”, to change its stage.' : ''}`, can('export') && data.candidates.length ? h('button', { class: 'btn quiet', type: 'button', onclick: exportCsv }, svg(ICON.download, 16), 'Export') : null),
    h('div', { class: 'toolbar' }, h('span', { class: 'search' }, svg(ICON.search, 18), search), jobSel, layout),
    data.candidates.length ? h('div', { id: 'cand-body' }, view.layout === 'list' ? candTable(list) : board(list))
      : empty('people', 'No candidates yet', data.company.access === 'full' ? 'Applicants to your vacancies show here as soon as they apply.' : `Candidates show here once ${data.agency} shortlists them for you.`))
}

function board(list) {
  return h('div', { class: 'board', role: 'list' }, ...data.stages.map((s) => {
    const cards = list.filter((c) => c.stage === s.key)
    const col = h('section', { class: `col st-${s.key}`, role: 'listitem', 'aria-label': s.label },
      h('div', { class: 'col-h' }, h('span', { class: `dot st-${s.key}` }), h('b', { text: s.label }), h('span', { class: 'n', text: String(cards.length) })),
      h('div', { class: 'col-b' }, ...cards.map(candCard), cards.length ? null : h('p', { class: 'col-empty', text: mgr('pipeline') ? 'Drop a candidate here' : 'None' })))
    if (mgr('pipeline')) {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over') })
      col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('over') })
      col.addEventListener('drop', async (e) => {
        e.preventDefault(); col.classList.remove('over')
        const ref = e.dataTransfer.getData('text/plain')
        const c = data.candidates.find((x) => x.ref === ref)
        if (c && c.stage !== s.key) await moveTo(c, s.key)
      })
    }
    return col
  }))
}

function candCard(c) {
  const card = h('article', { class: 'cand-card', draggable: mgr('pipeline') ? 'true' : null, tabindex: '0', 'aria-label': `${c.name}, ${c.job}` },
    h('div', { class: 'cc-top' }, h('span', { class: 'avatar sm', text: initials(c.name) }), h('span', { class: 't' }, h('b', { text: c.name }), h('small', { text: c.job }))),
    h('div', { class: 'cc-meta' },
      c.rating ? stars(c.rating, 12) : null,
      c.interview ? h('span', { class: `pill ${c.interview.booked ? 'ok' : 'wait'} xs` }, svg(ICON.calendar, 12), `${day(c.interview.date)}`) : null,
      c.location ? h('span', { class: 'fine', text: c.location }) : null),
    h('div', { class: 'cc-foot' }, h('span', { class: 'fine', text: `${c.stage === 'new' ? 'Applied' : 'Updated'} ${ago(c.stageAt || c.shared || c.applied)}` }),
      mgr('pipeline') ? stageSelect(c, 'mini') : h('span', { class: 'pill muted xs', text: stageLabel(c.stage) })))
  card.addEventListener('click', (e) => { if (!e.target.closest('select')) go(`candidates/${c.ref}`) })
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === card) go(`candidates/${c.ref}`) })
  card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', c.ref); e.dataTransfer.effectAllowed = 'move'; card.classList.add('dragging') })
  card.addEventListener('dragend', () => card.classList.remove('dragging'))
  return card
}

function stageSelect(c, cls = '') {
  const sel = h('select', { class: `stage-sel ${cls}`, 'aria-label': `Move ${c.name} to`, disabled: !mgr('pipeline') },
    ...data.stages.map((s) => h('option', { value: s.key, selected: s.key === c.stage, text: cls === 'mini' ? (s.key === c.stage ? 'Move to…' : s.label) : s.label })))
  sel.addEventListener('click', (e) => e.stopPropagation())
  sel.addEventListener('change', async () => { await moveTo(c, sel.value) })
  return sel
}

async function moveTo(c, stage) {
  if (stage === 'declined' && !confirm(`Mark ${c.name} as not suitable?`)) { render(); return }
  const r = await busy(null, () => api(`/client/candidate/${c.ref}/stage`, { method: 'POST', body: { stage } }))
  if (r) take(r, `${c.name} moved to ${stageLabel(stage)}.`)
  else render()
}

function candTable(list) {
  if (!list.length) return empty('search', 'No candidates match', 'Try another vacancy or search.')
  return h('div', { class: 'card flush' }, h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
    h('thead', {}, h('tr', {}, ...['Candidate', 'Vacancy', 'Rating', 'Interview', 'Stage'].map((t) => h('th', { text: t })))),
    h('tbody', {}, ...list.map((c) => h('tr', { onclick: (e) => { if (!e.target.closest('select')) go(`candidates/${c.ref}`) } },
      h('td', {}, h('span', { class: 'who-cell' }, h('span', { class: 'avatar sm', text: initials(c.name) }), h('span', {}, h('a', { href: `#candidates/${c.ref}`, text: c.name }), h('small', { class: 'fine', text: [c.location, c.experience].filter(Boolean).join(' · ') })))),
      h('td', { 'data-l': 'Vacancy', text: c.job }),
      h('td', { 'data-l': 'Rating' }, c.rating ? stars(c.rating, 13) : h('span', { class: 'fine', text: '–' })),
      h('td', { 'data-l': 'Interview', text: c.interview ? `${day(c.interview.date)} ${c.interview.time}${c.interview.booked ? '' : ' (offered)'}` : '–' }),
      h('td', { 'data-l': 'Stage' }, mgr('pipeline') ? stageSelect(c) : h('span', { class: 'pill muted', text: stageLabel(c.stage) }))))))))
}

async function openCandidate(ref) {
  const c = data.candidates.find((x) => x.ref === ref)
  if (!c) { flash('That candidate isn’t available.', true); history.replaceState(null, '', '#candidates'); return }
  const p = panel(c.name, h('p', { class: 'muted', text: 'Loading…' }), { onClose: () => { if (route().arg) history.replaceState(null, '', '#candidates') }, wide: true })
  let d
  try { d = await api(`/client/candidate/${encodeURIComponent(ref)}`) } catch (e) { p.setBody(h('p', { class: 'msg err', text: e.message })); return }
  p.setBody(candidateDetail(d, p))
}

function candidateDetail(d, p) {
  const c = d.candidate
  const facts = [['Based in', c.location], ['Experience', c.experience], ['Education', c.education], ['Notice period', c.notice], ['Salary expectation', c.salary], ['Skills', c.skills]].filter(([, v]) => v)
  const sec = (title, ...kids) => h('section', { class: 'p-sec' }, h('h3', { text: title }), ...kids)
  return h('div', { class: 'cand-detail' },
    h('div', { class: 'cd-head' },
      h('span', { class: 'avatar lg', text: initials(c.name) }),
      h('div', {}, h('p', { class: 'cd-job', text: c.job }), h('p', { class: 'fine', text: `Applied ${when(c.applied)}${c.shared ? ` · shortlisted ${when(c.shared)}` : ''}` }), c.rating ? stars(c.rating) : null),
      mgr('pipeline') ? h('label', { class: 'cd-stage' }, h('span', { class: 'lbl', text: 'Stage' }), stageSelect(c)) : h('span', { class: 'pill', text: stageLabel(c.stage) })),
    c.email || c.phone || c.cv ? h('div', { class: 'cd-contact' },
      c.email ? h('a', { class: 'btn quiet small', href: `mailto:${c.email}` }, svg(ICON.mail, 16), c.email) : null,
      c.phone ? h('a', { class: 'btn quiet small', href: `tel:${c.phone.replace(/\s/g, '')}` }, svg(ICON.phone, 16), c.phone) : null,
      c.cv ? h('a', { class: 'btn quiet small', href: `/api/p/client/cv/${c.ref}` }, svg(ICON.download, 16), 'Download CV') : null) : null,
    c.summary ? sec('Summary', h('p', { class: 'pre', text: c.summary })) : null,
    facts.length ? sec('Profile', h('dl', { class: 'facts' }, ...facts.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { class: 'pre', text: v })]))) : null,
    d.answers?.length ? sec('Application answers', h('dl', { class: 'facts' }, ...d.answers.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { class: 'pre', text: String(v) })]))) : null,
    d.message ? sec('Cover letter', h('p', { class: 'pre', text: d.message })) : null,
    sec('Interview', interviewBox(c, d)),
    manager() ? sec('Message', can('messages') ? messageBox(c) : locked('Messaging candidates')) : null,
    sec(`Notes and ratings${d.notes.length ? ` (${d.notes.length})` : ''}`, notesBox(c, d)))
}

function notesBox(c, d) {
  const list = d.notes.length ? h('ul', { class: 'notes' }, ...d.notes.map((n) => h('li', {},
    h('div', { class: 'n-h' }, h('span', { class: 'avatar xs', text: initials(n.author) }), h('b', { text: n.author }), n.rating ? stars(n.rating, 12) : null, h('small', { class: 'fine', text: ago(n.at) })),
    n.note ? h('p', { class: 'pre', text: n.note }) : null)))
    : h('p', { class: 'fine', text: 'No notes yet. Only your company sees these, and our recruiters.' })
  if (!can('notes')) return h('div', { class: 'stack' }, list, manager() ? locked('Notes and ratings') : null)
  if (!manager()) return list
  const pick = starPicker('Your rating')
  const note = h('textarea', { rows: 3, maxlength: 2000, placeholder: `What did you think of ${c.name.split(/\s+/)[0]}?`, 'aria-label': 'Note' })
  const save = h('button', { class: 'btn primary small', type: 'submit', text: 'Add note' })
  const form = h('form', { class: 'note-form' }, note, h('div', { class: 'nf-foot' }, h('span', { class: 'fine' }, 'Rating ', pick.el), save))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const r = await busy(save, () => api(`/client/candidate/${c.ref}/note`, { method: 'POST', body: { note: note.value, rating: pick.value || null } }))
    if (r) { const keep = data.demo; data = r; data.demo = keep; openCandidate(c.ref); flash('Note added.') }
  })
  return h('div', { class: 'stack' }, form, list)
}

function interviewBox(c, d) {
  const slots = d.slots || []
  const booked = slots.find((s) => s.booked)
  const offered = slots.filter((s) => !s.booked && s.date >= today())
  const info = booked
    ? h('div', { class: 'iv-booked' }, h('span', { class: 'pill ok' }, svg(ICON.check, 13), 'Booked'),
      h('b', { text: `${day(booked.date)} at ${booked.time}` }), h('span', { class: 'fine', text: [FORMAT[booked.format], `${booked.minutes} min`, booked.location].filter(Boolean).join(' · ') }),
      booked.link ? h('a', { class: 'btn quiet small', href: booked.link, target: '_blank', rel: 'noopener' }, svg(ICON.video, 16), 'Join link') : null)
    : offered.length ? h('div', {}, h('p', { class: 'fine', text: `Offered ${offered.length} time${offered.length === 1 ? '' : 's'}. ${c.name.split(/\s+/)[0]} hasn’t picked one yet:` }),
      h('ul', { class: 'chips' }, ...offered.map((s) => h('li', { class: 'chip', text: `${day(s.date)} ${s.time}` }))))
    : h('p', { class: 'fine', text: 'No interview yet.' })
  if (!manager() || booked || ['hired', 'declined'].includes(c.stage)) return info
  if (!can('interviews')) return h('div', { class: 'stack' }, info, locked('Proposing interview times'))
  const open = h('button', { class: 'btn quiet small', type: 'button' }, svg(ICON.calendar, 16), offered.length ? 'Offer more times' : 'Propose interview times')
  const box = h('div', { class: 'stack' }, info, open)
  open.addEventListener('click', () => box.replaceChildren(info, interviewForm(c)))
  return box
}

function interviewForm(c) {
  const rows = h('div', { class: 'times' })
  const addRow = () => {
    const tomorrow = new Date(Date.now() + 86400e3).toISOString().slice(0, 10)
    const row = h('div', { class: 'time-row' },
      h('input', { type: 'date', min: tomorrow, value: '', required: true, 'aria-label': 'Date' }),
      h('input', { type: 'time', step: 900, value: '10:00', required: true, 'aria-label': 'Time' }),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove this time', onclick: () => { if (rows.children.length > 1) row.remove() } }, svg(ICON.close, 16)))
    rows.append(row)
  }
  addRow(); addRow()
  const format = h('select', { name: 'format' }, ...Object.entries(FORMAT).map(([k, l]) => h('option', { value: k, text: l })))
  const minutes = h('select', { name: 'minutes' }, ...[30, 45, 60, 90].map((m) => h('option', { value: m, selected: m === 45, text: `${m} minutes` })))
  const link = h('input', { type: 'url', placeholder: 'https://meet.google.com/…', maxlength: 500 })
  const where = h('input', { type: 'text', placeholder: 'Office address', maxlength: 200 })
  const linkL = h('label', {}, h('span', { class: 'lbl', text: 'Meeting link' }), link)
  const whereL = h('label', { hidden: true }, h('span', { class: 'lbl', text: 'Where' }), where)
  format.addEventListener('change', () => { linkL.hidden = format.value !== 'virtual'; whereL.hidden = format.value !== 'physical' })
  const msg = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'Anything they should know (optional)' })
  const send = h('button', { class: 'btn primary', type: 'submit', text: 'Send the invitation' })
  const form = h('form', { class: 'iv-form stack' },
    h('p', { class: 'fine', text: `${c.name.split(/\s+/)[0]} gets an email and picks one of these times in their account. We see the booking too.` }),
    h('div', { class: 'grid2' }, h('label', {}, h('span', { class: 'lbl', text: 'How' }), format), h('label', {}, h('span', { class: 'lbl', text: 'Length' }), minutes), linkL, whereL),
    h('div', {}, h('span', { class: 'lbl', text: 'Times to offer' }), rows, h('button', { class: 'link', type: 'button', onclick: addRow }, '+ Add another time')),
    msg, h('div', { class: 'btns' }, send))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!form.reportValidity()) return
    const times = [...rows.children].map((r) => ({ date: r.children[0].value, time: r.children[1].value }))
    const r = await busy(send, () => api(`/client/candidate/${c.ref}/interview`, { method: 'POST', body: { times, format: format.value, minutes: Number(minutes.value), link: link.value, location: where.value, message: msg.value } }))
    if (r) { const keep = data.demo; data = r; data.demo = keep; openCandidate(c.ref); flash(`Invitation sent to ${c.name}.`) }
  })
  return form
}

// ---------------- interviews ----------------

function interviews() {
  const up = data.interviews.filter((i) => i.date >= today())
  const past = data.interviews.filter((i) => i.date < today() && i.booked).reverse()
  const byDay = (list) => {
    const days = [...new Set(list.map((i) => i.date))]
    return days.map((d) => h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: day(d) }), h('span', { class: 'fine', text: ago(d) })),
      h('ul', { class: 'agenda' }, ...list.filter((i) => i.date === d).map(agendaItem))))
  }
  return h('div', { class: 'stack-lg' },
    pageHead('Interviews', 'Times you’ve offered, and the ones candidates have booked.'),
    up.length ? h('div', { class: 'stack' }, ...byDay(up)) : empty('calendar', 'Nothing coming up', 'Open a candidate and choose “Propose interview times”. They pick a time that suits them.', h('a', { class: 'btn quiet', href: '#candidates', text: 'Go to candidates' })),
    past.length ? h('details', { class: 'card past' }, h('summary', { text: `Past interviews (${past.length})` }), h('ul', { class: 'agenda' }, ...past.map(agendaItem))) : null)
}

// ---------------- team ----------------

function team() {
  const row = (t) => h('li', { class: 'member' },
    h('span', { class: 'avatar', text: initials(t.name || t.email) }),
    h('span', { class: 't' }, h('b', {}, t.name || t.email, t.me ? h('span', { class: 'fine', text: ' (you)' }) : null),
      h('small', { text: [t.email, t.status === 'disabled' ? 'paused' : t.lastSeen ? `last active ${ago(t.lastSeen)}` : 'hasn’t signed in yet'].join(' · ') })),
    manager() && !t.me ? h('span', { class: 'm-acts' },
      h('select', { 'aria-label': `${t.name || t.email}'s role`, onchange: async (e) => take(await busy(null, () => api(`/client/team/${t.id}`, { method: 'PATCH', body: { role: e.target.value, status: t.status } })), 'Role changed.') },
        h('option', { value: 'manager', selected: t.role === 'manager', text: 'Manager' }), h('option', { value: 'viewer', selected: t.role === 'viewer', text: 'Viewer' })),
      h('button', { class: 'btn quiet small', type: 'button', text: t.status === 'disabled' ? 'Restore' : 'Pause', onclick: async (e) => take(await busy(e.target, () => api(`/client/team/${t.id}`, { method: 'PATCH', body: { role: t.role, status: t.status === 'disabled' ? 'active' : 'disabled' } }))) }),
      h('button', { class: 'btn quiet small danger', type: 'button', text: 'Remove', onclick: async (e) => {
        if (!confirm(`Remove ${t.name || t.email} from your hiring portal?`)) return
        take(await busy(e.target, () => api(`/client/team/${t.id}`, { method: 'DELETE' })), 'Removed.')
      } }))
      : h('span', { class: `pill ${t.role === 'manager' ? '' : 'muted'}`, text: t.role === 'manager' ? 'Manager' : 'Viewer' }))
  let invite = null
  if (mgr('team')) {
    const send = h('button', { class: 'btn primary', type: 'submit', text: 'Send invitation' })
    invite = h('form', { class: 'invite grid3' },
      h('label', {}, h('span', { class: 'lbl', text: 'Name' }), h('input', { name: 'name', required: true, maxlength: 120, autocomplete: 'off' })),
      h('label', {}, h('span', { class: 'lbl', text: 'Work email' }), h('input', { name: 'email', type: 'email', required: true, maxlength: 254, autocomplete: 'off' })),
      h('label', {}, h('span', { class: 'lbl', text: 'Role' }), h('select', { name: 'role' }, h('option', { value: 'manager', text: 'Manager' }), h('option', { value: 'viewer', text: 'Viewer' }))),
      send)
    invite.addEventListener('submit', async (e) => {
      e.preventDefault()
      if (!invite.reportValidity()) return
      const body = Object.fromEntries(new FormData(invite).entries())
      take(await busy(send, () => api('/client/team', { method: 'POST', body })), `Invitation sent to ${body.email}.`)
    })
  }
  return h('div', { class: 'stack-lg' },
    pageHead('Team', `People at ${data.company.name} who can use this portal. Your plan includes ${data.plan.seats} ${data.plan.seats === 1 ? 'place' : 'places'}; ${data.team.filter((t) => t.status === 'active').length} in use.`),
    h('section', { class: 'card' }, h('ul', { class: 'members' }, ...data.team.map(row))),
    invite ? h('section', { class: 'card' }, h('h2', { text: 'Invite a colleague' }), invite) : manager() && !can('team') ? locked('Inviting colleagues') : null,
    h('section', { class: 'card roles-info' }, h('h2', { text: 'Roles' }),
      h('dl', { class: 'facts' },
        h('dt', { text: 'Manager' }), h('dd', { text: 'Moves candidates, adds notes and ratings, proposes interviews, posts and closes vacancies, and invites colleagues.' }),
        h('dt', { text: 'Viewer' }), h('dd', { text: 'Sees vacancies, candidates and interviews, without changing anything.' }))))
}

// ---------------- account ----------------

function account() {
  return h('div', { class: 'stack-lg' },
    pageHead('Account', ''),
    h('div', { class: 'dash-grid' },
      h('section', { class: 'card' }, h('h2', { text: 'You' }),
        h('div', { class: 'me-card' }, h('span', { class: 'avatar lg', text: initials(data.me.name || data.me.email) }),
          h('span', {}, h('b', { text: data.me.name || data.me.email }), h('small', { class: 'fine', text: `${data.me.email} · ${data.company.name} · ${data.me.role === 'manager' ? 'Manager' : 'Viewer'}` }))),
        h('div', { class: 'btns' }, profileSwitch('btn quiet small'), h('button', { class: 'btn quiet small', type: 'button', text: 'Sign out', onclick: signOut }))),
      h('section', { class: 'card' }, h('h2', { text: 'What you see' }), h('p', { text: accessNote() }),
        h('p', { class: 'fine' }, data.company.access === 'full'
          ? 'Contact details and CVs are personal data: use them only for this recruitment, and don’t share them outside your hiring team.'
          : `Contact details stay with ${data.agency} unless we share a CV with you. Ask us if you’d like to see every applicant.`),
        h('p', { class: 'fine' }, 'Questions: ', h('a', { href: `mailto:${data.contactEmail}`, text: data.contactEmail })))),
    planCard(),
    passwordCard(data.password, data.me.email, '/client/password', (r) => take(r, 'Saved.')))
}

const FEATURE_NAMES = {
  postJobs: 'Post vacancies', pipeline: 'Pipeline board', notes: 'Notes and ratings', interviews: 'Propose interview times', messages: 'Message candidates',
  cvDownload: 'Download CVs', fullAccess: 'See every applicant', reports: 'Hiring reports', export: 'Export to a spreadsheet', team: 'Invite colleagues',
}
function planCard() {
  const p = data.plan
  return h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: 'Your plan' }), h('span', { class: `pill ${p.expired ? 'bad' : 'ok'}`, text: p.expired ? `${p.name}: ended` : p.name })),
    h('p', { class: 'fine', text: p.expired ? `Ended ${when(p.until)}. You have ${p.free} until it’s renewed.` : p.until ? `Paid until ${when(p.until)}.` : `Up to ${p.seats} ${p.seats === 1 ? 'person' : 'people'}.` }),
    h('ul', { class: 'plan-list' }, ...Object.entries(FEATURE_NAMES).map(([k, l]) => h('li', { class: p.features[k] ? 'on' : 'off' }, svg(p.features[k] ? ICON.check : ICON.lock, 15), l))),
    h('p', { class: 'fine' }, 'To change your plan, write to ', h('a', { href: `mailto:${data.contactEmail}?subject=${encodeURIComponent(`${data.company.name}: our hiring plan`)}`, text: data.contactEmail }), '.'))
}

function messageBox(c) {
  const text = h('textarea', { rows: 4, maxlength: 5000, placeholder: `Write to ${c.name.split(/\s+/)[0]}…`, 'aria-label': 'Message' })
  const send = h('button', { class: 'btn primary small', type: 'submit', text: 'Send email' })
  const form = h('form', { class: 'note-form' }, text, h('div', { class: 'nf-foot' }, h('span', { class: 'fine', text: `Sent from ${data.agency}’s address, signed with your name. Replies come to our team, who pass them on.` }), send))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const r = await busy(send, () => api(`/client/candidate/${c.ref}/message`, { method: 'POST', body: { body: text.value } }))
    if (r) { text.value = ''; flash(`Your message to ${c.name} is on its way.`) }
  })
  return form
}

// ---------------- reports and export ----------------

function reports() {
  if (!can('reports')) return h('div', { class: 'stack-lg' }, pageHead('Reports', ''), locked('Hiring reports'))
  const c = data.candidates
  const days = (a, b) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 864e5))
  const hired = c.filter((x) => x.stage === 'hired' && x.stageAt)
  const avgHire = hired.length ? Math.round(hired.reduce((n, x) => n + days(x.applied, x.stageAt), 0) / hired.length) : null
  const interviewed = c.filter((x) => ['interview', 'offer', 'hired'].includes(x.stage)).length
  const offers = c.filter((x) => ['offer', 'hired'].includes(x.stage)).length
  // Applications a week, last 8 weeks.
  const weeks = [...Array(8)].map((_, i) => { const end = Date.now() - i * 7 * 864e5; return { end, n: c.filter((x) => { const t = Date.parse(x.applied); return t <= end && t > end - 7 * 864e5 }).length } }).reverse()
  const max = Math.max(1, ...weeks.map((w) => w.n))
  const rows = data.jobs.filter((j) => j.status !== 'pending' && j.status !== 'draft')
  return h('div', { class: 'stack-lg' },
    pageHead('Reports', 'How hiring is going across your vacancies.', can('export') && c.length ? h('button', { class: 'btn quiet', type: 'button', onclick: exportCsv }, svg(ICON.download, 16), 'Export candidates') : null),
    h('div', { class: 'kpis' },
      kpi(data.jobs.reduce((n, j) => n + j.applications, 0), 'Applications', { icon: 'file' }),
      kpi(interviewed, 'Reached interview', { icon: 'calendar' }),
      kpi(offers, 'Offers made', { icon: 'spark' }),
      kpi(avgHire === null ? '–' : `${avgHire} d`, 'Average time to hire', { icon: 'clock', note: hired.length ? `from ${hired.length} hire${hired.length === 1 ? '' : 's'}` : 'no hires yet' })),
    h('section', { class: 'card' }, h('h2', { text: 'Candidates a week' }), h('p', { class: 'fine', text: data.company.access === 'full' ? 'Applications received, last 8 weeks.' : 'Candidates shortlisted for you, by application date, last 8 weeks.' }),
      h('div', { class: 'bars', role: 'img', 'aria-label': weeks.map((w) => `${day(new Date(w.end).toISOString())}: ${w.n}`).join(', ') },
        ...weeks.map((w) => h('div', { class: 'bar' }, h('span', { class: 'v', text: String(w.n) }), h('span', { class: 'b', style: `height:${Math.max(3, (w.n / max) * 100)}%` }), h('small', { text: new Date(w.end).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }))))),
    h('section', { class: 'card flush' }, h('div', { class: 'card-h pad-h' }, h('h2', { text: 'By vacancy' })), h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Vacancy' }), h('th', { text: 'Applied' }), ...data.stages.filter((s) => s.key !== 'new').map((s) => h('th', { text: s.label })))),
      h('tbody', {}, ...rows.map((j) => h('tr', { onclick: () => { view.job = String(j.id); go('candidates') } },
        h('td', {}, h('b', { text: j.title }), h('small', { class: 'fine', text: ` ${j.statusLabel}` })), h('td', { 'data-l': 'Applied', text: String(j.applications) }),
        ...data.stages.filter((s) => s.key !== 'new').map((s) => h('td', { 'data-l': s.label, text: String(j.byStage[s.key] || 0) })))))))))
}

function exportCsv() {
  const cols = [['Reference', 'ref'], ['Name', 'name'], ['Vacancy', 'job'], ['Stage', (c) => stageLabel(c.stage)], ['Rating', 'rating'], ['Applied', (c) => (c.applied || '').slice(0, 10)],
    ['Location', 'location'], ['Experience', 'experience'], ['Education', 'education'], ['Skills', 'skills'], ['Email', 'email'], ['Phone', 'phone'],
    ['Interview', (c) => (c.interview ? `${c.interview.date} ${c.interview.time}${c.interview.booked ? '' : ' (offered)'}` : '')]]
  const cell = (v) => { const t = String(v ?? ''); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : t }
  const list = data.candidates.filter((c) => !view.job || String(c.jobId) === view.job)
  const csv = [cols.map((x) => x[0]).join(','), ...list.map((c) => cols.map(([, k]) => cell(typeof k === 'function' ? k(c) : c[k])).join(','))].join('\r\n')
  const a = h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })), download: `${data.company.name} candidates ${new Date().toISOString().slice(0, 10)}.csv` })
  document.body.append(a); a.click(); a.remove()
}

// ---------------- new employers: sign-up steps ----------------

const PENDING_SIDE = {
  eyebrow: 'Employer sign-up', headline: 'Almost there.',
  lead: 'Tell us about your company. We check every new employer account by hand, so only the right people see your candidates.',
  points: ['Usually ready within one working day', 'We email you as soon as it is', 'No cost to sign up'],
}

function drawPending() {
  const review = data.stage === 'review' && !editing
  const stepper = h('ol', { class: 'stepper' },
    ...[['Email confirmed', 'done'], ['Company details', review ? 'done' : 'now'], ['Our approval', review ? 'now' : '']].map(([t, st], i) =>
      h('li', { class: st || null, 'aria-current': st === 'now' ? 'step' : null }, h('span', { class: 'dot' }, st === 'done' ? svg(ICON.check, 13) : String(i + 1)), h('span', { text: t }))))
  const card = h('section', { class: 'card signin' }, stepper, ...(review ? reviewView() : detailsForm()), profileSwitch('quiet wide'))
  app.replaceChildren(authShell(PENDING_SIDE, card, { back: false }))
}

function detailsForm() {
  const d = data.signup
  const f = (name, label, attrs = {}) => h('label', {}, label, h(attrs.rows ? 'textarea' : 'input', { name, value: attrs.value ?? d[name] ?? '', maxlength: attrs.max || 120, ...attrs }))
  const size = h('select', { name: 'size' }, h('option', { value: '', text: 'Choose…' }), ...data.sizes.map((x) => h('option', { value: x, text: `${x} people`, selected: d.size === x })))
  const send = h('button', { class: 'primary wide', type: 'submit', text: data.stage === 'review' ? 'Save changes' : 'Send for approval' })
  const form = h('form', { class: 'stack' },
    h('div', { class: 'grid2' }, f('name', 'Your full name', { required: true, autocomplete: 'name', value: data.me.name || '' }), f('jobTitle', 'Your job title', { autocomplete: 'organization-title', max: 80 })),
    f('company', 'Company name', { required: true, autocomplete: 'organization', max: 160 }),
    h('div', { class: 'grid2' }, f('phone', 'Phone number', { required: true, type: 'tel', autocomplete: 'tel', max: 40 }), f('website', 'Company website', { placeholder: 'company.com', max: 200, autocomplete: 'url' })),
    h('label', {}, 'Company size', size),
    f('needs', 'What are you hiring for? (optional)', { rows: 3, max: 2000, placeholder: 'e.g. 3 customer service agents in Nairobi, from March' }),
    send,
    data.stage === 'review' ? h('button', { class: 'quiet wide', type: 'button', text: 'Cancel', onclick: () => { editing = false; drawPending() } }) : null)
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!form.reportValidity()) return
    const r = await busy(send, () => api('/client/signup', { method: 'POST', body: Object.fromEntries(new FormData(form).entries()) }))
    if (r) { data = r; editing = false; drawPending(); flash(r.stage === 'review' ? 'Thank you. Your details are with our team.' : 'Saved.') }
  })
  return [h('div', { class: 'signin-head' }, h('h1', { text: 'About your company' }), h('p', { class: 'muted signin-sub' }, 'Signed in as ', h('b', { text: data.me.email }), '.')), form,
    h('p', { class: 'fine signin-note' }, 'Not you? ', h('button', { class: 'link', type: 'button', text: 'Sign out', onclick: signOut }), '.')]
}

function reviewView() {
  const d = data.signup
  const rows = [['Company', d.company], ['You', [data.me.name, d.jobTitle].filter(Boolean).join(', ')], ['Phone', d.phone], ['Website', d.website], ['Size', d.size && `${d.size} people`], ['Hiring for', d.needs]].filter(([, v]) => v)
  return [
    h('div', { class: 'mail-icon' }, svg(ICON.clock, 28)),
    h('div', { class: 'signin-head' }, h('h1', { text: 'Thanks, we’re checking your details' }),
      h('p', { class: 'muted signin-sub' }, 'We’ll email ', h('b', { text: data.me.email }), ' as soon as your client portal is ready, usually within one working day.')),
    h('dl', { class: 'summary' }, ...rows.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { class: 'pre', text: v })])),
    h('div', { class: 'btns' }, h('button', { class: 'quiet', type: 'button', text: 'Edit details', onclick: () => { editing = true; drawPending() } }), h('button', { class: 'quiet', type: 'button', text: 'Sign out', onclick: signOut })),
    h('p', { class: 'fine signin-note' }, 'Questions in the meantime? Write to ', h('a', { href: `mailto:${data.contactEmail}`, text: data.contactEmail }), '.'),
  ]
}

window.addEventListener('hashchange', () => { if (data && !data.pending) render() })
start()
