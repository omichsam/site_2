// The applicant account: /account. Sign in or sign up (see portal-kit.js), then:
//  - Dashboard: profile strength, things to do, recommended vacancies.
//  - Find jobs (search, filter by field, save for later, apply with the saved profile and CV),
//    My applications, Saved jobs, Profile & CV, Job alerts, Privacy.
import {
  afterSignIn, ago, api, appShell, applyDisplay, ask, busy, comingSoon, demoBanner, me as meNow, displayCard, empty, flash, h, ICON, kpi, loadFailed, pageHead, photoPicker, profileSwitch,
  securityCards, setCard, setRow, settingsLayout, signInPage, size, svg, toggle, when,
} from './portal-kit.js'

const app = document.getElementById('app')
let data = null
let jobs = []
/** Pages our team switched off or renamed (Admin → Portals → Portal pages). */
let pageCfg = { hidden: [], labels: {} }
const PAGES = ['dashboard', 'vacancies', 'applications', 'saved', 'profile', 'alerts', 'privacy', 'settings']
// #apply=<slug> (from the website's Apply button) opens Find jobs with that job's form ready.
const applyTarget = () => { const m = location.hash.match(/^#apply=([\w-]+)$/); return m ? m[1] : '' }
const hashTab = () => { const t = location.hash.slice(1).split('/')[0]; return applyTarget() ? 'vacancies' : PAGES.includes(t) ? t : 'dashboard' }
const hashArg = () => decodeURIComponent(location.hash.slice(1).split('/').slice(1).join('/'))
let tab = hashTab()
const openApply = new Set()
let scrollTo = ''
const find = { q: '', field: '' }

const STANDARD = [
  ['phone', 'phone', 'Phone number', 'tel'], ['location', 'location', 'Where you are based', 'text'], ['qualification', 'qualification', 'Highest qualification', 'text'],
  ['experience', 'experience', 'Years of experience', 'text'], ['linkedin', 'linkedin', 'LinkedIn or portfolio link', 'url'], ['salary', 'salary', 'Salary expectation', 'text'],
  ['notice', 'notice', 'Notice period', 'text'],
]

async function start() {
  tab = hashTab()
  try {
    const me = await meNow()
    if (me.kind !== 'applicant') { const e = new Error('Please sign in.'); e.signedOut = true; throw e }
    if (me.pages) pageCfg = me.pages
    const [d, j] = await Promise.all([api('/applicant'), fetch('/api/jobs').then((r) => r.json()).catch(() => ({ jobs: [] }))])
    data = d; jobs = j.jobs || []
    if (data.me?.display) applyDisplay(data.me.display)
    const want = applyTarget()
    if (want && jobs.some((x) => x.slug === want) && !data.applied.includes(want)) { openApply.add(want); scrollTo = want }
    draw()
    if (want && !jobs.some((x) => x.slug === want)) flash('That vacancy has closed. Here are the ones open now.')
    else if (want && data.applied.includes(want)) flash('You have already applied for this vacancy. You can follow it under “My applications”.')
    if (scrollTo) { document.getElementById(`job-${scrollTo}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); scrollTo = '' }
  } catch (e) {
    if (e.signedOut) {
      app.replaceChildren(signInPage('applicant', afterSignIn('applicant', start)))
    } else app.replaceChildren(loadFailed(e, start))
  }
}

/** Goes to a page (and keeps its place in the address). */
const go = (k) => { tab = k.split('/')[0]; history.replaceState(null, '', `#${k}`); draw(); window.scrollTo(0, 0) }
const saved = () => data.saved || []
const isSaved = (slug) => saved().includes(slug)
const active = () => data.applications.filter((a) => !a.step.final)

function draw() {
  const todo = data.applications.reduce((n, a) => n + a.todo.length, 0)
  if (pageCfg.hidden.includes(tab)) { go('dashboard'); return }
  const allNav = [
    { key: 'dashboard', label: 'Dashboard', icon: 'home', primary: true },
    { key: 'vacancies', label: 'Find jobs', icon: 'search', primary: true },
    { key: 'applications', label: 'My applications', short: 'Applied', icon: 'file', badge: todo || null, primary: true },
    { key: 'saved', label: 'Saved jobs', icon: 'bookmark', badge: saved().filter((s) => jobs.some((j) => j.slug === s)).length || null },
    { key: 'profile', label: 'Profile & CV', short: 'Profile', icon: 'user', primary: true, section: 'Account' },
    { key: 'alerts', label: 'Job alerts', icon: 'bell', section: 'Account' },
    { key: 'privacy', label: 'Privacy & account', icon: 'shield', section: 'Account' },
    { key: 'settings', label: 'Settings', icon: 'gear', section: 'Account' },
  ]
  // Pages switched off by our team are left out; renamed ones get their new name.
  const nav = allNav.filter((n) => !pageCfg.hidden.includes(n.key)).map((n) => pageCfg.labels[n.key] ? { ...n, label: pageCfg.labels[n.key], short: pageCfg.labels[n.key] } : n)
  const titled = (title, sub, body) => h('div', { class: 'stack-lg' }, pageHead(title, sub), body)
  const main = tab === 'vacancies' ? vacancies() : tab === 'applications' ? applications() : tab === 'saved' ? savedJobs()
    : tab === 'profile' ? titled('Profile & CV', 'Used to fill in your applications. Our recruiters see it with them.', profile())
    : tab === 'alerts' ? titled('Job alerts', 'Hear about new vacancies first.', alerts())
    : tab === 'privacy' ? titled('Privacy & account', 'Your data, and your account.', privacy()) : tab === 'settings' ? settings() : dashboard()
  app.replaceChildren(appShell({
    title: `${data.company} careers`, sub: 'Your job seeker account', nav, current: tab,
    user: { name: data.profile.name, email: data.email, line: data.email, photo: data.me?.photo },
    banner: demoBanner(data.demo), main,
  }))
  document.title = `${nav.find((n) => n.key === tab)?.label ?? 'Account'} · ${data.company} careers`
}

// ---------------- dashboard ----------------

function strength() {
  const p = data.profile
  const items = [
    ['Your full name', !!p.name, 'profile'], ['Phone number', !!p.phone, 'profile'], ['Where you are based', !!p.location, 'profile'],
    ['A few lines about you', !!p.summary, 'profile'], ['Work experience', !!p.experience, 'profile'], ['Education', !!p.education, 'profile'],
    ['Skills', !!p.skills, 'profile'], ['Your CV', !!p.cv, 'profile'],
    // Job alerts are not part of a profile, so they don't count here: the profile card suggests them on their own.
  ]
  const done = items.filter((x) => x[1]).length
  return { pct: Math.round((done / items.length) * 100), missing: items.filter((x) => !x[1]) }
}

/** Open vacancies for the dashboard, newest first: those in the career fields chosen under Job alerts when
 *  there are any, else every open one. Said as it is ("In your career fields", "Newest vacancies"): a
 *  ranking by matching words looked clever but put "customer service" next to any job that said "service". */
function recommended() {
  const fields = data.alerts.fields || []
  const open = jobs.filter((j) => !data.applied.includes(j.slug)).sort((a, b) => String(b.datePosted || '').localeCompare(String(a.datePosted || '')))
  const mine = fields.length ? open.filter((j) => fields.includes(j.field)) : []
  return mine.length ? { title: 'In your career fields', list: mine } : { title: 'Newest vacancies', list: open }
}

function dashboard() {
  const first = (data.profile.name || '').split(/\s+/)[0]
  const st = strength()
  const todos = data.applications.flatMap((a) => a.todo.map((t) => ({ t, a })))
  const rec = recommended(), recs = rec.list.slice(0, 4)
  return h('div', { class: 'stack-lg' },
    pageHead(first ? `Hello, ${first}` : 'Welcome', todos.length ? `You have ${todos.length} thing${todos.length === 1 ? '' : 's'} to do on your applications.` : 'Follow your applications and find your next role.',
      h('a', { class: 'btn primary', href: '#vacancies', onclick: (e) => { e.preventDefault(); go('vacancies') } }, svg(ICON.search, 18), 'Find jobs')),
    h('div', { class: 'kpis' },
      kpi(active().length, 'Applications in progress', { icon: 'file', href: '#applications' }),
      kpi(todos.length, 'Things to do', { icon: 'clock', href: '#applications' }),
      kpi(jobs.filter((j) => !data.applied.includes(j.slug)).length, 'Open vacancies', { icon: 'search', href: '#vacancies' }),
      kpi(saved().filter((s) => jobs.some((j) => j.slug === s)).length, 'Saved jobs', { icon: 'bookmark', href: '#saved' })),
    h('div', { class: 'dash-grid' },
      h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: 'Your profile' }), h('b', { class: 'pct', text: `${st.pct}%` })),
        h('div', { class: 'meter', role: 'progressbar', 'aria-valuenow': st.pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Profile complete' }, h('span', { style: `width:${st.pct}%` })),
        st.missing.length ? h('div', {}, h('p', { class: 'fine', text: 'A complete profile fills in your applications for you, and helps our recruiters find you. Still to add:' }),
          h('ul', { class: 'chips' }, ...st.missing.map(([label, , page]) => h('li', {}, h('a', { class: 'chip', href: `#${page}`, text: `+ ${label}` })))))
          : h('p', { class: 'fine', text: 'Your profile is complete. Keep it up to date when things change.' }),
        data.alerts.on ? null : h('p', { class: 'fine' }, 'Job alerts are off. ', h('a', { class: 'link', href: '#alerts', onclick: (e) => { e.preventDefault(); go('alerts') }, text: 'Switch them on' }), ' to hear about new vacancies first.')),
      h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: 'To do' }), h('a', { class: 'link', href: '#applications', text: 'All applications' })),
        todos.length ? h('ul', { class: 'task-list' }, ...todos.slice(0, 6).map(({ t, a }) => h('li', {}, h('a', { href: a.link || '#applications' },
          h('span', { class: 'task-ic' }, svg(ICON.clock, 18)), h('span', { class: 't' }, h('b', { text: t }), h('small', { text: a.job?.title || 'Your CV' })), svg(ICON.arrow, 16)))))
          : empty('check', 'Nothing to do right now', 'We email you when there is something to answer, like choosing an interview time.'))),
    h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: rec.title }), h('a', { class: 'link', href: '#vacancies', text: 'All vacancies' })),
      recs.length ? h('div', { class: 'job-mini' }, ...recs.map((j) => h('a', { href: '#vacancies', onclick: (e) => { e.preventDefault(); find.q = ''; find.field = ''; scrollTo = j.slug; go('vacancies'); document.getElementById(`job-${j.slug}`)?.scrollIntoView({ block: 'start' }) } },
        h('b', { text: j.title }), h('small', { text: [j.location, j.employmentType, j.datePosted ? `posted ${ago(j.datePosted)}` : ''].filter(Boolean).join(' · ') }))))
        : empty('search', 'No open vacancies right now', 'Switch on job alerts and we’ll email you when one is published.')),
    data.applications.length ? h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: 'Recent applications' })),
      h('ul', { class: 'task-list' }, ...data.applications.slice(0, 3).map((a) => h('li', {}, h('a', { href: '#applications', onclick: (e) => { e.preventDefault(); go('applications') } },
        h('span', { class: 'task-ic' }, svg(ICON.file, 18)), h('span', { class: 't' }, h('b', { text: a.job?.title || 'CV for future vacancies' }), h('small', { text: `Sent ${when(a.applied)}` })),
        h('span', { class: `status ${a.step.key}`, text: a.step.label })))))) : null)
}

