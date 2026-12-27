// Shared by the applicant account (account.js) and the client portal (client.js):
// building elements, calling the API, and the sign-in / sign-up screen.

import { chooseSide, signInAnywhere } from './side-pick.js'
import { CANCELLED, confirmAndSend } from './check-first.js'

export const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue
    if (k === 'text') el.textContent = v
    else if (k === 'value') el.value = v
    // Through the DOM: the page's security policy blocks style="" attributes.
    else if (k === 'style') el.style.cssText = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)))
  return el
}

export const when = (iso) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '')
export const initials = (s) => (s || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')
/** "3 days ago", "in 2 days", "today". */
export function ago(iso) {
  if (!iso) return ''
  const t = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).getTime()
  const d = Math.round((t - Date.now()) / 86400e3)
  if (Math.abs(t - Date.now()) < 3600e3 * 20 && new Date(t).toDateString() === new Date().toDateString()) return 'today'
  if (d === 0) return t < Date.now() ? 'yesterday' : 'tomorrow'
  if (d === -1) return 'yesterday'
  if (d === 1) return 'tomorrow'
  const n = Math.abs(d)
  const u = n >= 60 ? `${Math.round(n / 30)} months` : n >= 14 ? `${Math.round(n / 7)} weeks` : `${n} days`
  return d < 0 ? `${u} ago` : `in ${u}`
}
export const day = (iso) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '')
export const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`)

/** Calls /api/p/…. body: an object (sent as JSON) or FormData. Throws with the server's message. */
export async function api(path, { method = 'GET', body = null, checked = false } = {}) {
  // Check before you do it (check-first.js): a short box before sending, deleting, approving and the like.
  const opts = { method, headers: { 'x-portal': '1' }, credentials: 'same-origin' }
  if (body instanceof FormData) opts.body = body
  else if (body) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json' }
  const res = await confirmAndSend(method, `/api/p${path}`, body, (extra) => fetch(`/api/p${path}`, { ...opts, headers: { ...opts.headers, ...extra } }), { checked })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401) { const e = new Error(data.error || 'Please sign in.'); e.signedOut = true; throw e }
  if (!res.ok || !data.ok) { const e = new Error(data.error || 'Something went wrong. Please try again.'); e.fromServer = !!data.error; throw e }
  return data
}

/** A short message at the top of the page. */
export function flash(text, err = false) {
  if (text === CANCELLED) return
  const box = document.getElementById('flash')
  if (!box) return
  box.replaceChildren(h('div', { class: `msg${err ? ' err' : ''}`, role: err ? 'alert' : 'status', text }))
  if (!err) setTimeout(() => { if (box.textContent === text) box.replaceChildren() }, 6000)
}

/** Runs an action with the button busy, showing errors. Returns the result, or null on error. */
export async function busy(btn, fn, done = '') {
  const label = btn?.textContent
  if (btn) { btn.disabled = true; btn.textContent = 'Please wait…' }
  try { const r = await fn(); if (done) flash(done); return r ?? true } catch (e) { flash(e.message, true); return null } finally { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = label } }
}

let methods = null
/** Which extra ways to sign in the server offers (Google, LinkedIn). */
const signInMethods = () => (methods ??= api('/methods').catch(() => ({})))

const GOOGLE_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/></svg>'
const LINKEDIN_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect width="24" height="24" rx="4" fill="#0A66C2"/><path fill="#fff" d="M7.1 9.5H4.6V19h2.5zM5.9 5a1.4 1.4 0 1 0 0 2.9 1.4 1.4 0 0 0 0-2.9zM19.4 13.6c0-2.6-.6-4.4-3.6-4.4-1.4 0-2.4.8-2.8 1.5V9.5h-2.4V19h2.5v-4.7c0-1.2.2-2.4 1.8-2.4 1.5 0 1.5 1.4 1.5 2.5V19h2.5z"/></svg>'

function providerButton(getKind, p, label, svg) {
  const a = h('a', { class: 'oauth-btn', href: '#' })
  a.innerHTML = svg
  a.append(h('span', { text: label }))
  a.addEventListener('click', async (e) => {
    e.preventDefault()
    // On the shared sign-in, the account type is asked first (Google and LinkedIn sign in one side).
    const kind = await getKind()
    if (!kind) return
    a.classList.add('going')
    // Come back to the same place, e.g. #apply=<role> from the Jobs page.
    const back = kind === 'applicant' ? location.hash.slice(1).replace(/^signin(-error)?=.*$/, '') : ''
    location.href = `/api/p/oauth/${p}/start?${new URLSearchParams({ kind, back })}`
  })
  return a
}

export const svg = (body, size = 20) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true')
  s.innerHTML = body
  return s
}
const line = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
export const ICON = {
  check: '<path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M4 7.5l8 5.5 8-5.5'),
  eye: line('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z') + '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  eyeOff: line('M4 4l16 16M10.6 6A9.7 9.7 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-3 3.7M6.6 7.3C4 9.1 2.5 12 2.5 12S6 18.5 12 18.5c1.7 0 3.2-.5 4.4-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2'),
  back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M8 10.5V8a4 4 0 0 1 8 0v2.5'),
  seeker: '<circle cx="12" cy="8" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5'),
  employer: '<rect x="3.5" y="7.5" width="17" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3.5 13h17'),
  clock: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M12 7.5V12l3 2'),
  home: line('M4 10.5L12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 0 1 4 19z'),
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="13" y="13" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  people: '<circle cx="9" cy="8.5" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.8c1.8.6 3 2.2 3.5 4.7'),
  board: '<rect x="3.5" y="4" width="5" height="16" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="10" y="4" width="5" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="16.5" y="4" width="4" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M3.5 10h17M8 3v4M16 3v4'),
  user: '<circle cx="12" cy="8.5" r="3.8" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M4.5 20.5c.9-3.8 3.9-6 7.5-6s6.6 2.2 7.5 6'),
  search: '<circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M15 15l5 5'),
  bookmark: line('M6.5 4h11v16.5L12 16.5l-5.5 4z'),
  bookmarkOn: '<path d="M6.5 4h11v16.5L12 16.5l-5.5 4z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  bell: line('M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0'),
  shield: line('M12 3.5l7.5 3v5.5c0 4.5-3.2 7.6-7.5 8.5-4.3-.9-7.5-4-7.5-8.5V6.5z'),
  file: line('M7 3.5h7l4.5 4.5v12.5H7zM14 3.5V8h4.5M9.5 12.5h6M9.5 16h6'),
  plus: line('M12 5v14M5 12h14'),
  more: '<circle cx="5.5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="18.5" cy="12" r="1.7" fill="currentColor"/>',
  menu: line('M4 7h16M4 12h16M4 17h16'),
  close: line('M6 6l12 12M18 6L6 18'),
  logout: line('M14.5 4.5h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-3M10 16.5L5.5 12 10 7.5M5.5 12h10'),
  star: '<path d="M12 3.8l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.4l-5.1 2.8L8 13.6 3.8 9.7l5.7-.7z" fill="currentColor"/>',
  pin: line('M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z') + '<circle cx="12" cy="10" r="2.3" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  video: '<rect x="3" y="6.5" width="12.5" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M15.5 10.5l5-3v9l-5-3'),
  phone: line('M5 4.5h3.5l1.7 4.3-2.2 1.4a11 11 0 0 0 5.8 5.8l1.4-2.2 4.3 1.7V19a1.5 1.5 0 0 1-1.5 1.5A15.5 15.5 0 0 1 3.5 6 1.5 1.5 0 0 1 5 4.5z'),
  download: line('M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14'),
  arrow: line('M5 12h14M13 6l6 6-6 6'),
  spark: line('M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.6 2.6M15.4 15.4L18 18M6 18l2.6-2.6M15.4 8.6L18 6'),
  alert: line('M12 4L2.8 19.5h18.4zM12 10v4.5') + '<circle cx="12" cy="17" r="1" fill="currentColor"/>',
  help: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M9.7 9.5a2.4 2.4 0 0 1 4.6.9c0 1.6-2.3 2-2.3 3.6') + '<circle cx="12" cy="16.8" r="1" fill="currentColor"/>',
  trash: line('M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5'),
  camera: line('M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z') + '<circle cx="12" cy="13.3" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  gear: '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4L18 18M6 18l1.6-1.6M16.4 7.6L18 6'),
  sliders: line('M4 7h9M17 7h3M4 17h3M11 17h9') + '<circle cx="15" cy="7" r="2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="17" r="2" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  plug: line('M9 3.5v5M15 3.5v5M6.5 8.5h11V12a5.5 5.5 0 0 1-11 0zM12 17.5v3'),
  sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M9.5 4.5v15'),
  building: line('M4.5 20.5V5.5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M14.5 9.5h4a1 1 0 0 1 1 1v10M3 20.5h18M8 8h3M8 11.5h3M8 15h3'),
}

/** What each side of the sign-in page says. */
export const AUDIENCE = {
  all: {
    label: 'Everyone', page: '/', title: 'Sign in · Avenyra Global',
    eyebrow: 'Avenyra Global portal', headline: 'One sign-in for everyone.',
    lead: 'Job seekers, employers and our team all sign in here. If your sign-in opens more than one, you choose where to go.',
    points: ['Job seekers: follow every application', 'Employers: vacancies, candidates and interviews', 'Switch between your profiles at any time'],
  },
  applicant: {
    label: 'Job seeker', page: '/account', title: 'Your applicant account',
    eyebrow: 'For job seekers', headline: 'Your next role, all in one place.',
    lead: 'One account for every application you send to Avenyra Global.',
    points: ['Follow each application, step by step', 'Keep your CV ready and apply in a few clicks', 'Get new vacancies that match you by email'],
    sub: 'New here? Your account is made the first time you sign in.',
    createSub: 'One account for all your applications. It takes a minute.',
    note: 'Applications you already sent from this address appear in your account.',
  },
  client: {
    label: 'Employer', page: '/client', title: 'Client portal',
    eyebrow: 'For employers', headline: 'Your hiring, in clear view.',
    lead: 'Follow the vacancies we fill for you, review shortlisted candidates and give feedback in one place.',
    points: ['See progress on every vacancy', 'Review the candidates we put forward', 'Ask for a new role in a minute'],
    sub: 'New employer? Sign up with your work email and tell us about your company.',
    createSub: 'Sign up with your work email, then tell us about your company. We confirm every new employer by hand.',
    note: 'We confirm every new employer account by hand, so only the right people see your candidates.',
  },
}

/** The brand panel beside a card: who it's for and what they get. */
function brandSide(o) {
  return h('aside', { class: 'auth-side' },
    h('img', { class: 'auth-logo', src: '/brand/avenyra-logo-light.png', alt: 'Avenyra Global', width: 150, height: 50 }),
    h('div', { class: 'auth-pitch' },
      h('p', { class: 'auth-eyebrow', text: o.eyebrow }),
      h('h2', { text: o.headline }),
      h('p', { class: 'auth-lead', text: o.lead }),
      o.points?.length ? h('ul', { class: 'auth-points' }, ...o.points.map((t) => h('li', {}, h('span', { class: 'tick' }, svg(ICON.check, 14)), t))) : null),
    h('p', { class: 'auth-safe' }, svg(ICON.lock, 15), 'Private to you. Sign-in is encrypted and rate-limited.'))
}

/** The split screen used before someone is fully in: brand panel + one card. */
export function authShell(side, card, { back = true } = {}) {
  let sideEl = brandSide(side)
  const link = h('a', { class: 'auth-back', href: '/', hidden: true }, svg(ICON.back, 16), 'Back to the website')
  if (back) signInMethods().then((m) => { if (m.site) { link.href = m.site; link.hidden = false } })
  const el = h('div', { class: 'auth' }, sideEl,
    h('div', { class: 'auth-main' }, h('div', { class: 'auth-inner' }, h('div', { id: 'flash', 'aria-live': 'polite' }), card, back ? link : null)))
  el.setSide = (o) => { const n = brandSide(o); sideEl.replaceWith(n); sideEl = n }
  return el
}

/**
 * The signed-out screen for job seekers and employers: choose Job seeker, Employer or Team (which opens the team sign-in), then sign in or
 * sign up in one step (Google, LinkedIn, an emailed link and code, or a password).
 * onDone(kind) runs once signed in; the page sends people to the other portal when needed.
 */
export function signInPage(kind, onDone) {
  let shell
  // The sign-in itself is the same for everyone; the side panel follows the account type only
  // while creating an account (onKind(null): back to the shared panel).
  const card = signInCard(kind, (k) => {
    shell.setSide(AUDIENCE[k || 'all'])
    document.title = AUDIENCE[k || 'all'].title
    // One address for the whole portal: a reload shows this sign-in again (see boot.js).
    if (k) try { sessionStorage.setItem('avg-side', k) } catch {}
  }, onDone)
  const first = card.startsCreating ? card.kind : 'all'
  shell = authShell(AUDIENCE[first], card)
  document.title = AUDIENCE[first].title
  return shell
}

const go = (kind, pageKind, start) => { if (kind === pageKind) start(); else location.assign(AUDIENCE[kind].page + (kind === 'applicant' ? location.hash : '')) }

/**
 * After signing in from either page: someone with both a job seeker and an employer profile
 * (when an admin allows it) chooses which to open; everyone else goes straight to theirs.
 */
export const afterSignIn = (pageKind, start) => async (kind) => {
  const me = await api('/me').catch(() => null)
  if (!me?.dual || !me.other || me.other.paused) return go(kind, pageKind, start)
  const app = document.getElementById('app')
  const option = (k, text) => h('button', { type: 'button', class: `choice${k === kind ? ' last' : ''}`, onclick: async (e) => {
    const btn = e.currentTarget
    btn.disabled = true
    try {
      if (k !== me.kind) { await api('/switch', { method: 'POST', body: { kind: k } }); location.assign(AUDIENCE[k].page + (k === 'applicant' ? location.hash : '')); return }
      go(k, pageKind, start)
    } catch (x) { btn.disabled = false; flash(x.message, true) }
  } }, h('span', { class: 'choice-ic' }, svg(k === 'applicant' ? ICON.seeker : ICON.employer, 22)),
    h('span', { class: 'choice-t' }, h('b', { text: AUDIENCE[k].label }), h('span', { text })), svg(ICON.back, 16))
  const employerText = (me.kind === 'client' ? false : me.other.pending) ? 'Waiting for our approval' : 'Your vacancies and candidates'
  const card = h('section', { class: 'card signin' },
    h('div', { class: 'signin-head' }, h('h1', { text: 'Choose a profile' }),
      h('p', { class: 'muted signin-sub' }, 'You have two profiles on ', h('b', { text: me.email }), '. You can switch at any time from the top of the page.')),
    h('div', { class: 'choices' }, option('applicant', 'Your applications, CV and job alerts'), option('client', employerText)))
  app.replaceChildren(authShell({ eyebrow: 'Welcome back', headline: me.name ? `Hello, ${me.name.split(/\s+/)[0]}.` : 'Welcome back.', lead: 'Where would you like to go?', points: [] }, card, { back: false }))
}

let meCache = null
/** Who is signed in to this portal: boot.js's answer from when the page opened, used once while it
 *  shows someone signed in (later calls, and any after signing in, ask the server). */
export function me() {
  const first = window.__boot?.['/api/p/me']
  if (first?.kind) { delete window.__boot['/api/p/me']; meCache ??= Promise.resolve(first); return Promise.resolve(first) }
  return api('/me')
}
/**
 * "Switch to Employer" / "Add an employer profile": shown when an admin allows one sign-in to hold
 * both profiles. Empty otherwise. Fills itself in once the server answers.
 */
export function profileSwitch(className = 'quiet small') {
  const box = h('span', { class: 'profile-switch' })
  // Also signed in to the team portal in this browser: a way back to it.
  ;(window.__boot?.['/api/session'] ? Promise.resolve(window.__boot['/api/session']) : fetch('/api/session', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))).then((st) => {
    if (!st?.user) return
    box.prepend(h('a', { class: `${className} profile-team`, href: '/?as=team' }, svg(ICON.people, 16), 'Open the team portal'))
  })
  ;(meCache ??= api('/me').catch(() => null)).then((me) => {
    if (!me?.dual || !me.kind) return
    const k = me.kind === 'client' ? 'applicant' : 'client'
    const has = me.other && !me.other.paused
    if (me.other?.paused) return
    const btn = h('button', { class: className, type: 'button' }, svg(k === 'applicant' ? ICON.seeker : ICON.employer, 16), has ? `Switch to ${AUDIENCE[k].label.toLowerCase()}` : k === 'client' ? 'Also hiring? Add an employer profile' : 'Add a job seeker profile')
    btn.addEventListener('click', async () => {
      if (has ? !(await ask({ title: `Switch to your ${AUDIENCE[k].label.toLowerCase()} profile?`, text: 'You stay signed in; this page closes and the other one opens.', ok: 'Switch', icon: 'user', risky: false }))
        : !(await ask({ title: k === 'client' ? 'Add an employer profile?' : 'Add a job seeker profile?', ok: 'Add profile', icon: 'user', text: k === 'client'
          ? `It uses the same sign-in, ${me.email}. You'll tell us about your company, and we confirm new employers by hand.`
          : `It uses the same sign-in, ${me.email}. You can then apply for jobs too.` }))) return
      const r = await busy(btn, () => api('/switch', { method: 'POST', body: { kind: k, create: !has } }))
      if (r) location.assign(AUDIENCE[k].page)
    })
    box.append(btn)
  })
  return box
}

