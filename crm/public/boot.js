// One portal at one address. Every page (/, /client, /account) loads this first: it finds who is
// signed in — a team member, an employer or a job seeker — loads that side's styles and code, and
// shows the address as /. Nobody signed in: the sign-in page, which offers all three.
//
// Which side opens:
//  1. one asked for by name: /?as=team|client|applicant, or the page it came from (/client, /account);
//  2. otherwise the side last used in this tab, if still signed in;
//  3. otherwise whichever side is signed in (the team first);
//  4. nobody signed in: the one sign-in page (shared with the portals), which signs in anyone and asks which
//     side to open when the sign-in has more than one.
// Moving to another side (the sign-in choices, "Open as", a profile switch) reloads the page.

const SIDES = {
  team: { css: ['/app.css'], js: '/app.js', title: 'Avenyra Portal', mainClass: '' },
  client: { css: ['/applicant.css', '/portal.css'], js: '/client.js', title: 'Client portal', mainClass: 'wrap portal' },
  applicant: { css: ['/applicant.css', '/portal.css'], js: '/account.js', title: 'Your applicant account', mainClass: 'wrap portal' },
}
const KEY = 'avg-side'

const json = (url, headers = {}) => fetch(url, { credentials: 'same-origin', headers }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
const remembered = () => { try { return sessionStorage.getItem(KEY) || '' } catch { return '' } }
const remember = (side) => { try { sessionStorage.setItem(KEY, side) } catch {} }

function asked() {
  const q = new URLSearchParams(location.search).get('as')
  if (q && SIDES[q]) return q
  const page = document.documentElement.dataset.side
  return SIDES[page] ? page : ''
}

function loadCss(href) {
  if (document.querySelector(`link[rel=stylesheet][href="${href}"]`)) return Promise.resolve()
  return new Promise((done) => {
    const l = document.createElement('link')
    l.rel = 'stylesheet'; l.href = href
    l.onload = done; l.onerror = done
    document.head.append(l)
  })
}

// System → Maintenance: a side that is down shows its message instead of loading.
const MODULE_OF = { team: 'team', client: 'employer', applicant: 'applicant' }
function maintenance(d, signedIn) {
  const until = d.until ? new Date(d.until).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e }
  const box = el('main', 'mt')
  const card = el('section', 'mt-card')
  const logo = el('img', 'mt-logo'); logo.src = '/brand/avenyra-logo.png'; logo.alt = 'Avenyra Global'; logo.width = 150; logo.height = 50
  const ic = el('div', 'mt-ic'); ic.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>'
  card.append(logo, ic, el('h1', '', 'We’ll be right back'), el('p', 'mt-msg', d.message || 'We’re making some improvements. Please come back shortly.'))
  if (until) card.append(el('p', 'mt-until', `Expected back by ${until}.`))
  const again = el('button', 'mt-btn', 'Try again'); again.type = 'button'; again.addEventListener('click', () => location.reload())
  const row = el('div', 'mt-row'); row.append(again)
  if (signedIn) { const out = el('button', 'mt-link', 'Sign out'); out.type = 'button'; out.addEventListener('click', async () => { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin', headers: { 'x-crm': '1' } }).catch(() => {}); await fetch('/api/p/signout', { method: 'POST', credentials: 'same-origin', headers: { 'x-portal': '1' } }).catch(() => {}); location.assign('/') }); row.append(out) }
  else { const team = el('a', 'mt-link', 'Admin sign-in'); team.href = '/?as=team#/'; row.append(team) }
  card.append(row)
  box.append(card)
  // Styles: .mt-* in ui-base.css (inline <style> is blocked by the page's security policy).
  document.title = 'Back soon · Avenyra Global'
  const app = document.getElementById('app')
  app.className = ''
  app.replaceChildren(box)
}

import { niceSelects } from './nice-select.js'
niceSelects()

async function boot() {
  const [staff, portal, status] = await Promise.all([json('/api/session'), json('/api/p/me', { 'x-portal': '1' }), json('/api/status')])
  // The scripts loaded next ask the same two questions; they read these answers instead of asking
  // the server again (each request is a round trip to the database). See bootAnswer() below.
  window.__boot = { '/api/session': staff, '/api/p/me': portal }
  const has = { team: !!staff.user, client: portal.kind === 'client', applicant: portal.kind === 'applicant' }
  const want = asked()
  const last = remembered()
  const side = want
    || (SIDES[last] && has[last] ? last : '')
    || (has.team ? 'team' : has.client ? 'client' : has.applicant ? 'applicant' : '')
    // Signed out: a team link (#/…) or a website Apply link (#apply=…) says which sign-in to show.
    || (location.hash.startsWith('#/') ? 'team' : /^#apply=/.test(location.hash) ? 'applicant' : '')
    // Otherwise the one sign-in page (portal-kit.js signInCard), which signs in everyone — the team
    // included — and asks which side to open when the sign-in has more than one.
    || 'applicant'
  remember(side)
  // Down for maintenance: admins still get in. Signed out, the team sign-in stays open so admins can.
  const down = status.down?.[MODULE_OF[side]] || status.down?.all
  if (down && staff.user?.role !== 'admin' && (has[side] || side !== 'team')) {
    if (location.pathname !== '/' || location.search) history.replaceState(history.state, '', `/${location.hash}`)
    maintenance(down, has[side])
    return
  }
  // System → Check before changes: when an admin requires the box for this portal, check-first.js follows it.
  window.__avgCheck = status.confirm?.[MODULE_OF[side]] || 'choice'
  const s = SIDES[side]
  document.documentElement.dataset.side = side
  // One address for everyone: the page someone came in on stays in the history only as /.
  if (location.pathname !== '/' || location.search) history.replaceState(history.state, '', `/${location.hash}`)
  if (!document.title || document.title === 'Avenyra Portal') document.title = s.title
  const app = document.getElementById('app')
  app.className = s.mainClass
  await Promise.all(s.css.map(loadCss))
  await import(s.js)
}

boot()