// ---------------- my applications ----------------

/** Where an application is on a simple four-step line (stage names are set by the team). */
const stepAt = (k) => (k === 'received' ? 0 : /offer|hire/.test(k) ? 3 : /interview|assess|test|shortlist/.test(k) ? 2 : 1)
function applications() {
  if (!data.applications.length) return h('div', { class: 'stack-lg' }, pageHead('My applications', ''),
    empty('file', 'No applications yet', 'When you apply for a vacancy, or send your CV with this email address, it shows here.',
      h('button', { class: 'btn primary', type: 'button', text: 'Find jobs', onclick: () => go('vacancies') })))
  return h('div', { class: 'stack-lg' }, pageHead('My applications', `${active().length} in progress · ${data.applications.length} in all`),
    h('div', { class: 'stack' }, ...data.applications.map((a) => {
      const at = stepAt(a.step.key)
      return h('section', { class: 'card app-card' },
        h('div', { class: 'job-top' },
          h('div', {}, h('h3', { text: a.job?.title || 'CV for future vacancies' }),
            h('p', { class: 'fine', text: [a.ref, a.job?.location, `sent ${when(a.applied)}`].filter(Boolean).join(' · ') })),
          h('span', { class: `status ${a.step.key}`, text: a.step.label })),
        at >= 0 && !a.step.final ? h('ol', { class: 'progress', 'aria-label': 'Progress' }, ...['Received', 'Under review', 'Interview', 'Offer'].map((l, i) => h('li', { class: i < at ? 'done' : i === at ? 'now' : null, text: l }))) : null,
        a.todo.length ? h('ul', { class: 'todo' }, ...a.todo.map((t) => h('li', { text: t }))) : null,
        a.link ? h('div', { class: 'btns' }, h('a', { class: `btn${a.todo.length ? ' primary' : ' quiet'}`, href: a.link, text: a.todo.length ? 'Open and respond' : 'Open' })) : null)
    })))
}