export function signInCard(startKind, onKind, onDone) {
  let kind = startKind
  let login = ''
  // #signup or #signup=client (links from the website and the team sign-in) opens "Create account".
  // After applying on the website, #signup=applicant&email=…&name=… fills in what they already typed
  // (the #part never reaches a server); applications from that address then show in the new account.
  const signupHash = location.hash.match(/^#signup(?:=(applicant|client))?(?:&(.*))?$/)
  let draft = null // what they typed into "Create account", for "Send it again"
  if (signupHash) {
    if (signupHash[1]) kind = signupHash[1]
    const pre = new URLSearchParams(signupHash[2] || '')
    if (pre.get('email') || pre.get('name')) draft = { name: (pre.get('name') || '').slice(0, 120), email: (pre.get('email') || '').slice(0, 200) }
    history.replaceState(null, '', location.pathname + location.search)
  }
  if (kind !== 'client') kind = 'applicant'
  let tab = signupHash ? 'create' : 'signin' // signin | create
  const card = h('section', { class: 'card signin' })
  const err = h('p', { class: 'msg err', role: 'alert', hidden: true })
  const show = (m) => { err.textContent = m; err.hidden = !m }
  const put = (...kids) => card.replaceChildren(...kids.flat().filter(Boolean))
  const quick = h('div', { class: 'oauth', hidden: true })
  // The account type last used in this browser (job seeker or employer), so it isn't asked every time.
  const lastKind = () => { try { const k = localStorage.getItem('avg-last-kind'); return k === 'client' || k === 'applicant' ? k : '' } catch { return '' } }
  const keepKind = (k) => { try { if (k === 'client' || k === 'applicant') localStorage.setItem('avg-last-kind', k) } catch { /* private mode */ } }
  const askKind = async () => { const k = await chooseSide(['applicant', 'client'], '', { title: 'Which account?', sub: 'Choose the account to open with this sign-in. New here? One is made for you.' }); if (k) { keepKind(k); kind = k } return k }
  // Creating an account: the type chosen above. Signing in: the one used last time, else ask (Google is one sign-in per side).
  const oauthKind = () => (tab === 'create' ? kind : lastKind() || askKind())
  if (lastKind() && !signupHash) kind = lastKind()
  signInMethods().then((m) => {
    quick.replaceChildren(
      m.google ? providerButton(oauthKind, 'google', 'Google', GOOGLE_SVG) : '',
      m.linkedin ? providerButton(oauthKind, 'linkedin', 'LinkedIn', LINKEDIN_SVG) : '')
    quick.classList.toggle('one', !(m.google && m.linkedin))
    if (m.google || m.linkedin) quick.hidden = false
  })
  const or = (text) => h('p', { class: 'or' }, h('span', { text }))
  const remember = () => { const v = card.querySelector('[name=login], [name=email]')?.value.trim(); if (v) login = v }
  const redraw = () => (tab === 'create' ? stepCreate() : stepSignIn())

  // No "who are you" tabs: signing in finds every profile the sign-in opens (side-pick.js) and asks
  // which when there are several. The account type is chosen only where it matters: a new account,
  // or an emailed sign-in link.
  const kindPick = (label, again) => h('div', { class: 'kind-pick', role: 'group', 'aria-label': label },
    h('p', { class: 'kind-pick-l', text: label }),
    h('div', { class: 'kind-pick-row' }, ...[['applicant', 'Find a job', 'Apply and follow your applications'], ['client', 'Hire people', 'Vacancies and candidates for your company']].map(([k, t, sub]) => h('button', {
      type: 'button', 'aria-pressed': String(kind === k), class: `kind-opt${kind === k ? ' on' : ''}`,
      onclick: () => { if (kind === k) return; remember(); kind = k; show(''); onKind?.(k); again() },
    }, h('span', { class: 'kind-ic' }, svg(k === 'applicant' ? ICON.seeker : ICON.employer, 20)), h('span', { class: 'kind-t' }, h('b', { text: t }), h('small', { text: sub }))))))
  const tabsEl = () => h('div', { class: 'seg', role: 'tablist', 'aria-label': 'Sign in or create an account' },
    ...[['signin', 'Sign in'], ['create', 'Create account']].map(([k, label]) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(tab === k), class: tab === k ? 'on' : null, text: label,
      onclick: () => { if (tab === k) return; remember(); tab = k; show(''); onKind?.(k === 'create' ? kind : null); redraw() },
    })))
  const head = (title, sub) => [h('div', { class: 'signin-head' }, h('h1', { text: title }), sub ? h('p', { class: 'muted signin-sub', text: sub }) : null), tabsEl()]

  // The default: email or username, and password.
  const stepSignIn = () => {
    tab = 'signin'
    const user = h('input', { name: 'login', type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, value: login, placeholder: 'name@example.com or username' })
    const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true })
    const go = h('button', { class: 'primary wide', type: 'submit', text: 'Sign in' })
    put(...head('Welcome back', 'One sign-in for job seekers, employers and our team.'),
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        login = user.value.trim()
        go.disabled = true; go.textContent = 'Signing in…'
        // The same sign-in opens every side it belongs to: a popup asks which when there is more than one.
        try {
          const side = await signInAnywhere(login, pw.value)
          if (!side) { go.disabled = false; go.textContent = 'Sign in'; return }
          keepKind(side)
          // The team goes back to the page it asked for before signing in.
          let after = ''
          try { after = sessionStorage.getItem('avg-after') || ''; sessionStorage.removeItem('avg-after') } catch { /* private mode */ }
          if (side === 'team') location.assign(`/?as=team${/^#\//.test(after) ? after : ''}`)
          else if (side === kind) onDone(kind); else location.assign(`/?as=${side}`)
        } catch (x) { show(x.message); go.disabled = false; go.textContent = 'Sign in' }
      } },
      h('label', {}, 'Email or username', user),
      h('label', {}, h('span', { class: 'label-row' }, 'Password', h('button', { class: 'link small', type: 'button', text: 'Forgot password?', onclick: () => { remember(); show(''); stepLink(true) } })), peekable(pw)),
      err, go),
      or('or'),
      quick,
      lastKind() && !quick.hidden ? h('p', { class: 'fine signin-note center last-kind' }, `Google, LinkedIn and emailed links open your ${AUDIENCE[lastKind()].label.toLowerCase()} account. `,
        h('button', { class: 'link', type: 'button', text: 'Change', onclick: async () => { if (await askKind()) stepSignIn() } })) : null,
      h('div', { class: 'alt-btns' }, h('button', { class: 'quiet wide', type: 'button', onclick: () => { remember(); show(''); stepLink(false) } }, svg(ICON.mail, 18), 'Email me a sign-in link')),
      h('p', { class: 'fine signin-note center' }, 'New here? ', h('button', { class: 'link', type: 'button', text: 'Create an account', onclick: () => { remember(); tab = 'create'; show(''); onKind?.(kind); stepCreate() } }), '. Team members are invited by an admin.'))
    ;(login ? pw : user).focus({ preventScroll: true })
  }

  // Create account: confirmed by a link we email.
  const stepCreate = () => {
    tab = 'create'
    const d = draft || {}
    const name = h('input', { name: 'name', autocomplete: 'name', required: true, maxlength: 120, value: d.name || '' })
    const mail = h('input', { name: 'email', type: 'email', autocomplete: 'email', required: true, value: d.email || (login.includes('@') ? login : ''), placeholder: kind === 'client' ? 'name@company.com' : 'name@example.com' })
    const user = h('input', { name: 'username', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, minlength: 3, maxlength: 30, pattern: '[A-Za-z0-9][A-Za-z0-9._\\-]{2,29}', value: d.username || (login && !login.includes('@') ? login : ''), placeholder: 'e.g. jane.wanjiku' })
    const pw = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 10, maxlength: 200 })
    // Suggest a username from the name, until they type their own.
    let touched = !!user.value
    user.addEventListener('input', () => { touched = true })
    name.addEventListener('input', () => { if (!touched) user.value = name.value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 30) })
    // A name filled in from the website suggests the username straight away.
    if (!touched && name.value) name.dispatchEvent(new Event('input'))
    const go = h('button', { class: 'primary wide', type: 'submit', text: 'Create account' })
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault(); show('')
      if (!form.reportValidity()) return
      draft = { name: name.value.trim(), email: mail.value.trim(), username: user.value.trim(), password: pw.value }
      go.disabled = true; go.textContent = 'Creating…'
      try { await api('/signup', { method: 'POST', body: { kind, ...draft } }); keepKind(kind); login = draft.email; stepConfirm() } catch (x) { show(x.message); go.disabled = false; go.textContent = 'Create account' }
    } },
      h('label', {}, 'Full name', name),
      h('label', {}, kind === 'client' ? 'Work email' : 'Email address', mail),
      h('label', {}, 'Username', user, h('span', { class: 'hint', text: '3–30 letters or numbers. You can sign in with it or your email.' })),
      h('label', {}, 'Password', peekable(pw), h('span', { class: 'hint', text: 'At least 10 characters.' })),
      err, go)
    put(...head('Create your account', ''), kindPick('I want to', stepCreate), h('p', { class: 'muted signin-sub kind-sub', text: AUDIENCE[kind].createSub }), form, quick.hidden ? null : [or('or sign up with'), quick],
      h('p', { class: 'fine signin-note center', text: `We'll email you a link to confirm your address.${kind === 'applicant' ? ` ${AUDIENCE[kind].note}` : ''}` }))
    ;(d.name ? pw : name).focus({ preventScroll: true })
  }

  const stepConfirm = () => {
    put(
      h('div', { class: 'mail-icon' }, svg(ICON.mail, 28)),
      h('div', { class: 'signin-head' }, h('h1', { text: 'Confirm your email' }),
        h('p', { class: 'muted signin-sub' }, 'We sent a link to ', h('b', { text: draft.email }), '. Open it to finish creating your account. It works for 60 minutes.')),
      err,
      h('p', { class: 'fine signin-note' }, 'Nothing there? Check spam, ',
        h('button', { class: 'link', type: 'button', text: 'send it again', onclick: async (e) => { show(''); const ok = await busy(e.target, () => api('/signup', { method: 'POST', body: { kind, ...draft } })); if (ok) flash('We sent the link again.') } }),
        ' or ', h('button', { class: 'link', type: 'button', text: 'change your details', onclick: () => { show(''); stepCreate() } }), '.'),
      h('button', { class: 'quiet wide', type: 'button', text: 'Back to sign in', onclick: () => { show(''); stepSignIn() } }))
  }

  // An emailed link and code: for a forgotten password, or instead of one.
  const stepLink = (forgot) => {
    const mail = h('input', { name: 'email', type: 'email', autocomplete: 'email', required: true, value: login.includes('@') ? login : '', placeholder: kind === 'client' ? 'name@company.com' : 'name@example.com' })
    const label = 'Email me a sign-in link'
    const go = h('button', { class: 'primary wide', type: 'submit', text: label })
    put(
      h('button', { class: 'back-btn', type: 'button', onclick: () => { remember(); show(''); stepSignIn() } }, svg(ICON.back, 16), 'Back'),
      h('div', { class: 'signin-head' }, h('h1', { text: forgot ? 'Forgot your password?' : 'Sign in by email' }),
        h('p', { class: 'muted signin-sub', text: forgot ? 'We’ll email you a link that signs you straight in. Then you can set a new password under your account.' : 'We’ll email you a link that signs you straight in, with no password.' })),
      kindPick('The account to open', () => stepLink(forgot)),
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        login = mail.value.trim()
        go.disabled = true; go.textContent = 'Sending…'
        try { await api('/code', { method: 'POST', body: { kind, email: login } }); keepKind(kind); stepCode() } catch (x) { show(x.message) } finally { go.disabled = false; go.textContent = label }
      } }, h('label', {}, 'Email address', mail), err, go),
      forgot ? h('p', { class: 'fine signin-note center' }, 'On the team? ', h('a', { class: 'link', href: '/?as=team#/forgot', text: 'Reset your team password' }), '.') : null)
    mail.focus({ preventScroll: true })
  }

  const stepCode = () => {
    const input = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, pattern: '[0-9]{6}', required: true, class: 'code-input', placeholder: '••••••', 'aria-label': '6-digit code' })
    const go = h('button', { class: 'primary wide', type: 'submit', text: 'Sign in' })
    // A full code signs in straight away.
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); if (input.value.length === 6) go.click() })
    put(
      h('div', { class: 'mail-icon' }, svg(ICON.mail, 28)),
      h('div', { class: 'signin-head' }, h('h1', { text: 'Check your email' }),
        h('p', { class: 'muted signin-sub' }, 'We sent a sign-in link to ', h('b', { text: login }), '. Open it on this device, or type the 6-digit code from the same email.')),
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        if (go.disabled) return
        go.disabled = true; go.textContent = 'Signing in…'
        try { await api('/verify', { method: 'POST', body: { kind, email: login, code: input.value } }); onDone(kind) } catch (x) { show(x.message); go.disabled = false; go.textContent = 'Sign in' }
      } }, h('label', { class: 'code-label' }, 'Code', input), err, go),
      h('p', { class: 'fine signin-note' }, 'The link and code work for 10 minutes. Nothing there? Check spam, ',
        h('button', { class: 'link', type: 'button', text: 'send a new email', onclick: async (e) => { show(''); const ok = await busy(e.target, () => api('/code', { method: 'POST', body: { kind, email: login } })); if (ok) flash('We sent a new email.') } }),
        ' or ', h('button', { class: 'link', type: 'button', text: 'go back', onclick: () => { show(''); stepSignIn() } }), '.'))
    input.focus({ preventScroll: true })
  }

  // Arriving from a link in an email (sign-in, or confirming a new account), or back from Google/LinkedIn with a problem.
  const hash = location.hash.slice(1)
  if (hash.startsWith('signin=')) {
    history.replaceState(null, '', location.pathname + location.search)
    put(h('div', { class: 'signing' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('h1', { text: 'Signing you in…' })), err)
    api('/link', { method: 'POST', body: { token: hash.slice(7) } })
      .then((r) => onDone(r.kind || kind))
      .catch((x) => { stepSignIn(); show(x.message) })
    return card
  }
  // A message from the team side (for example "Your session ended"), passed by app.js renderLogin.
  try { const m = sessionStorage.getItem('avg-signin-msg'); if (m) { sessionStorage.removeItem('avg-signin-msg'); show(m) } } catch { /* private mode */ }
  card.startsCreating = tab === 'create'
  card.kind = kind
  if (tab === 'create') stepCreate(); else stepSignIn()
  if (hash.startsWith('signin-error=')) {
    history.replaceState(null, '', location.pathname + location.search)
    try { show(decodeURIComponent(hash.slice(13))) } catch { show('Signing in did not work. Please try again.') }
  }
  return card
}

