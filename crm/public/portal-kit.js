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
  a.append(h('span', { text: `Continue with ${label}` }))
  a.addEventListener('click', (e) => {
    e.preventDefault()
    // Come back to the same place, e.g. #apply=<role> from the Jobs page.
    const back = location.hash.slice(1).replace(/^signin(-error)?=.*$/, '')
    location.href = `/api/p/oauth/${p}/start?${new URLSearchParams({ kind, back })}`
  })
  return a
}

/**
 * The sign-in card: Google and LinkedIn (when set up), an emailed code with a one-click link,
 * and for applicants an optional password. kind: applicant | client; onDone runs once signed in.
 */
export function signInCard(kind, { title, lead, note }, onDone) {
  let email = ''
  const card = h('section', { class: 'card signin' })
  const err = h('p', { class: 'msg err', role: 'alert', hidden: true })
  const show = (m) => { err.textContent = m; err.hidden = !m }
  const quick = h('div', { class: 'oauth', hidden: true })
  signInMethods().then((m) => {
    quick.replaceChildren(
      m.google ? providerButton(kind, 'google', 'Google', GOOGLE_SVG) : '',
      m.linkedin ? providerButton(kind, 'linkedin', 'LinkedIn', LINKEDIN_SVG) : '')
    if (m.google || m.linkedin) { quick.append(h('p', { class: 'or' }, h('span', { text: 'or use your email' }))); quick.hidden = false }
  })

  const stepEmail = () => {
    const input = h('input', { type: 'email', autocomplete: 'email', required: true, value: email, placeholder: 'name@example.com', 'aria-label': 'Email address' })
    const go = h('button', { class: 'primary', type: 'submit', text: 'Email me a sign-in link' })
    card.replaceChildren(
      h('h1', { text: title }), h('p', { class: 'muted', text: lead }),
      quick,
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        email = input.value.trim()
        if (!email) return
        go.disabled = true
        try { await api('/code', { method: 'POST', body: { kind, email } }); stepCode() } catch (x) { show(x.message) } finally { go.disabled = false }
      } }, h('label', {}, 'Email address', input), err,
      h('div', { class: 'btns' }, go,
        kind === 'applicant' ? h('button', { class: 'quiet', type: 'button', text: 'Use my password', onclick: () => { email = input.value.trim(); show(''); stepPassword() } }) : null)),
      note ? h('p', { class: 'fine', text: note }) : null)
    input.focus()
  }

  const stepPassword = () => {
    const mail = h('input', { type: 'email', autocomplete: 'username', required: true, value: email, 'aria-label': 'Email address' })
    const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true, 'aria-label': 'Password' })
    const go = h('button', { class: 'primary', type: 'submit', text: 'Sign in' })
    card.replaceChildren(
      h('h1', { text: title }),
      h('p', { class: 'muted', text: 'Sign in with the password you set under Profile.' }),
      quick,
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        email = mail.value.trim()
        go.disabled = true
        try { await api('/password', { method: 'POST', body: { email, password: pw.value } }); onDone() } catch (x) { show(x.message); go.disabled = false }
      } }, h('label', {}, 'Email address', mail), h('label', {}, 'Password', pw), err,
      h('div', { class: 'btns' }, go, h('button', { class: 'quiet', type: 'button', text: 'Email me a link instead', onclick: () => { email = mail.value.trim(); show(''); stepEmail() } }))),
      h('p', { class: 'fine', text: 'No password yet? Sign in with an emailed link, then add one under Profile & CV.' }))
    ;(email ? pw : mail).focus()
  }

  const stepCode = () => {
    const input = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, pattern: '[0-9]{6}', required: true, class: 'code-input', 'aria-label': '6-digit code' })
    const go = h('button', { class: 'primary', type: 'submit', text: 'Sign in' })
    card.replaceChildren(
      h('h1', { text: 'Check your email' }),
      h('p', { class: 'muted' }, kind === 'client' ? 'If ' : 'We sent a sign-in link and a 6-digit code to ', h('b', { text: email }), kind === 'client' ? ' has access to the client portal, we have sent it a sign-in link and a 6-digit code.' : '.',
        ' Click the link in the email, or enter the code here. Both work for 10 minutes.'),
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        go.disabled = true
        try { await api('/verify', { method: 'POST', body: { kind, email, code: input.value } }); onDone() } catch (x) { show(x.message); go.disabled = false }
      } }, h('label', {}, 'Code', input), err,
      h('div', { class: 'btns' }, go, h('button', { class: 'quiet', type: 'button', text: 'Use another address', onclick: stepEmail }),
        h('button', { class: 'quiet', type: 'button', text: 'Send a new email', onclick: async (e) => { show(''); const ok = await busy(e.target, () => api('/code', { method: 'POST', body: { kind, email } })); if (ok) flash('We sent a new email.') } }))))
    input.focus()
  }

  // Arriving from the one-click link in the email, or back from Google/LinkedIn with a problem.
  const hash = location.hash.slice(1)
  if (hash.startsWith('signin=')) {
    history.replaceState(null, '', location.pathname + location.search)
    card.replaceChildren(h('h1', { text: 'Signing you in…' }), err)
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