// ---------------- vacancies, saving and applying ----------------

const saveBtn = (j) => h('button', { class: `icon-btn save-btn${isSaved(j.slug) ? ' on' : ''}`, type: 'button', title: isSaved(j.slug) ? 'Saved' : 'Save for later', 'aria-pressed': String(isSaved(j.slug)), 'aria-label': `${isSaved(j.slug) ? 'Remove from saved jobs' : 'Save'}: ${j.title}`,
  onclick: async (e) => { const r = await busy(null, () => api('/applicant/saved', { method: 'POST', body: { slug: j.slug, saved: !isSaved(j.slug) } })); if (r) { data = r; draw(); flash(isSaved(j.slug) ? 'Saved. Find it under Saved jobs.' : 'Removed from saved jobs.') } } },
  svg(isSaved(j.slug) ? ICON.bookmarkOn : ICON.bookmark, 20))

function jobCard(j) {
  const applied = data.applied.includes(j.slug)
  return h('section', { class: 'card job-card', id: `job-${j.slug}` },
    h('div', { class: 'job-top' },
      h('div', {}, h('h3', { text: j.title }), h('p', { class: 'fine', text: [j.field, j.location, j.employmentType, j.workMode].filter(Boolean).join(' · ') })),
      applied ? h('span', { class: 'status successful', text: 'Applied' }) : saveBtn(j)),
    j.summary ? h('p', { class: 'job-sum', text: j.summary }) : null,
    h('div', { class: 'job-tags' },
      j.salary ? h('span', { class: 'pill muted', text: j.salary }) : null,
      j.closingDate ? h('span', { class: 'pill wait' }, svg(ICON.clock, 13), `Closes ${when(j.closingDate)}`) : null,
      j.datePosted ? h('span', { class: 'fine', text: `Posted ${ago(j.datePosted)}` }) : null),
    h('details', {}, h('summary', { text: 'Full description' }), jobDetails(j)),
    applied ? null : elsewhere(j) || (openApply.has(j.slug) ? applyForm(j) : h('div', { class: 'btns' }, h('button', { class: 'btn primary', type: 'button', text: 'Apply now', onclick: () => { openApply.add(j.slug); draw(); document.getElementById(`job-${j.slug}`)?.scrollIntoView({ block: 'start' }) } }))))
}