/** A password input with a show/hide button. */
export function peekable(pw) {
  const eye = h('button', { type: 'button', class: 'peek', 'aria-label': 'Show password', 'aria-pressed': 'false' }, svg(ICON.eye, 18))
  eye.addEventListener('click', () => {
    const on = pw.type === 'password'
    pw.type = on ? 'text' : 'password'
    eye.setAttribute('aria-pressed', String(on)); eye.setAttribute('aria-label', on ? 'Hide password' : 'Show password')
    eye.replaceChildren(svg(on ? ICON.eyeOff : ICON.eye, 18)); pw.focus()
  })
  return h('span', { class: 'pw' }, pw, eye)
}

/**
 * The optional password, in the account: another way to sign in besides the emailed link,
 * Google or LinkedIn. path: /applicant/password or /client/password. onSaved(newData).
 */
export function passwordCard(info, email, path, onSaved) {
  const set = info?.set
  const base = path.replace(/\/password$/, '')
  const uname = h('input', { autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, minlength: 3, maxlength: 30, pattern: '[A-Za-z0-9][A-Za-z0-9._\\-]{2,29}', value: info?.username || '' })
  const saveName = h('button', { class: info?.username ? 'quiet' : 'primary', type: 'submit', text: info?.username ? 'Change username' : 'Save username' })
  const nameForm = h('form', { class: 'inline-form' }, h('label', {}, 'Username', uname), saveName)
  nameForm.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!nameForm.reportValidity()) return
    const r = await busy(saveName, () => api(`${base}/username`, { method: 'POST', body: { username: uname.value.trim() } }))
    if (r) { onSaved(r); flash('Your username is saved. You can sign in with it.') }
  })
  const pw = h('input', { type: 'password', autocomplete: 'new-password', minlength: 10, maxlength: 200, required: true })
  const again = h('input', { type: 'password', autocomplete: 'new-password', required: true })
  const save = h('button', { class: 'primary', type: 'submit', text: set ? 'Change password' : 'Set password' })
  const form = h('form', { class: 'stack' },
    h('input', { type: 'email', autocomplete: 'username', value: email, hidden: true, readonly: true }),
    h('div', { class: 'grid2' }, h('label', {}, set ? 'New password' : 'Password', peekable(pw)), h('label', {}, 'Type it again', again)),
    h('div', { class: 'btns' }, save,
      set ? h('button', { class: 'quiet', type: 'button', text: 'Remove password', onclick: async (e) => {
        if (!(await ask({ title: 'Remove your password?', text: 'You can still sign in with an emailed link, Google or LinkedIn.', ok: 'Remove password', danger: true }))) return
        const r = await busy(e.target, () => api(path, { method: 'DELETE' }))
        if (r) { onSaved(r); flash('Your password is removed.') }
      } }) : null))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    again.setCustomValidity(pw.value === again.value ? '' : 'The two passwords are not the same.')
    if (!form.reportValidity()) return
    const r = await busy(save, () => api(path, { method: 'POST', body: { password: pw.value } }))
    if (r) { onSaved(r); flash(set ? 'Your password is changed.' : 'Your password is set. You can now sign in with it.') }
  })
  again.addEventListener('input', () => again.setCustomValidity(''))
  return h('section', { class: 'card' }, h('h2', { text: 'Sign-in details' }),
    h('p', { class: 'fine', text: `Sign in with ${info?.username ? `your username (${info.username}) or ` : ''}${email} and your password. An emailed link, Google or LinkedIn work too.` }),
    nameForm,
    h('h3', { text: 'Password' }),
    h('p', { class: 'fine', text: set ? `Set ${when(info.at)}.` : 'You have no password yet. Set one to sign in without waiting for an email. At least 10 characters.' }),
    form)
}

