// The employer portal: /client. For people at a client company.
//  - Overview: figures, the pipeline, what's coming up, active vacancies, the hiring lifecycle.
//  - Vacancies: follow them, post a new one (our team reviews it before it goes live), close one.
//  - Candidates: a workspace built for many applicants a vacancy. Lists are filtered, counted and
//    paged on the server; stage tabs, search, sort, bulk "Move to", a list or a board (each column
//    loads more as needed), each candidate's profile, notes and ratings, and interview times.
//  - Interviews, Reports, Team (invite colleagues as managers or viewers), Plan, Account.
// What each company can do is set by our team: its plan (a standard subscription, or a custom
// agreement with tools switched on or off), and which applicants it sees (shortlisted, or all).
// New employers sign up here too: they send their company details, then wait for the team to
// link their account to a company (until then they see only the sign-up steps).
import {
  afterSignIn, ago, api, appShell, applyDisplay, ask, authShell, avatar, busy, choice, closePanel, day, demoBanner, displayCard, empty, flash, h, ICON, initials, loadFailed,
  kpi, me as meNow, pageHead, panel, part, photoPicker, profileSwitch, saveDisplay, securityCards, setCard, setRow, settingsLayout, signInPage, signOut, starPicker, stars, svg, toggle, when,
} from './portal-kit.js'
import { openQuickPost, openSheetImport, postJob } from './job-posting.js'
import { calendarLinks, calendarSync, openPlanner, reportSchedule } from './scheduling.js'
import { previewSections } from './settings-preview.js'
import { stageMover } from './stage-move.js'

const app = document.getElementById('app')
let data = null
let editing = false
/** While waiting for approval: whether the first-vacancy form is open. */
let firstOpen = false
/** Pages our team switched off or renamed for this company (Admin → Portals → Portal pages). */
let pageCfg = { hidden: [], labels: {} }
const PAGES = ['dashboard', 'jobs', 'candidates', 'interviews', 'reports', 'team', 'plan', 'settings']
const SIZES = [25, 50, 100]
/** The candidates workspace: what's shown, and the last answer from the server. */
const view = {
  job: '', jobStatus: 'all', stage: '', q: '', sort: 'recent', layout: localStorage.getItem('avg-board') || 'list', offset: 0, size: Number(localStorage.getItem('avg-size')) || 25,
  sel: new Set(), list: null, listKey: '', board: null, more: {},
}

/** #page, #page/arg, #page?query, e.g. #jobs/new, #jobs/12, #candidates/AVG-1234, #candidates?job=3&stage=new */
const route = () => {
  const [path, query = ''] = location.hash.slice(1).split('?')
  const [p0, ...rest] = path.split('/')
  const page = p0 === 'account' ? 'settings' : p0
  return { page: PAGES.includes(page) ? page : 'dashboard', arg: decodeURIComponent(rest.join('/')), query: new URLSearchParams(query) }
}
const go = (hash) => { if (location.hash !== `#${hash}`) location.hash = hash; else render() }
const manager = () => data.me.role === 'manager'
/** Whether the company's plan includes a tool, and whether this person may use it. */
const can = (f) => !!data.plan?.features?.[f]
const mgr = (f) => manager() && can(f)
const planName = () => (data.plan?.expired ? data.plan.free : data.plan?.name) || 'current'
const mailUs = (subject) => `mailto:${data.contactEmail}?subject=${encodeURIComponent(`${data.company.name}: ${subject}`)}`
const locked = (what) => h('p', { class: 'locked' }, svg(ICON.lock, 15), `${what}: not included in your ${planName()} plan. `,
  h('a', { href: '#plan', text: 'See plans' }), ' or ', h('a', { href: mailUs('adding to our hiring plan'), text: 'ask us to add it' }), '.')
const stageLabel = (k) => data.stages.find((s) => s.key === k)?.label ?? k
const FORMAT = { virtual: 'Video call', phone: 'Phone call', physical: 'In person' }
const n0 = (n) => Number(n || 0).toLocaleString('en-GB')
const plural = (n, one, many = `${one}s`) => `${n0(n)} ${n === 1 ? one : many}`

async function start() {
  try {
    const me = await meNow()
    if (me.kind !== 'client') { const e = new Error('Please sign in.'); e.signedOut = true; throw e }
    if (me.pages) pageCfg = me.pages
    data = await api('/client')
    if (!data.pending) startPrefs()
    data.pending ? drawPending() : render()
  } catch (e) {
    if (e.signedOut) app.replaceChildren(signInPage('client', afterSignIn('client', start)))
    else app.replaceChildren(loadFailed(e, start))
  }
}

/** The person's saved display choices (Settings → Display) win over this device's last ones. */
function startPrefs() {
  const d = data.me.display || {}
  applyDisplay({ density: d.density, side: d.side, confirm: d.confirm })
  if (!localStorage.getItem('avg-board') && d.layout) view.layout = d.layout
  if (!localStorage.getItem('avg-size') && d.size) view.size = d.size
}

/** Saves the server's answer and draws again (lists are fetched again, as figures may have moved). */
const take = (r, msg) => {
  if (r && r.ok) { const keep = data.demo; data = r; data.demo = keep; view.listKey = ''; render(); if (msg) flash(msg) }
  return r
}

const planBadge = () => {
  const p = data.plan
  return h('a', { class: `plan-pill${p.expired ? ' bad' : p.custom ? ' custom' : ''}`, href: '#plan', title: 'Your plan' },
    svg(p.expired ? ICON.lock : ICON.shield, 14), p.expired ? `${p.name} ended` : p.custom ? `${p.name} · custom agreement` : `${p.name} plan`)
}

function render() {
  if (!data || data.pending) return
  const { page, arg, query } = route()
  if (page === 'candidates' && !arg) readQuery(query)
  const upcoming = data.interviews.filter((i) => i.date >= today()).length
  const offers = (data.counts.byStage.offer || 0)
  // The sidebar mirrors the hiring process; tools outside the plan show a lock.
  const navKey = page === 'candidates' && !arg ? ({ shortlisted: 'shortlist', offer: 'offers', hired: 'offers', new: data.company.access === 'full' ? 'screening' : 'candidates' }[view.stage] || 'candidates') : page
  const allNav = [
    { key: 'dashboard', label: 'Recruitment overview', short: 'Overview', icon: 'grid', primary: true },
    { key: 'jobs', label: 'Vacancies', icon: 'employer', primary: true, section: 'Recruitment', badge: data.jobs.filter((j) => ['pending', 'draft'].includes(j.status)).length || null },
    { key: 'candidates', href: '#candidates', label: 'All candidates', short: 'Candidates', icon: 'people', primary: true, section: 'Recruitment' },
    ...(data.company.access === 'full' ? [{ key: 'screening', href: '#candidates?stage=new', label: 'Screening', icon: 'search', section: 'Recruitment', badge: data.counts.byStage.new || null }] : []),
    { key: 'shortlist', href: '#candidates?stage=shortlisted', label: 'Shortlisted', icon: 'star', section: 'Recruitment', badge: data.counts.unreviewed || null },
    { key: 'interviews', label: 'Interviews', icon: 'calendar', primary: true, section: 'Recruitment', badge: upcoming || null, locked: !can('interviews') },
    { key: 'offers', href: '#candidates?stage=offer', label: 'Offers & hires', icon: 'check', section: 'Recruitment', badge: offers || null },
    { key: 'reports', label: 'Reports', icon: 'spark', section: 'Insights', locked: !can('reports') },
    { key: 'team', label: 'Team', icon: 'user', section: 'Company', locked: !can('team') },
    { key: 'plan', label: 'Plan & subscription', short: 'Plan', icon: 'shield', section: 'Company' },
    { key: 'settings', label: 'Settings', icon: 'gear', section: 'Company' },
  ]
  // Pages switched off by our team are left out (and lead back to the overview); renamed ones get their new name.
  const nav = allNav.filter((n) => !pageCfg.hidden.includes(n.key)).map((n) => pageCfg.labels[n.key] ? { ...n, label: pageCfg.labels[n.key], short: pageCfg.labels[n.key] } : n)
  if (pageCfg.hidden.includes(navKey) || (page !== 'dashboard' && pageCfg.hidden.includes(page))) { go('dashboard'); return }
  const main = page === 'jobs' ? jobs()
    : page === 'candidates' ? candidates() : page === 'interviews' ? interviews() : page === 'reports' ? reports() : page === 'team' ? team()
    : page === 'plan' ? planPage(arg) : page === 'settings' ? settingsPage(arg) : dashboard()
  const here = nav.find((n) => n.key === navKey)
  app.replaceChildren(appShell({
    title: data.company.name, sub: `Hiring with ${data.agency}`, nav, current: navKey,
    user: { name: data.me.name, email: data.me.email, photo: data.me.photo, line: data.me.title || (data.me.role === 'manager' ? 'Hiring manager' : 'Viewer') }, logo: data.company.logo,
    top: {
      crumb: [{ label: 'Hiring portal', href: '#dashboard' }, { label: here?.label ?? 'Overview' }],
      badge: planBadge(),
      search: { placeholder: 'Search candidates, skills, references…', value: page === 'candidates' ? view.q : '', onSearch: (q) => go(`candidates${qs({ q, job: view.job })}`) },
      actions: [mgr('postJobs') ? h('a', { class: 'icon-btn round', href: '#jobs/new', title: 'Post a vacancy', 'aria-label': 'Post a vacancy' }, svg(ICON.plus, 18)) : null,
        h('a', { class: 'icon-btn round', href: mailUs('a question'), title: `Ask ${data.agency}`, 'aria-label': `Ask ${data.agency}` }, svg(ICON.mail, 18))],
    },
    banner: [demoBanner(data.demo), data.plan?.expired ? h('div', { class: 'demo-banner plan-banner', role: 'note' }, h('b', { text: `Your ${data.plan.name} plan ended on ${when(data.plan.until)}. ` }),
      `You’re on ${data.plan.free} for now. `, h('a', { href: mailUs('renewing our plan'), text: 'Renew with us' })) : ''], main,
  }))
  document.title = `${here?.label ?? 'Portal'} · ${data.company.name}`
  if (page === 'jobs' && arg) openJobRoute(arg)
  if (page === 'candidates' && arg) openCandidate(arg)
  else closePanel()
  if (page === 'candidates') loadCandidates()
}
const today = () => new Date().toISOString().slice(0, 10)
const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)); const t = p.toString(); return t ? `?${t}` : '' }

// ---------------- overview ----------------

function dashboard() {
  const k = data.counts
  const live = data.jobs.filter((j) => j.status === 'open')
  const review = data.jobs.filter((j) => ['pending', 'draft', 'approved'].includes(j.status))
  const soon = data.interviews.filter((i) => i.date >= today())
  const first = (data.me.name || '').split(/\s+/)[0]
  const tile = (label, n, note, { href, hot, tone } = {}) => h(href ? 'a' : 'div', { class: `ov-kpi${hot ? ' hot' : ''}${tone ? ` ${tone}` : ''}`, href },
    h('span', { class: 'l', text: label }), h('b', { text: n0(n) }), h('small', { text: note }))
  return h('div', { class: 'stack-lg ov' },
    pageHead('Recruitment overview', `${first ? `${greeting()}, ${first}. ` : ''}Vacancies, applications and hiring progress at ${data.company.name}.`,
      mgr('interviews') && (k.byStage.shortlisted || 0) ? h('a', { class: 'btn quiet', href: '#candidates?stage=shortlisted' }, svg(ICON.calendar, 17), 'Schedule interview') : null,
      mgr('postJobs') ? h('a', { class: 'btn primary', href: '#jobs/new' }, svg(ICON.plus, 18), 'Post a vacancy') : null),
    h('div', { class: 'ov-kpis' },
      tile('Vacancies', data.jobs.filter((j) => j.status !== 'closed').length, `${live.length} live`, { href: '#jobs' }),
      tile('Applications', k.total, `${n0(k.week)} in the last 7 days`, { href: '#candidates' }),
      tile('Shortlisted', k.byStage.shortlisted || 0, k.unreviewed ? `${n0(k.unreviewed)} waiting for your review` : 'All reviewed', { href: '#candidates?stage=shortlisted', tone: k.unreviewed ? 'warn' : '' }),
      tile('Interviews', soon.length, `${soon.filter((i) => i.booked).length} booked · ${soon.filter((i) => !i.booked).length} offered`, { href: '#interviews' }),
      tile('Offers', k.byStage.offer || 0, `${n0(k.byStage.hired || 0)} hired`, { href: '#candidates?stage=offer' }),
      tile('Waiting for approval', review.length, review.length ? 'Vacancies with our team' : 'Nothing waiting', { href: '#jobs', hot: review.length > 0 })),
    h('div', { class: 'ov-grid' },
      h('div', { class: 'stack-lg' }, pipelineCard(), vacanciesTable(live.length ? live : data.jobs.slice(0, 6))),
      h('div', { class: 'stack-lg' }, activitiesCard(soon), lifecycleCard())),
    h('p', { class: 'fine foot' }, accessNote(), ' Questions: ', h('a', { href: `mailto:${data.contactEmail}`, text: data.contactEmail })))
}
const greeting = () => { const hr = new Date().getHours(); return hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening' }
const accessNote = () => data.company.access === 'full'
  ? 'You see every applicant to your vacancies.'
  : `You see the candidates ${data.agency} shortlists for you.`

function pipelineCard() {
  const k = data.counts.byStage
  const rows = [
    ...(data.company.access === 'full' ? [['Applications received', data.counts.total, '#candidates'], ['Under screening', k.new || 0, '#candidates?stage=new']] : [['Candidates shared with you', data.counts.total, '#candidates']]),
    ['Shortlisted', k.shortlisted || 0, '#candidates?stage=shortlisted'], ['Interview stage', k.interview || 0, '#candidates?stage=interview'],
    ['Offers made', k.offer || 0, '#candidates?stage=offer'], ['Hired', k.hired || 0, '#candidates?stage=hired'], ['Not successful', k.declined || 0, '#candidates?stage=declined'],
  ]
  const max = Math.max(1, ...rows.map((r) => r[1]))
  return h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: 'Recruitment pipeline' }), h('a', { class: 'link', href: '#candidates', text: 'All candidates' })),
    h('ul', { class: 'pipe' }, ...rows.map(([label, n, href], i) => h('li', {}, h('a', { href },
      h('span', { class: 'pl' }, h('span', { text: label }), h('b', { text: n0(n) })),
      h('span', { class: 'track' }, h('span', { class: `fill f${i}`, style: `width:${n ? Math.max(2, (n / max) * 100) : 0}%` })))))))
}

