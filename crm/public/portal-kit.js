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

/**
 * The sign-in card: email, then the 6-digit code. kind: applicant | client.
 * onDone runs once signed in.
 */
export function signInCard(kind, { title, lead, note }, onDone) {
  let email = ''
  const card = h('section', { class: 'card signin' })
  const err = h('p', { class: 'msg err', role: 'alert', hidden: true })
  const show = (m) => { err.textContent = m; err.hidden = !m }
  const stepEmail = () => {
    const input = h('input', { type: 'email', autocomplete: 'email', required: true, value: email, placeholder: 'name@example.com', 'aria-label': 'Email address' })
    const go = h('button', { class: 'primary', type: 'submit', text: 'Email me a code' })
    card.replaceChildren(
      h('h1', { text: title }), h('p', { class: 'muted', text: lead }),
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        email = input.value.trim()
        if (!email) return
        go.disabled = true
        try { await api('/code', { method: 'POST', body: { kind, email } }); stepCode() } catch (x) { show(x.message) } finally { go.disabled = false }
      } }, h('label', {}, 'Email address', input), err, h('div', { class: 'btns' }, go)),
      note ? h('p', { class: 'fine', text: note }) : null)
    input.focus()
  }
  const stepCode = () => {
    const input = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, pattern: '[0-9]{6}', required: true, class: 'code-input', 'aria-label': '6-digit code' })
    const go = h('button', { class: 'primary', type: 'submit', text: 'Sign in' })
    card.replaceChildren(
      h('h1', { text: 'Check your email' }),
      h('p', { class: 'muted' }, kind === 'client' ? 'If ' : 'We sent a 6-digit code to ', h('b', { text: email }), kind === 'client' ? ' has access to the client portal, we have sent it a 6-digit code.' : '.', ' It works for 10 minutes.'),
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault(); show('')
        go.disabled = true
        try { await api('/verify', { method: 'POST', body: { kind, email, code: input.value } }); onDone() } catch (x) { show(x.message); go.disabled = false }
      } }, h('label', {}, 'Code', input), err,
      h('div', { class: 'btns' }, go, h('button', { class: 'quiet', type: 'button', text: 'Use another address', onclick: stepEmail }),
        h('button', { class: 'quiet', type: 'button', text: 'Send a new code', onclick: async (e) => { show(''); const ok = await busy(e.target, () => api('/code', { method: 'POST', body: { kind, email } })); if (ok) flash('We sent a new code.') } }))))
    input.focus()
  }
  stepEmail()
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