/** Vacancies whose employer takes applications on their own page or by email (How people apply). */
function elsewhere(j) {
  if (j.apply?.method === 'link') return h('div', { class: 'btns' }, h('a', { class: 'btn primary', href: j.apply.url, target: '_blank', rel: 'noopener', text: 'Apply on the employer’s site ↗' }),
    h('span', { class: 'fine', text: 'You apply on their page; it won’t show under My applications.' }))
  if (j.apply?.method === 'email') return h('div', { class: 'btns' }, h('a', { class: 'btn primary', href: `mailto:${j.apply.email}?subject=${encodeURIComponent(`Application: ${j.title}`)}&body=${encodeURIComponent('Please attach your CV (PDF or Word) before sending.')}`, text: 'Apply by email' }),
    h('span', { class: 'fine', text: `To ${j.apply.email}, with your CV attached.` }))
  return null
}

function vacancies() {
  const fields = [...new Set(jobs.map((j) => j.field).filter(Boolean))].sort()
  const q = find.q.trim().toLowerCase()
  const list = jobs.filter((j) => (!find.field || j.field === find.field) && (!q || `${j.title} ${j.summary || ''} ${j.location || ''} ${j.field || ''}`.toLowerCase().includes(q)))
  const search = h('input', { type: 'search', placeholder: 'Job title, skill or place', 'aria-label': 'Search vacancies', value: find.q })
  let t
  search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { find.q = search.value; const pos = search.selectionStart; draw(); const s = document.querySelector('.toolbar input[type=search]'); s?.focus(); s?.setSelectionRange(pos, pos) }, 250) })
  return h('div', { class: 'stack-lg' },
    pageHead('Find jobs', `${jobs.length} open vacanc${jobs.length === 1 ? 'y' : 'ies'}. Apply in a few clicks with your saved profile and CV.`),
    jobs.length ? h('div', { class: 'toolbar' }, h('span', { class: 'search' }, svg(ICON.search, 18), search),
      fields.length ? h('select', { 'aria-label': 'Field', onchange: (e) => { find.field = e.target.value; draw() } }, h('option', { value: '', text: 'All fields' }), ...fields.map((f) => h('option', { value: f, selected: find.field === f, text: f }))) : null) : null,
    !jobs.length ? empty('search', 'No open vacancies right now', 'Switch on job alerts and we’ll email you when a new one is published.', h('button', { class: 'btn quiet', type: 'button', text: 'Job alerts', onclick: () => go('alerts') }))
      : list.length ? h('div', { class: 'stack' }, ...list.map(jobCard))
      : empty('search', 'No vacancies match', 'Try other words, or all fields.'))
}