function vacanciesTable(list) {
  return h('section', { class: 'card flush' }, h('div', { class: 'card-h pad-h' }, h('h2', { text: 'Active vacancies' }), h('a', { class: 'link', href: '#jobs', text: 'All vacancies' })),
    list.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'tbl ov-tbl' },
      h('thead', {}, h('tr', {}, ...['Vacancy', 'Closes', 'Applications', 'Shortlisted', 'Interview', 'Hired'].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...list.map((j) => {
        const hired = j.byStage.hired || 0
        return h('tr', { onclick: (e) => { if (!e.target.closest('a')) go(`candidates?job=${j.id}`) } },
          h('td', {}, h('a', { href: `#candidates?job=${j.id}`, text: j.title }), h('small', { class: 'fine', text: ` ${j.ref || ''}${j.status !== 'open' ? ` · ${j.statusLabel}` : ''}` })),
          h('td', { 'data-l': 'Closes', text: j.closing ? day(j.closing) : '–' }),
          h('td', { 'data-l': 'Applications' }, h('b', { text: n0(j.visible) }), j.week ? h('span', { class: 'new-n', text: ` +${n0(j.week)}` }) : null),
          h('td', { 'data-l': 'Shortlisted', text: n0(j.byStage.shortlisted) }),
          h('td', { 'data-l': 'Interview', text: n0(j.byStage.interview) }),
          h('td', { 'data-l': 'Hired' }, h('span', { class: 'fill-n' }, `${hired}/${j.openings || 1}`, h('span', { class: 'mini-track' }, h('span', { style: `width:${Math.min(100, (hired / (j.openings || 1)) * 100)}%` })))))
      }))))
      : empty('employer', 'No vacancies yet', 'Post your first vacancy. We check it and publish it on our careers page.', mgr('postJobs') ? h('a', { class: 'btn primary', href: '#jobs/new' }, svg(ICON.plus, 18), 'Post a vacancy') : null))
}

function activitiesCard(soon) {
  const items = [
    ...soon.slice(0, 4).map((i) => ({ icon: 'calendar', tone: 'blue', t: i.booked ? `Interview: ${i.candidate.name}` : `Interview offered: ${i.candidate.name}`, s: `${i.job} · ${day(i.date)} ${i.time}`, pill: i.booked ? (i.date === today() ? ['Today', 'ok'] : ['Booked', 'ok']) : ['Waiting', 'wait'], href: `#candidates/${i.candidate.ref}` })),
    ...(data.counts.unreviewed ? [{ icon: 'star', tone: 'violet', t: 'Shortlisted candidates to review', s: `${plural(data.counts.unreviewed, 'candidate')} without your notes yet`, pill: ['To do', 'wait'], href: '#candidates?stage=shortlisted&unreviewed=1' }] : []),
    ...data.jobs.filter((j) => j.byStage.new && data.company.access === 'full').slice(0, 3).map((j) => ({ icon: 'search', tone: 'violet', t: 'Application screening', s: `${j.title} · ${plural(j.byStage.new, 'application')} pending`, pill: ['Pending', 'wait'], href: `#candidates?job=${j.id}&stage=new` })),
    ...data.jobs.filter((j) => ['pending', 'draft', 'approved'].includes(j.status)).map((j) => ({ icon: 'employer', tone: 'green', t: j.status === 'draft' ? 'Vacancy returned with questions' : 'Vacancy approval', s: j.title, pill: j.status === 'draft' ? ['Your turn', 'bad'] : ['Pending', 'wait'], href: `#jobs/${j.id}` })),
  ]
  return h('section', { class: 'card flush' }, h('div', { class: 'card-h pad-h' }, h('h2', { text: 'Upcoming recruitment activities' })),
    items.length ? h('ul', { class: 'acts' }, ...items.slice(0, 8).map((x) => h('li', {}, h('a', { href: x.href },
      h('span', { class: `act-ic ${x.tone}` }, svg(ICON[x.icon], 17)), h('span', { class: 't' }, h('b', { text: x.t }), h('small', { text: x.s })),
      h('span', { class: `pill ${x.pill[1]}`, text: x.pill[0] })))))
      : h('div', { class: 'pad' }, empty('check', 'You’re all caught up', 'Interviews, candidates to review and vacancies waiting for approval show here.')))
}

function lifecycleCard() {
  const us = data.agency
  const steps = [
    ['Plan and post', 'Describe the role and send it to us.', 'You', can('postJobs')],
    ['Review and publish', `${us} checks the advert and puts it live.`, us, true],
    ['Collect applications', 'CVs and answers arrive on the vacancy.', 'Candidates', true],
    ['Screen', data.company.access === 'full' ? 'Check experience and answers.' : `${us} screens every applicant for you.`, data.company.access === 'full' ? 'You and us' : us, true],
    ['Shortlist', 'Rate, take notes and agree who goes forward.', 'You', can('notes')],
    ['Interview', 'Offer times; candidates book one themselves.', 'You', can('interviews')],
    ['Offer and hire', 'Make the offer and welcome your new hire.', 'You and us', can('pipeline')],
  ]
  return h('section', { class: 'card' }, h('h2', { text: 'The recruitment lifecycle' }),
    h('ol', { class: 'life' }, ...steps.map(([t, s, who, on], i) => h('li', { class: on ? null : 'off' },
      h('span', { class: 'num', text: String(i + 1) }), h('span', { class: 't' }, h('b', {}, t, h('span', { class: 'who', text: who })), h('small', { text: s }),
        on ? null : h('small', { class: 'lock-line' }, svg(ICON.lock, 12), ` Not in your ${planName()} plan`))))))
}

function agendaItem(i) {
  return h('li', {},
    h('span', { class: 'when' }, h('b', { text: day(i.date) }), h('span', { text: i.time })),
    h('span', { class: 't' },
      i.invited ? h('b', { text: `Open time · ${i.invited} invited` }) : h('a', { href: `#candidates/${i.candidate.ref}`, text: i.candidate.name }),
      h('small', { text: [i.job, FORMAT[i.format] || '', `${i.minutes} min`].filter(Boolean).join(' · ') }),
      i.booked && i.date >= today() ? calFor(i) : null),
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
      mgr('postJobs') ? h('a', { class: 'btn quiet', href: '#jobs/import' }, svg(ICON.download, 18), 'Import') : null,
      mgr('postJobs') ? h('a', { class: 'btn primary', href: '#jobs/new' }, svg(ICON.plus, 18), 'Post a vacancy') : null),
    manager() && !can('postJobs') ? locked('Posting vacancies') : null,
    draftsCard(),
    h('div', { class: 'chips', role: 'tablist' }, ...filters.map(([k, l]) => h('button', { type: 'button', role: 'tab', class: `chip${view.jobStatus === k ? ' on' : ''}`, 'aria-selected': String(view.jobStatus === k), onclick: () => { view.jobStatus = k; render() } },
      l, h('span', { class: 'n', text: String(k === 'all' ? data.jobs.length : data.jobs.filter((j) => { const o = view.jobStatus; view.jobStatus = k; const m = match(j); view.jobStatus = o; return m }).length) })))),
    list.length ? h('div', { class: 'job-cards' }, ...list.map(jobCard))
      : empty('employer', data.jobs.length ? 'Nothing here' : 'No vacancies yet', data.jobs.length ? 'Try another filter.' : 'Post your first vacancy. We check it and publish it on our careers page.',
        mgr('postJobs') && !data.jobs.length ? h('a', { class: 'btn primary', href: '#jobs/new' }, svg(ICON.plus, 18), 'Post a vacancy') : null))
}

/** Where a vacancy they posted is on its way to the careers page: Sent → Our review → Live. Shown until it is live. */
function jobProgress(j) {
  if (!j.byClient || !['pending', 'draft', 'approved'].includes(j.status)) return null
  const steps = [['Sent', 'done'], [j.status === 'draft' ? 'Back to you' : 'Our review', j.status === 'approved' ? 'done' : 'now'], ['Live', j.status === 'approved' ? 'now' : '']]
  return h('ol', { class: 'stepper small', 'aria-label': 'Progress' }, ...steps.map(([t, st], i) =>
    h('li', { class: st || null, 'aria-current': st === 'now' ? 'step' : null }, h('span', { class: 'dot' }, st === 'done' ? svg(ICON.check, 12) : String(i + 1)), h('span', { text: t }))))
}

