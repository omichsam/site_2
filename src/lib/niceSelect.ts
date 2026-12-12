// @ts-nocheck: the same plain script as crm/public/nice-select.js (keep them in step).
// The open list of a drop-down, styled the same in every browser.
//
// Chrome and Edge style the real list with CSS (appearance: base-select, in ui-base.css). Firefox and
// Safari can't, so there this opens a list of our own when a <select> is clicked or opened from the
// keyboard. The <select> stays the real field: choosing sets its value and fires input and change, so
// forms and pages work exactly as before. Touch screens keep their own picker, which suits a finger.
// A copy is used by the portal (crm/public/nice-select.js): keep them in step.

const supported = () => typeof CSS !== 'undefined' && CSS.supports?.('appearance', 'base-select')
const wanted = () => {
  try { if (localStorage.getItem('avg-nice-select') === '1') return true } catch { /* private mode */ }
  return !supported() && matchMedia('(pointer: fine)').matches
}
const usable = (s) => s instanceof HTMLSelectElement && !s.multiple && !(s.size > 1) && !s.disabled && !s.closest('[data-native-select]')

let menu = null // { sel, el, items, active, close }

function open(sel) {
  close()
  const el = document.createElement('div')
  el.className = 'ns-menu'
  el.setAttribute('role', 'listbox')
  el.id = `ns-${Date.now()}`
  const items = []
  const addOption = (o) => {
    const d = document.createElement('div')
    d.className = `ns-opt${o.selected ? ' on' : ''}${o.value === '' ? ' hint' : ''}`
    d.setAttribute('role', 'option')
    d.setAttribute('aria-selected', String(o.selected))
    d.id = `${el.id}-${items.length}`
    d.textContent = o.label || o.textContent
    if (o.disabled) d.setAttribute('aria-disabled', 'true')
    else {
      d.addEventListener('mousedown', (e) => e.preventDefault())
      d.addEventListener('click', () => choose(o.index))
      d.addEventListener('mousemove', () => activate(items.indexOf(item)))
    }
    const item = { el: d, index: o.index, disabled: o.disabled, text: (o.label || o.textContent || '').trim().toLowerCase() }
    items.push(item)
    return d
  }
  for (const c of sel.children) {
    if (c instanceof HTMLOptGroupElement) {
      const g = document.createElement('div'); g.className = 'ns-group'; g.textContent = c.label; el.append(g)
      for (const o of c.children) if (o instanceof HTMLOptionElement) el.append(addOption(o))
    } else if (c instanceof HTMLOptionElement) el.append(addOption(c))
    else if (c instanceof HTMLHRElement) el.append(Object.assign(document.createElement('div'), { className: 'ns-sep' }))
  }
  document.body.append(el)
  const r = sel.getBoundingClientRect()
  el.style.minWidth = `${Math.max(r.width, 180)}px`
  const mh = el.offsetHeight, mw = el.offsetWidth
  const below = r.bottom + 6 + mh <= innerHeight - 8 || r.top < mh + 14
  el.style.top = `${Math.max(8, below ? r.bottom + 6 : r.top - mh - 6)}px`
  el.style.left = `${Math.min(innerWidth - mw - 8, Math.max(8, r.left))}px`
  sel.setAttribute('aria-expanded', 'true')
  sel.setAttribute('aria-controls', el.id)
  sel.classList.add('ns-open')
  const onDown = (e) => { if (!el.contains(e.target) && e.target !== sel) close() }
  const onScroll = (e) => { if (!el.contains(e.target)) close() }
  document.addEventListener('pointerdown', onDown, true)
  addEventListener('scroll', onScroll, true)
  addEventListener('resize', close)
  menu = {
    sel, el, items, active: -1,
    close: () => {
      el.remove()
      sel.removeAttribute('aria-expanded'); sel.removeAttribute('aria-activedescendant'); sel.classList.remove('ns-open')
      document.removeEventListener('pointerdown', onDown, true)
      removeEventListener('scroll', onScroll, true)
      removeEventListener('resize', close)
    },
  }
  activate(Math.max(0, items.findIndex((x) => x.index === sel.selectedIndex)))
}

function close() { if (menu) { menu.close(); menu = null } }

function activate(i) {
  if (!menu || i < 0 || i >= menu.items.length) return
  menu.items[menu.active]?.el.classList.remove('active')
  menu.active = i
  const it = menu.items[i]
  it.el.classList.add('active')
  it.el.scrollIntoView({ block: 'nearest' })
  menu.sel.setAttribute('aria-activedescendant', it.el.id)
}

function step(dir) {
  if (!menu) return
  const n = menu.items.length
  for (let k = 1; k <= n; k++) {
    const i = (menu.active + dir * k + n * 2) % n
    if (!menu.items[i].disabled) { activate(i); return }
  }
}

function choose(index) {
  const sel = menu?.sel
  close()
  if (!sel) return
  sel.focus({ preventScroll: true })
  if (sel.selectedIndex === index) return
  sel.selectedIndex = index
  sel.dispatchEvent(new Event('input', { bubbles: true }))
  sel.dispatchEvent(new Event('change', { bubbles: true }))
}

let typed = '', typedAt = 0
function onKey(e) {
  const sel = e.target
  if (menu && sel === menu.sel) {
    const k = e.key
    if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); step(k === 'ArrowDown' ? 1 : -1) }
    else if (k === 'Home' || k === 'End') { e.preventDefault(); const list = menu.items.map((x, i) => [x, i]).filter(([x]) => !x.disabled); activate((k === 'Home' ? list[0] : list[list.length - 1])?.[1] ?? 0) }
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); const it = menu.items[menu.active]; if (it && !it.disabled) choose(it.index) }
    else if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
    else if (k === 'Tab') close()
    else if (k.length === 1 && /\S/.test(k)) {
      e.preventDefault()
      typed = Date.now() - typedAt > 700 ? k.toLowerCase() : typed + k.toLowerCase(); typedAt = Date.now()
      const i = menu.items.findIndex((x) => !x.disabled && x.text.startsWith(typed))
      if (i >= 0) activate(i)
    }
    return
  }
  if (!usable(sel)) return
  if (e.key === ' ' || e.key === 'Enter' || e.key === 'F4' || (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))) { e.preventDefault(); open(sel) }
}

function onMouseDown(e) {
  if (e.button !== 0) return
  const sel = e.target instanceof Element ? e.target.closest('select') : null
  if (!usable(sel)) return
  e.preventDefault()
  sel.focus({ preventScroll: true })
  if (menu?.sel === sel) close(); else open(sel)
}

/** Turns it on for the page (once). Does nothing where the browser styles the list itself. */
export function niceSelects() {
  if (typeof document === 'undefined' || window.__niceSelects || !wanted()) return
  window.__niceSelects = true
  document.addEventListener('mousedown', onMouseDown, true)
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('focusout', (e) => { if (menu && e.target === menu.sel) setTimeout(() => { if (menu && document.activeElement !== menu.sel) close() }, 0) }, true)
  // In Chrome and Edge, base-select styles take over; when this list is used, the real one stays closed.
  document.documentElement.classList.add('ns-on')
}
