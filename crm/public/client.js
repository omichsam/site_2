// The client portal: /client. For people at a client company, invited by the team. They follow
// their company's vacancies, see the candidates shared with them, give feedback and ask for a vacancy.
import { api, busy, flash, h, signInPage, tabs, topBar, when } from './portal-kit.js'

const app = document.getElementById('app')
let data = null
const TABS = ['vacancies', 'candidates', 'request']
const hashTab = () => { const t = location.hash.slice(1); return TABS.includes(t) ? t : 'vacancies' }
let tab = hashTab()
const DECISIONS = [['interview', 'Interview'], ['maybe', 'Maybe'], ['decline', 'Not for us']]

async function start() {
  tab = hashTab()
  try {
    const me = await api('/me')
    if (me.kind !== 'client') { const e = new Error('Please sign in.'); e.signedOut = true; throw e }
    data = await api('/client'); draw()
  } catch (e) {
    if (e.signedOut) {
      app.replaceChildren(signInPage('client', {
        eyebrow: 'Client portal',
        headline: 'Your hiring, in clear view.',
        lead: 'Follow the vacancies we are filling for you, from shortlist to hire.',
        points: ['See progress on every vacancy', 'Review the candidates we put forward', 'Give feedback and ask for new roles'],
        title: 'Sign in',
        sub: 'Use the email address your Avenyra contact invited.',
        note: 'Access is by invitation. No invitation yet? Ask your contact at Avenyra.',
      }, start))
    } else app.replaceChildren(h('section', { class: 'card' }, h('h1', { text: 'Something went wrong' }), h('p', { text: e.message })))
  }
}

function draw() {
  const cands = data.jobs.flatMap((j) => j.candidates)
  const waiting = cands.filter((c) => !c.feedback.length).length
  const open = data.jobs.filter((j) => j.statusKey === 'open').length
  const pick = (k) => { tab = k; draw() }
  app.replaceChildren(
    topBar(`${data.agency} · ${data.company.name}`, data.me.email),
    h('div', { class: 'hello' }, h('h1', { text: data.company.name }),
      h('p', { class: 'muted', text: waiting ? `${waiting} candidate${waiting === 1 ? ' is' : 's are'} waiting for your feedback.` : 'Your vacancies and the candidates we have shared with you.' })),
    h('div', { class: 'tiles' },
      tile(open, 'Open vacancies'), tile(cands.length, 'Candidates shared'), tile(waiting, 'Waiting for your feedback', waiting > 0), tile(data.jobs.reduce((n, j) => n + j.counts.hired, 0), 'Hired')),
    tabs([['vacancies', 'Vacancies'], ['candidates', 'Candidates', waiting || null], ['request', 'Ask for a vacancy']], tab, pick),
    h('div', { id: 'flash', 'aria-live': 'polite' }),
    tab === 'candidates' ? candidates(cands) : tab === 'request' ? request() : vacancies(),
    h('p', { class: 'fine foot' }, `Your team: ${data.team.join(', ')} · Questions: `, h('a', { href: `mailto:${data.contactEmail}`, text: data.contactEmail })))
}
const tile = (n, label, hot = false) => h('div', { class: `tile${hot ? ' hot' : ''}` }, h('b', { text: String(n) }), h('span', { text: label }))

function vacancies() {
  if (!data.jobs.length) return h('section', { class: 'card empty' }, h('h2', { text: 'No vacancies yet' }),
    h('p', { class: 'muted', text: 'When we start recruiting for you, the vacancy shows here. You can also ask for one.' }),
    h('div', { class: 'btns' }, h('button', { class: 'primary', type: 'button', text: 'Ask for a vacancy', onclick: () => { tab = 'request'; history.replaceState(null, '', '#request'); draw() } })))
  return h('div', { class: 'stack' }, ...data.jobs.map((j) => h('section', { class: 'card' },
    h('div', { class: 'row-head' },
      h('div', {}, h('h2', { text: j.title }), h('p', { class: 'fine', text: [j.ref, j.location, j.type, j.openings ? `${j.openings} position${j.openings === 1 ? '' : 's'}` : '', j.closing ? `closes ${when(j.closing)}` : ''].filter(Boolean).join(' · ') })),
      h('span', { class: `status ${j.statusKey === 'open' ? 'successful' : j.statusKey === 'closed' ? 'closed' : ''}`, text: j.requested && j.statusKey === 'draft' ? 'Requested' : j.status })),
    h('div', { class: 'counts' },
      h('span', {}, h('b', { text: String(j.counts.applications) }), ' applications'), h('span', {}, h('b', { text: String(j.counts.active) }), ' in progress'),
      h('span', {}, h('b', { text: String(j.counts.shared) }), ' shared with you'), h('span', {}, h('b', { text: String(j.counts.hired) }), ' hired')),
    j.candidates.length ? h('div', { class: 'stack' }, ...j.candidates.map((c) => candidate(c))) : h('p', { class: 'fine', text: j.statusKey === 'open' ? 'We will share candidates here once we have screened the applications.' : '' }))))
}