function jobCard(j) {
  const st = data.stages.map((s) => [s, j.byStage[s.key] || 0])
  return h('article', { class: 'card job-card' },
    h('div', { class: 'job-top' },
      h('div', {}, h('h3', { text: j.title }), h('p', { class: 'fine', text: [j.ref, j.location, j.workMode, j.type, j.openings ? `${j.openings} position${j.openings === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') })),
      h('span', { class: `pill ${JOB_TONE[j.status] ?? ''}`, text: j.statusLabel })),
    jobProgress(j),
    j.status === 'draft' ? h('p', { class: 'note warn', text: `${data.agency} sent this back with questions. We’ll be in touch; change it and send it again when you’re ready.` }) : null,
    j.status === 'pending' ? h('p', { class: 'note', text: `${data.agency} is reviewing this vacancy. You can still change it until it’s published.` }) : null,
    j.pendingChanges ? h('p', { class: 'note', text: `${data.agency} is reviewing your changes to the wording (sent ${ago(j.pendingSince)}). The live vacancy keeps its current wording until then.` }) : null,
    h('div', { class: 'job-stats' },
      h('span', {}, h('b', { text: String(j.applications) }), ' applied'),
      ...st.filter(([s]) => s.key !== 'new' && s.key !== 'declined').map(([s, n]) => h('span', {}, h('b', { text: String(n) }), ` ${s.label.toLowerCase()}`))),
    h('div', { class: 'job-foot' },
      h('span', { class: 'fine', text: j.published ? `Published ${when(j.published)}${j.closing ? ` · closes ${when(j.closing)}` : ''}` : `Posted ${when(j.created)}` }),
      h('span', { class: 'btns' },
        ['open', 'paused', 'closed'].includes(j.status) ? h('a', { class: 'btn quiet small', href: `#candidates?job=${j.id}` }, `Candidates (${n0(j.visible)})`) : null,
        j.slug && j.status === 'open' ? h('a', { class: 'btn quiet small', href: `/jobs#role/${j.slug}`, target: '_blank', rel: 'noopener' }, 'View advert') : null,
        mgr('postJobs') && j.editable ? h('a', { class: 'btn quiet small', href: `#jobs/${j.id}`, text: 'Edit' }) : null,
        mgr('postJobs') ? h('button', { class: 'btn quiet small', type: 'button', text: 'Copy', title: 'Post a new vacancy starting from this one', onclick: () => copyJob(j) }) : null,
        mgr('postJobs') && j.status === 'open' ? h('button', { class: 'btn quiet small danger', type: 'button', text: 'Close', onclick: async (e) => {
          if (!(await ask({ title: `Close “${j.title}”?`, text: 'It comes off the website and no one else can apply. Ask us if you need it reopened.', ok: 'Close vacancy', danger: true }))) return
          take(await busy(e.target, () => api(`/client/jobs/${j.id}/close`, { method: 'POST' })), 'Vacancy closed.')
        } }) : null)))
}

const WORK_MODES = ['On site', 'Hybrid', 'Remote']
const TYPES = ['Permanent', 'Fixed-term contract', 'Temporary', 'Part-time', 'Internship', 'Consultancy']

// Posting, changing, copying and importing vacancies use the same dialogs as our team's own site
// (job-posting.js), so a change there reaches both. This is what the employer portal plugs into it.
const CLIENT_COLUMNS = ['title', 'field', 'department', 'location', 'employmentType', 'workMode', 'openings', 'closingDate', 'salary', 'summary', 'description',
  'responsibilities', 'qualifications', 'education', 'experience', 'skills', 'competencies', 'certifications', 'benefits', 'reportingLine']
const uniq = (list) => [...new Set(list.filter(Boolean))].sort()
const reload = async (msg) => take(await api('/client'), msg)
function jobPosting() {
  return {
    call: (path, body, method = 'POST') => api(path, { method, body }),
    paths: { create: '/client/jobs', extract: '/client/jobs/extract', import: '/client/jobs/import', update: (id) => `/client/jobs/${id}` },
    lists: () => ({
      employmentTypes: data.employmentTypes?.length ? data.employmentTypes : TYPES, workModes: data.workModes?.length ? data.workModes : WORK_MODES,
      departments: uniq(data.jobs.map((j) => j.department)), locations: uniq(data.jobs.map((j) => j.location)), fields: data.fields || [], aiAssist: data.aiAssist,
    }),
    btn: { primary: 'btn primary', quiet: 'btn quiet', small: 'small', link: 'btn quiet' },
    icon: (n) => svg(ICON[{ rocket: 'spark', briefcase: 'employer' }[n] || n] || ICON.file, 20),
    toast: (t, bad) => flash(t, bad),
    canPublish: false, sendLabel: 'Send for review', updateLabel: 'Save and send for review',
    notes: {
      review: `${data.agency} checks every vacancy before it goes live, and may contact you about it.`,
      ai: data.aiAssist ? 'Word, PDF and pasted text can all be read.' : 'Word files and pasted text work best. For a PDF, copy its text and paste it here.',
    },
    draft: (p, id) => api('/client/drafts', { method: 'POST', body: { ...p, id } }),
    columns: CLIENT_COLUMNS, importMax: 50,
    import: {
      publishFirst: true, ready: 'Review',
      publish: `Send the complete ones to ${data.agency} for review (the others are kept as drafts)`,
      on: 'Complete means it has a summary and the “About the role” text, and the closing date hasn’t passed.',
      off: 'All rows are kept as drafts here. Open each one and send it when it’s ready.',
    },
    jobLink: () => '#jobs',
    after: (kind, out) => {
      history.replaceState(null, '', '#jobs')
      if (kind === 'created') take(out, `Thank you. The vacancy is with ${data.agency} for review.`)
      else if (kind === 'updated') take(out, liveEditNote(out.liveEdit))
      else if (kind === 'draft') reload('Draft saved. Only your company can see it.')
      else reload(`Imported ${out.created} ${out.created === 1 ? 'vacancy' : 'vacancies'}.`)
    },
  }
}
/** What happened when a vacancy was changed: on a live one, some changes show at once and the wording waits. */
function liveEditNote(e) {
  if (!e) return 'Saved. It’s with our team for review.'
  const list = (x) => x.join(', ').toLowerCase()
  if (e.now.length && e.review.length) return `Saved. ${list(e.now)} changed on the live vacancy; ${data.agency} will review the new ${list(e.review)}.`
  if (e.now.length) return `Saved. The live vacancy now shows the new ${list(e.now)}.`
  if (e.review.length) return `Saved. ${data.agency} will review the new ${list(e.review)}; the vacancy keeps its current wording until then.`
  return 'Saved. Nothing had changed.'
}
/** A vacancy in the dialogs' terms (for changing or copying it). How to apply goes too, so a change doesn't reset it. */
const asPost = (j) => ({ title: j.title, field: j.field, department: j.department, location: j.location, workMode: j.workMode, employmentType: j.type, salary: j.salary,
  openings: j.openings, closingDate: j.closing, reportingLine: j.reportingLine, summary: j.summary, description: j.description, responsibilities: j.responsibilities,
  qualifications: j.qualifications, education: j.education, experience: j.experience, skills: j.skills, competencies: j.competencies, certifications: j.certifications, benefits: j.benefits,
  applyMethod: j.applyMethod, applyUrl: j.applyUrl || '', applyEmail: j.applyEmail || '', applyCv: j.applyCv, applyForward: j.applyForward || '', applyHook: j.applyHook || '' })
const copyJob = (j) => openQuickPost(jobPosting(), { ...asPost(j), closingDate: '' }, { title: `Copy of ${j.title}`, note: 'A copy of an earlier vacancy. Change what’s different, then send it.' })
const openDraft = (d) => openQuickPost(jobPosting(), d.data, { draftId: d.id, title: d.title ? `Draft: ${d.title}` : 'Draft vacancy' })

/** #jobs/new opens "Post a job"; #jobs/import the spreadsheet import; #jobs/12 changes a vacancy still in review. */
function openJobRoute(arg) {
  history.replaceState(null, '', '#jobs')
  if (!mgr('postJobs')) { if (manager()) flash(`Posting vacancies isn’t included in your ${planName()} plan.`, true); return }
  if (arg === 'new') return postJob(jobPosting())
  if (arg === 'import') return openSheetImport(jobPosting())
  const d = arg.match(/^draft\/(\d+)$/)
  if (d) { const x = (data.drafts || []).find((y) => String(y.id) === d[1]); return x ? openDraft(x) : flash('That draft no longer exists.', true) }
  const j = data.jobs.find((x) => String(x.id) === arg)
  if (!j) return flash('That vacancy wasn’t found.', true)
  if (!j.editable) return flash(`“${j.title}” is closed. Ask ${data.agency} for any change.`, true)
  if (['open', 'paused'].includes(j.status)) {
    // A live vacancy: start from the wording still waiting for review, if any, so nothing typed is lost.
    const waiting = j.pendingChanges || {}
    return openQuickPost(jobPosting(), { ...asPost(j), ...waiting }, { id: j.id, updateLabel: 'Save changes',
      note: `The closing date, positions, location and how candidates apply change on the live vacancy at once. Other changes, including forwarding applications or a webhook, go to ${data.agency} for review first${Object.keys(waiting).length ? ' (your earlier changes, still waiting, are filled in below)' : ''}.` })
  }
  openQuickPost(jobPosting(), asPost(j), { id: j.id, note: j.status === 'draft' ? `${data.agency} sent this back with questions. Change it, then send it again.` : '' })
}

function draftsCard() {
  const list = data.drafts || []
  if (!list.length || !mgr('postJobs')) return null
  return h('section', { class: 'card drafts-card' },
    h('div', { class: 'card-head' }, h('h2', { text: `Drafts (${list.length})` }), h('span', { class: 'fine', text: 'Not sent yet. Only your company sees these.' })),
    h('ul', { class: 'draft-list' }, ...list.map((d) => h('li', {},
      h('div', {}, h('b', { text: d.title || 'Untitled vacancy' }), h('span', { class: 'fine', text: ` · ${d.author} · ${ago(d.at)}` })),
      h('span', { class: 'btns' },
        h('a', { class: 'btn quiet small', href: `#jobs/draft/${d.id}`, text: 'Continue' }),
        h('button', { class: 'btn quiet small danger', type: 'button', text: 'Delete', onclick: async (e) => {
          if (!(await ask({ title: `Delete the draft “${d.title || 'Untitled vacancy'}”?`, text: 'It can’t be brought back.', ok: 'Delete draft', danger: true }))) return
          if (await busy(e.target, () => api(`/client/drafts/${d.id}`, { method: 'DELETE' }))) reload('Draft deleted.')
        } }))))))
}

// ---------------- candidates ----------------

// ---------------- candidates workspace ----------------

const SORTS = [['recent', 'Recently updated'], ['applied', 'Newest applications'], ['oldest', 'Oldest applications'], ['rating', 'Highest rated'], ['name', 'Name A–Z']]

/** Takes the workspace's filters from the address (#candidates?job=…&stage=…&q=…). */
function readQuery(p) {
  const next = { job: p.get('job') || '', stage: p.get('stage') || '', q: p.get('q') || '', sort: p.get('sort') || view.sort, unreviewed: p.get('unreviewed') === '1' }
  if (next.stage && !data.stages.some((s) => s.key === next.stage)) next.stage = ''
  if (next.job !== view.job || next.stage !== view.stage || next.q !== view.q || next.unreviewed !== view.unreviewed) { view.offset = 0; view.sel.clear() }
  Object.assign(view, next)
}
/** Moves to new filters (kept in the address, so a view can be bookmarked or shared with a colleague). */
const setView = (o) => {
  const v = { ...view, ...o }
  view.offset = 0
  go(`candidates${qs({ job: v.job, stage: v.stage, q: v.q, sort: v.sort === 'recent' ? '' : v.sort, unreviewed: v.unreviewed ? '1' : '' })}`)
}
/** Stage views are always a list; the board shows every stage. */
const lay = () => (view.stage || view.unreviewed ? 'list' : view.layout)
const listQuery = () => qs({ job: view.job, stage: view.stage, q: view.q, sort: view.sort, unreviewed: view.unreviewed ? '1' : '', limit: view.size, offset: view.offset })
const boardQuery = () => qs({ job: view.job, q: view.q, sort: view.sort, unreviewed: view.unreviewed ? '1' : '', limit: 25 })

function candidates() {
  const job = data.jobs.find((j) => String(j.id) === view.job)
  const search = h('input', { type: 'search', placeholder: 'Search name, skills, town, reference…', 'aria-label': 'Search candidates', value: view.q })
  let timer = 0
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => setView({ q: search.value.trim() }), 350) })
  const jobSel = h('select', { 'aria-label': 'Vacancy', onchange: (e) => setView({ job: e.target.value }) },
    h('option', { value: '', text: 'All vacancies' }),
    ...data.jobs.filter((j) => j.visible || String(j.id) === view.job).map((j) => h('option', { value: String(j.id), selected: view.job === String(j.id), text: `${j.title} (${n0(j.visible)})` })))
  const sortSel = h('select', { 'aria-label': 'Sort', onchange: (e) => setView({ sort: e.target.value }) }, ...SORTS.map(([k, l]) => h('option', { value: k, selected: view.sort === k, text: l })))
  const layout = h('div', { class: 'seg-ctl', role: 'group', 'aria-label': 'Layout' }, ...[['list', 'List', 'menu'], ['board', 'Board', 'board']].map(([k, l, ic]) =>
    h('button', { type: 'button', class: lay() === k ? 'on' : null, 'aria-pressed': String(lay() === k), onclick: () => { view.layout = k; localStorage.setItem('avg-board', k); view.listKey = ''; if (k === 'board' && (view.stage || view.unreviewed)) setView({ stage: '', unreviewed: false }); else render() } }, svg(ICON[ic], 16), l)))
  const head = job
    ? h('div', { class: 'stack' }, h('a', { class: 'back-link', href: '#candidates' }, svg(ICON.back, 16), 'All candidates'),
      pageHead(job.title, [job.ref, job.location, job.workMode, `${plural(job.openings || 1, 'position')}`, job.closing ? `closes ${when(job.closing)}` : '', job.statusLabel].filter(Boolean).join(' · '),
        can('export') ? h('button', { class: 'btn quiet', type: 'button', onclick: exportCsv }, svg(ICON.download, 16), 'Export') : null,
        job.slug && job.status === 'open' ? h('a', { class: 'btn quiet', href: `/jobs#role/${job.slug}`, target: '_blank', rel: 'noopener' }, 'View advert') : null))
    : pageHead(view.stage ? stageLabel(view.stage) : 'Candidates', `${accessNote()}${lay() === 'board' && mgr('pipeline') ? ' Drag a card to change its stage: our team sees the same stage. Offer and Hired are requests, and our team makes the move.' : ''}`,
      can('export') ? h('button', { class: 'btn quiet', type: 'button', onclick: exportCsv }, svg(ICON.download, 16), 'Export') : null)
  return h('div', { class: 'stack-lg cand-page' }, head,
    lay() === 'list' ? h('div', { id: 'stage-tabs', class: 'stage-tabs', role: 'tablist', 'aria-label': 'Stage' }) : null,
    h('div', { class: 'toolbar' }, h('label', { class: 'search' }, svg(ICON.search, 18), search), jobSel, sortSel,
      view.unreviewed ? h('button', { class: 'chip on', type: 'button', onclick: () => setView({ unreviewed: false }) }, 'Without your notes ', svg(ICON.close, 13)) : null, layout),
    h('div', { id: 'bulk-bar' }),
    h('div', { id: 'cand-body' }, h('div', { class: 'card loading-card' }, h('span', { class: 'spinner' }), h('span', { class: 'fine', text: 'Loading candidates…' }))))
}

/** Fetches the list (or board) for the current filters, unless it's already on screen. */
async function loadCandidates() {
  const key = `${lay()}|${lay() === 'list' ? listQuery() : boardQuery()}`
  if (view.listKey === key && (lay() === 'list' ? view.list : view.board)) return drawCandidates()
  view.listKey = key
  try {
    if (lay() === 'list') view.list = await api(`/client/candidates${listQuery()}`)
    else { view.board = await api(`/client/board${boardQuery()}`); view.more = {} }
  } catch (e) { const b = document.getElementById('cand-body'); if (b) b.replaceChildren(h('p', { class: 'msg err', text: e.message })); return }
  if (view.listKey === key) drawCandidates()
}
const refreshList = () => { view.listKey = ''; if (route().page === 'candidates') loadCandidates() }

function drawCandidates() {
  const body = document.getElementById('cand-body')
  if (!body) return
  const r = lay() === 'list' ? view.list : view.board
  const tabs = document.getElementById('stage-tabs')
  if (tabs) {
    const all = Object.values(r.counts).reduce((n, v) => n + v, 0)
    tabs.replaceChildren(...[['', 'All', all], ...data.stages.map((s) => [s.key, s.label, r.counts[s.key] || 0])].map(([k, l, n]) =>
      h('button', { type: 'button', role: 'tab', class: `st-tab${view.stage === k ? ' on' : ''}`, 'aria-selected': String(view.stage === k), onclick: () => setView({ stage: k }) },
        k ? h('span', { class: `dot st-${k}` }) : null, l, h('span', { class: 'n', text: n0(n) }))))
  }
  body.replaceChildren(lay() === 'list' ? candTable(r) : board(r))
  drawBulk()
}

function board(r) {
  return h('div', { class: 'board', role: 'list' }, ...data.stages.map((s) => {
    const cards = [...(r.columns[s.key] || []), ...(view.more[s.key] || [])]
    const total = r.counts[s.key] || 0
    const more = total > cards.length ? h('button', { class: 'btn quiet small wide col-more', type: 'button', text: `Show more (${n0(total - cards.length)} left)`, onclick: async (e) => {
      const res = await busy(e.target, () => api(`/client/candidates${qs({ job: view.job, q: view.q, sort: view.sort, unreviewed: view.unreviewed ? '1' : '', stage: s.key, limit: 25, offset: cards.length })}`))
      if (res) { view.more[s.key] = [...(view.more[s.key] || []), ...res.items]; drawCandidates() }
    } }) : null
    const col = h('section', { class: `col st-${s.key}`, role: 'listitem', 'aria-label': s.label },
      h('div', { class: 'col-h' }, h('span', { class: `dot st-${s.key}` }), h('b', { text: s.label }), h('span', { class: 'n', text: n0(total) })),
      h('div', { class: 'col-b' }, ...cards.map(candCard), cards.length ? null : h('p', { class: 'col-empty', text: mgr('pipeline') ? 'Drop a candidate here' : 'None' }), more))
    if (mgr('pipeline')) {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over') })
      col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('over') })
      col.addEventListener('drop', async (e) => {
        e.preventDefault(); col.classList.remove('over')
        const [ref, name, from] = e.dataTransfer.getData('text/plain').split('|')
        if (ref && from !== s.key) await moveTo({ ref, name, stage: from }, s.key)
      })
    }
    return col
  }))
}

