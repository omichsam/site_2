// Shared by the applicant account (account.js) and the client portal (client.js):
// building elements, calling the API, and the sign-in / sign-up screen.

export const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue
    if (k === 'text') el.textContent = v
    else if (k === 'value') el.value = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)))
  return el
}

export const when = (iso) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '')
export const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`)

/** Calls /api/p/…. body: an object (sent as JSON) or FormData. Throws with the server's message. */
export async function api(path, { method = 'GET', body = null } = {}) {
  const opts = { method, headers: { 'x-portal': '1' }, credentials: 'same-origin' }
  if (body instanceof FormData) opts.body = body
  else if (body) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json' }
  const res = await fetch(`/api/p${path}`, opts)
  const data = await res.json().catch(() => ({}))
  if (res.status === 401) { const e = new Error(data.error || 'Please sign in.'); e.signedOut = true; throw e }
  if (!res.ok || !data.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}

/** A short message at the top of the page. */
export function flash(text, err = false) {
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
  a.addEventListener('click', (e) => {
    e.preventDefault()
    a.classList.add('going')
    const kind = getKind()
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
}

/** What each side of the sign-in page says. */
export const AUDIENCE = {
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
 * The signed-out screen, shared by both portals: choose Job seeker or Employer, then sign in or
 * sign up in one step (Google, LinkedIn, an emailed link and code, or a password).
 * onDone(kind) runs once signed in; the page sends people to the other portal when needed.
 */
export function signInPage(kind, onDone) {
  let shell
  const card = signInCard(kind, (k) => {
    shell.setSide(AUDIENCE[k])
    document.title = AUDIENCE[k].title
    history.replaceState(null, '', AUDIENCE[k].page + (k === 'applicant' ? location.hash : ''))
  }, onDone)
  shell = authShell(AUDIENCE[kind], card)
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
/**
 * "Switch to Employer" / "Add an employer profile": shown when an admin allows one sign-in to hold
 * both profiles. Empty otherwise. Fills itself in once the server answers.
 */
export function profileSwitch(className = 'quiet small') {
  const box = h('span', { class: 'profile-switch' })
  ;(meCache ??= api('/me').catch(() => null)).then((me) => {
    if (!me?.dual || !me.kind) return
    const k = me.kind === 'client' ? 'applicant' : 'client'
    const has = me.other && !me.other.paused
    if (me.other?.paused) return
    const btn = h('button', { class: className, type: 'button' }, svg(k === 'applicant' ? ICON.seeker : ICON.employer, 16), has ? `Switch to ${AUDIENCE[k].label.toLowerCase()}` : k === 'client' ? 'Also hiring? Add an employer profile' : 'Add a job seeker profile')
    btn.addEventListener('click', async () => {
      if (!has && !confirm(k === 'client'
        ? `Add an employer profile to ${me.email}? You'll tell us about your company, and we confirm new employers by hand.`
        : `Add a job seeker profile to ${me.email}? You can then apply for jobs with the same sign-in.`)) return
      const r = await busy(btn, () => api('/switch', { method: 'POST', body: { kind: k, create: !has } }))
      if (r) location.assign(AUDIENCE[k].page)
    })
    box.replaceChildren(btn)
  })
  return box
}