export async function signOut() {
  if (!(await ask({ title: 'Sign out?', text: 'You’ll need to sign in again to come back. Anything you haven’t saved on this page is lost.', ok: 'Sign out', icon: 'logout' }))) return
  await api('/signout', { method: 'POST' }).catch(() => {})
  location.reload()
}

// ---------------- shared by both portals: confirmations, display, photos and settings ----------------

/** The person's display choices (Settings → Display), applied to the whole page. Kept on this device too, so the page never flashes. */
let display = { density: 'comfortable', side: 'full', confirm: 'all' }
export const displayPrefs = () => display
export function applyDisplay(d = {}) {
  display = { ...display, ...d }
  document.body.classList.toggle('compact', display.density === 'compact')
  try { localStorage.setItem('avg-display', JSON.stringify(display)) } catch {}
}
try { applyDisplay(JSON.parse(localStorage.getItem('avg-display') || '{}')) } catch {}

/**
 * Asks before doing something. One dialog for both portals, so every confirmation looks and works
 * the same. Things that can't be undone, delete or sign out (risky, the default) are always
 * asked; routine changes (risky: false) only when the person chose "Always ask" in Settings → Display.
 * Resolves true to go ahead. On risky ones the safe button has the focus, so Enter can't do harm.
 */
/** A short question with Cancel and OK. `field`: an input shown under the words (such as a code); Enter in it is OK. */
export function ask({ title, text = '', ok = 'Continue', cancel = 'Cancel', danger = false, risky = true, icon = '', field = null } = {}) {
  if (!risky && display.confirm === 'risky') return Promise.resolve(true)
  return new Promise((resolve) => {
    const prev = document.activeElement
    let wrap
    const done = (v) => {
      wrap.classList.remove('in'); setTimeout(() => wrap.remove(), 160)
      document.removeEventListener('keydown', key, true); prev?.focus?.(); resolve(v)
    }
    const no = h('button', { class: 'btn quiet', type: 'button', text: cancel, onclick: () => done(false) })
    const yes = h('button', { class: `btn ${danger ? 'danger-fill' : 'primary'}`, type: 'button', text: ok, onclick: () => done(true) })
    const box = h('div', { class: 'ask', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'ask-t', 'aria-describedby': text ? 'ask-d' : null },
      h('span', { class: `ask-ic${danger ? ' bad' : ''}` }, svg(ICON[icon] || (danger ? ICON.alert : ICON.help), 22)),
      h('div', { class: 'ask-t' }, h('h2', { id: 'ask-t', text: title }), text ? h('p', { id: 'ask-d', text }) : null, field),
      h('div', { class: 'ask-btns' }, no, yes))
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false) }
      if (e.key === 'Tab') { e.preventDefault(); const order = [field, no, yes].filter(Boolean); const i = order.indexOf(document.activeElement); order.at((i + (e.shiftKey ? -1 : 1)) % order.length).focus() }
      if (e.key === 'Enter' && field && document.activeElement === field) { e.preventDefault(); done(true) }
    }
    wrap = h('div', { class: 'ask-wrap', onclick: (e) => { if (e.target === wrap) done(false) } }, box)
    document.body.append(wrap)
    requestAnimationFrame(() => wrap.classList.add('in'))
    ;(field || (danger || risky ? no : yes)).focus()
    document.addEventListener('keydown', key, true)
  })
}