function candCard(c) {
  const card = h('article', { class: 'cand-card', draggable: mgr('pipeline') ? 'true' : null, tabindex: '0', 'aria-label': `${c.name}, ${c.job}` },
    h('div', { class: 'cc-top' }, h('span', { class: 'avatar sm', text: initials(c.name) }), h('span', { class: 't' }, h('b', { text: c.name }), h('small', { text: view.job ? [c.location, c.experience].filter(Boolean).join(' · ') : c.job }))),
    h('div', { class: 'cc-meta' },
      askedPill(c, 'xs'),
      c.rating ? stars(c.rating, 12) : null,
      c.interview ? h('span', { class: `pill ${c.interview.booked ? 'ok' : 'wait'} xs` }, svg(ICON.calendar, 12), `${day(c.interview.date)}`) : null,
      !view.job && c.location ? h('span', { class: 'fine', text: c.location }) : null),
    h('div', { class: 'cc-foot' }, h('span', { class: 'fine', text: `${c.stage === 'new' ? 'Applied' : 'Updated'} ${ago(c.stageAt || c.shared || c.applied)}` }),
      mgr('pipeline') ? stageMover({ name: c.name, current: c.stage, onMove: (k) => moveTo(c, k),
        stages: data.stages.map((s) => ({ key: s.key, label: s.label, tone: s.key === 'hired' ? 'good' : s.key === 'declined' ? 'bad' : '' })) }) : null))
  card.addEventListener('click', (e) => { if (!e.target.closest('select, .sm')) go(`candidates/${c.ref}`) })
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === card) go(`candidates/${c.ref}`) })
  card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', `${c.ref}|${c.name}|${c.stage}`); e.dataTransfer.effectAllowed = 'move'; card.classList.add('dragging') })
  card.addEventListener('dragend', () => card.classList.remove('dragging'))
  return card
}

/** Offer and Hired are asked for: the agency's team makes the move, as the candidate sees it at once. */
const asksFirst = (k) => k === 'offer' || k === 'hired'
const askedPill = (c, cls = '') => c.asked ? h('span', { class: `pill wait ${cls}`, title: `Waiting for ${data.agency} since ${when(c.asked.at)}`, text: `${stageLabel(c.asked.stage)} requested` }) : null

function stageSelect(c, cls = '') {
  const sel = h('select', { class: `stage-sel ${cls}`, 'aria-label': `Move ${c.name} to`, disabled: !mgr('pipeline') },
    ...data.stages.map((s) => h('option', { value: s.key, selected: s.key === c.stage, text: s.label })))
  sel.addEventListener('click', (e) => e.stopPropagation())
  sel.addEventListener('change', async () => { await moveTo(c, sel.value) })
  return sel
}

async function moveTo(c, stage) {
  const sure = stage === 'declined'
    ? await ask({ title: `Mark ${c.name} as not successful?`, text: 'They leave the active pipeline, for you and for our team. The candidate is not emailed. You can move them back later.', ok: 'Not successful', danger: true })
    : asksFirst(stage)
      ? await ask({ title: `Ask ${data.agency} to move ${c.name} to ${stageLabel(stage)}?`, text: `${stage === 'offer' ? 'They prepare and send the offer' : 'They check it and complete the hire'}. Until then ${c.name} stays at ${stageLabel(c.stage)} and sees nothing new.`, ok: 'Send the request', icon: 'board', risky: false })
      : await ask({ title: `Move ${c.name} to ${stageLabel(stage)}?`, ok: 'Move', icon: 'board', risky: false })
  if (!sure) { drawCandidates(); if (route().arg) openCandidate(route().arg); return }
  const r = await busy(null, () => api(`/client/candidate/${c.ref}/stage`, { method: 'POST', body: { stage }, checked: true }))
  if (r) { const keep = data.demo; data = r; data.demo = keep; flash(asksFirst(stage) ? `Request sent. ${data.agency} will answer it.` : `${c.name} moved to ${stageLabel(stage)}.`); refreshList(); if (asksFirst(stage) && route().arg) openCandidate(route().arg) }
  else drawCandidates()
}

/** Takes back a request for Offer or Hired that has not been answered yet. */
async function takeBack(c) {
  const r = await busy(null, () => api(`/client/candidate/${c.ref}/stage`, { method: 'POST', body: { stage: c.stage }, checked: true }))
  if (r) { const keep = data.demo; data = r; data.demo = keep; flash('Request taken back.'); refreshList(); if (route().arg) openCandidate(route().arg) }
}

function candTable(r) {
  if (!r.items.length) return empty('search', r.total || view.q || view.stage || view.job ? 'No candidates match' : 'No candidates yet',
    view.q || view.stage || view.job ? 'Try another stage, vacancy or search.' : data.company.access === 'full' ? 'Applicants to your vacancies show here as soon as they apply.' : `Candidates show here once ${data.agency} shortlists them for you.`)
  const pick = mgr('pipeline')
  const allOn = r.items.every((c) => view.sel.has(c.ref))
  const head = pick ? h('input', { type: 'checkbox', 'aria-label': 'Select all on this page', checked: allOn && r.items.length > 0, onchange: (e) => { r.items.forEach((c) => (e.target.checked ? view.sel.add(c.ref) : view.sel.delete(c.ref))); drawCandidates() } }) : null
  const from = view.offset + 1
  const to = view.offset + r.items.length
  const pages = Math.max(1, Math.ceil(r.total / view.size))
  const pageNo = Math.floor(view.offset / view.size) + 1
  const goPage = (p) => { view.offset = (p - 1) * view.size; view.listKey = ''; loadCandidates(); document.querySelector('.cand-page')?.scrollIntoView({ block: 'start' }) }
  return h('div', { class: 'stack' },
    h('div', { class: 'card flush' }, h('div', { class: 'table-wrap' }, h('table', { class: `tbl cand-tbl${pick ? ' pick' : ''}` },
      h('thead', {}, h('tr', {}, pick ? h('th', { class: 'ck' }, head) : null, ...['Candidate', view.job ? 'Experience' : 'Vacancy', 'Applied', 'Rating', 'Interview', 'Stage'].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...r.items.map((c) => h('tr', { class: view.sel.has(c.ref) ? 'sel' : null, onclick: (e) => { if (!e.target.closest('select, input, a')) go(`candidates/${c.ref}`) } },
        pick ? h('td', { class: 'ck' }, h('input', { type: 'checkbox', 'aria-label': `Select ${c.name}`, checked: view.sel.has(c.ref), onchange: (e) => { e.target.checked ? view.sel.add(c.ref) : view.sel.delete(c.ref); drawCandidates() } })) : null,
        h('td', {}, h('span', { class: 'who-cell' }, h('span', { class: 'avatar sm', text: initials(c.name) }), h('span', {}, h('a', { href: `#candidates/${c.ref}`, text: c.name }), h('small', { class: 'fine', text: [c.ref, c.location].filter(Boolean).join(' · ') })))),
        h('td', { 'data-l': view.job ? 'Experience' : 'Vacancy', text: view.job ? c.experience || '–' : c.job }),
        h('td', { 'data-l': 'Applied', text: ago(c.applied) }),
        h('td', { 'data-l': 'Rating' }, c.rating ? stars(c.rating, 13) : h('span', { class: 'fine', text: c.notes ? `${c.notes} note${c.notes === 1 ? '' : 's'}` : '–' })),
        h('td', { 'data-l': 'Interview', text: c.interview ? `${day(c.interview.date)} ${c.interview.time}${c.interview.booked ? '' : ' (offered)'}` : '–' }),
        h('td', { 'data-l': 'Stage' }, pick ? stageSelect(c) : h('span', { class: 'pill muted', text: stageLabel(c.stage) }), askedPill(c, 'xs')))))))),
    h('div', { class: 'pager' },
      h('span', { class: 'fine', text: `Showing ${n0(from)}–${n0(to)} of ${n0(r.total)}` }),
      h('label', { class: 'fine per' }, 'Per page ', h('select', { 'aria-label': 'Candidates per page', onchange: (e) => { view.size = Number(e.target.value); localStorage.setItem('avg-size', view.size); goPage(1) } },
        ...SIZES.map((n) => h('option', { value: n, selected: n === view.size, text: String(n) })))),
      h('span', { class: 'btns' },
        h('button', { class: 'btn quiet small', type: 'button', disabled: pageNo <= 1, onclick: () => goPage(pageNo - 1) }, svg(ICON.back, 15), 'Previous'),
        h('span', { class: 'fine pg', text: `Page ${pageNo} of ${n0(pages)}` }),
        h('button', { class: 'btn quiet small', type: 'button', disabled: pageNo >= pages, onclick: () => goPage(pageNo + 1) }, 'Next', svg(ICON.arrow, 15)))))
}

/** The bar for acting on many candidates at once (up to 50 a time). */
function drawBulk() {
  const bar = document.getElementById('bulk-bar')
  if (!bar) return
  if (!view.sel.size || lay() !== 'list') { bar.replaceChildren(); return }
  const to = h('select', { 'aria-label': 'Move the selected candidates to' }, h('option', { value: '', text: 'Move to…' }), ...data.stages.map((s) => h('option', { value: s.key, text: s.label })))
  const apply = h('button', { class: 'btn primary small', type: 'button', text: 'Apply' })
  apply.addEventListener('click', async () => {
    if (!to.value) { to.focus(); return }
    const refs = [...view.sel]
    if (refs.length > 50) { flash('Move at most 50 candidates at a time.', true); return }
    if (!(await ask({ title: `${asksFirst(to.value) ? `Ask ${data.agency} to move` : 'Move'} ${plural(refs.length, 'candidate')} to ${stageLabel(to.value)}?`, text: asksFirst(to.value) ? `They stay at their present stage, and see nothing new, until ${data.agency} answers.` : to.value === 'declined' ? 'They leave your active pipeline. You can move them back later.' : 'Everyone selected moves at once.', ok: asksFirst(to.value) ? 'Send the request' : 'Move them', danger: to.value === 'declined' }))) return
    const r = await busy(apply, () => api('/client/candidates/bulk', { method: 'POST', body: { refs, stage: to.value }, checked: true }))
    if (r) { view.sel.clear(); const keep = data.demo; data = r; data.demo = keep; flash(asksFirst(to.value) ? `Request sent for ${plural(r.asked, 'candidate')}. ${data.agency} will answer it.` : `${plural(r.moved, 'candidate')} moved to ${stageLabel(to.value)}.`); refreshList() }
  })
  const items = view.list?.items || []
  const jobsSel = [...new Set(items.filter((x) => view.sel.has(x.ref)).map((x) => x.jobId))]
  const sched = mgr('interviews') ? h('button', { class: 'btn quiet small', type: 'button', title: jobsSel.length > 1 ? 'Choose candidates from one vacancy' : 'Schedule interviews for the selected candidates',
    disabled: jobsSel.length === 1 ? null : true, onclick: () => planInterviews({ job: jobsSel[0], refs: [...view.sel] }) }, svg(ICON.calendar, 15), 'Schedule interviews') : null
  bar.replaceChildren(h('div', { class: 'bulk' }, h('b', { text: `${n0(view.sel.size)} selected` }), to, apply, sched,
    h('button', { class: 'btn quiet small', type: 'button', text: 'Clear', onclick: () => { view.sel.clear(); drawCandidates() } })))
}

async function openCandidate(ref) {
  const back = `#candidates${qs({ job: view.job, stage: view.stage, q: view.q, sort: view.sort === 'recent' ? '' : view.sort, unreviewed: view.unreviewed ? '1' : '' })}`
  const p = panel('Candidate', h('p', { class: 'muted', text: 'Loading…' }), { onClose: () => { if (route().arg) history.replaceState(null, '', back) }, wide: true })
  let d
  try { d = await api(`/client/candidate/${encodeURIComponent(ref)}`) } catch (e) { p.setBody(h('p', { class: 'msg err', text: e.message })); return }
  p.setTitle?.(d.candidate.name)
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
    c.asked ? h('p', { class: 'fine' }, askedPill(c), ` ${data.agency} will answer. `, mgr('pipeline') ? h('button', { class: 'btn quiet small', type: 'button', onclick: () => takeBack(c), text: 'Take back the request' }) : null) : null,
    c.email || c.phone || c.cv ? h('div', { class: 'cd-contact' },
      c.email ? h('a', { class: 'btn quiet small', href: `mailto:${c.email}` }, svg(ICON.mail, 16), c.email) : null,
      c.phone ? h('a', { class: 'btn quiet small', href: `tel:${c.phone.replace(/\s/g, '')}` }, svg(ICON.phone, 16), c.phone) : null,
      c.cv ? h('a', { class: 'btn quiet small', href: `/api/p/client/cv/${c.ref}` }, svg(ICON.download, 16), 'Download CV') : null) : null,
    c.summary ? sec('Summary', h('p', { class: 'pre', text: c.summary })) : null,
    facts.length ? sec('Profile', h('dl', { class: 'facts' }, ...facts.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { class: 'pre', text: v })]))) : null,
    d.answers?.length ? sec('Application answers', h('dl', { class: 'facts' }, ...d.answers.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { class: 'pre', text: String(v) })]))) : null,
    d.message ? sec('Cover letter', h('p', { class: 'pre', text: d.message })) : null,
    sec('Interview', interviewBox(c, d)),
    manager() && data.policy?.messages?.on !== false ? sec('Messages', can('messages') ? messageBox(c, d, p) : locked('Messaging candidates')) : null,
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
    if (r) { const keep = data.demo; data = r; data.demo = keep; openCandidate(c.ref); refreshList(); flash('Note added.') }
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
  open.addEventListener('click', () => planInterviews({ job: c.jobId, refs: [c.ref], mode: offered.length ? 'choose' : 'fixed', title: `Interview: ${c.name}` }))
  return box
}

// ---------------- interviews ----------------

