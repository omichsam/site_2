// Shared by the applicant account (account.js) and the client portal (client.js):
// building elements, calling the API, and signing in with an emailed code.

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

function providerButton(kind, p, label, svg) {
  const a = h('a', { class: 'oauth-btn', href: '#' })
  a.innerHTML = svg
  a.append(h('span', { text: label }))
  a.addEventListener('click', (e) => {
    e.preventDefault()
    a.classList.add('going')
    // Come back to the same place, e.g. #apply=<role> from the Jobs page.
    const back = location.hash.slice(1).replace(/^signin(-error)?=.*$/, '')
    location.href = `/api/p/oauth/${p}/start?${new URLSearchParams({ kind, back })}`
  })
  return a
}

const svg = (body, size = 20) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true')
  s.innerHTML = body
  return s
}
const ICON = {
  check: '<path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 7.5l8 5.5 8-5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  eyeOff: '<path d="M4 4l16 16M10.6 6A9.7 9.7 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-3 3.7M6.6 7.3C4 9.1 2.5 12 2.5 12S6 18.5 12 18.5c1.7 0 3.2-.5 4.4-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>',
}

/**
 * The whole signed-out screen: a brand panel (what the account is for) beside the sign-in card.
 * opts: { eyebrow, headline, lead, points[], title, sub, note }
 */
export function signInPage(kind, opts, onDone) {
  const back = h('a', { class: 'auth-back', href: '/', hidden: true }, svg(ICON.back, 16), 'Back to the website')
  signInMethods().then((m) => { if (m.site) { back.href = m.site; back.hidden = false } })
  return h('div', { class: 'auth' },
    h('aside', { class: 'auth-side' },
      h('img', { class: 'auth-logo', src: '/brand/avenyra-logo-light.png', alt: 'Avenyra Global', width: 150, height: 50 }),
      h('div', { class: 'auth-pitch' },
        h('p', { class: 'auth-eyebrow', text: opts.eyebrow }),
        h('h2', { text: opts.headline }),
        h('p', { class: 'auth-lead', text: opts.lead }),
        h('ul', { class: 'auth-points' }, ...opts.points.map((t) => h('li', {}, h('span', { class: 'tick' }, svg(ICON.check, 14)), t)))),
      h('p', { class: 'auth-safe' }, svg(ICON.lock, 15), 'Private to you. Sign-in is encrypted and rate-limited.')),
    h('div', { class: 'auth-main' },
      h('div', { class: 'auth-inner' },
        h('div', { id: 'flash', 'aria-live': 'polite' }),
        signInCard(kind, opts, onDone),
        back)))
}

/**
 * The sign-in card: Google and LinkedIn (when set up), an emailed link and code, and for
 * applicants an optional password. kind: applicant | client; onDone runs once signed in.
 */