/** A person's picture, or their initials when they have none. */
export const avatar = (name, photo, cls = '') => photo
  ? h('img', { class: `avatar photo ${cls}`, src: photo, alt: '', loading: 'lazy' })
  : h('span', { class: `avatar ${cls}`, text: initials(name) })

/** Shrinks a picture in the browser before it's sent: photos are cropped square; logos keep their shape. */
async function shrink(file, max, square) {
  const img = await createImageBitmap(file)
  const side = Math.min(img.width, img.height)
  const [sw, sh] = square ? [side, side] : [img.width, img.height]
  const scale = Math.min(1, max / Math.max(sw, sh))
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(sw * scale), height: Math.round(sh * scale) })
  const g = c.getContext('2d')
  if (square) g.fillStyle = '#fff', g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, square ? (img.width - side) / 2 : 0, square ? (img.height - side) / 2 : 0, sw, sh, 0, 0, c.width, c.height)
  return square ? c.toDataURL('image/jpeg', 0.86) : c.toDataURL('image/png')
}

/** Upload, change or remove a picture (a person's photo, or a company logo). onSave(dataUrl | null) returns the server's answer. */
export function photoPicker({ src, name, logo = false, onSave, readOnly = false }) {
  const preview = h('span', { class: `pic-preview${logo ? ' logo' : ''}` })
  const paint = (url) => preview.replaceChildren(url ? h('img', { src: url, alt: '' }) : logo ? svg(ICON.building, 30) : h('span', { text: initials(name) }))
  paint(src)
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true })
  const pick = h('button', { class: 'btn quiet small', type: 'button', onclick: () => file.click() }, svg(ICON.camera, 16), src ? 'Change' : 'Upload')
  const drop = h('button', { class: 'btn quiet small danger', type: 'button', hidden: !src }, svg(ICON.trash, 15), 'Remove')
  file.addEventListener('change', async () => {
    const f = file.files[0]
    file.value = ''
    if (!f) return
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { flash('Choose a JPG, PNG or WebP picture.', true); return }
    if (f.size > 10 * 1048576) { flash('That picture is over 10 MB. Choose a smaller one.', true); return }
    let data
    try { data = await shrink(f, logo ? 320 : 256, !logo) } catch { flash('That picture could not be read. Try another.', true); return }
    const r = await busy(pick, () => onSave(data))
    if (r) { paint(data); drop.hidden = false; pick.lastChild.textContent = 'Change'; flash(logo ? 'Logo saved.' : 'Photo saved.') }
  })
  drop.addEventListener('click', async () => {
    if (!(await ask({ title: logo ? 'Remove the logo?' : 'Remove your photo?', text: logo ? 'Your company’s initials show instead.' : 'Your initials show instead.', ok: 'Remove', danger: true }))) return
    const r = await busy(drop, () => onSave(null))
    if (r) { paint(null); drop.hidden = true; pick.lastChild.textContent = 'Upload'; flash(logo ? 'Logo removed.' : 'Photo removed.') }
  })
  return h('div', { class: 'pic' }, preview,
    readOnly ? null : h('div', { class: 'pic-acts' }, h('div', { class: 'btns' }, pick, drop), h('small', { class: 'fine', text: logo ? 'PNG with a transparent background looks best. Shown in your portal and emails.' : 'A clear photo of your face. JPG, PNG or WebP.' })), file)
}

