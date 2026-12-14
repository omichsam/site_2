// Moving a candidate on a pipeline card, without a drop-down on every card.
//
// Each card gets two small buttons:
//  - "Next stage": one click moves the candidate one step along (Shortlisted → Interview …);
//  - "⋯": a short menu of every stage, coloured like the board, with the current one marked and
//    the final ones (hired, not suitable…) set apart at the bottom.
// Used by the team's pipeline board (app.js) and the employer's candidate board (client.js). Plain DOM,
// so both can use it; the styles are .sm-* in ui-base.css.

const NS = 'http://www.w3.org/2000/svg'
const ic = (d, size = 14) => {
  const s = document.createElementNS(NS, 'svg')
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS(NS, 'path')
  p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round')
  s.append(p)
  return s
}
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
const NEXT = 'M5 12h14M13 6l6 6-6 6'
const MORE = 'M5 12h.01M12 12h.01M19 12h.01'

let openMenu = null
const closeMenu = () => openMenu?.()

/**
 * stages: [{ key, label, tone }] in board order; tone: 'good' | 'bad' | 'muted' marks a final stage
 * (left out of "Next" and listed apart), anything else is a working stage.
 * onMove(key) does the move (and its own confirmation); it may return a promise.
 */
export function stageMover({ name, current, stages, onMove, disabled = false }) {
  const first = String(name || '').split(/\s+/)[0] || 'them'
  const working = stages.filter((s) => !s.tone)
  const at = working.findIndex((s) => s.key === current)
  // One step along; from the last working stage (an offer), the good outcome (hired). None from a final stage.
  const next = at >= 0 ? working[at + 1] || stages.find((s) => s.tone === 'good') : stages.find((s) => s.key === current)?.tone ? null : working[0]
  const wrap = el('div', 'sm-wrap')
  const stop = (e) => { e.stopPropagation() }
  wrap.addEventListener('click', stop)
  wrap.addEventListener('mousedown', stop)
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation() })
  wrap.draggable = false
  wrap.addEventListener('dragstart', (e) => { e.preventDefault(); e.stopPropagation() })

  const run = async (key, btn) => {
    closeMenu()
    if (btn) btn.disabled = true
    try { await onMove(key) } finally { if (btn && btn.isConnected) btn.disabled = false }
  }

  if (next) {
    const b = el('button', 'sm-next')
    b.type = 'button'
    b.title = `Move ${first} to ${next.label}`
    b.setAttribute('aria-label', `Move ${name} to ${next.label}`)
    b.append(el('small', 'sm-k', 'Next'), el('span', '', next.label), ic(NEXT, 13))
    b.disabled = disabled
    b.addEventListener('click', () => run(next.key, b))
    wrap.append(b)
  }
  const more = el('button', 'sm-more')
  more.type = 'button'
  more.title = 'Move to another stage'
  more.setAttribute('aria-label', `Move ${name} to another stage`)
  more.setAttribute('aria-haspopup', 'menu')
  more.setAttribute('aria-expanded', 'false')
  more.append(ic(MORE, 16))
  more.disabled = disabled
  more.addEventListener('click', () => (more.getAttribute('aria-expanded') === 'true' ? closeMenu() : open()))
  wrap.append(more)

  function open() {
    closeMenu()
    const menu = el('div', 'sm-menu')
    menu.setAttribute('role', 'menu')
    menu.setAttribute('aria-label', `Move ${name} to`)
    menu.append(el('p', 'sm-h', `Move ${first} to`))
    const item = (s) => {
      const b = el('button', `sm-item${s.key === current ? ' now' : ''}${s.tone ? ` t-${s.tone}` : ''}`)
      b.type = 'button'
      b.setAttribute('role', 'menuitem')
      b.append(el('span', 'sm-dot'), el('span', 'sm-l', s.label), s.key === current ? el('small', 'sm-now', 'Now') : '')
      if (s.key === current) { b.setAttribute('aria-disabled', 'true'); b.tabIndex = -1 }
      else b.addEventListener('click', () => run(s.key))
      return b
    }
    working.forEach((s) => menu.append(item(s)))
    const finals = stages.filter((s) => s.tone)
    if (finals.length) { menu.append(el('hr', 'sm-sep')); finals.forEach((s) => menu.append(item(s))) }
    document.body.append(menu)

    // Below the button, or above when there's no room; kept on screen.
    const r = more.getBoundingClientRect()
    const mh = menu.offsetHeight, mw = menu.offsetWidth
    const below = r.bottom + 6 + mh <= innerHeight - 8 || r.top < mh + 14
    menu.style.top = `${Math.max(8, below ? r.bottom + 6 : r.top - mh - 6)}px`
    menu.style.left = `${Math.min(innerWidth - mw - 8, Math.max(8, r.right - mw))}px`
    more.setAttribute('aria-expanded', 'true')
    wrap.classList.add('open')

    const items = () => [...menu.querySelectorAll('.sm-item:not([aria-disabled])')]
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); done(); more.focus(); return }
      if (e.key === 'Tab') { done(); return }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
      e.preventDefault()
      const list = items(), i = list.indexOf(document.activeElement)
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length
      list[n]?.focus()
    }
    const onDown = (e) => { if (!menu.contains(e.target) && !more.contains(e.target)) done() }
    const done = () => {
      menu.remove()
      more.setAttribute('aria-expanded', 'false')
      wrap.classList.remove('open')
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onDown, true)
      removeEventListener('scroll', done, true)
      removeEventListener('resize', done)
      if (openMenu === done) openMenu = null
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onDown, true)
    addEventListener('scroll', done, true)
    addEventListener('resize', done)
    openMenu = done
    ;(items()[0] || menu).focus?.()
  }
  return wrap
}