export function signInCard(kind, { title, sub, lead, note }, onDone) {
  let email = ''
  let mode = 'link'
  const card = h('section', { class: 'card signin' })
  const err = h('p', { class: 'msg err', role: 'alert', hidden: true })
  const show = (m) => { err.textContent = m; err.hidden = !m }
  const quick = h('div', { class: 'oauth', hidden: true })
  signInMethods().then((m) => {
    quick.replaceChildren(
      m.google ? providerButton(kind, 'google', 'Google', GOOGLE_SVG) : '',
      m.linkedin ? providerButton(kind, 'linkedin', 'LinkedIn', LINKEDIN_SVG) : '')
    quick.classList.toggle('one', !(m.google && m.linkedin))
    if (m.google || m.linkedin) {
      quick.prepend(h('p', { class: 'oauth-title', text: 'Continue with' }))
      quick.append(h('p', { class: 'or' }, h('span', { text: 'or with your email' })))
      quick.hidden = false
    }
  })
  // replaceChildren would print null for a missing part.
  const put = (...kids) => card.replaceChildren(...kids.flat().filter(Boolean))
  const head = () => [h('h1', { text: title }), sub || lead ? h('p', { class: 'muted signin-sub', text: sub || lead }) : null]

  // Applicants choose between an emailed link and their password.
  const modes = () => kind !== 'applicant' ? null : h('div', { class: 'seg', role: 'tablist', 'aria-label': 'How to sign in' },
    ...[['link', 'Email link'], ['password', 'Password']].map(([k, label]) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(mode === k), class: mode === k ? 'on' : null, text: label,
      onclick: () => { if (mode === k) return; const v = card.querySelector('input[type=email]')?.value.trim(); if (v !== undefined) email = v; mode = k; show(''); k === 'password' ? stepPassword() : stepEmail() },
    })))

  const stepEmail = () => {
    mode = 'link'
    const input = h('input', { type: 'email', autocomplete: 'email', required: true, value: email, placeholder: 'name@example.com' })
    const go = h('button', { class: 'primary wide', type: 'submit', text: 'Email me a sign-in link' })
    put(...head(), quick, modes(),
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        email = input.value.trim()
        if (!email) return
        go.disabled = true; go.textContent = 'Sending…'
        try { await api('/code', { method: 'POST', body: { kind, email } }); stepCode() } catch (x) { show(x.message) } finally { go.disabled = false; go.textContent = 'Email me a sign-in link' }
      } }, h('label', {}, 'Email address', input), err, go),
      note ? h('p', { class: 'fine signin-note', text: note }) : null)
    if (!quick.hidden || email) input.focus({ preventScroll: true })
  }

  const stepPassword = () => {
    mode = 'password'
    const mail = h('input', { type: 'email', autocomplete: 'username', required: true, value: email, placeholder: 'name@example.com' })
    const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true })
    const eye = h('button', { type: 'button', class: 'peek', 'aria-label': 'Show password', 'aria-pressed': 'false' }, svg(ICON.eye, 18))
    eye.addEventListener('click', () => {
      const on = pw.type === 'password'
      pw.type = on ? 'text' : 'password'
      eye.setAttribute('aria-pressed', String(on)); eye.setAttribute('aria-label', on ? 'Hide password' : 'Show password')
      eye.replaceChildren(svg(on ? ICON.eyeOff : ICON.eye, 18)); pw.focus()
    })
    const go = h('button', { class: 'primary wide', type: 'submit', text: 'Sign in' })
    put(...head(), quick, modes(),
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        email = mail.value.trim()
        go.disabled = true; go.textContent = 'Signing in…'
        try { await api('/password', { method: 'POST', body: { email, password: pw.value } }); onDone() } catch (x) { show(x.message); go.disabled = false; go.textContent = 'Sign in' }
      } }, h('label', {}, 'Email address', mail), h('label', {}, 'Password', h('span', { class: 'pw' }, pw, eye)), err, go),
      h('p', { class: 'fine signin-note' }, 'No password yet? ', h('button', { class: 'link', type: 'button', text: 'Get an email link', onclick: () => { email = mail.value.trim(); show(''); stepEmail() } }), ', then add one under Profile & CV.'))
    ;(email ? pw : mail).focus({ preventScroll: true })
  }

  const stepCode = () => {
    const input = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, pattern: '[0-9]{6}', required: true, class: 'code-input', placeholder: '••••••', 'aria-label': '6-digit code' })
    const go = h('button', { class: 'primary wide', type: 'submit', text: 'Sign in' })
    // A full code signs in straight away.
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); if (input.value.length === 6) go.click() })
    put(
      h('div', { class: 'mail-icon' }, svg(ICON.mail, 28)),
      h('h1', { text: 'Check your email' }),
      h('p', { class: 'muted signin-sub' }, kind === 'client' ? 'If ' : 'We sent a sign-in link to ', h('b', { text: email }),
        kind === 'client' ? ' has access to the client portal, we sent it a sign-in link.' : '.', ' Open it on this device, or type the 6-digit code from the same email.'),
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        if (go.disabled) return
        go.disabled = true; go.textContent = 'Signing in…'
        try { await api('/verify', { method: 'POST', body: { kind, email, code: input.value } }); onDone() } catch (x) { show(x.message); go.disabled = false; go.textContent = 'Sign in' }
      } }, h('label', { class: 'code-label' }, 'Code', input), err, go),
      h('p', { class: 'fine signin-note' }, 'The link and code work for 10 minutes. Nothing there? Check spam, ',
        h('button', { class: 'link', type: 'button', text: 'send a new email', onclick: async (e) => { show(''); const ok = await busy(e.target, () => api('/code', { method: 'POST', body: { kind, email } })); if (ok) flash('We sent a new email.') } }),
        ' or ', h('button', { class: 'link', type: 'button', text: 'use another address', onclick: stepEmail }), '.'))
    input.focus({ preventScroll: true })
  }

  // Arriving from the one-click link in the email, or back from Google/LinkedIn with a problem.
  const hash = location.hash.slice(1)
  if (hash.startsWith('signin=')) {
    history.replaceState(null, '', location.pathname + location.search)
    card.replaceChildren(h('div', { class: 'signing' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('h1', { text: 'Signing you in…' })), err)
    api('/link', { method: 'POST', body: { token: hash.slice(7) } })
      .then(() => onDone())
      .catch((x) => { stepEmail(); show(x.message) })
    return card
  }
  stepEmail()
  if (hash.startsWith('signin-error=')) {
    history.replaceState(null, '', location.pathname + location.search)
    try { show(decodeURIComponent(hash.slice(13))) } catch { show('Signing in did not work. Please try again.') }
  }
  return card
}

export async function signOut() {
  await api('/signout', { method: 'POST' }).catch(() => {})
  location.reload()
}

/** The bar at the top: who is signed in, and Sign out. */
export function topBar(brand, who) {
  return h('header', { class: 'topbar' },
    h('span', { class: 'brand' }, h('img', { class: 'brand-mark', src: '/brand/avenyra-mark.png', alt: '', width: 26, height: 28 }), brand),
    who ? h('span', { class: 'who' }, h('span', { class: 'fine', text: who }), h('button', { class: 'quiet small', type: 'button', text: 'Sign out', onclick: signOut })) : null)
}

/** Tabs that keep their place in the address (#tab). */
export function tabs(list, current, onPick) {
  return h('nav', { class: 'tabs', 'aria-label': 'Sections' },
    ...list.map(([key, label, badge]) => h('a', { href: `#${key}`, class: key === current ? 'on' : null, 'aria-current': key === current ? 'page' : null, onclick: (e) => { e.preventDefault(); history.replaceState(null, '', `#${key}`); onPick(key) } },
      label, badge ? h('span', { class: 'badge', text: String(badge) }) : null)))
}