/**
 * The settings area: tabs down the side (across the top on phones), one section at a time.
 * tabs: [{ key, label, icon, body: () => Node }]; links are #<base>/<key>.
 */
export function settingsLayout({ tabs, current, base = 'settings', title = 'Settings', sub = '' }) {
  // current is "section" or "section/tab": a section of the menu, and a tab inside it.
  const [key, inner = ''] = String(current || '').split('/')
  const tab = tabs.find((t) => t.key === key) || tabs[0]
  const nav = []
  let group = null
  for (const t of tabs) {
    // Sections in groups (t.group), each group under a small heading.
    if (t.group && t.group !== group) { group = t.group; nav.push(h('div', { class: 'set-group', text: t.group })) }
    nav.push(h('a', { href: `#${base}/${t.key}`, class: t === tab ? 'on' : null, 'aria-current': t === tab ? 'page' : null, title: t.hint || null },
      svg(ICON[t.icon] || ICON.gear, 17), h('span', { text: t.label }),
      t.soon ? h('span', { class: 'soon-dot', title: 'Coming soon' }) : t.dev ? h('span', { class: 'dev-dot', title: 'Under implementation' }) : null))
  }
  const menu = h('nav', { class: 'set-nav', 'aria-label': 'Settings sections' }, ...nav)
  // A section made of cards marked with part() gets tabs (t.items: [[key, label]]): one card at a time.
  // Sections that draw their own tabs (subTabs) set t.ownTabs.
  let content = tab.body(inner)
  const items = tab.items || []
  if (!tab.ownTabs && items.length > 1) {
    const on = items.find(([k]) => k === inner)?.[0] ?? items[0][0]
    for (const card of content.querySelectorAll?.('[data-sub]') ?? []) card.hidden = card.dataset.sub !== on
    content = h('div', { class: 'set-subwrap' }, tabStrip(items.map(([k, label, n]) => ({ key: k, label, count: n })), on, (k) => `#${base}/${tab.key}/${k}`), content)
  }
  // On phones the menu is one scrolling row: bring the open section into view.
  requestAnimationFrame(() => { const a = menu.querySelector('a.on'); if (a && menu.scrollWidth > menu.clientWidth) menu.scrollLeft = a.offsetLeft - 12 })
  return h('div', { class: 'stack-lg settings-page' },
    pageHead(title, sub),
    h('div', { class: 'set-wrap' }, menu, h('div', { class: 'set-body' }, content)))
}
/** Marks a settings card as one tab of its section (#settings/<section>/<key>). */
export const part = (key, el) => { el.dataset.sub = key; return el }
const tabStrip = (items, on, href) => h('nav', { class: 'set-sub', 'aria-label': 'Section tabs' }, ...items.map((t) => h('a', { href: href(t.key), class: t.key === on ? 'on' : null, 'aria-current': t.key === on ? 'page' : null },
  t.label, t.count != null ? h('span', { class: 'set-sub-n', text: String(t.count) }) : null)))
/**
 * Tabs inside a settings section: #<base>/<section>/<tab>. items: [{ key, label, body, count? }].
 * Returns the tab strip and the chosen tab's content.
 */
export function subTabs(items, current, href) {
  const on = items.find((t) => t.key === current) || items[0]
  return h('div', { class: 'set-subwrap' }, tabStrip(items, on.key, href), h('div', { class: 'set-body' }, on.body()))
}
/** A note at the top of a section that is still being built: it can be looked at, not saved yet. */
export const devNote = (text) => h('div', { class: 'dev-note', role: 'note' },
  h('span', { class: 'dev-ic' }, svg(ICON.spark, 16)),
  h('div', {}, h('b', {}, 'Under implementation ', h('span', { class: 'pill dev xs', text: 'Preview' })), h('small', { text: text || 'You can look around and try the options. Saving turns on when this is ready.' })))
/** A save button for a section that is still being built: shown, but not working yet. */
export const devSave = (label = 'Save') => h('div', { class: 'set-foot' },
  h('span', { class: 'fine', text: 'Saving turns on when this is ready.' }), h('button', { class: 'btn primary', type: 'button', disabled: true, text: label }))
/** A card of settings: a title, a line about it, then rows. */
export const setCard = (title, desc, ...rows) => h('section', { class: 'card set-card' }, h('div', { class: 'set-h' }, h('h2', { text: title }), desc ? h('p', { class: 'fine', text: desc }) : null), ...rows.filter(Boolean))
/** One setting: what it is on the left, the control on the right. */
export const setRow = (label, hint, ...control) => h('div', { class: 'set-row' }, h('div', { class: 'set-l' }, h('b', { text: label }), hint ? h('small', { text: hint }) : null), h('div', { class: 'set-c' }, ...control.filter(Boolean)))
/** An on/off switch. */
export function toggle(on, label, onChange, disabled = false) {
  const b = h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': String(!!on), 'aria-label': label, disabled })
  b.addEventListener('click', async () => {
    const next = b.getAttribute('aria-checked') !== 'true'
    b.setAttribute('aria-checked', String(next))
    if ((await onChange(next)) === false) b.setAttribute('aria-checked', String(!next))
  })
  return b
}
/** A choice of a few options, as a segmented control. */
export function choice(value, options, label, onChange) {
  const box = h('div', { class: 'seg-ctl', role: 'radiogroup', 'aria-label': label })
  const paint = (v) => [...box.children].forEach((b) => { const on = b.dataset.v === String(v); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)) })
  box.append(...options.map(([v, l]) => h('button', { type: 'button', role: 'radio', 'data-v': String(v), text: l, onclick: async () => { const old = value; paint(v); value = v; if ((await onChange(v)) === false) { paint(old); value = old } } })))
  paint(value)
  return box
}
/** Features on the way: shown so people know they're coming. */
export const comingSoon = (items) => h('ul', { class: 'soon-grid' }, ...items.map(([icon, t, d]) => h('li', {},
  h('span', { class: 'soon-ic' }, svg(ICON[icon] || ICON.spark, 18)), h('span', {}, h('b', {}, t, h('span', { class: 'pill soon xs', text: 'Coming soon' })), h('small', { text: d })))))