function savedJobs() {
  const list = saved().map((s) => jobs.find((j) => j.slug === s)).filter(Boolean)
  return h('div', { class: 'stack-lg' }, pageHead('Saved jobs', 'Vacancies you saved for later. Closed ones drop off this list.'),
    list.length ? h('div', { class: 'stack' }, ...list.map(jobCard))
      : empty('bookmark', 'No saved jobs', 'Tap the bookmark on a vacancy to keep it here.', h('button', { class: 'btn primary', type: 'button', text: 'Find jobs', onclick: () => go('vacancies') })))
}

function jobDetails(j) {
  const list = (title, items) => (items?.length ? [h('h3', { text: title }), h('ul', {}, ...items.map((x) => h('li', { text: x })))] : [])
  return h('div', { class: 'job-more' },
    j.description ? h('p', { class: 'pre', text: j.description }) : null,
    ...list('Responsibilities', j.responsibilities), ...list('Qualifications', j.qualifications), ...list('Skills', j.skills), ...list('Benefits', j.benefits),
    j.salary ? h('p', {}, h('b', { text: 'Salary: ' }), j.salary) : null)
}

function questionInput(q, name) {
  const req = q.required ? true : null
  if (q.type === 'long') return h('textarea', { name, rows: 4, required: req, maxlength: 2000 })
  if (q.type === 'number') return h('input', { name, type: 'number', required: req })
  if (q.type === 'date') return h('input', { name, type: 'date', required: req })
  if (q.type === 'file') return h('input', { name, type: 'file', required: req, accept: '.pdf,.doc,.docx,.jpg,.jpeg,.png' })
  if (q.type === 'dropdown') return h('select', { name, required: req }, h('option', { value: '', text: 'Choose…' }), ...q.options.map((o) => h('option', { value: o, text: o })))
  if (['choice', 'yesno', 'rating', 'multi'].includes(q.type)) {
    const opts = q.type === 'yesno' ? ['Yes', 'No'] : q.type === 'rating' ? ['1', '2', '3', '4', '5'] : q.options
    return h('div', { class: q.type === 'rating' ? 'choices scale' : 'choices', role: 'group' },
      ...opts.map((o, i) => h('label', { class: 'check' }, h('input', { type: q.type === 'multi' ? 'checkbox' : 'radio', name, value: o, required: q.type !== 'multi' && i === 0 ? req : null }), o)))
  }
  return h('input', { name, type: 'text', required: req, maxlength: 2000 })
}

