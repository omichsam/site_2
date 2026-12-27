import { ask, loadReason } from './portal-kit.js'
import { CANCELLED, confirmAndSend } from './check-first.js'
import { niceSelects } from './nice-select.js'
niceSelects()
import { calendarLinks } from './scheduling.js'
// The applicant's page: /my-application#<token>. The token stays in the address's #part, so it
// is never sent in links to other sites or kept in server logs.
const app = document.getElementById('app')
const token = location.hash.replace(/^#/, '').trim()
let msg = null

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue
    if (k === 'text') el.textContent = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)))
  return el
}
const day = (d) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '')
const when = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

async function api(path = '', body = null, form = null, checked = false) {
  const url = `/api/applicant/${token}${path}`
  const res = body || form
    ? await confirmAndSend('POST', `/api/applicant${path}`, body, (extra) => fetch(url, form ? { method: 'POST', body: form, headers: extra } : { method: 'POST', headers: { 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) }), { checked })
    : await fetch(url)
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.ok) { const e = new Error(data.error || 'Something went wrong. Please try again.'); e.fromServer = !!data.error; e.needCode = !!data.needCode; e.to = data.to || ''; throw e }
  return data
}

/** Withdrawing, answering an offer and asking for deletion need a code we email them (anyone with the link can
 *  open this page). Sends the code, asks for it, and gives it back; '' when they cancel. */