/** Saves display choices for this person (all their devices), and applies them now. */
export async function saveDisplay(d) {
  const r = await busy(null, () => api('/me/prefs', { method: 'POST', body: { display: d } }))
  if (r) { applyDisplay(r.display); flash('Saved.') }
  return r ? r : false
}

/** The Display settings, the same in both portals; extra rows are the portal's own. */
export function displayCard(d, ...extra) {
  return setCard('Display', 'How the portal looks and behaves for you, on every device you sign in on.',
    setRow('Density', 'Compact fits more on the screen, with smaller spacing and text.', choice(d.density, [['comfortable', 'Comfortable'], ['compact', 'Compact']], 'Density', (v) => saveDisplay({ density: v }))),
    setRow('Side menu', 'On computers: full, or icons only for more room.', choice(d.side, [['full', 'Full'], ['mini', 'Icons only']], 'Side menu', async (v) => { const r = await saveDisplay({ side: v }); document.querySelector('.shell')?.classList.toggle('mini', v === 'mini'); return r })),
    setRow('Ask before acting', 'We always ask before anything that deletes, can’t be undone or signs you out. Choose whether to be asked for everyday changes too.',
      choice(d.confirm, [['all', 'Always ask'], ['risky', 'Only for risky actions']], 'Ask before acting', (v) => saveDisplay({ confirm: v }))),
    ...extra)
}

/** Security: password, and signing out. */
export function securityCards(info, email, path, onSaved) {
  return [
    passwordCard(info, email, path, onSaved),
    setCard('Signing out', 'Signing out on this device ends this session only.',
      setRow('This device', 'You’ll be asked to confirm.', h('button', { class: 'btn quiet small', type: 'button', onclick: signOut }, svg(ICON.logout, 16), 'Sign out')),
      setRow('Every device', 'Sign out wherever you’re signed in, for example after using a shared computer.', h('span', { class: 'pill soon', text: 'Coming soon' })),
      setRow('Two-step sign-in', 'A code from your phone as well as your password.', h('span', { class: 'pill soon', text: 'Coming soon' }))),
  ]
}

/** The bar at the top: who is signed in, and Sign out. */
export function topBar(brand, who) {
  return h('header', { class: 'topbar' },
    h('span', { class: 'brand' }, h('img', { class: 'brand-mark', src: '/brand/avenyra-mark.png', alt: '', width: 26, height: 28 }), brand),
    who ? h('span', { class: 'who' }, profileSwitch(), h('span', { class: 'fine', text: who }), h('button', { class: 'quiet small', type: 'button', text: 'Sign out', onclick: signOut })) : null)
}

/** Tabs that keep their place in the address (#tab). */
export function tabs(list, current, onPick) {
  return h('nav', { class: 'tabs', 'aria-label': 'Sections' },
    ...list.map(([key, label, badge]) => h('a', { href: `#${key}`, class: key === current ? 'on' : null, 'aria-current': key === current ? 'page' : null, onclick: (e) => { e.preventDefault(); history.replaceState(null, '', `#${key}`); onPick(key) } },
      label, badge ? h('span', { class: 'badge', text: String(badge) }) : null)))
}


// ---------------- the signed-in app: sidebar, phone tab bar, panels ----------------

/**
 * The frame of a signed-in portal. nav: [{ key, label, icon, badge, primary }]. Links go to #key;
 * the page listens for hashchange. On phones the primary items sit in a bar at the bottom and the
 * rest open from "More".
 */
/**
 * The signed-in layout: a sidebar on computers (in sections, when items carry `section`), a bottom tab
 * bar on phones. `top` adds a bar above the page on computers: { crumb, badge, search, actions }.
 * A nav item may link elsewhere than #key with `href`, and show a lock when `locked`.
 */
export function appShell({ title, sub, nav, current, user, banner = '', main, top = null, logo = null }) {
  const root = h('div', { class: `shell${display.side === 'mini' ? ' mini' : ''}` })
  const open = () => { root.classList.add('nav-open'); root.querySelector('.side-link.on, .side-link')?.focus() }
  const close = () => root.classList.remove('nav-open')
  const link = (n, cls) => h('a', { href: n.href || `#${n.key}`, class: `${cls}${n.key === current ? ' on' : ''}${n.locked ? ' nav-locked' : ''}`, 'aria-current': n.key === current ? 'page' : null, onclick: close, title: n.locked ? `${n.label}: not in your plan` : n.label },
    svg(ICON[n.icon] || ICON.grid, 20), h('span', { class: 'nav-lbl', text: cls === 'm-tab' ? n.short || n.label : n.label }),
    n.badge ? h('span', { class: 'badge', text: String(n.badge) }) : n.locked && cls !== 'm-tab' ? h('span', { class: 'nav-lock' }, svg(ICON.lock, 14)) : null)
  const mark = () => h('img', { class: `brand-mark${logo ? ' own' : ''}`, src: logo || '/brand/avenyra-mark.png', alt: '', width: 26, height: 28 })
  // Sections open and close (remembered on this device); the one you're in always stays open.
  let closed = []
  try { closed = JSON.parse(localStorage.getItem('avg-nav-closed') || '[]') } catch {}
  const items = []
  const groups = []
  for (const n of nav) {
    const g = n.section || ''
    let grp = groups.find((x) => x.name === g)
    if (!grp) { grp = { name: g, list: [] }; groups.push(grp) }
    grp.list.push(n)
  }
  for (const g of groups) {
    const links = g.list.map((n) => link(n, 'side-link'))
    if (!g.name) { items.push(...links); continue }
    const here = g.list.some((n) => n.key === current)
    const isOpen = here || !closed.includes(g.name)
    const body = h('div', { class: 'side-grp-b' }, ...links)
    const head = h('button', { class: 'side-sec', type: 'button', 'aria-expanded': String(isOpen), title: g.name }, h('span', { text: g.name }), h('span', { class: 'caret', 'aria-hidden': 'true', text: '▾' }))
    head.addEventListener('click', () => {
      const open = head.getAttribute('aria-expanded') !== 'true'
      head.setAttribute('aria-expanded', String(open)); grp.classList.toggle('closed', !open)
      closed = open ? closed.filter((x) => x !== g.name) : [...new Set([...closed, g.name])]
      try { localStorage.setItem('avg-nav-closed', JSON.stringify(closed)) } catch {}
    })
    const grp = h('div', { class: `side-grp${isOpen ? '' : ' closed'}` }, head, body)
    items.push(grp)
  }
  const side = h('aside', { class: 'side', 'aria-label': 'Main menu' },
    h('div', { class: 'side-brand' }, mark(), h('span', {}, h('b', { text: title }), h('small', { text: sub })),
      h('button', { class: 'icon-btn side-close', type: 'button', 'aria-label': 'Close menu', onclick: close }, svg(ICON.close, 20)),
      h('button', { class: 'icon-btn side-mini', type: 'button', title: 'Show or hide the menu labels', 'aria-label': 'Show or hide the menu labels', onclick: () => {
        const mini = !root.classList.contains('mini'); root.classList.toggle('mini', mini); applyDisplay({ side: mini ? 'mini' : 'full' })
        api('/me/prefs', { method: 'POST', body: { display: { side: mini ? 'mini' : 'full' } } }).catch(() => {})
      } }, svg(ICON.sidebar, 18))),
    h('nav', { class: 'side-nav' }, ...items),
    h('div', { class: 'side-foot' }, profileSwitch('quiet small wide'),
      h('div', { class: 'side-user' }, avatar(user.name || user.email, user.photo),
        h('span', { class: 'u' }, h('b', { text: user.name || user.email }), h('small', { text: user.line || user.email })),
        h('button', { class: 'icon-btn', type: 'button', title: 'Sign out', 'aria-label': 'Sign out', onclick: signOut }, svg(ICON.logout, 19)))))
  const primary = nav.filter((n) => n.primary).slice(0, 4)
  const moreOn = !primary.some((n) => n.key === current)
  const mTop = h('header', { class: 'm-top' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Open menu', onclick: open }, svg(ICON.menu, 22)),
    h('span', { class: 'm-brand' }, mark(), h('b', { text: title })),
    h('a', { class: 'm-me', href: '#settings', 'aria-label': 'Your settings' }, avatar(user.name || user.email, user.photo, 'sm')))
  let desk = null
  if (top) {
    let search = null
    if (top.search) {
      const input = h('input', { type: 'search', placeholder: top.search.placeholder || 'Search…', 'aria-label': top.search.placeholder || 'Search', value: top.search.value || '' })
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') top.search.onSearch(input.value.trim()) })
      search = h('label', { class: 'top-search' }, svg(ICON.search, 18), input, h('kbd', { text: '/' }))
      document.onkeydown = (e) => { if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName || '')) { e.preventDefault(); input.focus() } }
    }
    desk = h('header', { class: 'top-bar' },
      h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, ...(top.crumb || []).flatMap((c, i, all) => [
        i ? h('span', { class: 'sep', 'aria-hidden': 'true', text: '/' }) : null,
        i === all.length - 1 ? h('b', { text: c.label }) : h('a', { href: c.href, text: c.label })])),
      top.badge || null, search, h('span', { class: 'top-acts' }, ...(top.actions || []).filter(Boolean)),
      h('a', { class: 'top-user', href: '#settings', 'aria-label': 'Your settings' }, avatar(user.name || user.email, user.photo, 'sm'), h('span', { text: (user.name || user.email).split(/\s+/)[0] })))
  }
  const bottom = h('nav', { class: 'm-tabs', 'aria-label': 'Main' }, ...primary.map((n) => link(n, 'm-tab')),
    h('button', { class: `m-tab${moreOn ? ' on' : ''}`, type: 'button', onclick: open }, svg(ICON.more, 20), h('span', { class: 'nav-lbl', text: 'More' })))
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') close() })
  root.append(side, h('div', { class: 'scrim', onclick: close }), h('div', { class: 'shell-main' }, mTop, desk, staffBanner(), banner, h('div', { id: 'flash', 'aria-live': 'polite' }), h('div', { class: 'page' }, main)), bottom)
  return root
}