function candidates(list) {
  if (!list.length) return h('section', { class: 'card empty' }, h('h2', { text: 'No candidates shared yet' }), h('p', { class: 'muted', text: 'Candidates we put forward for your vacancies show here.' }))
  const byJob = data.jobs.filter((j) => j.candidates.length)
  return h('div', { class: 'stack' }, ...byJob.map((j) => h('section', { class: 'card' }, h('h2', { text: j.title }), h('div', { class: 'stack' }, ...j.candidates.map((c) => candidate(c))))))
}

function candidate(c) {
  const note = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'A note for our team (optional)', 'aria-label': `Note about ${c.name}` })
  const last = c.feedback[c.feedback.length - 1]
  const facts = [['Based in', c.location], ['Experience', c.experience], ['Education', c.education], ['Skills', c.skills]].filter(([, v]) => v)
  return h('article', { class: 'cand' },
    h('div', { class: 'row-head' },
      h('div', {}, h('h3', { text: c.name }), h('p', { class: 'fine', text: [c.ref, c.stage, `shared ${when(c.sharedAt)}`].filter(Boolean).join(' · ') })),
      last ? h('span', { class: `status fb-${last.decision}`, text: last.label }) : h('span', { class: 'status pending', text: 'Waiting for you' })),
    c.summary ? h('p', { class: 'pre', text: c.summary }) : null,
    facts.length ? h('dl', { class: 'facts' }, ...facts.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { class: 'pre', text: v })])) : null,
    c.cv ? h('div', { class: 'btns' }, h('a', { class: 'btn quiet', href: `/api/p/client/cv/${c.ref}`, text: 'Download CV' })) : null,
    c.feedback.length ? h('ul', { class: 'fb-list' }, ...c.feedback.map((f) => h('li', {}, h('b', { text: f.label }), ` · ${f.author} · ${when(f.at)}`, f.note ? h('div', { class: 'pre', text: f.note }) : null))) : null,
    h('div', { class: 'fb-box' }, h('span', { class: 'q-label', text: 'What do you think?' }), note,
      h('div', { class: 'btns' }, ...DECISIONS.map(([k, label]) => h('button', { type: 'button', class: k === 'interview' ? 'primary' : k === 'decline' ? 'danger' : '', text: label, onclick: async (e) => {
        const r = await busy(e.target, () => api('/client/feedback', { method: 'POST', body: { ref: c.ref, decision: k, note: note.value } }))
        if (r) { data = r; draw(); flash(`Thank you. We have passed your feedback on ${c.name} to the recruiter.`) }
      } })))))
}

function request() {
  const f = (name, label, attrs = {}) => h('label', {}, label, h(attrs.rows ? 'textarea' : 'input', { name, maxlength: attrs.max || 120, ...attrs }))
  const send = h('button', { class: 'primary', type: 'submit', text: 'Send the request' })
  const form = h('form', { class: 'stack' },
    h('div', { class: 'grid2' }, f('title', 'Job title', { required: true }), f('location', 'Location'), f('employmentType', 'Type of employment', { placeholder: 'e.g. Permanent, contract' }),
      f('openings', 'Number of positions', { type: 'number', min: 1, max: 999, value: '1' }), f('start', 'Wanted start date', { type: 'date' }), f('budget', 'Budget or salary range (optional)')),
    f('description', 'What the role involves, and who you are looking for', { rows: 6, max: 6000 }),
    h('div', { class: 'btns' }, send))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!form.reportValidity()) return
    const r = await busy(send, () => api('/client/request', { method: 'POST', body: Object.fromEntries(new FormData(form).entries()) }))
    if (r) { data = r; tab = 'vacancies'; history.replaceState(null, '', '#vacancies'); draw(); flash(`Thank you. Your request ${r.ref} is with our team; we will be in touch to agree the details.`) }
  })
  return h('section', { class: 'card' }, h('h2', { text: 'Ask for a new vacancy' }),
    h('p', { class: 'muted', text: 'Tell us about the position. Our team prepares the advert with you before anything is published.' }), form)
}

window.addEventListener('hashchange', () => { const t = hashTab(); if (data && t !== tab) { tab = t; draw() } })
start()