/** Interviews for many candidates at once: the same scheduler our team uses (scheduling.js). */
function planInterviews(preset = {}) {
  if (!mgr('interviews')) { flash(`Scheduling interviews isn’t included in your ${planName()} plan.`, true); return }
  const jobs = data.jobs.filter((j) => ['open', 'paused', 'closed'].includes(j.status))
  if (!jobs.length) { flash('Once a vacancy is live and has candidates, you can schedule interviews here.', true); return }
  openPlanner({
    call: (path, body) => api(path, { method: 'POST', body }),
    paths: { plan: '/client/interviews/plan' },
    btn: { primary: 'btn primary', quiet: 'btn quiet', small: 'small' }, icon: (n) => svg(ICON[n] || ICON.calendar, 18), toast: (t, bad) => flash(t, bad),
    jobs: jobs.map((j) => ({ id: j.id, title: j.title })),
    loadPeople: async (job) => {
      const r = await api(`/client/candidates?job=${job}&limit=200&sort=rating`)
      return r.items.filter((x) => !['hired', 'declined'].includes(x.stage))
        .map((x) => ({ ref: x.ref, name: x.name, note: [stageLabel(x.stage), x.interview ? `interview ${x.interview.booked ? 'booked' : 'offered'}` : ''].filter(Boolean).join(' · '), pre: ['shortlisted', 'interview'].includes(x.stage) && !x.interview?.booked }))
    },
    team: data.team.filter((t) => t.status !== 'disabled').map((t) => t.name || t.email), me: data.me.name || data.me.email, leadFixed: true, canEmail: true, max: 60,
    after: (r) => { if (r && r.ok) take(r); refreshList?.() },
  }, preset)
}
const calFor = (i) => calendarLinks({ uid: `slot-${i.id}`, title: `Interview: ${i.candidate.name} (${i.job})`, date: i.date, time: i.time, minutes: i.minutes,
  location: i.format === 'virtual' ? (i.link || 'Video call') : i.format === 'phone' ? 'Phone call' : i.location || '', details: [i.job, i.candidate.ref, i.link || ''].filter(Boolean).join(' · ') })

function interviews() {
  const up = data.interviews.filter((i) => i.date >= today())
  const past = data.interviews.filter((i) => i.date < today() && i.booked).reverse()
  const byDay = (list) => {
    const days = [...new Set(list.map((i) => i.date))]
    return days.map((d) => h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: day(d) }), h('span', { class: 'fine', text: ago(d) })),
      h('ul', { class: 'agenda' }, ...list.filter((i) => i.date === d).map(agendaItem))))
  }
  return h('div', { class: 'stack-lg' },
    pageHead('Interviews', 'Times you’ve offered, and the ones candidates have booked.',
      h('a', { class: 'btn quiet', href: '#settings/email' }, svg(ICON.calendar, 18), 'Calendar sync'),
      mgr('interviews') ? h('button', { class: 'btn primary', type: 'button', onclick: () => planInterviews() }, svg(ICON.plus, 18), 'Schedule interviews') : null),
    up.length ? h('div', { class: 'stack' }, ...byDay(up)) : empty('calendar', 'Nothing coming up', 'Schedule interviews for several candidates at once: give each a time, or let them choose one.', mgr('interviews') ? h('button', { class: 'btn primary', type: 'button', onclick: () => planInterviews() }, 'Schedule interviews') : h('a', { class: 'btn quiet', href: '#candidates', text: 'Go to candidates' })),
    past.length ? h('details', { class: 'card past' }, h('summary', { text: `Past interviews (${past.length})` }), h('ul', { class: 'agenda' }, ...past.map(agendaItem))) : null)
}

// ---------------- team ----------------