function applyForm(j) {
  const F = j.form?.fields || {}
  const p = data.profile
  const prof = { phone: p.phone, location: p.location, linkedin: p.linkedin }
  const form = h('form', { class: 'apply stack', novalidate: true })
  // Fields the vacancy asks for. Answers already in the profile are filled in and can be changed.
  const std = STANDARD.filter(([rule]) => F[rule] && F[rule] !== 'hidden').map(([rule, name, label, type]) =>
    h('label', {}, `${label}${F[rule] === 'required' ? '' : ' (optional)'}`, h('input', { name, type, value: prof[name] || '', required: F[rule] === 'required' ? true : null, maxlength: name === 'linkedin' ? 200 : 120 })))
  const letter = F.coverLetter && F.coverLetter !== 'hidden'
    ? h('label', {}, `Cover letter${F.coverLetter === 'required' ? '' : ' (optional)'}`, h('textarea', { name: 'message', rows: 5, maxlength: 5000, required: F.coverLetter === 'required' ? true : null })) : null
  const qs = (j.form?.questions || []).map((q) => h('div', { class: 'q', 'data-q': q.id, 'data-if': q.showIf ? JSON.stringify(q.showIf) : null },
    h('span', { class: 'q-label', text: `${q.label}${q.required ? '' : ' (optional)'}` }), q.help ? h('span', { class: 'fine', text: q.help }) : null, questionInput(q, `q_${q.id}`)))
  // Follow-up questions show only when the earlier answer matches.
  const refresh = () => {
    for (const el of form.querySelectorAll('[data-if]')) {
      const cond = JSON.parse(el.getAttribute('data-if'))
      const src = form.querySelector(`[data-q="${cond.q}"]`)
      const val = src && !src.hidden ? [...src.querySelectorAll('input:checked, select, input[type=text], textarea')].map((x) => x.value).join('; ') : ''
      el.hidden = val !== cond.equals
      for (const x of el.querySelectorAll('input, select, textarea')) x.disabled = el.hidden
    }
  }
  form.addEventListener('change', refresh)
  const cvRule = F.cv || 'optional'
  // The CV as a file, a link, or either, as the vacancy asks (How people apply).
  const cvMode = j.apply?.cv || 'upload'
  const cvLink = cvMode === 'upload' ? null : h('label', {}, `Link to your CV${cvMode === 'either' ? ' (or attach a file below)' : ''}`,
    h('input', { name: 'cvLink', type: 'url', maxlength: 500, placeholder: 'https:// your LinkedIn profile, Google Drive or Dropbox file', value: cvMode === 'link' ? (p.linkedin || '') : '', required: cvMode === 'link' ? true : null }),
    h('span', { class: 'fine', text: 'Make sure the employer can open it without signing in.' }))
  const cvBox = cvMode === 'link' ? null : p.cv
    ? h('p', { class: 'fine' }, 'Your CV ', h('b', { text: p.cv.name }), ' goes with this application. ', h('span', { text: 'To send another, change it under Profile & CV, or choose a file here: ' }), h('input', { name: 'cv', type: 'file', accept: '.pdf,.doc,.docx' }))
    : h('label', {}, `CV (PDF or Word, up to ${data.cvMaxMb} MB)${cvRule === 'required' ? '' : ' (optional)'}`, h('input', { name: 'cv', type: 'file', accept: '.pdf,.doc,.docx', required: cvRule === 'required' && cvMode === 'upload' ? true : null }))
  const send = h('button', { class: 'primary', type: 'submit', text: 'Send application' })
  form.append(
    h('h3', { text: 'Your application' }),
    h('p', { class: 'fine' }, 'We use your name and email from your account: ', h('b', { text: p.name || '(add your name under Profile & CV)' }), ` · ${data.email}`),
    ...std, letter, ...qs, cvLink, cvBox,
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'talentPool', value: 'true', checked: data.privacy.pool ? true : null }), 'Keep my details for future vacancies too'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'consent', value: 'true', required: true }), h('span', {}, 'I agree to the ', h('a', { href: `${data.site}/privacy`, target: '_blank', rel: 'noopener', text: 'privacy notice' }), ', and that my details are used for this application.')),
    h('div', { class: 'btns' }, send, h('button', { class: 'quiet', type: 'button', text: 'Cancel', onclick: () => { openApply.delete(j.slug); draw() } })))
  refresh()
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!p.name) { flash('Add your full name under Profile & CV first.', true); return }
    if (!form.reportValidity()) return
    const fd = new FormData(form)
    fd.set('job', j.slug)
    for (const [k, v] of [...fd.entries()]) if (v instanceof File && !v.size) fd.delete(k)
    const r = await busy(send, () => api('/applicant/apply', { method: 'POST', body: fd }))
    if (r) { data = r; openApply.delete(j.slug); go('applications'); flash(`Thank you. Your application ${r.ref} has been sent, and we have emailed you a confirmation.`) }
  })
  return form
}

// ---------------- profile and CV ----------------

function profile() {
  const p = data.profile
  const f = (name, label, attrs = {}) => h('label', {}, label, h(attrs.rows ? 'textarea' : 'input', { name, value: p[name] || '', maxlength: attrs.max || 120, ...attrs }))
  const form = h('form', { class: 'stack' },
    h('div', { class: 'grid2' }, f('name', 'Full name', { required: true, autocomplete: 'name' }), f('phone', 'Phone number', { type: 'tel', autocomplete: 'tel', max: 40 }),
      f('location', 'Where you are based', { autocomplete: 'address-level2' }), f('linkedin', 'LinkedIn or portfolio link', { type: 'url', max: 200, placeholder: 'https://' })),
    f('summary', 'About you (a few lines)', { rows: 3, max: 2000 }),
    f('experience', 'Work experience', { rows: 3, max: 2000, placeholder: 'Roles, employers and years' }),
    f('education', 'Education and certificates', { rows: 3, max: 2000 }),
    f('skills', 'Skills', { rows: 2, max: 2000, placeholder: 'e.g. Payroll, Excel, customer service' }))
  const save = h('button', { class: 'primary', type: 'submit', text: 'Save profile' })
  form.append(h('div', { class: 'btns' }, save))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!form.reportValidity()) return
    const body = Object.fromEntries(new FormData(form).entries())
    const r = await busy(save, () => api('/applicant/profile', { method: 'PUT', body }), 'Your profile is saved.')
    if (r) { data = r; draw(); flash('Your profile is saved.') }
  })
  const file = h('input', { type: 'file', accept: '.pdf,.doc,.docx', 'aria-label': 'CV file' })
  const up = h('button', { class: p.cv ? '' : 'primary', type: 'button', text: p.cv ? 'Replace CV' : 'Upload CV' })
  up.addEventListener('click', async () => {
    if (!file.files[0]) { file.click(); return }
    const fd = new FormData(); fd.set('file', file.files[0])
    const r = await busy(up, () => api('/applicant/cv', { method: 'POST', body: fd }))
    if (r) { data = r; draw(); flash('Your CV is saved. It goes with your next applications.') }
  })
  file.addEventListener('change', () => { if (file.files[0]) up.click() })
  return h('div', { class: 'stack' },
    h('section', { class: 'card' }, h('h2', { text: 'Your CV' }),
      p.cv ? h('p', {}, h('b', { text: p.cv.name }), h('span', { class: 'fine', text: ` · ${size(p.cv.size)} · saved ${when(p.cv.at)}` }))
        : h('p', { class: 'muted', text: `Keep your CV here and it is sent with each application. PDF or Word, up to ${data.cvMaxMb} MB.` }),
      h('div', { class: 'btns' }, file, up,
        p.cv ? h('a', { class: 'btn quiet', href: '/api/p/applicant/cv', text: 'Download' }) : null,
        p.cv ? h('button', { class: 'quiet', type: 'button', text: 'Remove', onclick: async (e) => { if (!(await ask({ title: 'Remove your CV?', text: 'It’s deleted from your account. Applications you already sent keep their CV.', ok: 'Remove CV', danger: true }))) return; const r = await busy(e.target, () => api('/applicant/cv', { method: 'DELETE' })); if (r) { data = r; draw(); flash('The CV is removed from your account.') } } }) : null),
      h('p', { class: 'fine', text: 'Applications you have already sent keep the CV they were sent with.' })),
    h('section', { class: 'card' }, h('h2', { text: 'Your profile' }), h('p', { class: 'fine', text: 'Used to fill in your applications. Our recruitment team sees it with your applications.' }), form),
    h('section', { class: 'card' }, h('h2', { text: 'Photo, password and display' }), h('p', { class: 'fine', text: 'These are in Settings.' }), h('div', { class: 'btns' }, h('a', { class: 'btn quiet small', href: '#settings/photo', text: 'Open settings' }))))
}