/** Shown while a team member has opened this portal as the person ("Open as", from the team portal). */
function staffBanner() {
  const box = h('div', { class: 'staff-banner', role: 'note', hidden: true })
  ;(meCache ??= api('/me').catch(() => null)).then((me) => {
    if (!me?.staff) return
    box.replaceChildren(svg(ICON.shield, 18),
      h('span', { class: 'staff-banner-t' }, h('b', { text: `You're viewing ${me.name || me.email}'s portal as them. ` }),
        `Everything you do here is done for them and logged with your name (${me.staff}). Their password and account stay theirs to change.`),
      h('button', { class: 'quiet small', type: 'button', text: 'Back to the team portal', onclick: async (e) => {
        e.currentTarget.disabled = true
        await api('/signout', { method: 'POST' }).catch(() => {})
        location.assign('/?as=team')
      } }))
    box.hidden = false
  })
  return box
}

/** A page's title row, with optional actions on the right. */
export const pageHead = (title, sub, ...actions) => h('div', { class: 'page-head' },
  h('div', {}, h('h1', { text: title }), sub ? h('p', { class: 'muted', text: sub }) : null),
  actions.filter(Boolean).length ? h('div', { class: 'page-acts' }, ...actions) : null)

/** A figure on the dashboard. */
export const kpi = (n, label, { icon, hot, href, note } = {}) => h(href ? 'a' : 'div', { class: `kpi${hot ? ' hot' : ''}`, href },
  icon ? h('span', { class: 'kpi-ic' }, svg(ICON[icon], 20)) : null,
  h('span', { class: 'kpi-t' }, h('b', { text: String(n) }), h('span', { text: label }), note ? h('small', { text: note }) : null))

/** Read-only stars, e.g. 4.5 → ★★★★½ (rounded to whole stars). */
export const stars = (n, sz = 14) => h('span', { class: 'stars', title: n ? `${n} out of 5` : 'Not rated', 'aria-label': n ? `Rated ${n} out of 5` : 'Not rated' },
  ...[1, 2, 3, 4, 5].map((i) => h('span', { class: i <= Math.round(n || 0) ? 'on' : '' }, svg(ICON.star, sz))))

/** Pick 1 to 5 stars. Returns { el, get value() }. */
export function starPicker(name = 'Rating') {
  let value = 0
  const btns = [1, 2, 3, 4, 5].map((i) => h('button', { type: 'button', class: 'star-btn', 'aria-label': `${i} star${i > 1 ? 's' : ''}`, onclick: () => { value = value === i ? 0 : i; paint() } }, svg(ICON.star, 22)))
  const paint = () => btns.forEach((b, i) => { b.classList.toggle('on', i < value); b.setAttribute('aria-pressed', String(i < value)) })
  const el = h('span', { class: 'star-pick', role: 'group', 'aria-label': name }, ...btns)
  return { el, get value() { return value }, reset() { value = 0; paint() } }
}

let openPanel = null
/** A panel that slides in from the right (full screen on phones). Returns { el, close }. */
export function panel(title, body, { onClose, wide } = {}) {
  openPanel?.close(true)
  const prev = document.activeElement
  const close = (silent) => {
    wrap.classList.remove('in')
    setTimeout(() => wrap.remove(), 200)
    document.removeEventListener('keydown', esc)
    document.body.classList.remove('panel-open')
    if (openPanel === api_) openPanel = null
    if (!silent) { onClose?.(); prev?.focus?.() }
  }
  const esc = (e) => { if (e.key === 'Escape') close() }
  const head = h('div', { class: 'panel-h' }, h('h2', { text: title }), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => close() }, svg(ICON.close, 20)))
  const box = h('div', { class: `panel${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, head, h('div', { class: 'panel-b' }, body))
  const wrap = h('div', { class: 'panel-wrap' }, h('div', { class: 'panel-scrim', onclick: () => close() }), box)
  document.body.append(wrap)
  document.body.classList.add('panel-open')
  document.addEventListener('keydown', esc)
  requestAnimationFrame(() => { wrap.classList.add('in'); head.querySelector('button').focus() })
  const api_ = { el: box, body: box.querySelector('.panel-b'), close, setBody: (b) => box.querySelector('.panel-b').replaceChildren(b),
    setTitle: (t) => { head.querySelector('h2').textContent = t; box.setAttribute('aria-label', t) } }
  openPanel = api_
  return api_
}
export const closePanel = () => openPanel?.close(true)

/** An empty state: icon, title, words, optional button. */
export const empty = (icon, title, text, action = null) => h('div', { class: 'empty-state' },
  h('span', { class: 'empty-ic' }, svg(ICON[icon] || ICON.spark, 26)), h('h3', { text: title }), text ? h('p', { class: 'muted', text }) : null, action)

/** Why a page could not load, in plain words: the server's own message, a dropped connection, or a general line.
 *  Never a browser's raw error text ("Failed to fetch"). */
export const loadReason = (e) => e instanceof TypeError || navigator.onLine === false
  ? 'The connection dropped, or you are offline. Check your internet, then try again.'
  : e?.fromServer && e.message ? e.message : 'We couldn’t load this page just now. Please try again in a minute.'

/** The whole portal could not load: the reason, Try again, and Sign out as a way out if it keeps happening. */
export function loadFailed(e, retry) {
  const again = h('button', { class: 'btn primary', type: 'button', onclick: async () => { again.disabled = true; again.textContent = 'Trying again…'; await retry() } }, 'Try again')
  const out = h('button', { class: 'btn quiet', type: 'button', onclick: async () => { await api('/signout', { method: 'POST' }).catch(() => {}); location.reload() } }, svg(ICON.logout, 16), 'Sign out')
  return h('section', { class: 'card', role: 'alert' },
    empty('alert', 'We couldn’t open your account', `${loadReason(e)} If it keeps happening, sign out and sign in again.`, h('div', { class: 'btns' }, again, out)))
}

/** The demo account notice. */
export const demoBanner = (on) => on ? h('div', { class: 'demo-banner', role: 'note' }, h('b', { text: 'Demo account. ' }), 'Look around freely: nothing you do here is saved, and the data is made up.') : ''