function team() {
  const row = (t) => h('li', { class: 'member' },
    avatar(t.name || t.email, t.photo),
    h('span', { class: 't' }, h('b', {}, t.name || t.email, t.me ? h('span', { class: 'fine', text: ' (you)' }) : null),
      h('small', { text: [t.title, t.email, t.status === 'disabled' ? 'paused' : t.lastSeen ? `last active ${ago(t.lastSeen)}` : 'hasn’t signed in yet'].filter(Boolean).join(' · ') })),
    manager() && !t.me ? h('span', { class: 'm-acts' },
      h('select', { 'aria-label': `${t.name || t.email}'s role`, onchange: async (e) => {
        if (!(await ask({ title: `Make ${t.name || t.email} a ${e.target.value}?`, text: e.target.value === 'viewer' ? 'Viewers can look at everything but change nothing.' : 'Managers can move candidates, post vacancies and change settings.', ok: 'Change role', icon: 'user' }))) { e.target.value = t.role; return }
        take(await busy(null, () => api(`/client/team/${t.id}`, { method: 'PATCH', body: { role: e.target.value, status: t.status } })), 'Role changed.')
      } },
        h('option', { value: 'manager', selected: t.role === 'manager', text: 'Manager' }), h('option', { value: 'viewer', selected: t.role === 'viewer', text: 'Viewer' })),
      h('button', { class: 'btn quiet small', type: 'button', text: t.status === 'disabled' ? 'Restore' : 'Pause', onclick: async (e) => (t.status === 'disabled' || await ask({ title: `Pause ${t.name || t.email}?`, text: 'They’re signed out and can’t sign in until you restore them. Their place in your plan is freed.', ok: 'Pause', danger: true })) && take(await busy(e.target, () => api(`/client/team/${t.id}`, { method: 'PATCH', body: { role: t.role, status: t.status === 'disabled' ? 'active' : 'disabled' } }))) }),
      h('button', { class: 'btn quiet small danger', type: 'button', text: 'Remove', onclick: async (e) => {
        if (!(await ask({ title: `Remove ${t.name || t.email}?`, text: 'They lose access to your hiring portal straight away. You can invite them again later.', ok: 'Remove', danger: true }))) return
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

// ---------------- account and plan ----------------

const FEATURE_NAMES = {
  postJobs: ['Post vacancies', 'Write a vacancy here; we check it and publish it.'], pipeline: ['Hiring pipeline', 'Move candidates between stages, one at a time or many at once.'],
  notes: ['Notes and ratings', 'Your team’s notes and star ratings on each candidate.'], interviews: ['Interview scheduling', 'Offer times; candidates book one themselves.'],
  messages: ['Message candidates', 'Email candidates from the portal, through our address.'], cvDownload: ['Download CVs', 'Open the CVs of candidates you see.'],
  fullAccess: ['Every applicant', 'See all applicants, not only those we shortlist (if we agree it with you).'], reports: ['Hiring reports', 'Applications a week, conversion and time to hire.'],
  export: ['Export to a spreadsheet', 'Download candidate lists as CSV.'], team: ['Team members', 'Invite colleagues as managers or viewers.'],
}

function planPage(arg = '') {
  const p = data.plan
  const used = data.team.filter((t) => t.status === 'active').length
  const on = Object.keys(FEATURE_NAMES).filter((k) => p.features[k]).length
  const plans = data.plans || []
  return h('div', { class: 'stack-lg' },
    pageHead('Plan & subscription', `What ${data.company.name} can do in this portal. ${data.agency} sets it up with you.`,
      h('a', { class: 'btn quiet', href: mailUs(p.expired ? 'renewing our plan' : 'changing our plan') }, svg(ICON.mail, 17), 'Talk to us about your plan')),
    h('div', { class: 'plan-hero card' },
      h('div', { class: 'ph-main' },
        h('span', { class: `pill ${p.expired ? 'bad' : p.custom ? 'custom' : 'ok'}`, text: p.expired ? 'Ended' : p.custom ? 'Custom agreement' : 'Standard subscription' }),
        h('h2', { text: `${p.name}${p.price && !p.custom ? ` · ${p.price}` : ''}` }),
        h('p', { class: 'fine', text: p.expired ? `Ended ${when(p.until)}. You have ${p.free} until it’s renewed.`
          : p.custom ? `Agreed with ${data.agency} for ${data.company.name}: based on ${p.name}, with tools or places set for you.${p.until ? ` Runs until ${when(p.until)}.` : ''}`
          : p.until ? `Paid until ${when(p.until)}.` : 'No end date.' })),
      h('div', { class: 'ph-stats' },
        h('div', {}, h('b', { text: `${used}/${p.seats}` }), h('small', { text: 'team places used' }), h('span', { class: 'mini-track' }, h('span', { style: `width:${Math.min(100, (used / Math.max(1, p.seats)) * 100)}%` }))),
        h('div', {}, h('b', { text: `${on}/${Object.keys(FEATURE_NAMES).length}` }), h('small', { text: 'tools included' })),
        h('div', {}, h('b', { text: data.company.access === 'full' ? 'All' : 'Shortlist' }), h('small', { text: 'applicants you see' })))),
    billingSection(arg),
    h('section', { class: 'card' }, h('h2', { text: 'Your tools' }),
      h('ul', { class: 'feat-grid' }, ...Object.entries(FEATURE_NAMES).map(([k, [l, d]]) => h('li', { class: p.features[k] ? 'on' : 'off' },
        h('span', { class: 'fi' }, svg(p.features[k] ? ICON.check : ICON.lock, 15)), h('span', {}, h('b', { text: l }), h('small', { text: p.features[k] ? d : `Not in your plan. ${d}` })))))),
    plans.length > 1 ? h('section', { class: 'card flush' }, h('div', { class: 'card-h pad-h' }, h('h2', { text: 'Standard plans' }), h('span', { class: 'fine', text: 'Need something in between? We agree custom plans too.' })),
      h('div', { class: 'table-wrap' }, h('table', { class: 'tbl plan-cmp' },
        h('thead', {}, h('tr', {}, h('th', { text: '' }), ...plans.map((x) => h('th', { class: x.key === p.key ? 'cur' : null }, h('b', { text: x.name }), h('small', { text: x.price || '' }), x.key === p.key ? h('span', { class: 'pill ok xs', text: 'Yours' }) : null)))),
        h('tbody', {},
          h('tr', {}, h('td', { text: 'Team places' }), ...plans.map((x) => h('td', { class: x.key === p.key ? 'cur' : null, text: String(x.seats) }))),
          ...Object.entries(FEATURE_NAMES).map(([k, [l]]) => h('tr', {}, h('td', { text: l }), ...plans.map((x) => h('td', { class: x.key === p.key ? 'cur' : null }, x.features?.[k] ? h('span', { class: 'yes' }, svg(ICON.check, 15)) : h('span', { class: 'no', text: '–' }))))))))) : null)
}

// ---------------- reports and export ----------------

// ---------------- billing: invoices, renewing the plan, paying by M-Pesa or card ----------------

const kes = (n, cur = 'KES') => `${cur} ${Math.round(Number(n) || 0).toLocaleString('en-GB')}`
const INV_LABEL = { open: ['Waiting for payment', 'warn'], paid: ['Paid', 'ok'], void: ['Cancelled', 'muted'], refunded: ['Refunded', 'muted'] }

/** Invoices and paying them, on Plan & subscription. Loads by itself; arg "paid=<ref>" is the way back from the card page. */
function billingSection(arg = '') {
  const head = () => h('div', { class: 'card-h' }, h('h2', { text: 'Invoices and payments' }))
  const box = h('section', { class: 'card bill', id: 'billing' }, head(), h('p', { class: 'fine', text: 'Loading…' }))
  let b = null
  const load = async () => {
    try { b = await api('/client/billing') } catch (x) { box.replaceChildren(head(), h('p', { class: 'fine', text: x.message })); return }
    draw()
  }
  const methodsReady = () => b.methods.mpesa || b.methods.card
  const draw = () => {
    const open = b.invoices.filter((i) => i.status === 'open')
    const past = b.invoices.filter((i) => i.status !== 'open')
    const row = (i) => h('li', { class: `inv${i.overdue ? ' late' : ''}` },
      h('div', { class: 'inv-t' }, h('b', { text: i.description }), h('small', { text: `${i.number} · ${i.status === 'paid' ? `Paid ${when(i.paid_at)}` : i.due_on ? `${i.overdue ? 'Was due' : 'Due'} ${when(i.due_on)}` : ''}` })),
      h('div', { class: 'inv-a' }, h('b', { text: kes(i.status === 'open' ? i.due : i.amount, i.currency) }),
        i.overdue ? h('span', { class: 'pill bad xs', text: 'Overdue' }) : h('span', { class: `pill ${INV_LABEL[i.status]?.[1] || ''} xs`, text: INV_LABEL[i.status]?.[0] || i.status })),
      h('div', { class: 'inv-act' },
        h('a', { class: 'btn quiet small', href: `/api/p/client/billing/${i.id}/pdf`, download: '', title: 'Download as PDF' }, svg(ICON.download, 15), i.status === 'paid' || i.status === 'refunded' ? 'Receipt' : 'PDF'),
        i.status === 'open' && b.canPay && methodsReady() ? h('button', { class: 'btn primary small', type: 'button', text: 'Pay now', onclick: () => payPanel(i) }) : null))
    // Nothing set up and nothing billed yet: no section at all.
    box.hidden = !methodsReady() && !b.invoices.length
    box.replaceChildren(...[
      h('div', { class: 'card-h' }, h('h2', { text: 'Invoices and payments' }),
        b.canPay && b.plans.length && methodsReady() ? h('button', { class: 'btn primary small', type: 'button', onclick: renewPanel }, svg(ICON.check, 16), data.plan.expired ? 'Renew your plan' : 'Renew or change plan') : null),
      b.methods.test ? h('p', { class: 'msg', text: 'Payments are in test mode: no real money moves.' }) : null,
      !methodsReady() ? h('p', { class: 'fine', text: `Paying online isn’t set up yet. ${b.note || `Contact ${data.agency} to pay by bank transfer.`}` }) : null,
      open.length ? h('ul', { class: 'inv-list' }, ...open.map(row)) : h('p', { class: 'fine', text: 'Nothing to pay right now.' }),
      past.length ? h('details', { class: 'inv-past' }, h('summary', { text: `Past invoices (${past.length})` }), h('ul', { class: 'inv-list' }, ...past.map(row))) : null,
      b.note && methodsReady() ? h('p', { class: 'fine inv-note', text: b.note }) : null].filter(Boolean))
  }

  // Renew or change plan: choose the plan and months, then pay.
  const renewPanel = () => {
    let plan = b.plans.find((x) => x.key === data.plan.key) || b.plans[0]
    let months = b.terms.includes(12) ? 12 : b.terms[b.terms.length - 1]
    const total = h('b', { class: 'renew-total' })
    // Changing plan while the current one has time left: that time carries over (same sum as the server's carryOver).
    const carry = h('p', { class: 'msg renew-carry', hidden: true })
    const carryText = () => {
      const c = b.current
      if (!c?.until || c.until <= c.today || c.key === plan.key || !c.monthly || !plan.monthly) return ''
      const left = Math.round((Date.parse(`${c.until}T12:00:00Z`) - Date.parse(`${c.today}T12:00:00Z`)) / 864e5)
      const days = Math.floor((left * c.monthly) / plan.monthly)
      const was = b.plans.find((x) => x.key === c.key)?.name || data.plan.name
      return days ? `Your ${left} unused day${left === 1 ? '' : 's'} of ${was} become${left === 1 ? 's' : ''} ${days} day${days === 1 ? '' : 's'} of ${plan.name}, added after the months you buy. Nothing paid is lost.` : ''
    }
    const planList = h('div', { class: 'renew-plans' })
    const monthList = h('div', { class: 'seg renew-months', role: 'group', 'aria-label': 'How many months' })
    const redraw = () => {
      planList.replaceChildren(...b.plans.map((x) => h('button', { type: 'button', class: `renew-plan${x.key === plan.key ? ' on' : ''}`, 'aria-pressed': String(x.key === plan.key), onclick: () => { plan = x; redraw() } },
        h('b', { text: x.name }), h('span', { text: `${kes(x.monthly, b.currency)} a month` }), h('small', { text: `${x.seats} team place${x.seats === 1 ? '' : 's'}${x.key === data.plan.key ? ' · your plan' : ''}` }))))
      monthList.style.gridTemplateColumns = `repeat(${b.terms.length}, 1fr)`
      monthList.replaceChildren(...b.terms.map((m) => h('button', { type: 'button', class: m === months ? 'on' : null, 'aria-pressed': String(m === months), text: `${m} month${m === 1 ? '' : 's'}`, onclick: () => { months = m; redraw() } })))
      total.textContent = kes(plan.monthly * months, b.currency)
      carry.textContent = carryText()
      carry.hidden = !carry.textContent
    }
    redraw()
    const go = h('button', { class: 'btn primary wide', type: 'button', text: 'Continue to payment' })
    const pnl = panel('Renew or change plan', h('div', { class: 'stack' },
      h('p', { class: 'fine', text: data.plan.until && !data.plan.expired ? `Your current plan runs until ${when(data.plan.until)}. Renewing the same plan adds the months after that date; a different plan starts when paid, and the time left on this one carries over.` : 'Your plan starts as soon as the payment goes through.' }),
      h('div', { class: 'field-l', text: 'Plan' }), planList,
      h('div', { class: 'field-l', text: 'How long' }), monthList,
      h('div', { class: 'renew-sum' }, h('span', { text: 'Total, including VAT' }), total),
      carry,
      go))
    go.addEventListener('click', async () => {
      const r = await busy(go, () => api('/client/billing/plan', { method: 'POST', body: { plan: plan.key, months }, checked: true }))
      if (!r) return
      pnl.close(true)
      await load()
      payPanel(r.invoice)
    })
  }

  // Paying one invoice.
  const payPanel = (i) => {
    let method = b.methods.mpesa ? 'mpesa' : 'card'
    const pnl = panel(`Pay ${i.number}`, h('div'))
    const show = () => {
      const phone = h('input', { type: 'tel', inputmode: 'tel', autocomplete: 'tel', placeholder: '0712 345 678', value: localStorage.getItem('avg-mpesa') || '' })
      const go = h('button', { class: 'btn primary wide', type: 'button', text: method === 'mpesa' ? 'Send the prompt to my phone' : 'Continue to the card page' })
      go.addEventListener('click', async () => {
        if (method === 'card') { const r = await busy(go, () => api(`/client/billing/${i.id}/card`, { method: 'POST', body: {}, checked: true })); if (r) location.assign(r.url); return }
        if (!phone.value.trim()) { phone.focus(); return }
        localStorage.setItem('avg-mpesa', phone.value.trim())
        const r = await busy(go, () => api(`/client/billing/${i.id}/mpesa`, { method: 'POST', body: { phone: phone.value }, checked: true }))
        if (r) waitFor(r.reference, phone.value.trim())
      })
      pnl.setBody(h('div', { class: 'stack' },
        h('div', { class: 'pay-sum' }, h('span', { text: i.description }), h('b', { text: kes(i.due, i.currency) })),
        b.methods.mpesa && b.methods.card ? h('div', { class: 'pay-methods' }, ...[['mpesa', 'M-Pesa', 'A prompt on your phone'], ['card', 'Card', 'Visa or Mastercard']].map(([k, t, sub]) =>
          h('button', { type: 'button', class: `pay-m${method === k ? ' on' : ''}`, 'aria-pressed': String(method === k), onclick: () => { method = k; show() } }, h('b', { text: t }), h('small', { text: sub })))) : null,
        method === 'mpesa' ? h('label', {}, 'M-Pesa number', phone, h('span', { class: 'hint', text: 'You’ll get a prompt on this phone. Enter your M-Pesa PIN to pay.' })) : h('p', { class: 'fine', text: 'You’ll pay on Paystack’s secure page, then come back here.' }),
        go))
    }
    // Waiting for the PIN: the server hears from Safaricom, and the page asks every few seconds.
    const waitFor = (ref, phone) => {
      let stop = false
      const status = h('p', { class: 'fine center', text: 'Waiting for your PIN…' })
      pnl.setBody(h('div', { class: 'stack pay-wait' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('h3', { text: 'Check your phone' }),
        h('p', { class: 'center', text: `We sent a payment prompt to ${phone}. Enter your M-Pesa PIN to pay ${kes(i.due, i.currency)}.` }), status,
        h('button', { class: 'btn quiet wide', type: 'button', text: 'Close', onclick: () => { stop = true; pnl.close() } })))
      const started = Date.now()
      const tick = async () => {
        if (stop || !document.body.contains(pnl.el)) return
        const r = await api(`/client/billing/payment/${ref}`).catch(() => null)
        const st = r?.payment?.status
        if (st === 'paid') { done(r); return }
        if (st === 'failed') { pnl.setBody(h('div', { class: 'stack pay-wait' }, h('h3', { text: 'The payment didn’t go through' }), h('p', { class: 'center', text: r.payment.failure || 'It was cancelled or timed out.' }), h('button', { class: 'btn primary wide', type: 'button', text: 'Try again', onclick: show }))); return }
        if (Date.now() - started > 150000) { status.textContent = 'Still waiting. If you paid, it will show here shortly, and you’ll get a receipt by email.'; return }
        setTimeout(tick, 4000)
      }
      setTimeout(tick, 5000)
    }
    const done = (r) => {
      pnl.setBody(h('div', { class: 'stack pay-wait ok' }, h('span', { class: 'pay-ok' }, svg(ICON.check, 30)), h('h3', { text: 'Thank you. Payment received.' }),
        h('p', { class: 'center', text: `${kes(r.payment.amount, r.payment.currency)}${r.payment.receipt ? ` · receipt ${r.payment.receipt}` : ''}. A receipt is on its way by email.` }),
        h('button', { class: 'btn primary wide', type: 'button', text: 'Done', onclick: () => { pnl.close(); location.reload() } })))
    }
    show()
  }

  // Back from the card page: confirm with the server.
  const back = arg.match(/^paid=([A-Za-z0-9-]{6,40})$/)
  if (back) {
    history.replaceState(null, '', '#plan')
    api(`/client/billing/payment/${back[1]}`).then((r) => {
      if (r.payment.status === 'paid') flash(`Thank you. ${kes(r.payment.amount, r.payment.currency)} received for ${r.invoice.number}.`)
      else if (r.payment.status === 'failed') flash(`The card payment didn’t go through: ${r.payment.failure || 'please try again'}.`, true)
      else flash('Your card payment is being confirmed. It will show here shortly.')
    }).catch(() => {})
  }
  load()
  return box
}

function reports() {
  if (!can('reports')) return h('div', { class: 'stack-lg' }, pageHead('Reports', ''), locked('Hiring reports'))
  const k = data.counts
  const reached = (k.byStage.interview || 0) + (k.byStage.offer || 0) + (k.byStage.hired || 0)
  const offers = (k.byStage.offer || 0) + (k.byStage.hired || 0)
  const weeks = data.weekly.map((n, i) => ({ n, end: Date.now() - (7 - i) * 7 * 864e5 }))
  const max = Math.max(1, ...weeks.map((w) => w.n))
  const rate = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–')
  const rows = data.jobs.filter((j) => j.status !== 'pending' && j.status !== 'draft')
  return h('div', { class: 'stack-lg' },
    pageHead('Reports', 'How hiring is going across your vacancies.', can('export') && k.total ? h('button', { class: 'btn quiet', type: 'button', onclick: exportCsv }, svg(ICON.download, 16), 'Export candidates') : null),
    h('div', { class: 'kpis' },
      kpi(n0(k.total), 'Candidates', { icon: 'file', note: `${n0(k.week)} this week` }),
      kpi(n0(reached), 'Reached interview', { icon: 'calendar', note: `${rate(reached, k.total)} of candidates` }),
      kpi(n0(offers), 'Offers made', { icon: 'spark', note: `${rate(k.byStage.hired || 0, offers)} accepted` }),
      kpi(data.hires.days === null ? '–' : `${data.hires.days} d`, 'Average time to hire', { icon: 'clock', note: data.hires.n ? `from ${plural(data.hires.n, 'hire')}` : 'no hires yet' })),
    h('section', { class: 'card' }, h('h2', { text: 'Candidates a week' }), h('p', { class: 'fine', text: data.company.access === 'full' ? 'Applications received, last 8 weeks.' : 'Candidates shared with you, by application date, last 8 weeks.' }),
      h('div', { class: 'bars', role: 'img', 'aria-label': weeks.map((w) => `${day(new Date(w.end).toISOString())}: ${w.n}`).join(', ') },
        ...weeks.map((w) => h('div', { class: 'bar' }, h('span', { class: 'v', text: n0(w.n) }), h('span', { class: 'b', style: `height:${Math.max(3, (w.n / max) * 100)}%` }), h('small', { text: new Date(w.end).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }))))),
    h('section', { class: 'card flush' }, h('div', { class: 'card-h pad-h' }, h('h2', { text: 'By vacancy' })), h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Vacancy' }), h('th', { text: 'Candidates' }), ...data.stages.filter((s) => s.key !== 'new').map((s) => h('th', { text: s.label })), h('th', { text: 'To interview' }))),
      h('tbody', {}, ...rows.map((j) => h('tr', { onclick: () => go(`candidates?job=${j.id}`) },
        h('td', {}, h('b', { text: j.title }), h('small', { class: 'fine', text: ` ${j.statusLabel}` })), h('td', { 'data-l': 'Candidates', text: n0(j.visible) }),
        ...data.stages.filter((s) => s.key !== 'new').map((s) => h('td', { 'data-l': s.label, text: n0(j.byStage[s.key]) })),
        h('td', { 'data-l': 'To interview', text: rate((j.byStage.interview || 0) + (j.byStage.offer || 0) + (j.byStage.hired || 0), j.visible) }))))))))
}

/** Downloads the candidates in view (vacancy, stage and search) as a spreadsheet, built on the server. */
function exportCsv() {
  if (data.demo) { flash('Exports aren’t available in the demo.', true); return }
  location.href = `/api/p/client/export${qs({ job: view.job, stage: route().page === 'candidates' ? view.stage : '', q: route().page === 'candidates' ? view.q : '' })}`
}

// ---------------- settings ----------------

const EVENT_NAMES = {
  application: ['New applications', 'Each time someone applies for one of your vacancies (if you see every applicant).'],
  shared: ['Candidates we share', `When ${'{agency}'} shortlists a candidate for you.`],
  reply: ['Candidates’ replies', 'When a candidate answers an email about the job; the reply is included if your plan has messaging.'],
  booking: ['Interview bookings', 'When a candidate books one of the interview times offered, or cancels it.'],
  offer: ['Offer answers', 'When a candidate accepts or declines an offer, and our answer when you ask for Offer or Hired.'],
  withdrawn: ['Withdrawals', 'When a candidate you are considering withdraws their application.'],
  vacancy: ['Vacancy updates', `When a vacancy you posted goes live, is closed, or ${'{agency}'} sends it back for changes, and when wording changes you asked for are decided.`],
}
const eventName = (k) => [EVENT_NAMES[k][0], EVENT_NAMES[k][1].replace('{agency}', data.agency)]

/** Saves the person's own settings and keeps the answer. */
async function saveMe(path, body, btn = null, msg = 'Saved.') {
  const r = await busy(btn, () => api(path, { method: 'POST', body }))
  if (r) { Object.assign(data.me, { photo: r.photo, title: r.title, phone: r.phone, display: r.display, mail: r.mail, summary: r.summary, quiet: r.quiet, name: r.name ?? data.me.name }); if (msg) flash(msg) }
  return r || false
}

/** Settings the pages expect, filled in where an account doesn't have them yet (older or demo accounts). */
function settingsDefaults() {
  data.me.display = { density: 'comfortable', side: 'full', layout: 'list', size: 25, confirm: 'all', ...(data.me.display || {}) }
  data.me.mail = { to: '', copyMe: false, ...(data.me.mail || {}), notify: { ...(data.me.mail?.notify || {}) } }
  const cs = data.company.settings || {}
  data.company.settings = { about: '', website: '', inbox: '', signature: '', ...cs, inboxEvents: { ...(cs.inboxEvents || {}) },
    reports: { daily: false, weekly: false, monthly: false, recipients: [], csv: false, ...(cs.reports || {}) } }
  data.password ||= { set: false, at: null, username: null }
}

/** Parts of Settings our team switched off for this company: "ai", or a tab as "notifications/phone". */
const switchedOff = (part) => (data.hiddenSettings || []).includes(part)

function settingsPage(arg) {
  settingsDefaults()
  // Sections marked dev are still being built (settings-preview.js): they can be looked around, not saved yet.
  const pre = previewSections({ data, href: (section, tab) => `#settings/${section}${tab ? `/${tab}` : ''}`, summaryTab, quietTab })
  const you = 'Your account', co = 'Company', tools = 'Hiring tools', more = 'More'
  const tabs = [
    // items: the parts of a section, listed in the menu when it is open (#settings/<section>/<part>).
    { group: you, key: 'profile', label: 'Profile', icon: 'user', hint: 'Who you are to your team and candidates.', items: [['photo', 'Your photo'], ['about', 'About you'], ['access', 'Your access']], body: profileTab },
    { group: you, key: 'email', label: 'Email & calendar', icon: 'mail', hint: 'Where your emails go, and your calendar.',
      items: [['address', 'Your email'], ['alerts', 'What to email me about'], ['candidates', 'Messages to candidates'], ['calendar', 'Calendar sync'], ...(moreWays().length ? [['more', 'More ways']] : [])], body: emailTab },
    { group: you, ...pre.notifications },
    { group: you, key: 'display', label: 'Display', icon: 'sliders', hint: 'How the portal looks for you.', items: [['look', 'Density & menu'], ['lists', 'Candidate lists']], body: () => h('div', { class: 'stack' }, part('look', displayCard(data.me.display)), part('lists', setCard('Candidate lists', 'How candidates show for you.',
      setRow('Candidates view', 'How the candidates page opens.', choice(data.me.display.layout, [['list', 'List'], ['board', 'Board']], 'Candidates view', async (v) => { const r = await saveDisplay({ layout: v }); if (r) { view.layout = v; localStorage.setItem('avg-board', v); view.listKey = '' } return r })),
      setRow('Rows per page', 'In the candidates list.', choice(data.me.display.size, SIZES.map((n) => [n, String(n)]), 'Rows per page', async (v) => { const r = await saveDisplay({ size: v }); if (r) { view.size = v; localStorage.setItem('avg-size', v); view.listKey = '' } return r }))))) },
    { group: you, key: 'security', label: 'Sign-in & security', icon: 'lock', hint: 'Your password and where you’re signed in.', items: [['password', 'Password'], ['signout', 'Signing out']],
      body: () => { const [pw, out] = securityCards(data.password, data.me.email, '/client/password', (r) => take(r, 'Saved.')); return h('div', { class: 'stack' }, part('password', pw), part('signout', out)) } },
    { group: co, key: 'company', label: 'Company', icon: 'building', hint: 'Your company as candidates and our team see it.', items: [['logo', 'Logo'], ['details', 'Company details'], ['inbox', 'Hiring inbox']], body: companyTab },
    { group: co, key: 'reports', label: 'Reports', icon: 'download', hint: 'Hiring reports sent by email.', items: [['schedule', 'When and who']], body: reportsTab },
    { group: co, ...pre.careers },
    { group: tools, ...pre.scorecards },
    { group: tools, ...pre.offers },
    { group: tools, ...pre.ai },
    { group: more, ...pre.integrations },
    { group: more, ...pre.soon },
  ].filter((t) => !switchedOff(t.key)) // what the team switched off isn't in the menu
  return settingsLayout({ tabs, current: arg || 'profile', sub: `Your own settings, and ${data.company.name}’s. Sections with a dot are previews, still being built: you can look around, but nothing you choose there is saved.` })
}

function profileTab() {
  const me = data.me
  const f = (name, label, attrs = {}) => h('label', {}, h('span', { class: 'lbl', text: label }), h('input', { name, maxlength: attrs.max || 120, value: attrs.value ?? '', type: attrs.type || 'text', required: attrs.required, autocomplete: attrs.auto }))
  const save = h('button', { class: 'btn primary', type: 'submit', text: 'Save profile' })
  const form = h('form', { class: 'set-form' },
    h('div', { class: 'grid2' }, f('name', 'Full name', { value: me.name || '', required: true, auto: 'name' }), f('title', 'Job title', { value: me.title, max: 80, auto: 'organization-title' }),
      f('phone', 'Phone', { value: me.phone, type: 'tel', max: 40, auto: 'tel' }), h('label', {}, h('span', { class: 'lbl', text: 'Email (sign-in)' }), h('input', { value: me.email, disabled: true }))),
    h('div', { class: 'set-foot' }, save))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!form.reportValidity()) return
    if (await saveMe('/me/profile', Object.fromEntries(new FormData(form).entries()), save, 'Profile saved.')) render()
  })
  return h('div', { class: 'stack' },
    part('photo', setCard('Your photo', 'Shown to your colleagues in the portal, and next to your notes.',
      photoPicker({ src: me.photo, name: me.name || me.email, onSave: async (d) => { const r = await saveMe('/me/photo', { data: d }, null, ''); if (r) render(); return r } }))),
    part('about', setCard('About you', 'Your name and job title appear on messages you send to candidates.', form)),
    part('access', setCard('Your access', '', setRow('Role', me.role === 'manager' ? 'You can change candidates, vacancies and settings.' : 'You can look at everything, without changing anything.', h('span', { class: 'pill', text: me.role === 'manager' ? 'Hiring manager' : 'Viewer' })),
      setRow('What you see', accessNote(), h('a', { class: 'btn quiet small', href: '#plan', text: 'Plan & subscription' })),
      setRow('Profiles', 'Also looking for work? Use the same sign-in.', profileSwitch('btn quiet small')))))
}

function companyTab() {
  const cs = data.company.settings
  const edit = manager()
  const f = (name, label, attrs = {}) => h('label', { class: attrs.wide ? 'span2' : null }, h('span', { class: 'lbl' }, label, attrs.hint ? h('small', { text: attrs.hint }) : null),
    attrs.rows ? h('textarea', { name, rows: attrs.rows, maxlength: attrs.max, value: cs[name] || '', disabled: !edit, placeholder: attrs.ph })
      : h('input', { name, type: attrs.type || 'text', maxlength: attrs.max, value: cs[name] || '', disabled: !edit, placeholder: attrs.ph }))
  const save = h('button', { class: 'btn primary', type: 'submit', text: 'Save company details' })
  const form = h('form', { class: 'set-form' },
    h('div', { class: 'grid2' }, h('label', {}, h('span', { class: 'lbl', text: 'Company name' }), h('input', { value: data.company.name, disabled: true })),
      f('website', 'Website', { max: 200, ph: 'company.com' })),
    f('about', 'About the company', { rows: 3, max: 1000, ph: 'A few lines candidates and our team can read about you.' }),
    f('signature', 'Email signature', { rows: 3, max: 500, hint: ' {name} becomes the sender’s name', ph: '{name}\nHiring team, Your Company Ltd\n+254 …' }),
    edit ? h('div', { class: 'set-foot' }, save) : h('p', { class: 'fine', text: 'Only a hiring manager can change these.' }))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const body = Object.fromEntries(new FormData(form).entries())
    take(await busy(save, () => api('/client/company', { method: 'POST', body })), 'Company details saved.')
  })
  return h('div', { class: 'stack' },
    part('logo', setCard('Logo', `Shown at the top of your portal${edit ? '' : '. Only a hiring manager can change it'}.`,
      photoPicker({ src: data.company.logo, name: data.company.name, logo: true, readOnly: !edit, onSave: async (d) => { const r = await busy(null, () => api('/client/company', { method: 'POST', body: { logo: d } })); if (r) { const keep = data.demo; data = r; data.demo = keep; render() } return r } }))),
    part('details', setCard('Company details', 'Your name is set by our team; ask us to change it.', form)),
    part('inbox', setCard('Hiring inbox', 'A shared address, such as hr@yourcompany.com, that hears about your candidates as well as each person’s own email.',
      hiringInbox(edit))))
}