// ---------------- job alerts ----------------

function alerts() {
  const a = data.alerts
  const on = h('input', { type: 'checkbox', checked: a.on ? true : null })
  const words = h('input', { type: 'text', value: a.words || '', maxlength: 200, placeholder: 'e.g. payroll, accountant, Nairobi' })
  const boxes = data.fields.map((f) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: f, checked: a.fields.includes(f) ? true : null }), f))
  const save = h('button', { class: 'primary', type: 'button', text: 'Save job alerts' })
  save.addEventListener('click', async () => {
    const body = { on: on.checked, words: words.value, fields: boxes.map((b) => b.querySelector('input')).filter((x) => x.checked).map((x) => x.value) }
    const r = await busy(save, () => api('/applicant/alerts', { method: 'PUT', body }))
    if (r) { data = r; draw(); flash(body.on ? 'Saved. We will email you about new vacancies that match.' : 'Saved. Job alerts are off.') }
  })
  return h('section', { class: 'card' }, h('h2', { text: 'Job alerts' }),
    h('p', { class: 'muted', text: 'Once a day at most, we email you new vacancies that match what you choose here.' }),
    h('label', { class: 'check big' }, on, 'Email me about new vacancies'),
    boxes.length ? h('fieldset', { class: 'fields' }, h('legend', { text: 'Career fields (none chosen: all fields)' }), h('div', { class: 'choices cols' }, ...boxes)) : null,
    h('label', {}, 'Words to look for (optional)', words),
    h('p', { class: 'fine', text: 'With words, a vacancy must contain at least one of them in its title, summary, field or place.' }),
    h('div', { class: 'btns' }, save))
}

// ---------------- settings (the same building blocks as the employer portal) ----------------

