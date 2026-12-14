// One sign-in for everyone. The email (or username) and password are checked against all three
// sides — the team, employers and job seekers — and when they open more than one, a popup asks
// which to open. The side chosen is then signed in through its own sign-in (/api/login or
// /api/p/password), with that side's limits and records. Used by the team sign-in page (app.js)
// and the employer / job seeker sign-in card (portal-kit.js).

const SIDES = {
  team: ['Team', 'The team portal: inbox, recruitment, website and settings.', 'M17 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-3A3.5 3.5 0 0 0 7 18.5V20M12 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 20v-1a3 3 0 0 0-2.2-2.9M16.5 4.6a3.5 3.5 0 0 1 0 6.8M3 20v-1a3 3 0 0 1 2.2-2.9M7.5 4.6a3.5 3.5 0 0 0 0 6.8'],
  client: ['Employer', 'Your company’s vacancies, candidates and interviews.', 'M4 8h16v11H4zM9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M4 13h16'],
  applicant: ['Job seeker', 'Your applications, saved jobs and profile.', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0'],
}

async function post(path, body, header) {
  const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', ...header }, body: JSON.stringify(body) })
  const d = await r.json().catch(() => ({ ok: false, error: `Error ${r.status}` }))
  if (!r.ok || d.ok === false) throw new Error(d.error || `Error ${r.status}`)
  return d
}

const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v)
  e.append(...kids.filter((k) => k != null))
  return e
}
const icon = (d) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '22'); s.setAttribute('height', '22'); s.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.8'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round')
  s.append(p)
  return s
}

/** The popup: which side to open. Resolves with the side, or null if closed. */
export function chooseSide(sides, who = '', { title = 'Continue as', sub = '' } = {}) {
  return new Promise((done) => {
    const finish = (v) => { wrap.remove(); document.removeEventListener('keydown', onKey); prev?.focus?.(); done(v) }
    const onKey = (e) => { if (e.key === 'Escape') finish(null) }
    const prev = document.activeElement
    const list = el('div', { class: 'side-pick-list' }, ...sides.filter((s) => SIDES[s]).map((s) => {
      const b = el('button', { type: 'button', class: 'side-pick-opt' }, el('span', { class: 'side-pick-ic' }, icon(SIDES[s][2])),
        el('span', { class: 'side-pick-txt' }, el('b', {}, SIDES[s][0]), el('small', {}, SIDES[s][1])))
      b.addEventListener('click', () => finish(s))
      return b
    }))
    const cancel = el('button', { type: 'button', class: 'side-pick-cancel' }, 'Cancel')
    cancel.addEventListener('click', () => finish(null))
    const box = el('div', { class: 'side-pick', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'side-pick-h' },
      el('h2', { id: 'side-pick-h' }, title),
      el('p', { class: 'side-pick-sub' }, sub || (who ? `${who} opens more than one part of the portal. Choose where to go; you can switch at any time from your menu.` : 'Your sign-in opens more than one part of the portal. Choose where to go.')),
      list, cancel)
    const wrap = el('div', { class: 'side-pick-wrap' }, box)
    wrap.addEventListener('click', (e) => { if (e.target === wrap) finish(null) })
    document.body.append(wrap)
    document.addEventListener('keydown', onKey)
    list.querySelector('button')?.focus()
  })
}

/**
 * The second step of a team sign-in: asks for the 6-digit code from the authenticator app (or a
 * recovery code) and sends it with the ticket. Resolves true once signed in, false if closed.
 */
export function askCode(ticket) {
  return new Promise((done) => {
    const finish = (v) => { wrap.remove(); document.removeEventListener('keydown', onKey); prev?.focus?.(); done(v) }
    const onKey = (e) => { if (e.key === 'Escape') finish(false) }
    const prev = document.activeElement
    const input = el('input', { class: 'side-pick-code', name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '12', 'aria-label': 'Code', placeholder: '123456' })
    const err = el('p', { class: 'side-pick-err', role: 'alert' })
    const go = el('button', { type: 'submit', class: 'side-pick-go' }, 'Sign in')
    const cancel = el('button', { type: 'button', class: 'side-pick-cancel' }, 'Cancel')
    cancel.addEventListener('click', () => finish(false))
    const box = el('form', { class: 'side-pick', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'side-pick-h' },
      el('h2', { id: 'side-pick-h' }, 'Enter your code'),
      el('p', { class: 'side-pick-sub' }, 'Open your authenticator app and type the 6-digit code for Avenyra Portal. Lost your phone? Type one of your recovery codes instead.'),
      input, err, go, cancel)
    box.addEventListener('submit', async (e) => {
      e.preventDefault()
      const code = input.value.trim()
      if (!code) { err.textContent = 'Type the code from your app.'; input.focus(); return }
      go.disabled = true; err.textContent = ''
      try {
        const r = await post('/api/login/two-step', { ticket, code }, { 'x-crm': '1' })
        if (r.recoveryLeft !== null && r.recoveryLeft !== undefined) { try { sessionStorage.setItem('avg-welcome-msg', `Signed in with a recovery code. ${r.recoveryLeft} left: make new ones in My account → Two-step sign-in.`) } catch { /* private mode */ } }
        finish(true)
      } catch (x) {
        err.textContent = x.message
        go.disabled = false; input.select()
        // The ticket ran out (too slow, or too many wrong codes): back to the password.
        if (/Sign in again/.test(x.message)) { go.remove(); input.disabled = true }
      }
    })
    const wrap = el('div', { class: 'side-pick-wrap' }, box)
    document.body.append(wrap)
    document.addEventListener('keydown', onKey)
    input.focus()
  })
}

/**
 * Checks the sign-in on every side, asks which to open when there is more than one, and signs in
 * there. Returns the side signed in to, or null when the person closed the popup.
 */
export async function signInAnywhere(login, password) {
  login = String(login || '').trim()
  const { sides } = await post('/api/login/which', { login, password }, { 'x-crm': '1' })
  const side = sides.length === 1 ? sides[0] : await chooseSide(sides, login)
  if (!side) return null
  if (side === 'team') {
    if (!login.includes('@')) throw new Error('The team signs in with an email address.')
    const res = await post('/api/login', { email: login, password }, { 'x-crm': '1' })
    // Two-step sign-in on: the password was right; now the code from their authenticator app.
    if (res.twoStep && !(await askCode(res.ticket))) return null
  } else {
    await post('/api/p/password', { kind: side, login, password }, { 'x-portal': '1' })
  }
  try { sessionStorage.setItem('avg-side', side) } catch { /* private mode */ }
  return side
}