function hiringInbox(edit) {
  const cs = data.company.settings
  const input = h('input', { type: 'email', maxlength: 254, value: cs.inbox, placeholder: 'hr@yourcompany.com', disabled: !edit, 'aria-label': 'Hiring inbox address' })
  const save = h('button', { class: 'btn quiet small', type: 'button', text: 'Save address', disabled: !edit })
  save.addEventListener('click', async () => {
    if (input.value && !input.checkValidity()) { input.reportValidity(); return }
    if (!input.value && cs.inbox && !(await ask({ title: 'Stop using the hiring inbox?', text: `${cs.inbox} will no longer get emails about your candidates.`, ok: 'Stop', danger: true }))) return
    take(await busy(save, () => api('/client/company', { method: 'POST', body: { inbox: input.value.trim() } })), input.value ? 'Hiring inbox saved.' : 'Hiring inbox removed.')
  })
  return h('div', {},
    setRow('Address', 'Leave it empty if you don’t have one.', input, save),
    ...Object.keys(EVENT_NAMES).map((k) => setRow(...eventName(k), toggle(cs.inboxEvents[k], eventName(k)[0], async (on) => {
      if (!cs.inbox) { flash('Add the hiring inbox address first.', true); return false }
      const r = await busy(null, () => api('/client/company', { method: 'POST', body: { inboxEvents: { [k]: on } } }))
      if (r) { const keep = data.demo; data = r; data.demo = keep; flash('Saved.') }
      return r || false
    }, !edit || !cs.inbox))))
}

/** Previews listed under Email & calendar → More ways, without those switched off. */
const moreWays = () => [
  ['integrations', 'Send from your own mailbox', 'Connect Gmail or Outlook.', 'integrations/mail'],
].filter(([part]) => !switchedOff(part))

function emailTab() {
  const m = data.me.mail
  const to = h('input', { type: 'email', maxlength: 254, value: m.to, placeholder: data.me.email, 'aria-label': 'Send my emails to' })
  const saveTo = h('button', { class: 'btn quiet small', type: 'button', text: 'Save' })
  saveTo.addEventListener('click', async () => {
    if (to.value && !to.checkValidity()) { to.reportValidity(); return }
    if (to.value.trim() && to.value.trim() !== m.to && !(await ask({ title: `Send your emails to ${to.value.trim()}?`, text: 'Alerts about candidates and copies of your messages will go there instead of your sign-in address. You still sign in with your sign-in address.', ok: 'Use this address', icon: 'mail', risky: false }))) return
    if (await saveMe('/me/prefs', { mail: { to: to.value.trim() } }, saveTo)) render()
  })
  const test = h('button', { class: 'btn quiet small', type: 'button' }, svg(ICON.mail, 15), 'Send a test')
  test.addEventListener('click', async () => { const r = await busy(test, () => api('/me/test-mail', { method: 'POST' })); if (r) flash(`Test email sent to ${r.to}. Check your inbox (and spam folder).`) })
  const setEvent = (k) => async (on) => !!(await saveMe('/me/prefs', { mail: { to: m.to, copyMe: m.copyMe, notify: { [k]: on } } }))
  return h('div', { class: 'stack' },
    part('address', setCard('Your email', 'Use your own mailbox: alerts about your candidates and copies of your messages arrive where you choose.',
      setRow('Send my emails to', `Empty: your sign-in address, ${data.me.email}.`, to, saveTo),
      setRow('Check it works', 'We send one email to the address above.', test))),
    part('alerts', setCard('What to email me about', 'Each person chooses for themselves. Nothing here changes what candidates receive.',
      ...Object.keys(EVENT_NAMES).map((k) => setRow(...eventName(k), toggle(m.notify[k], eventName(k)[0], setEvent(k)))),
      switchedOff('notifications') || (switchedOff('notifications/summary') && switchedOff('notifications/quiet')) ? null
        : setRow('When they arrive', arrivalText(), h('a', { class: 'btn quiet small', href: `#settings/notifications/${switchedOff('notifications/summary') ? 'quiet' : 'summary'}`, text: 'Change' })))),
    part('candidates', setCard('Messages to candidates', `You write in the portal; candidates get it from ${data.agency}’s address with your name and signature, and their replies come back to the portal (and to you, if “Candidates’ replies” is on).`,
      setRow('Send me a copy', 'A copy of each message you send, to your email.', toggle(m.copyMe, 'Send me a copy', async (on) => !!(await saveMe('/me/prefs', { mail: { to: m.to, copyMe: on, notify: m.notify } })))),
      setRow('Signature', 'Set by a hiring manager under Company.', h('a', { class: 'btn quiet small', href: '#settings/company/details', text: 'Edit signature' })))),
    part('calendar', setCard('Calendar sync', 'Your company’s interviews in Google Calendar, Outlook or Apple Calendar, kept up to date by themselves.',
      calendarSync({ call: (path, body, method) => api(path, method === 'GET' ? {} : { method, body: body || {} }), path: '/me/calendar', btn: { primary: 'btn primary small', quiet: 'btn quiet small', small: '' },
        toast: (t, bad) => flash(t, bad), confirm: (t) => ask({ title: t, ok: 'Yes, continue', risky: false }) }))),
    moreWays().length ? part('more', setCard('More ways', 'Previews of what’s coming.',
      ...moreWays().map(([, name, hint, to]) => setRow(name, hint, h('a', { class: 'btn quiet small', href: `#settings/${to}`, text: 'Preview' }))))) : null)
}

// ---------- Settings → Notifications: when alert emails arrive (the server's rules: src/mail-timing.ts) ----------

const HOURS = [...Array(24)].map((_, i) => `${String(i).padStart(2, '0')}:00`)
/** What applies to this person: their own choice, or what our team set to start with. */
const mySummary = () => (data.policy.summary.on ? data.me.summary ?? { freq: data.policy.summary.freq, at: data.policy.summary.at, interviews: true } : { freq: 'instant', at: data.policy.summary.at, interviews: false })
const myQuiet = () => { const q = (data.policy.quiet.ownHours && data.me.quiet) || data.policy.quiet; return { on: q.on, from: q.from, to: q.to, weekends: q.weekends } }
const inQuiet = (q, t) => q.on && (q.from < q.to ? t >= q.from && t < q.to : t >= q.from || t < q.to)
const quietText = (q) => `${q.from} to ${q.to}${q.weekends ? ', and all weekend' : ''}`
function arrivalText() {
  const s = mySummary(), q = myQuiet()
  return `${s.freq === 'instant' ? 'As they happen' : `In one summary, ${s.freq === 'daily' ? 'every day' : 'on Mondays'} at ${s.at}`}${q.on ? `. Quiet hours: ${quietText(q)}` : ''}.`
}
const timeSelect = (value, options, label, onChange) => {
  const el = h('select', { 'aria-label': label }, ...options.map((t) => h('option', { value: t, text: t })))
  el.value = value
  el.addEventListener('change', async () => { const was = value; if (await onChange(el.value)) value = el.value; else el.value = was })
  return el
}