function settings() {
  const me = data.me || { display: {} }
  const keep = (r) => { if (r) Object.assign(data.me, r); return r || false }
  const tabs = [
    { key: 'photo', label: 'Photo', icon: 'camera', body: () => setCard('Your photo', 'Shown in your account. Employers don’t see it yet.',
      photoPicker({ src: me.photo, name: data.profile.name || data.email, onSave: async (d) => { const r = keep(await busy(null, () => api('/me/photo', { method: 'POST', body: { data: d } }))); if (r) draw(); return r } })) },
    { key: 'email', label: 'Email & alerts', icon: 'mail', body: () => h('div', { class: 'stack' },
      setCard('Emails we send you', `To ${data.email}.`,
        setRow('Application updates', 'Interview invitations, requests for documents and decisions. Always on, so you never miss a step.', toggle(true, 'Application updates', () => false, true)),
        setRow('Job alerts', data.alerts.on ? 'On: new vacancies that match, at most once a day.' : 'Off.', toggle(data.alerts.on, 'Job alerts', async (on) => {
          const r = await busy(null, () => api('/applicant/alerts', { method: 'PUT', body: { ...data.alerts, on } }))
          if (r) { data = r; flash(on ? 'Job alerts are on.' : 'Job alerts are off.') }
          return r || false
        }), h('a', { class: 'btn quiet small', href: '#alerts', text: 'Choose fields' }))),
      setCard('More ways', '', comingSoon([['mail', 'A different email address', 'Get your updates at another address than the one you sign in with.'], ['phone', 'SMS and WhatsApp', 'Interview reminders on your phone.']]))) },
    { key: 'display', label: 'Display', icon: 'sliders', body: () => displayCard(me.display) },
    { key: 'security', label: 'Sign-in & security', icon: 'lock', body: () => h('div', { class: 'stack' }, ...securityCards(data.password, data.email, '/applicant/password', (r) => { data = r; draw() }),
      setCard('Profiles', 'Also hiring? Use the same sign-in for an employer profile.', setRow('Employer profile', '', profileSwitch('btn quiet small')))) },
    { key: 'more', label: 'Coming soon', icon: 'plug', soon: true, body: () => setCard('On the way', 'We’re building these next.', comingSoon([
      ['user', 'Import from LinkedIn', 'Fill in your profile from your LinkedIn page.'],
      ['file', 'CV builder', 'Make a clear, professional CV here.'],
      ['camera', 'Photo on applications', 'Choose to show your photo to employers.'],
      ['calendar', 'Add interviews to your calendar', 'One tap to put an interview in your phone’s calendar.'],
    ])) },
  ]
  return settingsLayout({ tabs, current: hashArg() || 'photo', sub: 'Your photo, emails, display and sign-in.' })
}

// ---------------- privacy ----------------

function privacy() {
  const pv = data.privacy
  const pool = h('button', { type: 'button', text: pv.pool ? 'Stop keeping my details' : 'Keep my details for future vacancies' })
  pool.addEventListener('click', async () => { if (pv.pool && !(await ask({ title: 'Stop keeping your details?', text: 'We won’t contact you about future vacancies.', ok: 'Stop', danger: true }))) return; const r = await busy(pool, () => api('/applicant/privacy', { method: 'POST', body: { pool: !pv.pool } })); if (r) { data = r; draw(); flash('Saved.') } })
  const erase = h('button', { class: 'danger', type: 'button', text: 'Ask for my data to be deleted', disabled: pv.eraseRequested ? true : null })
  erase.addEventListener('click', async () => {
    if (!(await ask({ title: 'Ask us to delete your data?', text: 'Your personal data, applications and CVs are deleted. Applications in progress stop. Our team confirms by email.', ok: 'Ask for deletion', danger: true }))) return
    const r = await busy(erase, () => api('/applicant/privacy', { method: 'POST', body: { erase: true } })); if (r) { data = r; draw(); flash('Your request is sent. We will confirm by email once your data is deleted.') }
  })
  const close = h('button', { class: 'danger', type: 'button', text: 'Close my account' })
  close.addEventListener('click', async () => {
    if (!(await ask({ title: 'Close your account?', text: 'Your sign-in, saved CV and job alerts are deleted. Applications you sent stay with our team. This can’t be undone.', ok: 'Close my account', danger: true }))) return
    const r = await busy(close, () => api('/applicant', { method: 'DELETE' })); if (r) location.reload()
  })
  return h('div', { class: 'stack' },
    h('section', { class: 'card' }, h('h2', { text: 'Future vacancies' }),
      h('p', { text: pv.pool ? `We keep your details to contact you about suitable vacancies${pv.keepUntil ? ` until ${when(pv.keepUntil)}` : ''}.` : 'We only use your details for the applications you send.' }),
      h('div', { class: 'btns' }, pool)),
    h('section', { class: 'card' }, h('h2', { text: 'Your data' }),
      h('p', { text: pv.eraseRequested ? 'You have asked for your data to be deleted. Our team will confirm by email.' : 'You can ask us to delete your personal data: your profile, applications and CVs.' }),
      h('p', { class: 'fine' }, 'Questions about your data: ', h('a', { href: `mailto:${data.contactEmail}`, text: data.contactEmail }), ' · ', h('a', { href: `${data.site}/privacy`, target: '_blank', rel: 'noopener', text: 'privacy notice' })),
      h('div', { class: 'btns' }, erase)),
    h('section', { class: 'card' }, h('h2', { text: 'Close your account' }),
      h('p', { class: 'muted', text: 'This removes your sign-in, saved CV and job alerts. You can open a new account later with the same address.' }),
      h('div', { class: 'btns' }, close)))
}

window.addEventListener('hashchange', () => { const t = hashTab(); if (data && (t !== tab || t === 'settings' || applyTarget())) { tab = t; const w = applyTarget(); if (w && !data.applied.includes(w)) openApply.add(w); draw() } })
start()