export function signInCard(startKind, onKind, onDone) {
  let kind = startKind
  let login = ''
  let tab = 'signin' // signin | create
  let draft = null // what they typed into "Create account", for "Send it again"
  const card = h('section', { class: 'card signin' })
  const err = h('p', { class: 'msg err', role: 'alert', hidden: true })
  const show = (m) => { err.textContent = m; err.hidden = !m }
  const put = (...kids) => card.replaceChildren(...kids.flat().filter(Boolean))
  const quick = h('div', { class: 'oauth', hidden: true })
  signInMethods().then((m) => {
    quick.replaceChildren(
      m.google ? providerButton(() => kind, 'google', 'Google', GOOGLE_SVG) : '',
      m.linkedin ? providerButton(() => kind, 'linkedin', 'LinkedIn', LINKEDIN_SVG) : '')
    quick.classList.toggle('one', !(m.google && m.linkedin))
    if (m.google || m.linkedin) quick.hidden = false
  })
  const or = (text) => h('p', { class: 'or' }, h('span', { text }))
  const remember = () => { const v = card.querySelector('[name=login], [name=email]')?.value.trim(); if (v) login = v }
  const redraw = () => (tab === 'create' ? stepCreate() : stepSignIn())

  // Who is signing in: switches the whole page between the two portals.
  const roles = () => h('div', { class: 'roles', role: 'tablist', 'aria-label': 'I am' },
    ...['applicant', 'client'].map((k) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(kind === k), class: kind === k ? 'on' : null,
      onclick: () => { if (kind === k) return; remember(); kind = k; show(''); onKind?.(k); redraw() },
    }, svg(k === 'applicant' ? ICON.seeker : ICON.employer, 18), AUDIENCE[k].label)))
  const tabsEl = () => h('div', { class: 'seg', role: 'tablist', 'aria-label': 'Sign in or create an account' },
    ...[['signin', 'Sign in'], ['create', 'Create account']].map(([k, label]) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(tab === k), class: tab === k ? 'on' : null, text: label,
      onclick: () => { if (tab === k) return; remember(); tab = k; show(''); redraw() },
    })))
  const head = (title, sub) => [roles(), h('div', { class: 'signin-head' }, h('h1', { text: title }), sub ? h('p', { class: 'muted signin-sub', text: sub }) : null), tabsEl()]

  // The default: email or username, and password.
  const stepSignIn = () => {
    tab = 'signin'
    const user = h('input', { name: 'login', type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, value: login, placeholder: kind === 'client' ? 'name@company.com or username' : 'name@example.com or username' })
    const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true })
    const go = h('button', { class: 'primary wide', type: 'submit', text: 'Sign in' })
    put(...head('Welcome back', kind === 'client' ? 'Sign in to follow your vacancies and candidates.' : 'Sign in to follow your applications.'),
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        login = user.value.trim()
        go.disabled = true; go.textContent = 'Signing in…'
        try { await api('/password', { method: 'POST', body: { kind, login, password: pw.value } }); onDone(kind) } catch (x) { show(x.message); go.disabled = false; go.textContent = 'Sign in' }
      } },
      h('label', {}, 'Email or username', user),
      h('label', {}, h('span', { class: 'label-row' }, 'Password', h('button', { class: 'link small', type: 'button', text: 'Forgot password?', onclick: () => { remember(); show(''); stepLink(true) } })), peekable(pw)),
      err, go),
      or('or'),
      quick,
      h('div', { class: 'alt-btns' }, h('button', { class: 'quiet wide', type: 'button', onclick: () => { remember(); show(''); stepLink(false) } }, svg(ICON.mail, 18), 'Email me a sign-in link')),
      h('p', { class: 'fine signin-note center' }, kind === 'client' ? 'New employer? ' : 'New here? ', h('button', { class: 'link', type: 'button', text: 'Create an account', onclick: () => { remember(); tab = 'create'; show(''); stepCreate() } })))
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
    const go = h('button', { class: 'primary wide', type: 'submit', text: 'Create account' })
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault(); show('')
      if (!form.reportValidity()) return
      draft = { name: name.value.trim(), email: mail.value.trim(), username: user.value.trim(), password: pw.value }
      go.disabled = true; go.textContent = 'Creating…'
      try { await api('/signup', { method: 'POST', body: { kind, ...draft } }); login = draft.email; stepConfirm() } catch (x) { show(x.message); go.disabled = false; go.textContent = 'Create account' }
    } },
      h('label', {}, 'Full name', name),
      h('label', {}, kind === 'client' ? 'Work email' : 'Email address', mail),
      h('label', {}, 'Username', user, h('span', { class: 'hint', text: '3–30 letters or numbers. You can sign in with it or your email.' })),
      h('label', {}, 'Password', peekable(pw), h('span', { class: 'hint', text: 'At least 10 characters.' })),
      err, go)
    put(...head('Create your account', AUDIENCE[kind].createSub), form, quick.hidden ? null : [or('or sign up with'), quick],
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
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        login = mail.value.trim()
        go.disabled = true; go.textContent = 'Sending…'
        try { await api('/code', { method: 'POST', body: { kind, email: login } }); stepCode() } catch (x) { show(x.message) } finally { go.disabled = false; go.textContent = label }
      } }, h('label', {}, 'Email address', mail), err, go))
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
  stepSignIn()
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
        if (!confirm('Remove your password? You can still sign in with an emailed link, Google or LinkedIn.')) return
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
  await api('/signout', { method: 'POST' }).catch(() => {})
  location.reload()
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
