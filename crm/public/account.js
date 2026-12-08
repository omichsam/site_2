// The applicant account: /account. Sign in with an emailed code, then: my applications,
// open vacancies (apply with the saved profile and CV), profile and CV, job alerts, privacy.
import { api, busy, flash, h, signInPage, size, tabs, topBar, when } from './portal-kit.js'

const app = document.getElementById('app')
let data = null
let jobs = []
const TABS = ['applications', 'vacancies', 'profile', 'alerts', 'privacy']
// #apply=<slug> (from the website's Apply button) opens Vacancies with that job's form ready.
const applyTarget = () => { const m = location.hash.match(/^#apply=([\w-]+)$/); return m ? m[1] : '' }
const hashTab = () => { const t = location.hash.slice(1); return applyTarget() ? 'vacancies' : TABS.includes(t) ? t : 'applications' }
let tab = hashTab()
const openApply = new Set()
let scrollTo = ''

const STANDARD = [
  ['phone', 'phone', 'Phone number', 'tel'], ['location', 'location', 'Where you are based', 'text'], ['qualification', 'qualification', 'Highest qualification', 'text'],
  ['experience', 'experience', 'Years of experience', 'text'], ['linkedin', 'linkedin', 'LinkedIn or portfolio link', 'url'], ['salary', 'salary', 'Salary expectation', 'text'],
  ['notice', 'notice', 'Notice period', 'text'],
]

async function start() {
  tab = hashTab()
  try {
    const me = await api('/me')
    if (me.kind !== 'applicant') { const e = new Error('Please sign in.'); e.signedOut = true; throw e }
    const [d, j] = await Promise.all([api('/applicant'), fetch('/api/jobs').then((r) => r.json()).catch(() => ({ jobs: [] }))])
    data = d; jobs = j.jobs || []
    const want = applyTarget()
    if (want && jobs.some((x) => x.slug === want) && !data.applied.includes(want)) { openApply.add(want); scrollTo = want }
    draw()
    if (want && !jobs.some((x) => x.slug === want)) flash('That vacancy has closed. Here are the ones open now.')
    else if (want && data.applied.includes(want)) flash('You have already applied for this vacancy. You can follow it under “My applications”.')
    if (scrollTo) { document.getElementById(`job-${scrollTo}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); scrollTo = '' }
  } catch (e) {
    if (e.signedOut) {
      app.replaceChildren(signInPage('applicant', {
        eyebrow: 'Applicant account',
        headline: 'Your next role, all in one place.',
        lead: 'One account for every application you send to Avenyra Global.',
        points: ['Follow each application, step by step', 'Keep your CV ready and apply in a few clicks', 'Get new vacancies that match you by email'],
        title: 'Sign in or join',
        sub: 'New here? Just sign in: your account is made the first time.',
        note: 'Applications you already sent from this address appear in your account. You can add a password later under Profile & CV.',
      }, start))
    } else app.replaceChildren(h('section', { class: 'card' }, h('h1', { text: 'Something went wrong' }), h('p', { text: e.message })))
  }
}

function draw() {
  const todo = data.applications.reduce((n, a) => n + a.todo.length, 0)
  const open = jobs.filter((j) => !data.applied.includes(j.slug)).length
  const pick = (k) => { tab = k; draw() }
  app.replaceChildren(
    topBar(`${data.company} careers`, data.email),
    h('div', { class: 'hello' }, h('h1', { text: data.profile.name ? `Hello, ${data.profile.name.split(/\s+/)[0]}` : 'Welcome' }),
      h('p', { class: 'muted', text: todo ? `You have ${todo} thing${todo === 1 ? '' : 's'} to do on your applications.` : 'Here you can follow your applications and apply for open vacancies.' })),
    tabs([['applications', 'My applications', todo || null], ['vacancies', 'Vacancies', open || null], ['profile', 'Profile & CV'], ['alerts', 'Job alerts'], ['privacy', 'Privacy']], tab, pick),
    h('div', { id: 'flash', 'aria-live': 'polite' }),
    tab === 'vacancies' ? vacancies() : tab === 'profile' ? profile() : tab === 'alerts' ? alerts() : tab === 'privacy' ? privacy() : applications())
}

// ---------------- my applications ----------------

function applications() {
  if (!data.applications.length) return h('section', { class: 'card empty' }, h('h2', { text: 'No applications yet' }),
    h('p', { class: 'muted', text: 'When you apply for a vacancy, or send your CV with this email address, it shows here.' }),
    h('div', { class: 'btns' }, h('button', { class: 'primary', type: 'button', text: 'See open vacancies', onclick: () => { tab = 'vacancies'; history.replaceState(null, '', '#vacancies'); draw() } })))
  return h('div', { class: 'stack' }, ...data.applications.map((a) => h('section', { class: 'card app-card' },
    h('div', { class: 'row-head' },
      h('div', {}, h('h2', { text: a.job?.title || 'CV for future vacancies' }),
        h('p', { class: 'fine', text: [a.ref, a.job?.location, `sent ${when(a.applied)}`].filter(Boolean).join(' · ') })),
      h('span', { class: `status ${a.step.key}`, text: a.step.label })),
    a.todo.length ? h('ul', { class: 'todo' }, ...a.todo.map((t) => h('li', { text: t }))) : null,
    a.link ? h('div', { class: 'btns' }, h('a', { class: `btn${a.todo.length ? ' primary' : ''}`, href: a.link, text: a.todo.length ? 'Open and respond' : 'Open' })) : null)))
}

// ---------------- vacancies and applying ----------------

function vacancies() {
  if (!jobs.length) return h('section', { class: 'card empty' }, h('h2', { text: 'No open vacancies right now' }),
    h('p', { class: 'muted', text: 'Switch on job alerts and we will email you when a new one is published.' }))
  return h('div', { class: 'stack' }, ...jobs.map((j) => {
    const applied = data.applied.includes(j.slug)
    return h('section', { class: 'card job-card', id: `job-${j.slug}` },
      h('div', { class: 'row-head' },
        h('div', {}, h('h2', { text: j.title }), h('p', { class: 'fine', text: [j.location, j.employmentType, j.workMode, j.closingDate ? `closes ${when(j.closingDate)}` : ''].filter(Boolean).join(' · ') })),
        applied ? h('span', { class: 'status successful', text: 'Applied' }) : null),
      j.summary ? h('p', { text: j.summary }) : null,
      h('details', {}, h('summary', { text: 'Full description' }), jobDetails(j)),
      applied ? null : openApply.has(j.slug) ? applyForm(j) : h('div', { class: 'btns' }, h('button', { class: 'primary', type: 'button', text: 'Apply', onclick: () => { openApply.add(j.slug); draw() } })))
  }))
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
  const cvBox = p.cv
    ? h('p', { class: 'fine' }, 'Your CV ', h('b', { text: p.cv.name }), ' goes with this application. ', h('span', { text: 'To send another, change it under Profile & CV, or choose a file here: ' }), h('input', { name: 'cv', type: 'file', accept: '.pdf,.doc,.docx' }))
    : h('label', {}, `CV (PDF or Word, up to ${data.cvMaxMb} MB)${cvRule === 'required' ? '' : ' (optional)'}`, h('input', { name: 'cv', type: 'file', accept: '.pdf,.doc,.docx', required: cvRule === 'required' ? true : null }))
  const send = h('button', { class: 'primary', type: 'submit', text: 'Send application' })
  form.append(
    h('h3', { text: 'Your application' }),
    h('p', { class: 'fine' }, 'We use your name and email from your account: ', h('b', { text: p.name || '(add your name under Profile & CV)' }), ` · ${data.email}`),
    ...std, letter, ...qs, cvBox,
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
    if (r) { data = r; openApply.delete(j.slug); tab = 'applications'; history.replaceState(null, '', '#applications'); draw(); flash(`Thank you. Your application ${r.ref} has been sent, and we have emailed you a confirmation.`) }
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
        p.cv ? h('button', { class: 'quiet', type: 'button', text: 'Remove', onclick: async (e) => { if (!confirm('Remove the CV from your account? Applications you already sent keep their CV.')) return; const r = await busy(e.target, () => api('/applicant/cv', { method: 'DELETE' })); if (r) { data = r; draw(); flash('The CV is removed from your account.') } } }) : null),
      h('p', { class: 'fine', text: 'Applications you have already sent keep the CV they were sent with.' })),
    h('section', { class: 'card' }, h('h2', { text: 'Your profile' }), h('p', { class: 'fine', text: 'Used to fill in your applications. Our recruitment team sees it with your applications.' }), form),
    passwordCard())
}

/** An optional password: another way to sign in besides the emailed link, Google or LinkedIn. */
function passwordCard() {
  const set = data.password?.set
  const pw = h('input', { type: 'password', autocomplete: 'new-password', minlength: 10, maxlength: 200, required: true, 'aria-label': 'New password' })
  const again = h('input', { type: 'password', autocomplete: 'new-password', required: true, 'aria-label': 'New password again' })
  const save = h('button', { class: 'primary', type: 'submit', text: set ? 'Change password' : 'Set password' })
  const form = h('form', { class: 'stack' },
    h('input', { type: 'email', autocomplete: 'username', value: data.email, hidden: true, readonly: true }),
    h('div', { class: 'grid2' }, h('label', {}, set ? 'New password' : 'Password', pw), h('label', {}, 'Type it again', again)),
    h('div', { class: 'btns' }, save,
      set ? h('button', { class: 'quiet', type: 'button', text: 'Remove password', onclick: async (e) => {
        if (!confirm('Remove your password? You can still sign in with an emailed link, Google or LinkedIn.')) return
        const r = await busy(e.target, () => api('/applicant/password', { method: 'DELETE' }))
        if (r) { data = r; draw(); flash('Your password is removed.') }
      } }) : null))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    again.setCustomValidity(pw.value === again.value ? '' : 'The two passwords are not the same.')
    if (!form.reportValidity()) return
    const r = await busy(save, () => api('/applicant/password', { method: 'POST', body: { password: pw.value } }))
    if (r) { data = r; draw(); flash(set ? 'Your password is changed.' : 'Your password is set. You can now sign in with it.') }
  })
  again.addEventListener('input', () => again.setCustomValidity(''))
  return h('section', { class: 'card' }, h('h2', { text: 'Password' }),
    h('p', { class: 'fine', text: set
      ? `You can sign in with your password (set ${when(data.password.at)}), an emailed link, Google or LinkedIn.`
      : 'Optional. Set one to sign in without waiting for an email. At least 10 characters.' }),
    form)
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

// ---------------- privacy ----------------

function privacy() {
  const pv = data.privacy
  const pool = h('button', { type: 'button', text: pv.pool ? 'Stop keeping my details' : 'Keep my details for future vacancies' })
  pool.addEventListener('click', async () => { const r = await busy(pool, () => api('/applicant/privacy', { method: 'POST', body: { pool: !pv.pool } })); if (r) { data = r; draw(); flash('Saved.') } })
  const erase = h('button', { class: 'danger', type: 'button', text: 'Ask for my data to be deleted', disabled: pv.eraseRequested ? true : null })
  erase.addEventListener('click', async () => {
    if (!confirm('Ask us to delete your personal data, applications and CVs? Applications in progress stop. Our team confirms by email.')) return
    const r = await busy(erase, () => api('/applicant/privacy', { method: 'POST', body: { erase: true } })); if (r) { data = r; draw(); flash('Your request is sent. We will confirm by email once your data is deleted.') }
  })
  const close = h('button', { class: 'danger', type: 'button', text: 'Close my account' })
  close.addEventListener('click', async () => {
    if (!confirm('Close your account? Your saved CV and job alerts are deleted. Applications you sent stay with our team.')) return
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

window.addEventListener('hashchange', () => { const t = hashTab(); if (data && t !== tab) { tab = t; draw() } })
start()