async function askCode(to, again = '', send = true) {
  const sent = send ? await api('/code', {}).catch((e) => e) : { to }
  if (sent instanceof Error) { msg = { text: sent.message, err: true }; draw(state); return '' }
  const field = h('input', { class: 'code-input', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', pattern: '[0-9]*', 'aria-label': '6-digit code' })
  // Always asked (never risky: false): "Only for risky actions" would skip it, and the code could not be typed.
  const ok = await ask({ title: 'Enter the code we emailed you', ok: 'Confirm', icon: 'lock', field,
    text: `${again ? `${again} ` : ''}To check it is you, we sent a 6-digit code to ${sent.to || to}. It works for 15 minutes.` })
  return ok ? field.value.replace(/\D/g, '') : ''
}

async function act(path, body, done, form = null) {
  let checked = false
  for (let tries = 0; tries < 4; tries++) {
    try { const d = await api(path, body, form, checked); msg = { text: done }; draw(d); return } catch (e) {
      if (e.message === CANCELLED) return
      // Asked for a code (or the code was wrong): get one and try again, without asking "are you sure" twice.
      if (e.needCode && body) {
        // A wrong code: ask again for the same one; a new code only at first, or after too many wrong tries.
        const code = await askCode(e.to, body.code ? e.message : '', !body.code || /^Too many/.test(e.message))
        if (!code) return
        body = { ...body, code }; checked = true; continue
      }
      msg = { text: e instanceof TypeError ? loadReason(e) : e.message, err: true }; draw(state); return
    }
  }
}

let state = null
// Signed in to the applicant account? Then this page links back to it.
let account = null
fetch('/api/p/me', { credentials: 'same-origin' }).then((r) => r.json()).then((x) => { if (x?.kind === 'applicant') { account = x; if (state) draw(state) } }).catch(() => {})
async function load() {
  if (!/^[a-f0-9]{32}$/.test(token)) { app.replaceChildren(h('div', { class: 'card' }, h('h1', { text: 'Link not complete' }), h('p', { text: 'Please open the full link from the email we sent you.' }))); return }
  try { draw(await api()) } catch (e) {
    app.replaceChildren(h('div', { class: 'card', role: 'alert' }, h('h1', { text: 'We couldn’t open your application' }), h('p', { text: loadReason(e) }),
      h('button', { class: 'btn primary', type: 'button', onclick: (ev) => { ev.currentTarget.disabled = true; load() } }, 'Try again')))
  }
}

function draw(d) {
  state = d
  document.title = `Your application · ${d.company}`
  const a = d.application
  const parts = [
    h('p', { class: 'brand-row' }, h('span', { class: 'brand' }, h('img', { class: 'brand-mark', src: '/brand/avenyra-mark.png', alt: '', width: 26, height: 28 }), d.company),
      h('a', { href: '/account', class: 'fine', text: account ? '← All your applications' : 'Follow all your applications in one place: sign in or create an account' })),
    h('div', {}, h('h1', { text: `Hello ${a.name}` }), h('p', { class: 'muted', text: a.job ? `Your application for ${a.job.title}${a.job.location ? ` (${a.job.location})` : ''} · reference ${a.ref}` : `Your CV with us · reference ${a.ref}` })),
    msg ? h('p', { class: `msg${msg.err ? ' err' : ''}`, role: 'status', text: msg.text }) : null,
    h('section', { class: 'card' }, h('h2', { text: 'Where your application is' }), h('p', {}, h('span', { class: `status ${d.step.key}`, text: d.step.label })),
      h('ol', { class: 'steps' }, ...d.timeline.map((t) => h('li', {}, h('b', { text: t.label }), h('span', { class: 'fine', text: when(t.at) })))),
      d.step.final ? null : h('p', { class: 'fine', text: 'We update this page as your application moves on. We will also email you about each step.' })),
  ]
  // Interview times to choose.
  for (const b of d.choose) {
    let picked = null
    const byDay = new Map()
    for (const s of b.slots) byDay.set(s.date, [...(byDay.get(s.date) || []), s])
    const book = h('button', { class: 'primary', type: 'button', disabled: true, onclick: () => act('/book', { slot: picked }, 'Thank you. Your time is booked, and we have emailed you the details.') }, 'Book this time')
    parts.push(h('section', { class: 'card' }, h('h2', { text: `Choose a time for your ${b.round.toLowerCase()}` }),
      h('p', { class: 'fine', text: [b.format, b.location].filter(Boolean).join(' · ') }),
      ...[...byDay.entries()].map(([date, list]) => h('div', {}, h('p', { class: 'day', text: day(date) }), h('div', { class: 'slots', role: 'group', 'aria-label': day(date) },
        ...list.map((s) => h('button', { type: 'button', class: 'quiet', 'aria-pressed': 'false', onclick: (e) => {
          picked = s.id; book.disabled = false
          document.querySelectorAll('.slots button').forEach((x) => x.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true')
        } }, `${s.time} (${s.minutes} min)`))))),
      h('div', { class: 'btns' }, book), h('p', { class: 'fine', text: 'None of these suits you? Reply to our email and we will find another time.' })))
  }
  if (d.interviews.length) parts.push(h('section', { class: 'card' }, h('h2', { text: 'Your interviews' }),
    ...d.interviews.map((t) => h('div', { class: 'row' }, h('div', {}, h('b', { text: t.label }), h('p', { class: 'fine', text: [day(t.date), t.time, t.minutes ? `${t.minutes} minutes` : '', t.format].filter(Boolean).join(' · ') }),
      t.location ? h('p', { class: 'fine', text: `Place: ${t.location}` }) : null, t.link ? h('p', { class: 'fine' }, 'Video call: ', h('a', { href: t.link, rel: 'noopener', target: '_blank', text: t.link })) : null,
      t.date && t.time ? h('p', { class: 'fine' }, 'Add to your calendar: ', calendarLinks({ title: t.label, date: t.date, time: t.time, minutes: t.minutes || 45, location: t.link || t.location || t.format || '', details: t.link || '' })) : null),
    t.canCancel ? h('button', { class: 'quiet', type: 'button', onclick: async () => { if (await ask({ title: 'Cancel this booking?', text: 'The time will be offered to others.', ok: 'Cancel booking', danger: true })) act('/cancel-booking', { slot: t.slot }, 'Your booking is cancelled. You can choose another time if one is offered.') } }, 'Cancel booking') : null))))
  // The offer.
  if (d.offer) {
    const o = d.offer
    const note = h('textarea', { rows: 2, placeholder: 'Anything you’d like to add (optional)' })
    parts.push(h('section', { class: 'card' }, h('h2', { text: o.status === 'sent' ? 'Your job offer' : o.status === 'accepted' ? 'You accepted the offer' : 'You declined the offer' }),
      h('p', { class: 'fine', text: [o.position, o.startDate ? `Starts ${day(o.startDate)}` : '', o.status === 'sent' && o.expiryDate ? `Please answer by ${day(o.expiryDate)}` : '', o.respondedAt ? `Answered ${when(o.respondedAt)}` : ''].filter(Boolean).join(' · ') }),
      o.letter ? h('div', { class: 'letter', text: o.letter }) : null,
      o.status === 'sent' && !o.expired ? [h('label', {}, 'Message to us', note), h('div', { class: 'btns' },
        h('button', { class: 'primary', type: 'button', onclick: async () => { if (await ask({ title: 'Accept this offer?', ok: 'Accept offer', danger: false })) act('/offer', { accept: true, note: note.value }, 'Congratulations! We have let the team know, and they will be in touch about your start.') } }, 'Accept the offer'),
        h('button', { class: 'quiet', type: 'button', onclick: async () => { if (await ask({ title: 'Decline this offer?', text: 'This can’t be undone here.', ok: 'Decline offer', danger: true })) act('/offer', { accept: false, note: note.value }, 'Thank you for letting us know.') } }, 'Decline'))] : null,
      o.expired ? h('p', { class: 'msg err', text: 'This offer has expired. Please reply to our email if you would still like to discuss it.' }) : null))
  }
  // Documents.
  const needed = d.documents.filter((x) => x.status === 'missing' || x.status === 'resend')
  if (d.documents.length || d.canUpload) {
    const which = h('select', {}, ...[...needed.map((x) => x.name), ...d.documents.filter((x) => !needed.includes(x)).map((x) => x.name), 'Other document'].map((n) => h('option', { value: n, text: n })))
    const file = h('input', { type: 'file', accept: '.pdf,.doc,.docx,.jpg,.jpeg,.png' })
    parts.push(h('section', { class: 'card' }, h('h2', { text: 'Documents' }),
      ...d.documents.map((x) => h('div', { class: 'row' }, h('div', {}, h('b', { text: x.name }), x.note ? h('p', { class: 'fine', text: x.note }) : null),
        h('span', { class: `tag ${x.status}`, text: { missing: 'Please send', resend: 'Please send again', received: 'Received', verified: 'Checked' }[x.status] || x.status }))),
      d.sentFiles.length ? h('p', { class: 'fine', text: `You have sent: ${d.sentFiles.map((f) => f.label).join(', ')}` }) : null,
      d.canUpload ? [h('label', {}, 'Which document', which), h('label', {}, `File (PDF, Word or photo, up to ${d.maxMb} MB)`, file),
        h('div', { class: 'btns' }, h('button', { class: 'primary', type: 'button', onclick: () => {
          if (!file.files?.[0]) { msg = { text: 'Choose a file first.', err: true }; draw(state); return }
          const f = new FormData(); f.append('name', which.value); f.append('file', file.files[0])
          act('/document', null, 'Thank you. We have received your document.', f)
        } }, 'Send document'))] : null))
  }
  // Keeping details, deleting them, withdrawing.
  const p = d.privacy
  parts.push(h('section', { class: 'card' }, h('h2', { text: 'Your details' }),
    p.eraseRequested ? h('p', { text: 'You asked us to delete your personal data. Our team will do this shortly and confirm by email.' }) : [
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p.pool ? true : null, onchange: (e) => act('/pool', { keep: e.target.checked }, e.target.checked ? 'Thank you. We will keep your details for future vacancies.' : 'We won’t keep your details for future vacancies.') }),
        h('span', {}, 'Keep my CV and details for future vacancies', p.poolMonths ? h('span', { class: 'fine', text: ` (for ${p.poolMonths} months${p.keepUntil ? `, until ${day(p.keepUntil)}` : ''}; we will ask before deleting)` }) : null)),
      h('div', { class: 'btns' }, h('button', { class: 'danger', type: 'button', onclick: async () => { if (await ask({ title: 'Ask us to delete all your personal data?', text: 'Any open application will be closed.', ok: 'Ask for deletion', danger: true })) act('/erase', {}, 'Your request is recorded. Our team will delete your data and confirm by email.') } }, 'Delete my data'))]))
  if (d.canWithdraw) {
    const reason = h('textarea', { rows: 2, placeholder: 'Why are you withdrawing? (optional)' })
    parts.push(h('section', { class: 'card' }, h('h2', { text: 'Withdraw your application' }), h('p', { class: 'fine', text: 'If you no longer want to be considered, you can withdraw. Any interviews will be cancelled.' }),
      h('label', {}, 'Reason', reason), h('div', { class: 'btns' }, h('button', { class: 'danger', type: 'button', onclick: async () => { if (await ask({ title: 'Withdraw your application?', text: 'This can’t be undone here.', ok: 'Withdraw', danger: true })) act('/withdraw', { reason: reason.value }, 'Your application has been withdrawn. Thank you for your interest.') } }, 'Withdraw'))))
  }
  parts.push(h('p', { class: 'fine' }, 'Questions? Reply to any of our emails', d.contactEmail ? [' or write to ', h('a', { href: `mailto:${d.contactEmail}`, text: d.contactEmail })] : null, '. Keep this link private: anyone with it can see your application.'))
  app.replaceChildren(...parts.filter(Boolean))
  msg = null
}

window.addEventListener('hashchange', () => location.reload())
load()