function summaryTab() {
  let now = mySummary()
  const save = async (change) => {
    const was = now
    now = { ...now, ...change }
    const r = await saveMe('/me/prefs', { summary: now })
    if (!r) now = was
    draw()
    return !!r
  }
  const at = timeSelect(now.at, HOURS.slice(5, 20), 'Summary time', (v) => save({ at: v }))
  const interviews = toggle(now.interviews, 'Interviews coming up', (on) => save({ interviews: on }))
  const note = h('p', { class: 'fine', style: 'margin-top:12px', 'aria-live': 'polite' })
  const draw = () => {
    const off = now.freq === 'instant', q = myQuiet(), to = data.me.mail.to || data.me.email
    at.disabled = interviews.disabled = off
    note.textContent = off ? `Each alert goes to ${to} as it happens${q.on ? ', or when your quiet hours end' : ''}.`
      : `Sent to ${to} ${now.freq === 'daily' ? 'every day' : 'on Mondays'} at ${now.at}, when there is something new. On a day with nothing new, no email is sent.${
        inQuiet(q, now.at) ? ` ${now.at} is in your quiet hours, so it arrives when they end, at ${q.to}.` : ''}${q.on && q.weekends && now.freq === 'daily' ? ' Nothing is sent at the weekend; it waits until Monday.' : ''}`
  }
  draw()
  return h('div', { class: 'stack' },
    setCard('How often', 'For the alerts you chose under Email & calendar.',
      setRow('Send me', 'Each alert as it happens, or one email with everything new.', choice(now.freq, [['instant', 'As it happens'], ['daily', 'Once a day'], ['weekly', 'Once a week']], 'How often', (v) => save({ freq: v }))),
      setRow('At', 'Nairobi time.', at),
      setRow('Interviews coming up', 'Lists today’s interviews in the daily summary, and the next 7 days’ in the weekly one.', interviews),
      note),
    setCard('What’s in it', '',
      setRow('Your alerts', 'The summary has the alerts you switched on: new candidates, replies, bookings, offers and so on.', h('a', { class: 'btn quiet small', href: '#settings/email/alerts', text: 'Choose alerts' })),
      setRow('What can’t wait', `An interview that starts before the summary is due is emailed straight away. ${data.company.settings.inbox ? 'So is everything sent to your company’s hiring inbox.' : 'A shared hiring inbox, if your company adds one, always hears straight away.'}`)))
}

function quietTab() {
  const still = setRow('What still arrives', 'Sign-in codes, hiring reports, copies of messages you send, and an interview that starts before quiet hours end. The hiring inbox, if your company has one, hears straight away.')
  if (!data.policy.quiet.ownHours) {
    const q = myQuiet()
    return h('div', { class: 'stack' }, setCard('Quiet hours', `Set by ${data.agency} for your company. Alert emails wait until they end.`,
      setRow('Quiet hours', q.on ? `${quietText(q)}, Nairobi time.` : 'Off.', h('span', { class: 'pill', text: q.on ? 'On' : 'Off' })), still))
  }
  let now = myQuiet()
  const save = async (change) => {
    const was = now
    now = { ...now, ...change }
    const r = await saveMe('/me/prefs', { quiet: now })
    if (!r) now = was
    draw()
    return !!r
  }
  const from = timeSelect(now.from, HOURS, 'Quiet hours from', (v) => save({ from: v }))
  const to = timeSelect(now.to, HOURS, 'Quiet hours until', (v) => save({ to: v }))
  const weekends = toggle(now.weekends, 'Weekends too', (on) => save({ weekends: on }))
  const note = h('p', { class: 'fine', style: 'margin-top:12px', 'aria-live': 'polite' })
  const draw = () => {
    from.disabled = to.disabled = weekends.disabled = !now.on
    note.textContent = now.on ? `No alert emails from ${quietText(now)}. What happens in those hours comes in one email when they end.` : 'Off: alerts can arrive at any hour.'
  }
  draw()
  return h('div', { class: 'stack' }, setCard('Quiet hours', 'Alert emails wait until the hours you choose have ended.',
    setRow('Pause my alerts', 'Every day, between the times below.', toggle(now.on, 'Quiet hours', (on) => save({ on }))),
    setRow('From', 'Nairobi time.', from), setRow('Until', '', to),
    setRow('Weekends too', 'All of Saturday and Sunday.', weekends), note), setCard('Good to know', '', still))
}

function reportsTab() {
  if (!can('reports')) return setCard('Hiring reports by email', '', locked('Hiring reports'))
  const r = data.company.settings.reports
  return h('div', { class: 'stack' }, part('schedule', setCard('Hiring reports by email', 'Your pipeline, new applications, live vacancies and the interviews coming up, sent to the people you choose.',
    reportSchedule({
      value: r, editable: manager(), csv: can('export'), btn: { primary: 'btn primary', quiet: 'btn quiet', small: 'small' }, toast: (t, bad) => flash(t, bad),
      contents: 'Anyone: your team, your hiring inbox, or a director who doesn’t use the portal.', readOnlyNote: 'A hiring manager at your company can change this.',
      save: async (d) => { const res = await api('/client/company', { method: 'POST', body: { reports: d } }); if (res?.ok) take(res) },
    }))))
}

/** The conversation with a candidate (what your company sent from here, and their replies), and a box to write. */
function messageBox(c, d, p) {
  const text = h('textarea', { rows: 4, maxlength: 5000, placeholder: `Write to ${c.name.split(/\s+/)[0]}…`, 'aria-label': 'Message' })
  const send = h('button', { class: 'btn primary small', type: 'submit', text: 'Send email' })
  const form = h('form', { class: 'note-form' }, text, h('div', { class: 'nf-foot' }, h('span', { class: 'fine', text: `Sent from ${data.agency}’s address, signed with your name. Their replies show here.` }), send))
  const drafter = d.draftBy ? draftTool(c, d, text) : null
  if (drafter) form.prepend(drafter)
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const gap = text.value.match(/\[[^\]\n]{2,80}\]/)
    if (gap && !(await ask({ title: 'Send it with a gap?', text: `The message still has ${gap[0]} in it.`, ok: 'Send anyway', cancel: 'Go back' }))) return
    const r = await busy(send, () => api(`/client/candidate/${c.ref}/message`, { method: 'POST', body: { body: text.value } }))
    if (r) {
      flash(`Your message to ${c.name} is on its way.`)
      // Show it in the conversation.
      const fresh = await api(`/client/candidate/${encodeURIComponent(c.ref)}`).catch(() => null)
      if (fresh) p.setBody(candidateDetail(fresh, p)); else text.value = ''
    }
  })
  const list = (d.conversation || []).map((m) => h('li', { class: `msg-item ${m.from}` },
    h('div', { class: 'msg-meta' }, h('b', { text: m.from === 'them' ? m.author : `${m.author} (your company)` }), h('span', { class: 'fine', text: ` · ${ago(m.at)}` })),
    h('p', { class: 'pre', text: m.body })))
  return h('div', { class: 'stack' }, list.length ? h('ul', { class: 'msg-list' }, ...list) : null, form)
}

/** “Draft with AI” above the message box: how it should sound, what it should say, then the draft to check. */
function draftTool(c, d, text) {
  const own = data.policy?.ai?.ownTone !== false
  let tone = own ? localStorage.getItem('avg-tone') || data.policy?.ai?.tone || 'warm' : data.policy.ai.tone
  const wrote = (d.conversation || []).some((m) => m.from === 'them')
  const hint = h('input', { type: 'text', maxlength: 600, 'aria-label': 'What should it say?', placeholder: wrote ? 'What should it say? (optional)' : 'What should it say?' })
  const go = h('button', { class: 'btn quiet small', type: 'button' }, svg(ICON.spark, 15), 'Write a draft')
  const out = h('div', { class: 'draft-note', 'aria-live': 'polite' })
  const box = h('div', { class: 'draft-box', hidden: true },
    h('div', { class: 'draft-row' }, hint, own ? choice(tone, [['warm', 'Warm'], ['formal', 'Formal'], ['brief', 'Brief']], 'Tone', (v) => { tone = v; localStorage.setItem('avg-tone', v); return true }) : null, go),
    h('p', { class: 'fine', text: `${d.draftBy} is sent ${wrote ? 'this conversation, ' : ''}the candidate’s first name, the vacancy and any booked interview. Nothing goes to the candidate until you press Send.` }), out)
  const open = h('button', { class: 'btn quiet small draft-open', type: 'button', 'aria-expanded': 'false', onclick: () => { box.hidden = !box.hidden; open.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) hint.focus() } }, svg(ICON.spark, 15), 'Draft with AI')
  const write = async () => {
    if (!wrote && !hint.value.trim()) { hint.focus(); out.replaceChildren(h('p', { class: 'fine', text: 'Say in a few words what the message should be about.' })); return }
    const before = text.value
    out.replaceChildren(h('p', { class: 'fine', text: 'Writing… this takes a few seconds.' }))
    const r = await busy(go, () => api(`/client/candidate/${c.ref}/draft`, { method: 'POST', body: { tone, hint: hint.value } }))
    out.replaceChildren()
    if (!r) return
    // Typed while it was being written: keep that too.
    const mine = text.value
    text.value = r.reply; text.rows = 12
    out.replaceChildren(h('p', { class: 'fine' }, h('b', { text: `Draft by ${r.by}. ` }), 'Check it before you send. ',
      mine.trim() || before.trim() ? h('button', { class: 'link-btn', type: 'button', text: 'Put back what I wrote', onclick: () => { text.value = mine.trim() ? mine : before; out.replaceChildren() } }) : null),
    r.check.length ? h('ul', { class: 'draft-check' }, ...r.check.map((x) => h('li', { text: x }))) : null)
    text.focus(); text.setSelectionRange(0, 0); text.scrollTop = 0
  }
  go.addEventListener('click', write)
  hint.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!go.disabled) write() } })
  return h('div', { class: 'draft-tool' }, open, box)
}

// ---------------- reports and export ----------------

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
    firstJobCard(),
    h('p', { class: 'fine signin-note' }, 'Questions in the meantime? Write to ', h('a', { href: `mailto:${data.contactEmail}`, text: data.contactEmail }), '.'),
  ]
}

/** While they wait: their first vacancy. Kept with the sign-up, and sent to our team for review the moment we approve them. */
function firstJobCard() {
  const j = data.signup.firstJob
  const head = h('div', { class: 'signin-head' }, h('h2', { text: 'While you wait: your first vacancy' }),
    h('p', { class: 'muted signin-sub', text: 'Write it now and it goes to our team for review as soon as your account is approved. Nothing is published before that.' }))
  if (j && !firstOpen) {
    return h('section', { class: 'first-job' }, head,
      h('dl', { class: 'summary' }, h('dt', { text: 'Vacancy' }), h('dd', { text: j.title }), ...(j.location ? [h('dt', { text: 'Location' }), h('dd', { text: j.location })] : []), h('dt', { text: 'Summary' }), h('dd', { class: 'pre', text: j.summary || '' })),
      h('div', { class: 'btns' },
        h('button', { class: 'quiet', type: 'button', text: 'Edit vacancy', onclick: () => { firstOpen = true; drawPending() } }),
        h('button', { class: 'quiet', type: 'button', text: 'Remove', onclick: async (e) => { const r = await busy(e.target, () => api('/client/first-job', { method: 'DELETE' })); if (r) { data = r; drawPending(); flash('Removed.') } } })))
  }
  if (!firstOpen) return h('section', { class: 'first-job' }, head, h('button', { class: 'quiet wide', type: 'button', text: 'Write your first vacancy', onclick: () => { firstOpen = true; drawPending() } }))
  const v = j || {}
  const f = (name, label, attrs = {}) => h('label', {}, label, h(attrs.rows ? 'textarea' : 'input', { name, value: v[name] ?? '', ...attrs }))
  const save = h('button', { class: 'primary wide', type: 'submit', text: 'Save vacancy' })
  const form = h('form', { class: 'stack' },
    f('title', 'Job title', { required: true, maxlength: 120, placeholder: 'e.g. Customer Service Agent' }),
    h('div', { class: 'grid2' }, f('location', 'Location', { maxlength: 120, placeholder: 'e.g. Nairobi' }), f('openings', 'How many people', { type: 'number', min: 1, max: 999, value: v.openings ?? 1 })),
    h('div', { class: 'grid2' }, f('employmentType', 'Type of work', { maxlength: 60, placeholder: 'e.g. Full-time' }), f('closingDate', 'Closing date (optional)', { type: 'date' })),
    f('summary', 'Summary: one or two sentences', { required: true, rows: 2, maxlength: 400 }),
    f('description', 'About the role', { required: true, rows: 5, maxlength: 8000 }),
    f('responsibilities', 'Main responsibilities (optional, one per line)', { rows: 4, maxlength: 4000 }),
    f('qualifications', 'Requirements (optional, one per line)', { rows: 4, maxlength: 4000 }),
    save, h('button', { class: 'quiet wide', type: 'button', text: 'Cancel', onclick: () => { firstOpen = false; drawPending() } }))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!form.reportValidity()) return
    const r = await busy(save, () => api('/client/first-job', { method: 'POST', body: Object.fromEntries(new FormData(form).entries()) }))
    if (r) { data = r; firstOpen = false; drawPending(); flash('Saved. It goes to our team for review once your account is approved.') }
  })
  return h('section', { class: 'first-job' }, head, form)
}

window.addEventListener('hashchange', () => { if (data && !data.pending) render() })
start()
