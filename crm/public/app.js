import { calendarLinks, calendarSync, openPlanner, reportSchedule } from './scheduling.js'
import { signInAnywhere } from './side-pick.js'
import { stageMover } from './stage-move.js'
import { CANCELLED, confirmAndSend } from './check-first.js'
import { applyOptions, fromPrefill, nearest, openDocImport as sharedDocImport, openQuickPost as sharedQuickPost, openSheetImport as sharedSheetImport, postJob as postJobChooser } from './job-posting.js'
// Avenyra Portal: the website's forms in one place. Plain JavaScript, no build
// step. Everything shown is set with textContent, so nothing a visitor types
// can run as code here.

// ---------- words ----------
const STATUS = {
  enquiry: { new: 'New', contacted: 'Contacted', in_progress: 'In progress', won: 'Won', lost: 'Lost', closed: 'Closed' },
  cv: { new: 'New', contacted: 'Screening', in_progress: 'Shortlisted', won: 'Placed', lost: 'Not suitable', closed: 'Closed' },
}
const MAIN_STEPS = ['new', 'contacted', 'in_progress']
const OUTCOMES = ['won', 'lost', 'closed']
const FORM_NAME = { enquiry: 'Contact form', cv: 'CV submission' }
const FORM_SHORT = { enquiry: 'Contact', cv: 'CV' }
const TYPES = {
  enquiry: ['Request a consultation', 'Service enquiry', 'Partnership', 'Careers', 'General enquiry'],
  cv: ['Human Resources', 'Finance & Payroll', 'Administration', 'Healthcare', 'Engineering', 'Hospitality', 'General'],
}
const VIEWS = [['needs_reply', 'Needs reply'], ['due', 'Follow-ups'], ['open', 'Open'], ['done', 'Done'], ['all', 'All']]

const app = document.getElementById('app')
const state = { days: 30, user: null, after: null, inviteNotice: null, page: 'overview', form: '', view: 'open', type: '', q: '', items: [], stats: null, overview: null, selected: null, detail: null, mode: 'reply', provider: '', showTable: false, sort: localStorage.getItem('crm-sort') || 'activity' }

// ---------- helpers ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k === 'class') el.className = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'text') el.textContent = v
    // Via the style API: the strict Content-Security-Policy blocks style attributes.
    else if (k === 'style') el.style.cssText = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)))
  return el
}
const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  inbox: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  file: 'M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7zM14 3v4h4M9 13h6M9 17h6',
  copy: 'M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  logout: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z',
  chat: 'M4 20l1.3-3.9A8 8 0 1 1 8 19.3z',
  reply: 'M10 9V5l-7 7 7 7v-4c5 0 8 1.5 11 5-1-5-4-10-11-11z',
  back: 'M15 18l-6-6 6-6',
  check: 'M5 12l5 5 9-11',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.3-2.5 3.8M12 17h.01',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  rocket: 'M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1zM12 15l-3-3a22 22 0 0 1 2-3.9A12.9 12.9 0 0 1 22 2c0 2.7-.8 7.5-6 11a22.4 22.4 0 0 1-4 2zM9 12H4s.6-3 2-4c1.6-1.1 5 0 5 0M12 15v5s3-.6 4-2c1.1-1.6 0-5 0-5',
  briefcase: 'M4 8h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18',
  sidebar: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 4v16',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8',
  seeker: 'M12 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.4 3.8 5.4 3.8 9s-1.3 6.6-3.8 9c-2.5-2.4-3.8-5.4-3.8-9S9.5 5.4 12 3z',
  image: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  shield: 'M12 3l8 3v6c0 5-3.4 8.3-8 9-4.6-.7-8-4-8-9V6zM9 12l2 2 4-4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  lock: 'M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM8 11V8a4 4 0 0 1 8 0v3',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5v.01',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  building: 'M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z',
  send: 'M4 12 20 4l-6 16-2.5-6.5zM11.5 13.5 20 4',
  archive: 'M3 5h18v4H3zM5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  spam: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v5M12 16h.01',
  clip: 'M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5L10 17.5a2 2 0 0 1-3-3L14.5 7',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  forward: 'M14 5l6 6-6 6M20 11H9a5 5 0 0 0-5 5v3',
  replyall: 'M8 5 2 11l6 6M13 5l-6 6 6 6M7 11h7a6 6 0 0 1 6 6v2',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 8h.01',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  expand: 'M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6',
  collapse: 'M10 4v6H4M14 20v-6h6M4 4l6 6M20 20l-6-6',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  quote: 'M6 17h3l2-4V7H5v6h3zM14 17h3l2-4V7h-6v6h3z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  card: 'M3 6h18v12H3zM3 10h18M7 15h4',
  wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  alert: 'M12 4 2.5 20h19zM12 10v4M12 17h.01',
  plus: 'M12 5v14M5 12h14',
  x: 'M6 6l12 12M18 6 6 18',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
}
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'i'); svg.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS(ns, 'path'); p.setAttribute('d', ICONS[name]); svg.append(p)
  return svg
}
// Put children in an element, leaving out empty (null) parts.
const fill = (el, ...children) => el.replaceChildren(...children.flat().filter((c) => c != null && c !== false))
const me = () => state.user?.name || ''
/** Can the signed-in person do this? (The server checks too.) */
const can = (p) => !!state.user?.permissions?.includes(p)
const isSuperAdmin = () => !!state.user?.super_admin
const pwMin = () => state.pwRules?.min || 10
const general = () => state.settings?.settings?.general || {}
const portalName = () => general().portalName || 'Avenyra Portal'
/** Compact or comfortable: the person's own choice, else the portal's default. */
function applyDensity() {
  const p = state.user?.prefs?.density || 'auto'
  document.body.classList.toggle('compact', p === 'compact' || (p === 'auto' && (general().defaultDensity || 'compact') === 'compact'))
}

// ---------- side menu groups (open and close; remembered on this device) ----------
const NAV_KEY = 'crm-nav-groups'
const navSaved = () => { try { return JSON.parse(localStorage.getItem(NAV_KEY) || '{}') } catch { return {} } }
const navSave = (k, open) => { const s = navSaved(); s[k] = open; localStorage.setItem(NAV_KEY, JSON.stringify(s)) }
/** "Only the one you are in": opening a group (or a menu item's sub-items) closes the others. The default. */
const navOneAtATime = () => (general().navGroups || 'current') === 'current'
/** Closes the open siblings of el (groups, or items with sub-items) in the same list. */
function navCloseOthers(el, selector, cls) {
  el.parentElement?.querySelectorAll(`:scope > ${selector}`).forEach((x) => {
    if (x === el || x.classList.contains(cls)) return
    x.classList.add(cls)
    x.querySelector(':scope > .nav-label, :scope > .nav-row > .sub-toggle')?.setAttribute('aria-expanded', 'false')
  })
}
/** Settings → General → Navigation menu: how the side menu looks and behaves, and what it holds. Same defaults as the server. */
const NAV_DEFAULTS = { design: 'classic', style: 'light', width: 'normal', icons: true, counts: true, heads: true, foldable: true, startMini: false, roadmap: true, items: {}, groups: {}, order: [], groupOrder: [], phone: [] }
const navCfg = (raw = general().nav) => ({ ...NAV_DEFAULTS, ...(raw || {}), items: { ...(raw?.items || {}) }, groups: { ...(raw?.groups || {}) } })
/** The phone bar when nobody has chosen: the first four of these this person can open. */
const NAV_PHONE_DEFAULT = ['overview', 'inbox', 'tasks', 'jobs', 'contacts', 'website', 'recruit', 'talent']
/** Items that can't be hidden, so admins can always get back to the settings. */
const NAV_KEEP = new Set(['settings'])
/** One menu link: icon, label and a count bubble. */
const navItem = (key, href, ic, text, sub = false) => h('a', { class: `nav${sub ? ' sub' : ''}`, href, 'data-nav': key, title: text },
  sub ? h('span', { class: 'sub-dot', 'aria-hidden': 'true' }) : icon(ic), h('span', { class: 'lbl', text }), h('span', { class: 'n', 'data-count': key, hidden: true }))
const navKeyOf = (el) => el.dataset.parent || el.dataset.nav
const navLink = (el) => el.matches('a') ? el : el.querySelector('a.nav')
/** Classes on the app frame for the menu's look. */
function navClasses(cfg) {
  return [`nav-design-${cfg.design}`, `nav-style-${cfg.style}`, `nav-w-${cfg.width}`, cfg.icons ? '' : 'nav-no-icons', cfg.counts ? '' : 'nav-no-counts', cfg.heads ? '' : 'nav-no-heads'].filter(Boolean)
}
/** The built-in menu, before the portal's own changes: [group key, heading, items]. */
function navModel(item = navItem) {
  const saved = navSaved()
  const anyInbox = can('inbox.contact') || can('inbox.cv')
  /** A menu item with sub-items that fold away under a small arrow. Lists marked shut stay shut until opened or visited. */
  const parent = (key, href, ic, text, subs, openByDefault = true) => {
    subs = subs.filter(Boolean)
    if (!subs.length) return item(key, href, ic, text)
    const open = navOneAtATime() ? false : `sub:${key}` in saved ? saved[`sub:${key}`] !== false : openByDefault
    const wrap = h('div', { class: `nav-parent${open ? '' : ' subs-closed'}`, 'data-parent': key })
    const toggle = h('button', { class: 'sub-toggle', type: 'button', title: `Show or hide ${text}`, 'aria-label': `Show or hide the parts of ${text}`, 'aria-expanded': String(open), onclick: (e) => {
      e.preventDefault(); e.stopPropagation()
      const nowOpen = !wrap.classList.toggle('subs-closed')
      e.currentTarget.setAttribute('aria-expanded', String(nowOpen))
      if (navOneAtATime()) { if (nowOpen) navCloseOthers(wrap, '.nav-parent', 'subs-closed') } else navSave(`sub:${key}`, nowOpen)
    } }, h('span', { class: 'caret', 'aria-hidden': 'true', text: '▾' }))
    wrap.append(h('div', { class: 'nav-row' }, item(key, href, ic, text), toggle), h('div', { class: 'nav-subs' }, ...subs))
    return wrap
  }
  const sub = (key, href, text) => item(key, href, '', text, true)
  const showSettings = anySettings()
  const groups = [
    // Always at the top, outside any group.
    ['home', '', [item('overview', '#/', 'home', 'Overview')]],
    ['work', 'Work', [
      // One link: folders and labels are picked from the list's title (Inbox ▾), and the everyday views are buttons above the list.
      anyInbox ? item('inbox', '#/inbox', 'inbox', 'Inbox') : null,
      item('tasks', '#/tasks', 'check', 'Tasks'),
      // People and their companies: one link; the Contacts page opens Companies.
      can('contacts.view') ? item('contacts', '#/contacts', 'users', 'Contacts') : null]],
    ['recruit', 'Recruitment', [
      seesRecruit() ? item('recruit', '#/recruit', 'chart', 'Pipeline') : null,
      can('jobs.view') || can('jobs.manage') || can('jobs.publish') ? item('jobs', '#/jobs', 'briefcase', 'Vacancies') : null,
      can('inbox.cv') ? item('talent', '#/talent', 'users', 'Candidates') : null,
      can('inbox.cv') ? item('screening', '#/screening', 'filter', 'Screening') : null,
      seesRecruit() ? item('interviews', '#/interviews', 'chat', 'Interviews') : null,
      can('recruit.offers') || can('jobs.publish') ? item('offers', '#/offers', 'mail', 'Offers') : null,
      can('inbox.cv') ? item('pool', '#/pool', 'shield', 'Talent pool') : null,
    ]],
    ['website', 'Website', [
      can('website.edit') || can('website.publish') ? item('website', '#/website', 'globe', 'Pages and content') : null,
      can('media.manage') ? item('media', '#/media', 'image', 'Images') : null,
      can('website.edit') || can('website.publish') || can('website.developer') ? item('archive', '#/archive', 'file', 'Archive') : null,
      can('website.publish') || can('website.connection') ? item('publishing', '#/publishing', 'rocket', 'Publishing') : null]],
    // Numbers and history. Analytics, recruitment reports and exports are tabs of one page (the strip at its top);
    // security events are a switch on the activity log.
    ['insights', 'Reports', [
      AN_TABS().length ? item('analytics', AN_TABS()[0][2], 'chart', 'Reports & analytics') : null,
      can('activity.view') ? item('activity', '#/activity', 'activity', 'Activity log')
        : can('audit.security') ? item('activity', '#/security', 'shield', 'Security events') : null]],
    ['admin', 'Admin', [
      // The employer and job seeker sides of the portal: who has an account, what they see, plans.
      state.user?.role === 'admin' ? parent('portals', '#/portal-accounts', 'globe', 'Portals', [
        sub('portal-accounts', '#/portal-accounts', 'Accounts'),
        sub('settings-portals', '#/settings/portals', 'Portal settings'),
        sub('plans', '#/plans', 'Employer plans'),
        sub('demo', '#/demo', 'Demo accounts')], false) : null,
      can('users.manage') || can('roles.manage') ? parent('users', can('users.manage') ? '#/users' : '#/roles', 'users', 'Team', [
        can('users.manage') ? sub('users-list', '#/users', 'Users') : null,
        can('roles.manage') ? sub('roles', '#/roles', 'Roles and access') : null], false) : null,
      can('billing.manage') ? item('billing', '#/billing', 'card', 'Billing') : null,
      state.user?.role === 'admin' ? item('system', '#/system', 'wrench', 'System') : null,
      // One link: the Settings page lists every group, and each group has its tabs.
      showSettings ? item('settings', '#/settings', 'gear', 'Settings') : null]],
  ]
  return groups.map(([key, label, items]) => [key, label, items.filter(Boolean)])
}
/** The portal's changes on top of the built-in menu: moved, reordered, renamed and hidden items and groups.
 *  With keepHidden, hidden items stay in (for the settings editor). */
function navArrange(model, cfg, keepHidden = false) {
  const groups = model.map(([k, l, items]) => [k, l, [...items]])
  const byKey = Object.fromEntries(groups.map((g) => [g[0], g]))
  const built = {}
  groups.forEach(([gk, , items], gi) => items.forEach((el, i) => { built[navKeyOf(el)] = gi * 100 + i }))
  for (const g of groups) {
    g[2] = g[2].filter((el) => {
      const to = cfg.items[navKeyOf(el)]?.group
      if (to && to !== g[0] && byKey[to]) { byKey[to][2].push(el); return false }
      return true
    })
  }
  const pos = (list, k, fallback) => { const i = list.indexOf(k); return i < 0 ? 10000 + fallback : i }
  const hidden = (k) => cfg.items[k]?.hidden && !NAV_KEEP.has(k)
  for (const g of groups) {
    if (!keepHidden) g[2] = g[2].filter((el) => !hidden(navKeyOf(el)))
    g[2].sort((a, b) => pos(cfg.order, navKeyOf(a), built[navKeyOf(a)]) - pos(cfg.order, navKeyOf(b), built[navKeyOf(b)]))
    if (cfg.groups[g[0]]?.label && g[1]) g[1] = cfg.groups[g[0]].label
    for (const el of g[2]) {
      for (const a of el.querySelectorAll('.nav-subs [data-nav]')) if (!keepHidden && hidden(a.dataset.nav)) a.remove()
      for (const a of [el, ...el.querySelectorAll('[data-nav]')]) {
        const t = a.dataset.nav && cfg.items[a.dataset.nav]?.label
        if (t) { const l = a.querySelector('.lbl'); if (l) l.textContent = t; a.title = t }
      }
    }
  }
  const order = groups.map((g, i) => [g, i])
  order.sort((a, b) => pos(cfg.groupOrder, a[0][0], a[1]) - pos(cfg.groupOrder, b[0][0], b[1]))
  return order.map((x) => x[0]).filter((g) => keepHidden || !(cfg.groups[g[0]]?.hidden && g[0] !== 'home'))
}
// ---------- the menu down to icons (collapsed, or a mid-size screen) ----------
// One icon per section instead of every page: a section's pages open in a panel beside the menu,
// so the sections and their order stay as set in Settings → Navigation menu.
const NAV_GROUP_ICON = { work: 'inbox', recruit: 'briefcase', website: 'globe', insights: 'chart', admin: 'gear' }
const navRailMq = matchMedia('(min-width: 761px) and (max-width: 1100px)')
const navPhoneMq = matchMedia('(max-width: 760px)')
/** True when the side menu shows icons only. Kept as the class "rail" on the frame, for the styles. */
function navRail() {
  const shell = document.getElementById('app-shell')
  const on = !!shell && !navPhoneMq.matches && (shell.classList.contains('mini') || navRailMq.matches)
  shell?.classList.toggle('rail', on)
  if (!on) navFlyClose()
  return on
}
function navFlyClose() {
  document.querySelectorAll('.nav-group.fly').forEach((g) => {
    g.classList.remove('fly'); g.querySelector(':scope > .nav-label')?.setAttribute('aria-expanded', 'false')
    const p = g.querySelector(':scope > .nav-items'); if (p) { p.style.background = ''; p.style.left = ''; p.style.top = '' }
  })
}
function navFly(g, btn, label) {
  const wasOpen = g.classList.contains('fly')
  navFlyClose()
  if (wasOpen) return
  const side = g.closest('.side'), panel = g.querySelector(':scope > .nav-items')
  if (!side || !panel) return
  g.classList.add('fly'); btn.setAttribute('aria-expanded', 'true')
  panel.dataset.title = label
  // The panel wears the menu's own colours, so it suits every menu style.
  panel.style.background = getComputedStyle(side).backgroundColor
  panel.style.left = `${Math.round(side.getBoundingClientRect().right + 8)}px`
  const top = btn.getBoundingClientRect().top
  panel.style.top = `${Math.round(Math.max(8, Math.min(top, innerHeight - panel.offsetHeight - 8)))}px`
  panel.querySelector('a.nav')?.focus({ preventScroll: true })
}
navRailMq.addEventListener('change', navRail)
navPhoneMq.addEventListener('change', navRail)
document.addEventListener('click', (e) => { if (!e.target.closest?.('.nav-group.fly')) navFlyClose() })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.querySelector('.nav-group.fly')) { const b = document.querySelector('.nav-group.fly > .nav-label'); navFlyClose(); b?.focus() } })
window.addEventListener('hashchange', navFlyClose)
window.addEventListener('resize', navFlyClose)

function navGroups(item = navItem, cfg = navCfg()) {
  // The admin changed which groups start open: forget this device's own choices once, so the new setting shows.
  if (cfg.groupsReset && localStorage.getItem('crm-nav-groups-at') !== cfg.groupsReset) { localStorage.removeItem(NAV_KEY); localStorage.setItem('crm-nav-groups-at', cfg.groupsReset) }
  const saved = navSaved()
  const mode = general().navGroups
  return navArrange(navModel(item), cfg).map(([key, label, items]) => {
    if (!items.length) return null
    if (!label) return h('div', { class: 'nav-group nav-top', 'data-group': key }, h('div', { class: 'nav-items' }, ...items))
    // Groups that can't fold, or have no heading to click, always stay open.
    const foldable = cfg.foldable && cfg.heads
    // "current": one group open at a time (an accordion); updateNav opens the one holding the page.
    const one = foldable && navOneAtATime()
    const closed = foldable && (one ? true : key in saved ? saved[key] === false : mode === 'closed')
    const g = h('div', { class: `nav-group${closed ? ' closed' : ''}`, 'data-group': key })
    // Shown only when the menu is down to icons: the section's own icon, which opens its pages beside the menu.
    const gIcon = h('span', { class: 'nav-gicon', 'aria-hidden': 'true' }, NAV_GROUP_ICON[key] ? icon(NAV_GROUP_ICON[key]) : items[0]?.querySelector('svg')?.cloneNode(true) ?? '')
    g.append(
      foldable ? h('button', { class: 'nav-label', type: 'button', title: label, 'aria-expanded': String(!closed), onclick: (e) => {
        if (navRail()) { navFly(g, e.currentTarget, label); return }
        const nowOpen = !g.classList.toggle('closed')
        e.currentTarget.setAttribute('aria-expanded', String(nowOpen))
        if (one) { if (nowOpen) navCloseOthers(g, '.nav-group:not(.nav-top)', 'closed') } else navSave(key, nowOpen)
      } }, gIcon, h('span', { text: label }), h('span', { class: 'caret', 'aria-hidden': 'true', text: '▾' }))
        : h('div', { class: 'nav-label' }, h('span', { text: label })),
      h('div', { class: 'nav-items' }, ...items))
    return g
  })
}
/** Redraws the side menu and phone bar in place (after a settings change, or to preview one). */
function refreshNav(cfg = navCfg()) {
  const shell = document.getElementById('app-shell')
  if (!shell) return
  shell.classList.remove(...[...shell.classList].filter((c) => /^nav-(design|style|w|no)-/.test(c)))
  shell.classList.add(...navClasses(cfg))
  shell.querySelector('.nav-list')?.replaceChildren(...navGroups(navItem, cfg).filter(Boolean))
  const road = shell.querySelector('.side-foot [data-nav="roadmap"]')
  if (road) road.hidden = !cfg.roadmap
  const bar = shell.querySelector('.tabbar')
  if (bar) bar.replaceChildren(...phoneTabs(shell.querySelector('.side'), cfg))
  updateNav()
}
/** The phone bar: up to four sections, then Menu, which slides the whole menu in. */
function phoneTabs(side, cfg) {
  const top = (k) => side?.querySelector(`.nav-list a.nav:not(.sub)[data-nav="${k}"]`)
  const keys = (cfg.phone.length ? cfg.phone : NAV_PHONE_DEFAULT).filter(top).slice(0, 4)
  const tabs = keys.map((k) => {
    const a = top(k)
    return h('a', { href: a.getAttribute('href'), 'data-nav': k }, a.querySelector('svg')?.cloneNode(true), h('span', { class: 'tab-lbl', text: a.querySelector('.lbl').textContent }), h('span', { class: 'n', 'data-count': k, hidden: true }))
  })
  return [...tabs, h('button', { class: 'tab-menu', type: 'button', 'aria-label': 'Open the menu', 'aria-expanded': 'false', 'aria-controls': 'side-menu', onclick: () => navDrawer() }, icon('menu'), h('span', { class: 'tab-lbl', text: 'Menu' }))]
}
/** Opens or closes the menu drawer on phones. */
function navDrawer(open) {
  const shell = document.getElementById('app-shell')
  if (!shell) return
  const now = open ?? !shell.classList.contains('nav-open')
  shell.classList.toggle('nav-open', now)
  document.body.classList.toggle('drawer-lock', now)
  shell.querySelector('.tab-menu')?.setAttribute('aria-expanded', String(now))
  if (now) (shell.querySelector('.side [aria-current="page"]') || shell.querySelector('.side .nav'))?.focus({ preventScroll: true })
}
let navDrawerWired = false
function wireNavDrawer() {
  if (navDrawerWired) return
  navDrawerWired = true
  window.addEventListener('hashchange', () => {
    navDrawer(false)
    // A preview from Settings → Navigation menu ends when you leave the page without saving.
    if (state.navPreview && !location.hash.startsWith('#/settings/general')) { state.navPreview = false; refreshNav() }
  })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.getElementById('app-shell')?.classList.contains('nav-open')) { e.stopPropagation(); navDrawer(false); document.querySelector('.tab-menu')?.focus() } }, true)
  window.matchMedia('(min-width: 761px)').addEventListener('change', (m) => { if (m.matches) navDrawer(false) })
}
/** Same fill-in fields as the server: {first_name}, {name}, {ref}, {reply_time}, {company}, {my_name}. */
function fillIn(text, vars = {}) {
  const st = state.settings?.settings || {}
  const map = {
    '{first_name}': (vars.name || '').trim().split(/\s+/)[0] || 'there', '{name}': vars.name || '', '{ref}': vars.ref || '',
    '{reply_time}': st.replyPromise || '', '{company}': st.senderName || '', '{my_name}': vars.me ?? me(),
  }
  return String(text || '').replace(/\{[a-z_]+\}/g, (m) => map[m] ?? m)
}
const tplList = (form) => state.settings?.settings?.templates?.[form] || []
const initials = (name) => (name || '?').replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('') || '?'
const firstName = (name) => (name || '').trim().split(/\s+/)[0] || ''
const label = (form, s) => (STATUS[form] || STATUS.enquiry)[s] || s
async function call(path, options = {}) {
  // Check before you do it: a short box before sending, deleting, publishing and the like (check-first.js).
  const { checked, ...opts } = options
  let sent = null
  try { sent = typeof opts.body === 'string' ? JSON.parse(opts.body) : null } catch { /* not JSON */ }
  const res = await confirmAndSend(opts.method, path, sent, (extra) => fetch(path, {
    ...opts,
    headers: { 'content-type': 'application/json', 'x-crm': '1', ...(opts.headers || {}), ...extra },
    credentials: 'same-origin',
  }), { checked })
  const data = await res.json().catch(() => ({ ok: false, error: `Error ${res.status}` }))
  if (res.status === 401) { renderLogin('Your session ended. Please sign in again.'); throw new Error('signed out') }
  if (res.status === 403 && data.setUpTwoStep) { if (state.user) renderTwoStepGate(state.user); throw new Error('signed out') }
  if (!res.ok || data.ok === false) { const err = new Error(data.error || `Error ${res.status}`); err.data = data; err.status = res.status; throw err }
  return data
}
function toast(text, bad = false, action = null) {
  if (text === CANCELLED) return // the person chose Cancel in the check box: nothing to say
  document.querySelector('.toast')?.remove()
  const t = h('div', { class: `toast${bad ? ' bad' : ''}`, role: 'status' }, bad ? null : icon('check'), text,
    action ? h('button', { class: 'toast-act', type: 'button', onclick: () => { t.remove(); action.run() }, text: action.label }) : null)
  document.body.append(t)
  setTimeout(() => t.remove(), action ? 6000 : 3500)
}
const ago = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  const diff = (Date.now() - d.getTime()) / 1000
  if (diff < 60) return 'now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}d`
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
const agoLong = (iso) => { const a = ago(iso); return /^\d+[mhd]$/.test(a) ? `${a} ago` : a }
const full = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '')
const dayName = (iso) => {
  const d = new Date(iso); const t = new Date()
  const y = new Date(); y.setDate(t.getDate() - 1)
  if (d.toDateString() === t.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
}
const isoDate = (offsetDays) => { const d = new Date(Date.now() + 3 * 3600e3); d.setUTCDate(d.getUTCDate() + offsetDays); return d.toISOString().slice(0, 10) }
const statusTag = (form, s) => h('span', { class: `tag tag-st-${s}`, text: label(form, s) })
const formTag = (form) => h('span', { class: `tag tag-${form}`, text: FORM_SHORT[form] || form })
const fmtSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const greeting = () => { const hr = new Date().getHours(); return hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening' }

// ---------- sign in, reset, invite, first-time setup ----------
/** POST without the "signed out" redirect: for the screens used before signing in. */
async function post(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-crm': '1' }, body: JSON.stringify(body), credentials: 'same-origin' })
  const data = await res.json().catch(() => ({ ok: false, error: `Error ${res.status}` }))
  if (!res.ok || data.ok === false) throw new Error(data.error || `Error ${res.status}`)
  return data
}

/** A password box with a Show / Hide button. */
function pwField(name, text, autocomplete, extra = {}) {
  const input = h('input', { type: 'password', name, required: true, autocomplete, ...extra })
  const toggle = h('button', { type: 'button', class: 'pw-toggle', 'aria-label': `Show ${text.toLowerCase()}`, onclick: () => {
    const show = input.type === 'password'
    input.type = show ? 'text' : 'password'
    toggle.textContent = show ? 'Hide' : 'Show'
    toggle.setAttribute('aria-label', `${show ? 'Hide' : 'Show'} ${text.toLowerCase()}`)
  }, text: 'Show' })
  return h('label', { class: 'field' }, text, h('span', { class: 'pw' }, input, toggle))
}

/** Live checklist under a new password. */
function pwRules(input, confirm) {
  const min = pwMin()
  const rules = [
    ['len', `At least ${min} characters`, (v) => v.length >= min],
    ...(state.pwRules?.mix ? [['mix', 'Letters and a number or symbol', (v) => /[a-z]/i.test(v) && /[^a-z]/i.test(v)]] : []),
    ['match', 'Both passwords match', (v) => !!v && v === confirm.value],
  ]
  const list = h('ul', { class: 'pw-rules', 'aria-live': 'polite' }, ...rules.map(([key, text]) => h('li', { 'data-rule': key, text })))
  const update = () => rules.forEach(([key, , test]) => list.querySelector(`[data-rule=${key}]`).classList.toggle('met', test(input.value)))
  input.addEventListener('input', update); confirm.addEventListener('input', update)
  return list
}

/** The signed-out screens. Starting with { roles: false } leaves out the Job seeker / Employer / Team choice (set-up and password links). */
function authLayout(...formChildren) {
  const opts = formChildren[0] && !(formChildren[0] instanceof Node) && typeof formChildren[0] === 'object' ? formChildren.shift() : {}
  clearInterval(state.timer)
  // Who is signing in: the same three choices as the employer and job seeker sign-in (portal-kit.js).
  // The other two open their own sign-in (see boot.js).
  const roleBtn = (side, ic, text) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(side === 'team'), class: side === 'team' ? 'on' : null,
    onclick: () => { if (side !== 'team') location.assign(`/?as=${side}`) } }, icon(ic), text)
  const roles = h('div', { class: 'roles', role: 'tablist', 'aria-label': 'I am' }, roleBtn('applicant', 'seeker', 'Job seeker'), roleBtn('client', 'briefcase', 'Employer'), roleBtn('team', 'users', 'Team'))
  const form = h('form', { novalidate: false }, opts.roles === false ? null : roles, ...formChildren)
  const tick = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  const point = (t) => { const li = h('li', {}, h('span', { class: 'tick' }), t); li.firstChild.innerHTML = tick; return li }
  app.replaceChildren(h('div', { class: 'login' },
    h('aside', { class: 'login-art' },
      h('img', { class: 'login-logo', src: '/brand/avenyra-logo-light.png', alt: 'Avenyra Global', width: 150, height: 50 }),
      h('div', {},
        h('p', { class: 'login-eyebrow', text: 'Avenyra Portal' }),
        h('h2', { text: 'Hiring and enquiries, in one place.' }),
        h('p', { text: 'One sign-in opens your side of the portal. If you have more than one, you choose where to go.' }),
        h('ul', {}, point('Team: every enquiry and application, answered on time'), point('Employers: your vacancies and candidates'), point('Job seekers: your applications and saved jobs')),
      ),
      h('p', { class: 'fine', style: 'color: rgba(255,255,255,.55)', text: 'New Avenues. Shared Growth.' }),
    ),
    h('main', { class: 'login-main' }, h('div', { class: 'login-inner' }, h('div', { class: 'login-card' }, form),
    ),
  )))
  setTimeout(() => form.querySelector('input')?.focus(), 0)
  return form
}

/** Runs a form's submit with a busy button and the error shown in .error. */
function onSubmit(form, handler) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const err = form.querySelector('.error')
    const btn = form.querySelector('button[type=submit]')
    err.textContent = ''
    btn.disabled = true
    try { await handler(form) } catch (x) { err.textContent = x.message } finally { btn.disabled = false }
  })
}

function renderLogin(message = '') {
  state.user = null
  if (location.hash && !/^#\/?$/.test(location.hash) && !/^#\/(forgot|set-password)/.test(location.hash)) state.after = location.hash
  // One sign-in page for everyone (portal-kit.js signInCard): it signs in the team too, asks which side
  // when the sign-in opens several, and brings the team back to the page asked for (avg-after).
  try {
    if (state.after) sessionStorage.setItem('avg-after', state.after)
    if (message) sessionStorage.setItem('avg-signin-msg', message)
  } catch { /* private mode */ }
  location.replace('/?as=applicant')
}

function renderForgot() {
  const form = authLayout(
    h('h1', { text: 'Reset your password' }),
    h('p', { class: 'sub', text: 'Enter your work email. We’ll send you a link to choose a new password.' }),
    h('label', { class: 'field' }, 'Email', h('input', { type: 'email', name: 'email', required: true, autocomplete: 'username', value: localStorage.getItem('crm-email') || '' })),
    h('p', { class: 'error', role: 'alert' }),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Send reset link' }),
    h('a', { href: '#/', class: 'fine-link', text: '← Back to sign in' }),
  )
  onSubmit(form, async (f) => {
    const res = await post('/api/password/forgot', { email: f.email.value })
    fill(form, form.querySelector('.logo'),
      h('h1', { text: 'Check your email' }),
      h('div', { class: 'notice', role: 'status' }, icon('mail'), h('span', { text: res.message })),
      h('p', { class: 'fine', text: 'No email after a few minutes? Check your spam folder, or ask your admin to send you a new link.' }),
      h('a', { href: '#/', class: 'btn btn-quiet btn-block', text: 'Back to sign in' }),
    )
  })
}

async function renderSetPassword(token) {
  let link
  try { link = await post('/api/password/check', { token }) } catch (x) {
    authLayout({ roles: false },
      h('h1', { text: 'This link no longer works' }),
      h('p', { class: 'sub', text: x.message }),
      h('a', { href: '#/forgot', class: 'btn btn-primary btn-block', text: 'Send me a new link' }),
      h('a', { href: '#/', class: 'fine-link', text: '← Back to sign in' }),
    )
    return
  }
  const invite = link.kind === 'invite'
  if (link.passwordRules) state.pwRules = link.passwordRules
  const pw1 = pwField('password', 'New password', 'new-password', { minlength: pwMin() })
  const pw2 = pwField('confirm', 'Type it again', 'new-password', { minlength: pwMin() })
  const form = authLayout({ roles: false },
    h('h1', { text: invite ? `Welcome, ${firstName(link.name)}` : 'Choose a new password' }),
    h('p', { class: 'sub', text: invite ? `Choose a password for ${link.email}. You’ll use it with this email to sign in.` : `For ${link.email}. Every device signed in to this account will be signed out.` }),
    h('input', { type: 'email', name: 'username', value: link.email, autocomplete: 'username', hidden: true, readonly: true }),
    pw1, pw2,
    pwRules(pw1.querySelector('input'), pw2.querySelector('input')),
    h('p', { class: 'error', role: 'alert' }),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: invite ? 'Set password and sign in' : 'Save new password' }),
  )
  onSubmit(form, async (f) => {
    if (f.password.value !== f.confirm.value) throw new Error('The two passwords don’t match.')
    const res = await post('/api/password/set', { token, password: f.password.value })
    localStorage.setItem('crm-email', link.email)
    history.replaceState(null, '', '#/')
    // Two-step sign-in on: an emailed link never signs in by itself.
    if (res.signIn) { renderLogin('Password saved. Sign in with your new password and the code from your app.'); return }
    signedIn(res.user, invite ? `Welcome to the portal, ${firstName(res.user.name)}` : 'Password changed')
  })
}

function renderSetup() {
  const pw1 = pwField('password', 'Password', 'new-password', { minlength: pwMin() })
  const pw2 = pwField('confirm', 'Type it again', 'new-password', { minlength: pwMin() })
  const form = authLayout({ roles: false },
    h('h1', { text: 'Set up the portal' }),
    h('p', { class: 'sub', text: 'Create the first admin account. You can invite the rest of the team afterwards.' }),
    pwField('setupKey', 'Setup key', 'off'),
    h('p', { class: 'fine', style: 'margin-top: -8px', text: 'The SETUP_KEY secret set when the portal was installed.' }),
    h('label', { class: 'field' }, 'Your name', h('input', { name: 'name', required: true, autocomplete: 'name' })),
    h('label', { class: 'field' }, 'Work email', h('input', { type: 'email', name: 'email', required: true, autocomplete: 'username' })),
    pw1, pw2,
    pwRules(pw1.querySelector('input'), pw2.querySelector('input')),
    h('p', { class: 'error', role: 'alert' }),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Create admin account' }),
  )
  onSubmit(form, async (f) => {
    if (f.password.value !== f.confirm.value) throw new Error('The two passwords don’t match.')
    const res = await post('/api/setup', { setupKey: f.setupKey.value, name: f.name.value, email: f.email.value, password: f.password.value })
    localStorage.setItem('crm-email', f.email.value.trim().toLowerCase())
    signedIn(res.user, 'Your admin account is ready. Invite your team under Users.')
  })
}

// ---------- start and routing ----------
async function start() {
  const auth = location.hash.match(/^#\/set-password\/([a-f0-9]{64})$/)
  if (auth) { renderSetPassword(auth[1]); return }
  let session
  try {
    // boot.js already asked: use its answer once, when it shows someone signed in.
    const first = window.__boot?.['/api/session']; if (window.__boot) delete window.__boot['/api/session']
    session = first?.user ? first : await fetch('/api/session', { credentials: 'same-origin' }).then((r) => r.json())
  } catch { renderLogin('The portal could not be reached. Check your connection and try again.'); return }
  state.provider = session.provider
  if (session.passwordRules) state.pwRules = session.passwordRules
  if (session.user && session.twoStep?.setUpNow) { renderTwoStepGate(session.user); return }
  if (session.user) {
    let msg = ''
    try { msg = sessionStorage.getItem('avg-welcome-msg') || ''; sessionStorage.removeItem('avg-welcome-msg') } catch { /* private mode */ }
    signedIn(session.user, msg || undefined); return
  }
  if (session.setupNeeded) { renderSetup(); return }
  if (/^#\/forgot/.test(location.hash)) renderForgot()
  else renderLogin()
}

async function loadTeam() {
  try { state.team = (await call('/api/team')).team } catch { state.team = [] }
}

// fresh: milliseconds within which a copy loaded a moment ago is good enough (opening a page right after
// sign-in loads the settings once, not twice). Saving always reloads.
async function loadSettings(fresh = 0) {
  if (fresh && state.settings && Date.now() - (state.settingsAt || 0) < fresh) return
  try { state.settings = await call('/api/settings'); state.settingsAt = Date.now() } catch { /* templates simply stay empty */ }
}

async function signedIn(user, message) {
  state.user = user
  document.body.classList.toggle('no-bulk', !(can('inbox.bulk') && can('inbox.edit')))
  await Promise.all([loadSettings(), loadTeam(), can('jobs.view') || can('jobs.manage') || can('inbox.cv') ? loadJobs() : null])
  if (!state.provider) state.provider = (await call('/api/me').catch(() => ({}))).provider
  applyDensity()
  renderFrame()
  if (state.after) { const to = state.after; state.after = null; history.replaceState(null, '', to) }
  else if (/^#\/(forgot|set-password)/.test(location.hash)) history.replaceState(null, '', homeHash())
  else if (!location.hash || location.hash === '#/' || location.hash === '#') history.replaceState(null, '', homeHash())
  await route()
  if (message) toast(message)
  loadNotes()
  if (state.page !== 'inbox') loadMailSummary()
  clearInterval(state.timer)
  state.timer = setInterval(() => { refresh(false); loadNotes(); if (state.page !== 'inbox') loadMailSummary() }, 60000)
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '')
  const [path, query = ''] = raw.split('?')
  const params = new URLSearchParams(query)
  if (/^(AVG|CV)-[A-Z0-9]+$/.test(path)) return { page: 'inbox', ref: path }
  if (path === 'inbox' || path === 'contact' || path === 'cvs') {
    return { page: 'inbox', ref: null, form: path === 'contact' ? 'enquiry' : path === 'cvs' ? 'cv' : '', ...Object.fromEntries(INBOX_FILTERS.map((k) => [k, params.get(k)])) }
  }
  const job = path.match(/^jobs\/(new|\d+)$/)
  if (job) return { page: 'job', id: job[1] }
  if (path === 'jobs') return { page: 'jobs', filter: params.get('filter') || '' }
  if (path === 'recruit') return { page: 'recruit' }
  if (path === 'screening') return { page: 'screening', job: params.get('job') || '', show: params.get('show') || '' }
  const iv = path.match(/^interviews(?:\/(\d+))?$/)
  if (iv) return { page: 'interviews', id: iv[1] || '', when: params.get('when') || '' }
  const offer = path.match(/^offers(?:\/(\d+))?$/)
  if (offer) return { page: 'offers', id: offer[1] || '', status: params.get('status') || '' }
  const cand = path.match(/^candidates\/(\d+)$/)
  if (cand) return { page: 'candidate', id: cand[1] }
  if (path === 'recruit-reports') return { page: path, job: params.get('job') || '' }
  if (path === 'pool' || path === 'reports') return { page: path }
  const an = path.match(/^analytics(?:\/(website|enquiries|team))?$/)
  if (an) return { page: 'analytics', tab: an[1] || 'overview' }
  if (path === 'security') return { page: 'activity', security: true }
  const person0 = path.match(/^users\/(\d+)$/)
  if (person0) return { page: 'user', id: person0[1] }
  const settingsGroup = path.match(/^settings\/([a-z]+)(?:\/([a-z-]+))?$/)
  if (settingsGroup) {
    // #/settings/<group>[/<part>]; old group names, and a part asked for under the wrong group, find their place.
    const part = settingsGroup[2] && settingsGroupOf(settingsGroup[2]) ? settingsGroup[2] : ''
    const group = part ? settingsGroupOf(part) : SETTINGS_OLD[settingsGroup[1]] || settingsGroup[1]
    if (part) state.sub = { ...(state.sub || {}), [`settings-${group}`]: part }
    return { page: 'settings', group }
  }
  if (path === 'settings') return { page: 'settings', group: null }
  if (path === 'tasks') return { page: 'tasks', kind: params.get('kind') || '' }
  if (path === 'portal-accounts') return { page: 'portal-accounts', kind: params.get('kind') === 'client' ? 'client' : 'applicant', q: params.get('q') || '', status: params.get('status') || '', offset: Number(params.get('offset')) || 0 }
  if (['users', 'roles', 'account', 'roadmap', 'jobs', 'analytics', 'website', 'media', 'publishing', 'archive', 'contacts', 'companies', 'activity', 'talent', 'setup', 'demo', 'plans', 'portal-pages', 'system', 'billing'].includes(path)) return { page: path }
  if (path === 'website/archive') return { page: 'archive' }
  const doc = path.match(/^website\/([\w.]+)$/)
  if (doc) return { page: 'doc', key: doc[1] }
  const person = path.match(/^contacts\/(\d+)$/)
  if (person) return { page: 'contact', id: person[1] }
  const org = path.match(/^companies\/(\d+)$/)
  if (org) return { page: 'company', id: org[1] }
  return { page: 'overview' }
}

async function route() {
  if (!document.getElementById('content')) return
  const r = parseHash()
  const pageChanged = r.page !== state.page
  state.page = r.page
  state.anTab = r.tab || state.anTab
  state.actSecurity = !!r.security
  state.selectedRefs = state.selectedRefs || new Set()
  if (r.page === 'inbox' && 'form' in r) {
    state.form = r.form
    for (const k of INBOX_FILTERS) state[k] = r[k] || ''
    // A mail folder or label shows everything in it; the workflow opens on the person's chosen view.
    state.view = r.view || (r.box || r.label ? 'all' : state.user?.prefs?.inboxView || 'open')
    if (r.box && r.label) state.label = ''
    // Filters that belong to one form only.
    if (r.form !== 'cv') { state.job = ''; state.stage = '' }
    if (!r.form) state.type = ''
    state.selectedRefs.clear()
  }
  state.selected = r.ref ?? null
  // Opened from a link (an email, the Overview): if it belongs to another form, show all submissions.
  const refForm = r.ref ? (r.ref.startsWith('CV-') ? 'cv' : 'enquiry') : null
  if (refForm && state.form && state.form !== refForm) { state.form = ''; state.type = ''; state.job = ''; state.stage = '' }
  state.docKey = r.key ?? null
  state.leaveGuard = null
  window.onbeforeunload = null
  updateNav()
  closeMenus()
  if (r.page === 'overview') {
    await loadOverview(); return
  }
  if (r.page === 'roles') { await renderRoles(); return }
  if (r.page === 'user') { await renderUser(r.id); return }
  if (r.page === 'website') { await renderWebsite(); return }
  if (r.page === 'doc') { await renderDocEditor(r.key); return }
  if (r.page === 'media') { await renderMedia(); return }
  if (r.page === 'archive') { await renderArchive(); return }
  if (r.page === 'publishing') { await renderPublishing(); return }
  if (r.page === 'contacts') { await renderContacts(); return }
  if (r.page === 'contact') { await renderContact(r.id); return }
  if (r.page === 'companies') { await renderCompanies(); return }
  if (r.page === 'demo') { await renderDemo(); return }
  if (r.page === 'plans') { await renderPlans(); return }
  if (r.page === 'portal-accounts') { await renderPortalAccounts(r); return }
  // Portal pages live in Settings → Portals now; old links land there.
  if (r.page === 'portal-pages') { state.sub = { ...(state.sub || {}), 'settings-portals': 'pages' }; location.replace('#/settings/portals'); return }
  if (r.page === 'company') { await renderCompany(r.id); return }
  if (r.page === 'activity') { await renderActivity({ security: !!r.security }); return }
  if (r.page === 'reports') { await renderReports(); return }
  if (r.page === 'users') { await renderUsers(); return }
  if (r.page === 'account') { await renderAccount(); return }
  if (r.page === 'settings') {
    if (!r.group) { state.settingsTab = null; updateNav(); await renderSettingsHome(); return }
    state.settingsTab = r.group; updateNav(); await renderSettings(); return
  }
  if (r.page === 'tasks') { state.taskKind = r.kind; updateNav(); await renderTasks(); return }
  if (r.page === 'talent') { await renderTalent('talent'); return }
  if (r.page === 'pool') { await renderTalent('pool'); return }
  if (r.page === 'recruit') { await renderRecruitOverview(); return }
  if (r.page === 'screening') { await renderScreening({ job: r.job, show: r.show }); return }
  if (r.page === 'interviews') { await renderInterviews({ id: r.id, when: r.when }); return }
  if (r.page === 'offers') { await renderOffers({ id: r.id, status: r.status }); return }
  if (r.page === 'candidate') { await renderCandidate(r.id); return }
  if (r.page === 'recruit-reports') { if (r.job) { state.rr = { from: isoDate(-365), to: isoDate(0), department: '', job: r.job, recruiter: '' }; history.replaceState(null, '', '#/recruit-reports') } await renderRecruitReports(); return }
  if (r.page === 'setup') { await renderSetupGuide(); return }
  if (r.page === 'roadmap') { renderRoadmap(); return }
  if (r.page === 'system') { await renderSystem(); return }
  if (r.page === 'billing') { await renderBilling(); return }
  if (r.page === 'jobs') { if (r.filter) state.jobFilter = r.filter; await renderJobs(); return }
  if (r.page === 'job') { await renderJobEditor(r.id); return }
  if (r.page === 'analytics') { await renderAnalytics(r.tab); return }
  if (pageChanged || !document.getElementById('rows')) renderInbox()
  document.getElementById('inbox')?.classList.toggle('has-detail', !!state.selected)
  await refresh()
  if (state.selected) { await loadDetail(state.selected); window.scrollTo(0, 0); const d = document.getElementById('detail'); if (d) d.scrollTop = 0 }
  else renderDetailEmpty()
}
// Pages with unsaved work set state.leaveGuard; leaving by any link asks first.
let lastHash = location.hash
window.addEventListener('hashchange', () => {
  if (state.leaveGuard && !state.leaveGuard()) { history.replaceState(null, '', lastHash || '#/'); return }
  lastHash = location.hash
  const auth = location.hash.match(/^#\/set-password\/([a-f0-9]{64})$/)
  if (auth) { renderSetPassword(auth[1]); return }
  if (state.user) { if (!document.getElementById('content')) renderFrame(); route(); return }
  if (/^#\/forgot/.test(location.hash)) renderForgot()
  else start()
})
const inboxHash = (form = state.form) => (form === 'enquiry' ? '#/contact' : form === 'cv' ? '#/cvs' : '#/inbox')

// ---------- frame: side menu, top bar, phone tabs ----------
const PAGE_TITLES = { overview: 'Overview', users: 'Users', user: 'Users', roles: 'Roles and access', account: 'My account', settings: 'Settings', roadmap: 'Coming next', system: 'System', billing: 'Billing', jobs: 'Vacancies', job: 'Vacancies', analytics: 'Analytics', tasks: 'Tasks', talent: 'Candidates', setup: 'Setup guide',
  recruit: 'Recruitment overview', screening: 'Screening and shortlisting', interviews: 'Interviews and assessments', offers: 'Offers and selection', pool: 'Talent pool', candidate: 'Candidates', 'recruit-reports': 'Recruitment analytics', reports: 'Reports and exports',
  website: 'Website', doc: 'Website', media: 'Images', publishing: 'Publishing', archive: 'Archive', contacts: 'Contacts', contact: 'Contacts', companies: 'Companies', company: 'Companies', demo: 'Demo accounts and portal access', plans: 'Employer plans', 'portal-accounts': 'Portal accounts', 'portal-pages': 'Portal pages', activity: 'Activity log' }
const NAV_PARENT = { user: 'users', job: 'jobs', doc: 'website', contact: 'contacts', company: 'contacts', candidate: 'talent' }

function closeMenus() { document.querySelectorAll('.menu-pop').forEach((m) => { m.hidden = true }); document.querySelectorAll('[aria-expanded="true"].menu-btn').forEach((b) => b.setAttribute('aria-expanded', 'false')) }
document.addEventListener('click', (e) => { if (!e.target.closest?.('.menu-wrap')) closeMenus() })
// Ctrl + K (or ⌘ K) opens search from anywhere.
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { const s = document.querySelector('.search input'); if (s) { e.preventDefault(); s.focus(); s.select() } } })
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeMenus()
  // "/" jumps to search, as in many web apps, unless you are already typing.
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) {
    const s = document.querySelector('.search input'); if (s) { e.preventDefault(); s.focus() }
  }
})

function renderFrame() {
  const roleLabel = state.user?.roleName || 'Staff'
  const anyInbox = can('inbox.contact') || can('inbox.cv')
  const anySite = can('website.edit') || can('website.publish') || can('media.manage') || can('website.connection')
  const anyAdmin = can('users.manage') || can('roles.manage') || can('settings.manage')
  const cfg = navCfg()
  const navPref = localStorage.getItem('crm-nav')
  const collapsed = navPref ? navPref === 'mini' : cfg.startMini
  const item = navItem
  wireNavDrawer()
  state.navPreview = false
  const menuBtn = h('button', { class: 'menu-btn me-chip', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (e) => {
    e.stopPropagation()
    const pop = e.currentTarget.nextElementSibling
    const open = pop.hidden
    closeMenus()
    pop.hidden = !open
    e.currentTarget.setAttribute('aria-expanded', String(open))
    if (open) pop.querySelector('a, button')?.focus()
  } }, h('span', { class: 'avatar xs', text: initials(me()) }), h('span', { class: 'me-name', text: firstName(me()) }), h('span', { class: 'caret', 'aria-hidden': 'true', text: '▾' }))
  const switchSlot = h('div', { class: 'menu-switch' })
  const menu = h('div', { class: 'menu-pop', role: 'menu', hidden: true },
    h('div', { class: 'menu-head' }, h('b', { text: me() }), h('span', { text: `${state.user.email} · ${roleLabel}` })),
    h('a', { role: 'menuitem', href: '#/account' }, icon('users'), 'My account'),
    can('settings.manage') ? h('a', { role: 'menuitem', href: '#/settings' }, icon('gear'), 'Settings') : null,
    h('a', { role: 'menuitem', href: '#/roadmap' }, icon('rocket'), 'Coming next'),
    switchSlot,
    h('hr'),
    h('button', { role: 'menuitem', type: 'button', onclick: signOut }, icon('logout'), 'Sign out'),
  )
  // Also signed in as an employer or job seeker in this browser: one click to that profile.
  // boot.js already knows (asked when the page opened).
  ;(window.__boot?.['/api/p/me'] ? Promise.resolve(window.__boot['/api/p/me']) : fetch('/api/p/me', { credentials: 'same-origin', headers: { 'x-portal': '1' } }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))).then((p) => {
    const sides = [p?.kind, p?.dual && p.other && !p.other.paused ? (p.kind === 'client' ? 'applicant' : 'client') : null].filter((k) => k === 'client' || k === 'applicant')
    switchSlot.replaceChildren(...sides.map((k) => h('a', { role: 'menuitem', href: `/?as=${k}` }, icon(k === 'client' ? 'briefcase' : 'users'), k === 'client' ? 'Open your employer profile' : 'Open your job seeker profile')))
  })

  // Search everything: people, submissions, vacancies, tasks and pages.
  const searchInput = h('input', { type: 'search', placeholder: 'Search everything…', autocomplete: 'off', 'aria-label': 'Search everything', 'aria-controls': 'search-pop' })
  const searchPop = h('div', { class: 'search-pop', id: 'search-pop', role: 'listbox', hidden: true })
  const searchBox = h('div', { class: 'search-wrap' }, h('label', { class: 'search' }, icon('search'), searchInput, h('kbd', { 'aria-hidden': 'true', text: '/' })), searchPop)
  globalSearch(searchInput, searchPop)
  const popBtn = (cls, label, content, onOpen) => h('button', { class: `menu-btn ${cls}`, type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false', title: label, 'aria-label': label, onclick: (e) => {
    e.stopPropagation()
    const pop = e.currentTarget.nextElementSibling
    const open = pop.hidden
    closeMenus()
    pop.hidden = !open
    e.currentTarget.setAttribute('aria-expanded', String(open))
    if (open) onOpen?.()
  } }, ...content)
  const adds = [
    ['New task', () => openTaskModal({ onDone: () => { if (state.page === 'tasks') renderTasks(); if (state.page === 'overview') loadOverview(false) } }), true],
    ['New contact', () => openContactModal(), can('contacts.edit')],
    ['Post a job', () => postJob(), can('jobs.manage')],
  ].filter((x) => x[2])
  const addBtn = adds.length ? popBtn('icon-btn top-ic add-btn', 'Add something new', ['+']) : null
  const addMenu = h('div', { class: 'menu-pop', role: 'menu', hidden: true }, ...adds.map(([t, fn]) => h('button', { role: 'menuitem', type: 'button', onclick: () => { closeMenus(); fn() } }, t)))
  const bellBtn = popBtn('icon-btn top-ic bell', 'Notifications', [icon('inbox'), h('span', { class: 'bell-n', id: 'bell-n', hidden: true })], () => { drawNotes(); loadNotes() })

  const side = h('aside', { class: 'side', id: 'side-menu', 'aria-label': 'Main menu' },
      h('div', { class: 'side-top' },
        h('a', { class: 'logo', href: '#/' }, h('img', { class: 'logo-mark', src: '/brand/avenyra-mark.png', alt: '', width: 28, height: 30 }), h('span', { class: 'logo-text' }, portalName().split(' ')[0], h('small', { text: portalName().split(' ').slice(1).join(' ') || 'Portal' }))),
        h('button', { class: 'collapse', type: 'button', title: collapsed ? 'Expand menu' : 'Collapse menu', 'aria-label': collapsed ? 'Expand menu' : 'Collapse menu', onclick: (e) => {
          const mini = document.getElementById('app-shell').classList.toggle('mini')
          localStorage.setItem('crm-nav', mini ? 'mini' : 'full')
          navRail()
          e.currentTarget.title = mini ? 'Expand menu' : 'Collapse menu'; e.currentTarget.setAttribute('aria-label', e.currentTarget.title)
        } }, icon('sidebar')),
        h('button', { class: 'drawer-close', type: 'button', title: 'Close the menu', 'aria-label': 'Close the menu', onclick: () => { navDrawer(false); document.querySelector('.tab-menu')?.focus() } }, icon('x')),
      ),
      h('nav', { class: 'nav-list' },
        ...navGroups(item, cfg),
      ),
      h('div', { class: 'side-foot' },
        (() => { const r = item('roadmap', '#/roadmap', 'rocket', 'Coming next'); r.hidden = !cfg.roadmap; return r })(),
        h('a', { class: 'who-link', href: '#/account', 'data-nav': 'account', title: 'My account' },
          h('span', { class: 'avatar sm', text: initials(me()) }),
          h('div', {}, h('b', { text: me() }), h('span', { text: roleLabel }))),
      ),
    )
  // Swipe the drawer to the left to close it.
  let touchX = null
  side.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX }, { passive: true })
  side.addEventListener('touchend', (e) => { if (touchX != null && e.changedTouches[0].clientX - touchX < -60) navDrawer(false); touchX = null }, { passive: true })
  app.replaceChildren(h('div', { class: ['app', collapsed ? 'mini' : '', ...navClasses(cfg)].filter(Boolean).join(' '), id: 'app-shell' },
    side,
    h('div', { class: 'nav-scrim', 'aria-hidden': 'true', onclick: () => navDrawer(false) }),
    h('div', { class: 'main' },
      h('header', { class: 'topbar' },
        h('div', { class: 'crumb' }, h('span', { class: 'crumb-root', text: 'Portal' }), h('span', { class: 'crumb-sep', 'aria-hidden': 'true', text: '/' }), h('h1', { id: 'title', text: 'Overview' })),
        state.provider === 'log' ? h('span', { class: 'pill-test', title: 'MAIL_PROVIDER = log: emails are saved here but not sent', text: 'Test mode' }) : null,
        searchBox,
        h('div', { class: 'top-tools' },
          addBtn ? h('div', { class: 'menu-wrap' }, addBtn, addMenu) : null,
          h('button', { class: 'icon-btn top-ic', type: 'button', title: 'Help for this page', 'aria-label': 'Help for this page', onclick: (e) => showHelp(e.currentTarget) }, '?'),
          h('div', { class: 'menu-wrap' }, bellBtn, h('div', { class: 'menu-pop bell-pop', id: 'bell-pop', role: 'dialog', 'aria-label': 'Notifications', hidden: true }))),
        h('div', { class: 'menu-wrap' }, menuBtn, menu),
      ),
      h('main', { class: 'content', id: 'content' }),
    ),
    h('nav', { class: 'tabbar', 'aria-label': 'Sections' }, ...phoneTabs(side, cfg)),
  ))
}

async function signOut() {
  await post('/api/logout', {}).catch(() => {})
  clearInterval(state.timer)
  history.replaceState(null, '', '#/')
  renderLogin()
}

// ---------- shared: minimal settings layout ----------
/** One settings row: title and help on the left, the controls on the right. */
const sect = (title, help, ...body) => h('section', { class: 'sect' },
  h('div', { class: 'sect-h' }, h('h3', { text: title }), help ? h('p', { class: 'fine', text: help }) : null),
  h('div', { class: 'sect-b' }, ...body))
const fieldBox = (lbl, el, hint) => h('label', { class: 'field' }, lbl, el, hint ? h('span', { class: 'fine', text: hint }) : null)
const emptyCard = (text) => (/^You don’t have access to |needs the “[^”]+” permission/.test(text) ? noAccessCard(text) : h('div', { class: 'card empty' }, h('span', { text })))
/** A page this person may not open: says so, names who can give access, and offers a way back. */
function noAccessCard(text) {
  const what = String(text).replace(/\s*Ask an admin\.?$/, '')
  const admins = (state.team || []).filter((t) => t.role === 'admin' && t.name !== me())
  const card = h('div', { class: 'card empty no-access' },
    h('b', { text: what }),
    h('p', { class: 'fine' }, ...(admins.length
      ? ['To get access, ask ', ...admins.slice(0, 3).flatMap((a, i, l) => [i ? (i === l.length - 1 ? ' or ' : ', ') : '', h('a', { href: `mailto:${a.email}`, text: a.name })]), admins.length > 3 ? ' or another admin' : '', '. They can change what your role allows under Users → Roles and access.']
      : ['To get access, ask an admin. They can change what your role allows under Users → Roles and access.'])),
    h('div', { class: 'btn-row' },
      history.length > 1 ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => history.back() }, icon('back'), 'Go back') : null,
      h('a', { class: 'btn btn-quiet btn-small', href: '#/' }, 'Go to Overview')))
  // The team list loads in the background; name the admins once it is here.
  if (!state.team) loadTeam().then(() => { if (card.isConnected && (state.team || []).some((t) => t.role === 'admin')) card.replaceWith(noAccessCard(text)) })
  return card
}
// ---------- templates: one editor for every email and letter text in Settings ----------

/** Sample details for previews: what a real email would be filled in with. */
function tplSample(draft) {
  const me = state.user?.name || 'Sam'
  return {
    '{first_name}': 'Amina', '{name}': 'Amina Hassan', '{job}': 'Customer Success Lead', '{position}': 'Customer Success Lead', '{department}': 'Customer Success',
    '{company}': draft?.senderName || 'Avenyra Global', '{my_name}': me, '{signer}': me, '{ref}': 'CV-1043', '{reply_time}': draft?.replyPromise || 'within one working day',
    '{round}': 'first interview', '{date}': 'Tuesday 16 December', '{time}': '10:00', '{place}': 'Avenyra Global, Westlands, Nairobi',
    '{expiry_date}': '23 December 2026', '{respond_by}': '23 December 2026', '{salary}': 'KES 150,000 a month', '{start_date}': '5 January 2027',
    '{status_link}': `${location.origin}/my-application#…`, '{candidate}': 'Amina Hassan',
  }
}
const tplFill = (text, sample) => String(text || '').replace(/\{[a-z_]+\}/g, (m) => sample[m] ?? m)
/** Each fill-in in plain words: the buttons show these, and insert the {code} the portal fills in. */
const FILL_HELP = {
  '{first_name}': 'First name', '{name}': 'Full name', '{email}': 'Their email', '{phone}': 'Their phone', '{job}': 'Vacancy', '{position}': 'Position', '{department}': 'Department',
  '{company}': 'Company name', '{my_name}': 'Your name', '{signer}': 'Who signs', '{ref}': 'Reference', '{reply_time}': 'Reply time',
  '{round}': 'Interview round', '{date}': 'Date', '{time}': 'Time', '{place}': 'Place or video link', '{expiry_date}': 'Offer ends',
  '{salary}': 'Salary', '{start_date}': 'Start date', '{status_link}': 'Their application page', '{respond_by}': 'Answer by', '{subject}': 'Their subject', '{message}': 'Their message',
}
const fillLabel = (p) => FILL_HELP[p] || p.replace(/[{}]/g, '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

/**
 * Every template list in Settings looks and works the same:
 *  - the list on the left, grouped if items have a group, with On/Off (or Set/Empty) for each;
 *  - on the right, the template: its name (editable for your own templates), an on/off switch where
 *    it can be switched off, the subject when it has one, the text, the fill-ins as buttons, and
 *    Edit / Preview, where the preview is the finished email with sample details.
 * cfg: { label, items: () => [item], adds?: [{ label, onAdd() -> new key }], sample, from, signature }
 * item: { key, label, group?, subject?: [get, set], body: [get, set], on?: [get, set], fields: [], hint?, extra?,
 *         sign?: bool (the company signature goes below), letter?: bool, restore?(), name?: set, remove?(), move?(dir) -> new key,
 *         section?: a fold in the list, sub?: bool (a version of the item above it), addVersion?() -> new key }
 */
function templateStudio(cfg) {
  let cur = cfg.start || null
  let mode = 'edit'
  let openG = null // the section shown in the list; the others fold away (null: the one with the chosen template)
  const list = h('div', { class: 'ts-list', role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': cfg.label })
  const pane = h('div', { class: 'ts-pane' })
  const root = h('div', { class: 'ts' }, list, pane)
  const status = (x) => (x.on ? (x.on[0]() ? 'On' : 'Off') : String(x.body[0]() || '').trim() ? 'Set' : 'Empty')
  const drawList = (items) => {
    let group = null
    const kids = []
    const sections = [...new Set(items.map((x) => x.section).filter(Boolean))]
    const shown = openG ?? items.find((x) => x.key === cur)?.section
    for (const sec of sections.length ? sections : [null]) {
      const mine = items.filter((x) => (sec ? x.section === sec : true))
      if (sec) {
        const open = sec === shown
        kids.push(h('button', { type: 'button', class: 'ts-sec', 'aria-expanded': String(open), onclick: () => { openG = open ? '' : sec; drawList(cfg.items()) } },
          h('span', { text: sec }), h('span', { class: 'ts-count', text: String(mine.length) })))
        if (!open) continue
      }
      for (const x of mine) {
      if (x.group && x.group !== group) { group = x.group; kids.push(h('p', { class: 'ts-group', role: 'presentation', text: group })) }
      const st = status(x)
      kids.push(h('button', { type: 'button', role: 'tab', class: `ts-item${x.sub ? ' ts-sub' : ''}`, 'aria-selected': String(x.key === cur), onclick: () => { cur = x.key; openG = null; draw() } },
        h('span', { class: 'ts-name', text: x.label || 'Untitled' }), h('span', { class: `ts-st st-${st.toLowerCase()}`, text: st })))
      }
      for (const a of (cfg.adds || []).filter((y) => !sec || y.section === sec)) kids.push(h('button', { type: 'button', class: 'ts-add', onclick: () => { const k = a.onAdd(); if (k) { cur = k; mode = 'edit'; openG = null; draw() } }, text: a.label }))
    }
    fill(list, ...kids)
  }
  const draw = () => {
    const items = cfg.items()
    if (!items.some((x) => x.key === cur)) cur = items[0]?.key ?? null
    root.classList.toggle('single', items.length === 1 && !(cfg.adds || []).length)
    drawList(items)
    const x = items.find((y) => y.key === cur)
    if (!x) { fill(pane, h('p', { class: 'fine', text: 'Nothing here yet.' })); return }
    const redrawList = () => drawList(cfg.items())
    let lastField = null
    const subj = x.subject ? h('input', { value: x.subject[0]() || '', 'aria-label': 'Subject', onfocus: (e) => { lastField = e.target }, oninput: (e) => { x.subject[1](e.target.value) } }) : null
    const body = h('textarea', { class: x.letter ? 'letter' : null, placeholder: 'Dear {first_name},\n\n…', rows: x.letter ? 16 : 11, 'aria-label': `${x.label}: text`, onfocus: (e) => { lastField = e.target },
      oninput: (e) => { x.body[1](e.target.value); redrawList() } }, x.body[0]() || '')
    const insert = (p) => {
      const el = lastField || body
      const [a, b] = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length]
      el.value = el.value.slice(0, a) + p + el.value.slice(b)
      el.dispatchEvent(new Event('input')); el.focus(); el.setSelectionRange(a + p.length, a + p.length)
    }
    const seg = h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'Show' },
      ...[['edit', 'Edit'], ['preview', 'Preview']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(mode === k), onclick: () => { mode = k; draw() } }, t)))
    const head = h('div', { class: 'ts-head' },
      x.name ? h('input', { class: 'ts-title-in', value: x.label, maxlength: 60, 'aria-label': 'Template name', oninput: (e) => { x.name(e.target.value); x.label = e.target.value; redrawList() } })
        : h('b', { class: 'ts-title', text: x.label }),
      x.on ? h('label', { class: 'ts-on' }, h('input', { type: 'checkbox', role: 'switch', checked: x.on[0]() ? true : null, onchange: (e) => { x.on[1](e.target.checked); redrawList() } }), h('span', { text: 'Offer this email' })) : null,
      seg)
    if (mode === 'preview') {
      const s = cfg.sample()
      const text = [tplFill(x.body[0](), s).trim(), x.extra ? tplFill(x.extra, s) : '', x.sign && cfg.signature?.() ? tplFill(cfg.signature(), s) : ''].filter(Boolean).join('\n\n')
      fill(pane, head, h('div', { class: `ts-preview${x.letter ? ' letter' : ''}` },
        x.letter ? null : h('div', { class: 'ts-meta' },
          h('span', {}, h('small', { text: 'From' }), cfg.from?.() || ''), h('span', {}, h('small', { text: 'To' }), 'Amina Hassan <amina@example.com>'),
          x.subject ? h('b', { text: tplFill(x.subject[0](), s) }) : null),
        h('div', { class: 'ts-text', text }),
        h('p', { class: 'fine', text: 'Sample details. Real emails use the person’s own.' })))
      return
    }
    fill(pane, head,
      subj ? h('label', { class: 'field' }, 'Subject', subj) : null,
      body,
      (x.fields || []).length ? h('div', { class: 'ts-fields' }, h('span', { class: 'fine', text: 'Add to the text:' }),
        ...x.fields.map((p) => h('button', { type: 'button', title: `Puts ${p} where the cursor is. Each email gets the person’s own.`, onclick: () => insert(p) }, '+ ', fillLabel(p)))) : null,
      x.hint ? h('p', { class: 'fine', text: x.hint }) : null,
      x.restore || x.remove || x.move || x.addVersion ? h('div', { class: 'ts-acts' },
        x.addVersion ? h('button', { type: 'button', class: 'link-btn', text: '+ Another version of this email', onclick: () => { const k = x.addVersion(); if (k) { cur = k; mode = 'edit'; draw() } } }) : null,
        x.restore ? h('button', { type: 'button', class: 'link-btn', text: 'Restore the default wording', onclick: () => { x.restore(); draw() } }) : null,
        x.move ? h('button', { type: 'button', class: 'link-btn', text: 'Move up', onclick: () => { cur = x.move(-1) ?? cur; draw() } }) : null,
        x.move ? h('button', { type: 'button', class: 'link-btn', text: 'Move down', onclick: () => { cur = x.move(1) ?? cur; draw() } }) : null,
        x.remove ? h('button', { type: 'button', class: 'link-btn danger', text: 'Remove', onclick: () => { x.remove(); cur = null; draw() } }) : null) : null,
      x.below || null)
  }
  draw()
  return root
}

const switchRow = (title, text, checked, onChange, disabled = false) => h('label', { class: 'switch-row' },
  h('span', {}, h('b', { text: title }), text ? h('span', { class: 'fine', text }) : null),
  h('input', { type: 'checkbox', role: 'switch', checked: checked ? true : null, disabled: disabled ? true : null, onchange: (e) => onChange(e.target.checked, e.target) }))
const options = (pairs, value) => pairs.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) ? true : null, text: t }))
/** Runs an action, shows its message, and redraws. */
const act = async (fn, message, redraw) => { try { await fn(); if (message) toast(message); if (redraw) await redraw() } catch (x) { toast(x.message, true) } }
const statusDot = (u) => !u.active ? h('span', { class: 'dot-status off', text: 'Deactivated' })
  : u.invited ? h('span', { class: 'dot-status invited', text: 'Invited' })
    : u.expires_on && u.expires_on < new Date().toISOString().slice(0, 10) ? h('span', { class: 'dot-status off', text: 'Expired' })
      : h('span', { class: 'dot-status', text: 'Active' })
const groupBy = (list, key) => list.reduce((acc, x) => { (acc[x[key]] = acc[x[key]] || []).push(x); return acc }, {})
/** People without full admin rights can only hand out access they have themselves. */
const assignable = (role) => state.user.role === 'admin' || (role.key !== 'admin' && role.permissions.every((p) => can(p)))

/** Where someone lands after signing in: their chosen start page, if they can open it. */
function homeHash() {
  const pick = { overview: ['#/', true], inbox: ['#/inbox', can('inbox.contact') || can('inbox.cv')], contact: ['#/contact', can('inbox.contact')], cvs: ['#/cvs', can('inbox.cv')],
    contacts: ['#/contacts', can('contacts.view')], jobs: ['#/jobs', can('jobs.view') || can('jobs.manage')], website: ['#/website', can('website.edit') || can('website.publish')] }
  const chosen = pick[state.user?.prefs?.home]
  if (chosen?.[1]) return chosen[0]
  return Object.values(pick).find(([, ok]) => ok)?.[0] || '#/account'
}

// ---------- my account ----------
// ---------- two-step sign-in ----------

/** A QR code for the authenticator app, drawn as SVG squares (vendor/qrcode.js does the encoding). */
async function qrSvg(text, size = 184) {
  const { default: qrcode } = await import('/vendor/qrcode.js')
  const q = qrcode(0, 'M'); q.addData(text); q.make()
  const n = q.getModuleCount(), m = 4, total = n + m * 2, NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${total} ${total}`, width: size, height: size, role: 'img', 'aria-label': 'QR code to scan with your authenticator app', 'shape-rendering': 'crispEdges', class: 'qr' })) svg.setAttribute(k, v)
  const bg = document.createElementNS(NS, 'rect'); bg.setAttribute('width', total); bg.setAttribute('height', total); bg.setAttribute('fill', '#fff')
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`
  const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); path.setAttribute('fill', '#000')
  svg.append(bg, path)
  return svg
}

/** Ten recovery codes, shown once, with copy and download. */
function recoveryCodesView(codes, onDone, doneText = 'I’ve saved them') {
  const text = `Avenyra Portal recovery codes for ${state.user?.email || ''}\nEach code works once, in place of the code from your app.\n\n${codes.join('\n')}\n`
  return h('div', { class: 'stack two-step' },
    h('div', { class: 'notice warn', role: 'status' }, icon('shield'), h('span', { text: 'Save these recovery codes somewhere safe, such as a password manager. If you lose your phone, each one signs you in once. They won’t be shown again.' })),
    h('ol', { class: 'recovery-codes' }, ...codes.map((c) => h('li', {}, h('code', { text: c })))),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('Copied') } catch { toast('Copy them by hand: the browser refused.', true) } } }, 'Copy'),
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: 'avenyra-recovery-codes.txt' }); document.body.append(a); a.click(); a.remove() } }, 'Download'),
      h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: onDone, text: doneText })))
}

/** Setting up two-step sign-in: the app, the QR code (or the key typed in), then the first code. */
function twoStepSetup(onDone) {
  const box = h('div', { class: 'stack two-step' })
  const begin = async () => {
    let d
    try { d = await call('/api/me/two-step/start', { method: 'POST', body: '{}' }) } catch (x) { if (x.message !== 'signed out') toast(x.message, true); return }
    const code = h('input', { class: 'code-input', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, placeholder: '123456', 'aria-label': 'The 6-digit code from your app' })
    const err = h('p', { class: 'error', role: 'alert' })
    const confirmBtn = h('button', { class: 'btn btn-primary', type: 'button', text: 'Turn on two-step sign-in' })
    const confirmIt = async () => {
      err.textContent = ''; confirmBtn.disabled = true
      try {
        const r = await call('/api/me/two-step/confirm', { method: 'POST', body: JSON.stringify({ code: code.value }) })
        fill(box, recoveryCodesView(r.recoveryCodes, () => { toast('Two-step sign-in is on'); onDone() }))
      } catch (x) { err.textContent = x.message; code.select() } finally { confirmBtn.disabled = false }
    }
    confirmBtn.addEventListener('click', confirmIt)
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); confirmIt() } })
    const qr = h('div', { class: 'qr-box' })
    fill(box,
      h('ol', { class: 'steps-list' },
        h('li', { text: 'On your phone, open an authenticator app: Google Authenticator, Microsoft Authenticator, 1Password or similar. Any of them works; install one if you have none.' }),
        h('li', {}, 'In the app, add an account and scan this code.', qr,
          h('details', { class: 'fine' }, h('summary', { text: 'Can’t scan it? Type this key instead' }), h('p', {}, h('code', { class: 'secret', text: d.secret })), h('p', { text: 'Choose “time-based” if the app asks.' }))),
        h('li', {}, 'Type the 6-digit code the app shows for Avenyra Portal.', h('div', { class: 'code-row' }, code, confirmBtn), err)))
    qrSvg(d.uri).then((svg) => qr.append(svg)).catch(() => qr.append(h('p', { class: 'fine', text: 'The QR code could not be drawn: type the key below instead.' })))
    code.focus()
  }
  fill(box,
    h('p', { text: 'After your password, you’ll also type a 6-digit code from an app on your phone. Someone who learns your password still can’t get in without your phone.' }),
    h('div', {}, h('button', { class: 'btn btn-primary', type: 'button', onclick: begin, text: 'Set up two-step sign-in' })))
  return box
}

/** Two-step sign-in is required (Settings → Security) and this person hasn't set it up: nothing else until they do. */
function renderTwoStepGate(user) {
  state.user = user
  authLayout({ roles: false },
    h('h1', { text: 'Set up two-step sign-in' }),
    h('p', { class: 'sub', text: `Hello ${firstName(user.name)}. Your portal requires two-step sign-in for your account. It takes about two minutes, with your phone.` }),
    twoStepSetup(() => location.reload()),
    h('button', { class: 'link-btn', type: 'button', onclick: signOut, text: 'Sign out' }))
}

/** My account → Two-step sign-in. */
function twoStepSection(st) {
  const box = h('div', { class: 'stack' })
  const askThen = (label, field, run) => {
    const input = h('input', field)
    const err = h('p', { class: 'error', role: 'alert' })
    const go = async () => { err.textContent = ''; try { await run(input.value) } catch (x) { if (x.message !== 'signed out') err.textContent = x.message } }
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go() } })
    fill(box, h('div', { class: 'stack two-step' }, h('label', { class: 'field' }, label, input), err,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: go, text: 'Continue' }), h('button', { class: 'link-btn', type: 'button', onclick: renderAccount, text: 'Cancel' }))))
    input.focus()
  }
  if (!st.on) fill(box, twoStepSetup(renderAccount))
  else fill(box,
    h('div', { class: 'status-line ok' }, `On since ${full(st.since)}. ${st.recoveryLeft} recovery code${st.recoveryLeft === 1 ? '' : 's'} left.`),
    st.recoveryLeft <= 3 ? h('p', { class: 'fine', text: 'Running low on recovery codes: make new ones, so you can still get in if you lose your phone.' }) : null,
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', text: 'New recovery codes', onclick: () => askThen('The 6-digit code from your app', { class: 'code-input', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6 }, async (code) => {
        const r = await call('/api/me/two-step/recovery', { method: 'POST', body: JSON.stringify({ code }) })
        fill(box, recoveryCodesView(r.recoveryCodes, renderAccount, 'Done'))
      }) }),
      st.required ? null : h('button', { class: 'link-btn danger', type: 'button', text: 'Turn off', onclick: () => askThen('Your password, to turn it off', { type: 'password', autocomplete: 'current-password' }, async (password) => {
        await call('/api/me/two-step', { method: 'DELETE', body: JSON.stringify({ password }) })
        toast('Two-step sign-in is off'); renderAccount()
      }) })),
    st.required ? h('p', { class: 'fine', text: 'Required for your account. New phone? Ask an admin to reset it, then set it up again.' }) : null)
  return box
}

async function renderAccount() {
  const box = document.getElementById('content')
  let meData, sess, twoStep
  try { [meData, sess, { twoStep }] = await Promise.all([call('/api/me'), call('/api/me/sessions'), call('/api/me/two-step')]) } catch (e) { if (e.message !== 'signed out') toast(e.message, true); return }
  if (state.page !== 'account') return
  const u = meData.user
  state.user = { ...state.user, ...u }
  const prefs = { ...u.prefs }
  // Settings → People → User defaults can stop people changing their own details.
  const selfEdit = state.settings?.settings?.userDefaults?.selfEdit !== false || state.user.role === 'admin'
  const ro = selfEdit ? null : true

  const profile = h('form', { class: 'stack' },
    h('div', { class: 'grid-form' },
      fieldBox('Name', h('input', { name: 'name', value: u.name, required: true, autocomplete: 'name', maxlength: 80, disabled: ro }), 'Shown on the replies and notes you write.'),
      fieldBox('Email', h('input', { value: u.email, readonly: true, disabled: true }), 'Ask an admin to change it.'),
      fieldBox('Job title', h('input', { name: 'job_title', value: u.job_title, maxlength: 80, placeholder: 'For example: Recruitment lead', disabled: ro })),
      fieldBox('Phone', h('input', { name: 'phone', type: 'tel', value: u.phone, maxlength: 40, disabled: ro }))),
    h('p', { class: 'error', role: 'alert' }),
    selfEdit ? h('div', {}, h('button', { class: 'btn btn-small', type: 'submit', text: 'Save profile' })) : h('p', { class: 'fine', text: 'Your details are managed by an admin.' }))
  onSubmit(profile, async (f) => {
    const r = await call('/api/me', { method: 'PATCH', body: JSON.stringify({ name: f.name.value, job_title: f.job_title.value, phone: f.phone.value }) })
    state.user = { ...state.user, ...r.user }
    renderFrame(); updateNav(); await renderAccount(); toast('Profile saved')
  })

  const savePrefs = async (change) => {
    Object.assign(prefs, change)
    try {
      const r = await call('/api/me', { method: 'PATCH', body: JSON.stringify({ prefs }) })
      state.user = { ...state.user, ...r.user }
      applyDensity()
      toast('Saved')
    } catch (x) { toast(x.message, true) }
  }
  const homes = [['overview', 'Overview', can('analytics.view')], ['inbox', 'Inbox', can('inbox.contact') || can('inbox.cv')], ['contact', 'Contact form', can('inbox.contact')], ['cvs', 'CVs', can('inbox.cv')],
    ['contacts', 'Contacts', can('contacts.view')], ['jobs', 'Jobs', can('jobs.view') || can('jobs.manage')], ['website', 'Website', can('website.edit') || can('website.publish')]].filter((x) => x[2])

  const pw1 = pwField('password', 'New password', 'new-password', { minlength: pwMin() })
  const pw2 = pwField('confirm', 'Type it again', 'new-password', { minlength: pwMin() })
  const pass = h('form', { class: 'stack' },
    h('input', { type: 'email', name: 'username', value: u.email, autocomplete: 'username', hidden: true, readonly: true }),
    pwField('current', 'Current password', 'current-password'),
    h('div', { class: 'grid-form' }, pw1, pw2),
    pwRules(pw1.querySelector('input'), pw2.querySelector('input')),
    h('p', { class: 'error', role: 'alert' }),
    h('div', {}, h('button', { class: 'btn btn-small', type: 'submit', text: 'Change password' })))
  onSubmit(pass, async (f) => {
    if (f.password.value !== f.confirm.value) throw new Error('The two passwords don’t match.')
    await call('/api/me/password', { method: 'POST', body: JSON.stringify({ current: f.current.value, password: f.password.value }) })
    f.reset(); toast('Password changed. Other devices were signed out.'); renderAccount()
  })

  const sessions = sess.sessions
  const devices = h('div', { class: 'stack' },
    h('ul', { class: 'mlist' }, ...sessions.map((s) => h('li', {},
      h('div', { class: 'ml-main' },
        h('b', {}, s.device, s.current ? h('span', { class: 'tag tag-st-won', text: 'This device' }) : null),
        h('span', { class: 'fine', text: `Active ${agoLong(s.last_seen_at)} · signed in ${full(s.created_at)}${s.ip && s.ip !== 'local' ? ` · ${s.ip}` : ''}` })),
      s.current ? null : h('button', { class: 'link-btn danger', type: 'button', onclick: () => act(() => call(`/api/me/sessions/${s.id}`, { method: 'DELETE' }), 'Signed out that device', renderAccount), text: 'Sign out' })))),
    h('div', { class: 'btn-row' },
      sessions.length > 1 ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => act(() => call('/api/me/sessions/others', { method: 'POST', body: '{}' }), 'Signed out of every other device', renderAccount), text: 'Sign out of all other devices' }) : null,
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: signOut }, icon('logout'), 'Sign out here')))

  const cat = groupBy(meData.catalogue || [], 'group')
  const access = h('div', { class: 'access-list' }, ...Object.entries(cat).map(([group, list]) => {
    const have = list.filter((p) => u.permissions.includes(p.key))
    return h('div', { class: 'access-group' },
      h('div', { class: 'ag-h' }, h('b', { text: group }), h('span', { class: 'fine', text: `${have.length} of ${list.length}` })),
      h('ul', {}, ...list.map((p) => h('li', { class: u.permissions.includes(p.key) ? 'yes' : 'no' }, h('span', { class: 'mark', 'aria-hidden': 'true', text: u.permissions.includes(p.key) ? '✓' : '–' }), p.label))))
  }))

  fill(box, h('div', { class: 'settings-page' },
    h('div', { class: 'acct-head' }, h('span', { class: 'avatar lg', text: initials(u.name) }),
      h('div', {}, h('h2', { text: u.name }), h('p', { class: 'muted', text: [u.job_title, u.email, u.roleName].filter(Boolean).join(' · ') }))),
    subTabs('account', [
      ['profile', 'Profile', () => sect('Profile', 'How you appear to the team.', profile)],
      ['prefs', 'Preferences', () => sect('Preferences', 'Only for you. Saved as you change them.',
      h('div', { class: 'grid-form' },
        fieldBox('Start page', h('select', { onchange: (e) => savePrefs({ home: e.target.value }) }, ...options(homes.map(([v, t]) => [v, t]), prefs.home)), 'Opens after you sign in.'),
        fieldBox('Inbox opens on', h('select', { onchange: (e) => savePrefs({ inboxView: e.target.value }) }, ...options(VIEWS, prefs.inboxView))),
        fieldBox('Layout', h('select', { onchange: (e) => savePrefs({ density: e.target.value }) }, ...options([['auto', `Portal default (${general().defaultDensity === 'comfortable' ? 'comfortable' : 'compact'})`], ['compact', 'Compact: more on screen'], ['comfortable', 'Comfortable: more space']], prefs.density))),
        h('div', {})),
      h('div', {},
        switchRow('Email me when something is assigned to me', 'When the assignment rules give you a new submission.', prefs.emailAssigned, (v) => savePrefs({ emailAssigned: v })),
        switchRow('Daily digest', 'The 08:00 summary of what needs a reply, if you are on the alert list.', prefs.emailDigest, (v) => savePrefs({ emailDigest: v }))))],
      ['calendar', 'Calendar', () => sect('Calendar sync', 'Interviews you lead, sit on the panel for, or that are on vacancies you recruit for, in Google Calendar, Outlook or Apple Calendar.',
        calendarSync({ call: (path, body, method) => call(path, method === 'GET' ? {} : { method, body: JSON.stringify(body || {}) }), path: '/api/me/calendar', btn: { primary: 'btn btn-primary btn-small', quiet: 'btn btn-quiet', small: 'btn-small' }, toast, confirm: async (t) => confirm(t) }))],
      ['security', 'Password', () => sect('Password', `At least ${pwMin()} characters${state.pwRules?.mix ? ', with letters and a number or symbol' : ''}. Changing it signs out your other devices.`, pass)],
      ['two-step', 'Two-step sign-in', () => sect('Two-step sign-in', 'A code from your phone after your password, so your password alone can’t open your account.', twoStepSection(twoStep)), twoStep.on ? null : '!'],
      ['devices', 'Devices', () => sect('Devices', `Where you are signed in now. Each sign-in lasts up to ${state.settings?.settings?.security?.sessionHours || 12} hours.`, devices), sessions.length],
      ['access', 'Your access', () => sect('Your access', `Your role is ${u.roleName}. An admin can change what you can do.`, access,
      can('users.manage') || can('roles.manage') || can('settings.manage') ? h('div', { class: 'btn-row' },
        can('users.manage') ? h('a', { class: 'btn btn-quiet btn-small', href: '#/users' }, icon('users'), 'Users') : null,
        can('roles.manage') ? h('a', { class: 'btn btn-quiet btn-small', href: '#/roles' }, icon('shield'), 'Roles') : null,
        can('settings.manage') ? h('a', { class: 'btn btn-quiet btn-small', href: '#/settings' }, icon('gear'), 'Settings') : null) : null)],
    ]),
  ))
}

// ---------- users ----------
function peopleTabs(current) {
  if (!(can('users.manage') && can('roles.manage'))) return null
  return h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Show' },
    ...[['users', 'People', '#/users'], ['roles', 'Roles and access', '#/roles']].map(([k, t, href]) => h('button', { type: 'button', 'aria-pressed': String(current === k), onclick: () => { location.hash = href } }, t)))
}

async function loadRoles() {
  const r = await call('/api/roles')
  state.roles = r.roles
  state.catalogue = r.catalogue.filter((p) => !p.personal)
  state.personalPerms = r.catalogue.filter((p) => p.personal)
  return r
}

async function renderUsers() {
  const box = document.getElementById('content')
  if (!can('users.manage')) { if (can('roles.manage')) { location.hash = '#/roles'; return } fill(box, emptyCard('You don’t have access to user management.')); return }
  let users
  try { [users] = await Promise.all([call('/api/users').then((r) => r.users), loadRoles()]) } catch (e) { if (e.message !== 'signed out') toast(e.message, true); return }
  if (state.page !== 'users') return
  const roleName = Object.fromEntries(state.roles.map((r) => [r.key, r.name]))

  const linkBox = h('div', { class: 'invite-link', hidden: true })
  const showLink = (text, link, delivery) => {
    const input = h('input', { value: link, readonly: true, 'aria-label': 'Link' })
    fill(linkBox,
      h('p', {}, h('b', { text }), delivery === 'logged' ? ' Test mode: the email was not sent, so share this link yourself.' : ' You can also share this link yourself, for example on WhatsApp. It works once.'),
      h('div', { class: 'copy' }, input, h('button', { class: 'btn btn-small', type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(link); toast('Link copied') } catch { input.select() }
      }, text: 'Copy link' })))
    linkBox.hidden = false
  }
  if (state.inviteNotice) { showLink(...state.inviteNotice); state.inviteNotice = null }

  const roleSelect = h('select', { name: 'role' }, ...state.roles.filter(assignable).map((r) => h('option', { value: r.key, selected: r.key === 'staff' ? true : null, text: r.name })))
  const roleHelp = h('span', { class: 'fine' })
  const showRoleHelp = () => { roleHelp.textContent = state.roles.find((r) => r.key === roleSelect.value)?.description || '' }
  roleSelect.addEventListener('change', showRoleHelp); showRoleHelp()
  const invite = h('form', { class: 'stack' },
    h('div', { class: 'grid-form' },
      fieldBox('Name', h('input', { name: 'name', required: true, autocomplete: 'off', placeholder: 'Full name', maxlength: 80 })),
      fieldBox('Work email', h('input', { type: 'email', name: 'email', required: true, autocomplete: 'off', placeholder: 'name@avenyraglobal.com' })),
      h('label', { class: 'field' }, 'Role', roleSelect, roleHelp),
      fieldBox('Job title (optional)', h('input', { name: 'job_title', maxlength: 80 })),
      fieldBox('Access ends (optional)', h('input', { type: 'date', name: 'expires_on', min: new Date().toISOString().slice(0, 10) }), 'For temporary staff. The account stops working after this day.')),
    h('p', { class: 'error', role: 'alert' }),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'submit', text: 'Send invitation' }),
      h('span', { class: 'fine', text: 'They get an email with a link to choose their own password.' })))
  onSubmit(invite, async (f) => {
    const res = await call('/api/users', { method: 'POST', body: JSON.stringify({ name: f.name.value, email: f.email.value, role: f.role.value, job_title: f.job_title.value, expires_on: f.expires_on.value }) })
    state.inviteNotice = [`Invitation sent to ${res.user.email}.`, res.link, res.delivery]
    state.inviteOpen = false
    await renderUsers()
    toast(`Invitation sent to ${res.user.email}`)
  })

  const filter = state.userFilter || 'active'
  const q = (state.userQ || '').toLowerCase()
  const roleFilter = state.userRole || ''
  const today = new Date().toISOString().slice(0, 10)
  const counts = { active: users.filter((u) => u.active && !u.invited).length, invited: users.filter((u) => u.active && u.invited).length, off: users.filter((u) => !u.active).length, all: users.length }
  const shown = users.filter((u) => (filter === 'all' || (filter === 'active' ? u.active && !u.invited : filter === 'invited' ? u.active && u.invited : !u.active))
    && (!roleFilter || u.role === roleFilter)
    && (!q || `${u.name} ${u.email} ${u.job_title}`.toLowerCase().includes(q)))

  const search = h('input', { class: 'mini-search', type: 'search', placeholder: 'Search people', value: state.userQ || '', oninput: (e) => {
    state.userQ = e.target.value; clearTimeout(state.uT); state.uT = setTimeout(async () => { await renderUsers(); const s = document.querySelector('.mini-search'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length) }, 200)
  } })
  const inviteBox = h('details', { class: 'invite-box', open: state.inviteOpen ? true : null, ontoggle: (e) => { state.inviteOpen = e.target.open } },
    h('summary', {}, icon('users'), 'Invite someone'), h('div', { class: 'invite-body' }, invite))

  fill(box, h('div', { class: 'page' },
    pageHead('Users', 'Who can sign in, what role they have, and what they can see and do.', peopleTabs('users')),
    inviteBox, linkBox,
    h('div', { class: 'toolbar' },
      h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Show' }, ...[['active', 'Active'], ['invited', 'Invited'], ['off', 'Deactivated'], ['all', 'All']]
        .map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(filter === k), onclick: () => { state.userFilter = k; renderUsers() } }, t, ' ', h('span', { class: 'c', text: counts[k] })))),
      h('select', { class: 'mini-select', 'aria-label': 'Role', onchange: (e) => { state.userRole = e.target.value; renderUsers() } }, ...options([['', 'Every role'], ...state.roles.map((r) => [r.key, r.name])], roleFilter)),
      search),
    shown.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable' },
      h('thead', {}, h('tr', {}, ...['Person', 'Role', 'Status', 'Last active', 'Devices', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...shown.map((u) => h('tr', { class: u.active ? '' : 'off', onclick: () => { location.hash = `#/users/${u.id}` } },
        h('td', {}, h('a', { class: 'person', href: `#/users/${u.id}` }, h('span', { class: 'avatar sm', text: initials(u.name) }),
          h('span', { class: 'nm' }, h('b', {}, u.name, u.id === state.user.id ? h('span', { class: 'muted', text: ' (you)' }) : null), h('span', { class: 'fine', text: [u.job_title, u.email].filter(Boolean).join(' · ') })))),
        h('td', {}, h('span', { text: roleName[u.role] || u.role }), u.super_admin ? h('span', { class: 'tag tag-super', text: 'Super admin' }) : null, u.exceptions ? h('span', { class: 'fine', text: ` +${u.exceptions} exception${u.exceptions === 1 ? '' : 's'}` }) : null),
        h('td', {}, statusDot(u), u.expires_on ? h('span', { class: 'fine block', text: u.expires_on < today ? `Ended ${u.expires_on}` : `Until ${u.expires_on}` }) : null),
        h('td', { text: u.last_seen ? agoLong(u.last_seen) : u.last_login_at ? agoLong(u.last_login_at) : u.invited ? `Invited ${agoLong(u.created_at)}` : 'Never' }),
        h('td', { text: u.sessions ? String(u.sessions) : '–' }),
        h('td', { class: 'chev', 'aria-hidden': 'true', text: '›' }))))))
      : emptyCard(q || roleFilter ? 'No one matches.' : filter === 'invited' ? 'No open invitations.' : filter === 'off' ? 'No deactivated accounts.' : 'No one yet.'),
  ))
}

// ---------- one user ----------
async function renderUser(id) {
  const box = document.getElementById('content')
  if (!can('users.manage')) { fill(box, emptyCard('You don’t have access to user management.')); return }
  let d
  try { [d] = await Promise.all([call(`/api/users/${id}`), loadRoles()]) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'user') return
  const u = d.user
  const self = u.id === state.user.id
  // Only admins change admins, and only super admins change super admins.
  const lockedAdmin = (u.role === 'admin' && state.user.role !== 'admin') || (u.super_admin && !isSuperAdmin())
  const redraw = () => renderUser(id)
  const save = (body, message) => act(() => call(`/api/users/${u.id}`, { method: 'PATCH', body: JSON.stringify(body) }), message, redraw)

  // Profile
  const profile = h('form', { class: 'stack' },
    h('div', { class: 'grid-form' },
      fieldBox('Name', h('input', { name: 'name', value: u.name, required: true, maxlength: 80 })),
      fieldBox('Email', h('input', { value: u.email, disabled: true }), 'To change an address, invite the new one and deactivate this account.'),
      fieldBox('Job title', h('input', { name: 'job_title', value: u.job_title, maxlength: 80 })),
      fieldBox('Phone', h('input', { name: 'phone', type: 'tel', value: u.phone, maxlength: 40 }))),
    fieldBox('Notes (only people who manage users see these)', h('textarea', { name: 'notes', rows: 3, maxlength: 2000 }, u.notes || '')),
    h('p', { class: 'error', role: 'alert' }),
    h('div', {}, h('button', { class: 'btn btn-small', type: 'submit', disabled: lockedAdmin ? true : null, text: 'Save profile' })))
  onSubmit(profile, async (f) => {
    await call(`/api/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ name: f.name.value, job_title: f.job_title.value, phone: f.phone.value, notes: f.notes.value }) })
    toast('Profile saved'); redraw()
  })

  // Role and access exceptions
  let role = u.role
  const ov = { ...d.overrides }
  const cannotChange = self || lockedAdmin
  const roleSel = h('select', { disabled: cannotChange ? true : null, onchange: (e) => { role = e.target.value; drawAccess() } },
    ...state.roles.filter((r) => r.key === u.role || assignable(r)).map((r) => h('option', { value: r.key, selected: r.key === u.role ? true : null, text: r.name })))
  const roleDesc = h('span', { class: 'fine' })
  const accessBox = h('div', { class: 'perm-cols' })
  let superAdmin = !!u.super_admin
  const saveAccess = h('button', { class: 'btn btn-primary btn-small', type: 'button', hidden: true, onclick: () => save({ role, permissions: ov, ...(superAdmin !== !!u.super_admin ? { superAdmin } : {}) }, 'Access saved') }, 'Save role and access')
  const personalBox = h('div', { class: 'perm-group personal-perms' })
  const drawAccess = () => {
    const r = state.roles.find((x) => x.key === role)
    roleDesc.textContent = r?.description || ''
    const rolePerms = new Set(r?.permissions || [])
    const isAdmin = role === 'admin'
    if (!isAdmin) superAdmin = false
    const changed = role !== u.role || JSON.stringify(ov) !== JSON.stringify(d.overrides) || superAdmin !== !!u.super_admin
    saveAccess.hidden = !changed
    const groups = groupBy(state.catalogue, 'group')
    drawPersonal(isAdmin)
    fill(accessBox,
      isAdmin ? h('p', { class: 'status-line ok' }, 'Admins can do everything below. Exceptions don’t apply.') : null,
      ...Object.entries(groups).map(([group, list]) => h('div', { class: 'perm-group' },
        h('h4', { text: group }),
        ...list.map((p) => {
          const fromRole = isAdmin || rolePerms.has(p.key)
          const o = isAdmin ? undefined : ov[p.key]
          const effective = o === undefined ? fromRole : o
          const mine = state.user.role === 'admin' || can(p.key)
          return h('div', { class: `perm-row${o !== undefined ? ' changed' : ''}` },
            h('div', { class: 'pl' }, h('b', { text: p.label }), h('span', { class: 'fine', text: p.description })),
            h('span', { class: `mark ${effective ? 'yes' : 'no'}`, title: effective ? 'Can' : 'Can’t', text: effective ? '✓' : '–' }),
            h('select', { 'aria-label': `${p.label} for ${u.name}`, disabled: isAdmin || cannotChange || !mine ? true : null, onchange: (e) => {
              if (e.target.value === '') delete ov[p.key]; else ov[p.key] = e.target.value === 'allow'
              drawAccess()
            } }, ...options([['', `From role (${fromRole ? 'yes' : 'no'})`], ['allow', 'Always allow'], ['deny', 'Never allow']], o === undefined ? '' : o ? 'allow' : 'deny')))
        }))))
  }
  /** Super admin, and the permissions a super admin gives one person at a time (Website developer). */
  function drawPersonal(isAdmin) {
    const mayGive = isSuperAdmin() && !cannotChange
    fill(personalBox,
      h('h4', {}, icon('shield'), 'Given by a super admin'),
      h('p', { class: 'fine', text: mayGive ? 'These never come with a role, not even Admin. Give them to one person at a time.' : 'These never come with a role, not even Admin. Only a super admin can give or take them away.' }),
      isAdmin ? h('div', { class: 'perm-row' },
        h('div', { class: 'pl' }, h('b', { text: 'Super admin' }), h('span', { class: 'fine', text: 'Everything an admin can do, plus giving out Website developer and changing other super admins. The portal always keeps at least one.' })),
        h('span', { class: `mark ${superAdmin ? 'yes' : 'no'}`, text: superAdmin ? '✓' : '–' }),
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', role: 'switch', 'aria-label': `${u.name} is a super admin`, checked: superAdmin ? true : null, disabled: mayGive ? null : true, onchange: (e) => { superAdmin = e.target.checked; drawAccess() } }))) : null,
      ...(state.personalPerms || []).map((p) => {
        const on = superAdmin || ov[p.key] === true
        return h('div', { class: `perm-row${ov[p.key] !== undefined ? ' changed' : ''}` },
          h('div', { class: 'pl' }, h('b', { text: p.label }), h('span', { class: 'fine', text: superAdmin ? `${p.description} Super admins always have it.` : p.description })),
          h('span', { class: `mark ${on ? 'yes' : 'no'}`, text: on ? '✓' : '–' }),
          h('label', { class: 'toggle' }, h('input', { type: 'checkbox', role: 'switch', 'aria-label': `${p.label} for ${u.name}`, checked: on ? true : null, disabled: mayGive && !superAdmin ? null : true, onchange: (e) => { if (e.target.checked) ov[p.key] = true; else delete ov[p.key]; drawAccess() } })))
      }))
  }
  drawAccess()

  // Account
  const endDate = h('input', { type: 'date', value: u.expires_on || '', disabled: cannotChange ? true : null })
  const account = h('div', { class: 'stack' },
    switchRow(u.active ? 'Active' : 'Deactivated', u.active ? 'Can sign in.' : 'Can’t sign in. Their history stays.', u.active, (v, el) => {
      if (!v && !confirm(`Deactivate ${u.name}? They are signed out straight away and can’t sign in until you reactivate them.`)) { el.checked = true; return }
      save({ active: v }, v ? `${u.name} reactivated` : `${u.name} deactivated`)
    }, cannotChange),
    h('div', { class: 'inline-form' }, fieldBox('Access ends', endDate, 'Leave empty for no end date.'),
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', disabled: cannotChange ? true : null, onclick: () => save({ expires_on: endDate.value }, endDate.value ? `Access ends ${endDate.value}` : 'No end date') }, 'Save date')),
    h('div', { class: 'btn-row' },
      u.active && !lockedAdmin ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => act(async () => {
        const res = await call(`/api/users/${u.id}/invite`, { method: 'POST' })
        const text = res.kind === 'invite' ? `New invitation sent to ${u.email}.` : `Password reset link sent to ${u.email}.`
        toast(text)
        openModal(res.kind === 'invite' ? 'Invitation link' : 'Password reset link', h('div', { class: 'stack' },
          h('p', { class: 'fine', text: res.delivery === 'logged' ? 'Test mode: the email was not sent, so share this link yourself. It works once.' : 'Also sent by email. You can share it another way too. It works once.' }),
          h('div', { class: 'copy' }, h('input', { value: res.link, readonly: true, 'aria-label': 'Link' }), h('button', { class: 'btn btn-small', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(res.link); toast('Link copied') } catch { /* select instead */ } }, text: 'Copy' }))))
      }), text: u.invited ? 'Send the invitation again' : 'Send a password reset link' }) : null,
      !self && !lockedAdmin && d.sessions.length ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => {
        if (confirm(`Sign ${u.name} out on every device?`)) act(() => call(`/api/users/${u.id}/signout`, { method: 'POST', body: '{}' }), `${u.name} signed out everywhere`, redraw)
      } }, icon('logout'), 'Sign out everywhere') : null,
      !self && !lockedAdmin && u.two_step ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => {
        if (confirm(`Reset two-step sign-in for ${u.name}? Use this when they lost their phone: they are signed out everywhere, and set it up again at their next sign-in.`)) act(() => call(`/api/users/${u.id}/two-step`, { method: 'DELETE' }), `Two-step sign-in reset for ${u.name}`, redraw)
      } }, icon('shield'), 'Reset two-step sign-in') : null,
      u.invited && !lockedAdmin ? h('button', { class: 'link-btn danger', type: 'button', onclick: () => {
        if (confirm(`Withdraw the invitation for ${u.name}? The link stops working.`)) act(() => call(`/api/users/${u.id}`, { method: 'DELETE' }), 'Invitation withdrawn', async () => { location.hash = '#/users' })
      }, text: 'Withdraw invitation' }) : null),
    h('dl', { class: 'facts cols' },
      h('div', {}, h('dt', { text: 'Account created' }), h('dd', { text: full(u.created_at) })),
      h('div', {}, h('dt', { text: 'Last sign-in' }), h('dd', { text: u.last_login_at ? full(u.last_login_at) : 'Never' })),
      h('div', {}, h('dt', { text: 'Password changed' }), h('dd', { text: u.password_changed_at ? full(u.password_changed_at) : u.invited ? 'Not chosen yet' : '–' })),
      h('div', {}, h('dt', { text: 'Two-step sign-in' }), h('dd', { text: u.two_step ? 'On' : 'Off' })),
    ))

  const devices = d.sessions.length ? h('ul', { class: 'mlist' }, ...d.sessions.map((s) => h('li', {},
    h('div', { class: 'ml-main' }, h('b', { text: s.device }), h('span', { class: 'fine', text: `Active ${agoLong(s.last_seen_at)} · signed in ${full(s.created_at)}${s.ip && s.ip !== 'local' ? ` · ${s.ip}` : ''}` })))))
    : h('p', { class: 'muted', text: 'Not signed in anywhere right now.' })

  const activityBox = h('div', {}, h('p', { class: 'muted', text: 'Loading…' }))
  fill(box, h('div', { class: 'settings-page' },
    h('a', { class: 'back-link', href: '#/users' }, icon('back'), 'Users'),
    h('div', { class: 'acct-head' }, h('span', { class: 'avatar lg', text: initials(u.name) }),
      h('div', {}, h('h2', {}, u.name, self ? h('span', { class: 'muted', text: ' (you)' }) : null, u.super_admin ? h('span', { class: 'tag tag-super', text: 'Super admin' }) : null), h('p', { class: 'muted' }, [u.job_title, u.email, u.roleName].filter(Boolean).join(' · '), ' ', statusDot(u)))),
    lockedAdmin ? h('p', { class: 'status-line warn' }, u.super_admin && state.user.role === 'admin' ? 'Only a super admin can change a super admin’s account.' : 'Only an admin can change another admin’s account.') : null,
    self ? h('p', { class: 'status-line warn' }, 'This is you. Another admin has to change your own role, access or account.') : null,
    subTabs('user', [
      ['profile', 'Profile', () => sect('Profile', 'Contact details the team can see.', profile)],
      ['access', 'Role and access', () => h('div', { class: 'stack access-tab' },
        h('div', { class: 'row-between wrap' }, h('label', { class: 'field role-pick' }, 'Role', roleSel, roleDesc), saveAccess),
        h('p', { class: 'fine', text: 'Fine-tune this one person: “From role” follows the role; the other choices override it for them only.' }),
        personalBox, accessBox), Object.keys(d.overrides).length ? `${Object.keys(d.overrides).length} exception${Object.keys(d.overrides).length === 1 ? '' : 's'}` : ''],
      ['account', 'Account', () => sect('Account', 'Sign-in, end date and links.', account)],
      ['devices', 'Devices', () => sect('Devices', 'Where they are signed in now.', devices), d.sessions.length],
      can('activity.view') ? ['activity', 'Activity', () => sect('Recent activity', 'What they did lately.', activityBox)] : null,
    ]),
  ))
  if (can('activity.view')) {
    try {
      const a = await call(`/api/activity?actor=${encodeURIComponent(u.name)}&limit=10`)
      fill(activityBox, a.items.length ? h('ul', { class: 'mlist' }, ...a.items.map((x) => h('li', {}, h('div', { class: 'ml-main' }, h('span', { text: x.summary }), h('span', { class: 'fine', text: full(x.created_at) })))))
        : h('p', { class: 'muted', text: 'Nothing yet.' }), h('a', { class: 'link-btn', href: '#/activity', text: 'Open the activity log' }))
    } catch { fill(activityBox, h('p', { class: 'muted', text: 'Could not load the activity.' })) }
  }
}

// ---------- roles ----------
// The server keeps every single permission. This page groups them into six areas, gives each area
// simple access levels, and keeps single permissions as optional fine-tuning.

/** Server permission group → [title, what it covers, icon]. */
const AREAS = {
  Inbox: ['Inbox and enquiries', 'Submissions from the website, replies, notes and assignments.', 'inbox'],
  People: ['Contacts and companies', 'The people and organisations who have been in touch.', 'users'],
  Recruitment: ['Recruitment', 'Vacancies, applicants, interviews and assessments.', 'briefcase'],
  Website: ['Website management', 'Pages, images and publishing to the public website.', 'globe'],
  Reports: ['Reports and analytics', 'Charts, team figures and the activity log.', 'chart'],
  Administration: ['Team and administration', 'Users, roles, portal settings and connections to other systems.', 'gear'],
}
/** The permission groups in the order of AREAS (any unknown group last). */
function areaGroups() {
  const g = groupBy(state.catalogue, 'group')
  return Object.entries(g).sort(([a], [b]) => (a in AREAS ? Object.keys(AREAS).indexOf(a) : 99) - (b in AREAS ? Object.keys(AREAS).indexOf(b) : 99))
}
const LEVEL_NAMES = { none: 'No access', view: 'View only', standard: 'Standard access', full: 'Full management' }
const INBOX_VIEW = ['inbox.contact', 'inbox.cv', 'inbox.all']
const INBOX_STD = [...INBOX_VIEW, 'inbox.edit', 'inbox.reply', 'inbox.note', 'inbox.cv_download']
/** Each level is a fixed set of permissions. Some areas have no "view only" level because there is nothing to only look at. */
const ACCESS_LEVELS = {
  Inbox: {
    view: [INBOX_VIEW, 'Read every submission and its history. Can’t reply or change anything.'],
    standard: [INBOX_STD, 'Reply, add notes, move submissions along, assign them and open CV files.'],
    full: [[...INBOX_STD, 'inbox.bulk', 'inbox.export'], 'Everything in Standard, plus changing many at once and exporting to a spreadsheet.'],
  },
  People: {
    view: [['contacts.view'], 'Look up people and companies.'],
    standard: [['contacts.view', 'contacts.edit'], 'Add and update people and companies.'],
    full: [['contacts.view', 'contacts.edit', 'contacts.delete'], 'Also merge duplicate contacts and delete companies.'],
  },
  Recruitment: {
    view: [['jobs.view'], 'See vacancies and who applied.'],
    standard: [['jobs.view', 'jobs.manage'], 'Write vacancies, screen and shortlist candidates and schedule interviews. Vacancies and hiring decisions wait for approval.'],
    full: [['jobs.view', 'jobs.manage', 'jobs.publish', 'recruit.offers', 'tasks.all'], 'Also approve vacancies and hiring decisions, manage offers and salaries, and see the whole team’s interviews and tasks.'],
  },
  Website: {
    standard: [['website.edit', 'media.manage'], 'Change text, pages and images as drafts. Someone else puts them live.'],
    full: [['website.edit', 'media.manage', 'website.publish', 'website.connection'], 'Also publish to the live website and manage its connection.'],
  },
  Reports: {
    view: [['analytics.view'], 'See charts and team figures.'],
    full: [['analytics.view', 'activity.view'], 'Also see the activity log: who did what, and when.'],
  },
  Administration: {
    standard: [['users.manage'], 'Invite people and change their role.'],
    full: [['users.manage', 'roles.manage', 'settings.manage', 'api.manage'], 'Users, roles, all portal settings and connections to other systems.'],
  },
}
/** The levels of one area, from "No access" up, limited to permissions the server knows. */
function levelsOf(group, ps) {
  const known = (keys) => keys.filter((k) => ps.some((p) => p.key === k))
  return [{ key: 'none', name: LEVEL_NAMES.none, keys: [], text: 'Can’t open this section.' },
    ...['view', 'standard', 'full'].filter((k) => ACCESS_LEVELS[group]?.[k]).map((k) => ({ key: k, name: LEVEL_NAMES[k], keys: known(ACCESS_LEVELS[group][k][0]), text: ACCESS_LEVELS[group][k][1] }))]
}
/** Which level a set of permissions is. When none fits exactly: the nearest level and what differs from it. */
function describeArea(levels, mine, ps) {
  const exact = levels.find((lv) => lv.keys.length === mine.length && lv.keys.every((k) => mine.includes(k)))
  if (exact) return { exact: exact.key, key: exact.key, short: exact.name, text: exact.text }
  const label = (k) => ps.find((p) => p.key === k)?.label || k
  let best = levels[0], bestD = Infinity
  for (const lv of levels) {
    const d = lv.keys.filter((k) => !mine.includes(k)).length + mine.filter((k) => !lv.keys.includes(k)).length
    if (d < bestD || (d === bestD && lv.keys.length > best.keys.length)) { best = lv; bestD = d }
  }
  const plus = mine.filter((k) => !best.keys.includes(k)).map(label)
  const minus = best.keys.filter((k) => !mine.includes(k)).map(label)
  const text = best.key === 'none' ? `Only: ${plus.join(', ')}`
    : [best.name, plus.length ? `plus ${plus.join(', ')}` : null, minus.length ? `without ${minus.join(', ')}` : null].filter(Boolean).join(', ')
  return { exact: null, key: 'custom', short: 'Custom', text, base: best.key }
}
/** Area → level for a set of permissions; used by the summary, compare and review. */
function areaRows(set, locked = false) {
  return areaGroups().map(([group, ps]) => {
    const mine = ps.map((p) => p.key).filter((k) => locked || set.has(k))
    return { group, title: (AREAS[group] || [group])[0], ps, mine, d: describeArea(levelsOf(group, ps), mine, ps) }
  })
}
const levelTag = (d) => h('span', { class: `lvl lvl-${d.key}`, title: d.text, text: d.short })

/** Starting points for a new role. Each is a level per area, with a few exceptions. */
const ROLE_TEMPLATES = [
  { name: 'Administrator', text: 'Full access to every area, including users, roles and settings.', levels: { Inbox: 'full', People: 'full', Recruitment: 'full', Website: 'full', Reports: 'full', Administration: 'full' } },
  { name: 'Manager', text: 'Runs daily operations and the team: inbox, contacts, recruitment and reports.', levels: { Inbox: 'full', People: 'full', Recruitment: 'full', Website: 'standard', Reports: 'full', Administration: 'standard' } },
  { name: 'Staff', text: 'Handles everyday enquiries and contacts.', levels: { Inbox: 'standard', People: 'standard', Recruitment: 'view' } },
  { name: 'Recruiter', text: 'Manages vacancies and applicants. Sees CVs, not contact-form enquiries.', levels: { Inbox: 'standard', People: 'view', Recruitment: 'full', Reports: 'view' }, minus: ['inbox.contact'] },
  { name: 'Website editor', text: 'Changes website text and images, and publishes them.', levels: { Website: 'standard' }, plus: ['website.publish'] },
  { name: 'Viewer', text: 'Can look at everything day to day, but can’t change anything.', levels: { Inbox: 'view', People: 'view', Recruitment: 'view', Reports: 'view' } },
]
/** A template's permissions, without any the person setting it up doesn't have themselves. */
function templatePerms(t) {
  const set = new Set(t.plus || [])
  for (const [group, lv] of Object.entries(t.levels)) (ACCESS_LEVELS[group]?.[lv]?.[0] || []).forEach((k) => set.add(k))
  ;(t.minus || []).forEach((k) => set.delete(k))
  return new Set([...set].filter((k) => state.catalogue.some((p) => p.key === k) && can(k)))
}

let areaSeq = 0
/** The six areas as cards: closed they show the level; "Configure" opens the levels and the single permissions. */
function areaEditor(chosen, { locked = false, onChange } = {}) {
  const open = state.areaOpen || (state.areaOpen = new Set())
  const uid = ++areaSeq
  const box = h('div', { class: 'areas' })
  const draw = () => fill(box, ...areaGroups().map(([group, ps]) => {
    const [title, blurb, ic] = AREAS[group] || [group, '', 'shield']
    const levels = levelsOf(group, ps)
    const keys = ps.map((p) => p.key)
    const mine = keys.filter((k) => locked || chosen.has(k))
    const d = describeArea(levels, mine, ps)
    const isOpen = open.has(group)
    const changed = () => { draw(); onChange?.() }
    const id = `area-${uid}-${group}`
    const head = h('button', { type: 'button', class: 'area-h', 'aria-expanded': String(isOpen), 'aria-controls': id, onclick: () => { if (isOpen) open.delete(group); else open.add(group); draw() } },
      h('span', { class: 'area-ic', 'aria-hidden': 'true' }, icon(ic)),
      h('span', { class: 'area-t' }, h('b', { text: title }), h('span', { class: 'fine', text: blurb })),
      h('span', { class: 'area-state' }, levelTag(d), h('span', { class: 'fine', text: `${mine.length} of ${keys.length} enabled` })),
      h('span', { class: 'area-go', text: isOpen ? 'Close' : locked ? 'View' : 'Configure' }))
    if (!isOpen) return h('section', { class: `area${mine.length ? '' : ' off'}` }, head)
    return h('section', { class: `area open${mine.length ? '' : ' off'}` }, head,
      h('div', { class: 'area-b', id },
        locked ? null : h('fieldset', { class: 'lvl-pick' },
          h('legend', { text: 'Access level' }),
          h('p', { class: 'fine', text: 'Choose the general level for this section. You can still adjust single permissions below.' }),
          h('div', { class: 'lvl-opts' }, ...levels.map((lv) => {
            const ok = lv.keys.every((k) => can(k)) && keys.filter((k) => !lv.keys.includes(k) && chosen.has(k)).every((k) => can(k))
            return h('label', { class: `lvl-opt${d.exact === lv.key ? ' on' : ''}${ok ? '' : ' na'}` },
              h('input', { type: 'radio', name: `lv-${uid}-${group}`, checked: d.exact === lv.key ? true : null, disabled: ok ? null : true,
                onchange: () => { keys.forEach((k) => chosen.delete(k)); lv.keys.forEach((k) => chosen.add(k)); changed() } }),
              h('span', {}, h('b', { text: lv.name }), h('span', { class: 'fine', text: ok ? lv.text : `${lv.text} Includes access you don’t have yourself.` })))
          })),
          d.exact ? null : h('p', { class: 'custom-note' }, h('b', { text: 'Custom: ' }), d.text, '.')),
        h('div', { class: 'perm-rows' },
          h('p', { class: 'perm-rows-h', text: locked ? 'Permissions' : 'Individual permissions' }),
          ...ps.map((p) => {
            const on = locked || chosen.has(p.key)
            return h('label', { class: 'perm-row' },
              h('span', { class: 'pr-t' }, h('b', { text: p.label }), h('span', { class: 'fine', text: p.description })),
              h('span', { class: `perm-st${on ? ' on' : ''}`, text: on ? 'Enabled' : 'Off' }),
              h('input', { type: 'checkbox', role: 'switch', 'aria-label': p.label, checked: on ? true : null, disabled: locked || !can(p.key) ? true : null,
                title: can(p.key) ? '' : 'You don’t have this access yourself, so you can’t give or remove it.',
                onchange: (e) => { if (e.target.checked) chosen.add(p.key); else chosen.delete(p.key); changed() } }))
          }))))
  }))
  draw()
  return box
}

/** What a person with these permissions sees in the menu, and what is closed to them. */
function accessPreview(set, locked = false) {
  const has = (k) => locked || set.has(k)
  const inbox = has('inbox.contact') || has('inbox.cv')
  const which = has('inbox.contact') && has('inbox.cv') ? '' : has('inbox.cv') ? ': CVs only' : ': contact form only'
  const menu = [
    ['Work', ['Overview', inbox && `Inbox${which}${has('inbox.all') ? '' : ' (their own and unassigned)'}`, 'Tasks', has('contacts.view') && 'Contacts and companies']],
    ['Recruitment', [(has('jobs.view') || has('jobs.manage') || has('jobs.publish')) && 'Vacancies', has('inbox.cv') && 'Candidates', (has('jobs.manage') || has('inbox.cv')) && 'Interviews']],
    ['Website', [(has('website.edit') || has('website.publish')) && 'Pages and content', has('media.manage') && 'Images', (has('website.publish') || has('website.connection')) && 'Publishing']],
    ['Reports', [has('analytics.view') && 'Analytics', has('activity.view') && 'Activity log']],
    ['Admin', [has('users.manage') && 'Users', has('roles.manage') && 'Roles and access', (has('settings.manage') || has('api.manage')) && 'Settings']],
  ].map(([g, items]) => [g, items.filter(Boolean)]).filter(([, items]) => items.length)
  const cant = [
    inbox && !has('inbox.reply') && 'reply to emails',
    inbox && !has('inbox.edit') && 'move or assign submissions',
    has('jobs.manage') && !has('jobs.publish') && 'publish vacancies without approval',
    has('website.edit') && !has('website.publish') && 'put website changes live',
    inbox && !has('inbox.export') && 'export to a spreadsheet',
  ].filter(Boolean)
  const closed = areaRows(set, locked).filter((r) => !r.mine.length).map((r) => r.title)
  return h('div', { class: 'preview-box' },
    h('div', { class: 'preview-nav', 'aria-label': 'Their menu' },
      ...menu.map(([g, items]) => h('div', {}, h('span', { class: 'pv-g', text: g }), ...items.map((t) => h('span', { class: 'pv-i', text: t }))))),
    h('div', { class: 'stack tight' },
      closed.length ? h('p', {}, h('b', { text: 'Closed to them: ' }), closed.join(', '), '.') : h('p', { text: 'Every area is open to them.' }),
      cant.length ? h('p', {}, h('b', { text: 'They can’t: ' }), cant.join('; '), '.') : null,
      h('p', { class: 'fine', text: 'Single-person exceptions, set on a user’s page, can change this for one person.' })))
}

async function renderRoles() {
  const box = document.getElementById('content')
  if (!can('roles.manage')) { fill(box, emptyCard('You don’t have access to roles.')); return }
  let users = null
  try {
    await loadRoles()
    if (can('users.manage')) users = await call('/api/users').then((r) => r.users).catch(() => null)
  } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'roles') return
  const roles = state.roles
  if (state.roleSel !== 'new' && state.roleSel !== 'compare' && !roles.some((r) => r.key === state.roleSel)) state.roleSel = roles.find((r) => r.key !== 'admin')?.key || 'admin'
  const sel = state.roleSel
  let dirty = () => false
  state.leaveGuard = () => !dirty() || confirm('Leave without saving your changes to this role?')
  window.onbeforeunload = () => (dirty() ? true : undefined)
  const go = (key, fresh = false) => { if (!state.leaveGuard()) return; state.roleSel = key; if (key !== 'new' || fresh) state.wiz = null; renderRoles() }

  const list = h('ul', { class: 'role-list' },
    ...roles.map((r) => h('li', {}, h('button', { type: 'button', 'aria-current': String(sel === r.key), onclick: () => go(r.key) },
      h('b', { text: r.name }),
      r.description ? h('span', { class: 'rl-d', text: r.description }) : null,
      h('span', { class: 'fine', text: `${r.members} ${r.members === 1 ? 'person' : 'people'} · ${r.locked ? 'Full access' : r.builtin ? 'Built in' : 'Custom role'}` })))),
    h('li', {}, h('button', { type: 'button', class: 'add', 'aria-current': String(sel === 'new'), onclick: () => go('new', true) }, '+ New role')),
    h('li', {}, h('button', { type: 'button', class: 'add', 'aria-current': String(sel === 'compare'), onclick: () => go('compare') }, 'Compare roles')))

  let main
  if (sel === 'compare') main = compareRoles(roles, go)
  else if (sel === 'new') { const w = roleWizard(roles, go); main = w.el; dirty = w.dirty }
  else { const e = roleEditor(roles.find((r) => r.key === sel), roles, users, go); main = e.el; dirty = e.dirty }

  fill(box, h('div', { class: 'page' },
    pageHead('Roles and access', 'Manage what each team member can access and do. Give each person a role; exceptions for one person go on their page under Users.', peopleTabs('roles')),
    h('div', { class: 'roles-layout' }, h('nav', { 'aria-label': 'Roles' }, h('p', { class: 'rl-h', text: 'Select a role' }), list), h('div', { class: 'role-main' }, main))))
}

/** One existing role: details, the six areas, who has it, a preview, delete. */
function roleEditor(editing, roles, users, go) {
  const chosen = new Set(editing.permissions)
  const locked = !!editing.locked
  const name = h('input', { value: editing.name, maxlength: 40, required: true, disabled: locked ? true : null })
  const desc = h('input', { value: editing.description, maxlength: 200, disabled: locked ? true : null, placeholder: 'What this role is for' })
  const isDirty = () => !locked && (name.value.trim() !== editing.name || desc.value.trim() !== (editing.description || '')
    || chosen.size !== editing.permissions.length || editing.permissions.some((k) => !chosen.has(k)))
  const summary = h('div', { class: 'role-sum' })
  const preview = h('div', {})
  const saveBar = h('div', { class: 'save-bar', hidden: true })
  const refresh = () => {
    fill(summary, ...areaRows(chosen, locked).map((r) => h('span', { class: 'rs-i' }, h('span', { class: 'fine', text: r.title }), levelTag(r.d))))
    fill(preview, accessPreview(chosen, locked))
    saveBar.hidden = !isDirty()
  }
  const save = async () => {
    if (!name.value.trim()) { toast('Give the role a name.', true); name.focus(); return }
    if (editing.members && !confirm(`Change access for the ${editing.members} ${editing.members === 1 ? 'person' : 'people'} with the ${editing.name} role? It applies straight away.`)) return
    await act(() => call(`/api/roles/${editing.key}`, { method: 'PATCH', body: JSON.stringify({ name: name.value, description: desc.value, permissions: [...chosen] }) }), 'Role saved', renderRoles)
  }
  name.oninput = refresh; desc.oninput = refresh
  fill(saveBar, h('span', { text: 'Unsaved changes to this role' }),
    h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { state.leaveGuard = null; renderRoles() } }, 'Cancel'),
    h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: save }, 'Save role'))

  const members = (users || []).filter((u) => u.role === editing.key)
  const others = roles.filter((r) => r.key !== editing.key && assignable(r))
  const moveTo = h('select', {}, ...others.map((r) => h('option', { value: r.key, selected: r.key === 'staff' ? true : null, text: r.name })))
  const el = h('div', { class: 'stack' },
    h('div', { class: 'row-between' },
      h('div', {}, h('h3', { class: 'role-title', text: `${editing.name} role` }), h('p', { class: 'muted', text: editing.description || (locked ? 'Full access to everything.' : 'No description yet.') })),
      locked ? null : h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { state.wiz = { step: 1, name: `${editing.name} (copy)`.slice(0, 40), desc: editing.description || '', perms: new Set(chosen), start: `role:${editing.key}` }; go('new') } }, 'Duplicate'),
        h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: save }, 'Save role'))),
    locked ? h('p', { class: 'status-line ok' }, 'Admins can do everything, including users, roles and settings. This role can’t be changed. Keep at least one admin.') : null,
    summary,
    locked ? null : h('section', { class: 'panel pad' }, h('h4', { class: 'sub-h', text: 'Role details' }), h('div', { class: 'grid-form' }, fieldBox('Role name', name), fieldBox('Description', desc))),
    h('section', { class: 'stack' },
      h('div', {}, h('h4', { class: 'sub-h', text: 'Permissions' }), h('p', { class: 'fine', text: locked ? 'This role has every permission.' : 'Choose what this role can access. Open an area to pick its level or change single permissions.' })),
      areaEditor(chosen, { locked, onChange: refresh })),
    h('section', { class: 'panel pad' },
      h('h4', { class: 'sub-h', text: `People with this role (${editing.members})` }),
      !users ? h('p', { class: 'fine', text: 'Only people who can manage users see who has each role.' })
        : members.length ? h('div', { class: 'role-people' }, ...members.map((u) => h('a', { class: `chip-link${u.active ? '' : ' off'}`, href: `#/users/${u.id}` },
          h('span', { class: 'avatar sm', text: initials(u.name) }), u.name, u.exceptions ? h('span', { class: 'fine', text: ` · ${u.exceptions} exception${u.exceptions === 1 ? '' : 's'}` }) : null, u.active ? null : h('span', { class: 'fine', text: ' · inactive' }))))
          : h('p', { class: 'fine', text: 'No one has this role yet. Give it to someone under Users.' })),
    h('details', { class: 'panel pad preview' }, h('summary', { text: 'Preview what they’ll see' }), preview),
    !locked ? h('details', { class: 'danger-zone' }, h('summary', { text: 'Delete this role' }),
      h('div', { class: 'stack' },
        editing.members ? h('label', { class: 'field' }, `${editing.members} ${editing.members === 1 ? 'person has' : 'people have'} this role. Move them to`, moveTo) : h('p', { class: 'fine', text: 'No one has this role, so it can be deleted straight away.' }),
        h('div', {}, h('button', { class: 'btn btn-quiet btn-small danger', type: 'button', onclick: () => {
          if (!confirm(`Delete the ${editing.name} role?${editing.members ? ` Its ${editing.members} ${editing.members === 1 ? 'person moves' : 'people move'} to ${moveTo.selectedOptions[0]?.text}.` : ''}`)) return
          state.leaveGuard = null
          act(() => call(`/api/roles/${editing.key}${editing.members ? `?moveTo=${encodeURIComponent(moveTo.value)}` : ''}`, { method: 'DELETE' }), 'Role deleted', async () => { state.roleSel = null; await renderRoles() })
        } }, 'Delete role')))) : null,
    saveBar)
  refresh()
  return { el, dirty: isDirty }
}

/** New role in three steps: details, a starting point plus adjustments, review. */
function roleWizard(roles, go) {
  const w = state.wiz || (state.wiz = { step: 1, name: '', desc: '', perms: null, start: null })
  const steps = ['Role details', 'Choose access', 'Review and save']
  const dirty = () => !!(w.name || w.desc || w.perms)
  const stepper = h('ol', { class: 'wiz-steps' }, ...steps.map((s, i) => h('li', { class: i + 1 === w.step ? 'now' : i + 1 < w.step ? 'done' : '' }, h('span', { text: i + 1 }), s)))
  const to = (n) => { w.step = n; renderRoles() }
  const cancel = h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { if (dirty() && !confirm('Discard this new role?')) return; state.wiz = null; state.leaveGuard = null; state.roleSel = null; renderRoles() } }, 'Cancel')
  let body, foot
  if (w.step === 1) {
    const name = h('input', { value: w.name, maxlength: 40, required: true, placeholder: 'e.g. Operations Officer', oninput: (e) => { w.name = e.target.value } })
    const desc = h('input', { value: w.desc, maxlength: 200, placeholder: 'e.g. Handles day-to-day enquiries for the operations team', oninput: (e) => { w.desc = e.target.value } })
    const next = () => {
      const n = w.name.trim()
      if (!n) { toast('Give the role a name.', true); name.focus(); return }
      if (roles.some((r) => r.name.toLowerCase() === n.toLowerCase())) { toast('A role with that name already exists.', true); name.focus(); return }
      to(2)
    }
    name.onkeydown = (e) => { if (e.key === 'Enter') next() }
    body = h('div', { class: 'stack' }, h('p', { class: 'muted', text: 'Give the role a name and a short description, so others know who it is for.' }),
      h('div', { class: 'grid-form' }, fieldBox('Role name', name), fieldBox('Description', desc, 'Optional')))
    foot = [cancel, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: next }, 'Continue →')]
    setTimeout(() => name.focus(), 0)
  } else if (w.step === 2) {
    const pick = (start, perms) => { w.start = start; w.perms = perms; renderRoles() }
    const card = (start, title, text, perms) => h('button', { type: 'button', class: 'tpl', 'aria-pressed': String(w.start === start), onclick: () => pick(start, perms()) },
      h('b', { text: title }), h('span', { class: 'fine', text }))
    body = h('div', { class: 'stack' },
      h('p', { class: 'muted', text: 'Start from a template or an existing role, then adjust any area. Nothing is saved until the last step.' }),
      h('div', { class: 'tpl-grid' },
        ...ROLE_TEMPLATES.map((t) => card(`tpl:${t.name}`, t.name, t.text, () => templatePerms(t))),
        card('empty', 'Start empty', 'No access anywhere; choose each area yourself.', () => new Set())),
      roles.filter((r) => !r.locked).length ? h('label', { class: 'field inline-field' }, 'Or copy an existing role',
        h('select', { onchange: (e) => { const r = roles.find((x) => x.key === e.target.value); if (r) pick(`role:${r.key}`, new Set(r.permissions.filter((k) => can(k)))) } },
          h('option', { value: '', text: 'Choose a role…' }),
          ...roles.filter((r) => !r.locked).map((r) => h('option', { value: r.key, selected: w.start === `role:${r.key}` ? true : null, text: `${r.name} (${r.permissions.length} permissions)` })))) : null,
      w.perms ? h('div', { class: 'stack' }, h('h4', { class: 'sub-h', text: 'Adjust if needed' }), areaEditor(w.perms)) : null)
    foot = [h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => to(1) }, '← Back'), cancel,
      h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => { if (!w.perms) { toast('Pick a starting point first.', true); return } to(3) } }, 'Continue →')]
  } else {
    const rows = areaRows(w.perms)
    body = h('div', { class: 'stack' },
      h('div', {}, h('h4', { class: 'sub-h', text: w.name }), h('p', { class: 'muted', text: w.desc || 'No description.' })),
      h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable review' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Area' }), h('th', { text: 'Access' }), h('th', { text: 'What is enabled' }))),
        h('tbody', {}, ...rows.map((r) => h('tr', {},
          h('td', {}, h('b', { text: r.title })),
          h('td', {}, levelTag(r.d), r.d.exact ? null : h('div', { class: 'fine', text: r.d.text })),
          h('td', { class: 'fine', text: r.mine.length ? r.ps.filter((p) => r.mine.includes(p.key)).map((p) => p.label).join(', ') : '—' })))))),
      h('details', { class: 'panel pad preview', open: true }, h('summary', { text: 'Preview what they’ll see' }), accessPreview(w.perms)))
    const create = () => act(async () => {
      const r = await call('/api/roles', { method: 'POST', body: JSON.stringify({ name: w.name, description: w.desc, permissions: [...w.perms] }) })
      state.wiz = null; state.leaveGuard = null; state.roleSel = r.key
    }, 'Role created', renderRoles)
    foot = [h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => to(2) }, '← Back'), cancel,
      h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: create }, 'Create role')]
  }
  return { dirty, el: h('div', { class: 'stack' },
    h('div', {}, h('h3', { class: 'role-title', text: 'Create a new role' }), h('p', { class: 'fine', text: `Step ${w.step} of 3` })),
    stepper, h('section', { class: 'panel pad' }, body), h('div', { class: 'btn-row wiz-foot' }, ...foot)) }
}

/** Roles side by side: the level of each area, and every permission on request. */
function compareRoles(roles, go) {
  const per = roles.map((r) => areaRows(new Set(r.permissions), r.locked))
  const roleHead = h('tr', {}, h('th', { text: 'Area' }), ...roles.map((r) => h('th', {}, h('a', { href: '#/roles', onclick: (e) => { e.preventDefault(); go(r.key) }, text: r.name }))))
  return h('div', { class: 'stack' },
    h('div', {}, h('h3', { class: 'role-title', text: 'Compare roles' }), h('p', { class: 'fine', text: 'What each role can do, area by area. Hover a level to see what it means.' })),
    h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable compare' },
      h('thead', {}, roleHead),
      h('tbody', {}, ...per[0].map((row, i) => h('tr', {}, h('td', {}, h('b', { text: row.title })), ...per.map((rows) => h('td', {}, levelTag(rows[i].d)))))))),
    h('details', { class: 'panel pad' }, h('summary', { text: 'Show every permission' }),
      h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable compare' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Permission' }), ...roles.map((r) => h('th', { class: 'c', text: r.name })))),
        h('tbody', {}, ...areaGroups().flatMap(([group, ps]) => [
          h('tr', { class: 'grp' }, h('td', { colspan: roles.length + 1, text: (AREAS[group] || [group])[0] })),
          ...ps.map((p) => h('tr', {}, h('td', { title: p.description, text: p.label }), ...roles.map((r) => {
            const yes = r.locked || r.permissions.includes(p.key)
            return h('td', { class: 'c' }, h('span', { class: `mark ${yes ? 'yes' : 'no'}`, text: yes ? '✓' : '–' }))
          }))),
        ]))))))
}

// ---------- overview ----------
const fmtHours = (hrs) => (hrs == null ? '–' : hrs < 1 ? `${Math.max(1, Math.round(hrs * 60))} min` : hrs < 48 ? `${hrs.toFixed(hrs < 10 ? 1 : 0)} h` : `${Math.round(hrs / 24)} days`)
const shortDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0)

function askCard(o) {
  const rows = o.types.slice(0, 6)
  const max = Math.max(1, ...rows.map((t) => t.n))
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'What people ask about' }),
      h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'sw-enquiry' }), 'Contact'), h('span', {}, h('i', { class: 'sw-cv' }), 'CV'))),
    rows.length ? h('ul', { class: 'ask' }, ...rows.map((t) => h('li', {},
      h('a', { href: `${inboxHash(t.form)}?view=all&type=${encodeURIComponent(t.label)}` },
        h('span', { class: `ic ic-${t.form}`, 'aria-hidden': 'true', text: t.label.slice(0, 1) }),
        h('span', { class: 'lbl', text: t.label }),
        h('b', { text: t.n }),
        h('span', { class: 'p', text: `${pct(t.n, o.total)}%` }),
        h('span', { class: 'track', 'aria-hidden': 'true' }, h('span', { class: `fill sw-${t.form}`, style: `width:${Math.max(6, (t.n / max) * 100)}%` })),
      )))) : h('p', { class: 'muted pad', text: 'No submissions in this period.' }),
  )
}

function pipelineCard(o) {
  const form = state.pipeForm || 'enquiry'
  const data = o.pipeline[form]
  const steps = [...MAIN_STEPS, ...OUTCOMES]
  const max = Math.max(1, ...steps.map((st) => data[st]))
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Pipeline' }),
      h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'Form' }, ...['enquiry', 'cv'].map((f) => h('button', {
        type: 'button', 'aria-pressed': String(form === f), onclick: () => { state.pipeForm = f; renderOverview() },
      }, FORM_SHORT[f])))),
    h('div', { class: 'vbars', role: 'list' }, ...steps.map((st) => {
      const n = data[st]
      return h('a', { class: 'vbar', role: 'listitem', href: `${inboxHash(form)}?view=${st}`, title: `${label(form, st)}: ${n}`, 'aria-label': `${label(form, st)}: ${n}` },
        h('span', { class: 'vbar-n', text: n }),
        h('span', { class: 'vbar-track' }, h('span', { class: `vbar-fill ${n ? `sw-${form}` : 'empty'}`, style: `height:${n ? Math.max(10, (n / max) * 100) : 100}%` })),
        h('span', { class: 'vbar-l', text: label(form, st) }),
      )
    })),
    h('p', { class: 'fine pad-x', text: 'All time. Tap a bar to open that list.' }),
  )
}

function trendCard(o) {
  return h('section', { class: 'panel trend' }, renderChart(o.series, o.days <= 30 ? 'day' : 'week', o.prevSeries))
}

function renderChart(series, per = 'day', prev = null) {
  const total = (d) => d.enquiry + d.cv
  const peak = Math.max(4, ...series.map(total), ...(prev || []))
  const top = Math.ceil(peak / 4) * 4
  const ticks = [top, (top * 3) / 4, top / 2, top / 4, 0]
  const maxVal = Math.max(...series.map(total))
  const tip = h('div', { class: 'tip', hidden: true })
  const every = series.length > 14 ? Math.ceil(series.length / 10) : 1
  const plot = h('div', { class: 'plot', style: `grid-template-columns: repeat(${series.length}, minmax(0, 1fr))` }, ...series.map((d, i) => {
    const date = new Date(`${d.date}T12:00:00`)
    const name = per === 'week' ? `Week of ${shortDate(d.date)}` : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
    const col = h('button', { class: 'col', type: 'button', 'aria-label': `${name}: ${d.enquiry} contact, ${d.cv} CV` },
      d.enquiry ? h('span', { class: 'seg sw-enquiry', style: `height: calc(${(d.enquiry / top) * 100}% - 2px)` }) : null,
      d.cv ? h('span', { class: 'seg sw-cv', style: `height: calc(${(d.cv / top) * 100}% - 2px)` }) : null,
      // Label only the busiest bar, so the chart stays calm.
      prev && prev[i] != null ? h('span', { class: 'prev-mark', title: `Same ${per} last period: ${prev[i]}`, style: `bottom: calc(${(prev[i] / top) * 100}% - 1px)` }) : null,
      maxVal && total(d) === maxVal ? h('span', { class: 'peak', style: `bottom: calc(${(total(d) / top) * 100}% + 6px)`, text: total(d) }) : null,
      h('span', { class: 'day', text: i % every === 0 ? (per === 'week' ? shortDate(d.date) : date.toLocaleDateString('en-GB', { day: 'numeric' })) : '' }),
    )
    const show = () => {
      tip.replaceChildren(h('b', { text: name }), h('div', {}, h('i', { class: 'sw-enquiry' }), `Contact  ${d.enquiry}`), h('div', {}, h('i', { class: 'sw-cv' }), `CV  ${d.cv}`), prev ? h('div', {}, h('i', { class: 'sw-prev' }), `Period before  ${prev[i] ?? 0}`) : null)
      tip.hidden = false
      const pr = plot.getBoundingClientRect(); const cr = col.getBoundingClientRect()
      const x = Math.min(Math.max(cr.left - pr.left + cr.width / 2, 60), pr.width - 60)
      const segs = col.querySelectorAll('.seg')
      const y = segs.length ? segs[segs.length - 1].getBoundingClientRect().top - pr.top : cr.bottom - pr.top - 22
      tip.style.left = `${x}px`; tip.style.top = `${y}px`
    }
    col.addEventListener('mouseenter', show); col.addEventListener('focus', show)
    col.addEventListener('mouseleave', () => { tip.hidden = true }); col.addEventListener('blur', () => { tip.hidden = true })
    return col
  }), tip)
  const table = h('table', { class: 'data-table' },
    h('thead', {}, h('tr', {}, h('th', { text: per === 'week' ? 'Week of' : 'Day' }), h('th', { class: 'num', text: 'Contact' }), h('th', { class: 'num', text: 'CV' }), prev ? h('th', { class: 'num', text: 'Period before' }) : null)),
    h('tbody', {}, ...series.map((d, i) => h('tr', {}, h('td', { text: shortDate(d.date) }), h('td', { class: 'num', text: d.enquiry }), h('td', { class: 'num', text: d.cv }), prev ? h('td', { class: 'num', text: prev[i] ?? 0 }) : null))))
  return h('div', { class: 'chart-wrap' },
    h('div', { class: 'panel-h' }, h('h3', { text: `Submissions per ${per}` }),
      h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'sw-enquiry' }), 'Contact form'), h('span', {}, h('i', { class: 'sw-cv' }), 'CV'), prev ? h('span', {}, h('i', { class: 'sw-prev' }), 'Period before') : null)),
    state.showTable ? table : h('div', { class: 'chart' }, h('div', { class: 'yax', 'aria-hidden': 'true' }, ...ticks.map((t) => h('span', { text: t }))), plot),
    h('button', { class: 'table-toggle', type: 'button', onclick: () => { state.showTable = !state.showTable; renderOverview() }, text: state.showTable ? 'Show as chart' : 'Show as table' }),
  )
}

function teamCard(o) {
  const best = (key, low = false) => {
    const rows = o.team.filter((t) => t[key] != null && (low || t[key] > 0))
    if (!rows.length) return null
    return rows.reduce((a, t) => ((low ? t[key] < a[key] : t[key] > a[key]) ? t : a)).name
  }
  const most = best('replies')
  const fastest = best('medianFirstHours', true)
  const winner = best('won')
  state.openTeam = state.openTeam ?? most
  return h('section', { class: 'panel team' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Team' }), h('span', { class: 'fine', text: `Last ${o.days} days` })),
    o.team.length ? h('div', { class: 'tbl', role: 'table', 'aria-label': 'Team performance' },
      h('div', { class: 'tr th', role: 'row' }, ...['Person', 'Replies', 'Owned', 'First reply', 'Won / lost'].map((t) => h('span', { role: 'columnheader', text: t }))),
      ...o.team.map((t) => {
        const open = state.openTeam === t.name
        return h('div', { class: `tr-wrap${open ? ' open' : ''}` },
          h('button', { class: 'tr', type: 'button', role: 'row', 'aria-expanded': String(open), onclick: () => { state.openTeam = open ? null : t.name; renderOverview() } },
            h('span', { class: 'who-cell', role: 'cell' }, h('span', { class: 'avatar xs', text: initials(t.name) }), h('span', { class: 'nm', text: t.name })),
            h('span', { role: 'cell' }, h('b', { class: 'pillnum dark', text: t.replies })),
            h('span', { role: 'cell' }, h('b', { class: 'pillnum', text: t.owned })),
            h('span', { role: 'cell', text: fmtHours(t.medianFirstHours) }),
            h('span', { role: 'cell' }, h('b', { class: 'pillnum ok', text: t.won }), ' ', h('span', { class: 'muted', text: t.lost })),
          ),
          open ? h('div', { class: 'tr-more' },
            h('div', { class: 'chips-row' },
              t.name === most ? h('span', { class: 'badge', text: 'Most replies' }) : null,
              t.name === fastest ? h('span', { class: 'badge', text: 'Fastest first reply' }) : null,
              t.name === winner ? h('span', { class: 'badge', text: 'Most wins' }) : null,
              t.open ? h('span', { class: 'badge soft', text: `${t.open} open` }) : null,
            ),
            h('div', { class: 'mini-stats' },
              h('div', {}, h('span', { text: 'First replies' }), h('b', { text: t.firstReplies })),
              h('div', {}, h('span', { text: 'Typical first reply' }), h('b', { text: fmtHours(t.medianFirstHours) })),
              h('div', {}, h('span', { text: 'Open now' }), h('b', { text: t.open })),
              h('div', {}, h('span', { text: 'Win rate' }), h('b', { text: t.won + t.lost ? `${pct(t.won, t.won + t.lost)}%` : '–' })),
            ),
          ) : null,
        )
      }),
    ) : h('p', { class: 'muted pad', text: 'Team figures appear once people start replying.' }),
  )
}

// ---------- coming next (features being planned) ----------
const ROADMAP = [
  { title: 'Job postings', area: 'Content', status: 'Live', text: 'Publish and close vacancies from the portal. Candidates apply through the CV form with the job chosen.' },
  { title: 'Form funnel analytics', area: 'Analytics', status: 'Live', text: 'How many visitors see each form, start filling it in and send it.' },
  { title: 'Assignment rules', area: 'Follow-up', status: 'Live', text: 'New submissions get an owner automatically: by type, service or career field, or in turn.' },
  { title: 'Bulk actions', area: 'Productivity', status: 'Live', text: 'Assign, move or set follow-ups for many submissions at once.' },
  { title: 'Website editor', area: 'Content', status: 'Live', text: 'Every page, article, service, setting and photo on the website, with drafts, history and one-click publishing.' },
  { title: 'Custom pages and sections', area: 'Content', status: 'Live', text: 'New pages and extra sections built from text, photos, cards, FAQs, videos and more.' },
  { title: 'Contacts, companies and activity', area: 'CRM', status: 'Live', text: 'A record for every person and organisation, with one timeline, and a log of who did what.' },
  { title: 'Roles and permissions', area: 'Security', status: 'Live', text: 'Your own roles from 23 permissions, exceptions for one person, end dates for temporary staff, and security rules for sign-in and passwords.' },
  { title: 'API and webhooks', area: 'Integrations', status: 'Live', text: 'API keys with scopes for other systems, and signed webhooks when submissions arrive or change.' },
  { title: 'Live preview', area: 'Content', status: 'Next', text: 'See a draft page exactly as it will look on the website before publishing.' },
  { title: 'Reply-time alerts', area: 'Follow-up', status: 'Next', text: 'Remind the owner by email or WhatsApp before a submission misses the reply target.' },
  { title: 'Two-step sign-in', area: 'Security', status: 'Next', text: 'A one-time code at sign-in, for extra protection of the portal.' },
  { title: 'Saved views', area: 'Productivity', status: 'Planned', text: 'Save a filtered list, such as “My open CVs in Finance”, and open it in one click.' },
  { title: 'Job description on the website', area: 'Content', status: 'Planned', text: 'A page for each job with the full description, ready for Google’s job search at build time.' },
  { title: 'Status page for senders', area: 'Self-service', status: 'Exploring', text: 'Candidates and clients check progress with their reference number, without emailing.' },
  { title: 'Meeting booking', area: 'Follow-up', status: 'Exploring', text: 'A booking link in replies. Booked calls appear on the submission and in the calendar.' },
  { title: 'Monthly report', area: 'Analytics', status: 'Exploring', text: 'A summary of submissions, reply times and wins, emailed to management each month.' },
]
const STATUS_CLASS = { Live: 'st-live', Next: 'st-next', Planned: 'st-planned', Exploring: 'st-exploring' }

function comingCard() {
  return h('section', { class: 'panel coming' },
    h('div', { class: 'panel-h' },
      h('h3', {}, icon('rocket'), 'Coming next to the portal'),
      h('a', { href: '#/roadmap', class: 'fine', text: 'See all planned features' })),
    h('div', { class: 'coming-row' }, ...ROADMAP.filter((f) => f.status === 'Next').map((f) => h('a', { class: 'feature', href: '#/roadmap' },
      h('span', { class: `st ${STATUS_CLASS[f.status]}`, text: f.status }),
      h('b', { text: f.title }),
      h('span', { class: 'muted', text: f.text }),
    ))),
  )
}

function renderRoadmap() {
  fill(document.getElementById('content'), h('div', { class: 'dash' },
    h('div', { class: 'dash-head' },
      h('div', {},
        h('h2', { class: 'dash-title', text: 'Coming next' }),
        h('p', { class: 'muted', text: 'What is ready, what comes next and what is being considered. Tell us what would help your team most.' })),
    ),
    h('div', { class: 'roadmap' }, ...['Live', 'Next', 'Planned', 'Exploring'].map((st) => h('section', { class: 'lane' },
      h('div', { class: 'lane-h' }, h('span', { class: `st ${STATUS_CLASS[st]}`, text: st }),
        h('span', { class: 'fine', text: st === 'Live' ? 'Ready to use' : st === 'Next' ? 'Being built next' : st === 'Planned' ? 'Agreed, later' : 'Ideas being looked at' })),
      ...ROADMAP.filter((f) => f.status === st).map((f) => h('article', { class: 'feature' },
        h('span', { class: 'area', text: f.area }),
        h('b', { text: f.title }),
        h('span', { class: 'muted', text: f.text }),
      )),
    ))),
  ))
}

// ---------- sub-tabs: one part of a long page at a time ----------
/**
 * tabs: [[id, label, () => nodes, badge?]]. The open tab is remembered per key.
 * Build heavy parts once outside and return them from the function, so unsaved input survives switching tabs.
 */
function subTabs(key, tabs, onShow) {
  state.sub = state.sub || {}
  tabs = tabs.filter(Boolean)
  const bar = h('div', { class: 'subtabs', role: 'tablist' })
  const body = h('div', { class: 'subtab-body' })
  const show = (id) => {
    state.sub[key] = id
    bar.querySelectorAll('[role=tab]').forEach((b) => { const on = b.dataset.id === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1 })
    const t = tabs.find((x) => x[0] === id)
    fill(body, t[2]())
    onShow?.(id)
  }
  tabs.forEach(([id, label, , badge]) => bar.append(h('button', { type: 'button', role: 'tab', 'data-id': id, onclick: () => show(id),
    onkeydown: (e) => {
      if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return
      const i = tabs.findIndex((x) => x[0] === id)
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length][0]
      show(next); bar.querySelector(`[data-id="${next}"]`)?.focus()
    } }, label, badge != null && badge !== '' ? h('span', { class: 'c', text: badge }) : null)))
  show(tabs.some((x) => x[0] === state.sub[key]) ? state.sub[key] : tabs[0][0])
  if (tabs.length === 1) bar.hidden = true
  return h('div', { class: 'subtabs-wrap' }, bar, body)
}

/**
 * Settings, grouped by what people come to do. One list feeds the Settings home cards, the list down
 * the side of the Settings page, the menu search and "Find a setting".
 * [group, label, icon, [[sub, label, search words]], who can see it, section, what it covers]
 */
const SETTINGS_SECTIONS = [['daily', 'Everyday'], ['portals', 'AI and portals'], ['tech', 'Technical']]
const SETTINGS_GROUPS = [
  ['general', 'General', 'gear', [['portal', 'Portal name', 'title brand'], ['display', 'Display', 'compact comfortable density page size'], ['navigation', 'Navigation menu', 'sidebar side menu groups items phone bar']],
    'settings.manage', 'daily', 'The portal’s name, how lists look, and the menu.'],
  ['inbox', 'Inbox & forms', 'inbox', [['forms', 'Website forms', 'contact cv open closed limit'], ['assignment', 'Assignment', 'assign owner round robin rotation'],
    ['inboxauto', 'Follow-ups & reply times', 'follow-up overdue reply target reminder promise hours'], ['alerts', 'Team alerts', 'who gets alerts notifications digest']],
    'settings.manage', 'daily', 'Which website forms are open, who handles each submission, follow-ups and team alerts.'],
  ['emails', 'Emails & templates', 'reply', [['all', 'All emails', 'confirmations acknowledgement automatic reply thank you signature reply templates quick replies canned answers candidate emails rejection regret unsuccessful invitation shortlist offer stage emails moved stage automatic interview time first name fill-ins']],
    'settings.manage', 'daily', 'What people get by email: confirmations, reply templates and emails to candidates.'],
  ['hiring', 'Hiring process', 'briefcase', [['stages', 'Stages', 'pipeline steps'], ['options', 'Job options', 'fields locations employment types work modes sources'], ['approval', 'Vacancy approval', 'approve publish'],
    ['appform', 'Application form', 'questions cv upload'], ['screening', 'Screening', 'criteria knockout shortlist'], ['interviews', 'Interviews', 'interview slots calendar'],
    ['assess', 'Scorecard', 'rating criteria assessment'], ['offers', 'Offers & onboarding', 'offer letter onboarding documents']],
    'settings.manage', 'daily', 'How vacancies are set up and approved, and the steps from application to offer.'],
  ['ai', 'AI assistant', 'spark', [['ai', 'Team assistant', 'claude anthropic key artificial intelligence suggestions pdf vacancy'],
    ['employer-ai', 'For employers', 'employer ai read adverts tasks tone daily limit approve']],
    'settings.manage', 'portals', 'All AI in one place: the team’s assistant and its Claude connection, and what employers may do with AI.'],
  // Admins only: the settings employers and job seekers have in their own portal, for any of them.
  ['portals', 'Employer & job seeker portals', 'globe', [['employer', 'Employer settings', 'logo company details signature hiring inbox reports'], ['employer-people', 'Employer people', 'email notifications copy'],
    ['features', 'Messaging & alerts', 'messages candidates whatsapp sms alerts quiet hours daily summary previews careers scorecards offer letters integrations'], ['seekers', 'Job seekers', 'job alerts applicant'], ['pages', 'Portal pages', 'menu hide rename']],
    'admin', 'portals', 'Each employer’s settings and people, what employers may use for messages and alerts, job seekers and the portal pages.'],
  ['email', 'Email & phone', 'mail', [['sender', 'Sender', 'from name address company test email'], ['sending', 'Sending', 'smtp resend brevo provider test mode'], ['receiving', 'Receiving', 'inbound replies'],
    ['phone', 'WhatsApp & SMS', 'whatsapp sms text africas talking twilio meta connection']],
    'settings.manage', 'tech', 'Every way the portal sends and receives: email, and the WhatsApp and SMS connection.'],
  ['people', 'Users & security', 'lock', [['defaults', 'User defaults', 'new users preferences'], ['security', 'Security', 'password sign-in lockout sessions inactive'], ['access', 'Who changes settings', 'admin only shared team permissions lock who can change settings']],
    'settings.manage', 'tech', 'Sign-in rules, passwords and sessions, and defaults for new people.'],
  ['integrations', 'API & integrations', 'link', [['keys', 'API keys', 'token'], ['webhooks', 'Webhooks', 'events callback'], ['api', 'API settings', 'rate limits'], ['reference', 'Reference', 'documentation docs'], ['website', 'Website connection', 'site github publishing']],
    'api.manage', 'tech', 'Connect other systems with keys and webhooks, and the website.'],
  ['data', 'Privacy & data', 'check', [['candidates', 'Candidates & privacy', 'applicant link blind screening reading cvs consent'], ['privacy', 'Keeping data', 'retention delete keep export cv files activity log talent pool months gdpr'], ['system', 'System', 'health status checks']],
    'settings.manage', 'tech', 'How long data is kept, candidates’ privacy, exports and system checks.'],
]
/** Old addresses of groups that were renamed or merged. */
const SETTINGS_OLD = { messages: 'emails', workflow: 'inbox', recruitment: 'hiring' }
/** The group a sub-tab is in. */
const settingsGroupOf = (sub) => SETTINGS_GROUPS.find((g) => g[3].some(([id]) => id === sub))?.[0]
/**
 * Who may change each Settings group (Users & security → Who changes settings): admins only,
 * people who manage settings (the default) or the whole team. Portals and integrations have fixed access.
 */
const SET_ACCESS_LEVELS = [['admin', 'Admins only'], ['managers', 'Settings managers'], ['team', 'Whole team']]
const settingAccess = (g) => state.settings?.settings?.settingsAccess?.[g] || 'managers'
const sharedSettings = () => Object.values(state.settings?.settings?.settingsAccess || {}).includes('team')
const SHAREABLE = ['general', 'inbox', 'emails', 'hiring', 'ai', 'email', 'people', 'data']
/** Can I change this group? */
function mayChangeGroup(g) {
  if (state.user?.role === 'admin') return true
  if (!SHAREABLE.includes(g)) return can(SETTINGS_GROUPS.find((x) => x[0] === g)?.[4] || 'admin')
  const l = settingAccess(g)
  return l === 'team' || (l === 'managers' && can('settings.manage'))
}
/** Groups I can open: the ones my permissions allow, and, once something is shared with the whole team, every shareable group (read-only where locked). */
const settingsAllowed = () => SETTINGS_GROUPS.filter((g) => can(g[4]) || (g[4] === 'settings.manage' && sharedSettings()))
const anySettings = () => can('settings.manage') || can('api.manage') || sharedSettings()
const lockedText = (g) => (settingAccess(g) === 'admin' || !SHAREABLE.includes(g) ? 'Only admins can change these settings.' : 'Only people who manage settings can change these.')
/** Keeps everything inside read-only (navigation still works), including parts drawn later. */
function lockInside(el) {
  const NAV = '[role=tab], .ts-sec, .ts-item, .ts .seg-ctl button, summary'
  const lock = () => el.querySelectorAll('input, textarea, select, button').forEach((x) => { if (!x.matches(NAV)) x.disabled = true })
  lock()
  new MutationObserver(lock).observe(el, { childList: true, subtree: true })
}

/** "Find a setting": every part of every group this person can open, matched on its name, group and search words. */
function settingsFinder(onPick, placeholder = 'Find a setting, e.g. password, WhatsApp, rejection email') {
  const index = settingsAllowed().flatMap(([g, gl, ic, subs]) => subs.map(([id, label, words]) => ({ g, id, label, gl, ic, hay: `${label} ${gl} ${words || ''}`.toLowerCase() })))
  const list = h('ul', { class: 'set-find-list', role: 'listbox', hidden: true })
  const input = h('input', { type: 'search', class: 'set-find-input', placeholder, 'aria-label': 'Find a setting', autocomplete: 'off' })
  const go = (x) => { state.sub = { ...(state.sub || {}), [`settings-${x.g}`]: x.id }; onPick?.(); location.hash = `#/settings/${x.g}/${x.id}` }
  const draw = () => {
    const q = input.value.trim().toLowerCase()
    const words = q.split(/\s+/).filter(Boolean)
    const hits = words.length ? index.filter((x) => words.every((w) => x.hay.includes(w))).slice(0, 8) : []
    list.hidden = !q
    fill(list, ...(hits.length ? hits.map((x, n) => h('li', {}, h('a', { href: `#/settings/${x.g}/${x.id}`, class: n === 0 ? 'first' : null, onclick: (e) => { e.preventDefault(); go(x) } },
      icon(x.ic), h('span', {}, h('b', { text: x.label }), h('small', { text: x.gl }))))) : [h('li', { class: 'none', text: 'Nothing matches. Try another word.' })]))
  }
  input.addEventListener('input', draw)
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const q = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean); const x = index.find((y) => q.every((w) => y.hay.includes(w))); if (x) { e.preventDefault(); go(x) } }
    if (e.key === 'Escape') { input.value = ''; draw() }
  })
  return h('div', { class: 'set-find' }, icon('search'), input, list)
}

/** Settings → General. */
function generalPanels(draft, touch, panel, note) {
  const g = draft.general = { ...(draft.general || {}) }
  const set = (k, v) => { g[k] = v; touch() }
  return {
    portal: panel('Portal', note,
      h('div', { class: 'pad grid-form' },
        fieldBox('Portal name', h('input', { value: g.portalName || '', maxlength: 60, oninput: (e) => set('portalName', e.target.value) }), 'Shown in the menu and the browser tab.'),
        h('div', {}))),
    display: panel('Display', null,
      h('div', { class: 'pad grid-form' },
        fieldBox('Layout for everyone', h('select', { onchange: (e) => set('defaultDensity', e.target.value) }, ...options([['compact', 'Compact: more on screen, less scrolling'], ['comfortable', 'Comfortable: more space']], g.defaultDensity)),
          'People can choose their own in My account → Preferences.'),
        h('div', {}))),
    navigation: navSettingsPanels(g, touch, panel),
  }
}

/** Settings → General → Navigation menu: look, behaviour, items and the phone bar. Changes show in the menu at once as a preview. */
function navSettingsPanels(g, touch, panel) {
  const n = g.nav = navCfg(g.nav)
  const preview = () => { state.navPreview = true; refreshNav(n) }
  const set = (k, v) => { n[k] = v; touch(); preview() }
  // The built-in menu, as this admin sees it, for default names and places.
  const model = navModel(navItem)
  const defs = {}
  const defGroups = {}
  model.forEach(([gk, gl, items]) => {
    defGroups[gk] = gl
    items.forEach((el) => {
      const a = navLink(el)
      defs[navKeyOf(el)] = { group: gk, label: a.querySelector('.lbl').textContent, ic: a.querySelector('svg')?.cloneNode(true),
        subs: [...el.querySelectorAll('.nav-subs [data-nav]')].map((s) => ({ key: s.dataset.nav, label: s.querySelector('.lbl').textContent })) }
    })
  })
  const groupName = (gk) => n.groups[gk]?.label || defGroups[gk] || 'Top of the menu'
  const entry = (bag, k) => (bag[k] = { ...(bag[k] || {}) })
  const tidy = (bag, k) => { if (bag[k] && !Object.keys(bag[k]).filter((x) => bag[k][x] !== undefined).length) delete bag[k] }
  const setEntry = (bag, k, field, v) => { const e = entry(bag, k); if (v === undefined || v === '' || v === false) delete e[field]; else e[field] = v; tidy(bag, k); touch(); preview() }

  const styleCard = (v, title, text, swatch) => h('label', { class: 'choice nav-style-pick' },
    h('input', { type: 'radio', name: 'nav-style', value: v, checked: n.style === v ? true : null, onchange: () => set('style', v) }),
    h('span', { class: `nav-swatch sw-${v}`, 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    h('span', {}, h('b', { text: title }), h('span', { class: 'fine', text })))
  const designCard = (v, title, text) => h('label', { class: 'choice nav-design-pick' },
    h('input', { type: 'radio', name: 'nav-design', value: v, checked: n.design === v ? true : null, onchange: () => set('design', v) }),
    h('span', { class: `nav-mock mk-${v}`, 'aria-hidden': 'true' }, h('i'), h('i', { class: 'on' }), h('i'), h('i')),
    h('span', {}, h('b', { text: title }), h('span', { class: 'fine', text })))
  const appearance = panel('Appearance', 'Changes show in the menu straight away. Save to keep them for everyone.',
    h('div', { class: 'pad stack' },
      h('b', { class: 'nav-pick-h', text: 'Design' }),
      h('div', { class: 'choice-grid four' },
        designCard('classic', 'Classic', 'Soft highlight on the page you are on.'),
        designCard('pills', 'Pills', 'Rounded, filled highlight.'),
        designCard('bar', 'Accent bar', 'A coloured bar beside the page you are on.'),
        designCard('float', 'Floating card', 'The menu sits on its own rounded card.')),
      h('b', { class: 'nav-pick-h', text: 'Colour' }),
      h('div', { class: 'choice-grid three' },
        styleCard('light', 'Light', 'White, with a thin line.'),
        styleCard('tint', 'Soft tint', 'A pale lilac panel.'),
        styleCard('brand', 'Avenyra purple', 'Dark menu, white text.')),
      h('div', { class: 'grid-form' },
        fieldBox('Menu width', h('select', { onchange: (e) => set('width', e.target.value) }, ...options([['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide: room for long names']], n.width)), 'On laptops and larger screens.'),
        h('div', {})),
      h('div', {},
        switchRow('Show icons', 'Icons are always shown when the menu is folded to icons only.', n.icons, (v) => set('icons', v)),
        switchRow('Show counts', 'The small bubbles, such as messages waiting for a reply.', n.counts, (v) => set('counts', v)),
        switchRow('Show group headings', 'Work, Recruitment, Website… Without headings every group stays open.', n.heads, (v) => set('heads', v)))))

  const behaviour = panel('Behaviour', null,
    h('div', { class: 'pad stack' },
      h('div', { class: 'grid-form' },
        fieldBox('When someone signs in, groups are', h('select', { onchange: (e) => { g.navGroups = e.target.value; n.groupsReset = new Date().toISOString(); touch(); preview() } },
          ...options([['current', 'Only the one you are in (opening one closes the others)'], ['open', 'All open'], ['closed', 'All closed']], g.navGroups || 'current')),
          'Applies to everyone when you save. After that, the menu remembers the groups each person opens or closes.'),
        h('div', {})),
      h('div', {},
        switchRow('People can fold groups', 'Click a heading to open or close its group.', n.foldable, (v) => set('foldable', v)),
        switchRow('Start with the menu folded to icons', 'For new devices on laptops and desktops. Anyone can widen it again with the button at the top of the menu.', n.startMini, (v) => set('startMini', v)),
        switchRow('Show “Coming next”', 'The link to upcoming features at the foot of the menu.', n.roadmap, (v) => set('roadmap', v)))))

  // Items: grouped, in the menu's order, hidden ones included.
  const itemsBox = h('div', { class: 'nav-edit' })
  const layout = () => navArrange(model.map(([k, l, items]) => [k, l, items.map((el) => el.cloneNode(true))]), n, true).map(([gk, , items]) => [gk, items.map(navKeyOf)])
  const commit = (lay) => {
    n.order = lay.flatMap(([, keys]) => keys)
    n.groupOrder = lay.map(([gk]) => gk)
    lay.forEach(([gk, keys]) => keys.forEach((k) => setEntryQuiet(k, gk)))
    touch(); preview(); drawItems()
  }
  const setEntryQuiet = (k, gk) => { const e = entry(n.items, k); if (gk === defs[k]?.group) delete e.group; else e.group = gk; tidy(n.items, k) }
  const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return false; [arr[i], arr[j]] = [arr[j], arr[i]]; return true }
  const arrowBtn = (dir, label, disabled, fn) => h('button', { class: 'icon-btn sm', type: 'button', title: label, 'aria-label': label, disabled: disabled ? true : null, onclick: fn }, h('span', { 'aria-hidden': 'true', text: dir }))
  function drawItems() {
    const lay = layout()
    const groupKeys = lay.map(([gk]) => gk)
    fill(itemsBox, ...lay.map(([gk, keys], gi) => {
      const gHidden = !!n.groups[gk]?.hidden
      return h('div', { class: `nav-edit-group${gHidden ? ' is-hidden' : ''}` },
        h('div', { class: 'nav-edit-head' },
          defGroups[gk] ? h('input', { class: 'nav-edit-name', value: n.groups[gk]?.label || '', placeholder: defGroups[gk], maxlength: 40, 'aria-label': `Name of the ${defGroups[gk]} group`, onchange: (e) => setEntry(n.groups, gk, 'label', e.target.value.trim()) })
            : h('b', { class: 'nav-edit-top', text: 'Top of the menu (no heading)' }),
          h('span', { class: 'nav-edit-tools' },
            arrowBtn('↑', 'Move this group up', gi === 0, () => { const l = layout(); if (move(l, gi, -1)) commit(l) }),
            arrowBtn('↓', 'Move this group down', gi === lay.length - 1, () => { const l = layout(); if (move(l, gi, 1)) commit(l) }),
            gk === 'home' ? h('span', { class: 'nav-edit-sw' }) : h('label', { class: 'nav-edit-sw', title: gHidden ? 'Hidden from the menu' : 'Shown in the menu' },
              h('input', { type: 'checkbox', role: 'switch', checked: gHidden ? null : true, 'aria-label': `Show the ${groupName(gk)} group`, onchange: (e) => { setEntry(n.groups, gk, 'hidden', !e.target.checked); drawItems() } })))),
        keys.length ? null : h('p', { class: 'fine nav-edit-empty', text: 'Nothing here. Move an item into this group, or hide it.' }),
        ...keys.map((k, i) => {
          const d = defs[k]
          const hid = !!n.items[k]?.hidden && !NAV_KEEP.has(k)
          return h('div', { class: `nav-edit-item${hid ? ' is-hidden' : ''}` },
            h('div', { class: 'nav-edit-row' },
              h('span', { class: 'nav-edit-ic', 'aria-hidden': 'true' }, d.ic?.cloneNode(true)),
              h('input', { value: n.items[k]?.label || '', placeholder: d.label, maxlength: 40, 'aria-label': `Name for ${d.label}`, onchange: (e) => setEntry(n.items, k, 'label', e.target.value.trim()) }),
              h('select', { 'aria-label': `Group for ${d.label}`, onchange: (e) => { const l = layout(); const from = l.find(([g2]) => g2 === gk); from[1] = from[1].filter((x) => x !== k); l.find(([g2]) => g2 === e.target.value)[1].push(k); commit(l) } },
                ...groupKeys.map((g2) => h('option', { value: g2, selected: g2 === gk ? true : null, text: groupName(g2) }))),
              h('span', { class: 'nav-edit-tools' },
                arrowBtn('↑', `Move ${d.label} up`, i === 0, () => { const l = layout(); if (move(l[gi][1], i, -1)) commit(l) }),
                arrowBtn('↓', `Move ${d.label} down`, i === keys.length - 1, () => { const l = layout(); if (move(l[gi][1], i, 1)) commit(l) }),
                h('label', { class: 'nav-edit-sw', title: NAV_KEEP.has(k) ? 'Always shown, so the settings stay within reach' : hid ? 'Hidden from the menu' : 'Shown in the menu' },
                  h('input', { type: 'checkbox', role: 'switch', checked: hid ? null : true, disabled: NAV_KEEP.has(k) ? true : null, 'aria-label': `Show ${d.label}`, onchange: (e) => { setEntry(n.items, k, 'hidden', !e.target.checked); drawItems() } })))),
            d.subs.length ? h('div', { class: 'nav-edit-subs' }, ...d.subs.map((sb) => {
              const sh = !!n.items[sb.key]?.hidden
              return h('div', { class: `nav-edit-row sub${sh ? ' is-hidden' : ''}` },
                h('span', { class: 'sub-dot', 'aria-hidden': 'true' }),
                h('input', { value: n.items[sb.key]?.label || '', placeholder: sb.label, maxlength: 40, 'aria-label': `Name for ${sb.label}`, onchange: (e) => setEntry(n.items, sb.key, 'label', e.target.value.trim()) }),
                h('span', {}),
                h('span', { class: 'nav-edit-tools' },
                  h('label', { class: 'nav-edit-sw', title: sh ? 'Hidden from the menu' : 'Shown in the menu' },
                    h('input', { type: 'checkbox', role: 'switch', checked: sh ? null : true, 'aria-label': `Show ${sb.label}`, onchange: (e) => { setEntry(n.items, sb.key, 'hidden', !e.target.checked); drawItems() } }))))
            })) : null)
        }))
    }))
  }
  drawItems()
  const items = panel('Menu items', 'Rename, hide, reorder, or move an item to another group. Leave a name empty to use the usual one.',
    h('div', { class: 'pad stack' },
      h('p', { class: 'fine', text: 'People only see the items their role allows. Hiding an item takes it out of the menu, but people with access can still open it from search or a link.' }),
      itemsBox,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => {
        if (!confirm('Put every menu item and group back to its usual name, place and visibility?')) return
        n.items = {}; n.groups = {}; n.order = []; n.groupOrder = []; touch(); preview(); drawItems()
      } }, 'Reset menu items'))))

  // Phone bar: pick up to four.
  const phoneBox = h('div', { class: 'phone-pick' })
  const phoneNote = h('p', { class: 'fine' })
  const candidates = Object.keys(defs).filter((k) => !defs[k].subs.length || true)
  function drawPhone() {
    const chosen = n.phone.length ? n.phone : NAV_PHONE_DEFAULT.filter((k) => defs[k]).slice(0, 4)
    phoneNote.textContent = `${chosen.length} of 4 chosen${n.phone.length ? '' : ' (the usual choice)'}. Menu is always last and opens the whole menu.`
    fill(phoneBox, ...candidates.map((k) => {
      const on = chosen.includes(k)
      return h('label', { class: `phone-chip${on ? ' on' : ''}` },
        h('input', { type: 'checkbox', checked: on ? true : null, disabled: !on && chosen.length >= 4 ? true : null, onchange: (e) => {
          const next = e.target.checked ? [...chosen, k] : chosen.filter((x) => x !== k)
          set('phone', next.slice(0, 4)); drawPhone()
        } }),
        defs[k].ic?.cloneNode(true), h('span', { text: n.items[k]?.label || defs[k].label }),
        on ? h('b', { class: 'phone-n', text: String(chosen.indexOf(k) + 1) }) : null)
    }))
  }
  drawPhone()
  const phone = panel('Phone bar', 'The bar at the bottom of the screen on phones.',
    h('div', { class: 'pad stack' }, phoneNote, phoneBox,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { set('phone', []); drawPhone() } }, 'Use the usual choice'))))
  return [appearance, behaviour, items, phone]
}

/** Settings → Inbox & forms → Website forms. */
function intakePanel(draft, touch, panel, note) {
  const x = draft.intake = { ...(draft.intake || {}) }
  const set = (k, v) => { x[k] = v; touch() }
  return panel('Website forms', note,
    h('div', { class: 'pad stack' },
      h('div', {},
        switchRow('Contact form is open', 'When off, the website shows the message below instead of sending.', x.contactOpen !== false, (v) => set('contactOpen', v)),
        switchRow('CV form is open', 'Also stops job applications.', x.cvOpen !== false, (v) => set('cvOpen', v))),
      h('div', { class: 'grid-form' },
        h('div', { class: 'span-2' }, fieldBox('Message when a form is closed', h('input', { value: x.closedMessage || '', maxlength: 200, oninput: (e) => set('closedMessage', e.target.value) }))),
        fieldBox('Most submissions per hour from one connection', h('input', { type: 'number', min: 1, max: 500, value: x.perHour, oninput: (e) => set('perHour', Number(e.target.value)) }), 'Stops floods of spam. 20 suits an office sharing one connection.'),
        fieldBox('Largest CV file (MB)', h('input', { type: 'number', min: 1, max: 20, value: x.cvMaxMb, oninput: (e) => set('cvMaxMb', Number(e.target.value)) })),
        h('div', { class: 'span-2' }, fieldBox('More website addresses allowed to send forms', h('textarea', { rows: 2, placeholder: 'https://staging.avenyraglobal.com', oninput: (e) => set('extraOrigins', e.target.value.split(/[\s,;]+/).filter(Boolean)) }, (x.extraOrigins || []).join('\n')),
          'One per line, besides the main website. For a staging or test site.')))))
}

/** Settings → People → User defaults. */
function userDefaultsPanel(draft, touch, panel, note) {
  const x = draft.userDefaults = { ...(draft.userDefaults || {}) }
  const set = (k, v) => { x[k] = v; touch() }
  const roleSel = h('select', { onchange: (e) => set('defaultRole', e.target.value) }, ...options([[x.defaultRole, x.defaultRole]], x.defaultRole))
  ;(state.roles ? Promise.resolve() : loadRoles().catch(() => {})).then(() => {
    const list = state.roles?.filter((r) => r.key !== 'admin') || [{ key: 'staff', name: 'Staff' }]
    fill(roleSel, ...options(list.map((r) => [r.key, r.name]), x.defaultRole))
  })
  return panel('User defaults', note,
    h('div', { class: 'pad stack' },
      h('div', { class: 'grid-form' },
        fieldBox('Role chosen first when inviting', roleSel),
        fieldBox('Who appears in “Owner” lists', h('select', { onchange: (e) => set('ownerList', e.target.value) }, ...options([['everyone', 'Everyone active'], ['editors', 'Only people who can change submissions']], x.ownerList))),
        h('div', { class: 'span-2' }, fieldBox('Note added to invitation emails (optional)', h('textarea', { rows: 3, maxlength: 600, placeholder: 'For example: Start with the Contact form tab. Questions? Ask Sam.', oninput: (e) => set('inviteNote', e.target.value) }, x.inviteNote || '')))),
      switchRow('People can change their own name, job title and phone', 'When off, only people who manage users can change them.', x.selfEdit !== false, (v) => set('selfEdit', v))))
}

/** Settings → Integrations → API settings. */
function apiSettingsPanel(draft, touch, panel, note) {
  const x = draft.api = { ...(draft.api || {}) }
  const set = (k, v) => { x[k] = v; touch() }
  return panel('API settings', note,
    h('div', { class: 'pad stack' },
      switchRow('API is on', 'When off, every API key is refused straight away. Webhooks keep working.', x.enabled !== false, (v) => set('enabled', v)),
      h('div', { class: 'grid-form' },
        fieldBox('Requests per minute, per key', h('input', { type: 'number', min: 1, max: 600, value: x.perMinute, oninput: (e) => set('perMinute', Number(e.target.value)) })),
        fieldBox('Longest a key can work', h('select', { onchange: (e) => set('maxKeyDays', Number(e.target.value)) }, ...options([[90, '90 days'], [180, '6 months'], [365, '1 year'], [730, '2 years'], [0, 'No limit']], x.maxKeyDays))),
        fieldBox('Switch off a webhook after', h('select', { onchange: (e) => set('webhookFailures', Number(e.target.value)) }, ...options([[5, '5 failures in a row'], [20, '20 failures in a row'], [100, '100 failures in a row'], [0, 'Never']], x.webhookFailures))))))
}

// ---------- Settings → Integrations: API keys, webhooks, reference ----------
async function loadIntegrations(force = false) {
  if (!state.integ || force) state.integ = await call('/api/integrations')
  return state.integ
}

/** Shows a secret once, with a copy button. */
function showSecretOnce(title, secret, note) {
  const input = h('input', { value: secret, readonly: true, 'aria-label': title })
  openModal(title, h('div', { class: 'stack' },
    h('p', { class: 'status-line warn' }, 'Copy it now: it is shown only this once.'),
    h('div', { class: 'copy' }, input, h('button', { class: 'btn btn-small', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(secret); toast('Copied') } catch { input.select() } }, text: 'Copy' })),
    note ? h('p', { class: 'fine', text: note }) : null))
}

const keyState = { active: ['', 'Active'], expired: ['off', 'Expired'], revoked: ['off', 'Revoked'] }

async function renderIntegrations(box, part) {
  let d
  try { d = await loadIntegrations() } catch (e) { fill(box, h('p', { class: 'error pad', text: e.message })); return }
  const redraw = async () => { await loadIntegrations(true); renderIntegrations(box, part) }
  const checks = (list, chosen) => h('div', { class: 'check-list' }, ...list.map((x) => h('label', { class: 'perm-check' },
    h('input', { type: 'checkbox', value: x.key, checked: chosen.includes(x.key) ? true : null }), h('span', {}, h('b', { text: x.key }), h('span', { class: 'fine', text: x.label })))))
  const picked = (el) => [...el.querySelectorAll('input[type=checkbox]:checked')].map((c) => c.value)

  if (part === 'keys') {
    const max = d.settings.maxKeyDays
    const life = [[30, '30 days'], [90, '90 days'], [180, '6 months'], [365, '1 year'], [730, '2 years'], [0, 'No end date']].filter(([v]) => !max || (v && v <= max))
    const name = h('input', { maxlength: 60, placeholder: 'For example: Finance dashboard' })
    const days = h('select', {}, ...options(life, life.find(([v]) => v === 90)?.[0] ?? life[0]?.[0]))
    const ipBox = h('input', { placeholder: 'Optional: 203.0.113.10, 198.51.100.7' })
    const scopeBox = checks(d.scopes, ['submissions:read'])
    const form = h('div', { class: 'stack' },
      h('div', { class: 'grid-form' }, fieldBox('Name', name, 'What will use it, so you know which key to revoke.'), fieldBox('Works for', days),
        h('div', { class: 'span-2' }, fieldBox('Only from these IP addresses', ipBox, 'Leave empty to allow any address.'))),
      h('b', { class: 'fine', text: 'What the key can do' }), scopeBox,
      h('div', {}, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => act(async () => {
        const r = await call('/api/integrations/keys', { method: 'POST', body: JSON.stringify({ name: name.value, days: Number(days.value), scopes: picked(scopeBox), allowedIps: ipBox.value }) })
        showSecretOnce('Your new API key', r.token, `Send it as: Authorization: Bearer ${r.token.slice(0, 12)}…`)
      }, 'API key created', redraw) }, 'Create key')))
    const keys = d.keys
    fill(box,
      !d.settings.enabled ? h('p', { class: 'status-line warn' }, 'The API is switched off, so every key is refused. Turn it on under API settings.') : null,
      h('details', { class: 'invite-box', open: keys.length ? null : true }, h('summary', {}, '+ New API key'), h('div', { class: 'invite-body' }, form)),
      keys.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable static' },
        h('thead', {}, h('tr', {}, ...['Key', 'Can do', 'Last used', 'Ends', ''].map((t) => h('th', { text: t })))),
        h('tbody', {}, ...keys.map((k) => h('tr', { class: k.state === 'active' ? '' : 'off' },
          h('td', {}, h('b', { text: k.name }), h('span', { class: 'fine block', text: `${k.prefix}… · by ${k.createdBy || '–'}, ${agoLong(k.createdAt)}` }), h('span', { class: `dot-status ${keyState[k.state][0]}`, text: keyState[k.state][1] })),
          h('td', {}, ...k.scopes.map((s) => h('span', { class: 'chip', text: s })), k.allowedIps.length ? h('span', { class: 'fine block', text: `Only ${k.allowedIps.join(', ')}` }) : null),
          h('td', {}, k.lastUsedAt ? agoLong(k.lastUsedAt) : 'Never', k.uses ? h('span', { class: 'fine block', text: `${k.uses} request${k.uses === 1 ? '' : 's'}${k.lastUsedIp ? ` · ${k.lastUsedIp}` : ''}` }) : null),
          h('td', { text: k.revokedAt ? `Revoked ${agoLong(k.revokedAt)}` : k.expiresAt ? new Date(k.expiresAt).toLocaleDateString('en-GB') : 'No end date' }),
          h('td', { class: 'actions' }, k.state === 'revoked' ? null : h('span', { class: 'btn-row' },
            h('button', { class: 'link-btn', type: 'button', onclick: () => {
              const sb = checks(d.scopes, k.scopes)
              const nm = h('input', { value: k.name, maxlength: 60 })
              const ip = h('input', { value: k.allowedIps.join(', ') })
              const close = openModal(`Edit “${k.name}”`, h('div', { class: 'stack' }, fieldBox('Name', nm), fieldBox('Only from these IP addresses', ip), h('b', { class: 'fine', text: 'What the key can do' }), sb,
                h('div', {}, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => act(async () => { await call(`/api/integrations/keys/${k.id}`, { method: 'PATCH', body: JSON.stringify({ name: nm.value, scopes: picked(sb), allowedIps: ip.value }) }); close() }, 'Key saved', redraw) }, 'Save'))), true)
            }, text: 'Edit' }),
            h('button', { class: 'link-btn danger', type: 'button', onclick: () => { if (confirm(`Revoke “${k.name}”? Anything using it stops working straight away.`)) act(() => call(`/api/integrations/keys/${k.id}`, { method: 'DELETE' }), 'Key revoked', redraw) }, text: 'Revoke' }))))))))
        : h('p', { class: 'muted', text: 'No API keys yet.' }))
    return
  }

  if (part === 'webhooks') {
    const name = h('input', { maxlength: 60, placeholder: 'For example: Slack alerts' })
    const url = h('input', { type: 'url', placeholder: 'https://example.com/hooks/avenyra' })
    const evBox = checks(d.events, ['submission.created'])
    const form = h('div', { class: 'stack' },
      h('div', { class: 'grid-form' }, fieldBox('Name', name), fieldBox('Address (https)', url)),
      h('b', { class: 'fine', text: 'Send when' }), evBox,
      h('div', {}, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => act(async () => {
        const r = await call('/api/integrations/webhooks', { method: 'POST', body: JSON.stringify({ name: name.value, url: url.value, events: picked(evBox) }) })
        showSecretOnce('Signing secret', r.secret, 'Use it to check the X-Avenyra-Signature header on each delivery (see Reference).')
      }, 'Webhook added', redraw) }, 'Add webhook')))
    const deliveries = async (w) => {
      const body = h('div', {}, h('p', { class: 'muted', text: 'Loading…' }))
      openModal(`Deliveries: ${w.name}`, body, true)
      try {
        const r = await call(`/api/integrations/webhooks/${w.id}/deliveries`)
        fill(body, r.deliveries.length ? h('ul', { class: 'mlist' }, ...r.deliveries.map((x) => h('li', {},
          h('span', { class: `dot-status ${x.ok ? '' : 'off'}`, text: x.ok ? 'OK' : 'Failed' }),
          h('div', { class: 'ml-main' }, h('b', { text: x.event }), h('span', { class: 'fine', text: `${full(x.created_at)} · ${x.status ? `HTTP ${x.status}` : 'no answer'} · ${x.ms} ms${x.error ? ` · ${x.error}` : ''}` })))))
          : h('p', { class: 'muted', text: 'Nothing sent yet.' }))
      } catch (e) { fill(body, h('p', { class: 'error', text: e.message })) }
    }
    fill(box,
      h('details', { class: 'invite-box', open: d.webhooks.length ? null : true }, h('summary', {}, '+ New webhook'), h('div', { class: 'invite-body' }, form)),
      d.webhooks.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable static' },
        h('thead', {}, h('tr', {}, ...['Webhook', 'Events', 'Last delivery', 'On', ''].map((t) => h('th', { text: t })))),
        h('tbody', {}, ...d.webhooks.map((w) => h('tr', { class: w.active ? '' : 'off' },
          h('td', {}, h('b', { text: w.name }), h('span', { class: 'fine block', text: w.url })),
          h('td', {}, ...w.events.map((e) => h('span', { class: 'chip', text: e }))),
          h('td', {}, w.lastAt ? h('span', { class: `dot-status ${w.lastError ? 'off' : ''}`, text: w.lastError ? `Failed: ${w.lastError}` : `OK (${w.lastStatus})` }) : h('span', { class: 'muted', text: 'Not yet' }),
            w.lastAt ? h('span', { class: 'fine block', text: `${agoLong(w.lastAt)}${w.failures ? ` · ${w.failures} failed in a row` : ''}` }) : null),
          h('td', {}, h('input', { type: 'checkbox', role: 'switch', 'aria-label': `${w.name} on`, checked: w.active ? true : null, onchange: (e) => act(() => call(`/api/integrations/webhooks/${w.id}`, { method: 'PATCH', body: JSON.stringify({ active: e.target.checked }) }), e.target.checked ? 'Turned on' : 'Turned off', redraw) })),
          h('td', { class: 'actions' }, h('span', { class: 'btn-row' },
            h('button', { class: 'link-btn', type: 'button', onclick: () => act(async () => { const r = await call(`/api/integrations/webhooks/${w.id}/test`, { method: 'POST', body: '{}' }); toast(r.delivery.ok ? `Test delivered (HTTP ${r.delivery.status}, ${r.delivery.ms} ms)` : `Test failed: ${r.delivery.error}`, !r.delivery.ok) }, null, redraw), text: 'Test' }),
            h('button', { class: 'link-btn', type: 'button', onclick: () => deliveries(w), text: 'Deliveries' }),
            h('button', { class: 'link-btn', type: 'button', onclick: () => {
              const nm = h('input', { value: w.name, maxlength: 60 }); const u = h('input', { type: 'url', value: w.url }); const eb = checks(d.events, w.events)
              const close = openModal(`Edit “${w.name}”`, h('div', { class: 'stack' }, fieldBox('Name', nm), fieldBox('Address (https)', u), h('b', { class: 'fine', text: 'Send when' }), eb,
                h('div', { class: 'btn-row' },
                  h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => act(async () => { await call(`/api/integrations/webhooks/${w.id}`, { method: 'PATCH', body: JSON.stringify({ name: nm.value, url: u.value, events: picked(eb) }) }); close() }, 'Webhook saved', redraw) }, 'Save'),
                  h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { if (confirm('Make a new signing secret? The old one stops working straight away.')) act(async () => { const r = await call(`/api/integrations/webhooks/${w.id}/secret`, { method: 'POST', body: '{}' }); close(); showSecretOnce('New signing secret', r.secret) }) } }, 'New signing secret'),
                  h('button', { class: 'link-btn danger', type: 'button', onclick: () => { if (confirm(`Delete “${w.name}”?`)) act(async () => { await call(`/api/integrations/webhooks/${w.id}`, { method: 'DELETE' }); close() }, 'Webhook deleted', redraw) } }, 'Delete'))), true)
            }, text: 'Edit' }))))))))
        : h('p', { class: 'muted', text: 'No webhooks yet.' }))
    return
  }

  if (part === 'reference') {
    const base = d.baseUrl
    const code = (text) => h('pre', { class: 'code' }, h('code', { text }))
    const rows = [
      ['GET', '/ping', '–', 'Check the key works. Answers with its name and scopes.'],
      ['GET', '/submissions', 'submissions:read', 'Newest first. Filters: form=enquiry|cv, status, owner, since=2026-01-01, limit (≤200), before=<id> for the next page.'],
      ['GET', '/submissions/{ref}', 'submissions:read', 'One submission with its emails and notes.'],
      ['PATCH', '/submissions/{ref}', 'submissions:write', 'JSON with status, owner and/or follow_up_on (YYYY-MM-DD).'],
      ['GET', '/contacts', 'contacts:read', 'People. Filter: q (name, email or organisation).'],
      ['GET', '/companies', 'contacts:read', 'Organisations.'],
      ['GET', '/jobs', 'jobs:read', 'All jobs with applicant counts. Filter: status=draft|open|closed.'],
      ['GET', '/activity', 'activity:read', 'The activity log, newest first. Paging: before=<id>.'],
    ]
    fill(box, h('div', { class: 'stack' },
      h('dl', { class: 'facts cols' },
        h('div', {}, h('dt', { text: 'Base address' }), h('dd', { text: base })),
        h('div', {}, h('dt', { text: 'Limit' }), h('dd', { text: `${d.settings.perMinute} requests a minute per key` }))),
      h('h4', { class: 'ref-h', text: 'Sign in with your key' }),
      code(`curl ${base}/submissions?status=new \\\n  -H "Authorization: Bearer avk_…"`),
      h('h4', { class: 'ref-h', text: 'Endpoints' }),
      h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable static' },
        h('thead', {}, h('tr', {}, ...['', 'Path', 'Scope', 'What it does'].map((t) => h('th', { text: t })))),
        h('tbody', {}, ...rows.map(([m, p, s, t]) => h('tr', {}, h('td', {}, h('span', { class: `chip ${m === 'GET' ? '' : 'warm'}`, text: m })), h('td', {}, h('code', { text: p })), h('td', {}, h('code', { text: s })), h('td', { text: t })))))),
      h('p', { class: 'fine', text: 'Answers are JSON: { ok: true, … } or { ok: false, error }. Status codes: 401 wrong or expired key, 403 missing scope or address, 404 not found, 429 too many requests (wait a minute).' }),
      h('h4', { class: 'ref-h', text: 'Webhooks' }),
      h('p', { class: 'fine', text: 'Each event is a POST with a JSON body. Answer with any 2xx status within 8 seconds. Headers: X-Avenyra-Event, X-Avenyra-Delivery (a unique id) and X-Avenyra-Signature.' }),
      code(`{\n  "id": "dlv_…",\n  "event": "submission.created",\n  "created_at": "2026-12-06T08:00:00.000Z",\n  "data": { "ref": "AVG-1042", "form": "enquiry", "name": "…", "email": "…" }\n}`),
      h('p', { class: 'fine', text: 'Check the signature (Node.js):' }),
      code(`const crypto = require('crypto')\nconst expected = 'sha256=' + crypto.createHmac('sha256', SECRET).update(rawBody).digest('hex')\nconst ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers['x-avenyra-signature']))`),
      h('p', { class: 'fine', text: `Events: ${d.events.map((e) => e.key).join(', ')}, and ping (the Test button).` })))
  }
}

// ---------- settings ----------
const SETTINGS_TABS = [
  ['email', 'Email', 'mail'], ['alerts', 'Alerts', 'inbox'], ['messages', 'Messages', 'reply'], ['templates', 'Templates', 'file'],
  ['assignment', 'Assignment', 'users'], ['security', 'Security', 'lock'], ['website', 'Connection', 'home'], ['data', 'Data & privacy', 'check'], ['system', 'System', 'gear'],
]

async function renderSettings() {
  const box = document.getElementById('content')
  await loadSettings(5000)
  if (!anySettings()) { fill(box, emptyCard('You don’t have access to portal settings.')); return }
  if (state.page !== 'settings' || !state.settings) return
  const { settings: saved, defaults: defs, meta } = state.settings
  const draft = JSON.parse(JSON.stringify(saved))
  let dirty = false
  const bar = h('div', { class: 'save-bar', hidden: true },
    h('span', { text: 'You have unsaved changes.' }),
    h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { dirty = false; renderSettings() }, text: 'Discard' }),
    h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: saveAll, text: 'Save changes' }))
  const touch = () => { dirty = true; bar.hidden = false; renderPreview() }
  async function saveAll() {
    try {
      // Only what was changed here, so settings someone else changed meanwhile (or ones I can't change) are left alone.
      const change = Object.fromEntries(Object.entries(draft).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(saved[k])))
      const res = await call('/api/settings', { method: 'PUT', body: JSON.stringify(change) })
      state.settings.settings = res.settings
      dirty = false
      toast('Settings saved')
      applyDensity(); renderFrame(); updateNav()
      await renderSettings()
    } catch (x) { toast(x.message, true) }
  }
  const lines = (arr) => (arr || []).join('\n')
  const parseLines = (v) => v.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean)
  const input = (lbl, value, onInput, extra = {}) => h('label', { class: 'field' }, lbl, h('input', { value: value ?? '', ...extra, oninput: (e) => { onInput(e.target.value); touch() } }))
  const area = (lbl, value, onInput, extra = {}) => h('label', { class: 'field' }, lbl, h('textarea', { ...extra, oninput: (e) => { onInput(e.target.value); touch() } }, value ?? ''))
  const hint = (text) => h('p', { class: 'fine hint-under', text })
  const updatedNote = (...keys) => {
    const u = keys.map((k) => meta.updated[k]).filter(Boolean).sort((a, b) => (a.at < b.at ? 1 : -1))[0]
    return u ? h('span', { class: 'fine', text: `Changed ${agoLong(u.at)} by ${u.by}` }) : h('span', { class: 'fine', text: 'Using the defaults' })
  }
  const panel = (title, note, ...body) => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: title }), note), ...body)
  const chips = (getEl) => h('div', { class: 'ph-chips' }, h('span', { class: 'fine', text: 'Insert:' }), ...meta.placeholders.map((p) => h('button', { type: 'button', onclick: () => {
    const el = getEl(); if (!el) return
    const [a, b] = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length]
    el.value = el.value.slice(0, a) + p + el.value.slice(b)
    el.dispatchEvent(new Event('input')); el.focus(); el.setSelectionRange(a + p.length, a + p.length)
  }, text: p })))
  const formSwitch = (current, onPick) => {
    const group = h('div', { class: 'seg-ctl mini', role: 'group' })
    for (const f of ['enquiry', 'cv']) group.append(h('button', { type: 'button', 'aria-pressed': String(current === f), onclick: (e) => {
      group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); onPick(f)
    } }, f === 'cv' ? 'CV form' : 'Contact form'))
    return group
  }

  function renderPreview() { /* the template editor draws its own preview */ }

  // ---- Tab contents ----
  const connBox = h('div', { class: 'stack' }, h('p', { class: 'muted pad', text: 'Loading…' }))
  const inboundBox = h('div', {}, h('p', { class: 'muted pad', text: 'Checking…' }))
  const websiteBox = h('div', { class: 'stack' })
  const systemBox = h('div', { class: 'stack' })

  const tabs = {
    email: [
      panel('Sender', updatedNote('senderName', 'senderEmail'),
        h('div', { class: 'pad grid-form' },
          input('Sender name', draft.senderName, (v) => { draft.senderName = v }, { maxlength: 80 }),
          h('div', {}, input('Sender email', draft.senderEmail, (v) => { draft.senderEmail = v }, { type: 'email' }),
            hint(meta.verifiedDomain ? `Must end in @${meta.verifiedDomain}.` : 'Must be on a domain you can send from.')),
          h('div', { class: 'span-2 row-between' },
            h('span', { class: 'fine', text: 'Sends a sample confirmation to your own address, using the saved settings.' }),
            h('span', { class: 'btn-row' }, ...['enquiry', 'cv', 'apply'].map((f) => h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => {
              if (dirty) { toast('Save your changes first, then send the test.', true); return }
              try { const res = await call('/api/settings/test', { method: 'POST', body: JSON.stringify({ form: f }) }); toast(res.delivery === 'logged' ? `Test saved for ${res.to} (test mode: not sent)` : `Test email sent to ${res.to}`) } catch (x) { toast(x.message, true) }
            } }, icon('mail'), `Test ${f === 'cv' ? 'CV' : f === 'apply' ? 'application' : 'contact'} email`))),
          ),
        )),
      panel('Sending: how emails go out', null, connBox),
      panel('Receiving: replies coming back in', null, inboundBox),
    ],
    alerts: [
      panel('Who gets alerts', updatedNote('teamEmails', 'contactEmails', 'cvEmails', 'digest'),
        h('div', { class: 'pad grid-form' },
          h('div', { class: 'span-2' }, area('Team: alerts and the daily digest', lines(draft.teamEmails), (v) => { draft.teamEmails = parseLines(v) }, { rows: 2 }), hint('One address per line. Replies these people send from their mailbox go on to the visitor.')),
          h('div', {}, area('Contact form alerts (optional)', lines(draft.contactEmails), (v) => { draft.contactEmails = parseLines(v) }, { rows: 2, placeholder: 'Leave empty to use the team list' })),
          h('div', {}, area('CV alerts (optional)', lines(draft.cvEmails), (v) => { draft.cvEmails = parseLines(v) }, { rows: 2, placeholder: 'Leave empty to use the team list' })),
          h('label', { class: 'check span-2' }, h('input', { type: 'checkbox', checked: draft.digest ? true : null, onchange: (e) => { draft.digest = e.target.checked; touch() } }),
            h('span', {}, h('b', { text: 'Daily digest' }), ': every morning at 08:00 (Nairobi), email the team what needs a reply or a follow-up.')),
        )),
      panel('Reply times', updatedNote('replyTargetHours', 'replyPromise'),
        h('div', { class: 'pad grid-form' },
          h('div', {}, input('Reply-time target (hours)', draft.replyTargetHours, (v) => { draft.replyTargetHours = Number(v) }, { type: 'number', min: 1, max: 168 }), hint('Used for “answered within” on the Overview, and to mark submissions overdue in the Inbox.')),
          h('div', {}, input('Reply time promised to senders', draft.replyPromise, (v) => { draft.replyPromise = v }, { maxlength: 80 }), hint('Fills {reply_time} in emails, for example “within one working day”.')),
        )),
    ],
    assignment: [assignmentPanel(draft, touch, updatedNote('assignment'))],
    inboxauto: [inboxAutomationPanel(draft, touch, panel, updatedNote('inbox', 'replyTargetHours'))],
    security: securityPanels(draft, touch, updatedNote('security'), panel),
    website: [websiteBox],
    data: [
      panel('Keeping data', updatedNote('retentionMonths', 'cvMonths'),
        h('div', { class: 'pad grid-form' },
          h('label', { class: 'field' }, 'Delete finished submissions',
            h('select', { onchange: (e) => { draft.retentionMonths = Number(e.target.value); touch() } },
              ...[[0, 'Never (keep everything)'], [6, '6 months after the last activity'], [12, '12 months after the last activity'], [24, '2 years after the last activity'], [36, '3 years after the last activity']]
                .map(([v, t]) => h('option', { value: v, selected: draft.retentionMonths === v ? true : null, text: t }))),
            h('span', { class: 'fine', text: 'Only Won, Lost and Closed submissions, with their emails, notes and CV files.' })),
          h('label', { class: 'field' }, 'Delete CV files',
            h('select', { onchange: (e) => { draft.cvMonths = Number(e.target.value); touch() } },
              ...[[0, 'Never (keep the files)'], [6, '6 months after they were sent'], [12, '12 months after they were sent'], [24, '2 years after they were sent']]
                .map(([v, t]) => h('option', { value: v, selected: draft.cvMonths === v ? true : null, text: t }))),
            h('span', { class: 'fine', text: 'The candidate record stays; only the file is removed. Each deletion is noted in its history.' })),
          h('label', { class: 'field' }, 'Delete activity log entries',
            h('select', { onchange: (e) => { draft.auditMonths = Number(e.target.value); touch() } },
              ...[[0, 'Never (keep the full audit trail)'], [12, 'After 1 year'], [24, 'After 2 years'], [36, 'After 3 years'], [60, 'After 5 years'], [84, 'After 7 years']]
                .map(([v, t]) => h('option', { value: v, selected: (draft.auditMonths ?? 24) === v ? true : null, text: t }))),
            h('span', { class: 'fine', text: 'The log can’t be edited by anyone, and entries are always kept for at least a year.' })),
          h('div', { class: 'span-2 status-line warn' }, 'Deletions run every morning with the digest and can’t be undone. Make sure the privacy policy on the website says the same.'),
        )),
      panel('Export and requests', null,
        h('div', { class: 'pad stack' },
          h('div', { class: 'row-between' }, h('span', { class: 'muted', text: 'Download every submission as a spreadsheet (CSV).' }), h('a', { class: 'btn btn-small', href: '/api/export.csv' }, icon('download'), 'Export CSV')),
          h('p', { class: 'fine', style: 'margin: 0', text: 'If someone asks to see or delete their details, search for their email in the Inbox, export or close the submission, and reply from the portal so the request is on record.' }),
        )),
    ],
    system: [systemBox],
  }

  const gen = generalPanels(draft, touch, panel, updatedNote('general'))
  const portalBoxes = { employer: h('div', { class: 'stack' }), 'employer-people': h('div', { class: 'stack' }), features: h('div', { class: 'stack' }), 'employer-ai': h('div', { class: 'stack' }), phone: h('div', { class: 'stack' }), seekers: h('div', { class: 'stack' }), pages: h('div', { class: 'stack' }) }
  const intBoxes = { keys: h('div', { class: 'stack' }, h('p', { class: 'muted', text: 'Loading…' })), webhooks: h('div', { class: 'stack' }, h('p', { class: 'muted', text: 'Loading…' })), reference: h('div', {}, h('p', { class: 'muted', text: 'Loading…' })) }
  const subs = {
    portal: [gen.portal], display: [gen.display], navigation: gen.navigation,
    sender: [tabs.email[0]], sending: [tabs.email[1]], receiving: [tabs.email[2]],
    // One place for each setting: the reply-time target sits with follow-ups, which use it.
    alerts: [tabs.alerts[0]],
    assignment: tabs.assignment, inboxauto: [tabs.alerts[1], ...tabs.inboxauto], forms: [intakePanel(draft, touch, panel, updatedNote('intake'))],
    defaults: [userDefaultsPanel(draft, touch, panel, updatedNote('userDefaults'))], security: tabs.security,
    keys: [intBoxes.keys], webhooks: [intBoxes.webhooks], api: can('settings.manage') ? [apiSettingsPanel(draft, touch, panel, updatedNote('api'))] : null,
    reference: [intBoxes.reference], website: can('settings.manage') ? tabs.website : null,
    privacy: [tabs.data[0]], system: tabs.system, // Keeping data: also the candidate periods (keep) and the export, added below
    ...(state.user?.role === 'admin' ? Object.fromEntries(Object.entries(portalBoxes).map(([k, el]) => [k, [el]])) : {}),
    access: [settingsAccessPanel(draft, touch, panel, updatedNote('settingsAccess'))],
    ...(anySettings() ? (() => { const r = recruitmentPanels(draft, touch, panel, updatedNote('recruitment')); return { stages: [r.stages], appform: [r.appform], screening: [r.screening], interviews: [r.interviews], assess: [r.assess], offers: [r.offers], candidates: [r.candidates], keep: [r.keep], options: [r.options], approval: [r.approval], ai: [r.ai] } })() : {}),
  }
  // Emails & templates: every email text in one editor, folded by kind.
  if (anySettings()) subs.all = [panel('Every email, in one place', updatedNote('confirmContact', 'confirmCv', 'confirmApply', 'signature', 'templates', 'recruitment', 'inbox'), h('div', { class: 'pad' }, allEmailsStudio(draft, touch, meta, defs, panel)))]
  // Privacy & data → Keeping data: every retention period in one place, then the export.
  subs.privacy = [tabs.data[0], ...(subs.keep || []), tabs.data[1]]
  const groups = settingsAllowed()
  state.integ = null
  const loaded = {}
  const current = groups.some((g) => g[0] === state.settingsTab) ? state.settingsTab : groups[0][0]
  const content = h('div', { class: 'tab-body' })
  // The groups down the side, under their sections (the same as on the Settings home page).
  const tabBar = h('div', { class: 'set-side-tabs', role: 'tablist', 'aria-label': 'Settings groups', 'aria-orientation': 'vertical' })
  const groupHead = h('div', { class: 'set-group-head' })
  const show = (key) => {
    state.settingsTab = key
    if (location.hash !== `#/settings/${key}`) history.replaceState(null, '', `#/settings/${key}`)
    updateNav()
    tabBar.querySelectorAll('[role=tab]').forEach((t) => { const on = t.dataset.tab === key; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1 })
    const g = groups.find((x) => x[0] === key)
    const locked = !mayChangeGroup(key)
    const lvl = SHAREABLE.includes(key) ? settingAccess(key) : null
    fill(groupHead, h('h2', {}, icon(g[2]), g[1], lvl ? h('span', { class: `acc-tag acc-${lvl}`, title: 'Who can change these (Users & security → Who changes settings)', text: SET_ACCESS_LEVELS.find(([k]) => k === lvl)[1] }) : null), h('p', { class: 'fine', text: g[6] }),
      locked ? h('div', { class: 'lock-note', role: 'note' }, icon('lock'), h('span', {}, h('b', { text: lockedText(key) }), ' You can look, but not change them.')) : null)
    content.classList.toggle('is-locked', locked)
    fill(content, subTabs(`settings-${key}`, g[3].filter(([id]) => subs[id]).map(([id, label]) => [id, label, () => {
      if (intBoxes[id] && !loaded[id]) { loaded[id] = true; renderIntegrations(intBoxes[id], id) }
      if (portalBoxes[id] && !loaded[id]) { loaded[id] = true; renderPortalSettings(portalBoxes[id], id) }
      return subs[id]
    }])))
    if (locked) lockInside(content)
    if (location.hash !== `#/settings/${key}`) history.replaceState(null, '', `#/settings/${key}`)
    updateNav()
  }
  SETTINGS_SECTIONS.forEach(([sec, secLabel]) => {
    const mine = groups.filter((g) => g[5] === sec)
    if (!mine.length) return
    tabBar.append(h('p', { class: 'set-side-h', role: 'presentation', text: secLabel }))
    mine.forEach(([key, text, ic]) => tabBar.append(h('button', { type: 'button', role: 'tab', 'data-tab': key, onclick: () => show(key),
      onkeydown: (e) => {
        const back = ['ArrowUp', 'ArrowLeft'].includes(e.key), fwd = ['ArrowDown', 'ArrowRight'].includes(e.key)
        if (!back && !fwd) return
        e.preventDefault()
        const i = groups.findIndex(([k]) => k === key)
        const next = groups[(i + (fwd ? 1 : groups.length - 1)) % groups.length][0]
        show(next); tabBar.querySelector(`[data-tab=${next}]`).focus()
      } }, icon(ic), text, mayChangeGroup(key) ? null : h('span', { class: 'side-lock', title: 'You can look, but not change these', 'aria-label': 'Locked' }, icon('lock')))))
  })

  fill(box, h('div', { class: 'settings' },
    h('a', { class: 'back-link', href: '#/settings' }, icon('back'), 'All settings'),
    h('div', { class: 'set-layout' },
      h('aside', { class: 'set-side' }, settingsFinder(null, 'Find a setting'), tabBar),
      h('div', { class: 'set-main' }, groupHead, content)),
    bar))
  show(current)
  window.onbeforeunload = () => (dirty ? true : undefined)

  // Load the parts that come from the server.
  if (!can('settings.manage')) return
  renderConnection(connBox)
  renderInbound(inboundBox)
  renderSystemTabs(websiteBox, systemBox)
}

/** Settings → Email → Sending: the provider, its key or mailbox, and a test. */
async function renderConnection(box) {
  let data
  try { data = await call('/api/settings/mail') } catch (e) { fill(box, h('p', { class: 'error pad', text: e.message })); return }
  const c = data.connection
  let provider = c.provider
  const PROVIDERS = [
    ['smtp', 'Your mailbox (SMTP)', 'Send from a normal mailbox, such as your cPanel mailbox at Host Pinnacle. No extra account needed.'],
    ['resend', 'Resend', 'A sending service. Free for 3,000 emails a month. Needs your domain verified with Resend.'],
    ['brevo', 'Brevo', 'A sending service. Free for 300 emails a day.'],
    ['log', 'Test mode', 'Emails are saved in the portal but not sent. For trying things out.'],
  ]
  const fields = h('div', { class: 'stack' })
  const status = c.provider === 'log'
    ? h('div', { class: 'status-line warn' }, 'Test mode: emails are saved here but not sent.')
    : c.ready ? h('div', { class: 'status-line ok' }, `Sending through ${PROVIDERS.find((p) => p[0] === c.provider)?.[1]}${c.source === 'wrangler' ? ' (set in wrangler.toml)' : ''}.`)
      : h('div', { class: 'status-line bad' }, 'Sending is not set up completely, so emails can’t go out.')
  const secretInput = (lbl, placeholder) => h('label', { class: 'field' }, lbl, h('span', { class: 'pw' },
    h('input', { type: 'password', name: 'secret', autocomplete: 'new-password', placeholder: c.hasSecret && c.provider === provider ? 'Saved. Leave empty to keep it.' : placeholder })))
  const drawFields = () => {
    if (provider === 'smtp') {
      fill(fields,
        h('div', { class: 'grid-form' },
          h('label', { class: 'field' }, 'Mail server', h('input', { name: 'host', value: c.smtp.host, placeholder: 'mail.avenyraglobal.com' })),
          h('label', { class: 'field' }, 'Security and port', h('select', { name: 'sec' },
            ...[['tls|465', 'SSL/TLS, port 465 (recommended)'], ['starttls|587', 'STARTTLS, port 587'], ['none|2525', 'None, port 2525 (testing only)']]
              .map(([v, t]) => h('option', { value: v, selected: `${c.smtp.security}|${c.smtp.port}` === v ? true : null, text: t })))),
          h('label', { class: 'field' }, 'Username', h('input', { name: 'user', value: c.smtp.user, placeholder: 'hello@avenyraglobal.com', autocomplete: 'off' })),
          secretInput('Password', 'The mailbox password'),
        ),
        h('details', { class: 'help' }, h('summary', { text: 'Where do I find these in cPanel?' }),
          h('ol', { class: 'steps-list' },
            h('li', { text: 'In cPanel, open Email → Email Accounts and create (or choose) the mailbox emails should come from, for example hello@avenyraglobal.com.' }),
            h('li', { text: 'Press Connect Devices next to it. Under “Secure SSL/TLS Settings”, the Outgoing Server is the mail server (often mail.avenyraglobal.com) and the SMTP port is 465.' }),
            h('li', { text: 'The username is the full email address, and the password is the mailbox password.' }),
            h('li', { text: 'Set the sender email (above) to the same address, so mail is not marked as spam.' }))))
    } else if (provider === 'log') {
      fill(fields, h('p', { class: 'fine', style: 'margin: 0', text: 'Nothing to set up. Switch to a real option when you are ready to send.' }))
    } else {
      fill(fields, secretInput(`${provider === 'brevo' ? 'Brevo' : 'Resend'} API key`, provider === 'brevo' ? 'xkeysib-…' : 're_…'))
    }
  }
  const choices = h('div', { class: 'choice-grid', role: 'radiogroup', 'aria-label': 'How emails are sent' }, ...PROVIDERS.map(([k, t, d]) => h('label', { class: 'choice' },
    h('input', { type: 'radio', name: 'provider', value: k, checked: provider === k ? true : null, onchange: () => { provider = k; drawFields() } }),
    h('span', {}, h('b', { text: t }), h('span', { class: 'fine', text: d })))))
  const forward = h('input', { name: 'forwardTo', type: 'email', value: c.forwardTo, placeholder: 'info@avenyraglobal.com' })
  const err = h('p', { class: 'error', role: 'alert' })
  drawFields()
  fill(box,
    h('div', { class: 'pad stack' },
      status,
      !c.canStoreSecrets ? h('div', { class: 'status-line bad' }, 'Set the SETTINGS_KEY secret (npx wrangler secret put SETTINGS_KEY) before saving a key or password.')
        : !c.settingsKeySet ? h('div', { class: 'status-line warn' }, 'Passwords are encrypted with the setup key. For production, set a separate SETTINGS_KEY secret.') : null,
      choices, fields,
      h('label', { class: 'field' }, 'Forward other mail to (optional)', forward,
        h('span', { class: 'fine', text: 'Mail sent to an unknown reply address goes here. It must be a confirmed destination in Cloudflare Email Routing.' })),
      err,
      h('div', { class: 'row-between' },
        h('span', { class: 'fine', text: c.updatedAt ? `Changed ${agoLong(c.updatedAt)} by ${c.updatedBy}` : c.source === 'wrangler' ? 'Using the settings in wrangler.toml' : '' }),
        h('div', { class: 'btn-row' },
          c.source === 'portal' ? h('button', { class: 'link-btn', type: 'button', onclick: async () => {
            if (!confirm('Remove the saved connection and use wrangler.toml again?')) return
            await call('/api/settings/mail', { method: 'DELETE' }); toast('Using wrangler.toml settings'); renderConnection(box)
          }, text: 'Use wrangler.toml instead' }) : null,
          h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: async (e) => {
            const btn = e.currentTarget
            err.textContent = ''
            const q = (n) => box.querySelector(`[name=${n}]`)
            const [security, port] = (q('sec')?.value || 'tls|465').split('|')
            const payload = { provider, forwardTo: forward.value, secret: q('secret')?.value || '', smtp: provider === 'smtp' ? { host: q('host').value, port: Number(port), security, user: q('user').value } : undefined }
            btn.disabled = true
            try { await call('/api/settings/mail', { method: 'PUT', body: JSON.stringify(payload) }); toast('Email connection saved'); renderConnection(box) } catch (x) { err.textContent = x.message } finally { btn.disabled = false }
          }, text: 'Save connection' }),
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => {
            try { const res = await call('/api/settings/test', { method: 'POST', body: JSON.stringify({ form: 'enquiry' }) }); toast(res.delivery === 'logged' ? `Saved for ${res.to} (test mode: not sent)` : `Test email sent to ${res.to}. Check the inbox.`) } catch (x) { err.textContent = x.message }
          } }, icon('mail'), 'Send test email'),
        ),
      ),
    ))
}

/** Settings → Email → Receiving: are reply emails able to come back in? */
async function renderInbound(box) {
  let d
  try { d = await call('/api/settings/inbound') } catch (e) { fill(box, h('p', { class: 'error pad', text: e.message })); return }
  fill(box, h('div', { class: 'pad stack' },
    d.routing ? h('div', { class: 'status-line ok' }, `Replies are set up: ${d.domain} receives mail through Cloudflare Email Routing.`)
      : h('div', { class: 'status-line bad' }, d.mx.length ? `${d.domain} receives mail elsewhere (${d.mx.join(', ')}), so replies don’t reach the portal yet.` : `${d.domain} has no mail (MX) records yet, so replies don’t reach the portal.`),
    h('dl', { class: 'facts cols' },
      h('div', {}, h('dt', { text: 'Reply address' }), h('dd', { text: `reply+…@${d.domain}` })),
      h('div', {}, h('dt', { text: 'Last reply received' }), h('dd', { text: d.lastReply ? `${agoLong(d.lastReply)} (${full(d.lastReply)})` : 'None yet' })),
    ),
    d.routing ? null : h('details', { class: 'help', open: true }, h('summary', { text: 'How to turn on receiving' }),
      h('ol', { class: 'steps-list' },
        h('li', { text: 'The domain’s DNS must be on Cloudflare (free). Your website and cPanel mailboxes keep working: keep their A and MX records as they are.' }),
        h('li', { text: `In Cloudflare, open Email → Email Routing, and enable it for the subdomain ${d.domain}. Only that subdomain changes.` }),
        h('li', { text: 'Under Routing rules → Catch-all, choose Send to a Worker and pick avenyra-crm.' }),
        h('li', { text: 'Come back here and press Check again.' }))),
    h('div', {}, h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { fill(box, h('p', { class: 'muted pad', text: 'Checking…' })); renderInbound(box) }, text: 'Check again' })),
  ))
}

/** Settings → Website and System: read-only information about how things are connected. */
async function renderSystemTabs(websiteBox, systemBox) {
  let d
  try { d = await call('/api/settings/system') } catch (e) { fill(websiteBox, h('p', { class: 'error', text: e.message })); return }
  const row = (k, v, ok) => h('div', { class: 'kv' }, h('span', { class: 'k', text: k }), h('span', { class: `v${ok === true ? ' good' : ok === false ? ' warn' : ''}`, text: v }))
  const copy = (text) => h('button', { class: 'link-btn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('Copied') } catch { /* ignore */ } }, text: 'Copy' })
  fill(websiteBox,
    h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Connecting the website' })),
      h('div', { class: 'pad stack' },
        h('p', { class: 'fine', style: 'margin: 0', text: 'The website sends its forms, job applications and funnel counts here. Set this as the CRM_API variable in GitHub (Settings → Secrets and variables → Actions → Variables), then deploy.' }),
        h('div', { class: 'copy' }, h('input', { value: d.config.crmUrl, readonly: true, 'aria-label': 'Portal address' }), copy(d.config.crmUrl)),
        row('Website addresses allowed to send forms', d.config.siteOrigins.join(', ')),
        row('Last form submission', d.last.submission ? agoLong(d.last.submission) : 'None yet', !!d.last.submission),
        row('Last funnel count from the website', d.last.event ? d.last.event : 'None yet: the website may not be connected', !!d.last.event),
        row('Open jobs shown on the Careers page', String(d.counts.openJobs)),
        row('Spam check (Turnstile)', d.config.turnstile ? 'On' : 'Off: only the hidden trap field and limits are used', d.config.turnstile),
        h('p', { class: 'fine', style: 'margin: 0', text: 'To add another website address (for example a staging site), edit SITE_ORIGIN in crm/wrangler.toml and deploy.' }),
      )))
  fill(systemBox,
    h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'In the portal' })),
      h('div', { class: 'stat-grid pad' }, ...[['Submissions', d.counts.submissions], ['People', d.counts.contacts], ['CV files', d.counts.cvFiles], ['Active users', d.counts.users], ['Jobs', d.counts.jobs], ['Failed emails (7 days)', d.counts.outboxFailed]]
        .map(([k, v]) => h('div', { class: `stat${k.startsWith('Failed') && v ? ' bad' : ''}` }, h('b', { text: v }), h('span', { text: k }))))),
    h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Health' })),
      h('div', { class: 'pad stack' },
        row('Daily digest last sent', d.last.digest ? agoLong(d.last.digest) : 'Not yet (it is only sent when something needs attention)'),
        row('Encryption key for email passwords', d.config.settingsKey ? 'SETTINGS_KEY is set' : 'Not set: using the setup key', d.config.settingsKey),
        row('Failed emails in the last 7 days', String(d.counts.outboxFailed), d.counts.outboxFailed === 0),
        row('Portal address', d.config.crmUrl),
        row('Reply address domain', d.config.replyDomain),
      )))
}

/** Which menu entry matches the page on screen. The tab bar on phones only knows the main sections. */
function navKey() {
  if (state.page === 'inbox') {
    return 'inbox'
  }
  if (state.page === 'settings' || state.page === 'setup') return state.page === 'settings' && state.settingsTab === 'portals' && state.user?.role === 'admin' ? 'settings-portals' : 'settings'
  if (state.page === 'portal-pages') return 'settings-portals'
  if (state.page === 'tasks') return state.taskKind === 'interviews' ? 'interviews' : 'tasks'
  if (state.page === 'users' || state.page === 'user') return 'users-list'
  if (['contacts', 'contact', 'companies', 'company'].includes(state.page)) return 'contacts'
  if (['analytics', 'recruit-reports', 'reports'].includes(state.page)) return 'analytics'
  if (state.page === 'activity') return 'activity'
  return NAV_PARENT[state.page] || state.page
}

function updateNav() {
  const key = navKey()
  document.querySelectorAll('[data-nav]').forEach((a) => a.setAttribute('aria-current', a.dataset.nav === key ? 'page' : 'false'))
  // The phone tab bar only has the main sections: light up the one this page belongs to.
  const section = /^inbox|^(enquiry|cv)$/.test(key) ? 'inbox' : /^contacts|^companies$/.test(key) ? 'contacts' : key === 'interviews' ? 'tasks' : key
  document.querySelectorAll('.tabbar [data-nav]').forEach((a) => a.setAttribute('aria-current', a.dataset.nav === section ? 'page' : 'false'))
  // A parent whose sub-item is open is shown as the section you are in.
  document.querySelectorAll('.nav-parent').forEach((p) => p.classList.toggle('has-current', !!p.querySelector('.nav-subs [aria-current="page"]')))
  // The section holding the page: highlighted when the menu is down to icons.
  document.querySelectorAll('.nav-list > .nav-group').forEach((g) => g.classList.toggle('has-current', !!g.querySelector('[aria-current="page"]')))
  navRail()
  const title = document.getElementById('title')
  if (title) title.textContent = (state.page === 'analytics' ? AN_TITLES[state.anTab] : state.page === 'activity' && state.actSecurity ? 'Security events' : PAGE_TITLES[state.page]) || (state.form ? (state.form === 'cv' ? 'CVs' : 'Contact form') : 'Inbox')
  document.title = `${title?.textContent || 'Portal'} · ${portalName()}`
  // Open the menu group (and sub-items) holding the current page, unless this person closed it on purpose.
  const cur = document.querySelector('.nav-list [aria-current="page"]')
  const grp = cur?.closest('.nav-group')
  const par = cur?.closest('.nav-parent')
  if (navOneAtATime()) {
    // Only on moving to another page, so a group someone opened by hand stays open until they go somewhere.
    // Kept on the list itself, so a redrawn menu (settings preview, new frame) is put right again.
    const list = document.querySelector('.nav-list')
    if (list && list.dataset.synced !== key) {
      list.dataset.synced = key
      document.querySelectorAll('.nav-list > .nav-group:not(.nav-top)').forEach((g) => {
        const on = g === grp
        g.classList.toggle('closed', !on)
        g.querySelector(':scope > .nav-label')?.setAttribute('aria-expanded', String(on))
      })
      document.querySelectorAll('.nav-list .nav-parent').forEach((p) => {
        const on = p === par
        p.classList.toggle('subs-closed', !on)
        p.querySelector(':scope > .nav-row > .sub-toggle')?.setAttribute('aria-expanded', String(on))
      })
    }
  } else {
    if (grp?.classList.contains('closed') && !(grp.dataset.group in navSaved()) && general().navGroups !== 'closed') grp.classList.remove('closed')
    if (par?.classList.contains('subs-closed') && cur.classList.contains('sub')) par.classList.remove('subs-closed')
  }
  const s = state.stats
  if (!s) return
  const mc = state.mail?.counts || {}
  const counts = { inbox: s.needs_reply, 'inbox-reply': s.needs_reply, 'inbox-due': s.due, enquiry: s.forms.enquiry.needs_reply, cv: s.forms.cv.needs_reply,
    'box-inbox': mc.inbox_unread, 'box-drafts': mc.drafts, 'box-scheduled': mc.scheduled, 'box-spam': mc.spam }
  const titles = { 'box-inbox': 'unread', 'box-drafts': 'drafts', 'box-scheduled': 'waiting to be sent', 'box-spam': 'in Spam' }
  document.querySelectorAll('[data-count]').forEach((el) => {
    const n = counts[el.dataset.count]
    el.hidden = !n
    el.textContent = n || ''
    // Mail folder counts are information; only things waiting for a reply are highlighted.
    el.classList.toggle('hot', !!n && !titles[el.dataset.count])
    el.classList.toggle('soft', !!n && !!titles[el.dataset.count])
    el.title = n ? `${n} ${titles[el.dataset.count] || 'waiting for a reply'}` : ''
  })
}

async function refresh(showErrors = true) {
  try {
    if (state.page === 'overview') {
      await loadOverview(false)
      return
    }
    if (state.page !== 'inbox') return
    const params = new URLSearchParams({ q: state.q || '', form: state.form || '' })
    for (const k of INBOX_FILTERS) if (state[k]) params.set(k, k === 'owner' && state.owner === 'me' ? me() : state[k])
    const drafts = DRAFT_BOXES.includes(state.box)
    const [list, stats] = await Promise.all([
      drafts ? call(`/api/mail/drafts?status=${state.box === 'scheduled' ? 'scheduled' : 'draft'}`) : call(`/api/enquiries?${params}`),
      call('/api/stats'), loadMailSummary()])
    state.drafts = drafts ? list.drafts : null
    state.items = drafts ? [] : list.items
    state.stats = stats
    // Forget selections that are no longer in the list.
    const visible = new Set(state.items.map((e) => e.ref))
    for (const r of [...state.selectedRefs]) if (!visible.has(r)) state.selectedRefs.delete(r)
    updateNav()
    renderFilters()
    renderRows()
  } catch (e) { if (showErrors && e.message !== 'signed out') toast(e.message, true) }
}

// ---------- inbox ----------
/** The filters an inbox address can carry, besides the form (which is the path: #/inbox, #/contact, #/cvs). */
const INBOX_FILTERS = ['view', 'type', 'owner', 'job', 'priority', 'from', 'to', 'stage', 'overdue', 'box', 'label', 'sender', 'recipient', 'subject', 'has']
const PRIORITY = { '': 'Normal', high: 'High', urgent: 'Urgent' }
const priorityTag = (p) => (p ? h('span', { class: `tag tag-pri-${p}`, title: `Priority: ${PRIORITY[p]}`, text: PRIORITY[p] }) : null)
/** The list's share of the width, in percent (dragged by the divider; kept on this device). */
const LIST_W = { min: 24, max: 55, def: 30 }
const listWidth = () => Math.min(LIST_W.max, Math.max(LIST_W.min, Number(localStorage.getItem('crm-list-w')) || LIST_W.def))

function renderInbox() {
  const search = h('input', { type: 'search', id: 'list-search', placeholder: 'Search name, email, organisation, reference…', value: state.q || '', 'aria-label': 'Search this list', oninput: (e) => {
    state.q = e.target.value
    const top = document.querySelector('.search input'); if (top && top !== e.target) top.value = state.q
    clearTimeout(state.searchT); state.searchT = setTimeout(() => refresh(), 250)
  } })
  const box = h('div', { class: 'inbox', id: 'inbox' },
    h('section', { class: 'card listcol', 'aria-label': 'Submissions' },
      h('header', { class: 'list-head' },
        h('div', { id: 'list-top' }),
        h('label', { class: 'list-search' }, icon('search'), search),
        h('div', { id: 'filters' })),
      h('div', { class: 'bulk', id: 'bulk', hidden: true }),
      h('div', { class: 'rows', id: 'rows', role: 'list', 'aria-busy': 'true' }, h('div', { class: 'rows-loading', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Loading submissions…')),
      h('div', { class: 'list-foot', id: 'list-foot' }),
    ),
    listResizer(),
    h('section', { class: 'detail', id: 'detail', 'aria-label': 'Submission' }),
  )
  box.style.setProperty('--list-w', `${listWidth()}%`)
  document.getElementById('content').replaceChildren(box)
}

/** The divider between the list and the submission: drag it, or use the arrow keys; double-click resets it. */
function listResizer() {
  const set = (pct, save = true) => {
    const v = Math.round(Math.min(LIST_W.max, Math.max(LIST_W.min, pct)))
    document.getElementById('inbox')?.style.setProperty('--list-w', `${v}%`)
    bar.setAttribute('aria-valuenow', v)
    if (save) localStorage.setItem('crm-list-w', String(v))
  }
  const bar = h('div', { class: 'list-resize', role: 'separator', tabindex: 0, 'aria-orientation': 'vertical', 'aria-label': 'Resize the list', 'aria-valuemin': LIST_W.min, 'aria-valuemax': LIST_W.max, 'aria-valuenow': listWidth(),
    title: 'Drag to resize the list · double-click to reset',
    onpointerdown: (ev) => {
      const box = document.getElementById('inbox'); if (!box) return
      ev.preventDefault(); bar.setPointerCapture?.(ev.pointerId); box.classList.add('resizing')
      const r = box.getBoundingClientRect()
      const move = (m) => set(((m.clientX - r.left) / r.width) * 100, false)
      const up = (u) => { move(u); box.classList.remove('resizing'); localStorage.setItem('crm-list-w', bar.getAttribute('aria-valuenow')); bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up) }
      bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up)
    },
    ondblclick: () => set(LIST_W.def),
    onkeydown: (ev) => {
      const now = Number(bar.getAttribute('aria-valuenow'))
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); set(now - 2) }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); set(now + 2) }
      else if (ev.key === 'Home') { ev.preventDefault(); set(LIST_W.def) }
    } })
  return bar
}

/** Filters other than the view and the form: when any is on, the counts on the tiles no longer match the list. */
const extraFilters = () => ['type', 'owner', 'job', 'priority', 'from', 'to', 'stage', 'overdue', 'sender', 'recipient', 'subject', 'has'].filter((k) => state[k])

function viewCount(key) {
  const s = state.stats
  if (!s) return null
  const f = state.form ? s.forms[state.form] : s
  if (key === 'needs_reply') return f.needs_reply
  if (key === 'open') return f.open
  if (key === 'due') return state.form ? null : s.due
  if (key === 'all') return f.total
  if (key === 'unassigned') return f.unassigned ?? null
  if (key === 'urgent') return f.urgent ?? null
  if (key === 'overdue') return f.overdue ?? null
  return null
}

function inboxLink(changes, form = state.form) {
  const cur = { ...Object.fromEntries(INBOX_FILTERS.map((k) => [k, state[k]])), ...changes }
  const p = new URLSearchParams()
  for (const k of INBOX_FILTERS) {
    const v = cur[k]
    if (!v || (k === 'view' && v === (cur.box || cur.label ? 'all' : 'open'))) continue
    p.set(k, v)
  }
  return `${inboxHash(form)}${p.toString() ? `?${p}` : ''}`
}

const SORTS = [['activity', 'Latest activity'], ['waiting', 'Waiting longest'], ['priority', 'Priority first'], ['newest', 'Newest received'], ['oldest', 'Oldest received']]
const activityAt = (e) => e.last_inbound_at || e.created_at
/** The last thing that happened: their message, our reply or the submission itself. */
const lastTouch = (e) => [e.created_at, e.last_inbound_at, e.last_outbound_at].filter(Boolean).sort().pop()
const PRI_RANK = { urgent: 2, high: 1 }
/** The list in the chosen order (the server sends it by latest activity). */
function sortedItems() {
  const items = [...state.items]
  const by = state.sort || 'activity'
  if (by === 'waiting') items.sort((a, b) => (b.needs_reply - a.needs_reply) || (activityAt(a) < activityAt(b) ? -1 : 1))
  if (by === 'priority') items.sort((a, b) => ((PRI_RANK[b.priority] || 0) - (PRI_RANK[a.priority] || 0)) || (b.overdue - a.overdue) || (b.needs_reply - a.needs_reply) || (activityAt(a) < activityAt(b) ? 1 : -1))
  if (by === 'newest') items.sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
  if (by === 'oldest') items.sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
  return items
}
/** Today / Yesterday / This week / Earlier, for headings in the list. */
function dayBucket(iso) {
  const d = new Date(iso); const now = new Date()
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((start(now) - start(d)) / 86400000)
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? 'This week' : days < 31 ? 'This month' : 'Earlier'
}

/** Saved views: a name and the inbox address with its filters, kept with this person's preferences. */
const savedViews = () => state.user?.prefs?.savedViews || []
async function storeViews(list, message) {
  try {
    const r = await call('/api/me', { method: 'PATCH', body: JSON.stringify({ prefs: { savedViews: list } }) })
    state.user = { ...state.user, ...r.user }
    toast(message); renderFilters()
  } catch (x) { toast(x.message, true) }
}
function saveCurrentView() {
  const name = h('input', { maxlength: 40, placeholder: 'e.g. My urgent applications', required: true })
  const link = inboxLink({})
  const close = openModal('Save this view', h('form', { class: 'stack', onsubmit: async (ev) => {
    ev.preventDefault()
    const n = name.value.trim(); if (!n) return
    const others = savedViews().filter((v) => v.name.toLowerCase() !== n.toLowerCase())
    if (others.length >= 12) { toast('You can keep 12 saved views. Remove one first.', true); return }
    close(); await storeViews([...others, { name: n, link }], `Saved “${n}”`)
  } },
  h('p', { class: 'fine', text: 'Keeps the list, filters and search-free view you have now, so you can come back to it in one click. Only you see your saved views.' }),
  fieldBox('Name', name),
  h('p', { class: 'fine', text: `Shows: ${describeFilters() || 'open submissions'}` }),
  h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save view'))))
}
/** "Needs reply · CVs · Mine · Urgent", for saved views and the empty list. */
function describeFilters() {
  const job = state.job && (state.jobs || []).find((j) => String(j.id) === String(state.job))
  return [
    state.form === 'cv' ? 'Job applications' : state.form === 'enquiry' ? 'Enquiries' : '',
    { needs_reply: 'Needs reply', due: 'Follow-ups due', done: 'Done', all: 'All' }[state.view] || (VIEWS.some(([k]) => k === state.view) || !state.view ? '' : label(state.form || 'enquiry', state.view)),
    state.owner === 'me' ? 'Mine' : state.owner === '-' ? 'Unassigned' : state.owner || '',
    state.priority === 'raised' ? 'High or urgent' : PRIORITY[state.priority] && state.priority ? PRIORITY[state.priority] : '',
    state.overdue ? 'Past the reply target' : '',
    state.type, job ? job.title : '', state.stage ? stageName(state.stage) : '',
    state.from || state.to ? `Received ${state.from ? shortDate(state.from) : '…'} – ${state.to ? shortDate(state.to) : 'today'}` : '',
    state.box ? BOX_NAME[state.box] : '', state.label ? `Label ${labelById(state.label)?.name || ''}` : '',
    state.sender ? `from ${state.sender}` : '', state.recipient ? `to ${state.recipient}` : '', state.subject ? `subject “${state.subject}”` : '', state.has ? 'with attachments' : '',
  ].filter(Boolean).join(' · ')
}

function renderFilters() {
  const top = document.getElementById('list-top')
  const box = document.getElementById('filters')
  if (!box || !top) return
  const go = (changes) => { location.hash = inboxLink(changes) }
  const job = state.job && (state.jobs || []).find((j) => String(j.id) === String(state.job))
  const bothForms = can('inbox.contact') && can('inbox.cv')
  const lbl = state.label ? labelById(state.label) : null
  const title = state.box ? BOX_NAME[state.box] || 'Inbox' : lbl ? lbl.name : state.form === 'cv' ? 'Job applications' : state.form === 'enquiry' ? 'Enquiries' : 'Inbox'
  const folderView = !!(state.box || state.label)
  const tray = ['priority', 'from', 'to', 'stage', 'type', 'job'].filter((k) => state[k]).length + ((state.sort || 'activity') !== 'activity' ? 1 : 0) + (['done', 'all'].includes(state.view) ? 1 : 0)
  const search = document.getElementById('list-search')
  if (search && document.activeElement !== search) search.value = state.q || ''
  const s = state.stats
  const f = s && state.form ? s.forms[state.form] : s

  fill(top,
    h('div', { class: 'lh-row' },
      h('h2', { class: 'lh-title' }, folderPicker(title, lbl),
        state.drafts ? h('span', { class: 'lh-count', text: state.drafts.length }) : state.items ? h('span', { class: 'lh-count', title: 'Shown in the list', text: state.items.length }) : null),
      h('div', { class: 'lh-actions' },
        can('inbox.reply') ? h('button', { class: 'btn btn-primary btn-small compose-btn', type: 'button', title: 'Write a new email', onclick: () => composeModal({}) }, icon('pencil'), 'Compose') : null,
        h('button', { class: `icon-btn sm${state.showFilters || tray ? ' on' : ''}`, type: 'button', title: 'More filters and sorting', 'aria-label': 'More filters and sorting', 'aria-expanded': String(!!state.showFilters), onclick: () => { state.showFilters = !state.showFilters; renderFilters() } },
          icon('filter'), tray ? h('span', { class: 'dot-n', text: tray }) : null),
        h('button', { class: 'icon-btn sm', type: 'button', title: 'Refresh', 'aria-label': 'Refresh', onclick: async (e) => { e.currentTarget.classList.add('spin'); await refresh(); toast('Up to date') } }, icon('refresh')))),
    bothForms && !DRAFT_BOXES.includes(state.box) ? h('div', { class: 'form-switch', role: 'group', 'aria-label': 'Submission type' }, ...[['', 'All'], ['enquiry', 'Enquiries'], ['cv', 'Applications']].map(([fk, t]) => {
      const n = s ? (fk ? s.forms[fk].needs_reply : s.needs_reply) : 0
      return h('a', { href: inboxLink({ type: '', job: '', stage: '' }, fk), 'aria-current': state.form === fk ? 'true' : 'false' }, t, n ? h('span', { class: 'c hot', title: `${n} need a reply`, text: n }) : null)
    })) : null,
  )

  // Three simple choices instead of a dashboard: open, waiting for a reply, mine. Everything else is under the filter button.
  const quick = (on, text, n, link, hot) => h('a', { class: `qf${hot && n ? ' hot' : ''}`, href: link, 'aria-current': on ? 'true' : 'false' }, text, n ? h('span', { class: 'c', text: n }) : null)
  const warn = []
  if (f?.overdue) warn.push(h('a', { href: inboxLink({ view: 'open', overdue: state.overdue ? '' : '1' }), 'aria-pressed': String(!!state.overdue) }, icon('clock'), `${f.overdue} past the ${state.settings?.settings?.replyTargetHours || 24}-hour reply target`))
  if (f?.urgent) warn.push(h('a', { href: inboxLink({ view: 'open', priority: state.priority === 'urgent' ? '' : 'urgent' }), 'aria-pressed': String(state.priority === 'urgent') }, '● ', `${f.urgent} urgent`))

  if (folderView) {
    const note = { snoozed: 'Back in the Inbox, marked unread, when the snooze ends.', archive: 'Archived conversations come back to the Inbox when the person replies.', spam: 'New emails from these conversations stay here.', trash: can('settings.manage') ? 'Restore a conversation, or select it and delete it for good.' : 'Restore a conversation to bring it back.', drafts: 'Emails you started. Only you see your drafts.', scheduled: 'Your emails waiting to be sent. Open one to change it, or send it now.', sent: 'Conversations you have emailed, latest first.' }[state.box]
    fill(box, note ? h('p', { class: 'fine folder-note', text: note }) : null,
      DRAFT_BOXES.includes(state.box) ? null : state.showFilters ? filterTray(go) : null,
      DRAFT_BOXES.includes(state.box) ? null : activeChips(go, job))
    return
  }
  fill(box,
    h('nav', { class: 'quick-filters', 'aria-label': 'Show' },
      quick((!state.view || state.view === 'open') && !state.owner, 'Open', null, inboxLink({ view: 'open', owner: '' })),
      quick(state.view === 'needs_reply' && !state.owner, 'Needs a reply', viewCount('needs_reply'), inboxLink({ view: 'needs_reply', owner: '' }), true),
      me() ? quick(state.owner === 'me', 'Mine', null, inboxLink({ view: 'open', owner: 'me' })) : null),
    warn.length ? h('p', { class: 'kpi-foot' }, ...warn.flatMap((w, i) => (i ? [' · ', w] : [w]))) : null,
    savedViews().length ? h('div', { class: 'saved-views', role: 'group', 'aria-label': 'Saved views' }, h('span', { class: 'fine', text: 'Saved:' }),
      ...savedViews().map((v) => h('span', { class: `sv${location.hash === v.link ? ' on' : ''}` },
        h('a', { href: v.link, text: v.name }),
        h('button', { type: 'button', class: 'sv-x', 'aria-label': `Remove the saved view ${v.name}`, title: 'Remove', onclick: () => storeViews(savedViews().filter((x) => x !== v), `Removed “${v.name}”`) }, '✕')))) : null,
    state.showFilters ? filterTray(go) : null,
    activeChips(go, job),
  )
}

/** The list's title as a picker: the Inbox, the other mail folders and the labels, in place of a long side menu. */
function folderPicker(title, lbl) {
  const mc = state.mail?.counts || {}
  const count = { drafts: mc.drafts, scheduled: mc.scheduled, spam: mc.spam }
  const cur = state.label ? `label-${state.label}` : state.box || (state.view === 'due' ? 'due' : 'inbox')
  const row = (key, text, n, dot) => h('span', { class: `mi fp-row${key === cur ? ' on' : ''}` },
    dot || null, h('span', { text }), n ? h('span', { class: 'fp-n', text: n }) : key === cur ? h('span', { class: 'fp-n', text: '✓' }) : null)
  const go = (changes) => { location.hash = inboxLink({ box: '', label: '', view: '', owner: '', ...changes }) }
  const boxes = MAIL_BOXES.filter(([k]) => !DRAFT_BOXES.includes(k) || can('inbox.reply'))
  const labels = state.mail?.labels || []
  const wrap = dropMenu(h('button', { class: 'fp-btn', type: 'button', title: 'Show another folder or a label' },
    lbl ? h('span', { class: `lbl-dot lc-${lbl.color}`, 'aria-hidden': 'true' }) : null, title, h('span', { class: 'caret', 'aria-hidden': 'true', text: '▾' })), [
    ...boxes.map(([k, t]) => [row(k, t, count[k]), () => go(k === 'inbox' ? {} : { box: k })]),
    [row('due', 'Follow-ups due'), () => go({ view: 'due' })],
    labels.length || can('inbox.edit') ? 'hr' : null,
    ...labels.map((l) => [row(`label-${l.id}`, l.name, l.n, h('span', { class: `lbl-dot lc-${l.color}`, 'aria-hidden': 'true' })), () => go({ label: String(l.id) })]),
    can('inbox.edit') ? [labels.length ? 'Manage labels' : 'Add a label', () => manageLabels(), { icon: 'tag' }] : null,
  ], 'pop-left fp-pop')
  // The list card clips its content, so the menu is placed on the page under the button.
  const [btn, pop] = [wrap.firstChild, wrap.lastChild]
  btn.addEventListener('click', () => { const r = btn.getBoundingClientRect(); pop.style.top = `${Math.round(r.bottom + 6)}px`; pop.style.left = `${Math.round(r.left)}px` })
  return wrap
}

/** More filters: status, owner, priority, type, vacancy, stage, dates and the order. */
function filterTray(go) {
  const statusOpts = [['open', 'Open'], ['needs_reply', 'Need a reply'], ['due', 'Follow-ups due'], ['done', 'Done (won, lost, closed)'], ['all', 'All']]
  return h('div', { class: 'tray' },
    h('label', { class: 'field' }, 'Show', h('select', { onchange: (e) => go({ view: e.target.value }) }, ...options(statusOpts, statusOpts.some(([k]) => k === state.view) ? state.view : 'open'))),
    h('label', { class: 'field' }, 'Owner', h('select', { onchange: (e) => go({ owner: e.target.value }) },
      ...options([['', 'Anyone'], ['me', 'Me'], ['-', 'Unassigned'], ...(state.team || []).filter((t) => t.name !== me()).map((t) => [t.name, t.name])], state.owner || ''))),
    h('label', { class: 'field' }, 'Priority', h('select', { onchange: (e) => go({ priority: e.target.value }) },
      ...options([['', 'Any'], ['raised', 'High or urgent'], ['urgent', 'Urgent'], ['high', 'High']], state.priority || ''))),
    state.form ? h('label', { class: 'field' }, state.form === 'cv' ? 'Career field' : 'Enquiry type', h('select', { onchange: (e) => go({ type: e.target.value }) },
      ...options([['', 'All'], ...TYPES[state.form].map((t) => [t, t])], state.type || ''))) : null,
    state.form === 'cv' && (state.jobs || []).length ? h('label', { class: 'field' }, 'Vacancy', h('select', { onchange: (e) => go({ job: e.target.value }) },
      ...options([['', 'Any vacancy'], ...state.jobs.map((j) => [String(j.id), j.title])], String(state.job || '')))) : null,
    state.form === 'cv' ? h('label', { class: 'field' }, 'Stage', h('select', { onchange: (e) => go({ stage: e.target.value }) },
      ...options([['', 'Any stage'], ...stageList().map((x) => [x.key, x.label])], state.stage || ''))) : null,
    h('label', { class: 'field' }, 'Received from', h('input', { type: 'date', value: state.from || '', max: isoDate(0), onchange: (e) => go({ from: e.target.value }) })),
    h('label', { class: 'field' }, 'Received to', h('input', { type: 'date', value: state.to || '', max: isoDate(0), onchange: (e) => go({ to: e.target.value }) })),
    h('label', { class: 'field' }, 'Order', h('select', { onchange: (e) => { state.sort = e.target.value; localStorage.setItem('crm-sort', state.sort); renderFilters(); renderRows() } }, ...options(SORTS, state.sort || 'activity'))),
    h('div', { class: 'tray-sub', text: 'Search emails' }),
    h('label', { class: 'field' }, 'From', h('input', { type: 'search', value: state.sender || '', placeholder: 'Name or address', onchange: (e) => go({ sender: e.target.value.trim() }) })),
    h('label', { class: 'field' }, 'To', h('input', { type: 'search', value: state.recipient || '', placeholder: 'Address emailed', onchange: (e) => go({ recipient: e.target.value.trim() }) })),
    h('label', { class: 'field' }, 'Subject', h('input', { type: 'search', value: state.subject || '', placeholder: 'Words in the subject', onchange: (e) => go({ subject: e.target.value.trim() }) })),
    (state.mail?.labels || []).length ? h('label', { class: 'field' }, 'Label', h('select', { onchange: (e) => go({ label: e.target.value }) }, ...options([['', 'Any'], ...state.mail.labels.map((l) => [String(l.id), l.name])], String(state.label || '')))) : null,
    h('label', { class: 'check tray-check' }, h('input', { type: 'checkbox', checked: state.has === 'attachment' ? true : null, onchange: (e) => go({ has: e.target.checked ? 'attachment' : '' }) }), 'Has attachments'),
    h('div', { class: 'tray-actions' },
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: saveCurrentView }, '☆ Save this view'),
      h('button', { class: 'link-btn', type: 'button', onclick: () => { state.sort = 'activity'; localStorage.removeItem('crm-sort'); go(Object.fromEntries(INBOX_FILTERS.filter((k) => k !== 'box').map((k) => [k, '']))) }, text: 'Reset all' })),
  )
}

/** One removable chip per filter in use. */
function activeChips(go, job) {
  const chips = [
    ['needs_reply', 'due', 'done', 'all'].includes(state.view) || VIEWS.some(([k]) => k === state.view) ? null : h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ view: 'open' }) }, `${label(state.form || 'enquiry', state.view)} ✕`),
    ['done', 'all'].includes(state.view) ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ view: 'open' }) }, `${state.view === 'done' ? 'Done' : 'All'} ✕`) : null,
    state.owner ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ owner: '' }) }, `${state.owner === 'me' ? 'Mine' : state.owner === '-' ? 'Unassigned' : state.owner} ✕`) : null,
    state.priority ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ priority: '' }) }, `${state.priority === 'raised' ? 'High or urgent' : PRIORITY[state.priority]} ✕`) : null,
    state.overdue ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ overdue: '' }) }, 'Past the reply target ✕') : null,
    state.type ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ type: '' }) }, `${state.type} ✕`) : null,
    job ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ job: '' }) }, `Vacancy: ${job.title} ✕`) : null,
    state.stage ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ stage: '' }) }, `Stage: ${stageName(state.stage)} ✕`) : null,
    state.from || state.to ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ from: '', to: '' }) }, `Received ${state.from ? shortDate(state.from) : '…'} – ${state.to ? shortDate(state.to) : 'today'} ✕`) : null,
    state.sender ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ sender: '' }) }, `From: ${state.sender} ✕`) : null,
    state.recipient ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ recipient: '' }) }, `To: ${state.recipient} ✕`) : null,
    state.subject ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ subject: '' }) }, `Subject: ${state.subject} ✕`) : null,
    state.has ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ has: '' }) }, 'Has attachments ✕') : null,
    state.label && state.box ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => go({ label: '' }) }, `Label: ${labelById(state.label)?.name || ''} ✕`) : null,
  ].filter(Boolean)
  return chips.length ? h('div', { class: 'chips' }, ...chips) : null
}

function renderBulk() {
  const bar = document.getElementById('bulk')
  if (!bar) return
  const n = state.selectedRefs.size
  bar.hidden = !n || !can('inbox.bulk')
  document.getElementById('inbox')?.classList.toggle('selecting', n > 0)
  if (!n) return
  const apply = async (change, message) => {
    try {
      const res = await call('/api/enquiries/bulk', { method: 'POST', body: JSON.stringify({ refs: [...state.selectedRefs], ...change }) })
      toast(`${message} (${res.updated})`)
      state.selectedRefs.clear()
      await refresh(false)
      if (state.selected) await loadDetail(state.selected)
    } catch (x) { toast(x.message, true) }
  }
  const form = state.form || (state.items.find((e) => state.selectedRefs.has(e.ref))?.form ?? 'enquiry')
  const all = state.items.length > 0 && state.items.every((e) => state.selectedRefs.has(e.ref))
  fill(bar,
    h('button', { class: 'icon-btn sm light', type: 'button', title: 'Clear selection', 'aria-label': 'Clear selection', onclick: () => { state.selectedRefs.clear(); renderRows() }, text: '✕' }),
    h('span', { class: 'bulk-n', role: 'status', text: `${n} selected` }),
    all ? null : h('button', { class: 'link-btn light', type: 'button', onclick: () => { state.items.forEach((x) => state.selectedRefs.add(x.ref)); renderRows() }, text: `Select all ${state.items.length}` }),
    h('span', { class: 'bulk-actions' },
      me() ? h('button', { class: 'bulk-btn', type: 'button', onclick: () => apply({ owner: me() }, 'Assigned to you') }, 'Assign to me') : null,
      h('select', { 'aria-label': 'Assign selected to', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) apply({ owner: v === '-' ? '' : v }, v === '-' ? 'Unassigned' : `Assigned to ${v}`) } },
        h('option', { value: '', text: 'Assign…' }), h('option', { value: '-', text: 'Nobody (unassign)' }),
        ...(state.team || []).map((t) => h('option', { value: t.name, text: t.name }))),
      state.form === 'cv' ? h('select', { 'aria-label': 'Move selected to', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) moveStage([...state.selectedRefs], v, async () => { state.selectedRefs.clear(); await refresh(false); if (state.selected) await loadDetail(state.selected) }) } },
        h('option', { value: '', text: 'Move…' }), ...stageList().map((st) => h('option', { value: st.key, text: st.label })))
        : h('select', { 'aria-label': 'Move selected to', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) apply({ status: v }, `Moved to ${label(form, v)}`) } },
          h('option', { value: '', text: 'Move…' }), ...[...MAIN_STEPS, ...OUTCOMES].map((st) => h('option', { value: st, text: label(form, st) }))),
      h('select', { 'aria-label': 'Set the priority of the selected', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) apply({ priority: v === 'normal' ? '' : v }, `Priority set to ${PRIORITY[v === 'normal' ? '' : v]}`) } },
        h('option', { value: '', text: 'Priority…' }), h('option', { value: 'urgent', text: 'Urgent' }), h('option', { value: 'high', text: 'High' }), h('option', { value: 'normal', text: 'Normal' })),
      h('select', { 'aria-label': 'Follow up selected', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) apply({ follow_up_on: v === 'clear' ? '' : isoDate(Number(v)) }, v === 'clear' ? 'Follow-up cleared' : 'Follow-up set') } },
        h('option', { value: '', text: 'Follow up…' }), h('option', { value: '1', text: 'Tomorrow' }), h('option', { value: '3', text: 'In 3 days' }), h('option', { value: '7', text: 'Next week' }), h('option', { value: 'clear', text: 'Clear' }))),
    // Mail: folders, read, star, labels, snooze. They never change the status or stage.
    h('span', { class: 'bulk-actions mail-bulk' }, ...bulkMail()),
  )
}

const canPick = () => can('inbox.bulk') && can('inbox.edit')

function bulkMail() {
  const refs = () => [...state.selectedRefs]
  const done = async () => { state.selectedRefs.clear(); await refresh(false); if (state.selected) await loadDetail(state.selected) }
  const act = (action, value, msg) => mailAct(refs(), action, value, (n) => `${msg} (${n})`, done)
  const btn = (text, title, onclick) => h('button', { class: 'bulk-btn', type: 'button', title, onclick }, text)
  const where = state.box || 'inbox'
  return [
    where === 'inbox' || !state.box ? btn('Archive', 'Archive the selected', () => act('folder', 'archive', 'Archived')) : btn('To Inbox', 'Move the selected to the Inbox', () => act('folder', 'inbox', 'Moved to the Inbox')),
    btn('Read', 'Mark the selected as read', () => act('read', true, 'Marked as read')),
    btn('Unread', 'Mark the selected as unread', () => act('read', false, 'Marked as unread')),
    btn('★', 'Star the selected', () => act('star', true, 'Starred')),
    (state.mail?.labels || []).length ? h('select', { 'aria-label': 'Label the selected', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (!v) return; const [on, id] = v.split(':'); act('label', { id: Number(id), on: on === '+' }, on === '+' ? 'Labelled' : 'Label removed') } },
      h('option', { value: '', text: 'Label…' }), ...state.mail.labels.map((l) => h('option', { value: `+:${l.id}`, text: l.name })),
      h('optgroup', { label: 'Remove' }, ...state.mail.labels.map((l) => h('option', { value: `-:${l.id}`, text: l.name })))) : null,
    h('select', { 'aria-label': 'Snooze the selected', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (!v) return; const d = laterChoices('snooze')[Number(v)]; act('snooze', d[1].toISOString(), `Snoozed until ${whenShort(d[1])}`) } },
      h('option', { value: '', text: 'Snooze…' }), ...laterChoices('snooze').map(([t], i) => h('option', { value: i, text: t }))),
    where !== 'spam' ? btn('Spam', 'Move the selected to Spam', () => act('folder', 'spam', 'Moved to Spam')) : null,
    where !== 'trash' ? btn('Trash', 'Move the selected to Trash', () => act('folder', 'trash', 'Moved to Trash')) : null,
    where === 'trash' && can('settings.manage') ? btn('Delete for good', 'Delete the selected for good', () => { if (confirm(`Delete ${state.selectedRefs.size} conversation(s) for good? Their emails, notes and files cannot be brought back.`)) act('delete', true, 'Deleted for good') }) : null,
  ]
}

/** A steady colour for each person, so the same person is easy to spot down the list. */
const avTint = (key) => { let n = 0; for (const c of String(key || '')) n = (n * 31 + c.charCodeAt(0)) >>> 0; return `av-${n % 6}` }

function rowItem(e) {
  const picked = state.selectedRefs.has(e.ref)
  const due = e.follow_up_on && e.follow_up_on <= isoDate(0)
  const late = e.follow_up_on && e.follow_up_on < isoDate(0)
  const toggle = () => { if (picked) state.selectedRefs.delete(e.ref); else state.selectedRefs.add(e.ref); renderRows() }
  const av = h('span', { class: `avatar form-${e.form} ${avTint(e.email || e.name)}`, text: initials(e.name) })
  const star = h('button', { class: `row-star${e.starred ? ' on' : ''}`, type: 'button', 'aria-pressed': String(!!e.starred), 'aria-label': e.starred ? `Remove the star from ${e.name}` : `Star ${e.name}`, title: e.starred ? 'Starred' : 'Star',
    onclick: () => { e.starred = e.starred ? 0 : 1; renderRows(); mailAct([e.ref], 'star', !!e.starred, null, () => refresh(false)) } }, icon('star'))
  const labels = (e.labels || []).map(labelById).filter(Boolean)
  const mailSnip = e.last_mail && !(e.last_kind === 'in' && e.last_mail === (e.snippet || '').slice(0, 160)) ? `${e.last_kind === 'out' ? 'You: ' : ''}${e.last_mail}` : e.snippet
  const subject = e.form === 'cv' ? (e.job || e.career_field || 'Open application') : (e.enquiry_type || e.solution || 'Contact form')
  const touched = lastTouch(e)
  return h('div', { class: `row-item${picked ? ' picked' : ''}${state.selected === e.ref ? ' current' : ''}${e.needs_reply ? ' waiting' : ''}${e.unread ? ' is-unread' : ''}${e.priority ? ` pri-${e.priority}` : ''}`, role: 'listitem', 'data-ref': e.ref },
    h('span', { class: 'lead' },
      canPick() ? h('button', { class: 'sel', type: 'button', 'aria-pressed': String(picked), 'aria-label': `${picked ? 'Unselect' : 'Select'} ${e.name} (${e.ref})`, title: picked ? 'Unselect' : 'Select', onclick: toggle },
        av, h('span', { class: 'tick', 'aria-hidden': 'true', text: '✓' })) : h('span', { class: 'sel static' }, av),
      star),
    h('button', { class: `row${e.needs_reply || e.unread ? ' unread' : ''}`, type: 'button', 'aria-current': state.selected === e.ref ? 'true' : null, onclick: () => { location.hash = `#/${e.ref}` },
      'aria-label': [e.name, e.unread ? 'unread' : '', e.needs_reply ? 'needs a reply' : '', e.overdue ? 'past the reply target' : '', e.priority ? `${PRIORITY[e.priority]} priority` : '', subject, labels.length ? `labels: ${labels.map((l) => l.name).join(', ')}` : ''].filter(Boolean).join(', ') },
      h('span', { class: 'body' },
        h('span', { class: 'l1' },
          e.unread ? h('span', { class: 'ur-dot', title: 'Unread', 'aria-hidden': 'true' }) : null,
          h('span', { class: 'name', text: e.name }),
          h('span', { class: 'time', title: `Last activity ${full(touched)}`, text: ago(touched) })),
        h('span', { class: 'l2' }, h('span', { class: 'l2-main' }, e.organisation ? h('b', { text: e.organisation }) : null, e.organisation ? ' · ' : null,
          e.form === 'cv' && !state.form ? h('span', { class: 'kind-mark cv', title: 'Application', text: 'CV' }) : null,
          h('span', { class: e.form === 'cv' ? 'vac' : null, text: subject })),
          e.form === 'cv' ? (() => { const st = stageList().find((x) => x.key === e.stage) || stageList()[0]; return st ? h('span', { class: `stage-chip st-${st.status}`, text: st.label }) : null })() : null),
        mailSnip ? h('span', { class: 'l-snip', text: mailSnip }) : null,
        // Only what helps decide what to open next. Status, stage, rating and the rest are inside.
        h('span', { class: 'l3' },
          e.overdue ? h('span', { class: 'tag tag-late', title: 'Waiting longer than the reply target', text: 'Overdue' }) : e.needs_reply ? h('span', { class: 'tag tag-hot', text: 'Needs reply' }) : null,
          e.priority === 'urgent' ? priorityTag(e.priority) : null,
          due ? h('span', { class: `tag ${late ? 'tag-late' : 'tag-due'}`, title: `Follow up on ${shortDate(e.follow_up_on)}`, text: late ? 'Follow-up late' : 'Follow up today' }) : null,
          state.box === 'snoozed' && e.snoozed_until ? h('span', { class: 'tag tag-due', title: full(e.snoozed_until), text: `Until ${whenShort(e.snoozed_until)}` }) : null,
          ...labels.slice(0, 2).map((l) => labelChip(l)),
          e.has_cv || e.file_count ? h('span', { class: 'clip', title: [e.has_cv ? 'CV attached' : '', e.file_count ? `${e.file_count} email attachment${e.file_count === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · '), text: '📎' }) : null,
          e.owner && e.owner !== me() ? h('span', { class: 'own', title: `Owner: ${e.owner}` }, h('span', { class: 'avatar xxs', text: initials(e.owner) }), firstName(e.owner)) : null),
      )))
}

function renderRows() {
  const rows = document.getElementById('rows')
  if (!rows) return
  rows.removeAttribute('aria-busy')
  const foot = document.getElementById('list-foot')
  const items = sortedItems()
  const lc = document.querySelector('.lh-count'); if (lc) lc.textContent = state.items.length
  foot.hidden = state.items.length !== 200 && !state.drafts
  fill(foot,
    state.items.length === 200 ? h('span', { text: 'Showing the latest 200. Search or filter to find older ones.' }) : null,
  )
  renderBulk()
  if (state.drafts) {
    fill(foot, h('span', { text: `${state.drafts.length} ${state.box === 'scheduled' ? 'scheduled' : state.drafts.length === 1 ? 'draft' : 'drafts'}` }))
    rows.replaceChildren(...(state.drafts.length ? state.drafts.map(draftRow) : [h('div', { class: 'empty' }, icon(state.box === 'scheduled' ? 'clock' : 'file'),
      h('b', { text: state.box === 'scheduled' ? 'Nothing scheduled.' : 'No drafts.' }),
      h('span', { class: 'fine', text: state.box === 'scheduled' ? 'Use the arrow next to Send to send an email later.' : 'Emails you start are saved here as you write.' }))]))
    return
  }
  if (!items.length && (state.box || state.label) && !state.q && !extraFilters().length) {
    const msg = { inbox: ['Inbox zero.', 'Nothing new. Archived conversations come back when people reply.'], starred: ['No starred conversations.', 'Star a conversation to find it here quickly.'], snoozed: ['Nothing snoozed.', 'Snooze a conversation to hide it until a time you choose.'],
      sent: ['Nothing sent yet.', ''], archive: ['The archive is empty.', ''], spam: ['No spam.', ''], trash: ['Trash is empty.', ''], unread: ['Nothing unread.', ''] }[state.box] || ['No conversations with this label.', 'Add labels from a conversation’s label button, or several at once by selecting them.']
    rows.replaceChildren(h('div', { class: 'empty' }, icon(state.box === 'starred' ? 'star' : state.box === 'trash' ? 'trash' : 'inbox'), h('b', { text: msg[0] }), msg[1] ? h('span', { class: 'fine', text: msg[1] }) : null))
    return
  }
  if (!items.length) {
    const filtered = state.q || extraFilters().length
    const what = describeFilters()
    rows.replaceChildren(h('div', { class: 'empty' }, icon('inbox'),
      h('b', { text: state.q ? `Nothing matches “${state.q}”.` : state.view === 'needs_reply' && !filtered ? 'All caught up.' : state.view === 'due' && !filtered ? 'No follow-ups due.' : state.owner === '-' && state.view === 'open' && !state.q ? 'Everything has an owner.' : 'Nothing here.' }),
      h('span', { class: 'fine', text: state.view === 'needs_reply' && !filtered ? 'No one is waiting for a reply.' : filtered ? `No submissions match: ${what}.` : 'New submissions from the website will appear here.' }),
      filtered ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { state.q = ''; const t = document.querySelector('.search input'); if (t) t.value = ''; location.hash = inboxLink(Object.fromEntries(INBOX_FILTERS.filter((k) => k !== 'view').map((k) => [k, '']))); refresh() }, text: 'Clear search and filters' }) : null))
    return
  }
  const group = ['activity', 'newest'].includes(state.sort || 'activity')
  const out = []
  let last = ''
  for (const e of items) {
    if (group) {
      const b = dayBucket((state.sort || 'activity') === 'newest' ? e.created_at : activityAt(e))
      if (b !== last) { out.push(h('div', { class: 'row-group', role: 'presentation', text: b })); last = b }
    }
    out.push(rowItem(e))
  }
  rows.replaceChildren(...out)
  // Keep the chosen row visible inside the list, without scrolling the page.
  const cur = rows.querySelector('.row-item.current')
  if (cur && (cur.offsetTop < rows.scrollTop || cur.offsetTop + cur.offsetHeight > rows.scrollTop + rows.clientHeight)) rows.scrollTop = cur.offsetTop - 40
}

// Keyboard: J / K (or arrows) move through the list, X selects, Escape goes back to the list.
document.addEventListener('keydown', (ev) => {
  if (state.page !== 'inbox' || ev.ctrlKey || ev.metaKey || ev.altKey) return
  // Never while typing: that includes the email editor, which is not an input but an editable area.
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable || document.querySelector('.modal-wrap')) return
  const items = sortedItems()
  if (!items.length) return
  const i = items.findIndex((x) => x.ref === state.selected)
  const k = ev.key.toLowerCase()
  if (k === 'j' || k === 'arrowdown') { ev.preventDefault(); location.hash = `#/${items[Math.min(i + 1, items.length - 1)].ref}` }
  else if (k === 'k' || k === 'arrowup') { ev.preventDefault(); location.hash = `#/${items[Math.max(i - 1, 0)].ref}` }
  else if (k === 'x' && state.selected && canPick()) { ev.preventDefault(); if (state.selectedRefs.has(state.selected)) state.selectedRefs.delete(state.selected); else state.selectedRefs.add(state.selected); renderRows() }
  else if (ev.key === '?') { ev.preventDefault(); shortcutsHelp() }
  else if (k === 'escape' && state.selected) { location.hash = inboxLink({}) }
  else if (k === 'r' && state.selected && state.focusReply) { ev.preventDefault(); state.focusReply() }
  else if (k === 's' && state.selected) { ev.preventDefault(); const it = items[i]; if (it) mailAct([it.ref], 'star', !it.starred, it.starred ? 'Star removed' : 'Starred') }
  else if (k === 'e' && state.selected && can('inbox.edit')) { ev.preventDefault(); const nextRef = items[i + 1]?.ref; mailAct([state.selected], 'folder', state.box === 'archive' ? 'inbox' : 'archive', state.box === 'archive' ? 'Moved to the Inbox' : 'Archived', async () => { await refresh(false); location.hash = nextRef ? `#/${nextRef}` : inboxLink({}) }) }
})

// ---------- one submission ----------
function renderDetailEmpty() {
  const s = state.stats
  document.getElementById('detail')?.replaceChildren(h('div', { class: 'card empty detail-empty' }, icon('inbox'),
    h('b', { text: s && s.needs_reply ? `${s.needs_reply} waiting for a reply` : 'All caught up' }),
    h('span', { class: 'fine', text: 'Pick a message on the left to read it.' }),
    s && s.needs_reply && state.view !== 'needs_reply' ? h('a', { class: 'btn btn-quiet btn-small', href: inboxLink({ view: 'needs_reply' }), text: 'Show what needs a reply' }) : null))
}

async function loadDetail(ref) {
  const box = document.getElementById('detail')
  try {
    state.detail = await call(`/api/enquiries/${ref}`)
    renderDetail()
  } catch (e) {
    if (e.message !== 'signed out') box.replaceChildren(emptyCard(e.message))
  }
}

async function patch(e, body, message = 'Saved') {
  try {
    await call(`/api/enquiries/${e.ref}`, { method: 'PATCH', body: JSON.stringify(body) })
    toast(message)
    await Promise.all([loadDetail(e.ref), refresh(false)])
  } catch (x) { toast(x.message, true) }
}

function renderDetail() {
  const { enquiry: e, messages, others, candidate, related } = state.detail
  const box = document.getElementById('detail')
  const form = e.form || 'enquiry'
  const phoneDigits = (e.phone || '').replace(/[^\d+]/g, '')
  const wa = phoneDigits.replace(/^\+/, '').replace(/^0/, '254')
  const editable = can('inbox.edit')
  const reload = () => Promise.all([loadDetail(e.ref), refresh(false)])

  // ---- composer: an email (To, Cc, Bcc, formatting, files, signature) or an internal note ----
  // The email composer is kept while this conversation is open, so nothing written is lost when the page redraws.
  if (state.live?.ref !== e.ref) { state.live?.c.flush(); state.live = can('inbox.reply') ? { ref: e.ref, c: mailComposer({ e, onSent: reload }), loaded: false } : null }
  const mail = state.live?.c || null
  if (mail && !state.live.loaded && state.detail.mail?.drafts) {
    state.live.loaded = true
    call(`/api/mail/drafts?ref=${e.ref}`).then((r) => { const d = r.drafts.find((x) => x.kind !== 'new'); if (d && !mail.draftId) { mail.load(d); state.composeOpen = e.ref; document.getElementById('composer')?.classList.remove('collapsed'); toast('Your draft for this conversation is back in the editor.') } }).catch(() => {})
  }
  const noteText = h('textarea', { 'aria-label': 'Internal note', id: 'composer-text', placeholder: 'Only your team sees notes. Mention what you did or what to do next.' })
  const noteBtn = h('button', { class: 'btn btn-primary', type: 'button', text: 'Add note' })
  const notePane = h('div', { class: 'note-pane' }, noteText, h('div', { class: 'composer-foot' }, h('span', { class: 'hint', text: 'Notes are never emailed · Ctrl + Enter adds it' }), noteBtn))
  const addNote = async () => {
    const body = noteText.value.trim()
    if (!body) { noteText.focus(); return }
    noteBtn.disabled = true
    try { await call(`/api/enquiries/${e.ref}/notes`, { method: 'POST', body: JSON.stringify({ body }) }); noteText.value = ''; toast('Note added'); await reload() } catch (x) { toast(x.message, true) } finally { noteBtn.disabled = false }
  }
  noteBtn.addEventListener('click', addNote)
  noteText.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); addNote() } })
  const composer = h('section', { class: 'card composer', id: 'composer', 'aria-label': 'Write an email or a note' })
  const modes = h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'Message type', style: 'flex: none' },
    h('button', { type: 'button', 'data-mode': 'reply', onclick: () => setMode('reply') }, icon('mail'), 'Email'),
    h('button', { type: 'button', 'data-mode': 'note', onclick: () => setMode('note') }, icon('file'), 'Internal note'),
  )
  const mailSpot = mail ? mail.mount() : h('div')
  const setMode = (mode) => {
    if (mode === 'reply' && !can('inbox.reply')) mode = 'note'
    if (mode === 'note' && !can('inbox.note')) mode = 'reply'
    state.mode = mode
    composer.classList.toggle('note', mode === 'note')
    modes.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)))
    mailSpot.hidden = mode !== 'reply'
    notePane.hidden = mode !== 'note'
  }
  // Closed to a single "Write a reply…" line until someone starts writing: the conversation stays the focus.
  const hasDraft = !!(mail && (mail.draftId || mail.dirty))
  const isOpenC = () => state.composeOpen === e.ref || hasDraft
  const openComposer = () => { state.composeOpen = e.ref; composer.classList.remove('collapsed') }
  const closeComposer = () => { mail?.flush(); state.composeOpen = null; composer.classList.add('collapsed') }
  const closed = h('div', { class: 'composer-closed' },
    h('button', { class: 'cc-write', type: 'button', onclick: () => focusComposer(can('inbox.reply') ? 'reply' : 'note') }, icon('reply'), can('inbox.reply') ? `Write a reply to ${firstName(e.name)}…` : 'Add an internal note…'),
    can('inbox.reply') && can('inbox.note') ? h('button', { class: 'link-btn', type: 'button', onclick: () => focusComposer('note') }, 'Add a note') : null)
  composer.append(closed, h('div', { class: 'composer-open' },
    h('div', { class: 'composer-top' }, modes, h('button', { class: 'icon-btn sm composer-x', type: 'button', title: 'Close (what you wrote is kept as a draft)', 'aria-label': 'Close the editor', onclick: closeComposer }, '✕')),
    mailSpot, notePane))
  if (!isOpenC()) composer.classList.add('collapsed')
  if (!can('inbox.reply')) modes.querySelector('[data-mode=reply]').hidden = true
  if (!can('inbox.note')) modes.querySelector('[data-mode=note]').hidden = true
  if (!can('inbox.reply') && !can('inbox.note')) composer.hidden = true

  // ---- status: one compact selector; the outcomes (won, lost, closed) are inside it ----
  const statusPick = (list, finals, current, onPick, labelText) => {
    const sel = h('select', { class: 'status-select', 'aria-label': labelText, disabled: editable ? null : true,
      onchange: () => { const v = sel.value; if (v && v !== current) onPick(v) } },
      ...list.map(([k, t]) => h('option', { value: k, selected: k === current ? true : null, text: t })),
      finals.length ? h('optgroup', { label: 'Outcome' }, ...finals.map(([k, t]) => h('option', { value: k, selected: k === current ? true : null, text: t }))) : null)
    return h('label', { class: 'status-pick' }, h('span', { class: 'fine', text: labelText }), sel)
  }
  let stepper = statusPick(MAIN_STEPS.map((st) => [st, label(form, st)]), OUTCOMES.map((st) => [st, label(form, st)]), e.status,
    (v) => patch(e, { status: v }, `Moved to ${label(form, v)}`), 'Status')
  // Applications follow the recruitment stages from Settings → Hiring process.
  if (form === 'cv' && (state.detail.stages || []).length) {
    const sts = state.detail.stages
    stepper = statusPick(sts.filter((x) => !isFinal(x)).map((x) => [x.key, x.label]), sts.filter(isFinal).map((x) => [x.key, x.label]), e.stage,
      (v) => moveStage([e.ref], v, reload), 'Stage')
  }

  // ---- assignment, priority and follow-up ----
  const teamNames = (state.team || []).map((t) => t.name)
  const owner = h('select', { name: 'owner', disabled: editable ? null : true, onchange: () => patch(e, { owner: owner.value }, owner.value ? `Assigned to ${owner.value}` : 'Unassigned') },
    h('option', { value: '', text: 'Unassigned' }),
    ...[...new Set([...teamNames, ...(e.owner ? [e.owner] : [])])].map((n) => h('option', { value: n, selected: e.owner === n ? true : null, text: n === me() ? `${n} (you)` : n })))
  const priority = h('div', { class: 'seg-ctl mini pri-seg', role: 'group', 'aria-label': 'Priority' },
    ...[['', 'Normal'], ['high', 'High'], ['urgent', 'Urgent']].map(([k, t]) => h('button', { type: 'button', class: k ? `p-${k}` : null, 'aria-pressed': String((e.priority || '') === k), disabled: editable ? null : true,
      onclick: () => { if ((e.priority || '') !== k) patch(e, { priority: k }, `Priority: ${t}`) } }, t)))
  const follow = h('input', { name: 'follow', type: 'date', value: e.follow_up_on || '', disabled: editable ? null : true, onchange: () => patch(e, { follow_up_on: follow.value }, follow.value ? `Follow-up set for ${shortDate(follow.value)}` : 'Follow-up cleared') })
  const followState = e.follow_up_on ? (e.follow_up_on < isoDate(0) ? h('span', { class: 'tag tag-late', text: `Late: was due ${shortDate(e.follow_up_on)}` }) : e.follow_up_on === isoDate(0) ? h('span', { class: 'tag tag-due', text: 'Due today' }) : null) : null
  const manageCard = h('section', { class: 'card manage' },
    h('div', { class: 'card-h' }, h('h3', { text: 'Owner and follow-up' })),
    h('div', { class: 'card-b' },
      h('label', { class: 'field' }, 'Owner', owner),
      h('div', { class: 'field' }, h('span', { text: 'Priority' }), priority),
      h('label', { class: 'field' }, h('span', {}, 'Follow up on ', followState), follow),
      editable && e.follow_up_on ? h('button', { class: 'link-btn', type: 'button', onclick: () => patch(e, { follow_up_on: '' }, 'Follow-up cleared') }, 'Clear the follow-up date') : null,
      editable ? h('button', { class: 'link-btn', type: 'button', onclick: () => openTaskModal({ ref: e.ref, name: e.name, form, kind: 'task', onDone: () => loadDetail(e.ref) }) }, '+ Add a reminder') : null))

  // ---- what they sent, with the form's answers ----
  const facts = [
    ['Enquiry type', e.enquiry_type], ['Service of interest', e.solution], ['Roles needed', e.roles], ['Number of people', e.headcount],
    ['Team location', e.team_location], ['Intended start', e.start_date],
    ...Object.entries(e.details || {}),
    ['Source', e.source], ['Sent from page', e.source_page],
  ].filter(([k, v], i, all) => v && all.findIndex(([k2]) => k2 === k) === i)
  // Their message is usually also the first email in the conversation: show it once, there, and keep this card to the form's answers.
  const squash = (t) => String(t || '').replace(/\s+/g, ' ').trim()
  const firstIn = messages.find((m) => m.kind === 'in')
  const repeated = !!e.message && !!firstIn && squash(firstIn.body).startsWith(squash(e.message).slice(0, 200))
  const FACTS_SHOWN = 6
  const allFacts = state.factsAll === e.ref
  const original = (e.message && !repeated) || facts.length ? h('section', { class: 'card sent sent-summary', 'aria-label': 'Original submission' },
    h('div', { class: 'sent-h' }, h('b', { text: form === 'cv' ? 'Their application' : 'What they asked about' }), h('span', { class: 'fine', title: full(e.created_at), text: `Sent from the website ${full(e.created_at)}` })),
    e.message && !repeated ? h('div', { class: 'msg-body', text: e.message }) : null,
    facts.length ? h('dl', { class: 'facts-inline' }, ...(allFacts ? facts : facts.slice(0, FACTS_SHOWN)).map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', { text: v })))) : null,
    facts.length > FACTS_SHOWN ? h('button', { class: 'link-btn facts-more', type: 'button', 'aria-expanded': String(allFacts), onclick: () => { state.factsAll = allFacts ? null : e.ref; renderDetail() } },
      allFacts ? 'Show fewer' : `Show all ${facts.length} answers`) : null) : null

  // ---- conversation: emails and notes, filterable ----
  const showEvents = localStorage.getItem('crm-events') === 'on'
  const filter = state.threadFilter || 'all'
  const talk = messages.filter((m) => m.kind !== 'event')
  const counts = { all: talk.length, mail: talk.filter((m) => m.kind === 'in' || m.kind === 'out').length, note: talk.filter((m) => m.kind === 'note').length }
  const keep = (m) => (m.kind === 'event' ? showEvents && filter === 'all' : filter === 'all' || (filter === 'mail' ? m.kind !== 'note' : m.kind === 'note'))
  // Emails: the latest two open, earlier ones folded to a line (open any of them, or all).
  const mails = messages.filter((m) => m.kind === 'in' || m.kind === 'out')
  if (state.openMails?.ref !== e.ref) state.openMails = { ref: e.ref, ids: new Set(mails.slice(-1).map((m) => m.id)), all: false }
  const find = state.threadFind?.ref === e.ref ? state.threadFind.q : ''
  if (state.openMeta?.ref !== e.ref) state.openMeta = { ref: e.ref, ids: new Set() }
  const ctx = { ref: e.ref, metaOpen: (id) => state.openMeta.ids.has(id), toggleMeta: (id) => { const s2 = state.openMeta.ids; if (s2.has(id)) s2.delete(id); else s2.add(id); renderDetail() }, isOpen: (id) => state.openMails.all || !!find || state.openMails.ids.has(id), toggle: (id) => { const s = state.openMails; if (s.all) { s.all = false; s.ids = new Set(mails.map((m) => m.id)) } if (s.ids.has(id)) s.ids.delete(id); else s.ids.add(id); renderDetail() } }
  let lastDay = ''
  const thread = []
  for (const m of messages) {
    if (!keep(m)) continue
    if (find && !`${m.body} ${m.subject || ''} ${m.author || ''} ${m.from_addr || ''} ${m.to_addr || ''}`.toLowerCase().includes(find.toLowerCase())) continue
    const d = dayName(m.created_at)
    if (d !== lastDay) { thread.push(h('div', { class: 'day-sep', text: d })); lastDay = d }
    thread.push(m.kind === 'in' || m.kind === 'out' ? mailCard(m, ctx) : renderMessage(m))
  }
  if (find && !thread.length) thread.push(h('p', { class: 'thread-empty fine', text: `Nothing in this conversation matches “${find}”.` }))
  if (!thread.length) thread.push(h('p', { class: 'thread-empty fine', text: filter === 'note' ? 'No internal notes yet. Use “Internal note” below to add one.' : filter === 'mail' ? 'No emails yet.' : `No emails or notes yet. ${e.message ? 'Their message is above.' : ''}` }))
  const allOpen = state.openMails.all || mails.every((m) => state.openMails.ids.has(m.id))
  const findBox = h('input', { type: 'search', class: 'mini-search thread-find', placeholder: 'Find in conversation', 'aria-label': 'Find in this conversation', value: find,
    oninput: (ev) => { state.threadFind = { ref: e.ref, q: ev.target.value.trim() }; clearTimeout(state.findT); state.findT = setTimeout(() => { renderDetail(); const f = document.querySelector('.thread-find'); if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length) } }, 250) } })
  const foldBtn = mails.length > 1 ? h('button', { class: 'icon-btn sm', type: 'button', title: allOpen ? 'Fold the older emails' : `Open all ${mails.length} emails`, 'aria-label': allOpen ? 'Fold the older emails' : `Open all ${mails.length} emails`, 'aria-pressed': String(allOpen), onclick: () => { state.openMails = { ref: e.ref, ids: new Set(allOpen ? mails.slice(-1).map((m) => m.id) : []), all: !allOpen }; renderDetail() } }, icon(allOpen ? 'collapse' : 'expand')) : null
  // Conversation settings: what to show. Kept out of sight because most people never change them.
  const threadMenu = dropMenu(h('button', { class: 'icon-btn sm', type: 'button', title: 'Conversation settings', 'aria-label': 'Conversation settings' }, icon('filter')), [
    ...[['all', 'Show everything'], ['mail', 'Show emails only'], ['note', 'Show internal notes only']].map(([k, t]) => [`${filter === k ? '✓ ' : ''}${t}`, () => { state.threadFilter = k; renderDetail() }]),
    'hr',
    [showEvents ? 'Hide small updates' : 'Show small updates (assigned, status changed…)', () => { localStorage.setItem('crm-events', showEvents ? 'off' : 'on'); renderDetail() }],
  ])

  // ---- tasks and interviews on this submission (loaded after the page shows) ----
  const tasksList = h('ul', { class: 'task-list' })
  const tasksCard = h('section', { class: 'card', hidden: true },
    h('div', { class: 'card-h' }, h('h3', { text: form === 'cv' ? 'Interviews, tasks and reminders' : 'Tasks and reminders' }),
      editable ? h('button', { class: 'link-btn', type: 'button', onclick: () => openTaskModal({ ref: e.ref, name: e.name, form, onDone: () => loadDetail(e.ref) }), text: '+ Add' }) : null),
    h('div', { class: 'card-b' }, tasksList))
  call(`/api/tasks?ref=${e.ref}&status=all`).then((r) => {
    const list = r.items.sort((a, b) => (!!a.done_at - !!b.done_at) || String(a.due_on || '9').localeCompare(String(b.due_on || '9')))
    tasksCard.hidden = !list.length
    fill(tasksList, ...list.map((t) => taskRow(t, () => loadDetail(e.ref), { compact: true })))
  }).catch(() => {})

  // ---- scorecard (applications): everyone's scores, and your own ----
  const scoreCard = form === 'cv' ? h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', { text: 'Scorecard' })), h('div', { class: 'card-b' }, h('p', { class: 'fine', text: 'Loading…' }))) : null
  if (scoreCard) loadScorecard(e.ref, scoreCard.lastChild)

  // ---- position in the list, for previous / next ----
  const list = sortedItems()
  const pos = list.findIndex((x) => x.ref === e.ref)
  const prev = pos > 0 ? list[pos - 1] : null
  const next = pos >= 0 && pos < list.length - 1 ? list[pos + 1] : null
  const copy = (text, what) => h('button', { class: 'copy-btn', type: 'button', title: `Copy ${what}`, 'aria-label': `Copy ${what}`, onclick: async () => { try { await navigator.clipboard.writeText(text); toast(`${what[0].toUpperCase()}${what.slice(1)} copied`) } catch { /* ignore */ } }, text: '⧉' })
  const focusComposer = (mode) => {
    openComposer()
    setMode(mode)
    if (mode === 'note') noteText.focus(); else mail?.focus()
    composer.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  state.focusReply = composer.hidden ? null : () => focusComposer(can('inbox.reply') ? 'reply' : 'note')
  state.compose = mail ? (kind, m) => { openComposer(); setMode('reply'); mail.start(kind, m); composer.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } : null

  // The details panel (owner, priority, follow-up and the rest) can be hidden to give the conversation the room.
  const asidePref = localStorage.getItem('crm-aside')
  const asideOpen = asidePref ? asidePref === 'open' : window.innerWidth >= 1800
  const asideBtn = h('button', { class: `btn btn-quiet btn-small aside-toggle${asideOpen ? ' on' : ''}`, type: 'button', 'aria-pressed': String(asideOpen), title: asideOpen ? 'Hide the details panel' : 'Show owner, priority, follow-up and more',
    onclick: () => { localStorage.setItem('crm-aside', asideOpen ? 'closed' : 'open'); renderDetail() } }, icon('sidebar'), 'Details')
  fill(box,
    h('div', { class: `dgrid${asideOpen ? '' : ' aside-closed'}` },
      h('div', { class: 'maincol' },
        h('div', { class: 'detail-nav' },
          h('button', { class: 'btn btn-quiet btn-small back', type: 'button', onclick: () => { location.hash = inboxLink({}) } }, icon('back'), 'List'),
          mailToolbar(e, reload),
          asideBtn,
          h('span', { class: 'nav-arrows' },
            h('button', { class: 'icon-btn sm', type: 'button', title: 'Previous (K)', 'aria-label': 'Previous', disabled: prev ? null : true, onclick: () => { location.hash = `#/${prev.ref}` } }, '‹'),
            h('button', { class: 'icon-btn sm', type: 'button', title: 'Next (J)', 'aria-label': 'Next', disabled: next ? null : true, onclick: () => { location.hash = `#/${next.ref}` } }, '›'),
            h('button', { class: 'icon-btn sm close-detail', type: 'button', title: 'Close (Esc)', 'aria-label': 'Close', onclick: () => { location.hash = inboxLink({}) } }, '✕'))),
        // Who they are, what state it is in, and what to do next.
        h('section', { class: 'card hero', 'aria-label': form === 'cv' ? 'Candidate' : 'Contact' },
          h('div', { class: 'hero-top' },
            h('span', { class: `avatar md form-${form} ${avTint(e.email || e.name)}`, text: initials(e.name) }),
            h('div', { class: 'who2' },
              h('div', { class: 'meta' }, formTag(form), h('span', { class: 'ref', text: e.ref }), copy(e.ref, 'reference'),
                e.job ? h('a', { class: 'job-link', href: can('jobs.view') || can('jobs.manage') ? `#/jobs/${e.job.id}` : null, text: e.job.title }) : null,
                priorityTag(e.priority),
                e.needs_reply ? h('span', { class: 'tag tag-hot', text: 'Needs reply' }) : null,
                h('span', { title: full(e.created_at), text: `Received ${agoLong(e.created_at)}` })),
              h('h2', { text: e.name }),
              h('div', { class: 'meta contact-line' },
                e.organisation ? h('span', { class: 'org', text: e.organisation }) : null,
                h('span', { class: 'with-copy' }, h('a', { href: `mailto:${e.email}`, text: e.email }), copy(e.email, 'email')),
                e.phone ? h('span', { class: 'with-copy' }, h('a', { href: `tel:${phoneDigits}`, text: e.phone }), copy(e.phone, 'phone number')) : null),
              e.owner !== me() || e.follow_up_on ? h('div', { class: 'meta' }, e.owner !== me() ? h('span', {}, 'Owner: ', h('b', { text: e.owner || 'Unassigned' })) : null,
                e.follow_up_on ? h('span', { text: `${e.owner !== me() ? '· ' : ''}Follow up ${shortDate(e.follow_up_on)}` }) : null) : null,
              mailStatus(e),
            ),
            // Where it is: the stage (applications) or status, at the top right where the eye looks for it.
            h('div', { class: 'hero-stage' }, stepper),
          ),
          h('div', { class: 'actions' },
            !composer.hidden ? h('button', { class: 'btn btn-primary btn-small', type: 'button', title: 'R', onclick: () => focusComposer(can('inbox.reply') ? 'reply' : 'note') }, icon('reply'), can('inbox.reply') ? 'Reply' : 'Add note') : null,
            !composer.hidden && can('inbox.note') && can('inbox.reply') ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => focusComposer('note') }, icon('file'), 'Note') : null,
            phoneDigits ? h('a', { class: 'btn btn-quiet btn-small', href: `tel:${phoneDigits}` }, icon('phone'), 'Call') : null,
            editable && e.owner !== me() && me() ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => patch(e, { owner: me() }, 'Assigned to you') }, icon('users'), 'Assign to me') : null,
            (() => {
              const more = [
                editable && form !== 'cv' && !OUTCOMES.includes(e.status) ? ['Mark as resolved', () => patch(e, { status: 'closed' }, `Marked as resolved (${label(form, 'closed')})`), { icon: 'check' }] : null,
                mail && mails.length ? ['Forward', () => state.compose('forward', mails[mails.length - 1]), { icon: 'forward' }] : null,
                wa.length >= 9 ? ['WhatsApp', () => window.open(`https://wa.me/${wa}`, '_blank', 'noopener'), { icon: 'chat' }] : null,
                editable && form !== 'cv' ? ['Plan a call', () => openTaskModal({ ref: e.ref, name: e.name, form, kind: 'call', onDone: () => loadDetail(e.ref) }), { icon: 'check' }] : null,
                e.contact_id && can('contacts.view') ? [form === 'cv' ? 'Candidate profile' : 'Contact record', () => { location.hash = form === 'cv' ? `#/candidates/${e.contact_id}` : `#/contacts/${e.contact_id}` }, { icon: 'users' }] : null,
              ].filter(Boolean)
              return more.length ? dropMenu(h('button', { class: 'btn btn-quiet btn-small', type: 'button' }, 'More', h('span', { class: 'caret', 'aria-hidden': 'true', text: ' ▾' })), more) : null
            })(),
          ),
          form === 'cv' ? h('div', { class: 'cand-bar' },
            h('span', { class: 'fine', text: 'Rating' }), stars(e.rating, editable ? (n) => patch(e, { rating: n }, n ? `Rated ${n} of 5` : 'Rating removed') : null),
            e.details?.Screening ? h('span', { class: 'tag tag-due', title: 'An answer differs from the preferred one', text: e.details.Screening }) : null,
            e.knockouts?.length ? h('span', { class: 'tag tag-hot', title: 'Knock-out questions answered differently', text: `Did not meet: ${e.knockouts.join('; ')}` }) : null,
            e.withdrawn_at ? h('span', { class: 'tag', title: e.withdraw_reason || '', text: `Withdrawn by the applicant ${dayName(e.withdrawn_at)}` }) : null,
            can('jobs.manage') || can('inbox.edit') ? h('button', { class: 'link-btn', type: 'button', title: 'The applicant’s private page: progress, documents, interview times, offer', onclick: () => copyApplicantLink(e.ref) }, 'Applicant link') : null) : null,
        ),
        original,
        h('div', { class: 'thread-h' },
          h('h3', {}, 'Conversation', h('span', { class: 'fine', text: ` · ${counts.mail} ${counts.mail === 1 ? 'email' : 'emails'}, ${counts.note} ${counts.note === 1 ? 'note' : 'notes'}` })),
          // Find only appears once a conversation is long enough to need it.
          h('div', { class: 'thread-tools' }, talk.length > 6 || find ? findBox : null, foldBtn, threadMenu)),
        h('div', { class: 'thread', 'aria-live': 'polite' }, ...thread),
        find ? h('p', { class: 'fine find-count', role: 'status' }) : null,
        composer,
      ),
      h('aside', { class: 'aside', 'aria-label': 'About this submission' },
        // Only shown when the panel opens over the conversation (not enough room beside it).
        h('div', { class: 'aside-head' }, h('b', { text: 'Details' }),
          h('button', { class: 'icon-btn sm', type: 'button', title: 'Close', 'aria-label': 'Close the details panel', onclick: () => { localStorage.setItem('crm-aside', 'closed'); renderDetail() } }, '✕')),
        form === 'cv' ? recruitSummary(e, candidate, reload) : null,
        manageCard,
        tasksCard,
        scoreCard,
        form !== 'cv' && e.has_cv ? cvCard(e) : null,
        e.files?.length ? h('section', { class: 'card' },
          h('div', { class: 'card-h' }, h('h3', { text: 'Documents' })),
          h('div', { class: 'card-b stack-sm' }, ...e.files.map((f, i) => can('inbox.cv_download') ? h('a', { class: 'file', href: `/api/enquiries/${e.ref}/file/${i}`, download: f.name },
            h('span', { class: 'ic', text: f.name.split('.').pop().toUpperCase().slice(0, 4) }),
            h('span', {}, h('b', { text: f.label }), h('span', { text: `${f.name} · ${fmtSize(f.size)} · Download` })))
            : h('p', { class: 'fine', text: `${f.label}: ${f.name}` })))) : null,
        form === 'cv' ? applicationCards(e, () => loadDetail(e.ref)) : null,
        form === 'cv' && e.job?.id ? clientCard(e) : null,
        filesCard(e),
        relatedCard(e, others, related),
      ),
    ),
  )
  setMode(state.mode)
  if (find) { const n = highlight(box.querySelector('.thread'), find); const c = box.querySelector('.find-count'); if (c) c.textContent = n ? `${n} match${n === 1 ? '' : 'es'}` : '' }
}

/** The CV file, or why it can't be downloaded. */
function cvCard(e) {
  return h('section', { class: 'card' },
    h('div', { class: 'card-h' }, h('h3', { text: 'CV' })),
    h('div', { class: 'card-b' }, cvLink(e)))
}
function cvLink(e) {
  if (!e.has_cv) return h('p', { class: 'fine', text: 'No CV file was sent.' })
  return can('inbox.cv_download') ? h('a', { class: 'file', href: `/api/enquiries/${e.ref}/cv`, download: e.cv_name || 'cv' },
    h('span', { class: 'ic', text: (e.cv_name || '').split('.').pop().toUpperCase().slice(0, 4) || 'FILE' }),
    h('span', {}, h('b', { text: e.cv_name || 'CV' }), h('span', { text: `${e.cv_size ? fmtSize(e.cv_size) : ''} · Download` })))
    : h('p', { class: 'fine', text: `${e.cv_name || 'A CV'} is attached. You don’t have access to download CV files.` })
}

/** For applications: the vacancy, where it stands, the candidate in brief, and the next recruitment steps. */
function recruitSummary(e, cand, reload) {
  const edit = canRecruit()
  const st = stageList().find((x) => x.key === e.stage)
  const ended = ['won', 'lost', 'closed'].includes(st?.status)
  const has = (k) => stageList().some((x) => x.key === k)
  const firstOf = (status) => stageList().find((x) => x.status === status)?.key
  const lost = firstOf('lost')
  const exp = cand?.experience || e.details?.['Years of experience'] || ''
  const skills = (cand?.skills || '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)
  const rows = [
    ['Vacancy', e.job ? h('a', { href: can('jobs.view') || can('jobs.manage') ? `#/jobs/${e.job.id}` : null, text: e.job.title }) : (e.details?.['Career field'] ? `Open application · ${e.details['Career field']}` : 'Open application')],
    ['Stage', e.stage ? stageTag(e.stage) : '–'],
    ['Recruiter', e.job?.recruiter || e.owner || 'Not set'],
    e.job?.hiring_manager ? ['Hiring manager', e.job.hiring_manager] : null,
    exp ? ['Experience', exp] : null,
    cand?.education || e.details?.['Highest qualification'] ? ['Education', cand?.education || e.details['Highest qualification']] : null,
    cand?.location || e.details?.Location ? ['Location', cand?.location || e.details.Location] : null,
    e.screen_score != null ? ['Screening score', `${Math.round(e.screen_score)}%${e.screen_decision ? ` · ${e.screen_decision === 'shortlist' ? 'shortlisted' : e.screen_decision === 'reject' ? 'not taken forward' : e.screen_decision}` : ''}`] : null,
  ].filter(Boolean)
  const action = (text, onclick, cls = 'btn-quiet') => h('button', { class: `btn ${cls} btn-small`, type: 'button', onclick }, text)
  return h('section', { class: 'card recruit-sum', 'aria-label': 'Application' },
    h('div', { class: 'card-h' }, h('h3', { text: 'Application' }), e.contact_id ? h('a', { class: 'link-btn', href: `#/candidates/${e.contact_id}`, text: 'Profile' }) : null),
    h('div', { class: 'card-b' },
      h('dl', { class: 'facts' }, ...rows.map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', {}, v)))),
      skills.length ? h('div', {}, h('span', { class: 'fine', text: 'Skills' }), h('div', { class: 'chips-row' }, ...skills.slice(0, 12).map((x) => h('span', { class: 'chip', text: x })))) : null,
      !cand?.skills && !exp && edit && e.has_cv ? h('p', { class: 'fine' }, 'No skills or experience on the profile yet. ', h('button', { class: 'link-btn', type: 'button', onclick: () => readCvNow(e.contact_id, reload) }, 'Read the CV')) : null,
      cvLink(e),
      edit && !ended ? h('div', { class: 'recruit-actions', role: 'group', 'aria-label': 'Next steps' },
        h('a', { class: 'btn btn-quiet btn-small', href: `#/screening${e.job_id ? `?job=${e.job_id}` : ''}` }, 'Screen'),
        has('shortlisted') && e.stage !== 'shortlisted' ? action('Shortlist', () => moveStage([e.ref], 'shortlisted', reload)) : null,
        action('Schedule interview', () => openTaskModal({ ref: e.ref, name: e.name, form: 'cv', kind: 'interview', onDone: reload })),
        e.offer ? h('a', { class: 'btn btn-quiet btn-small', href: `#/offers/${e.offer.id}` }, 'Open the offer')
          : can('recruit.offers') ? action('Select for offer', async () => {
            const why = prompt(`Why ${firstName(e.name)}? (shown to whoever approves the offer)`)
            if (!why) return
            try { const r = await call('/api/recruit/offers', { method: 'POST', body: JSON.stringify({ ref: e.ref, recommendation: why }) }); toast('Selected. Complete the offer next.'); location.hash = `#/offers/${r.id}` } catch (x) { toast(x.message, true) }
          }) : null,
        lost ? action('Not successful…', () => moveStage([e.ref], lost, reload), 'btn-quiet danger') : null) : null))
}

/** Earlier submissions from this person, possible duplicates and others at the same organisation. */
function relatedCard(e, others, related = {}) {
  const dups = related.duplicates || []
  const colleagues = related.colleagues || []
  if (!others.length && !dups.length && !colleagues.length) return null
  return h('section', { class: 'card related' },
    h('div', { class: 'card-h' }, h('h3', { text: 'Related' })),
    h('div', { class: 'card-b' },
      others.length ? h('div', {}, h('h4', { text: `Earlier from ${firstName(e.name)} (${others.length})` }),
        h('ul', { class: 'history' }, ...others.map((o) => h('li', {}, h('a', { href: `#/${o.ref}` }, h('span', { text: `${o.ref} · ${FORM_SHORT[o.form] || ''} · ${agoLong(o.created_at)}` }), statusTag(o.form, o.status)))))) : null,
      dups.length ? h('div', {}, h('h4', {}, 'Possible duplicates ', h('span', { class: 'tag tag-due', text: dups.length })),
        h('p', { class: 'fine', text: 'Another contact with the same name or phone number. If it is the same person, merge them from the candidate profile or the contact record.' }),
        h('ul', { class: 'history' }, ...dups.map((d) => h('li', {},
          h('a', { href: d.ref ? `#/${d.ref}` : `#/contacts/${d.id}` }, h('span', { text: `${d.name}${d.email ? ` · ${d.email}` : ''}` }), h('span', { class: 'fine', text: `${d.why} · ${d.submissions} ${d.submissions === 1 ? 'submission' : 'submissions'}` })))))) : null,
      colleagues.length ? h('div', {}, h('h4', {}, `Also at ${e.organisation || 'this organisation'}`, related.companyId && can('contacts.view') ? h('a', { class: 'link-btn', href: `#/companies/${related.companyId}`, text: ' Company' }) : null),
        h('ul', { class: 'history' }, ...colleagues.map((c) => h('li', {},
          h('a', { href: c.ref ? `#/${c.ref}` : `#/contacts/${c.id}` }, h('span', { text: `${c.name}${c.job_title ? ` · ${c.job_title}` : ''}` }), h('span', { class: 'fine', text: c.last ? agoLong(c.last) : '' })))))) : null))
}

function renderMessage(m) {
  const time = new Date(m.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  if (m.kind === 'event') return h('div', { class: 'event', title: full(m.created_at) }, `${m.body}${m.author && m.author !== 'System' ? ` · ${m.author}` : ''} · ${time}`)
  if (m.kind === 'note') return h('article', { class: 'msg msg-note' },
    h('div', { class: 'msg-head' },
      h('span', { class: 'avatar xxs', text: initials(m.author || '?') }),
      h('b', { text: m.author || 'Team' }),
      h('span', { class: 'note-tag', title: 'Only your team sees notes. They are never emailed.', text: 'Internal note' }),
      h('span', { class: 'msg-time', title: full(m.created_at), text: time })),
    h('div', { class: 'msg-body', text: m.body }))
  const who = m.kind === 'in' ? (m.author || m.from_addr) : m.kind === 'out' ? m.author : `Note by ${m.author}`
  return h('article', { class: `msg msg-${m.kind}` },
    h('div', { class: 'msg-head' },
      h('span', { class: `avatar xxs ${m.kind === 'in' ? 'them' : ''}`, text: initials(who || '?') }),
      h('b', { text: who }),
      m.kind === 'out' ? h('span', { text: `to ${m.to_addr}` }) : null,
      h('span', { class: 'msg-time', title: full(m.created_at), text: time }),
      m.kind === 'out' && m.delivery ? h('span', { class: `delivery delivery-${m.delivery}`, text: m.delivery === 'sent' ? '✓ Emailed' : m.delivery === 'logged' ? 'Test mode' : 'Email failed', title: m.delivery === 'logged' ? 'Saved here but not emailed: the portal is in test mode' : '' }) : null,
    ),
    h('div', { class: 'msg-body', text: m.body }),
  )
}


// ---------- jobs ----------
const JOB_STATUS = { draft: 'Draft', pending: 'Waiting for approval', approved: 'Approved', open: 'Published', paused: 'Paused', closed: 'Closed' }
const JOB_OUTCOME = { filled: 'Filled', partly: 'Partly filled', not_filled: 'Not filled', cancelled: 'Cancelled' }

async function loadJobs() {
  try { state.jobs = (await call('/api/portal/jobs')).jobs; state.jobsAt = Date.now() } catch (e) { if (e.message !== 'signed out') toast(e.message, true) }
  return state.jobs || []
}

function pageHead(title, sub, ...actions) {
  return h('div', { class: 'page-head' },
    h('div', {}, h('h2', { text: title }), sub ? h('p', { class: 'muted', text: sub }) : null),
    actions.length ? h('div', { class: 'btn-row' }, ...actions) : null)
}

// ---------- analytics: the form funnel ----------
/** Settings → Assignment: rules that give new submissions an owner, and an optional rotation. */
/** Settings → Security: sign-in length, passwords, lock-outs, invitations and unused accounts. */
function securityPanels(draft, touch, note, panel) {
  const sec = draft.security = { ...(draft.security || {}) }
  const set = (k, v) => { sec[k] = v; touch() }
  const num = (k, lbl, min, max, hint) => fieldBox(lbl, h('input', { type: 'number', min, max, step: 1, value: sec[k], oninput: (e) => set(k, Number(e.target.value)) }), hint)
  const pick = (k, lbl, pairs, hint) => fieldBox(lbl, h('select', { onchange: (e) => set(k, Number(e.target.value)) }, ...options(pairs, sec[k])), hint)
  const domains = h('textarea', { rows: 2, placeholder: 'avenyraglobal.com', oninput: (e) => set('allowedDomains', e.target.value.split(/[\s,;]+/).map((x) => x.trim().replace(/^@/, '')).filter(Boolean)) }, (sec.allowedDomains || []).join('\n'))
  return [
    panel('Signing in', note,
      h('div', { class: 'pad grid-form' },
        fieldBox('Two-step sign-in', h('select', { onchange: (e) => set('twoStep', e.target.value) }, ...options([['optional', 'Each person chooses'], ['admins', 'Required for admins'], ['everyone', 'Required for everyone']], sec.twoStep || 'admins')),
          'A code from an authenticator app after the password. People it is required for set it up at their next sign-in, and can do nothing else until they have. Each person turns it on in My account → Two-step sign-in.'),
        num('sessionHours', 'Stay signed in for (hours)', 1, 168, 'After this, everyone signs in again. 12 hours covers a working day.'),
        pick('idleMinutes', 'Sign out when idle', [[0, 'Never'], [15, 'After 15 minutes'], [30, 'After 30 minutes'], [60, 'After 1 hour'], [120, 'After 2 hours'], [240, 'After 4 hours'], [480, 'After 8 hours']], 'Useful on shared computers.'),
        pick('maxSessions', 'Devices per person', [[0, 'No limit'], [1, '1 (signing in elsewhere signs out the first)'], [2, '2'], [3, '3'], [5, '5'], [10, '10']], 'The oldest sign-in ends when someone goes over.'),
        pick('inactiveDays', 'Switch off unused accounts', [[0, 'Never'], [30, 'Not used for 30 days'], [60, 'Not used for 60 days'], [90, 'Not used for 90 days'], [180, 'Not used for 6 months'], [365, 'Not used for a year']], 'Checked when they next sign in. Admins are never switched off.'))),
    panel('Passwords', null,
      h('div', { class: 'pad grid-form' },
        num('passwordMin', 'Shortest password (characters)', 8, 64, 'Long passwords beat complicated ones. 10 to 14 is a good range.'),
        h('div', { class: 'span-2' }, switchRow('Ask for letters and a number or symbol', 'Applies to new passwords. Existing ones keep working.', sec.passwordMix, (v) => set('passwordMix', v))))),
    panel('Failed sign-ins', null,
      h('div', { class: 'pad grid-form' },
        num('lockoutAttempts', 'Attempts before a pause', 3, 50, 'Per account, and per connection.'),
        num('lockoutMinutes', 'Pause length (minutes)', 1, 1440, 'Signing in successfully resets the count.'))),
    panel('Invitations and reset links', null,
      h('div', { class: 'pad grid-form' },
        num('inviteDays', 'Invitation link works for (days)', 1, 30),
        num('resetMinutes', 'Password reset link works for (minutes)', 10, 1440),
        h('div', { class: 'span-2' }, fieldBox('Only invite these email domains (optional)', domains, 'One per line, for example avenyraglobal.com. Leave empty to allow any address.')))),
    h('p', { class: 'fine', style: 'margin: 0', text: 'Changes to sign-in length apply to new sign-ins. Everything else applies straight away.' }),
  ]
}

function assignmentPanel(draft, touch, note) {
  draft.assignment = draft.assignment || { enabled: false, rules: [], rotate: [], notifyOwner: true }
  const a = draft.assignment
  const team = (state.team || []).map((t) => t.name)
  const MATCH = { enquiry: [['any', 'Any submission'], ['type', 'Enquiry type is'], ['service', 'Service is']], cv: [['any', 'Any CV'], ['career', 'Career field is']] }
  // The website's four service pillars (src/content/pillars.ts), as offered in the Contact form.
  const SERVICES = ['Global Workforce Solutions', 'Remote Staffing & Managed Workforce', 'Human Capital & HR Solutions', 'Workforce Technology & Transformation', 'Help me choose']
  const valuesFor = (r) => (r.match === 'type' ? TYPES.enquiry : r.match === 'career' ? TYPES.cv : r.match === 'service' ? SERVICES : [])
  const box = h('div', { class: 'rules' })
  const draw = () => {
    fill(box, ...a.rules.map((r, i) => {
      const values = valuesFor(r)
      return h('div', { class: 'rule' },
        h('span', { class: 'muted', text: 'When' }),
        h('select', { 'aria-label': 'Form', onchange: (e) => { r.form = e.target.value; r.match = 'any'; r.value = ''; touch(); draw() } },
          h('option', { value: 'enquiry', selected: r.form === 'enquiry' ? true : null, text: 'Contact form' }),
          h('option', { value: 'cv', selected: r.form === 'cv' ? true : null, text: 'CV form' })),
        h('select', { 'aria-label': 'Condition', onchange: (e) => { r.match = e.target.value; r.value = ''; touch(); draw() } },
          ...MATCH[r.form].map(([k, t]) => h('option', { value: k, selected: r.match === k ? true : null, text: t }))),
        r.match === 'any' ? h('span', {}) : h('select', { 'aria-label': 'Value', onchange: (e) => { r.value = e.target.value; touch() } },
          h('option', { value: '', text: 'Choose…' }), ...values.map((v) => h('option', { value: v, selected: r.value === v ? true : null, text: v }))),
        h('span', { class: 'muted', text: 'give it to' }),
        h('select', { 'aria-label': 'Owner', onchange: (e) => { r.owner = e.target.value; touch() } },
          h('option', { value: '', text: 'Choose a person' }), ...team.map((n) => h('option', { value: n, selected: r.owner === n ? true : null, text: n }))),
        h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove rule', 'aria-label': 'Remove rule', onclick: () => { a.rules.splice(i, 1); touch(); draw() }, text: '✕' }),
      )
    }),
    h('div', {}, h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: () => { a.rules.push({ form: 'enquiry', match: 'any', value: '', owner: '' }); touch(); draw() }, text: '+ Add rule' })))
  }
  draw()
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Assignment' }), note),
    h('div', { class: 'pad stack' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: a.enabled ? true : null, onchange: (e) => { a.enabled = e.target.checked; touch() } }),
        h('span', {}, h('b', { text: 'Assign new submissions automatically' }), ': each new enquiry or CV gets an owner as soon as it arrives.')),
      h('p', { class: 'fine', style: 'margin: 0', text: 'Rules are checked from top to bottom; the first that matches decides the owner.' }),
      box,
      h('div', { class: 'field' }, 'When no rule matches, take turns between',
        team.length ? h('div', { class: 'rotate' }, ...team.map((n) => h('label', {},
          h('input', { type: 'checkbox', checked: a.rotate.includes(n) ? true : null, onchange: (e) => {
            a.rotate = e.target.checked ? [...new Set([...a.rotate, n])] : a.rotate.filter((x) => x !== n); touch()
          } }), n))) : h('span', { class: 'fine', text: 'Invite people under Users first.' }),
        h('span', { class: 'fine', text: 'Leave everyone unticked to keep unmatched submissions unassigned.' })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: a.notifyOwner ? true : null, onchange: (e) => { a.notifyOwner = e.target.checked; touch() } }),
        h('span', {}, h('b', { text: 'Email the new owner' }), ' as well as the alert list.')),
    ),
  )
}

// ---------- website: content management ----------
// Every part of the website is a document edited here. Save keeps a draft;
// Publish makes drafts live and asks GitHub to rebuild the site.

const DOC_GROUPS = [
  ['Site', 'Identity, contact details, menus and switches that apply to every page.', [
    ['settings', 'Site settings', 'Name, tagline, contact details, social links, announcement bar, menus, footer, SEO, analytics, sections on/off and form options.', 'gear'],
    ['company', 'Company', 'Home page headline and introduction, principles, differentiators, how we work, values.', 'home'],
    ['copy.meta', 'Search & sharing', 'Page titles and descriptions that search engines and link previews show.', 'search'],
  ]],
  ['Page text', 'The words and photos on each page of the website.', [
    ['copy.home', 'Home page', '', 'home'], ['savings', 'Savings calculator', 'Countries, roles, salaries and fees behind the home page’s cost comparison.', 'chart'], ['copy.about', 'About Us', '', 'users'], ['copy.services', 'Our Services', '', 'briefcase'],
    ['copy.serviceDetail', 'Service pages (labels)', '', 'briefcase'], ['copy.industries', 'Industries', '', 'chart'], ['copy.careers', 'Careers', '', 'briefcase'],
    ['copy.contact', 'Contact Us', '', 'mail'], ['copy.insights', 'Insights (labels)', '', 'file'], ['copy.legal', 'Privacy & Terms', '', 'file'],
    ['copy.releases', 'What’s New', '', 'rocket'], ['copy.notFound', 'Page not found', '', 'search'],
  ]],
  ['Collections', 'Lists the website builds pages from.', [
    ['articles', 'Insights articles', 'Write, edit, hide and reorder articles.', 'file'],
    ['insightCategories', 'Insight categories', 'Topics for the filter on the Insights page.', 'file'],
    ['pillars', 'Service pillars', 'The four main solutions, each with its own page.', 'briefcase'],
    ['entryPoints', 'Starting points', 'The three shortcuts on the home page and Services page.', 'briefcase'],
    ['services', 'Services', 'Supporting services, each with its own page.', 'briefcase'],
    ['industries', 'Industries', 'Sectors shown on the Industries page and the home page.', 'chart'],
  ]],
  ['Build', 'Add new pages and sections when you need them.', [
    ['pages', 'Custom pages', 'New pages built from sections: text, photos, cards, FAQs, videos and more.', 'file'],
    ['sections', 'Extra sections', 'Add sections to any existing page, at its top or bottom.', 'chart'],
  ]],
]
const DOC_INFO = Object.fromEntries(DOC_GROUPS.flatMap(([, , items]) => items.map(([k, t, d, i]) => [k, { title: t, desc: d, icon: i }])))
DOC_INFO.archive = { title: 'Archive', desc: 'Pages, sections, items and cards taken off the website: archived or deleted.', icon: 'file' }
const docTitle = (key) => DOC_INFO[key]?.title || key
const PAGE_PATH = { 'copy.home': '/', savings: '/#savings', 'copy.about': '/about', 'copy.services': '/services', 'copy.industries': '/industries', 'copy.careers': '/careers', 'copy.contact': '/contact', 'copy.insights': '/insights', 'copy.legal': '/privacy', 'copy.releases': '/releases', company: '/', articles: '/insights', services: '/services', pillars: '/services', industries: '/industries', settings: '/' }

// Friendlier names for fields than the code's own.
const FIELD_LABELS = {
  ctaPrimary: 'Main button', ctaPrimaryShort: 'Main button (phones)', ctaPrimaryLink: 'Main button link', ctaSecondary: 'Second button', ctaSecondaryShort: 'Second button (phones)', ctaSecondaryLink: 'Second button link',
  eyebrow: 'Small label above', title: 'Title', lede: 'Introduction', text: 'Text', image: 'Photo', imageAlt: 'Photo description (for screen readers)', image2: 'Second photo', image2Alt: 'Second photo description',
  badgeTitle: 'Badge title', badgeDetail: 'Badge detail', src: 'Photo', alt: 'Photo description', photo: 'Photo', photos: 'Photos', inset: 'Small photo',
  slug: 'Web address', summary: 'Summary', introduction: 'Introduction', description: 'Description', paragraphs: 'Article text', idealFor: 'Ideal for', includes: 'Includes',
  serviceSlugs: 'Services in this pillar (web addresses)', activities: 'Typical activities', benefits: 'Benefits', delivery: 'How it is delivered', challenges: 'Common challenges', support: 'How we support',
  wordmarkLead: 'Logo word 1', wordmarkAccent: 'Logo word 2 (coloured)', footerBlurb: 'Line under the logo in the footer', themeColor: 'Browser theme colour',
  whatsapp: 'WhatsApp number (digits, with country code)', hours: 'Office hours', mapUrl: 'Google Maps link', countryCode: 'Country code (KE)', city: 'Town or city',
  linkedin: 'LinkedIn', facebook: 'Facebook', x: 'X (Twitter)', instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok',
  enabled: 'Show it', tone: 'Colour', linkLabel: 'Link text', linkUrl: 'Link', ctaLabel: 'Button text', ctaHref: 'Button link', items: 'Items', visible: 'Show', href: 'Link', label: 'Text',
  ctaEnabled: 'Show the “Let’s talk” band', ctaEyebrow: 'Band label', ctaTitle: 'Band title', ctaText: 'Band text', ctaButton: 'Band button', copyright: 'Copyright line (after © year)', showVersion: 'Show the version link', companyLinks: '“Company” links',
  homeTitle: 'Home page title', titleSuffix: 'Added after each page title', googleVerification: 'Google Search Console code', bingVerification: 'Bing Webmaster code', allowIndexing: 'Let search engines index the site',
  goatcounter: 'GoatCounter code (empty switches counting off)', industries: 'Industries page', careers: 'Careers page', insights: 'Insights', releases: 'What’s New page',
  enquiryTypes: 'Enquiry types', headcountBands: 'Team size choices', careerFields: 'Career fields', employmentTypes: 'Employment types', qualifications: 'Qualifications', experienceBands: 'Experience choices',
  enquiryTitle: 'Contact form title', enquiryThanks: 'Message after an enquiry is sent', cvThanks: 'Message after a CV is sent',
  heading: 'Heading', body: 'Text', intro: 'Introduction', buttonLabel: 'Button text', buttonLink: 'Button link', secondaryLabel: 'Second button text', secondaryLink: 'Second button link', imageSide: 'Photo side',
  background: 'Background', anchor: 'Anchor (for #links)', align: 'Alignment', columns: 'Columns', question: 'Question', answer: 'Answer', quote: 'Quote', name: 'Name', role: 'Role', value: 'Number', caption: 'Caption', url: 'Link', height: 'Height (px)', images: 'Photos',
  showInNav: 'Show in the main menu', showInFooter: 'Show in the footer', noindex: 'Hide from search engines', hidden: 'Hidden from the website', blocks: 'Sections', page: 'Page', position: 'Where on the page',
  author: 'Author', date: 'Date (YYYY-MM-DD)', category: 'Category', icon: 'Icon', to: 'Link', detail: 'Detail', show: 'Show this section', count: 'How many articles', step: 'Number', roles: 'Typical roles', fieldCards: 'Career field cards', promises: 'Promises',
  emptyTitle: 'Title when there are no jobs', emptyText: 'Text when there are no jobs', emptyButton: 'Button when there are no jobs', emptyLink: 'Link text when there are no jobs', emptyLinkHref: 'Link when there are no jobs', apply: 'Apply button',
  whyKenya: 'Why Kenya', why: 'Why Avenyra', strip: 'Strip under the hero', showcase: 'Panel beside the headline', foot: 'Footer line', chip: 'Chip', link: 'Link text', noteTitle: 'Note title', noteText: 'Note text', photoTag: 'Photo tag', photoTitle: 'Photo title', photo2: 'Second photo',
  audience: 'Line under the buttons', hero: 'Opening section', meta: 'Search & sharing', publishers: 'Who can publish',
}
// The savings calculator's own names apply only while its editor is open (cta, show, label… mean other things elsewhere).
const humanize = (k) => (state.page === 'doc' && state.docKey === 'savings' && SAVINGS_LABELS[k]) || FIELD_LABELS[k] || String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())

const SERVICE_ICONS = ['briefcase', 'search', 'wallet', 'files', 'graduation', 'scale', 'clock', 'heart', 'globe', 'monitor', 'chip']
const CHOICES = {
  tone: [['brand', 'Orange'], ['dark', 'Dark'], ['warning', 'Yellow (warning)']],
  background: [['plain', 'Plain'], ['alt', 'Cream'], ['dark', 'Dark']],
  imageSide: [['right', 'Right'], ['left', 'Left']],
  align: [['left', 'Left'], ['center', 'Centred']],
  position: [['end', 'Bottom of the page (before the footer)'], ['start', 'Top of the page (after the opening)']],
  icon: SERVICE_ICONS.map((i) => [i, i]),
  columns: [[2, '2'], [3, '3'], [4, '4']],
}
const LONG_KEYS = /^(text|body|intro|lede|description|answer|quote|support|delivery|summary|hero|introduction|idealFor|ctaText|metaDescription|roles|emptyText|noteText|caption|detail)$/
const IMAGE_KEYS = /^(image|image2|src|photo)$/
const LINK_KEYS = /(href|Href|link|Link|url|Url|^to)$/
/** Fields most people never need to touch: kept under “More options” in the page editor. */
const ADVANCED_KEYS = /(Short$|Link$|Href$|^href$|^url$|Url$|^to$|^anchor$|Alt$|^alt$|^noindex$|^themeColor$)/

// ----- content view and developer view (the same rules as src/content-rules.ts) -----
const wordsIn = (s) => (String(s || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) || []).length
const WEB_MODE_KEY = 'avg-web-mode'
const canDevelop = () => !!(state.cms?.website?.canDevelop ?? state.media?.canDevelop)
/** Content view: words and photos only, each field within its word limit. Always for editors without “Website developer”. */
const contentView = () => !canDevelop() || localStorage.getItem(WEB_MODE_KEY) === 'content'
/**
 * The open document, set by renderDocEditor: its key, the mode, the word limits ({ 'hero.title': 16, … }),
 * the limits a developer set (custom) and the saved version (to tell which fields had words).
 */
let ED = { key: '', content: false, limits: {}, custom: {}, saved: null }
/** The longest word an editor may add (src/content-rules.ts, LONGEST_WORD). */
const LONGEST_WORD = 40
const longWords = (s) => String(s || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').split(/\s+/).filter((w) => [...w].length > LONGEST_WORD)
const asPath = (p) => p.split('.').map((x) => (/^\d+$/.test(x) ? Number(x) : x))
const textAt = (doc, path) => { const v = getAt(doc, path); return Array.isArray(v) ? v.join('\n\n') : String(v ?? '') }
const LINK_HINT = 'Text like [Contact us](/contact) is a link: change the words in the square brackets, and leave the part in round brackets as it is.'

/**
 * Under a text field. Content view: a bar filling up and “12 of 16 words”, red when over, empty or
 * with a word too long. Developer view: the count, the limit and “Set limit” to fix it for this field.
 */
function wordCounter(path, input, text = () => input.value) {
  const p = path.join('.')
  if (!ED.limits[p]) return null
  const hadWords = wordsIn(textAt(ED.saved, path)) > 0
  const bar = h('span', { class: 'wc-bar', 'aria-hidden': 'true' }, h('i'))
  const msg = h('span', { class: 'wc-msg' })
  const el = h('span', { class: 'wc', 'aria-live': 'polite' }, ED.content ? bar : null, msg)
  const draw = () => {
    const max = ED.limits[p]
    const t = text(), n = wordsIn(t)
    if (!ED.content) {
      const custom = ED.custom[p]
      fill(msg, `${n} ${n === 1 ? 'word' : 'words'} · editors: at most ${max}${custom ? ' (set by a developer)' : ' (automatic)'} `,
        h('button', { type: 'button', class: 'link-btn wc-set', text: custom ? 'Change limit' : 'Set limit', onclick: (e) => { e.preventDefault(); setLimit(p, max, custom, draw) } }))
      return
    }
    const long = longWords(t).find((w) => !longWords(textAt(ED.saved, path)).includes(w))
    const problem = hadWords && n === 0 ? 'This can’t be left empty: the page has a place for it.'
      : n > max ? `${n} of ${max} words: remove ${n - max}`
      : long ? 'One word is too long (a web address?). Add spaces, or leave it out.' : ''
    msg.textContent = problem || `${n} of ${max} words`
    bar.firstChild.style.width = `${Math.min(100, Math.round((n / max) * 100))}%`
    el.classList.toggle('over', !!problem)
    el.classList.toggle('near', !problem && n >= max * 0.9 && max > 4)
    input.toggleAttribute('aria-invalid', !!problem)
  }
  input.addEventListener('input', draw)
  draw()
  return el
}

/** Developer view: fix the word limit of one field for editors (empty: automatic again). */
async function setLimit(path, now, custom, redraw) {
  const v = prompt(`The most words editors may write here. Now ${now}${custom ? ' (set by a developer)' : ' (automatic)'}.\nLeave empty to go back to the automatic limit.`, custom ? String(custom) : '')
  if (v === null) return
  try {
    const r = await call(`/api/cms/doc/${ED.key}/limits`, { method: 'PUT', body: JSON.stringify({ path, limit: v.trim() === '' ? null : Number(v) }) })
    ED.limits = r.limits; ED.custom = r.customLimits
    toast(v.trim() === '' ? 'Back to the automatic limit' : `Limit set: ${Number(v)} words`)
    redraw()
  } catch (x) { toast(x.message, true) }
}

/** Content view: fields that can't be saved as they are (the server checks the same): [{ path, why }]. */
function contentProblems(value) {
  if (!ED.content) return []
  const out = []
  for (const [p, max] of Object.entries(ED.limits)) {
    const path = asPath(p)
    const t = textAt(value, path), before = textAt(ED.saved, path)
    if (t === before) continue
    const words = wordsIn(t)
    if (wordsIn(before) > 0 && words === 0) out.push({ path, why: 'can’t be left empty: the page has a place for it' })
    else if (words > max) out.push({ path, why: `has ${words} words; it fits at most ${max}` })
    else if (longWords(t).some((w) => !longWords(before).includes(w))) out.push({ path, why: 'has a word too long for the page (a web address?)' })
  }
  return out
}

/** Content view: four steps, open the first time, folded after. */
function editGuide() {
  const KEY = 'avg-edit-guide'
  const step = (n, title, text) => h('li', {}, h('span', { class: 'eg-n', text: String(n) }), h('div', {}, h('b', { text: title }), h('span', { text })))
  return h('details', { class: 'edit-guide', open: localStorage.getItem(KEY) ? null : true, ontoggle: (e) => { if (!e.target.open) localStorage.setItem(KEY, '1') } },
    h('summary', {}, icon('info'), h('b', { text: 'How to edit this page' }), h('span', { class: 'fine', text: 'Words and photos only: links and layout stay as they are, so the page can’t break.' })),
    h('ol', { class: 'eg-steps' },
      step(1, 'Pick a part', 'Choose a part of the page on the left. Click anything in the preview on the right to jump to its box.'),
      step(2, 'Change the words', 'The bar under each box shows how much room is left. It turns red when there are too many words, or when a box is left empty.'),
      step(3, 'Change a photo', 'Press Change under a photo and pick another, or upload your own (JPEG, PNG or WebP). You’ll be asked to describe it.'),
      step(4, 'Save, then publish', 'Save draft shows every change before saving. Nothing reaches the website until it is published. Undo next to a box puts back the saved words.')))
}

/** Content view / Developer view, for website developers. */
function modeSwitch(onChange) {
  if (!canDevelop()) return null
  const content = contentView()
  return h('div', { class: 'seg-ctl mini web-mode', role: 'group', 'aria-label': 'Editing view' },
    ...[['content', 'Content view', 'What editors see: words and photos only, with word limits'], ['developer', 'Developer view', 'Everything: links, addresses, layout, sections and site settings']].map(([k, t, tip]) =>
      h('button', { type: 'button', title: tip, 'aria-pressed': String((k === 'content') === content), onclick: () => { localStorage.setItem(WEB_MODE_KEY, k); onChange() } }, t)))
}

const BLOCK_TYPES = [
  ['text', 'Text', 'A heading and paragraphs, with bold, links and lists.', { eyebrow: '', heading: '', body: '', align: 'left', background: 'plain' }],
  ['imageText', 'Photo and text', 'A photo beside a heading, text and a button.', { eyebrow: '', heading: '', body: '', image: '', imageAlt: '', imageSide: 'right', buttonLabel: '', buttonLink: '', background: 'plain' }],
  ['cards', 'Cards', 'Two to four columns of short cards, each with an optional photo and link.', { eyebrow: '', heading: '', intro: '', columns: 3, items: [{ title: '', text: '', image: '', link: '' }], background: 'plain' }],
  ['checklist', 'Checklist', 'A list of points with ticks.', { eyebrow: '', heading: '', intro: '', items: [''], background: 'plain' }],
  ['steps', 'Steps', 'Numbered stages on a dark band.', { eyebrow: '', heading: '', intro: '', items: [{ title: '', text: '' }] }],
  ['faq', 'Questions and answers', 'Questions that open to show the answer.', { eyebrow: '', heading: 'Frequently asked questions', items: [{ question: '', answer: '' }], background: 'plain' }],
  ['cta', 'Call to action', 'A band with a heading and one or two buttons.', { heading: '', text: '', buttonLabel: 'Contact us', buttonLink: '/contact', secondaryLabel: '', secondaryLink: '', background: 'plain' }],
  ['quote', 'Quote', 'A testimonial or statement with a name.', { quote: '', name: '', role: '', image: '', background: 'alt' }],
  ['stats', 'Numbers', 'Key figures, such as years or placements.', { eyebrow: '', heading: '', items: [{ value: '', label: '' }], background: 'plain' }],
  ['gallery', 'Photo gallery', 'A grid of photos with captions.', { eyebrow: '', heading: '', images: [{ src: '', alt: '', caption: '' }], background: 'plain' }],
  ['video', 'Video', 'A YouTube or Vimeo video.', { eyebrow: '', heading: '', url: '', caption: '', background: 'plain' }],
  ['embed', 'Embed', 'A map or form from another site (https link).', { heading: '', url: '', height: 450, background: 'plain' }],
]
const BLOCK_INFO = Object.fromEntries(BLOCK_TYPES.map(([t, name, desc, tpl]) => [t, { name, desc, tpl }]))
const NEW_ITEM = {
  pages: () => ({ slug: '', title: 'New page', description: '', eyebrow: '', heading: '', lede: '', image: '', imageAlt: '', showInNav: false, showInFooter: false, noindex: false, hidden: true, blocks: [] }),
  sections: () => ({ page: '/about', position: 'end', hidden: false, blocks: [] }),
}
const clone = (v) => JSON.parse(JSON.stringify(v))
/** An empty value of the same shape, for "Add" in a list. */
function blankLike(v) {
  if (Array.isArray(v)) return []
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'visible' ? true : blankLike(x)]))
  if (typeof v === 'boolean') return false
  if (typeof v === 'number') return 0
  return ''
}
const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70)
const itemName = (item, i) => (item && typeof item === 'object' ? item.title || item.label || item.question || item.name || item.heading || item.value || (item.type && BLOCK_INFO[item.type]?.name) || item.page || item.slug : item) || `Item ${i + 1}`

// ----- photos: thumbnails and the picker -----
const thumbOf = (path) => {
  if (!path) return ''
  const lib = String(path).match(/^\/images\/([\w-]+)\.jpe?g$/i)
  if (lib) return `/site-image/${lib[1]}`
  if (/^\/media\/[\w.-]+$/.test(path)) return path
  return ''
}

async function loadMedia() {
  state.media = await call('/api/cms/media')
  return state.media
}

/** Make large photos smaller in the browser before uploading (max 2000 px, WebP or JPEG), and under maxBytes if given. */
async function shrinkImage(file, maxBytes = Infinity) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return { blob: file, width: null, height: null, name: file.name }
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url })
    const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.round(img.naturalWidth * scale); const hgt = Math.round(img.naturalHeight * scale)
    if (scale === 1 && file.size < Math.min(600_000, maxBytes)) return { blob: file, width: w, height: hgt, name: file.name }
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = hgt
    canvas.getContext('2d').drawImage(img, 0, 0, w, hgt)
    const type = file.type === 'image/png' ? 'image/webp' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg'
    let blob = null
    for (const q of [0.85, 0.75, 0.65, 0.55]) {
      blob = await new Promise((res) => canvas.toBlob(res, type, q))
      if (!blob || blob.size <= maxBytes) break
    }
    return { blob: blob || file, width: w, height: hgt, name: file.name.replace(/\.\w+$/, type === 'image/webp' ? '.webp' : '.jpg') }
  } finally { URL.revokeObjectURL(url) }
}

/** Ask for a short description of a photo before it is uploaded. Resolves to the text, or null if cancelled. */
function askAlt(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    let done = false
    const finish = (v) => { if (done) return; done = true; URL.revokeObjectURL(url); close(); resolve(v) }
    const input = h('input', { maxlength: 200, placeholder: 'For example: Team meeting in the Nairobi office', 'aria-label': 'Describe the photo', onkeydown: (e) => { if (e.key === 'Enter') go() } })
    const err = h('p', { class: 'error', hidden: true })
    const go = () => { const v = input.value.trim(); if (v.length < 3) { err.textContent = 'Describe the photo in a few words.'; err.hidden = false; input.focus(); return } finish(v) }
    const close = openModal('Describe the photo', h('div', { class: 'stack alt-ask' },
      h('img', { src: url, alt: '' }),
      h('p', { class: 'fine', text: 'A few words about what the photo shows. Screen readers read it out, and it shows if the photo can’t load.' }),
      input, err,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: go, text: 'Upload' }),
        h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => finish(null), text: 'Cancel' }))))
    // Closing the window another way (Esc, ✕) also cancels.
    const watch = new MutationObserver(() => { if (!input.isConnected) { watch.disconnect(); finish(null) } })
    watch.observe(document.body, { childList: true })
  })
}

/** The upload rules (Website → Images), checked here first so a wrong photo isn't sent. Returns the path, or null if cancelled. */
async function uploadImage(file, alt = '') {
  const m = state.media || await loadMedia()
  const rules = m.uploads || { maxKB: 1500, minWidth: 600, requireAlt: true }
  const dev = !!m.canDevelop
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error(`${file.name}: upload a photo saved as JPEG, PNG or WebP.`)
  const maxBytes = dev ? (m.maxBytes || Infinity) : Math.min(rules.maxKB * 1000, m.maxBytes || Infinity)
  const { blob, width, height, name } = await shrinkImage(file, maxBytes)
  if (!dev && width && width < rules.minWidth) throw new Error(`${file.name} is ${width} pixels wide. Use a photo at least ${rules.minWidth} pixels wide, so it stays sharp.`)
  if (blob.size > maxBytes) throw new Error(`${file.name} is too large (${Math.round(blob.size / 1000)} KB, even made smaller). The limit is ${Math.round(maxBytes / 1000)} KB.`)
  if (rules.requireAlt && alt.trim().length < 3) { alt = await askAlt(file); if (alt === null) return null }
  const fd = new FormData()
  fd.append('file', blob, name)
  if (width) fd.append('width', String(width))
  if (height) fd.append('height', String(height))
  fd.append('alt', alt)
  const res = await confirmAndSend('POST', '/api/cms/media', null, (extra) => fetch('/api/cms/media', { method: 'POST', body: fd, headers: { 'x-crm': '1', ...extra }, credentials: 'same-origin' }))
  const data = await res.json().catch(() => ({ ok: false, error: `Error ${res.status}` }))
  if (!res.ok || !data.ok) throw new Error(data.error || 'The image could not be uploaded.')
  return data.path
}

function uploadButton(onDone, text = 'Upload image') {
  const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, multiple: true, onchange: async () => {
    const files = [...input.files]
    input.value = ''
    for (const f of files) {
      try { const path = await uploadImage(f); if (!path) continue; toast('Image uploaded'); await onDone(path) } catch (e) { toast(e.message, true) }
    }
  } })
  return h('span', {}, input, h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: () => input.click(), text }))
}

function openModal(title, body, wide = false) {
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey) }
  const onKey = (e) => { if (e.key === 'Escape') close() }
  const wrap = h('div', { class: 'modal-wrap', onclick: (e) => { if (e.target === wrap) close() } },
    h('div', { class: `modal${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'modal-h' }, h('h3', { text: title }), h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Close', onclick: () => close(), text: '✕' })),
      h('div', { class: 'modal-b' }, body)))
  document.body.append(wrap)
  document.addEventListener('keydown', onKey)
  wrap.querySelector('input, button:not(.icon-btn), select, textarea')?.focus()
  return close
}

/** A confirmation in the portal's own style (not the browser's): resolves true for OK, false for Cancel,
 *  Escape or a click outside. { title, tag, where, points: [text], warn, ok, danger }. */
function confirmDialog({ title, tag = '', where = '', points = [], warn = '', ok = 'OK', danger = false }) {
  return new Promise((resolve) => {
    let done = false
    const finish = (v) => { if (done) return; done = true; close(); resolve(v) }
    const okBtn = h('button', { type: 'button', class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, onclick: () => finish(true), text: ok })
    const close = openModal(title, h('div', { class: 'cf-body' },
      tag || where ? h('p', { class: 'cf-where' }, tag ? h('span', { class: 'tag', text: tag }) : null, ' ', where) : null,
      h('ul', { class: 'cf-points' }, ...points.filter(Boolean).map((t) => h('li', {}, icon('check'), h('span', { text: t })))),
      warn ? h('p', { class: 'cf-warn' }, icon('alert'), h('span', { text: warn })) : null,
      h('div', { class: 'btn-row cf-acts' }, h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => finish(false), text: 'Cancel' }), okBtn)))
    // Closing any other way (✕, Escape, outside) is Cancel.
    const wrap = document.querySelector('.modal-wrap:last-of-type')
    new MutationObserver((_, obs) => { if (!wrap?.isConnected) { obs.disconnect(); if (!done) { done = true; resolve(false) } } }).observe(document.body, { childList: true })
    wrap?.querySelector('.modal')?.classList.add('cf-modal', danger ? 'cf-danger' : 'cf-plain')
    okBtn.focus()
  })
}

async function pickImage(current, onPick, { links = !ED.content } = {}) {
  const body = h('div', { class: 'stack' }, h('p', { class: 'muted', text: 'Loading photos…' }))
  const close = openModal('Choose a photo', body, true)
  let tab = state.pickTab || 'uploads'
  let q = ''
  const draw = async () => {
    const m = state.media || await loadMedia()
    const items = tab === 'uploads'
      ? m.media.map((x) => ({ path: x.path, label: x.alt || x.name, thumb: x.path, meta: `${x.width || '?'}×${x.height || '?'} · ${fmtSize(x.size)}` }))
      : m.library.map((x) => ({ path: x.path, label: x.path.replace(/^\/images\//, ''), thumb: thumbOf(x.path), meta: x.size ? `${x.size[0]}×${x.size[1]}` : '' }))
    const shown = items.filter((i) => !q || i.label.toLowerCase().includes(q))
    fill(body,
      h('div', { class: 'row-between' },
        h('div', { class: 'seg-ctl mini', role: 'group' }, ...[['uploads', `Uploaded (${m.media.length})`], ['library', `Website photos (${m.library.length})`]].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; state.pickTab = k; draw() } }, t))),
        h('div', { class: 'btn-row' },
          h('input', { class: 'mini-search', type: 'search', placeholder: 'Search photos', value: q, oninput: (e) => { q = e.target.value.toLowerCase(); draw().then(() => body.querySelector('.mini-search')?.focus()) } }),
          m.canUpload === false ? null : uploadButton(async (path) => { await loadMedia(); onPick(path); close() }))),
      shown.length ? h('div', { class: 'media-grid' }, ...shown.map((i) => h('button', { type: 'button', class: `media-tile${i.path === current ? ' on' : ''}`, title: i.label, onclick: () => { onPick(i.path); close() } },
        i.thumb ? h('img', { src: i.thumb, alt: '', loading: 'lazy' }) : h('span', { class: 'media-none', text: 'No preview' }),
        h('span', { class: 'media-cap' }, h('b', { text: i.label }), h('small', { text: i.meta })))))
        : h('div', { class: 'empty' }, icon('file'), h('span', { text: tab === 'uploads' ? 'No uploaded images yet. Upload one, or choose from the website’s own photos.' : 'No photos match.' })),
      links ? h('label', { class: 'field' }, 'Or use a full link to an image (https://…)',
        h('div', { class: 'btn-row' }, h('input', { type: 'url', placeholder: 'https://', id: 'img-url' }),
          h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: () => { const v = body.querySelector('#img-url').value.trim(); if (/^https:\/\//.test(v)) { onPick(v); close() } else toast('Use a link that starts with https://', true) }, text: 'Use link' }))) : null,
    )
  }
  try { await draw() } catch (e) { fill(body, h('p', { class: 'error', text: e.message })) }
}

function imageField(label, value, onChange) {
  const box = h('div', { class: 'img-field' })
  const draw = (v) => {
    const t = thumbOf(v) || (/^https:/.test(v || '') ? v : '')
    fill(box,
      h('div', { class: 'img-prev' }, t ? h('img', { src: t, alt: '' }) : h('span', { text: v ? 'No preview' : 'No photo' })),
      h('div', { class: 'img-meta' },
        h('b', { text: label }),
        h('span', { class: 'fine', text: v || 'Not set' }),
        h('div', { class: 'btn-row' },
          h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: () => pickImage(v, (p) => { onChange(p); draw(p) }), text: v ? 'Change' : 'Choose photo' }),
          v && !ED.content ? h('button', { type: 'button', class: 'link-btn danger', onclick: () => { onChange(''); draw('') }, text: 'Remove' }) : null)))
  }
  draw(value)
  return box
}

// ----- the generic editor: draws fields for any value -----
/** Draws fields for any value. Each field is marked with its place in the document (data-path), for the preview and the change check. */
function editor(value, onChange, ctx = {}) {
  const el = editorInner(value, onChange, ctx)
  if (el && (ctx.path || []).length) el.dataset.path = ctx.path.join('.')
  return el
}
function editorInner(value, onChange, ctx = {}) {
  const { key = '', path = [], docKey = '' } = ctx
  const changed = (v) => onChange(v)

  // Content view: switches, numbers, links and layout stay as they are, so they aren't shown. The server
  // sends a word limit for every text an editor may change (src/content-rules.ts); other texts are locked.
  if (ED.content && (typeof value === 'boolean' || typeof value === 'number' || (typeof value !== 'object' && !IMAGE_KEYS.test(key) && !(path.join('.') in ED.limits)))) return null
  if (typeof value === 'boolean') {
    return h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: value ? true : null, onchange: (e) => changed(e.target.checked) }), h('span', { text: humanize(key) }))
  }
  if (typeof value === 'number') {
    if (CHOICES[key]) return selectField(key, value, (v) => changed(Number(v)))
    return h('label', { class: 'field' }, humanize(key), h('input', { type: 'number', value: String(value), oninput: (e) => changed(Number(e.target.value) || 0) }))
  }
  if (typeof value === 'string' || value === null || value === undefined) {
    const v = value ?? ''
    if (key === 'type') return null
    if (IMAGE_KEYS.test(key)) return imageField(humanize(key), v, changed)
    if (key === 'category' && docKey === 'articles') return selectField(key, v, changed, (state.cmsCategories || []).map((c) => [c, c]))
    if (key === 'page' && docKey === 'sections') return selectField(key, v, changed, sitePages().map((p) => [p, p]))
    if (CHOICES[key]) return selectField(key, v, changed)
    if (key === 'themeColor') return h('label', { class: 'field' }, humanize(key), h('div', { class: 'btn-row' }, h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(v) ? v : '#271e60', oninput: (e) => { changed(e.target.value); e.target.nextSibling.value = e.target.value } }), h('input', { value: v, oninput: (e) => changed(e.target.value) })))
    if (key === 'date') return h('label', { class: 'field' }, humanize(key), h('input', { type: 'date', value: v, oninput: (e) => changed(e.target.value) }))
    const long = LONG_KEYS.test(key) || v.length > 90 || v.includes('\n')
    const hint = ED.content && v.includes('](') ? LINK_HINT
      : ED.content && (key === 'body' || key === 'answer') ? 'Leave a blank line between paragraphs. **bold** and *italic* work too.'
      : key === 'body' || key === 'answer' ? 'Leave a blank line between paragraphs. **bold**, *italic*, [link text](/contact), “## ” for a heading, “- ” for a list.'
      : key === 'slug' ? 'Lowercase letters, numbers and dashes. Changing it changes the page’s web address.'
      : LINK_KEYS.test(key) && !ED.content ? 'A page on the site (/contact, /services/payroll-management, #section) or a full link (https://…).' : ''
    const input = long
      ? h('textarea', { rows: Math.min(12, Math.max(3, Math.ceil(v.length / 90) + (v.match(/\n/g) || []).length)), oninput: (e) => changed(e.target.value) }, v)
      : h('input', { value: v, oninput: (e) => changed(e.target.value), ...(key === 'slug' ? { pattern: '[a-z0-9][a-z0-9-]*', 'data-slug': '1' } : {}) })
    return h('label', { class: 'field' }, humanize(key), input, wordCounter(path, input), hint ? h('span', { class: 'fine', text: hint }) : null)
  }
  if (Array.isArray(value)) {
    if (key === 'paragraphs') {
      const area = h('textarea', { rows: 16, class: 'tall', oninput: (e) => changed(e.target.value.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) }, value.join('\n\n'))
      return h('label', { class: 'field' }, humanize(key), area, wordCounter(path, area),
        h('span', { class: 'fine', text: ED.content ? `Leave a blank line between paragraphs. **bold** and *italic* work too. ${value.join('').includes('](') ? LINK_HINT : ''}` : 'Leave a blank line between paragraphs. **bold**, *italic*, [link text](/contact), “## ” for a heading, “- ” for a list.' }))
    }
    return listEditor(value, changed, ctx)
  }
  if (value && typeof value === 'object') {
    // Article, page, block or settings group: one field per key.
    const obj = value
    // A top-level item's “hidden” has its own “Show on the website” switch above the fields.
    // “archived” is Website → Archive's mark: shown as a tag on the item, changed only there.
    const keys = Object.keys(obj).filter((k) => k !== 'type' && k !== 'id' && k !== 'archived' && !(k === 'hidden' && path.length === 1 && !ctx.simple))
    const wrap = h('div', { class: 'ed-fields' })
    for (const k of keys) {
      const sub = obj[k]
      const el = editor(sub, (v) => {
        const before = obj.title
        obj[k] = v
        // A new item's web address follows its title until someone edits it.
        if (k === 'title' && 'slug' in obj && (!obj.slug || obj.slug === slugify(before))) {
          obj.slug = slugify(v)
          const s = wrap.querySelector('input[data-slug]'); if (s) s.value = obj.slug
        }
        changed(obj)
      }, { key: k, path: [...path, k], docKey, simple: ctx.simple, template: obj.type && BLOCK_INFO[obj.type] ? BLOCK_INFO[obj.type].tpl[k]?.[0] : undefined })
      if (!el) continue
      const nested = sub && typeof sub === 'object' && k !== 'paragraphs'
      const part = nested ? h('fieldset', { class: 'ed-group', 'data-path': [...path, k].join('.') }, h('legend', { text: humanize(k) }), el) : el
      // For the page editor: links, phone versions and photo descriptions fold away under “More options”.
      if (ctx.simple && !nested && !('src' in obj) && ADVANCED_KEYS.test(k)) {
        let more = wrap.querySelector(':scope > .ed-more')
        if (!more) more = h('details', { class: 'ed-more' }, h('summary', { text: ED.content ? 'More: shorter versions for phones, photo descriptions' : 'More options: links, phone versions, photo descriptions' }))
        more.append(part); wrap.append(more)
      } else wrap.insertBefore(part, wrap.querySelector(':scope > .ed-more'))
    }
    // A photo with its description: { src, alt } shown together.
    if ('src' in obj && 'alt' in obj && keys.length === 2) wrap.classList.add('ed-pic')
    return wrap
  }
  return null
}

function selectField(key, value, onChange, options = CHOICES[key]) {
  const opts = options.some(([v]) => String(v) === String(value)) || value === '' ? options : [[value, String(value)], ...options]
  return h('label', { class: 'field' }, humanize(key),
    h('select', { onchange: (e) => onChange(e.target.value) }, ...(value === '' ? [h('option', { value: '', text: 'Choose…' })] : []),
      ...opts.map(([v, t]) => h('option', { value: String(v), selected: String(v) === String(value) ? true : null, text: t }))))
}

/** Pages a section can be added to. */
function sitePages() {
  const d = state.cmsDefaults || {}
  return ['/', '/about', '/services', '/industries', '/careers', '/insights', '/contact', '/privacy', '/terms',
    ...(d.pillars || []).map((p) => `/services/${p.slug}`), ...(d.services || []).map((s) => `/services/${s.slug}`), ...(d.articles || []).map((a) => `/insights/${a.slug}`)]
}

function listEditor(arr, onChange, ctx) {
  const { key = '', docKey = '', path = [] } = ctx
  const top = path.length === 0
  const objects = arr.some((x) => x && typeof x === 'object') || ['pages', 'sections'].includes(docKey) && top || key === 'blocks'
  const box = h('div', { class: `ed-list${objects ? ' objects' : ''}` })
  let open = top && arr.length === 1 ? 0 : -1
  let q = ''
  const commit = () => { onChange(arr); draw() }
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; if (open === i) open = j; commit() }

  function addItem() {
    if (key === 'blocks') { chooseBlock((b) => { arr.push(b); open = arr.length - 1; commit() }); return }
    const made = top && NEW_ITEM[docKey] ? NEW_ITEM[docKey]()
      : arr.length ? blankLike(arr[0])
      : ctx.template !== undefined ? clone(ctx.template)
      : top && state.cmsDefaults?.[docKey]?.[0] ? blankLike(state.cmsDefaults[docKey][0]) : ''
    if (top && made && typeof made === 'object' && ['articles', 'services', 'industries', 'pillars'].includes(docKey)) { made.title = 'New item'; made.slug = ''; if ('date' in made) made.date = isoDate(0); made.hidden = true }
    arr.push(made); open = arr.length - 1; commit()
  }

  const fixed = ED.content // content view: the items stay as they are; only their words change
  function draw() {
    if (!objects) {
      // A list of short texts: one row each.
      fill(box,
        ...arr.map((item, i) => {
          const inp = String(item).length > 80 ? h('textarea', { rows: 2, oninput: (e) => { arr[i] = e.target.value; onChange(arr) } }, item) : h('input', { value: item, 'aria-label': `${humanize(key)} ${i + 1}`, oninput: (e) => { arr[i] = e.target.value; onChange(arr) } })
          return fixed ? h('div', { class: 'ed-row fixed', 'data-path': [...path, i].join('.') }, inp, wordCounter([...path, i], inp)) : h('div', { class: 'ed-row', 'data-path': [...path, i].join('.') }, inp,
          h('button', { type: 'button', class: 'icon-btn sm', title: 'Move up', 'aria-label': 'Move up', onclick: () => move(i, -1), text: '↑' }),
          h('button', { type: 'button', class: 'icon-btn sm', title: 'Move down', 'aria-label': 'Move down', onclick: () => move(i, 1), text: '↓' }),
          h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove', 'aria-label': 'Remove', onclick: () => { arr.splice(i, 1); commit() }, text: '✕' }))
        }),
        fixed ? null : h('div', {}, h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: () => { arr.push(''); commit(); box.querySelectorAll('input')[arr.length - 1]?.focus() }, text: '+ Add' })))
      return
    }
    const shown = arr.map((item, i) => [item, i]).filter(([item]) => !q || JSON.stringify(item).toLowerCase().includes(q))
    fill(box,
      top && arr.length > 6 ? h('input', { class: 'mini-search', type: 'search', placeholder: `Search ${arr.length} items`, value: q, oninput: (e) => { q = e.target.value.toLowerCase(); draw(); box.querySelector('.mini-search')?.focus() } }) : null,
      ...shown.map(([item, i]) => {
        const isOpen = open === i
        const hidden = item && typeof item === 'object' && item.hidden === true
        const thumb = item && typeof item === 'object' ? thumbOf(item.image || item.src || '') : ''
        const sub = key === 'blocks' ? BLOCK_INFO[item?.type]?.desc : item?.slug ? `/${docKey === 'articles' ? 'insights/' : docKey === 'pages' ? '' : 'services/'}${item.slug}` : item?.page ? `${item.page} · ${item.position === 'start' ? 'top' : 'bottom'} · ${(item.blocks || []).length} section(s)` : ''
        return h('div', { class: `ed-item${isOpen ? ' open' : ''}${hidden ? ' is-hidden' : ''}`, 'data-path': [...path, i].join('.') },
          h('div', { class: 'ed-item-h' },
            h('button', { type: 'button', class: 'ed-item-title', 'aria-expanded': String(isOpen), onclick: () => { open = isOpen ? -1 : i; draw() } },
              thumb ? h('img', { src: thumb, alt: '' }) : h('span', { class: 'ed-num', text: String(i + 1).padStart(2, '0') }),
              h('span', {}, h('b', { text: itemName(item, i) }), sub ? h('small', { text: sub }) : null),
              hidden ? h('span', { class: 'tag', text: 'Hidden' }) : null,
              item && typeof item === 'object' && item.archived ? h('a', { class: 'tag tag-due', href: '#/archive', title: 'Off the website. Bring it back in Website → Archive, or with the buttons at the top of this page.', text: item.archived.deleted ? 'Deleted' : item.archived.hidden ? 'Hidden' : 'Archived', onclick: (e) => e.stopPropagation() }) : null),
            fixed ? null : h('div', { class: 'ed-tools' },
              h('button', { type: 'button', class: 'icon-btn sm', title: 'Move up', 'aria-label': 'Move up', onclick: () => move(i, -1), text: '↑' }),
              h('button', { type: 'button', class: 'icon-btn sm', title: 'Move down', 'aria-label': 'Move down', onclick: () => move(i, 1), text: '↓' }),
              h('button', { type: 'button', class: 'icon-btn sm', title: 'Duplicate', 'aria-label': 'Duplicate', onclick: () => {
                const c = clone(item); if (c && typeof c === 'object' && 'slug' in c) c.slug = `${c.slug}-copy`; if (c && typeof c === 'object' && 'title' in c) c.title = `${c.title} (copy)`
                arr.splice(i + 1, 0, c); open = i + 1; commit()
              }, text: '⧉' }),
              h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove', 'aria-label': 'Remove', onclick: () => { if (confirm(`Remove “${itemName(item, i)}”?`)) { arr.splice(i, 1); open = -1; commit() } }, text: '✕' }))),
          isOpen ? h('div', { class: 'ed-item-b' },
            !fixed && top && item && typeof item === 'object' && ['articles', 'services', 'industries', 'pillars', 'pages', 'sections'].includes(docKey)
              ? h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: item.hidden ? null : true, onchange: (e) => { item.hidden = !e.target.checked; commit() } }), h('span', { text: 'Show on the website' }))
              : null,
            editor(item, (v) => { arr[i] = v; onChange(arr) }, { key: '', path: [...path, i], docKey, simple: ctx.simple })) : null,
        )
      }),
      fixed ? null : h('div', {}, h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: addItem, text: key === 'blocks' ? '+ Add section' : top ? '+ Add new' : '+ Add' })))
  }
  draw()
  return box
}

function chooseBlock(onPick) {
  const close = openModal('Add a section', h('div', { class: 'block-grid' }, ...BLOCK_TYPES.map(([type, name, desc, tpl]) => h('button', { type: 'button', class: 'block-tile', onclick: () => { onPick({ type, ...clone(tpl) }); close() } },
    h('b', { text: name }), h('span', { text: desc })))), true)
}

// ----- Website hub -----
async function loadCms() {
  state.cms = await call('/api/cms')
  return state.cms
}
const docState = (key) => (state.cms?.docs || []).find((d) => d.key === key)
function docBadge(key) {
  const d = docState(key)
  if (d?.has_draft) return h('span', { class: 'tag tag-due', title: `Draft saved ${agoLong(d.draft_updated_at)} by ${d.draft_updated_by}`, text: 'Draft' })
  if (d?.is_published) return h('span', { class: 'tag tag-st-won', title: `Published ${agoLong(d.published_at)} by ${d.published_by}`, text: 'Edited' })
  return h('span', { class: 'tag', title: 'The website’s built-in text', text: 'Built-in' })
}
const siteLink = (path) => {
  const base = (state.cms?.website?.siteUrl || '').replace(/\/$/, '')
  return base && path != null ? `${base}${path}` : ''
}

async function renderWebsite() {
  const box = document.getElementById('content')
  try { await loadCms() } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'website') return
  const c = state.cms
  const drafts = c.docs.filter((d) => d.has_draft)
  const picked = new Set(drafts.map((d) => d.key))
  const lastDeploy = c.deploys[0]
  const publishBox = h('section', { class: `panel publish-panel${drafts.length ? ' has' : ''}` },
    h('div', { class: 'panel-h' }, h('h3', {}, icon('rocket'), drafts.length ? `${drafts.length} draft${drafts.length === 1 ? '' : 's'} waiting to be published` : 'Everything is published'),
      siteLink('/') ? h('a', { class: 'fine', href: siteLink('/'), target: '_blank', rel: 'noopener', text: 'Open the website ↗' }) : null),
    h('div', { class: 'pad stack' },
      drafts.length ? h('div', { class: 'draft-list' }, ...drafts.map((d) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: true, onchange: (e) => { e.target.checked ? picked.add(d.key) : picked.delete(d.key) } }),
        h('span', {}, h('b', { text: docTitle(d.key) }), ` · saved ${agoLong(d.draft_updated_at)} by ${d.draft_updated_by}`, ' · ', h('a', { href: `#/website/${d.key}`, text: 'Open' })))))
        : h('p', { class: 'fine', text: 'Edit any part below. Your changes are saved as drafts, and only reach the website when you publish them.' }),
      h('div', { class: 'row-between' },
        h('div', { class: 'btn-row' },
          drafts.length ? h('button', { class: 'btn btn-primary', type: 'button', disabled: c.website.canPublish ? null : true, onclick: async (e) => {
            if (!picked.size) { toast('Tick at least one draft.', true); return }
            e.currentTarget.disabled = true
            try {
              const res = await call('/api/cms/publish', { method: 'POST', body: JSON.stringify({ keys: [...picked] }) })
              toast(res.deploy?.status === 'started' ? 'Published. The website is being rebuilt.' : 'Published')
              if (res.deploy?.message) setTimeout(() => toast(res.deploy.message, res.deploy.status === 'failed'), 1200)
              notPublishedNote(res)
              renderWebsite()
            } catch (x) { toast(x.message, true); e.currentTarget.disabled = false }
          }, text: picked.size === drafts.length ? 'Publish all' : 'Publish selected' }) : null,
          c.website.canPublish ? h('button', { class: 'btn btn-quiet', type: 'button', onclick: async () => {
            try { const r = await call('/api/cms/deploy', { method: 'POST', body: '{}' }); toast(r.deploy.message, r.deploy.status === 'failed'); renderWebsite() } catch (x) { toast(x.message, true) }
          }, text: 'Rebuild website now' }) : null),
        h('span', { class: 'fine', text: !c.website.canPublish ? 'You can’t publish. Your drafts are saved for someone who can.'
          : lastDeploy ? `Last rebuild ${lastDeploy.status === 'started' ? 'started' : lastDeploy.status === 'failed' ? 'failed' : 'not automatic'} ${agoLong(lastDeploy.created_at)} by ${lastDeploy.requested_by}` : c.website.configured ? 'Rebuilds start automatically when you publish.' : 'Automatic rebuilding is not connected yet (Publishing).' })),
    ))
  const content = contentView()
  const groups = DOC_GROUPS.map(([group, sub, items]) => [group, sub, items.filter(([k]) => c.keys.includes(k) && !(content && k === 'settings'))]).filter(([, , items]) => items.length)
  fill(box, h('div', { class: 'page' },
    pageHead('Website', 'Everything on avenyraglobal.com, editable here. Changes are drafts until you publish.',
      modeSwitch(() => renderWebsite()),
      h('a', { class: 'btn btn-quiet', href: '#/media' }, icon('file'), 'Images'),
      h('a', { class: 'btn btn-quiet', href: '#/archive' }, icon('file'), 'Archive'),
      c.website.canConnect ? h('a', { class: 'btn btn-quiet', href: '#/publishing' }, icon('rocket'), 'Publishing') : null),
    content ? h('div', { class: 'mode-note' }, icon('info'), h('span', {}, h('b', { text: 'You can change the words and photos. ' }),
      'Links, web addresses and the layout stay as they are, so nothing breaks. Each box shows how many words fit.',
      canDevelop() ? ' Switch to Developer view to change everything.' : ' To change a link or add a section, ask a website developer.')) : null,
    publishBox,
    ...groups.map(([group, sub, items]) => h('section', { class: 'doc-group' },
      h('div', { class: 'doc-group-h' }, h('h3', { text: group }), h('p', { class: 'fine', text: sub })),
      h('div', { class: 'doc-grid' }, ...items.map(([k, t, d, ic]) => h('a', { class: 'doc-card', href: `#/website/${k}` },
        h('span', { class: 'doc-ic' }, icon(ic)),
        h('span', { class: 'doc-t' }, h('b', { text: t }), d ? h('small', { text: d }) : null),
        docBadge(k))))))),
  )
}

/** After a publish: say which drafts changed while it ran and were left to publish again. */
function notPublishedNote(res) {
  if ((res.notPublished || []).length) setTimeout(() => toast(`Not published, because it changed while publishing: ${res.notPublished.map(docTitle).join(', ')}. Publish it again.`, true), 2400)
}

// ----- Website → Archive: take parts of the website off it (hidden, archived or deleted) and bring them back -----
// Anyone who edits the website hides and shows; only website developers archive, delete and restore
// (the server checks: src/archive.ts). Deleted parts are kept in "Recently deleted". Each change is a
// draft of the part it touches, and reaches the website when it is published. The same rows and
// buttons show on the Archive page and in each page's editor (docPartsPanel).

/** Every part that can come off the website, from GET /api/cms/archive, as rows: { group, kind, name, where, state, liveState, body, off, … }. */
function archiveRows(a) {
  const pageName = (path) => a.pages.find((p) => p.path === path)?.label || (path === '/' ? 'Home page' : path)
  const sectionOf = (s) => a.sections.find((x) => x.page === s.page && x.part === s.part.split('.')[0])
  return [
    ...a.pages.map((p) => ({ group: 'Pages', kind: 'Page', name: p.label, where: `${p.path}${p.note ? ` (${p.note})` : ''}`, ...p,
      off: `It leaves the website, its menus and the sitemap${p.note ? `, ${p.note}` : ''}, and every link to it goes too: buttons disappear, and links in text become plain words.`,
      body: { what: 'page', path: p.path } })),
    ...a.sections.map((s) => {
      const parent = s.part.includes('.') ? sectionOf(s) : null
      return { group: `Sections of ${pageName(s.path)}`, kind: parent ? 'Part of a section' : 'Section', name: s.label, sub: !!parent,
        where: parent ? `${parent.label} section · ${pageName(s.path)}` : `${pageName(s.path)} (${s.path})`, ...s,
        parentOff: parent && parent.state !== 'on' ? parent.label : '',
        off: parent ? `It leaves the ${parent.label} section of ${pageName(s.path)}; the rest of the section stays.` : `The whole section leaves the ${pageName(s.path).replace(/ page$/, '')} page. Its words and photos are kept.`,
        body: { what: 'section', page: s.page, part: s.part } }
    }),
    ...a.items.map((i) => ({ group: `${i.kind === 'Industry' ? 'Industries' : `${i.kind}s`}`, kind: i.kind, name: i.title, where: i.path, ...i,
      off: `It leaves the website, with the links to it.`,
      body: { what: 'item', doc: i.doc, key: i.key, index: i.index } })),
    ...(a.cards || []).map((c) => ({ group: `Cards: ${c.list}`, kind: 'Card', name: c.title, where: `${c.list} · ${c.where}`, ...c,
      off: `It leaves ${c.list} (${c.where}); the other cards stay.`,
      body: { what: 'card', doc: c.doc, path: c.path, key: c.key, index: c.index } })),
  ]
}

/** The buttons and the row for one part. `opts.before()` may stop an action (unsaved changes); `opts.after()` runs once it is done. */
function archiveKit(a, opts = {}) {
  // What each confirmation says, by where the part is now and where it goes.
  const KEPT = {
    archived: 'It is kept in Website → Archive. Restore brings it back, just as it was.',
    deleted: 'It is kept in Recently deleted, where a website developer can restore it or move it to the archive. Nothing is erased.',
  }
  const ask = (r, to) => {
    const move = r.state === 'archived' || r.state === 'deleted' // already off the website, moving between lists
    const first = r.state === 'archived' ? 'It moves from the archive to Recently deleted. It stays off the website.'
      : r.state === 'deleted' ? 'It moves from Recently deleted to Website → Archive. It stays off the website.' : r.off
    return confirmDialog({
      title: r.state === 'deleted' ? `Move “${r.name}” to the archive?` : `${to === 'deleted' ? 'Delete' : 'Archive'} “${r.name}”?`,
      tag: r.kind, where: r.where,
      points: [
        first,
        // What the live website shows now, not what the draft says.
        r.liveState === 'on' ? `It leaves the live website when you publish. Until then it is a draft, and the live website doesn’t change.` : move ? 'This takes effect when you publish.' : 'It is already off the live website.',
        KEPT[to],
      ],
      warn: (r.linkedFrom || []).length ? `The content links to it in ${r.linkedFrom.join(', ')}. Those links are hidden while it is off the website: check those places still read well.` : '',
      ok: r.state === 'deleted' ? 'Move to archive' : `${to === 'deleted' ? 'Delete' : 'Archive'}${r.kind === 'Page' ? ' page' : r.kind === 'Section' ? ' section' : ''}`,
      danger: to === 'deleted',
    })
  }
  const DONE = {
    on: (r, was) => (was === 'hidden' ? `“${r.name}” is shown again.` : `Restored “${r.name}”.`) + (r.liveState === 'on' ? '' : ' Publish to put it back on the website.'),
    hidden: (r) => `Hid “${r.name}”.${r.liveState === 'on' ? ' Publish to take it off the website.' : ''}`,
    archived: (r, was) => (was === 'deleted' ? `Moved “${r.name}” to the archive. Publish to save the move.` : `Archived “${r.name}”.${r.liveState === 'on' ? ' Publish to take it off the website.' : ''}`),
    deleted: (r) => `Deleted “${r.name}”.${r.liveState === 'on' ? ' Publish to take it off the website.' : ''}`,
  }
  const SAME = { on: 'is already on the website', hidden: 'is already hidden', archived: 'is already archived', deleted: 'is already deleted' }
  async function act(r, to) {
    if (opts.before && !opts.before()) return
    if (KEPT[to] && !(await ask(r, to))) return
    try {
      // `from`: the state the page showed, so a change someone else made meanwhile isn't overridden.
      // Confirmed here already, so the general "check before sending" question isn't asked again.
      const res = await call('/api/cms/archive', { method: 'POST', body: JSON.stringify({ ...r.body, to, from: r.state }), checked: KEPT[to] ? true : undefined })
      toast(res.unchanged ? `“${r.name}” ${SAME[to]}.` : DONE[to](r, r.state))
      state.cms = null
      opts.after?.()
    } catch (x) { toast(x.message, true) }
  }
  const WORD = { hidden: 'Hidden', archived: 'Archived', deleted: 'Deleted' }
  const when = (r) => {
    const word = WORD[r.state]
    if (!r.at) return word
    const t = agoLong(r.at)
    return `${word} ${/ago$/.test(t) ? t : t === 'now' ? 'just now' : `on ${t}`}${r.by ? ` by ${r.by}` : ''}`
  }
  const status = (r) => {
    if (r.state === r.liveState) return null
    const text = r.state === 'on' ? 'Comes back when published' : r.liveState === 'on' ? 'Leaves the site when published' : 'Waiting to be published'
    return h('span', { class: 'tag tag-due', text })
  }
  const btn = (r, to, text, cls = 'btn-quiet') => h('button', { type: 'button', class: `btn btn-small ${cls}`, onclick: () => act(r, to), text })
  const dev = a.canArchive, hide = a.canHide
  const buttons = (r) => {
    const b = r.state === 'on' ? [hide && btn(r, 'hidden', 'Hide'), dev && btn(r, 'archived', 'Archive'), dev && btn(r, 'deleted', 'Delete', 'btn-quiet ar-del')]
      : r.state === 'hidden' ? [hide && btn(r, 'on', 'Show', 'btn-primary'), dev && btn(r, 'archived', 'Archive'), dev && btn(r, 'deleted', 'Delete', 'btn-quiet ar-del')]
        : r.state === 'archived' ? [dev && btn(r, 'on', 'Restore', 'btn-primary'), dev && btn(r, 'deleted', 'Delete', 'btn-quiet ar-del')]
          : [dev && btn(r, 'on', 'Restore', 'btn-primary'), dev && btn(r, 'archived', 'Move to archive')]
    return b.some(Boolean) ? h('span', { class: 'ar-acts' }, ...b) : null
  }
  const row = (r, indent = true) => h('li', { class: `ar-row${indent && r.sub && !r.parentOff ? ' ar-sub' : ''}` },
    h('span', { class: 'ar-main' }, h('b', { text: r.name }), h('small', {}, h('span', { class: 'tag', text: r.kind }), ' ', r.where),
      r.state !== 'on' && (r.linkedFrom || []).length ? h('small', { class: 'ar-warn', text: `Linked from ${r.linkedFrom.join(', ')}: those links are hidden on the website while this is off it.` }) : null,
      r.parentOff ? h('small', { class: 'fine', text: `Off the website with its section (${r.parentOff}).` }) : null),
    h('span', { class: 'ar-meta' }, r.state !== 'on' ? h('span', { class: `tag ${r.state === 'hidden' ? '' : 'tag-due'}`, text: WORD[r.state] }) : null,
      r.state !== 'on' ? h('small', { class: 'fine', text: when(r) }) : null, status(r)),
    buttons(r))
  return { row, act }
}

/** The publish panel for parts waiting to be published. */
function archivePublishPanel(pending, after) {
  if (!pending.length) return null
  const keys = [...new Set(pending.map((r) => (r.body.what === 'item' || r.body.what === 'card' ? r.body.doc : 'archive')))]
  const canPublish = state.cms?.website?.canPublish
  return h('section', { class: 'panel publish-panel has' },
    h('div', { class: 'panel-h' }, h('h3', {}, icon('rocket'), `${pending.length} change${pending.length === 1 ? '' : 's'} waiting to be published`)),
    h('div', { class: 'pad stack' },
      h('p', { class: 'fine', text: `Publishing puts live the drafts of: ${keys.map(docTitle).join(', ')}, with any other changes saved in them.` }),
      canPublish ? h('div', {}, h('button', { class: 'btn btn-primary', type: 'button', onclick: async (e) => {
        e.currentTarget.disabled = true
        try {
          const res = await call('/api/cms/publish', { method: 'POST', body: JSON.stringify({ keys }) })
          toast(res.deploy?.status === 'started' ? 'Published. The website is being rebuilt.' : 'Published')
          if (res.deploy?.message && res.deploy.status !== 'started') setTimeout(() => toast(res.deploy.message, res.deploy.status === 'failed'), 1200)
          notPublishedNote(res)
          state.cms = null; after()
        } catch (x) { toast(x.message, true); e.currentTarget.disabled = false }
      }, text: 'Publish now' })) : h('p', { class: 'fine', text: 'You can’t publish: someone who can will put these changes live.' })))
}

async function renderArchive() {
  const box = document.getElementById('content')
  let a
  try { [a] = await Promise.all([call('/api/cms/archive'), state.cms ? null : loadCms()]) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'archive') return
  let q = state.archiveQ || ''
  const rows = archiveRows(a)
  const { row } = archiveKit(a, { after: () => renderArchive() })
  const pending = rows.filter((r) => r.state !== r.liveState)

  const match = (r) => !q || `${r.name} ${r.where} ${r.kind}`.toLowerCase().includes(q)
  const list = h('div', { class: 'stack' })
  const panel = (title, ic, st, empty) => {
    const all = rows.filter((r) => r.state === st)
    const shown = all.filter(match)
    return h('section', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('h3', {}, icon(ic), `${title} (${all.length})`)),
      shown.length ? h('ul', { class: 'ar-list' }, ...shown.map((r) => row(r, false))) : h('p', { class: 'pad fine', text: q ? `Nothing ${title.toLowerCase()} matches.` : empty }))
  }
  const draw = () => {
    const deleted = rows.filter((r) => r.state === 'deleted' && match(r))
    const groups = {}
    for (const r of rows.filter((x) => x.state === 'on' && match(x))) (groups[r.group] ||= []).push(r)
    const nDeleted = rows.filter((r) => r.state === 'deleted').length
    const nHidden = rows.filter((r) => r.state === 'hidden').length
    fill(list,
      nHidden || q ? panel('Hidden', 'eye', 'hidden', 'Nothing is hidden.') : null,
      panel('Archived', 'file', 'archived', 'Nothing is archived. Archive a part below to take it off the website and keep it here.'),
      h('section', { class: 'panel' },
        h('div', { class: 'panel-h' }, h('h3', {}, icon('globe'), 'On the website'), h('span', { class: 'fine', text: 'Home page and each page’s opening always stay.' })),
        Object.keys(groups).length ? h('div', { class: 'ar-groups' }, ...Object.entries(groups).map(([g, rs]) => h('details', { class: 'ar-group', open: q || rs.length <= 4 ? true : null },
          h('summary', {}, h('b', { text: g }), h('span', { class: 'fine', text: ` ${rs.length}` })),
          h('ul', { class: 'ar-list' }, ...rs.map((r) => row(r)))))) 
          : h('p', { class: 'pad fine', text: 'Nothing matches.' })),
      h('details', { class: 'panel ar-deleted', open: q && deleted.length ? true : null },
        h('summary', { class: 'panel-h' }, h('h3', {}, icon('trash'), `Recently deleted (${nDeleted})`),
          h('span', { class: 'fine', text: 'Off the website. A website developer can restore them, or move them to the archive.' })),
        deleted.length ? h('ul', { class: 'ar-list' }, ...deleted.map((r) => row(r, false)))
          : h('p', { class: 'pad fine', text: q ? 'Nothing deleted matches.' : 'Nothing has been deleted.' })))
  }
  draw()

  fill(box, h('div', { class: 'page' },
    h('a', { class: 'back-link', href: '#/website' }, icon('back'), 'Website'),
    pageHead('Archive', 'Take pages, sections, parts of sections, items and cards off the website, hidden, archived or deleted, and bring them back later. Links to them go too.'),
    a.canArchive ? null : h('div', { class: 'mode-note' }, icon('lock'), h('span', { text: a.canHide ? 'You can hide and show parts of the website. Only website developers can archive, delete or restore.' : 'Only website editors can hide parts, and only website developers can archive, delete or restore.' })),
    archivePublishPanel(pending, () => renderArchive()),
    h('input', { class: 'mini-search wide', type: 'search', placeholder: `Search ${rows.length} pages, sections, items and cards`, value: q, 'aria-label': 'Search the archive',
      oninput: (e) => { q = state.archiveQ = e.target.value.toLowerCase(); draw() } }),
    list))
}

/** Which parts belong to a document's editor: the page and sections of copy.<page>, the cards in a document, the items of a list. */
function partsOfDoc(key, rows) {
  const page = key.startsWith('copy.') ? key.slice(5) : ''
  const path = page === 'home' ? '/' : page ? `/${page}` : ''
  return rows.filter((r) => (r.body.what === 'page' && r.body.path === path)
    || (r.body.what === 'section' && r.body.page === page)
    || ((r.body.what === 'card' || r.body.what === 'item') && r.body.doc === key))
}

/** In a page's editor: its sections, parts of sections, cards or items, each with Hide / Archive / Delete. */
function docPartsPanel(key, isDirty, reload) {
  const box = h('details', { class: 'panel ar-doc' })
  ;(async () => {
    let a
    try { a = await call('/api/cms/archive') } catch { return }
    const rows = partsOfDoc(key, archiveRows(a))
    if (!rows.length || (!a.canHide && !a.canArchive)) return
    const { row } = archiveKit(a, {
      before: () => !isDirty() || (toast('Save or undo your changes first: hiding, archiving or deleting reloads this page.', true), false),
      after: reload,
    })
    const off = rows.filter((r) => r.state !== 'on').length
    const pending = rows.filter((r) => r.state !== r.liveState)
    if (off || pending.length) box.open = true
    fill(box,
      h('summary', { class: 'panel-h' }, h('h3', {}, icon('eye'), 'Hide, archive or delete parts of this page'),
        h('span', { class: 'fine', text: `${rows.length} part${rows.length === 1 ? '' : 's'}${off ? ` · ${off} off the website` : ''}` })),
      h('div', { class: 'pad stack' },
        h('p', { class: 'fine', text: a.canArchive ? 'Hide is a quick on/off. Archive keeps it in Website → Archive; Delete keeps it in Recently deleted. Each is a draft until published.' : 'Hide takes a part off the website and Show brings it back, as a draft until published. Only website developers archive or delete.' }),
        archivePublishPanel(pending, reload)),
      h('ul', { class: 'ar-list' }, ...rows.map((r) => row(r))))
  })()
  return box
}

// ----- one document -----
// ----- Website → Savings calculator: the figures behind the home page's cost comparison -----
// The figures, countries and roles are business assumptions, so every website editor changes them
// (the server checks each one: src/savings-rules.ts). The wording follows the usual content rules.
const SAVINGS_LABELS = {
  show: 'Show on the home page', team: 'Team size', start: 'Starting team size', sliderMax: 'Largest team on the slider',
  kenya: 'Kenya and Avenyra', markets: 'Countries', roles: 'Roles', label: 'Name', region: 'Region', currency: 'Currency',
  perUsd: 'Rate per US dollar', salaryVsUsPercent: 'Salaries vs US (%)', onCostPercent: 'Employer costs (%)', overheadUsd: 'Office, equipment and recruiting (US$ a year)',
  serviceFeePercent: 'Avenyra service fee (%)', usSalaryUsd: 'US salary (US$ a year)', kenyaMonthlyUsd: 'Kenya salary (US$ a month)',
  qualityTitle: 'Quality heading', quality: 'Quality points', disclaimer: 'Small print', cta: 'Button text', ctaLink: 'Button link',
}

/** The website's sums (src/components/SavingsCalculator.tsx), for the preview: yearly cost of a team, in the country's currency. */
function savingsSums(v, m, r, team, withOverhead = true) {
  const rate = Number(m.perUsd) || 0
  const homeSalaryUsd = (Number(r.usSalaryUsd) || 0) * (Number(m.salaryVsUsPercent) || 0) / 100
  const home = (homeSalaryUsd * (1 + (Number(m.onCostPercent) || 0) / 100) + (withOverhead ? Number(m.overheadUsd) || 0 : 0)) * team * rate
  const k = v.kenya || {}
  const away = ((Number(r.kenyaMonthlyUsd) || 0) * 12 * (1 + ((Number(k.onCostPercent) || 0) + (Number(k.serviceFeePercent) || 0)) / 100) + (withOverhead ? Number(k.overheadUsd) || 0 : 0)) * team * rate
  return { home, away, saved: Math.max(0, home - away), pct: home > 0 ? Math.round((Math.max(0, home - away) / home) * 100) : 0 }
}

function savingsEditor(value, touch) {
  const wrap = h('div', { class: 'stack sv-ed' })
  const pv = { m: 0, r: 0, team: value.team?.start || 5 }
  const preview = h('div', { class: 'sv-preview', 'aria-live': 'polite' })
  const fmt = (n, cur) => { try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n) } catch { return `${cur} ${Math.round(n).toLocaleString('en-GB')}` } }
  const drawPreview = () => {
    const ms = value.markets || [], rs = value.roles || []
    if (!ms.length || !rs.length) { fill(preview, h('p', { class: 'fine', text: 'Add at least one country and one role to see the result.' })); return }
    pv.m = Math.min(pv.m, ms.length - 1); pv.r = Math.min(pv.r, rs.length - 1)
    const m = ms[pv.m], r = rs[pv.r], s = savingsSums(value, m, r, pv.team)
    const cur = /^[A-Z]{3}$/.test(m.currency || '') ? m.currency : 'USD'
    fill(preview,
      h('div', { class: 'sv-pick' },
        h('label', { class: 'field' }, 'Country', h('select', { onchange: (e) => { pv.m = Number(e.target.value); drawPreview() } }, ...ms.map((x, i) => h('option', { value: String(i), selected: i === pv.m ? true : null, text: x.label || `Country ${i + 1}` })))),
        h('label', { class: 'field' }, 'Role', h('select', { onchange: (e) => { pv.r = Number(e.target.value); drawPreview() } }, ...rs.map((x, i) => h('option', { value: String(i), selected: i === pv.r ? true : null, text: x.label || `Role ${i + 1}` })))),
        h('label', { class: 'field' }, 'Team', h('input', { type: 'number', min: 1, max: 500, value: String(pv.team), onchange: (e) => { pv.team = Math.max(1, Math.min(500, Math.round(Number(e.target.value) || 1))); drawPreview() } }))),
      h('div', { class: 'sv-result' },
        h('div', {}, h('small', { text: `Hiring in ${m.label || 'this country'}` }), h('b', { text: fmt(s.home, cur) })),
        h('div', {}, h('small', { text: 'In Kenya with Avenyra' }), h('b', { text: fmt(s.away, cur) })),
        h('div', { class: 'sv-save' }, h('small', { text: 'Saving a year' }), h('b', { text: fmt(s.saved, cur) }), h('span', { text: s.pct ? `${s.pct}% less` : 'No saving on these figures' }))),
      h('p', { class: 'fine', text: 'What a visitor sees with these figures, office and recruiting costs included. It follows your changes as you type.' }))
  }
  const set = (fn) => { fn(); touch(); drawPreview() }
  const numInput = (obj, k, path, { min, max, step = 'any', label } = {}) => h('input', {
    type: 'number', min, max, step, value: obj[k] == null || Number.isNaN(obj[k]) ? '' : String(obj[k]), 'data-path': path, 'aria-label': label || SAVINGS_LABELS[k] || k,
    oninput: (e) => set(() => { obj[k] = e.target.value === '' ? null : Number(e.target.value) }),
  })
  const textInput = (obj, k, path, { max = 60, label, upper } = {}) => h('input', {
    value: obj[k] ?? '', maxlength: max, 'data-path': path, 'aria-label': label || SAVINGS_LABELS[k] || k,
    oninput: (e) => set(() => { obj[k] = upper ? e.target.value.toUpperCase().trim() : e.target.value }),
  })
  const numField = (obj, k, path, opts = {}) => h('label', { class: 'field', 'data-path': path }, SAVINGS_LABELS[k] || k, numInput(obj, k, path, opts), opts.hint ? h('span', { class: 'fine', text: opts.hint }) : null)
  const section = (title, sub, ...body) => h('section', { class: 'panel pad sv-sec' }, h('h3', { class: 'sv-h', text: title }), sub ? h('p', { class: 'fine', text: sub }) : null, ...body)
  const rowTools = (arr, i, draw, name) => h('td', { class: 'sv-tools' },
    h('button', { type: 'button', class: 'icon-btn sm', title: 'Move up', 'aria-label': `Move ${name} up`, onclick: () => { if (i > 0) { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; set(() => {}); draw() } }, text: '↑' }),
    h('button', { type: 'button', class: 'icon-btn sm', title: 'Move down', 'aria-label': `Move ${name} down`, onclick: () => { if (i < arr.length - 1) { [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; set(() => {}); draw() } }, text: '↓' }),
    h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove', 'aria-label': `Remove ${name}`, onclick: () => { if (arr.length === 1) { toast('Keep at least one: the calculator needs it.', true); return } if (confirm(`Remove “${name}”?`)) { arr.splice(i, 1); set(() => {}); draw() } }, text: '✕' }))

  // Countries
  const mBox = h('div', { class: 'table-wrap' })
  const drawMarkets = () => {
    const ms = value.markets
    fill(mBox, h('table', { class: 'table sv-table' },
      h('thead', {}, h('tr', {}, ...['Country', 'Region', 'Currency', 'Rate per US$', 'Salaries vs US', 'Employer costs', 'Office & recruiting (US$/yr)', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...ms.map((m, i) => {
        const p = (k) => `markets.${i}.${k}`
        return h('tr', { 'data-path': `markets.${i}` },
          h('td', {}, textInput(m, 'label', p('label'), { label: `Country ${i + 1}: name` })),
          h('td', {}, textInput(m, 'region', p('region'), { max: 40, label: `${m.label}: region` })),
          h('td', { class: 'sv-cur' }, textInput(m, 'currency', p('currency'), { max: 3, upper: true, label: `${m.label}: currency code` })),
          h('td', {}, numInput(m, 'perUsd', p('perUsd'), { min: 0.0001, label: `${m.label}: local currency per US dollar` })),
          h('td', {}, h('span', { class: 'sv-unit' }, numInput(m, 'salaryVsUsPercent', p('salaryVsUsPercent'), { min: 5, max: 300, step: 1, label: `${m.label}: salaries compared with the US, percent` }), '%')),
          h('td', {}, h('span', { class: 'sv-unit' }, numInput(m, 'onCostPercent', p('onCostPercent'), { min: 0, max: 200, label: `${m.label}: employer costs, percent` }), '%')),
          h('td', {}, numInput(m, 'overheadUsd', p('overheadUsd'), { min: 0, step: 100, label: `${m.label}: office, equipment and recruiting, US dollars a year` })),
          rowTools(ms, i, drawMarkets, m.label || `country ${i + 1}`))
      }))),
    h('button', { type: 'button', class: 'btn btn-quiet btn-small sv-add', onclick: () => {
      ms.push({ label: '', region: ms[ms.length - 1]?.region || 'Europe', currency: 'EUR', perUsd: 1, salaryVsUsPercent: 70, onCostPercent: 20, overheadUsd: 9000 })
      set(() => {}); drawMarkets(); mBox.querySelector(`[data-path="markets.${ms.length - 1}.label"]`)?.focus()
    }, text: '+ Add a country' }))
  }

  // Roles
  const rBox = h('div', { class: 'table-wrap' })
  const drawRoles = () => {
    const rs = value.roles
    fill(rBox, h('table', { class: 'table sv-table' },
      h('thead', {}, h('tr', {}, ...['Role', 'US salary (US$ a year)', 'Kenya salary (US$ a month)', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...rs.map((r, i) => {
        const p = (k) => `roles.${i}.${k}`
        return h('tr', { 'data-path': `roles.${i}` },
          h('td', { class: 'sv-wide' }, textInput(r, 'label', p('label'), { label: `Role ${i + 1}: name` })),
          h('td', {}, numInput(r, 'usSalaryUsd', p('usSalaryUsd'), { min: 1000, step: 1000, label: `${r.label}: US salary, US dollars a year` })),
          h('td', {}, numInput(r, 'kenyaMonthlyUsd', p('kenyaMonthlyUsd'), { min: 50, step: 50, label: `${r.label}: Kenya salary, US dollars a month` })),
          rowTools(rs, i, drawRoles, r.label || `role ${i + 1}`))
      }))),
    h('button', { type: 'button', class: 'btn btn-quiet btn-small sv-add', onclick: () => {
      rs.push({ label: '', usSalaryUsd: 60000, kenyaMonthlyUsd: 1000 })
      set(() => {}); drawRoles(); rBox.querySelector(`[data-path="roles.${rs.length - 1}.label"]`)?.focus()
    }, text: '+ Add a role' }))
  }
  drawMarkets(); drawRoles(); drawPreview()

  const k = value.kenya, t = value.team
  fill(wrap,
    section('Preview', null, preview),
    section('On the home page', null,
      h('label', { class: 'toggle', 'data-path': 'show' }, h('input', { type: 'checkbox', checked: value.show ? true : null, onchange: (e) => set(() => { value.show = e.target.checked }) }), h('span', { text: 'Show the savings calculator on the home page' })),
      h('div', { class: 'sv-grid' },
        numField(t, 'start', 'team.start', { min: 1, max: 500, step: 1 }),
        numField(t, 'sliderMax', 'team.sliderMax', { min: 2, max: 500, step: 1, hint: 'Visitors can still type a bigger team, up to 500.' }))),
    section('Kenya and Avenyra', 'The cost of the same person in Kenya: their salary (from Roles below), plus these.',
      h('div', { class: 'sv-grid' },
        numField(k, 'onCostPercent', 'kenya.onCostPercent', { min: 0, max: 100, hint: 'Statutory employer costs: NSSF, housing levy, NITA, insurance.' }),
        numField(k, 'serviceFeePercent', 'kenya.serviceFeePercent', { min: 0, max: 200, hint: 'Recruitment, HR, payroll and management support, as a share of salary.' }),
        numField(k, 'overheadUsd', 'kenya.overheadUsd', { min: 0, step: 100, hint: 'Equipment, internet and workspace per person.' }))),
    section('Countries to compare with', 'The salary there is the role’s US salary × “Salaries vs US”. Money is shown in each country’s currency at its rate per US dollar. Countries are grouped by region in the list.', mBox),
    section('Roles', 'Typical gross salaries for each role, in US dollars.', rBox),
    section('Wording', ED.content ? 'The words around the calculator, within the usual word limits.' : 'The words around the calculator.',
      editor(value.text, (v) => { value.text = v; touch() }, { key: 'text', path: ['text'], docKey: 'savings' })))
  wrap.jumpTo = (p) => {
    const el = wrap.querySelector(`[data-path="${p}"]`) || wrap.querySelector(`[data-path^="${p}."]`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    ;(el.matches('input, select, textarea') ? el : el.querySelector('input, select, textarea'))?.focus({ preventScroll: true })
  }
  return wrap
}

async function renderDocEditor(key) {
  const box = document.getElementById('content')
  let doc
  try {
    const [d] = await Promise.all([call(`/api/cms/doc/${key}`), state.cms ? null : loadCms(), state.cmsDefaults ? null : loadDefaultsHint()])
    doc = d
  } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'doc' || state.docKey !== key) return
  if (key === 'articles') state.cmsCategories = await call('/api/cms/doc/insightCategories').then((r) => r.value).catch(() => [])
  ED = { key, content: contentView(), limits: doc.limits || {}, custom: doc.customLimits || {}, saved: clone(doc.value) }
  if (ED.content && key === 'settings') {
    fill(box, h('div', { class: 'page' }, h('a', { class: 'back-link', href: '#/website' }, icon('back'), 'Website'),
      canDevelop() ? h('div', { class: 'card empty' }, icon('lock'), h('span', { text: 'Site settings hold the links, menus and contact details. They are changed in Developer view.' }),
        h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => { localStorage.setItem(WEB_MODE_KEY, 'developer'); renderDocEditor(key) }, text: 'Switch to Developer view' }))
        : emptyCard('You don’t have access to the site settings (they need the “Website developer” permission).')))
    return
  }
  const value = clone(doc.value)
  const saved = clone(doc.value)
  let dirty = false
  let saving = false
  const info = DOC_INFO[key] || { title: key, desc: '' }
  const status = h('span', {})
  const drawStatus = () => fill(status,
    dirty ? h('span', { class: 'tag tag-due', text: 'Unsaved changes' })
      : doc.draft ? h('span', { class: 'tag tag-due', text: `Draft · saved ${agoLong(doc.meta.draft_updated_at)} by ${doc.meta.draft_updated_by}` })
      : doc.published ? h('span', { class: 'tag tag-st-won', text: `Live · published ${agoLong(doc.meta.published_at)} by ${doc.meta.published_by}` })
      : h('span', { class: 'tag', text: 'The website’s built-in text' }))
  const bar = h('div', { class: 'save-bar', hidden: true },
    h('span', { text: 'You have unsaved changes.' }),
    h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { dirty = false; renderDocEditor(key) }, text: 'Undo all' }),
    h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => review(false), text: 'Save draft' }))
  const touch = () => { dirty = true; bar.hidden = false; drawStatus(); body?.onTouch?.() }
  state.leaveGuard = () => !dirty || confirm('Leave without saving your changes?')

  // Before saving: every change, before and after, so nothing is changed by mistake.
  function review(thenPublish) {
    const problems = contentProblems(value)
    if (problems.length) {
      const o = problems[0]
      toast(`${pathLabel(value, saved, o.path)} ${o.why}. Change it, then save.${problems.length > 1 ? ` (${problems.length - 1} more field${problems.length > 2 ? 's need' : ' needs'} a change too.)` : ''}`, true)
      body?.jumpTo?.(o.path.join('.'))
      return
    }
    const changes = diffDoc(saved, value)
    if (!changes.length) { if (thenPublish) save(true); else toast('Nothing has changed.'); return }
    const show = (v) => (v === undefined || v === '' ? h('i', { class: 'fine', text: '(empty)' }) : typeof v === 'boolean' ? (v ? 'On' : 'Off') : typeof v === 'object' ? 'Changed' : String(v).length > 220 ? `${String(v).slice(0, 220)}…` : String(v))
    let close = null
    close = openModal('Check your changes', h('div', { class: 'stack' },
      h('p', { class: 'fine', text: `${changes.length === 1 ? 'One change' : `${changes.length} changes`} to ${info.title}. Check each one, then save.${thenPublish ? ' Publishing puts them on the website.' : ' A draft is not on the website until it is published.'}` }),
      h('ul', { class: 'rv-list' }, ...changes.slice(0, 60).map((c) => h('li', {},
        h('b', { class: 'rv-where', text: pathLabel(value, saved, c.path) }),
        c.list ? h('span', { class: 'rv-new', text: `${c.before} → ${c.after}` })
          : h('span', { class: 'rv-pair' }, h('span', { class: 'rv-old' }, show(c.before)), h('span', { class: 'rv-arrow', 'aria-hidden': 'true', text: '→' }), h('span', { class: 'rv-new' }, show(c.after))),
        h('button', { type: 'button', class: 'link-btn', text: 'Show me', onclick: () => { close(); body?.jumpTo?.(c.path.join('.')) } })))),
      changes.length > 60 ? h('p', { class: 'fine', text: `And ${changes.length - 60} more.` }) : null,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { close(); save(thenPublish) }, text: thenPublish ? 'Save and publish' : 'Save draft' }),
        h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close(), text: 'Keep editing' }))), true)
  }

  async function save(thenPublish = false) {
    if (saving) return
    saving = true
    try {
      if (dirty || thenPublish) await call(`/api/cms/doc/${key}`, { method: 'PUT', body: JSON.stringify({ value }), checked: true })
      dirty = false
      if (thenPublish) {
        const res = await call('/api/cms/publish', { method: 'POST', body: JSON.stringify({ keys: [key] }), checked: true }).catch((x) => {
          if (/no drafts/i.test(x.message)) return { published: [], deploy: null, nothing: true }
          throw x
        })
        toast(res.nothing ? 'Nothing new to publish: this is already live.' : res.deploy?.status === 'started' ? 'Published. The website is being rebuilt.' : 'Published')
        if (res.deploy?.message && res.deploy.status !== 'started') setTimeout(() => toast(res.deploy.message, res.deploy.status === 'failed'), 1200)
        notPublishedNote(res)
      } else toast('Draft saved')
      state.cms = null
      await renderDocEditor(key)
    } catch (x) { toast(x.message, true) } finally { saving = false }
  }

  const canPublish = state.cms?.website?.canPublish
  const path = PAGE_PATH[key]
  const more = h('div', { class: 'btn-row' },
    h('button', { class: 'link-btn', type: 'button', onclick: () => showHistory(key), text: 'History' }),
    doc.draft ? h('button', { class: 'link-btn', type: 'button', onclick: async () => {
      if (!confirm('Throw away this draft and go back to what is live?')) return
      try { await call(`/api/cms/doc/${key}/discard`, { method: 'POST', body: '{}' }); toast('Draft discarded'); dirty = false; renderDocEditor(key) } catch (x) { toast(x.message, true) }
    }, text: 'Discard draft' }) : null,
    doc.published && canPublish ? h('button', { class: 'link-btn danger', type: 'button', onclick: async () => {
      if (!confirm(`Go back to the website’s built-in ${info.title.toLowerCase()}? Your published version stays in History.`)) return
      try { await call(`/api/cms/doc/${key}/reset`, { method: 'POST', body: '{}' }); toast('Reset. Rebuild the website to see it.'); dirty = false; renderDocEditor(key) } catch (x) { toast(x.message, true) }
    }, text: 'Reset to built-in' }) : null,
    siteLink(path) ? h('a', { class: 'link-btn', href: siteLink(path), target: '_blank', rel: 'noopener', text: 'View on website ↗' }) : null)

  const pageMode = key !== 'settings' && key !== 'savings' && value && typeof value === 'object' && !Array.isArray(value)
  let body = null
  body = key === 'settings' ? settingsTabs(value, touch) : key === 'savings' ? savingsEditor(value, touch) : pageMode ? pageEditor(value, saved, touch, key) : editor(value, () => touch(), { key: '', path: [], docKey: key })
  fill(box, h('div', { class: 'page doc-page' },
    h('a', { class: 'back-link', href: '#/website' }, icon('back'), 'Website'),
    pageHead(info.title, info.desc || null,
      modeSwitch(() => { if (!dirty || confirm('Switching view reloads this page. Leave without saving your changes?')) { dirty = false; renderDocEditor(key) } }),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => review(false), text: 'Save draft' }),
      canPublish ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => review(true), text: 'Save and publish' }) : null),
    h('div', { class: 'row-between doc-status' }, status, more),
    ED.content && key !== 'savings' ? editGuide() : null,
    key !== 'settings' && key !== 'savings' && key !== 'archive' ? docPartsPanel(key, () => dirty, () => renderDocEditor(key)) : null,
    key === 'pages' && !ED.content ? h('p', { class: 'fine hint-under', text: 'Each page gets its own address, such as /team or /faq. New pages start hidden: tick “Show on the website” when it is ready.' }) : null,
    key === 'sections' && !ED.content ? h('p', { class: 'fine hint-under', text: 'Pick a page, then add the sections to show on it. They appear after the page’s opening, or before the footer.' }) : null,
    pageMode || key === 'savings' ? body : h('div', { class: 'panel pad doc-body' }, body),
    bar))
  drawStatus()
}

// ----- the page editor: one part of the page at a time, with a preview you can click -----
const getAt = (o, path) => path.reduce((x, k) => (x == null ? undefined : x[k]), o)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/** Every change between two versions of a document: [{ path, before, after, list? }]. */
function diffDoc(a, b, path = [], out = []) {
  if (same(a, b)) return out
  const obj = (x) => x && typeof x === 'object'
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push({ path, before: `${a.length} ${a.length === 1 ? 'item' : 'items'}`, after: `${b.length} ${b.length === 1 ? 'item' : 'items'}`, list: true })
    for (let i = 0; i < Math.min(a.length, b.length); i++) diffDoc(a[i], b[i], [...path, i], out)
    return out
  }
  if (obj(a) && obj(b) && !Array.isArray(a) && !Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffDoc(a[k], b[k], [...path, k], out)
    return out
  }
  out.push({ path, before: a, after: b })
  return out
}
/** “About › Cards › Item 2 › Title”, in the words the editor uses. */
const pathLabel = (value, saved, path) => path.map((p, i) => (typeof p === 'number' ? itemName(getAt(value, path.slice(0, i + 1)) ?? getAt(saved, path.slice(0, i + 1)), p) : humanize(p))).join(' › ') || 'Everything'
const plainText = (t) => String(t || '').replace(/\*\*|__|\*|^#+\s|^- /gm, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')

const PV_LABEL = /^(eyebrow|chip|photoTag|badgeTitle|label|step|category|role|date|author|value)$/
const PV_TITLE = /^(title|headline|heading|photoTitle|noteTitle|ctaTitle|homeTitle|emptyTitle|enquiryTitle|name|question)$/
const PV_BUTTON = /^(ctaPrimary|ctaSecondary|buttonLabel|secondaryLabel|ctaLabel|ctaButton|link|linkLabel|apply|emptyButton|emptyLink|ctaEyebrow)$/
const PV_SKIP = /(Short$|Link$|Href$|^href$|^url$|Url$|^to$|^anchor$|Alt$|^alt$|^type$|^id$|^icon$|^tone$|^background$|^imageSide$|^align$|^columns$|^position$|^height$|^slug$|^themeColor$)/
/** A simple picture of a part of the page, drawn from its fields. Each piece is clickable (data-pv). */
function previewOf(v, path, depth = 0) {
  const p = (k) => [...path, k].join('.')
  if (typeof v === 'string') return v ? h('p', { class: 'pv-text', 'data-pv': path.join('.'), text: plainText(v).slice(0, 600) }) : null
  if (!v || typeof v !== 'object') return null
  if (Array.isArray(v)) {
    if (v.every((x) => typeof x !== 'object')) return h('div', { class: 'pv-chips', 'data-pv': path.join('.') }, ...v.map((x, i) => h('span', { class: 'pv-chip', 'data-pv': p(i), text: String(x) || '…' })))
    return h('div', { class: `pv-cards${v.length > 3 ? ' many' : ''}`, 'data-pv': path.join('.') }, ...v.map((x, i) => previewOf(x, [...path, i], depth + 1)))
  }
  const box = h('div', { class: `pv-block d${Math.min(depth, 2)}${v.hidden ? ' is-hidden' : ''}`, 'data-pv': path.join('.') })
  let btns = null // the row of buttons, placed where the first button is
  for (const [k, x] of Object.entries(v)) {
    if (PV_SKIP.test(k) || typeof x === 'boolean' || typeof x === 'number') continue
    if (typeof x === 'string') {
      if (IMAGE_KEYS.test(k)) { const t = thumbOf(x) || (/^https:/.test(x) ? x : ''); box.append(t ? h('img', { class: 'pv-img', src: t, alt: '', 'data-pv': p(k) }) : h('div', { class: 'pv-img empty', 'data-pv': p(k), text: 'No photo yet' })); continue }
      if (!x) continue
      if (PV_BUTTON.test(k)) { if (!btns) box.append(btns = h('div', { class: 'pv-btns' })); btns.append(h('span', { class: `pv-btn${btns.children.length ? ' alt' : ''}`, 'data-pv': p(k), text: x })) }
      else if (PV_LABEL.test(k)) box.append(h('span', { class: 'pv-label', 'data-pv': p(k), text: x }))
      else if (PV_TITLE.test(k)) box.append(h(depth ? 'b' : 'h4', { class: 'pv-title', 'data-pv': p(k), text: x }))
      else box.append(h('p', { class: 'pv-text', 'data-pv': p(k), text: plainText(x).slice(0, 600) }))
      continue
    }
    if (x && typeof x === 'object') {
      const inner = previewOf(x, [...path, k], depth + 1)
      if (inner) box.append(depth < 1 && !Array.isArray(x) ? h('div', { class: 'pv-sub' }, h('small', { class: 'pv-cap', text: humanize(k) }), inner) : inner)
    }
  }
  return box
}

/**
 * A document like a page's text: the parts of the page on the left, the chosen part's fields in
 * the middle and a preview of it on the right. Click the preview to go to that field. Changed
 * fields are marked, each with its own Undo.
 */
function pageEditor(value, saved, touch, docKey) {
  const prims = Object.keys(value).filter((k) => !value[k] || typeof value[k] !== 'object')
  const parts = [...(prims.length ? [['_', 'General']] : []), ...Object.keys(value).filter((k) => value[k] && typeof value[k] === 'object').map((k) => [k, humanize(k)])]
  let cur = parts.some(([k]) => k === state.pagePart?.[docKey]) ? state.pagePart[docKey] : parts[0]?.[0]
  const list = h('div', { class: 'pe-list', role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': 'Parts of the page' })
  const fields = h('div', { class: 'pe-fields' })
  const preview = h('div', { class: 'pe-preview', 'aria-label': 'Preview' })
  const partChanged = (k) => (k === '_' ? prims.some((p) => !same(value[p], saved[p])) : !same(value[k], saved[k]))
  const drawList = () => fill(list, h('p', { class: 'pe-h', text: 'Parts of the page' }), ...parts.map(([k, label]) => h('button', { type: 'button', role: 'tab', class: 'pe-item', 'aria-selected': String(k === cur), onclick: () => { cur = k; state.pagePart = { ...(state.pagePart || {}), [docKey]: k }; draw() } },
    h('span', { class: 'pe-name', text: label }), partChanged(k) ? h('span', { class: 'pe-dot', title: 'Changed', 'aria-label': 'Changed' }) : null)))
  const drawPreview = () => {
    const part = cur === '_' ? null : value[cur]
    const pv = docKey === 'copy.meta' && part && typeof part.title === 'string'
      // Search & sharing: how the page shows in Google
      ? h('div', { class: 'pv-serp' }, h('span', { class: 'pv-url', text: `${(state.cms?.website?.siteUrl || 'https://avenyraglobal.com').replace(/\/$/, '')}${PAGE_PATH[`copy.${cur}`] || `/${cur}`}` }),
        h('b', { class: 'pv-serp-t', 'data-pv': `${cur}.title`, text: part.title || 'Page title' }), h('p', { 'data-pv': `${cur}.description`, text: (part.description || '').slice(0, 160) + ((part.description || '').length > 160 ? '…' : '') }),
        h('p', { class: 'fine', text: `${(part.description || '').length} characters. Search engines show about 155.` }))
      : cur === '_' ? previewOf(Object.fromEntries(prims.map((k) => [k, value[k]])), []) : previewOf(part, [cur])
    fill(preview, h('div', { class: 'pe-pv-h' }, h('span', { text: 'Preview' }), h('span', { class: 'fine', text: 'Click any part to change it' })), h('div', { class: 'pe-canvas' }, pv || h('p', { class: 'fine', text: 'Nothing to show yet.' })))
  }
  // Changed fields: marked, with an Undo that puts back the saved wording.
  const markChanges = () => {
    for (const el of fields.querySelectorAll('[data-path]')) {
      if (!el.matches('label.field, label.toggle, .img-field, .ed-row')) continue
      const path = el.dataset.path.split('.').map((x) => (/^\d+$/.test(x) ? Number(x) : x))
      const changed = !same(getAt(value, path), getAt(saved, path)) && getAt(saved, path) !== undefined
      el.classList.toggle('is-changed', changed)
      let u = el.querySelector(':scope > .undo-f')
      if (changed && !u && !el.matches('.img-field')) {
        u = h('button', { type: 'button', class: 'undo-f', title: 'Put back the saved wording', text: 'Undo', onclick: (e) => {
          e.preventDefault()
          const old = getAt(saved, path)
          const inp = el.querySelector('input, textarea, select')
          if (!inp) return
          if (inp.type === 'checkbox') { inp.checked = !!old; inp.dispatchEvent(new Event('change')) } else { inp.value = old ?? ''; inp.dispatchEvent(new Event(inp.tagName === 'SELECT' ? 'change' : 'input')) }
        } })
        el.append(u)
      } else if (!changed && u) u.remove()
    }
  }
  const draw = () => {
    drawList()
    if (cur === '_') fill(fields, h('div', { class: 'ed-fields' }, ...prims.map((k) => editor(value[k], (v) => { value[k] = v; touch() }, { key: k, path: [k], docKey, simple: true }))))
    else fill(fields, editor(value[cur], (v) => { value[cur] = v; touch() }, { key: cur, path: [cur], docKey, simple: true }))
    drawPreview(); markChanges()
  }
  const flash = (el) => { el.classList.remove('pe-flash'); void el.offsetWidth; el.classList.add('pe-flash') }
  /** Go to a field: opens its part, its list item and “More options” if needed. */
  const jumpTo = (p) => {
    const top = p.split('.')[0]
    const part = parts.some(([k]) => k === top) ? top : '_'
    if (part !== cur) { cur = part; draw() }
    const find = (x) => fields.querySelector(`[data-path="${CSS.escape(x)}"]`)
    const bits = p.split('.')
    for (let n = 1; n < bits.length; n++) {
      const it = find(bits.slice(0, n).join('.'))
      if (it?.classList.contains('ed-item') && !it.classList.contains('open')) it.querySelector('.ed-item-title')?.click()
    }
    let el = null
    for (let n = bits.length; n > 0 && !el; n--) el = find(bits.slice(0, n).join('.'))
    if (!el) return
    const more = el.closest('details'); if (more) more.open = true
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    flash(el)
    el.querySelector('input:not([type=checkbox]), textarea, select')?.focus({ preventScroll: true })
  }
  preview.addEventListener('click', (e) => { const t = e.target.closest('[data-pv]'); if (t) jumpTo(t.dataset.pv) })
  // Typing in a field lights up its place in the preview.
  const highlight = (target) => {
    const f = target?.closest?.('[data-path]'); if (!f || !fields.contains(f)) return
    preview.querySelectorAll('.pv-on').forEach((x) => x.classList.remove('pv-on'))
    const bits = f.dataset.path.split('.')
    for (let n = bits.length; n > 0; n--) { const t = preview.querySelector(`[data-pv="${CSS.escape(bits.slice(0, n).join('.'))}"]`); if (t) { t.classList.add('pv-on'); break } }
  }
  fields.addEventListener('focusin', (e) => highlight(e.target))
  draw()
  const root = h('div', { class: 'pe' }, list, h('div', { class: 'panel pad pe-main' },
    h('p', { class: 'fine pe-help', text: ED.content ? 'Change the words here; the preview follows as you type. Click a part of the preview to go to it.' : 'Change the words here; the preview follows as you type. Changed fields are marked, and you check every change before it is saved.' }), fields), preview)
  root.onTouch = () => { drawList(); drawPreview(); markChanges(); highlight(document.activeElement) }
  root.jumpTo = jumpTo
  return root
}

/** The site's built-in values, for “Add” templates and the list of pages. */
async function loadDefaultsHint() {
  const keys = ['pillars', 'services', 'articles', 'industries']
  const out = {}
  await Promise.all(keys.map(async (k) => { try { out[k] = (await call(`/api/cms/doc/${k}`)).value } catch { out[k] = [] } }))
  state.cmsDefaults = out
}

const SETTINGS_TABS_SITE = [
  ['identity', 'Identity'], ['contact', 'Contact'], ['social', 'Social links'], ['announcement', 'Announcement bar'], ['navigation', 'Main menu'],
  ['footer', 'Footer'], ['seo', 'Search engines'], ['analytics', 'Visit statistics'], ['pages', 'Sections on/off'], ['forms', 'Forms'],
]
const SETTINGS_HELP = {
  identity: 'The name and tagline appear in the header, footer, search results and link previews.',
  contact: 'Shown in the footer, on the Contact page and in the menu on phones. A WhatsApp number adds a chat button to every page.',
  social: 'Paste the full address of each profile (https://…). Empty ones are not shown.',
  announcement: 'A thin bar above the header on every page, for news, closures or campaigns. Visitors can close it.',
  navigation: 'Untick an item to hide it. Custom pages can be added to the menu from Custom pages.',
  footer: 'The band above the footer, the links in the “Company” column and the copyright line.',
  seo: 'Codes from Google Search Console and Bing let you see how the site appears in search. Turn indexing off only for a test copy of the site.',
  analytics: 'Visits are counted with GoatCounter, without cookies.',
  pages: 'A switched-off section is removed from the menus, the sitemap and the website.',
  forms: 'The choices in the Contact and CV forms, and the messages after sending.',
}
function settingsTabs(value, touch) {
  let tab = state.siteTab || 'identity'
  const body = h('div', {})
  const bar = h('div', { class: 'tabs-bar', role: 'tablist' })
  const draw = () => {
    fill(bar, ...SETTINGS_TABS_SITE.filter(([k]) => k in value).map(([k, t]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; state.siteTab = k; draw() } }, t)))
    fill(body, h('p', { class: 'fine hint-under', text: SETTINGS_HELP[tab] || '' }),
      tab === 'social' ? socialEditor(value, touch) : editor(value[tab], (v) => { value[tab] = v; touch() }, { key: tab, path: [tab], docKey: 'settings' }))
  }
  draw()
  return h('div', { class: 'stack' }, bar, body)
}

// ---------- Site settings → Social links: the profiles, and the bar floating on the website ----------

const SOCIAL = {
  linkedin: ['LinkedIn', 'https://www.linkedin.com/company/…', /linkedin\.com\//i, 'M6.5 9.5v8M6.5 6.5v.01M10.5 17.5v-4.5a2.5 2.5 0 0 1 5 0v4.5M10.5 9.5v8'],
  facebook: ['Facebook', 'https://www.facebook.com/…', /(facebook|fb)\.com\//i, 'M14.5 7.5H13a2 2 0 0 0-2 2V20M8.5 12.5h6'],
  instagram: ['Instagram', 'https://www.instagram.com/…', /instagram\.com\//i, 'M7.5 4h9A3.5 3.5 0 0 1 20 7.5v9a3.5 3.5 0 0 1-3.5 3.5h-9A3.5 3.5 0 0 1 4 16.5v-9A3.5 3.5 0 0 1 7.5 4ZM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM16.8 7.2v.01'],
  x: ['X (Twitter)', 'https://x.com/…', /(x|twitter)\.com\//i, 'M5 5l14 14M19 5 5 19'],
  youtube: ['YouTube', 'https://www.youtube.com/@…', /(youtube\.com|youtu\.be)\//i, 'M4 8.5c0-1.7 1.2-3 2.8-3.1C8.5 5.2 10.2 5 12 5s3.5.2 5.2.4C18.8 5.5 20 6.8 20 8.5v7c0 1.7-1.2 3-2.8 3.1-1.7.2-3.4.4-5.2.4s-3.5-.2-5.2-.4C5.2 18.5 4 17.2 4 15.5v-7ZM10.5 9.5v5l4-2.5-4-2.5Z'],
  tiktok: ['TikTok', 'https://www.tiktok.com/@…', /tiktok\.com\//i, 'M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5M14 4c.4 2.3 2 4 4.5 4.3'],
}
const SOCIAL_BAR = { enabled: true, side: 'right', pages: 'home', phones: false, label: 'Follow us', order: Object.keys(SOCIAL) }
const socialMark = (d, size = 18) => {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v)
  const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); svg.append(p)
  return svg
}

/** Profile links with a check on each address, their order, and how the floating bar shows, with a preview. */
function socialEditor(value, touch) {
  value.social = { ...Object.fromEntries(Object.keys(SOCIAL).map((k) => [k, ''])), ...(value.social || {}) }
  const bar = value.socialBar = { ...SOCIAL_BAR, ...(value.socialBar || {}) }
  bar.order = [...new Set([...(bar.order || []).filter((k) => SOCIAL[k]), ...Object.keys(SOCIAL)])]
  const box = h('div', { class: 'stack soc-ed' })
  const preview = h('div', { class: 'soc-prev' })
  const check = (k, url) => !url ? ['', 'Not shown'] : !/^https:\/\//i.test(url) ? ['bad', 'Should start with https://'] : !SOCIAL[k][2].test(url) ? ['warn', `Doesn’t look like a ${SOCIAL[k][0]} address`] : ['ok', 'Looks right']
  const set = (change) => { Object.assign(bar, change); touch(); drawPreview() }
  const move = (k, by) => { const i = bar.order.indexOf(k), j = i + by; if (j < 0 || j >= bar.order.length) return; [bar.order[i], bar.order[j]] = [bar.order[j], bar.order[i]]; touch(); draw() }
  function drawPreview() {
    const live = bar.order.filter((k) => /^https:\/\//i.test(value.social[k] || ''))
    fill(preview,
      h('div', { class: `soc-frame${bar.side === 'left' ? ' left' : ''}` },
        h('div', { class: 'soc-page' }, h('span', { class: 'l1' }), h('span', { class: 'l2' }), h('span', { class: 'l3' }), h('span', { class: 'l2' })),
        bar.enabled && live.length ? h('div', { class: 'soc-rail', title: bar.label }, ...live.map((k) => h('span', { class: 'soc-dot', title: SOCIAL[k][0] }, socialMark(SOCIAL[k][3], 15))), h('span', { class: 'soc-fold', text: '–' })) : null),
      h('p', { class: 'fine', text: !bar.enabled ? 'The floating bar is off. The links still show in the footer.' : !live.length ? 'Add at least one profile to show the bar.'
        : `${live.length} ${live.length === 1 ? 'link' : 'links'} on the ${bar.side} ${bar.pages === 'all' ? 'of every page' : 'of the home page'}${bar.phones ? ', phones included' : ', computers and tablets'}. Visitors can fold it away.` }))
  }
  function draw() {
    fill(box,
      h('section', { class: 'panel pad stack-sm' }, h('h3', { text: 'Profiles' }),
        h('p', { class: 'fine', text: 'Paste the address of each page. Empty ones aren’t shown. Use the arrows to set the order, here and in the footer.' }),
        h('ul', { class: 'soc-list' }, ...bar.order.map((k, i) => {
          const [tone, note] = check(k, value.social[k])
          const status = h('span', { class: `soc-st ${tone}`, text: note })
          const input = h('input', { type: 'url', value: value.social[k] || '', placeholder: SOCIAL[k][1], 'aria-label': `${SOCIAL[k][0]} address`, oninput: (e) => {
            value.social[k] = e.target.value.trim(); touch(); const [t2, n2] = check(k, value.social[k]); status.className = `soc-st ${t2}`; status.textContent = n2; open.hidden = !/^https:\/\//i.test(value.social[k]); drawPreview()
          } })
          const open = h('a', { class: 'btn btn-quiet btn-small', href: value.social[k] || '#', target: '_blank', rel: 'noopener noreferrer', hidden: /^https:\/\//i.test(value.social[k] || '') ? null : true, onclick: (e) => { e.currentTarget.href = value.social[k] } }, 'Open')
          return h('li', {},
            h('span', { class: 'soc-ic' }, socialMark(SOCIAL[k][3])),
            h('div', { class: 'soc-main' }, h('b', { text: SOCIAL[k][0] }), input, status),
            h('span', { class: 'soc-act' }, open,
              h('button', { class: 'icon-btn sm', type: 'button', disabled: i === 0 ? true : null, 'aria-label': `Move ${SOCIAL[k][0]} up`, onclick: () => move(k, -1), text: '↑' }),
              h('button', { class: 'icon-btn sm', type: 'button', disabled: i === bar.order.length - 1 ? true : null, 'aria-label': `Move ${SOCIAL[k][0]} down`, onclick: () => move(k, 1), text: '↓' })))
        }))),
      h('section', { class: 'panel pad stack-sm' }, h('h3', { text: 'Floating on the website' }),
        h('div', { class: 'soc-cols' },
          h('div', { class: 'stack-sm' },
            switchRow('Show the floating bar', 'The links float at the side of the page, so visitors can follow you from anywhere on it.', bar.enabled, (v) => set({ enabled: v })),
            h('div', { class: 'grid-form two' },
              fieldBox('Side', h('select', { onchange: (e) => set({ side: e.target.value }) }, ...options([['right', 'Right'], ['left', 'Left']], bar.side))),
              fieldBox('Pages', h('select', { onchange: (e) => set({ pages: e.target.value }) }, ...options([['home', 'Home page only'], ['all', 'Every page']], bar.pages)))),
            switchRow('Show on phones too', 'Smaller and lower down. Off keeps small screens clear.', bar.phones, (v) => set({ phones: v })),
            fieldBox('Label', h('input', { value: bar.label, maxlength: 40, oninput: (e) => set({ label: e.target.value }) }), 'Read out by screen readers, and shown when hovering.')),
          preview)),
      h('p', { class: 'fine', text: 'Changes go live when you publish the site settings.' }))
    drawPreview()
  }
  draw()
  return box
}

async function showHistory(key) {
  const body = h('div', { class: 'stack' }, h('p', { class: 'muted', text: 'Loading…' }))
  const close = openModal(`History · ${docTitle(key)}`, body, true)
  try {
    const { revisions } = await call(`/api/cms/doc/${key}/revisions`)
    const ACT = { save: 'Draft saved', publish: 'Published', reset: 'Reset to built-in', restore: 'Restored as draft', discard: 'Draft discarded' }
    fill(body, revisions.length ? h('ul', { class: 'todo' }, ...revisions.map((r) => h('li', {}, h('div', { class: 'rev' },
      h('span', { class: 't' }, h('b', { text: ACT[r.action] || r.action }), h('span', { text: `${full(r.created_at)} · ${r.author || 'Someone'}` })),
      r.size && canDevelop() ? h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: async () => {
        if (!confirm('Bring this version back as a draft? You can check it before publishing.')) return
        try { await call(`/api/cms/doc/${key}/restore`, { method: 'POST', body: JSON.stringify({ id: r.id }) }); toast('Restored as a draft'); close(); renderDocEditor(key) } catch (x) { toast(x.message, true) }
      }, text: 'Restore' }) : null))))
      : h('p', { class: 'muted', text: 'No changes yet: this part still shows the website’s built-in text.' }))
  } catch (e) { fill(body, h('p', { class: 'error', text: e.message })) }
}

// ----- images -----
/** Website → Images → Upload rules: who may upload, the largest file, the narrowest photo, a description. Developers change them. */
function uploadRules(m) {
  const r = { who: 'editors', maxKB: 1500, minWidth: 600, requireAlt: true, ...(m.uploads || {}) }
  const storageKB = Math.floor((m.maxBytes || 1_500_000) / 1000)
  const summary = `${r.who === 'editors' ? 'Everyone who manages images' : 'Website developers only'} · up to ${r.maxKB} KB · at least ${r.minWidth} px wide · ${r.requireAlt ? 'description required' : 'description optional'}`
  if (!m.canDevelop) return null // the drop zone says what fits
  const who = h('select', {}, ...options([['editors', 'Everyone who manages images'], ['developers', 'Website developers only']], r.who))
  const maxKB = h('input', { type: 'number', min: 100, max: storageKB, step: 50, value: String(r.maxKB) })
  const minWidth = h('input', { type: 'number', min: 0, max: 3000, step: 50, value: String(r.minWidth) })
  const alt = h('input', { type: 'checkbox', role: 'switch', checked: r.requireAlt ? true : null })
  return h('details', { class: 'panel pad upload-rules' }, h('summary', {}, h('b', { text: 'Upload rules' }), h('span', { class: 'fine', text: ` · ${summary}` })),
    h('p', { class: 'fine', text: 'Photos must be JPEG, PNG or WebP. The size limits apply to everyone except website developers.' }),
    h('div', { class: 'grid-form two' },
      fieldBox('Who may upload', who),
      fieldBox('Largest file (KB)', maxKB, `Between 100 and ${storageKB} KB. Photos are made smaller in the browser first, so most fit.`),
      fieldBox('Narrowest photo (pixels)', minWidth, 'Narrower photos look blurred on large screens. 600 suits most sections; 1200 for full-width banners.')),
    h('label', { class: 'toggle' }, alt, h('span', { text: 'Ask for a description of every photo' })),
    h('div', {}, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: async () => {
      try {
        await call('/api/cms/uploads', { method: 'PUT', body: JSON.stringify({ who: who.value, maxKB: Number(maxKB.value), minWidth: Number(minWidth.value), requireAlt: alt.checked }) })
        toast('Upload rules saved'); state.media = null; renderMedia()
      } catch (x) { toast(x.message, true) }
    }, text: 'Save rules' })))
}

async function renderMedia() {
  const box = document.getElementById('content')
  let m
  try { m = await loadMedia() } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'media') return
  const tile = (x) => h('div', { class: 'media-card' },
    h('img', { src: x.path, alt: x.alt || '', loading: 'lazy' }),
    h('div', { class: 'media-info' },
      h('b', { text: x.name }),
      h('span', { class: 'fine', text: `${x.width || '?'}×${x.height || '?'} · ${fmtSize(x.size)} · ${agoLong(x.created_at)} by ${x.created_by || 'someone'}` }),
      h('input', { value: x.alt || '', placeholder: 'Describe the photo (for screen readers)', 'aria-label': 'Photo description', onchange: async (e) => {
        try { await call(`/api/cms/media/${x.id}`, { method: 'PATCH', body: JSON.stringify({ alt: e.target.value }) }); toast('Description saved') } catch (err) { toast(err.message, true) }
      } }),
      h('div', { class: 'row-between' },
        x.used ? h('span', { class: 'tag tag-st-won', text: 'In use' }) : h('span', { class: 'tag', text: 'Not used' }),
        h('div', { class: 'btn-row' },
          h('button', { type: 'button', class: 'link-btn', onclick: async () => { try { await navigator.clipboard.writeText(x.path); toast('Path copied') } catch { /* ignore */ } }, text: 'Copy path' }),
          x.used ? null : h('button', { type: 'button', class: 'link-btn danger', onclick: async () => {
            if (!confirm(`Delete ${x.name}?`)) return
            try { await call(`/api/cms/media/${x.id}`, { method: 'DELETE' }); toast('Image deleted'); renderMedia() } catch (err) { toast(err.message, true) }
          }, text: 'Delete' })))))
  const rules = m.uploads || {}
  const drop = h('div', { class: 'dropzone', hidden: m.canUpload === false ? true : null, text: `Drop photos here to upload them: JPEG, PNG or WebP${m.canDevelop ? '' : `, at least ${rules.minWidth} pixels wide, up to ${rules.maxKB} KB`}.${rules.requireAlt ? ' You’ll be asked to describe each one.' : ''}` })
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over') })
  drop.addEventListener('dragleave', () => drop.classList.remove('over'))
  drop.addEventListener('drop', async (e) => {
    e.preventDefault(); drop.classList.remove('over')
    for (const f of [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))) {
      try { if (await uploadImage(f)) toast(`${f.name} uploaded`) } catch (x) { toast(x.message, true) }
    }
    renderMedia()
  })
  fill(box, h('div', { class: 'page' },
    h('a', { class: 'back-link', href: '#/website' }, icon('back'), 'Website'),
    pageHead('Images', `Photos uploaded for the website. Large photos are made smaller before upload (up to 2000 px). Stored in ${m.storage === 'r2' ? 'Cloudflare R2' : 'the portal database (up to 1.5 MB each; switch on R2 for larger files)'}.`,
      m.canUpload === false ? null : uploadButton(async () => { await renderMedia() }, 'Upload images')),
    m.canUpload === false ? h('p', { class: 'mode-note' }, icon('lock'), h('span', { text: 'Only website developers upload photos here. You can still choose any photo below for the website.' })) : null,
    drop,
    uploadRules(m),
    m.media.length ? h('div', { class: 'media-cards' }, ...m.media.map(tile))
      : h('div', { class: 'card empty' }, icon('file'), h('span', { text: 'No uploaded images yet. The website’s own photos are always available when you choose a photo.' })),
    h('details', { class: 'panel pad' }, h('summary', { text: `The website’s own photos (${m.library.length})` }),
      h('div', { class: 'media-grid' }, ...m.library.map((x) => h('div', { class: 'media-tile', title: x.path }, h('img', { src: thumbOf(x.path), alt: '', loading: 'lazy' }),
        h('span', { class: 'media-cap' }, h('b', { text: x.path.replace('/images/', '') }), h('small', { text: x.used ? 'In use in edited content' : '' }))))))),
  )
}

// ----- publishing -----
async function renderPublishing() {
  const box = document.getElementById('content')
  const admin = can('website.connection')
  let c, w
  try { c = await loadCms(); w = admin ? (await call('/api/cms/website')).website : c.website } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'publishing') return
  const runs = h('div', { class: 'pad' }, h('p', { class: 'muted', text: 'Checking GitHub…' }))
  const field = (lbl, el, hint) => h('label', { class: 'field' }, lbl, el, hint ? h('span', { class: 'fine', text: hint }) : null)
  const repo = h('input', { value: w.repo || '', placeholder: 'owner/repository' })
  const workflow = h('input', { value: w.workflow || 'deploy.yml' })
  const ref = h('input', { value: w.ref || 'main' })
  const token = h('input', { type: 'password', autocomplete: 'off', placeholder: w.hasToken ? 'Saved. Paste a new one to replace it' : 'github_pat_…' })
  const siteUrl = h('input', { value: w.siteUrl || '', placeholder: 'https://avenyraglobal.com' })
  const auto = h('input', { type: 'checkbox', checked: w.autoDeploy !== false ? true : null })
  const form = h('form', { class: 'pad stack' },
    h('div', { class: 'grid-form' },
      field('GitHub repository', repo, 'Where the website’s code lives, for example omichsam/site_2.'),
      field('Workflow file', workflow, 'The GitHub Actions workflow that builds and uploads the site.'),
      field('Branch', ref),
      field('Website address', siteUrl, 'Used for “View on website” links and photo previews.')),
    field('GitHub token', token, 'A fine-grained token with access to this repository only, and the permission “Actions: Read and write”. It is stored encrypted and never shown again.'),
    h('div', { class: 'grid-form' }, h('p', { class: 'fine', text: 'Who can publish is set per role: Users → Roles → “Publish to the live website”.' }), h('label', { class: 'check' }, auto, h('span', {}, h('b', { text: 'Rebuild the website when publishing' }), ': otherwise use “Rebuild website now”.'))),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', type: 'submit', text: 'Save publishing settings' }),
      w.hasToken ? h('button', { class: 'link-btn danger', type: 'button', onclick: async () => {
        if (!confirm('Remove the saved GitHub token? Publishing will no longer rebuild the website automatically.')) return
        try { await call('/api/cms/website', { method: 'PUT', body: JSON.stringify({ ...w, clearToken: true }) }); toast('Token removed'); renderPublishing() } catch (x) { toast(x.message, true) }
      }, text: 'Remove token' }) : null))
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    try {
      await call('/api/cms/website', { method: 'PUT', body: JSON.stringify({ repo: repo.value, workflow: workflow.value, ref: ref.value, token: token.value, siteUrl: siteUrl.value, publishers: w.publishers, autoDeploy: auto.checked }) })
      toast('Publishing settings saved'); state.cms = null; renderPublishing()
    } catch (x) { toast(x.message, true) }
  })
  fill(box, h('div', { class: 'page' },
    h('a', { class: 'back-link', href: '#/website' }, icon('back'), 'Website'),
    pageHead('Publishing', 'How changes reach the website: Publish saves them as live, then GitHub rebuilds the site and uploads it (about 2 to 4 minutes).',
      c.website.canPublish ? h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
        try { const r = await call('/api/cms/deploy', { method: 'POST', body: '{}' }); toast(r.deploy.message, r.deploy.status === 'failed'); renderPublishing() } catch (x) { toast(x.message, true) }
      }, text: 'Rebuild website now' }) : null),
    h('div', { class: 'two-col' },
      h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Recent rebuilds on GitHub' }), w.configured ? h('span', { class: 'tag tag-st-won', text: 'Connected' }) : h('span', { class: 'tag tag-due', text: 'Not connected' })), runs),
      h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Requested from the portal' })),
        c.deploys.length ? h('ul', { class: 'todo' }, ...c.deploys.map((d) => h('li', {}, h('div', { class: 'rev' },
          h('span', { class: 't' }, h('b', { text: d.status === 'started' ? 'Rebuild started' : d.status === 'failed' ? 'Rebuild failed' : 'Published (no automatic rebuild)' }), h('span', { text: `${full(d.created_at)} · ${d.requested_by}` }), h('span', { class: 'fine wrap', text: d.message })))))) : h('p', { class: 'muted pad', text: 'Nothing published yet.' }))),
    admin ? h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Connection' }), w.updatedAt ? h('span', { class: 'fine', text: `Changed ${agoLong(w.updatedAt)} by ${w.updatedBy}` }) : null), form,
      h('details', { class: 'pad' }, h('summary', { text: 'How to create the GitHub token' }), h('ol', { class: 'steps-list' },
        h('li', { text: 'On GitHub, open Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.' }),
        h('li', { text: 'Repository access: Only select repositories → the website repository.' }),
        h('li', { text: 'Permissions → Repository permissions → Actions: Read and write. Nothing else is needed.' }),
        h('li', { text: 'Choose an expiry date, generate it, and paste it above. Put a reminder in your calendar to replace it before it expires.' }),
        h('li', { text: 'In the repository, under Settings → Secrets and variables → Actions → Variables, set CRM_API to this portal’s address so the build can download the published content.' }))))
      : h('p', { class: 'fine', text: 'You don’t have access to change how publishing is connected.' }),
  ))
  try {
    const r = await call('/api/cms/deploy/runs')
    const NAME = { success: 'Live', failure: 'Failed', cancelled: 'Cancelled', skipped: 'Skipped' }
    fill(runs, !r.configured ? h('p', { class: 'muted', text: 'Connect GitHub below to see the website’s rebuilds here.' })
      : r.error ? h('p', { class: 'error', text: r.error })
      : r.runs.length ? h('ul', { class: 'todo' }, ...r.runs.map((x) => h('li', {}, h('a', { href: x.url, target: '_blank', rel: 'noopener' },
        h('span', { class: 't' }, h('b', { text: x.status === 'completed' ? NAME[x.conclusion] || x.conclusion : x.status === 'in_progress' ? 'Building…' : 'Waiting…' }), h('span', { text: `${full(x.created_at)} · ${x.event === 'workflow_dispatch' ? 'from the portal or by hand' : x.event} · ${x.branch}` })),
        h('span', { class: 'r' }, h('span', { class: `tag ${x.conclusion === 'success' ? 'tag-st-won' : x.conclusion === 'failure' ? 'tag-hot' : 'tag-due'}`, text: x.conclusion || x.status })))))) : h('p', { class: 'muted', text: 'No runs yet.' }))
  } catch (e) { fill(runs, h('p', { class: 'error', text: e.message })) }
}

// ---------- contacts and companies ----------
async function renderContacts() {
  const box = document.getElementById('content')
  const q = state.contactQ || ''
  let data
  try { data = await call(`/api/contacts?q=${encodeURIComponent(q)}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'contacts') return
  const search = h('input', { class: 'mini-search wide', type: 'search', placeholder: 'Search name, email, phone, company or tag', value: q, oninput: (e) => {
    state.contactQ = e.target.value; clearTimeout(state.cT); state.cT = setTimeout(async () => { await renderContacts(); const s = document.querySelector('.mini-search'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length) }, 250)
  } })
  fill(box, h('div', { class: 'page' },
    pageHead('Contacts', 'Everyone who has sent a form or been added by the team, with their organisation and every conversation.', h('a', { class: 'btn btn-quiet', href: '#/companies' }, icon('building'), 'Companies'),
      can('contacts.edit') ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openContactModal() }, '+ New contact') : null),
    search,
    data.items.length ? h('div', { class: 'panel table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ...['Name', 'Company', 'Email', 'Phone', 'Submissions', 'Last contact'].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...data.items.map((c) => h('tr', { onclick: () => { location.hash = `#/contacts/${c.id}` } },
        h('td', {}, h('a', { href: `#/contacts/${c.id}`, class: 'cell-main' }, h('span', { class: 'avatar xs', text: initials(c.name) }), h('b', { text: c.name })), c.tags ? h('small', { class: 'fine', text: c.tags }) : null),
        h('td', {}, c.company_id ? h('a', { href: `#/companies/${c.company_id}`, onclick: (e) => e.stopPropagation(), text: c.company }) : h('span', { class: 'muted', text: '–' })),
        h('td', { text: c.email }),
        h('td', { text: c.phone || '–' }),
        h('td', {}, String(c.submissions), c.open ? h('span', { class: 'tag tag-due', text: `${c.open} open` }) : null),
        h('td', { text: c.last_contact ? agoLong(c.last_contact) : '–' }))))))
      : h('div', { class: 'card empty' }, icon('users'), h('span', { text: q ? 'No one matches that search.' : 'No contacts yet. Everyone who sends a form appears here.' })),
  ))
}

function editableFields(fields, values, onSave) {
  const draft = { ...values }
  const f = h('form', { class: 'pad stack' },
    h('div', { class: 'grid-form' }, ...fields.filter(([, , long]) => !long).map(([k, lbl, , extra]) => h('label', { class: 'field' }, lbl, h('input', { value: draft[k] || '', ...(extra || {}), oninput: (e) => { draft[k] = e.target.value } })))),
    ...fields.filter(([, , long]) => long).map(([k, lbl]) => h('label', { class: 'field' }, lbl, h('textarea', { rows: 4, oninput: (e) => { draft[k] = e.target.value } }, draft[k] || ''))),
    h('div', {}, h('button', { class: 'btn btn-primary btn-small', type: 'submit', text: 'Save' })))
  f.addEventListener('submit', async (e) => { e.preventDefault(); await onSave(draft) })
  return f
}

const kindName = { in: 'Email from them', out: 'Email from us', note: 'Note', event: 'Update' }
function timelineList(items) {
  return items.length ? h('ul', { class: 'timeline' }, ...items.map((m) => h('li', { class: `tl-${m.kind}` },
    h('div', { class: 'tl-h' }, h('b', { text: kindName[m.kind] || m.kind }), m.ref ? h('a', { href: `#/${m.ref}`, text: m.ref }) : null, h('span', { class: 'fine', text: `${full(m.created_at)}${m.author ? ` · ${m.author}` : ''}` })),
    h('p', { text: String(m.body || '').slice(0, 600) + (String(m.body || '').length > 600 ? '…' : '') }))))
    : h('p', { class: 'muted pad', text: 'Nothing yet.' })
}

async function renderContact(id) {
  const box = document.getElementById('content')
  let d
  try { d = await call(`/api/contacts/${id}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'contact') return
  const c = d.contact
  let companies = []
  try { companies = (await call('/api/companies')).items } catch { /* the field still works */ }
  const list = h('datalist', { id: 'company-list' }, ...companies.map((x) => h('option', { value: x.name })))
  fill(box, h('div', { class: 'page' },
    h('a', { class: 'back-link', href: '#/contacts' }, icon('back'), 'Contacts'),
    h('div', { class: 'person-head' }, h('span', { class: 'avatar lg', text: initials(c.name) }),
      h('div', {}, h('h2', { text: c.name }), h('p', { class: 'muted' }, [c.job_title, c.company].filter(Boolean).join(' · ') || 'No organisation', ' · ', h('a', { href: `mailto:${c.email}`, text: c.email }), c.phone ? ` · ${c.phone}` : '')),
      h('div', { class: 'btn-row' }, c.phone ? h('a', { class: 'btn btn-quiet btn-small', href: `tel:${c.phone.replace(/[^\d+]/g, '')}` }, icon('phone'), 'Call') : null,
        c.phone ? h('a', { class: 'btn btn-quiet btn-small', href: `https://wa.me/${c.phone.replace(/\D/g, '')}`, target: '_blank', rel: 'noopener' }, icon('chat'), 'WhatsApp') : null,
        h('a', { class: 'btn btn-quiet btn-small', href: `mailto:${c.email}` }, icon('mail'), 'Email'),
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => openTaskModal({ contact_id: Number(id), name: c.name, onDone: () => renderContact(id) }) }, icon('check'), 'Task'))),
    d.duplicates?.length ? h('div', { class: 'status-line warn dupes' },
      h('span', { text: `Possibly the same person: ` }),
      ...d.duplicates.map((x) => h('span', { class: 'dupe' }, h('a', { href: `#/contacts/${x.id}`, text: `${x.name} (${x.email})` }),
        can('contacts.delete') ? h('button', { class: 'link-btn', type: 'button', onclick: async () => {
          if (!confirm(`Merge ${x.name} (${x.email}) into ${c.name}? Their submissions, tasks and notes move here and the other record is removed.`)) return
          try { await call(`/api/contacts/${id}/merge`, { method: 'POST', body: JSON.stringify({ from: x.id }) }); toast('Merged'); renderContact(id) } catch (err) { toast(err.message, true) }
        }, text: 'Merge into this' }) : null))) : null,
    list,
    h('div', { class: 'two-col' },
      h('div', { class: 'stack' },
        h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Details' })),
          editableFields([['name', 'Name'], ['company', 'Company', false, { list: 'company-list' }], ['job_title', 'Job title'], ['phone', 'Phone'], ['tags', 'Tags (comma separated)'], ['notes', 'Notes about this person', true]], c,
            async (draft) => { try { await call(`/api/contacts/${id}`, { method: 'PATCH', body: JSON.stringify(draft) }); toast('Contact saved'); renderContact(id) } catch (x) { toast(x.message, true) } })),
        candidateCard(d.submissions.filter((s) => s.form === 'cv')),
        h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: `Submissions (${d.submissions.length})` })),
          d.submissions.length ? h('ul', { class: 'todo' }, ...d.submissions.map((s) => h('li', {}, h('a', { href: `#/${s.ref}` },
            h('span', { class: `avatar sm form-${s.form}`, text: s.form === 'cv' ? 'CV' : 'C' }),
            h('span', { class: 't' }, h('b', { text: `${s.ref} · ${s.job || s.enquiry_type || s.solution || FORM_NAME[s.form]}` }), h('span', { text: `${full(s.created_at)}${s.owner ? ` · ${s.owner}` : ''}` })),
            h('span', { class: 'r' }, s.stage ? stageTag(s.stage) : statusTag(s.form, s.status))))))
            : h('p', { class: 'muted pad', text: 'Added by the team. Nothing sent through the website yet.' })),
        h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: `Tasks and interviews (${d.tasks.filter((t) => !t.done_at).length} open)` }),
          h('button', { class: 'link-btn', type: 'button', onclick: () => openTaskModal({ contact_id: Number(id), name: c.name, onDone: () => renderContact(id) }), text: '+ Add' })),
          d.tasks.length ? h('ul', { class: 'task-list pad-x' }, ...d.tasks.map((t) => taskRow(t, () => renderContact(id), { compact: true }))) : h('p', { class: 'muted pad', text: 'No tasks yet.' }))),
      h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Timeline' }), h('span', { class: 'fine', text: 'Every email, note and update' })), timelineList(d.timeline)),
    )))
}

async function renderCompanies() {
  const box = document.getElementById('content')
  const q = state.companyQ || ''
  let data
  let signups = null
  try { [data, signups] = await Promise.all([call(`/api/companies?q=${encodeURIComponent(q)}`), q ? null : call('/api/clients/signups').catch(() => null)]) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'companies') return
  fill(box, h('div', { class: 'page' },
    pageHead('Companies', 'Organisations people have written from. New ones are added automatically from the forms.',
      h('a', { class: 'btn btn-quiet', href: '#/contacts' }, icon('users'), 'Contacts'),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
        const name = prompt('Company name')
        if (!name) return
        try { const r = await call('/api/companies', { method: 'POST', body: JSON.stringify({ name }) }); location.hash = `#/companies/${r.id}` } catch (x) { toast(x.message, true) }
      }, text: '+ Add company' })),
    signups?.signups.length ? signupsPanel(signups) : null,
    h('input', { class: 'mini-search wide', type: 'search', placeholder: 'Search companies', value: q, oninput: (e) => {
      state.companyQ = e.target.value; clearTimeout(state.cT); state.cT = setTimeout(async () => { await renderCompanies(); const s = document.querySelector('.mini-search'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length) }, 250)
    } }),
    data.items.length ? h('div', { class: 'panel table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ...['Company', 'Industry', 'Location', 'People', 'Submissions', 'Last contact'].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...data.items.map((c) => h('tr', { onclick: () => { location.hash = `#/companies/${c.id}` } },
        h('td', {}, h('a', { href: `#/companies/${c.id}`, class: 'cell-main' }, h('b', { text: c.name }))),
        h('td', { text: c.industry || '–' }), h('td', { text: c.location || '–' }), h('td', { text: String(c.contacts) }),
        h('td', {}, String(c.submissions), c.open ? h('span', { class: 'tag tag-due', text: `${c.open} open` }) : null),
        h('td', { text: c.last_contact ? agoLong(c.last_contact) : '–' }))))))
      : h('div', { class: 'card empty' }, icon('briefcase'), h('span', { text: q ? 'No company matches.' : 'No companies yet.' })),
  ))
}

/**
 * Admin → Portals → Accounts: every job seeker and employer account in one list. Open one as them,
 * send a sign-in link, pause or reactivate it, or delete it. Admins only (the server checks too).
 */
async function renderPortalAccounts(r) {
  const box = document.getElementById('content')
  if (state.user?.role !== 'admin') { fill(box, emptyCard('Only admins can manage portal accounts.')); return }
  const { kind, q, status, offset } = r
  const link = (o) => { const p = new URLSearchParams(Object.entries({ kind, q, status, offset: 0, ...o }).filter(([k, v]) => v && !(k === 'kind' && v === 'applicant'))); const t = p.toString(); return `#/portal-accounts${t ? `?${t}` : ''}` }
  let d
  try { d = await call(`/api/clients/accounts?kind=${kind}&q=${encodeURIComponent(q)}&status=${status}&offset=${offset}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'portal-accounts') return
  const isClient = kind === 'client'
  const act = async (fn, msg) => { try { await fn(); toast(msg); renderPortalAccounts(r) } catch (x) { toast(x.message, true) } }
  const statusTag = (a) => a.status === 'disabled' ? h('span', { class: 'tag', text: 'Paused' })
    : isClient && !a.company_id ? h('span', { class: 'tag tag-due', text: 'Waiting for approval' })
    : h('span', { class: 'tag tag-ok', text: 'Active' })
  const row = (a) => {
    const paused = a.status === 'disabled'
    return h('tr', {},
      h('td', {}, h('div', { class: 'cell-main' }, h('span', { class: 'avatar sm', text: initials(a.name || a.email) }),
        h('span', {}, h('b', { text: a.name || a.email }), h('span', { class: 'fine block', text: [a.name ? a.email : '', a.username ? `@${a.username}` : ''].filter(Boolean).join(' · ') })))),
      isClient ? h('td', {}, a.company_id ? h('a', { href: `#/companies/${a.company_id}`, text: a.company || 'Company' }) : h('a', { href: '#/companies', class: 'fine', text: 'Not linked yet' }),
        a.company_id ? h('span', { class: 'fine block', text: [a.job_title, a.client_role === 'viewer' ? 'Viewer' : 'Manager'].filter(Boolean).join(' · ') }) : null)
        : h('td', {}, a.contact_id ? h('a', { href: `#/contacts/${a.contact_id}`, text: `${a.applications} application${a.applications === 1 ? '' : 's'}` }) : h('span', { class: 'fine', text: 'None yet' })),
      h('td', {}, statusTag(a)),
      h('td', { class: 'fine', text: a.last_seen_at ? agoLong(a.last_seen_at) : 'Never' }),
      h('td', { class: 'fine', text: agoLong(a.created_at) }),
      h('td', { class: 'r' }, h('div', { class: 'row-acts' },
        paused ? null : openAsBtn(a, 'btn btn-quiet btn-small'),
        paused ? null : h('button', { class: 'link-btn', type: 'button', text: 'Send sign-in link', title: 'Emails them a one-time code and link to sign in', onclick: () => act(() => call(`/api/clients/accounts/${a.id}/link`, { method: 'POST', body: '{}' }), `Sign-in link sent to ${a.email}`) }),
        h('button', { class: 'link-btn', type: 'button', text: paused ? 'Reactivate' : 'Pause', onclick: () => {
          if (!paused && !confirm(`Pause ${a.name || a.email}'s account? They are signed out straight away and can't sign in until you reactivate it.`)) return
          act(() => call(`/api/clients/accounts/${a.id}`, { method: 'PATCH', body: JSON.stringify({ status: paused ? 'active' : 'disabled' }) }), paused ? 'Account reactivated' : 'Account paused')
        } }),
        h('button', { class: 'link-btn danger', type: 'button', text: 'Delete', onclick: () => {
          if (!confirm(`Delete ${a.name || a.email}'s ${isClient ? 'employer' : 'job seeker'} account?\n\nThey can no longer sign in. ${isClient ? 'Their company and its vacancies stay.' : 'Their applications stay with the team.'} This can't be undone.`)) return
          act(() => call(`/api/clients/accounts/${a.id}`, { method: 'DELETE' }), 'Account deleted')
        } }))))
  }
  const c = d.counts[kind] || { total: 0, paused: 0 }
  const filters = [['', 'All'], ['active', 'Active'], ['recent', 'Signed in this month'], ...(isClient ? [['pending', 'Waiting for approval']] : []), ['disabled', 'Paused']]
  const search = h('input', { class: 'mini-search wide', type: 'search', placeholder: isClient ? 'Search by name, email or company' : 'Search by name, email or username', value: q, onkeydown: (e) => { if (e.key === 'Enter') location.hash = link({ q: e.target.value.trim() }) } })
  fill(box, h('div', { class: 'page' },
    pageHead('Portal accounts', 'Everyone who signs in to the employer portal or a job seeker account. Open an account as them to see what they see and act for them.',
      h('a', { class: 'btn btn-quiet', href: '#/settings/portals' }, icon('gear'), 'Portal settings')),
    h('div', { class: 'row-between wrap-gap' },
      h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Which portal' },
        ...[['applicant', 'Job seekers'], ['client', 'Employers']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(kind === k), onclick: () => { location.hash = link({ kind: k, status: '', q: '' }) } },
          t, h('span', { class: 'c', text: String(d.counts[k]?.total ?? 0) })))),
      h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'Show' },
        ...filters.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(status === k), onclick: () => { location.hash = link({ status: k }) } }, t)))),
    search,
    d.accounts.length ? h('div', { class: 'panel table-wrap' }, h('table', { class: 'table portal-accounts' },
      h('thead', {}, h('tr', {}, ...[isClient ? 'Person' : 'Job seeker', isClient ? 'Company' : 'Applications', 'Status', 'Last signed in', 'Joined', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...d.accounts.map(row))))
      : h('div', { class: 'card empty' }, icon('users'), h('span', { text: q || status ? 'No account matches.' : isClient ? 'No employer accounts yet.' : 'No job seeker accounts yet.' })),
    d.total > 50 ? h('div', { class: 'row-between' },
      h('span', { class: 'fine', text: `${offset + 1}–${Math.min(offset + 50, d.total)} of ${d.total}` }),
      h('div', { class: 'btn-row' },
        offset > 0 ? h('a', { class: 'btn btn-quiet btn-small', href: link({ offset: Math.max(0, offset - 50) }), text: 'Previous' }) : null,
        offset + 50 < d.total ? h('a', { class: 'btn btn-quiet btn-small', href: link({ offset: offset + 50 }), text: 'Next' }) : null))
      : h('p', { class: 'fine', text: `${d.total} account${d.total === 1 ? '' : 's'}${c.paused ? ` · ${c.paused} paused in all` : ''}.` }),
  ))
  if (q) { search.focus(); search.setSelectionRange(q.length, q.length) }
}

/**
 * The pages of one portal side, each with a switch and a name. catalogue: [[key, default name, always on]].
 * set: { hidden, labels }, changed in place; onChange runs after each change.
 */
function portalPageEditor(catalogue, set, onChange = () => {}) {
  return h('div', { class: 'pp-list' }, ...catalogue.map(([key, name, always]) => {
    const on = !set.hidden.includes(key)
    const input = h('input', { type: 'text', maxlength: 40, value: set.labels[key] || '', placeholder: name, 'aria-label': `Name of ${name}`, oninput: (e) => {
      const v = e.target.value.trim()
      if (v && v !== name) set.labels[key] = v; else delete set.labels[key]
      onChange()
    } })
    const sw = h('input', { type: 'checkbox', role: 'switch', checked: on || always ? true : null, disabled: always ? true : null, 'aria-label': `Show ${name}`, onchange: (e) => {
      set.hidden = e.target.checked ? set.hidden.filter((k) => k !== key) : [...set.hidden, key]
      row.classList.toggle('off', !e.target.checked)
      onChange()
    } })
    const row = h('div', { class: `pp-row${on || always ? '' : ' off'}` },
      h('span', { class: 'pp-name' }, h('b', { text: name }), always ? h('span', { class: 'fine', text: 'Always shown' }) : null),
      input, sw)
    return row
  }))
}

// ---------- Settings → Portals (admins) ----------
// The settings employers and job seekers have under Settings in their own portal, managed here for
// any of them: a company's logo, details, hiring inbox and report emails; each employer person's
// email choices; job seekers' job alerts; and the portal pages. Passwords, photos and display
// choices stay with each person (use Open as them to help with those).

/** What an employer can be emailed about, as their portal names it. */
const PORTAL_EVENTS = {
  application: ['New applications', 'Each time someone applies for one of their vacancies (if they see every applicant).'],
  shared: ['Candidates we share', 'When the team shortlists a candidate for them.'],
  reply: ['Candidates’ replies', 'When a candidate answers an email about the job.'],
  booking: ['Interview bookings', 'When a candidate picks one of the interview times offered.'],
}

function renderPortalSettings(box, id) {
  if (id === 'pages') return renderPortalPages(box)
  if (id === 'seekers') return renderSeekerSettings(box)
  if (id === 'features') return renderEmployerFeatures(box, 'messaging')
  if (id === 'employer-ai') return renderEmployerFeatures(box, 'ai')
  if (id === 'phone') return renderEmployerFeatures(box, 'phone')
  return renderEmployerSettings(box, id === 'employer-people')
}

/** A choice of company, remembered between the two employer tabs. */
async function portalCompanyPicker(onPick) {
  state.portalCos ||= (await call('/api/clients/portal-companies')).companies
  const list = state.portalCos
  if (state.portalCo && !list.some((c) => c.id === state.portalCo)) state.portalCo = null
  state.portalCo ||= (list.find((c) => c.people) || list[0])?.id || null
  const sel = h('select', { 'aria-label': 'Company', onchange: (e) => { state.portalCo = Number(e.target.value); onPick() } },
    ...list.map((c) => h('option', { value: c.id, selected: c.id === state.portalCo ? true : null, text: `${c.name}${c.people ? ` · ${c.people} ${c.people === 1 ? 'person' : 'people'}` : ' · no one yet'}` })))
  return list.length ? fieldBox('Company', sel, 'Companies with employer portal access or anyone signed up for one.') : null
}

/** A small panel with a heading and a body, the same look as the rest of Settings. */
const setPanel = (title, note, ...body) => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: title }), note || null), ...body)

async function renderEmployerSettings(box, peopleTab) {
  const redraw = () => renderEmployerSettings(box, peopleTab)
  let picker
  try { picker = await portalCompanyPicker(redraw) } catch (e) { fill(box, emptyCard(e.message)); return }
  if (!picker) { fill(box, emptyCard('No company has the employer portal yet. Give one access on its company page (Companies → company → Client portal).')); return }
  fill(box, picker, h('p', { class: 'muted', text: 'Loading…' }))
  let d
  try { d = await call(`/api/clients/company/${state.portalCo}/settings`) } catch (e) { fill(box, picker, emptyCard(e.message)); return }
  const co = d.company
  const active = d.people.filter((p) => p.status === 'active')
  const head = h('div', { class: 'row-between wrap-gap' }, picker,
    h('div', { class: 'btn-row' },
      h('a', { class: 'btn btn-quiet btn-small', href: `#/companies/${co.id}` }, icon('building'), 'Company page'),
      active[0] ? openAsBtn(active.find((p) => p.client_role !== 'viewer') || active[0], 'btn btn-quiet btn-small') : null))
  const put = async (body, msg) => {
    const r = await call(`/api/clients/company/${co.id}/settings`, { method: 'PUT', body: JSON.stringify(body) })
    toast(msg); return r
  }
  if (peopleTab) { fill(box, head, ...employerPeople(d, redraw)); return }

  const cs = d.settings
  // Logo
  const logoImg = co.logo ? h('img', { class: 'ps-logo', src: `/api/clients/company/${co.id}/logo?v=${encodeURIComponent(co.logo)}`, alt: `${co.name} logo` })
    : h('span', { class: 'ps-logo none', text: initials(co.name) })
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return
    try { await put({ logo: await logoDataUrl(f, 400) }, 'Logo saved'); redraw() } catch (x) { toast(x.message, true) }
  } })
  const logo = setPanel('Logo', null, h('div', { class: 'pad ps-logo-row' }, logoImg,
    h('div', { class: 'stack-sm' }, h('p', { class: 'fine', text: 'Shown at the top of their portal. JPG, PNG or WebP.' }),
      h('div', { class: 'btn-row' }, file,
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => file.click() }, co.logo ? 'Change' : 'Upload'),
        co.logo ? h('button', { class: 'link-btn danger', type: 'button', text: 'Remove', onclick: async () => { if (!confirm(`Remove ${co.name}'s logo?`)) return; try { await put({ logo: '' }, 'Logo removed'); redraw() } catch (x) { toast(x.message, true) } } }) : null))))

  // Company details
  const website = h('input', { value: cs.website, maxlength: 200, placeholder: 'company.com' })
  const about = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'A few lines candidates and the team can read about them.' }, cs.about)
  const signature = h('textarea', { rows: 3, maxlength: 500, placeholder: '{name}\nHiring team, Their Company Ltd' }, cs.signature)
  const saveDetails = h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Save details', onclick: async (e) => {
    e.target.disabled = true
    try { await put({ website: website.value, about: about.value, signature: signature.value }, 'Company details saved') } catch (x) { toast(x.message, true) }
    e.target.disabled = false
  } })
  const details = setPanel('Company details', null, h('div', { class: 'pad grid-form' },
    fieldBox('Company name', h('input', { value: co.name, disabled: true }), 'Change it on the company page.'),
    fieldBox('Website', website),
    h('div', { class: 'span-2' }, fieldBox('About the company', about)),
    h('div', { class: 'span-2' }, fieldBox('Email signature', signature, '{name} becomes the sender’s name. Used on messages their people send to candidates.')),
    h('div', { class: 'span-2' }, saveDetails)))

  // Hiring inbox
  const inbox = h('input', { type: 'email', value: cs.inbox, maxlength: 254, placeholder: 'hr@theircompany.com' })
  const events = { ...cs.inboxEvents }
  const saveInbox = h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Save hiring inbox', onclick: async (e) => {
    if (inbox.value && !inbox.checkValidity()) { inbox.reportValidity(); return }
    e.target.disabled = true
    try { await put({ inbox: inbox.value.trim(), inboxEvents: events }, inbox.value.trim() ? 'Hiring inbox saved' : 'Hiring inbox removed') } catch (x) { toast(x.message, true) }
    e.target.disabled = false
  } })
  const hiring = setPanel('Hiring inbox', null, h('div', { class: 'pad stack' },
    h('p', { class: 'fine', text: 'A shared address that hears about their candidates as well as each person’s own email. Leave it empty if they don’t have one.' }),
    fieldBox('Address', inbox),
    ...d.events.map((k) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: events[k] ? true : null, onchange: (e) => { events[k] = e.target.checked } }),
      h('span', {}, h('b', { text: PORTAL_EVENTS[k]?.[0] || k }), h('span', { class: 'fine', text: ` · ${PORTAL_EVENTS[k]?.[1] || ''}` })))),
    h('div', {}, saveInbox)))

  // Hiring reports
  const reports = setPanel('Hiring reports by email', co.reports ? null : h('span', { class: 'tag', text: `Not in the ${co.plan} plan` }),
    h('div', { class: 'pad stack' },
      co.reports ? null : h('p', { class: 'fine', text: 'You can set them up, but they are only sent once the company’s plan includes hiring reports (Admin → Portals → Employer plans, or the company page).' }),
      reportSchedule({
        value: cs.reports, editable: true, csv: true, btn: { primary: 'btn btn-primary', quiet: 'btn btn-quiet', small: 'btn-small' }, toast: (t, bad) => toast(t, bad),
        contents: 'Their pipeline, new applications, live vacancies and the interviews coming up. Anyone: their team, their hiring inbox, or a director.',
        save: async (r) => { await call(`/api/clients/company/${co.id}/settings`, { method: 'PUT', body: JSON.stringify({ reports: r }) }) },
      })))

  // Pages in their portal
  const pages = setPanel('Pages in their portal', null, h('div', { class: 'pad client-portal ps-pages' }, companyPagesSection(co.id, co)))

  fill(box, head, h('p', { class: 'fine', text: `The same settings ${co.name}’s hiring managers see under Settings → Company in their portal. Changes apply straight away and are logged under your name.` }),
    logo, details, hiring, reports, pages)
}

/** Settings → Portals → Employer people: each person at the company, their role and what they're emailed about. */
function employerPeople(d, redraw) {
  if (!d.people.length) return [emptyCard('No one from this company has an employer portal account yet. Invite people from the company page (Client portal → People).')]
  return d.people.map((p) => {
    const m = { ...p.mail, notify: { ...p.mail.notify } }
    const to = h('input', { type: 'email', value: m.to, maxlength: 254, placeholder: p.email, 'aria-label': `Where ${p.name || p.email}'s emails go` })
    const save = h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Save', onclick: async (e) => {
      if (to.value && !to.checkValidity()) { to.reportValidity(); return }
      e.target.disabled = true
      try { await call(`/api/clients/accounts/${p.id}/settings`, { method: 'PUT', body: JSON.stringify({ mail: { ...m, to: to.value.trim() } }) }); toast(`Saved for ${p.name || p.email}`) } catch (x) { toast(x.message, true) }
      e.target.disabled = false
    } })
    const paused = p.status !== 'active'
    return setPanel(p.name || p.email, h('span', { class: 'btn-row' },
      h('span', { class: `tag ${paused ? '' : 'tag-ok'}`, text: paused ? 'Paused' : p.client_role === 'viewer' ? 'Viewer' : 'Hiring manager' }),
      paused ? null : openAsBtn(p, 'btn btn-quiet btn-small')),
    h('div', { class: 'pad stack' },
      h('p', { class: 'fine', text: `${p.email} · ${p.last_seen_at ? `last signed in ${agoLong(p.last_seen_at)}` : 'never signed in'}` }),
      fieldBox('Send their emails to', to, `Empty: their sign-in address, ${p.email}.`),
      h('div', { class: 'stack-sm' }, h('b', { text: 'What to email them about' }),
        ...Object.keys(m.notify).map((k) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: m.notify[k] ? true : null, onchange: (e) => { m.notify[k] = e.target.checked } }),
          h('span', {}, h('b', { text: PORTAL_EVENTS[k]?.[0] || k }), h('span', { class: 'fine', text: ` · ${PORTAL_EVENTS[k]?.[1] || ''}` })))),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: m.copyMe ? true : null, onchange: (e) => { m.copyMe = e.target.checked } }),
          h('span', {}, h('b', { text: 'A copy of each message they send' }), h('span', { class: 'fine', text: ' · to candidates, from the portal' })))),
      h('div', {}, save)))
  })
}

/** Settings → Portals → Job seekers: find someone, then their job alerts. */
async function renderSeekerSettings(box) {
  const results = h('div', { class: 'stack' })
  const detail = h('div', { class: 'stack' })
  const search = h('input', { class: 'mini-search wide', type: 'search', placeholder: 'Search job seekers by name, email or username, then press Enter', value: state.seekerQ || '' })
  const find = async () => {
    state.seekerQ = search.value.trim()
    fill(results, h('p', { class: 'muted', text: 'Searching…' }))
    let d
    try { d = await call(`/api/clients/accounts?kind=applicant&q=${encodeURIComponent(state.seekerQ)}`) } catch (e) { fill(results, emptyCard(e.message)); return }
    if (!d.accounts.length) { fill(results, emptyCard(state.seekerQ ? 'No job seeker matches.' : 'No job seeker accounts yet.')); return }
    fill(results, h('div', { class: 'panel table-wrap' }, h('table', { class: 'table portal-accounts' },
      h('thead', {}, h('tr', {}, ...['Job seeker', 'Status', 'Last signed in', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...d.accounts.map((a) => h('tr', {},
        h('td', {}, h('b', { text: a.name || a.email }), a.name ? h('span', { class: 'fine block', text: a.email }) : null),
        h('td', {}, h('span', { class: `tag ${a.status === 'active' ? 'tag-ok' : ''}`, text: a.status === 'active' ? 'Active' : 'Paused' })),
        h('td', { class: 'fine', text: a.last_seen_at ? agoLong(a.last_seen_at) : 'Never' }),
        h('td', { class: 'r' }, h('button', { class: 'btn btn-quiet btn-small', type: 'button', text: 'Settings', onclick: () => seekerDetail(detail, a) }))))))),
    d.total > d.accounts.length ? h('p', { class: 'fine', text: `Showing ${d.accounts.length} of ${d.total}. Search to narrow it down.` }) : null)
  }
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') find() })
  fill(box, h('p', { class: 'fine', text: 'Job seekers choose their own photo, display and password. From here you can change their job alerts, and open their account as them for anything else. Pausing and deleting accounts is under Admin → Portals → Accounts.' }),
    search, detail, results)
  find()
}

async function seekerDetail(box, a) {
  fill(box, h('p', { class: 'muted', text: 'Loading…' }))
  let d
  try { d = await call(`/api/clients/accounts/${a.id}/settings`) } catch (e) { fill(box, emptyCard(e.message)); return }
  const al = { ...d.alerts, fields: [...d.alerts.fields] }
  const words = h('input', { value: al.words, maxlength: 200, placeholder: 'e.g. remote, Nairobi, accountant' })
  const save = h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Save job alerts', onclick: async (e) => {
    e.target.disabled = true
    try { await call(`/api/clients/accounts/${a.id}/settings`, { method: 'PUT', body: JSON.stringify({ alerts: { ...al, words: words.value } }) }); toast(`Job alerts saved for ${a.name || a.email}`) } catch (x) { toast(x.message, true) }
    e.target.disabled = false
  } })
  fill(box, setPanel(a.name || a.email, h('span', { class: 'btn-row' },
    a.status === 'active' ? openAsBtn(a, 'btn btn-quiet btn-small') : null,
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => fill(box) }, icon('x'))),
  h('div', { class: 'pad stack' },
    h('p', { class: 'fine', text: `${a.email} · application updates are always emailed; job alerts are at most once a day.` }),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: al.on ? true : null, onchange: (e) => { al.on = e.target.checked } }),
      h('span', {}, h('b', { text: 'Job alerts' }), h('span', { class: 'fine', text: ' · new vacancies that match, by email' }))),
    d.fields.length ? h('div', { class: 'stack-sm' }, h('b', { text: 'Fields' }), h('div', { class: 'chips-row' },
      ...d.fields.map((f) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: al.fields.includes(f) ? true : null, onchange: (e) => { al.fields = e.target.checked ? [...al.fields, f] : al.fields.filter((x) => x !== f) } }), f))),
      h('span', { class: 'fine', text: 'None chosen: every field.' })) : null,
    fieldBox('Words to look for', words),
    h('div', {}, save))))
  box.scrollIntoView({ block: 'nearest' })
}

/** A logo file as a data URL no wider or taller than max pixels (read without blob links, which the page's rules block). */
function logoDataUrl(file, max) {
  return new Promise((done, fail) => {
    const r = new FileReader()
    r.onerror = () => fail(new Error('That file couldn’t be read.'))
    r.onload = () => {
      const img = new Image()
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
        done(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/webp', 0.9))
      }
      img.onerror = () => fail(new Error('That file isn’t a picture we can read. Use JPG, PNG or WebP.'))
      img.src = r.result
    }
    r.readAsDataURL(file)
  })
}

/**
 * Settings → Portals → AI & messaging (admins): what employers may use in their portal — the AI
 * assistant and how far it may go, messages to candidates, WhatsApp and SMS alerts, quiet hours,
 * the daily summary and the previews — and the WhatsApp / SMS connection. Employers make their own
 * choices inside these limits; their company details and personal settings stay theirs.
 */
async function renderEmployerFeatures(box, part = 'messaging') {
  let d
  try { d = await call('/api/clients/employer-features') } catch (e) { fill(box, emptyCard(e.message)); return }
  const pol = structuredClone(d.policy)
  const saved = JSON.stringify(d.policy)
  const save = h('button', { class: 'btn btn-primary', type: 'button', text: 'Save changes', disabled: true })
  const touch = () => { save.disabled = JSON.stringify(pol) === saved }
  save.addEventListener('click', async () => {
    save.disabled = true
    try { await call('/api/clients/employer-features', { method: 'PUT', body: JSON.stringify({ policy: pol }) }); toast('Saved. Employers see it the next time their portal loads.'); renderEmployerFeatures(box, part) }
    catch (x) { toast(x.message, true); save.disabled = false }
  })
  const check = (obj, k, title, text, after) => h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: obj[k] ? true : null, onchange: (e) => { obj[k] = e.target.checked; touch(); after?.() } }),
    h('span', {}, h('b', { text: title }), text ? h('span', { class: 'fine', text: ` · ${text}` }) : null))
  const pickSel = (obj, k, opts, label) => h('select', { 'aria-label': label, onchange: (e) => { obj[k] = /^\d+$/.test(e.target.value) ? Number(e.target.value) : e.target.value; touch() } },
    ...opts.map(([v, t]) => h('option', { value: v, text: t, selected: String(obj[k]) === String(v) ? true : null })))
  const hours = [...Array(24)].map((_, i) => { const t = `${String(i).padStart(2, '0')}:00`; return [t, t] })
  const MODES = [['off', 'Off'], ['suggest', 'Suggest only'], ['approve', 'Act with their OK'], ['auto', 'Act on its own']]
  const TASKS = [['screen', 'Screen new applicants'], ['reply', 'Draft replies to candidates'], ['schedule', 'Arrange interviews'], ['chase', 'Follow up'], ['brief', 'Weekly hiring brief']]
  const EVENTS = [['shared', 'A candidate shared with them'], ['booking', 'An interview booked'], ['reply', 'A candidate’s reply'], ['offer', 'An offer accepted or declined']]

  // ---- AI ----
  const aiBody = h('div', { class: 'stack' })
  const drawAi = () => fill(aiBody,
    check(pol.ai, 'readAdverts', 'Read job adverts', 'When posting a vacancy, AI fills the form from a pasted advert, Word file or PDF. Works today.'),
    h('div', { class: 'stack-sm' }, h('b', { text: 'The assistant: how far each task may go' }),
      h('p', { class: 'fine', text: 'Employers choose for themselves, up to this. “Off” hides the task from them. (The assistant is a preview in their portal for now; these limits apply when it goes live.)' }),
      h('div', { class: 'ps-grid' }, ...TASKS.map(([k, t]) => fieldBox(t, pickSel(pol.ai.tasks, k, MODES, t))))),
    check(pol.ai, 'approveEmails', 'Always ask before emailing candidates', 'Employers can’t switch this off.'),
    h('div', { class: 'ps-grid' },
      fieldBox('Most AI actions a day, per company', pickSel(pol.ai, 'dailyLimit', d.limits.map((n) => [n, String(n)]), 'Daily limit')),
      fieldBox('Tone of messages', pickSel(pol.ai, 'tone', [['warm', 'Warm'], ['formal', 'Formal'], ['brief', 'Brief']], 'Tone'))),
    check(pol.ai, 'ownTone', 'Employers can choose their own tone', ''),
    h('p', { class: 'fine' }, d.aiKey ? 'Uses the Claude connection under ' : 'No Claude key yet: AI uses the built-in reader. Connect one under ', h('a', { href: '#/settings/ai/ai', text: 'Team assistant' }), '.'))
  drawAi()
  const ai = panel2('AI for employers', check(pol.ai, 'on', 'On', '', () => { aiBody.hidden = !pol.ai.on }), aiBody)
  aiBody.hidden = !pol.ai.on

  // ---- Messages and alerts ----
  const phoneBody = h('div', { class: 'stack' },
    h('div', { class: 'chips-row' }, check(pol.phone, 'whatsapp', 'WhatsApp', ''), check(pol.phone, 'sms', 'SMS', '')),
    h('div', { class: 'stack-sm' }, h('b', { text: 'What they can be alerted about' }), ...EVENTS.map(([k, t]) => check(pol.phone.events, k, t, ''))),
    h('p', { class: 'fine', text: 'Short alerts only, never candidates’ personal details. Each employer adds their own number and picks from what you allow.' }))
  phoneBody.hidden = !pol.phone.on
  const quietBody = h('div', { class: 'ps-grid' },
    fieldBox('From', pickSel(pol.quiet, 'from', hours, 'From')), fieldBox('Until', pickSel(pol.quiet, 'to', hours, 'Until')),
    check(pol.quiet, 'weekends', 'Weekends too', ''))
  const messages = panel2('Messages and alerts', null, h('div', { class: 'stack' },
    check(pol.messages, 'on', 'Employers can message candidates', 'From a candidate’s page; sent from your address with their name. Their plan must include messaging too.'),
    check(pol.phone, 'on', 'WhatsApp and SMS alerts to employers', '', () => { phoneBody.hidden = !pol.phone.on }), phoneBody,
    check(pol.summary, 'on', 'Daily summary email', 'One email with everything new, instead of one per thing.'),
    h('div', { class: 'ps-grid' },
      fieldBox('Summary: default for new employers', pickSel(pol.summary, 'freq', [['instant', 'Each alert as it happens'], ['daily', 'Once a day'], ['weekly', 'Once a week']], 'Default')),
      fieldBox('Sent at (Nairobi time)', pickSel(pol.summary, 'at', hours.slice(5, 20), 'Time'))),
    check(pol.quiet, 'on', 'Quiet hours by default', 'No alerts at night; they wait until the morning.'), quietBody,
    check(pol.quiet, 'ownHours', 'Employers can set their own quiet hours', '')))

  // ---- Previews ----
  const previews = panel2('Sections still being built', null, h('div', { class: 'stack' },
    h('p', { class: 'fine', text: 'Employers can look around these previews in their Settings. Switch one off to hide it from every employer.' }),
    check(pol.previews, 'careers', 'Careers page for their website', ''), check(pol.previews, 'scorecards', 'Scorecards', ''),
    check(pol.previews, 'offers', 'Offer letters', ''), check(pol.previews, 'integrations', 'Integrations (Gmail, Outlook, HR systems, API)', '')))

  // One rule set, shown in three places: AI assistant → For employers, Portals → Messaging & alerts,
  // and Email & phone → WhatsApp & SMS (the connection, which has its own saves).
  if (part === 'phone') { fill(box, phoneConnectionPanel(d.phone)); return }
  fill(box,
    h('div', { class: 'row-between' }, h('p', { class: 'fine', text: part === 'ai'
      ? 'What employers can do with AI in their portal, and how far. Each employer chooses within these limits.'
      : 'What every employer can use in their portal. Each company’s plan still decides its tools; each employer keeps their own details and choices within these limits. The WhatsApp and SMS connection is under Email & phone.' }), save),
    ...(part === 'ai' ? [ai] : [messages, previews]))
}

/** A settings panel with a heading, an optional control on the right, and a padded body. */
const panel2 = (title, right, body) => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: title }), right), h('div', { class: 'pad' }, body))

/** WhatsApp and SMS: connect a sending service, and send a test. Keys are never shown again. */
function phoneConnectionPanel(st) {
  const box = h('div', { class: 'stack' })
  const draw = (st) => {
    const status = (c, name) => c.ready ? h('p', { class: 'status-line ok', text: `${name} connected by ${c.by} ${agoLong(c.at)}.` }) : h('p', { class: 'status-line', text: `${name} isn’t connected.` })
    const remove = (ch, name) => h('button', { class: 'link-btn danger', type: 'button', text: 'Disconnect', onclick: async () => {
      if (!confirm(`Disconnect ${name}? No ${name} alerts can be sent until it's connected again.`)) return
      try { draw(await call(`/api/clients/phone/${ch}`, { method: 'DELETE' })); toast(`${name} disconnected`) } catch (x) { toast(x.message, true) }
    } })
    // WhatsApp
    const waId = h('input', { value: st.whatsapp.phoneId || '', placeholder: 'e.g. 109876543210987', inputmode: 'numeric' })
    const waTok = h('input', { type: 'password', autocomplete: 'off', placeholder: st.whatsapp.ready ? 'Saved. Leave empty to keep it.' : 'EAAG…' })
    // SMS
    let provider = st.sms.provider || 'africastalking'
    const smsUser = h('input', { value: st.sms.user || '', placeholder: 'sandbox' })
    const smsKey = h('input', { type: 'password', autocomplete: 'off', placeholder: st.sms.ready ? 'Saved. Leave empty to keep it.' : '' })
    const smsFrom = h('input', { value: st.sms.from || '', placeholder: 'Optional sender ID, e.g. AVENYRA' })
    const userLbl = h('span', {}), keyLbl = h('span', {}), fromLbl = h('span', {})
    const label = () => {
      userLbl.textContent = provider === 'twilio' ? 'Account SID' : 'Username'
      keyLbl.textContent = provider === 'twilio' ? 'Auth token' : 'API key'
      fromLbl.textContent = provider === 'twilio' ? 'From number' : 'Sender ID (optional)'
      smsFrom.placeholder = provider === 'twilio' ? '+1 555 …' : 'e.g. AVENYRA'
      smsUser.placeholder = provider === 'twilio' ? 'AC…' : 'sandbox'
    }
    label()
    const testTo = h('input', { type: 'tel', placeholder: '+254 7…', 'aria-label': 'Send a test to' })
    const result = h('p', { class: 'fine', 'aria-live': 'polite' })
    const test = (channel) => async (e) => {
      e.currentTarget.disabled = true; result.textContent = 'Sending…'
      try { result.textContent = (await call('/api/clients/phone/test', { method: 'POST', body: JSON.stringify({ channel, to: testTo.value }) })).message } catch (x) { result.textContent = x.message }
      e.currentTarget.disabled = false
    }
    const lf = (lbl, el) => h('label', { class: 'field' }, lbl, el)
    fill(box,
      h('h4', { text: 'WhatsApp (WhatsApp Business Cloud API)' }), status(st.whatsapp, 'WhatsApp'),
      h('div', { class: 'ps-grid' }, fieldBox('Phone number ID', waId, 'In Meta for Developers → WhatsApp → API setup.'), fieldBox('Access token', waTok, 'A permanent token from a system user is best.')),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Save WhatsApp', onclick: async () => {
          try { draw(await call('/api/clients/phone/whatsapp', { method: 'PUT', body: JSON.stringify({ phoneId: waId.value.trim(), secret: waTok.value.trim() }) })); toast('WhatsApp saved. Send a test to check it.') } catch (x) { toast(x.message, true) }
        } }), st.whatsapp.ready ? remove('whatsapp', 'WhatsApp') : null),
      h('h4', { text: 'SMS' }), status(st.sms, 'SMS'),
      h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'SMS service' }, ...[['africastalking', 'Africa’s Talking'], ['twilio', 'Twilio']].map(([k, t]) =>
        h('button', { type: 'button', 'aria-pressed': String(provider === k), onclick: (e) => { provider = k; e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); label() } }, t))),
      h('div', { class: 'ps-grid' }, lf(userLbl, smsUser), lf(keyLbl, smsKey), lf(fromLbl, smsFrom)),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Save SMS', onclick: async () => {
          try { draw(await call('/api/clients/phone/sms', { method: 'PUT', body: JSON.stringify({ provider, user: smsUser.value.trim(), secret: smsKey.value.trim(), from: smsFrom.value.trim() }) })); toast('SMS saved. Send a test to check it.') } catch (x) { toast(x.message, true) }
        } }), st.sms.ready ? remove('sms', 'SMS') : null),
      st.whatsapp.ready || st.sms.ready ? h('div', { class: 'stack-sm' }, h('h4', { text: 'Send a test' }),
        h('div', { class: 'btn-row' }, testTo,
          st.whatsapp.ready ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', text: 'Test WhatsApp', onclick: test('whatsapp') }) : null,
          st.sms.ready ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', text: 'Test SMS', onclick: test('sms') }) : null), result) : null,
      h('p', { class: 'fine', text: 'Keys are stored encrypted and never shown again. Messages are billed by the provider to your account.' }))
  }
  draw(st)
  return panel2('WhatsApp and SMS connection', null, box)
}

/** Admin → Portals → Portal pages: which pages employers and job seekers see, and what they're called. */
async function renderPortalPages(target = null) {
  const box = target || document.getElementById('content')
  if (state.user?.role !== 'admin') { fill(box, emptyCard('Only admins can change the portal pages.')); return }
  let d
  try { d = await call('/api/clients/portal-pages') } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (!target && state.page !== 'portal-pages') return
  const draft = structuredClone(d.portalPages)
  const save = h('button', { class: 'btn btn-primary', type: 'button', text: 'Save changes', disabled: true })
  const dirty = () => JSON.stringify(draft) !== JSON.stringify(d.portalPages)
  const touch = () => { save.disabled = !dirty() }
  if (!target) state.leaveGuard = () => !dirty() || confirm('Leave without saving your changes to the portal pages?')
  save.addEventListener('click', async () => {
    save.disabled = true
    try { await call('/api/clients/portal-pages', { method: 'PUT', body: JSON.stringify({ portalPages: draft }) }); toast('Portal pages saved. People see them the next time a page loads.'); state.leaveGuard = null; renderPortalPages(target) }
    catch (x) { toast(x.message, true); save.disabled = false }
  })
  const side = (k, title, text) => h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: title })),
    h('div', { class: 'pad stack' }, h('p', { class: 'fine', text }), portalPageEditor(d.catalogue[k], draft[k], touch)))
  fill(box, h('div', { class: target ? 'stack' : 'page' },
    target ? h('div', { class: 'row-between' }, h('p', { class: 'fine', text: 'Which pages employers and job seekers see in their menu, and what they’re called. Pages switched off lead back to the overview.' }), save)
      : pageHead('Portal pages', 'Choose which pages employers and job seekers see in their menu, and rename them. Pages switched off lead back to the overview.',
        h('a', { class: 'btn btn-quiet', href: '#/portal-accounts' }, icon('users'), 'Portal accounts'), save),
    h('div', { class: 'pp-grid' },
      side('client', 'Employer portal', 'For every employer, unless their company has its own choice (Employer settings → Pages in their portal). What a company can use also depends on its plan.'),
      side('applicant', 'Job seeker accounts', 'For everyone with a job seeker account.')),
    h('section', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('h3', { text: 'Companies with their own pages' })),
      d.companies.length ? h('ul', { class: 'pp-cos' }, ...d.companies.map((c) => h('li', {},
        h('a', { href: '#/settings/portals/employer', onclick: () => { state.portalCo = c.id }, text: c.name }),
        h('span', { class: 'fine', text: [c.hidden.length ? `${c.hidden.length} page${c.hidden.length === 1 ? '' : 's'} off` : 'All pages on', Object.keys(c.labels).length ? `${Object.keys(c.labels).length} renamed` : ''].filter(Boolean).join(' · ') }))))
        : h('p', { class: 'pad fine', text: 'None. Every employer sees the pages above. To give one company its own, choose it under Employer settings → Pages in their portal.' })),
  ))
}

/** Settings → Demo accounts (admins only): switch the two test sign-ins on and off. */
/** Admin → Employer plans: names, prices, places and tools of each subscription. */
async function renderPlans() {
  const box = document.getElementById('content')
  if (state.user?.role !== 'admin') { fill(box, emptyCard('Only admins can change employer plans.')); return }
  let d
  try { d = await call('/api/clients/plans') } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'plans') return
  const plans = d.plans.map((p) => ({ ...p, features: { ...p.features } }))
  const feats = Object.entries(d.featureNames)
  const count = (k) => d.counts.find((c) => c.plan === k)?.n ?? 0
  const draw = () => {
    const table = h('table', { class: 'utable plans-table' },
      h('thead', {}, h('tr', {}, h('th', { text: '' }), ...plans.map((p, i) => h('th', { class: 'c' },
        h('input', { type: 'text', value: p.name, maxlength: 40, 'aria-label': 'Plan name', oninput: (e) => { p.name = e.target.value } }),
        h('span', { class: 'fine', text: i === 0 ? 'Free fallback' : `${count(p.key)} compan${count(p.key) === 1 ? 'y' : 'ies'}` }),
        i > 0 && !count(p.key) ? h('button', { class: 'link-btn danger', type: 'button', text: 'Remove', onclick: () => { plans.splice(i, 1); draw() } }) : null)))),
      h('tbody', {},
        h('tr', {}, h('td', { text: 'Price (shown to staff)' }), ...plans.map((p) => h('td', { class: 'c' }, h('input', { type: 'text', value: p.price, maxlength: 60, placeholder: 'e.g. KES 15,000 / month', oninput: (e) => { p.price = e.target.value } })))),
        h('tr', {}, h('td', { text: 'People (places)' }), ...plans.map((p) => h('td', { class: 'c' }, h('input', { type: 'number', min: 1, max: 999, value: p.seats, oninput: (e) => { p.seats = Number(e.target.value) || 1 } })))),
        ...feats.map(([k, label]) => h('tr', {}, h('td', { text: label }), ...plans.map((p) => h('td', { class: 'c' },
          h('input', { type: 'checkbox', checked: !!p.features[k], 'aria-label': `${p.name}: ${label}`, onchange: (e) => { p.features[k] = e.target.checked } })))))))
    const save = h('button', { class: 'btn btn-primary', type: 'button', text: 'Save plans' })
    save.addEventListener('click', async () => {
      save.disabled = true
      try { await call('/api/clients/plans', { method: 'PUT', body: JSON.stringify({ plans }) }); toast('Plans saved'); renderPlans() } catch (x) { toast(x.message, true); save.disabled = false }
    })
    fill(box, h('div', { class: 'page' },
      h('a', { class: 'back-link', href: '#/settings' }, icon('back'), 'Settings'),
      pageHead('Employer plans', 'What each employer subscription includes in the client portal. Choose a company’s plan, and when it’s paid until, on the company page (Companies → company → Client portal). When the paid period ends, the company falls back to the first plan.'),
      h('section', { class: 'panel' }, h('div', { class: 'table-wrap flat' }, table),
        h('div', { class: 'pad chips-row' }, save, h('button', { class: 'btn btn-quiet', type: 'button', text: 'Add a plan', onclick: () => { plans.push({ key: '', name: `Plan ${plans.length + 1}`, price: '', seats: 5, features: { ...plans[plans.length - 1].features } }); draw() } })),
        h('p', { class: 'fine pad', text: 'Staff can still switch single tools on or off for one company. “See every applicant” also needs the team to choose it on the company page.' }))))
  }
  draw()
}

async function renderDemo(shown = null) {
  const box = document.getElementById('content')
  if (state.user?.role !== 'admin') { fill(box, emptyCard('Only admins can manage the demo accounts.')); return }
  let d
  try { d = await call('/api/demo') } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'demo') return
  const act = async (kind, body, msg) => {
    try { const r = await call(`/api/demo/${kind}`, { method: 'POST', body: JSON.stringify(body) }); toast(msg); renderDemo(r.password ? { kind, ...r } : null) } catch (x) { toast(x.message, true) }
  }
  const copyBtn = (text, what) => h('button', { class: 'btn btn-small', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(text); toast(`${what} copied`) } catch { prompt(`Copy the ${what.toLowerCase()}:`, text) } }, text: 'Copy' })
  const card = (a) => {
    const on = a.status === 'active'
    const label = a.kind === 'client' ? 'Employer (client portal)' : 'Applicant (applicant account)'
    const page = `${d.portal}/${a.kind === 'client' ? 'client' : 'account'}`
    const fresh = shown?.kind === a.kind ? shown : null
    return h('section', { class: 'panel demo-card' },
      h('div', { class: 'panel-h' }, h('h3', { text: label }), h('span', { class: `tag ${on ? 'tag-ok' : ''}`, text: on ? 'On' : 'Off' })),
      h('div', { class: 'pad stack' },
        h('dl', { class: 'demo-dl' },
          h('dt', { text: 'Sign in at' }), h('dd', {}, h('a', { href: page, target: '_blank', rel: 'noopener', text: page })),
          h('dt', { text: 'Username' }), h('dd', {}, h('code', { text: a.username }), ' ', copyBtn(a.username, 'Username')),
          h('dt', { text: 'Password' }), h('dd', {}, fresh ? [h('code', { class: 'demo-pw', text: fresh.password }), ' ', copyBtn(fresh.password, 'Password')]
            : h('span', { class: 'fine', text: on ? `Set ${agoLong(a.password_set_at)}. It is shown only once: make a new one if you need it again.` : 'Made when you switch the account on.' })),
          h('dt', { text: 'Last used' }), h('dd', { text: a.last_seen_at ? agoLong(a.last_seen_at) : 'Never' })),
        fresh ? h('p', { class: 'notice', text: 'Copy the password now. It won’t be shown again.' }) : null,
        h('div', { class: 'btn-row' },
          on ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', text: 'Switch off', onclick: () => act(a.kind, { on: false }, 'Demo account switched off. Anyone using it is signed out.') })
            : h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Switch on', onclick: () => act(a.kind, { on: true }, 'Demo account switched on') }),
          on ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', text: 'New password', onclick: () => { if (confirm('Make a new password? The old one stops working and anyone using the account is signed out.')) act(a.kind, { on: true }, 'New password made') } }) : null)))
  }
  fill(box, h('div', { class: 'page narrow' },
    h('a', { class: 'back-link', href: '#/settings' }, icon('back'), 'Settings'),
    pageHead('Demo accounts and portal access', 'Test sign-ins for the applicant account and the client portal, and who can hold both profiles. Only admins see this page.'),
    h('section', { class: 'panel demo-card' },
      h('div', { class: 'panel-h' }, h('h3', { text: 'Job seeker and employer on one sign-in' }), h('span', { class: `tag ${d.dualProfiles ? 'tag-ok' : ''}`, text: d.dualProfiles ? 'Allowed' : 'Off' })),
      h('div', { class: 'pad stack' },
        h('p', { class: 'fine', text: 'When allowed, one email address can have both a job seeker and an employer profile. After signing in, people with both choose which to open, and they can switch, or add the other profile, from the top of the page. A new employer profile still waits for your approval under Companies.' }),
        d.both ? h('p', { class: 'fine', text: `${d.both} ${d.both === 1 ? 'person has' : 'people have'} both profiles now.` }) : null,
        h('div', { class: 'btn-row' }, h('button', { class: `btn btn-small ${d.dualProfiles ? 'btn-quiet' : 'btn-primary'}`, type: 'button', text: d.dualProfiles ? 'Turn off' : 'Allow it', onclick: async () => {
          try { await call('/api/demo/access', { method: 'POST', body: JSON.stringify({ dualProfiles: !d.dualProfiles }) }); toast(d.dualProfiles ? 'Turned off. Each profile now signs in on its own.' : 'Allowed'); renderDemo() } catch (x) { toast(x.message, true) }
        } })))),
    h('h3', { class: 'set-h', text: 'Demo accounts' }),
    h('div', { class: 'card demo-rules' }, h('b', { text: 'What a demo account can do' }),
      h('ul', {}, h('li', { text: 'Look around: the applicant sees sample applications and the real open vacancies; the employer sees a made-up company with made-up candidates, never a real client’s.' }),
        h('li', { text: 'Nothing else: every save, upload, application, feedback or request is refused. No emails are sent and nothing is added to the activity log.' }),
        h('li', { text: 'Sign in with the username (or demo.…@demo.invalid address) and the password below. Email links, Google and LinkedIn don’t work for these accounts.' }))),
    ...d.accounts.map(card)))
}

/** Employers who signed up on the client portal and wait for the team to link them to a company. */
function signupsPanel(d) {
  const row = (u) => {
    const pick = h('select', { 'aria-label': `Company for ${u.name || u.email}` },
      h('option', { value: 'new', text: `New company: ${u.company || '(no name given)'}` }),
      ...u.matches.map((m) => h('option', { value: String(m.id), text: `Existing: ${m.name}`, selected: u.matches.length === 1 && m.name.toLowerCase() === (u.company || '').toLowerCase() })),
      h('option', { value: 'other', text: 'Another existing company…' }))
    pick.addEventListener('change', async () => {
      if (pick.value !== 'other' || pick.dataset.loaded) return
      pick.dataset.loaded = '1'
      try {
        const { companies } = await call('/api/clients/companies')
        pick.querySelector('option[value=other]').remove()
        pick.append(h('optgroup', { label: 'All companies' }, ...companies.map((c) => h('option', { value: String(c.id), text: c.name }))))
        pick.value = String(companies[0]?.id ?? 'new')
      } catch (x) { toast(x.message, true) }
    })
    const approve = h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Approve', onclick: async () => {
      if (pick.value === 'other') return toast('Choose the company first.', true)
      approve.disabled = true
      try {
        const r = await call(`/api/clients/signups/${u.id}`, { method: 'POST', body: JSON.stringify(pick.value === 'new' ? {} : { companyId: Number(pick.value) }) })
        toast(`${u.name || u.email} can now use the client portal. We emailed them.`)
        location.hash = `#/companies/${r.companyId}`
      } catch (x) { toast(x.message, true); approve.disabled = false }
    } })
    const decline = h('button', { class: 'link-btn danger', type: 'button', text: 'Decline', onclick: async () => {
      if (!confirm(`Decline ${u.name || u.email}'s sign-up? Their account is deleted and they get a polite email.`)) return
      try { await call(`/api/clients/signups/${u.id}`, { method: 'DELETE' }); toast('Sign-up declined'); renderCompanies() } catch (x) { toast(x.message, true) }
    } })
    const facts = [u.jobTitle, u.email, u.phone, u.website, u.size && `${u.size} people`].filter(Boolean).join(' · ')
    return h('li', { class: 'su-row' },
      h('span', { class: 'avatar sm', text: initials(u.name || u.email) }),
      h('div', { class: 'su-main' },
        h('b', { text: `${u.name || u.email}${u.company ? ` · ${u.company}` : ''}` }),
        h('span', { class: 'fine', text: `${facts} · signed up ${ago(u.at)}` }),
        u.needs ? h('p', { class: 'su-needs', text: `Hiring for: ${u.needs}` }) : null),
      d.canManage ? h('div', { class: 'su-acts' }, pick, approve, decline) : null)
  }
  return h('section', { class: 'panel signups' },
    h('div', { class: 'panel-h' }, h('h3', {}, 'Employer sign-ups ', h('span', { class: 'tag tag-due', text: String(d.signups.length) }))),
    h('div', { class: 'pad' },
      h('p', { class: 'fine', text: 'These people created an employer account on the client portal. Link each one to their company to give them access, or decline it. Until then they see nothing.' }),
      h('ul', { class: 'su-list' }, ...d.signups.map(row))))
}

async function renderCompany(id) {
  const box = document.getElementById('content')
  let d
  try { d = await call(`/api/companies/${id}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'company') return
  const c = d.company
  fill(box, h('div', { class: 'page' },
    h('a', { class: 'back-link', href: '#/companies' }, icon('back'), 'Companies'),
    pageHead(c.name, [c.industry, c.location].filter(Boolean).join(' · ') || null,
      c.website ? h('a', { class: 'btn btn-quiet', href: c.website, target: '_blank', rel: 'noopener', text: 'Website ↗' }) : null,
      h('button', { class: 'link-btn danger', type: 'button', onclick: async () => {
        if (!confirm(`Delete ${c.name}? Its people and submissions are kept.`)) return
        try { await call(`/api/companies/${id}`, { method: 'DELETE' }); toast('Company deleted'); location.hash = '#/companies' } catch (x) { toast(x.message, true) }
      }, text: 'Delete' })),
    h('div', { class: 'two-col' },
      h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Details' })),
        editableFields([['name', 'Name'], ['industry', 'Industry'], ['website', 'Website'], ['phone', 'Phone'], ['location', 'Location'], ['notes', 'Notes', true]], c,
          async (draft) => { try { await call(`/api/companies/${id}`, { method: 'PATCH', body: JSON.stringify(draft) }); toast('Company saved'); renderCompany(id) } catch (x) { toast(x.message, true) } })),
      h('div', { class: 'stack' },
        h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: `People (${d.contacts.length})` })),
          d.contacts.length ? h('ul', { class: 'todo' }, ...d.contacts.map((p) => h('li', {}, h('a', { href: `#/contacts/${p.id}` },
            h('span', { class: 'avatar sm', text: initials(p.name) }), h('span', { class: 't' }, h('b', { text: p.name }), h('span', { text: [p.job_title, p.email].filter(Boolean).join(' · ') })),
            h('span', { class: 'r', text: `${p.submissions} submission${p.submissions === 1 ? '' : 's'}` })))))
            : h('p', { class: 'muted pad', text: 'No one is linked yet. Set the company on a contact to link them.' })),
        h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: `Submissions (${d.submissions.length})` })),
          d.submissions.length ? h('ul', { class: 'todo' }, ...d.submissions.map((s) => h('li', {}, h('a', { href: `#/${s.ref}` },
            h('span', { class: 't' }, h('b', { text: `${s.ref} · ${s.name}` }), h('span', { text: `${s.enquiry_type || s.solution || FORM_NAME[s.form]} · ${full(s.created_at)}` })),
            h('span', { class: 'r' }, statusTag(s.form, s.status))))))
            : h('p', { class: 'muted pad', text: 'None yet.' })),
        clientPortalPanel(id, c)),
    )))
}

// ---------- activity log ----------
const activityLink = (a) => (a.entity_type === 'submission' && a.entity_id ? `#/${a.entity_id}` : a.entity_type === 'contact' ? `#/contacts/${a.entity_id}` : a.entity_type === 'company' ? `#/companies/${a.entity_id}`
  : a.entity_type === 'job' ? `#/jobs/${a.entity_id}` : a.entity_type === 'content' ? `#/website/${a.entity_id}` : a.entity_type === 'media' ? '#/media' : a.entity_type === 'website' ? '#/publishing' : null)

start().catch(() => renderLogin())

// =====================================================================
// Recruitment, tasks, search, notifications, help, the dashboard and setup
// =====================================================================

// ---------- shared: recruitment settings, stages, ratings ----------
const rec = () => state.settings?.settings?.recruitment || { stages: [], employmentTypes: [], workModes: [], departments: [], locations: [], formFields: {}, defaultQuestions: [] }
const stageList = () => rec().stages || []
const stageName = (k) => stageList().find((s) => s.key === k)?.label || k || ''
const stageTag = (k) => { const st = stageList().find((s) => s.key === k); return h('span', { class: `tag tag-st-${st?.status || 'new'}`, text: st?.label || k || 'New' }) }
const isFinal = (st) => ['won', 'lost', 'closed'].includes(st.status)
const TASK_KINDS = [['task', 'Task'], ['call', 'Call'], ['meeting', 'Meeting'], ['interview', 'Interview'], ['assessment', 'Assessment']]
const kindLabel = (k) => (TASK_KINDS.find((x) => x[0] === k) || [null, 'Task'])[1]
const JOB_HINT = {
  draft: 'Only the team can see drafts.',
  pending: 'Sent for approval. Someone who can approve vacancies will check it.',
  approved: 'Approved to recruit. Publish it when you are ready for applications.',
  open: 'On the Careers page, accepting applications.',
  paused: 'Hidden from the website for now. Applications so far stay here.',
  closed: 'Finished. Hidden from the website; applications stay here.',
}
const canManageJobs = () => can('jobs.manage')
const canPublishJobs = () => can('jobs.publish') || rec().requireApproval === false
const dateLabel = (d) => {
  if (!d) return 'No date'
  const t = isoDate(0)
  if (d === t) return 'Today'
  if (d === isoDate(1)) return 'Tomorrow'
  if (d === isoDate(-1)) return 'Yesterday'
  return new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

/** 1–5 stars. Read-only without onSet. */
function stars(value, onSet) {
  const v = Number(value) || 0
  if (!onSet) return v ? h('span', { class: 'stars ro', title: `${v} of 5`, 'aria-label': `Rated ${v} of 5` }, ...[1, 2, 3, 4, 5].map((n) => h('span', { class: n <= v ? 'on' : '', text: '★' }))) : h('span', { class: 'fine', text: 'Not rated' })
  return h('span', { class: 'stars', role: 'group', 'aria-label': 'Rating' }, ...[1, 2, 3, 4, 5].map((n) => h('button', {
    type: 'button', class: n <= v ? 'on' : '', title: n === v ? 'Remove the rating' : `${n} of 5`, 'aria-label': `${n} of 5`, 'aria-pressed': String(n <= v),
    onclick: () => onSet(n === v ? 0 : n),
  }, '★')))
}

/** Lists of short texts, one per line (job options). */
const linesOf = (arr) => (arr || []).join('\n')
const fromLines = (v) => v.split('\n').map((x) => x.trim()).filter(Boolean)

// ---------- tasks: the add / edit dialog ----------
/**
 * opts: { ref, name, form, stage, contact_id, job_id, kind, task (to edit), onDone }
 * From an application, an interview can also move it to a stage and email the candidate.
 */
function openTaskModal(opts = {}) {
  const t = opts.task || {}
  let kind = t.kind || opts.kind || 'task'
  const team = state.team || []
  const title = h('input', { value: t.title || '', maxlength: 200, placeholder: opts.name ? `${kindLabel(kind)} with ${opts.name}` : 'What needs doing?' })
  const due = h('input', { type: 'date', value: t.due_on || (kind === 'interview' ? isoDate(2) : '') })
  const time = h('input', { type: 'time', value: t.due_time || '' })
  const who = h('select', {}, ...options(team.map((u) => [u.name, u.name === me() ? `${u.name} (you)` : u.name]), t.assignee || me()))
  const where = h('input', { value: t.location || '', maxlength: 200, placeholder: 'Office, phone or video link' })
  const notes = h('textarea', { rows: 3, maxlength: 2000 }, t.notes || '')
  const err = h('p', { class: 'error', role: 'alert' })
  const isCv = opts.form === 'cv' && opts.ref && !t.id
  const stageSel = isCv ? h('select', {}, h('option', { value: '', text: 'Keep the current stage' }), ...stageList().map((s) => h('option', { value: s.key, text: s.label }))) : null
  const sendMail = isCv && can('inbox.reply') ? h('input', { type: 'checkbox' }) : null
  const mailText = sendMail ? h('textarea', { rows: 7 }) : null
  const mailWrap = sendMail ? h('div', { class: 'stack', hidden: true }, mailText, h('span', { class: 'fine', text: 'Sent from the portal like a reply, and kept in the conversation.' })) : null
  const kindCtl = h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'Type' }, ...TASK_KINDS.map(([k, text]) => h('button', { type: 'button', 'aria-pressed': String(kind === k), onclick: (e) => {
    kind = k
    kindCtl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)))
    title.placeholder = opts.name ? `${text} with ${opts.name}` : 'What needs doing?'
    syncKind()
  } }, text)))
  const whereField = fieldBox('Where', where)
  const draftMail = () => {
    if (!mailText) return
    const when = [due.value ? dateLabel(due.value) : '', time.value ? `at ${time.value}` : ''].filter(Boolean).join(' ')
    mailText.value = `Dear ${firstName(opts.name) || 'there'},\n\nThank you for your application. We would like to invite you to ${kind === 'assessment' ? 'an assessment' : 'an interview'}${when ? ` on ${when}` : ''}${where.value ? `, ${/^https?:/.test(where.value) ? `online: ${where.value}` : `at ${where.value}`}` : ''}.\n\nPlease reply to confirm that this suits you, or suggest another time.\n\nKind regards,\n${me()}`
  }
  const syncKind = () => {
    whereField.hidden = !['interview', 'assessment', 'meeting'].includes(kind)
    if (stageSel) { const want = stageList().find((s) => s.key === kind); stageSel.value = want ? want.key : '' }
    if (sendMail) { sendMail.closest('label').hidden = !['interview', 'assessment'].includes(kind); if (!sendMail.checked) draftMail() }
  }
  ;[due, time, where].forEach((el) => el.addEventListener('change', () => { if (sendMail && !mailText.dataset.edited) draftMail() }))
  mailText?.addEventListener('input', () => { mailText.dataset.edited = '1' })
  sendMail?.addEventListener('change', () => { mailWrap.hidden = !sendMail.checked; if (sendMail.checked && !mailText.dataset.edited) draftMail() })
  const save = h('button', { class: 'btn btn-primary', type: 'submit', text: t.id ? 'Save' : kind === 'interview' ? 'Schedule' : 'Add' })
  const f = h('form', { class: 'stack' },
    kindCtl,
    fieldBox('Title', title),
    h('div', { class: 'grid-form' }, fieldBox('Date', due), fieldBox('Time', time), fieldBox('For', who), whereField),
    stageSel ? fieldBox('Move the application to', stageSel, 'Keeps the pipeline in step.') : null,
    sendMail ? h('label', { class: 'check' }, sendMail, h('span', { text: `Email ${firstName(opts.name)} the details` })) : null,
    mailWrap,
    fieldBox('Notes', notes),
    err,
    h('div', { class: 'btn-row' }, save, h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close(), text: 'Cancel' })))
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; save.disabled = true
    const body = { kind, title: title.value.trim(), due_on: due.value, due_time: time.value, assignee: who.value, location: where.value, notes: notes.value }
    try {
      if (t.id) await call(`/api/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify(body) })
      else {
        const res = await call('/api/tasks', { method: 'POST', body: JSON.stringify({ ...body, ref: opts.ref, contact_id: opts.contact_id, job_id: opts.job_id, stage: stageSel?.value || '', email: sendMail?.checked ? mailText.value : '' }) })
        if (res.warning) toast(res.warning, true)
      }
      close()
      toast(t.id ? 'Saved' : kind === 'interview' || kind === 'assessment' ? `${kindLabel(kind)} scheduled${who.value !== me() ? ` for ${who.value}` : ''}` : 'Task added')
      opts.onDone?.()
    } catch (x) { err.textContent = x.message; save.disabled = false }
  })
  const close = openModal(t.id ? 'Edit task' : opts.name ? `Plan the next step with ${opts.name}` : 'New task', f)
  syncKind()
  title.focus()
}

async function completeTask(t, done, after) {
  try {
    await call(`/api/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ done }) })
    toast(done ? `Done: ${t.title}` : 'Opened again', false, done ? { label: 'Undo', run: () => completeTask(t, false, after) } : null)
    after?.()
  } catch (x) { toast(x.message, true) }
}

/** One task line: tick, title, what it is about, and actions. */
function taskRow(t, after, { compact = false } = {}) {
  const today = isoDate(0)
  const late = !t.done_at && t.due_on && t.due_on < today
  return h('li', { class: `task${t.done_at ? ' done' : ''}${late ? ' late' : ''}` },
    h('button', { class: 'tick-btn', type: 'button', 'aria-pressed': String(!!t.done_at), title: t.done_at ? 'Mark as not done' : 'Mark as done', 'aria-label': `${t.done_at ? 'Reopen' : 'Complete'}: ${t.title}`, onclick: () => completeTask(t, !t.done_at, after) }, '✓'),
    h('div', { class: 'task-b' },
      h('div', { class: 'task-t' }, ['interview', 'assessment', 'meeting', 'call'].includes(t.kind) ? h('span', { class: `kind kind-${t.kind}`, text: kindLabel(t.kind) }) : null, h('b', { text: t.title })),
      h('div', { class: 'task-m fine' },
        t.due_on ? h('span', { class: late ? 'late-t' : '', text: `${dateLabel(t.due_on)}${t.due_time ? ` ${t.due_time}` : ''}` }) : null,
        t.ref ? h('a', { href: `#/${t.ref}`, text: t.person ? `${t.person} · ${t.ref}` : t.ref }) : t.person && t.contact_id ? h('a', { href: `#/contacts/${t.contact_id}`, text: t.person }) : null,
        !compact && t.job ? h('span', { text: t.job }) : null,
        t.location ? h('span', { text: t.location }) : null,
        t.assignee && t.assignee !== me() ? h('span', { class: 'who' }, h('span', { class: 'avatar xxs', text: initials(t.assignee) }), t.assignee) : null,
      ),
      t.notes && !compact ? h('p', { class: 'task-n', text: t.notes }) : null),
    !t.done_at ? h('button', { class: 'icon-btn sm ghost', type: 'button', title: 'Edit', 'aria-label': `Edit ${t.title}`, onclick: () => openTaskModal({ task: t, onDone: after }) }, '✎') : null,
  )
}

// ---------- Tasks page ----------
async function renderTasks() {
  const box = document.getElementById('content')
  const who = state.taskWho || 'mine'
  const status = state.taskStatus || 'open'
  const kind = state.taskKind || ''
  let data
  try { data = await call(`/api/tasks?who=${who}&status=${status}&kind=${kind}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'tasks') return
  const items = data.items
  const today = data.today
  const weekEnd = isoDate(7)
  const bucket = (t) => (status === 'done' ? 'Done' : !t.due_on ? 'No date' : t.due_on < today ? 'Overdue' : t.due_on === today ? 'Today' : t.due_on === isoDate(1) ? 'Tomorrow' : t.due_on <= weekEnd ? 'This week' : 'Later')
  const order = ['Overdue', 'Today', 'Tomorrow', 'This week', 'Later', 'No date', 'Done']
  const groups = groupBy(items.map((t) => ({ ...t, b: bucket(t) })), 'b')
  const seg = (key, cur, pairs, set) => h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': key }, ...pairs.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(cur === k), onclick: () => { set(k); renderTasks() } }, t)))
  fill(box, h('div', { class: 'page' },
    pageHead('Tasks and interviews', 'Your to-dos, calls, interviews and assessments. Linked to the person or vacancy they are about.',
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openTaskModal({ onDone: renderTasks }) }, '+ New task')),
    h('div', { class: 'toolbar' },
      can('tasks.all') ? seg('Whose', who, [['mine', 'Mine'], ['all', 'Everyone']], (k) => { state.taskWho = k }) : null,
      seg('Type', kind, [['', 'All'], ['interviews', 'Interviews'], ['task', 'To-dos'], ['call', 'Calls']], (k) => { state.taskKind = k }),
      seg('Status', status, [['open', 'To do'], ['done', 'Done']], (k) => { state.taskStatus = k })),
    items.length ? h('div', { class: 'stack' }, ...order.filter((g) => groups[g]).map((g) => h('section', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('h3', { class: g === 'Overdue' ? 'late-t' : '', text: g }), h('span', { class: 'fine', text: String(groups[g].length) })),
      h('ul', { class: 'task-list' }, ...groups[g].map((t) => taskRow(t, renderTasks))))))
      : h('div', { class: 'card empty' }, icon('check'),
        h('b', { text: status === 'done' ? 'Nothing finished yet.' : 'Nothing to do.' }),
        h('span', { class: 'fine', text: status === 'done' ? 'Finished tasks appear here.' : 'Add a task, or schedule an interview from an application.' }),
        status === 'open' ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => openTaskModal({ onDone: renderTasks }), text: 'Add a task' }) : null),
  ))
}

// ---------- Candidates: the talent pool ----------
async function renderTalent(mode = 'talent') {
  const box = document.getElementById('content')
  const pool = mode === 'pool'
  const key = pool ? 'poolF' : 'talent'
  const f = state[key] || (state[key] = { q: '', field: '', stage: '', job: '', rating: '', source: '' })
  const again = () => renderTalent(mode)
  // Which page of the list (100 people a page); a new search or filter starts again at the first.
  const offKey = `${key}Off`, offset = state[offKey] || 0
  const qs = new URLSearchParams(Object.entries({ ...f, pool: pool ? '1' : '', offset: offset || '' }).filter(([, v]) => v)).toString()
  let data
  try { data = await call(`/api/talent?${qs}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== mode) return
  const set = (k, v) => { f[k] = v; state[offKey] = 0; again() }
  const goTo = (o) => { state[offKey] = o; again().then(() => window.scrollTo({ top: 0 })) }
  const search = h('input', { class: 'mini-search wide', type: 'search', placeholder: 'Search name, email, phone, skills, answers…', value: f.q, oninput: (e) => {
    f.q = e.target.value; state[offKey] = 0; clearTimeout(state.tT); state.tT = setTimeout(async () => { await again(); const s = document.querySelector('.mini-search'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length) }, 300)
  } })
  const sel = (label, k, pairs) => h('label', { class: 'field inline' }, label, h('select', { onchange: (e) => set(k, e.target.value) }, ...options(pairs, f[k])))
  const any = Object.values(f).some(Boolean)
  const href = (c) => `#/candidates/${c.contact_id}`
  fill(box, h('div', { class: 'page' },
    pageHead(pool ? 'Talent pool' : 'Candidates', pool
      ? `Suitable people kept for future vacancies. ${data.total} ${data.total === 1 ? 'person' : 'people'}${any ? ' match' : ''}. Add someone from their candidate profile.`
      : `Everyone who has sent a CV or applied, one line per person: a candidate is a person, linked to each application they made. ${data.total} ${data.total === 1 ? 'person' : 'people'}${any ? ' match' : ''}.`,
      can('jobs.manage') ? h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => openApplicationModal({ onDone: (ref) => { location.hash = `#/${ref}` } }) }, '+ Add application') : null,
      can('recruit.privacy') || canRecruit() ? h('button', { class: 'btn btn-quiet', type: 'button', onclick: showDataRequests }, 'Data requests') : null,
      h('a', { class: 'btn btn-quiet', href: '#/jobs' }, icon('briefcase'), 'Vacancies')),
    search,
    h('div', { class: 'toolbar filters-row' },
      sel('Field', 'field', [['', 'Any field'], ...TYPES.cv.map((t) => [t, t])]),
      sel('Stage', 'stage', [['', 'Any stage'], ...data.stages.map((s) => [s.key, s.label])]),
      sel('Applied for', 'job', [['', 'Any vacancy'], ...(state.jobs || []).map((j) => [String(j.id), j.title])]),
      sel('Source', 'source', [['', 'Any source'], ...(data.sources || []).map((x) => [x, x])]),
      sel('Rating', 'rating', [['', 'Any rating'], ['3', '3 stars or more'], ['4', '4 stars or more'], ['5', '5 stars']]),
      any ? h('button', { class: 'link-btn', type: 'button', onclick: () => { state[key] = null; state[offKey] = 0; again() }, text: 'Clear' }) : null),
    data.items.length ? h('div', { class: 'panel table-wrap' }, h('table', { class: 'table talent' },
      h('thead', {}, h('tr', {}, ...['Candidate', 'Field', 'Location', 'Experience', 'Stage', 'Applied for', 'Source', 'Rating', 'Last applied'].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...data.items.map((c) => h('tr', { onclick: () => { location.hash = href(c) } },
        h('td', {}, h('a', { class: 'cell-main', href: href(c), onclick: (e) => e.stopPropagation() },
          h('span', { class: 'avatar xs form-cv', text: initials(c.name) }), h('span', {}, h('b', {}, c.name, c.pool ? h('span', { class: 'pool-star', title: c.pool_note || 'In the talent pool', text: ' ★' }) : null), h('small', { class: 'fine block', text: pool && c.pool_note ? c.pool_note : c.email })))),
        h('td', { 'data-label': 'Field', text: c.field || '–' }),
        h('td', { 'data-label': 'Location', text: c.location || '–' }),
        h('td', { 'data-label': 'Experience', text: c.experience || '–' }),
        h('td', { 'data-label': 'Stage' }, stageTag(c.stage)),
        h('td', { 'data-label': 'Applied for', text: c.jobs.length ? c.jobs.join(', ') : 'General CV' }),
        h('td', { 'data-label': 'Source', class: 'fine', text: c.source || '–' }),
        h('td', { 'data-label': 'Rating' }, stars(c.rating)),
        h('td', { 'data-label': 'Last applied', text: agoLong(c.created_at) }))))),
      data.total > data.items.length ? h('div', { class: 'row-between pad' },
        h('span', { class: 'fine', text: `${offset + 1}–${offset + data.items.length} of ${data.total}` }),
        h('div', { class: 'btn-row' },
          offset > 0 ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => goTo(Math.max(0, offset - data.page)), text: 'Previous' }) : null,
          offset + data.items.length < data.total ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => goTo(offset + data.page), text: 'Next' }) : null)) : null)
      : h('div', { class: 'card empty' }, icon('users'), h('b', { text: any ? 'No one matches.' : pool ? 'The talent pool is empty.' : 'No candidates yet.' }),
        h('span', { class: 'fine', text: any ? 'Try fewer filters.' : pool ? 'Open a candidate and choose “Keep in talent pool” to keep them for future vacancies.' : 'People who send a CV or apply for a vacancy on the website appear here.' }),
        any ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { state[key] = null; state[offKey] = 0; again() }, text: 'Clear the filters' }) : null),
  ))
}

// ---------- Vacancies ----------
async function renderJobs() {
  const box = document.getElementById('content')
  let res
  // Only the newest load draws the list: an older one that finishes late is dropped.
  const seq = state.jobsSeq = (state.jobsSeq || 0) + 1
  // Loaded a moment ago at sign-in: used once, then every visit loads the list again, so changes made
  // here, in the editor or by someone else show.
  if (state.jobs && Date.now() - (state.jobsAt || 0) < 5000) { res = { jobs: state.jobs }; state.jobsAt = 0 }
  else try { res = await call('/api/portal/jobs') } catch (e) { if (seq === state.jobsSeq && e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (seq !== state.jobsSeq || state.page !== 'jobs') return
  const jobs = state.jobs = res.jobs
  const filter = state.jobFilter || 'active'
  const today = isoDate(0)
  const expired = (j) => j.status === 'open' && j.closing_date && j.closing_date < today
  const inFilter = (j) => filter === 'all' || (filter === 'active' ? ['open', 'pending', 'approved', 'paused'].includes(j.status) && !expired(j) : filter === 'closed' ? j.status === 'closed' || expired(j) : j.status === filter)
  const q = (state.jobSearch || '').toLowerCase().trim()
  const dept = state.jobDept || ''
  const matches = (j) => (!q || [j.title, j.ref, j.department, j.location, j.field, j.recruiter].some((x) => (x || '').toLowerCase().includes(q))) && (!dept || j.department === dept)
  const shown = jobs.filter((j) => inFilter(j) && matches(j))
  const depts = [...new Set(jobs.map((j) => j.department).filter(Boolean))].sort()
  const count =(k) => jobs.filter((j) => (k === 'active' ? ['open', 'pending', 'approved', 'paused'].includes(j.status) && !expired(j) : k === 'closed' ? j.status === 'closed' || expired(j) : k === 'all' ? true : j.status === k)).length
  const pending = jobs.filter((j) => j.status === 'pending')
  const quick = (j, to, text, cls = 'btn-quiet') => h('button', { class: `btn ${cls} btn-small`, type: 'button', onclick: async (e) => {
    e.stopPropagation()
    try { const r = await call(`/api/portal/jobs/${j.id}/status`, { method: 'POST', body: JSON.stringify({ status: to }) }); toast(r.status === 'pending' ? 'Sent for approval' : `${j.title}: ${JOB_STATUS[r.status]}`) } catch (x) { toast(x.message, true) } finally { renderJobs() }
  }, text })
  // A draft nobody has applied to can be deleted from the list (the editor has the same button).
  const removeDraft = (j) => h('button', { class: 'btn btn-quiet danger btn-small', type: 'button', onclick: async (e) => {
    e.stopPropagation()
    const ok = await confirmDialog({
      title: `Delete the draft “${j.title}”?`, tag: 'Draft', where: j.ref || '',
      points: ['It isn’t on the Careers page, and nobody has applied to it.', 'Its wording, questions and settings are removed.'],
      warn: 'This can’t be undone. To keep a copy, open it and choose Save as vacancy template first.', ok: 'Delete draft', danger: true,
    })
    if (!ok) return
    // ?status=draft: if someone has published or sent it since this list loaded, it is not deleted.
    // The list loads again either way, even if the answer never arrived.
    try { await call(`/api/portal/jobs/${j.id}?status=draft`, { method: 'DELETE', checked: true }); toast(`Draft deleted: ${j.title}`) } catch (x) { toast(x.message, true) } finally { renderJobs() }
  }, text: 'Delete' })
  fill(box, h('div', { class: 'page' },
    pageHead('Vacancies', 'Write a vacancy, publish it to the Careers page, and follow every applicant through the stages.',
      can('inbox.cv') ? h('a', { class: 'btn btn-quiet', href: '#/talent' }, icon('users'), 'Candidates') : null,
      canManageJobs() ? h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => openSheetImport() }, icon('download'), 'Import') : null,
      canManageJobs() ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => postJob() }, '+ Post a job') : null),
    pending.length && canPublishJobs() ? h('div', { class: 'status-line warn' }, `${pending.length} ${pending.length === 1 ? 'vacancy is' : 'vacancies are'} waiting for your approval.`,
      h('button', { class: 'link-btn', type: 'button', onclick: () => { state.jobFilter = 'pending'; renderJobs() }, text: 'Review' })) : null,
    h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Show' }, ...[['active', 'Active'], ['draft', 'Drafts'], ['pending', 'To approve'], ['approved', 'Approved'], ['closed', 'Closed'], ['all', 'All']]
      .map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(filter === k), onclick: () => { state.jobFilter = k; renderJobs() } }, t, h('span', { class: 'c', text: count(k) })))),
    jobs.length > 3 ? h('div', { class: 'job-tools' },
      h('label', { class: 'search-box' }, icon('search'), h('input', { type: 'search', value: state.jobSearch || '', placeholder: 'Find a vacancy: title, reference, department…', 'aria-label': 'Find a vacancy',
        oninput: (e) => { state.jobSearch = e.target.value; clearTimeout(state.jobSearchT); state.jobSearchT = setTimeout(() => { renderJobs().then(() => { const i = document.querySelector('.job-tools input'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length) } }) }, 200) } })),
      depts.length > 1 ? h('select', { 'aria-label': 'Department', onchange: (e) => { state.jobDept = e.target.value; renderJobs() } }, ...options([['', 'All departments'], ...depts.map((d) => [d, d])], dept)) : null) : null,
    !jobs.length && canManageJobs() ? h('div', { class: 'post-start' },
      h('b', { text: 'Post your first job' }),
      h('span', { class: 'fine', text: 'Pick the way that suits you. Once published, a vacancy shows on the Careers page within a minute.' }),
      h('div', { class: 'post-start-row' },
        h('button', { class: 'post-tile', type: 'button', onclick: () => openQuickPost() }, icon('rocket'), h('b', { text: 'Quick post' }), h('span', { class: 'fine', text: 'One page, about two minutes' })),
        h('a', { class: 'post-tile', href: '#/jobs/new' }, icon('briefcase'), h('b', { text: 'Guided builder' }), h('span', { class: 'fine', text: 'Five steps, with the writing assistant' })),
        h('button', { class: 'post-tile', type: 'button', onclick: () => openDocImport() }, icon('file'), h('b', { text: 'From a document' }), h('span', { class: 'fine', text: 'Word, PDF or pasted text' })),
        h('button', { class: 'post-tile', type: 'button', onclick: () => openSheetImport() }, icon('download'), h('b', { text: 'From a spreadsheet' }), h('span', { class: 'fine', text: 'Several jobs from Excel or CSV' })))) :
    shown.length ? h('ul', { class: 'job-list' }, ...shown.map((j) => h('li', { class: 'job-row' },
      h('a', { class: 'job-main', href: `#/jobs/${j.id}` },
        h('span', { class: 'job-top' },
          h('span', { class: `st job-${expired(j) ? 'closed' : j.status}`, text: expired(j) ? 'Closing date passed' : JOB_STATUS[j.status] }),
          j.ref ? h('span', { class: 'muted mono', text: j.ref }) : null,
          j.department ? h('span', { class: 'muted', text: j.department }) : j.field ? h('span', { class: 'muted', text: j.field }) : null,
          j.status === 'closed' && j.outcome ? h('span', { class: 'muted', text: JOB_OUTCOME[j.outcome] }) : null,
          j.pending_changes ? h('span', { class: 'tag tag-due', text: 'Employer changes to review' }) : null),
        h('b', { text: j.title }),
        h('span', { class: 'muted', text: [j.location, j.work_mode, j.employment_type, j.recruiter ? `Officer: ${j.recruiter}` : null, j.closing_date ? `Closes ${shortDate(j.closing_date)}` : 'No closing date'].filter(Boolean).join(' · ') }),
      ),
      h('div', { class: 'job-side' },
        h('a', { class: 'job-apps', href: `#/jobs/${j.id}`, title: 'Open the pipeline' },
          h('b', { text: j.applications }), h('span', { text: j.applications === 1 ? 'applicant' : 'applicants' }),
          j.new_applications ? h('span', { class: 'tag tag-hot', text: `${j.new_applications} new` }) : null,
          j.to_screen ? h('span', { class: 'tag tag-due', text: `${j.to_screen} to screen` }) : null,
          j.shortlisted ? h('span', { class: 'tag', text: `${j.shortlisted} shortlisted` }) : null,
          j.interviews ? h('span', { class: 'tag', text: `${j.interviews} ${j.interviews === 1 ? 'interview' : 'interviews'}` }) : null,
          j.hired ? h('span', { class: 'tag tag-st-won', text: `${j.hired} hired` }) : null),
        h('div', { class: 'btn-row' },
          j.status === 'pending' && can('jobs.publish') ? quick(j, 'approved', 'Approve', 'btn-primary') : null,
          j.status === 'approved' && canManageJobs() ? quick(j, 'open', 'Publish', 'btn-primary') : null,
          j.status === 'draft' && canManageJobs() ? quick(j, 'open', canPublishJobs() ? 'Publish' : 'Send for approval') : null,
          j.status === 'draft' && canManageJobs() && !j.applications ? removeDraft(j) : null,
          j.status === 'open' && canPublishJobs() ? quick(j, 'paused', 'Pause') : null,
          j.status === 'paused' && canPublishJobs() ? quick(j, 'open', 'Resume') : null),
      ),
    ))) : h('div', { class: 'card empty' }, icon('briefcase'),
      h('b', { text: !jobs.length ? 'No vacancies yet.' : q || dept ? 'No vacancies match.' : 'No vacancies in this list.' }),
      h('span', { class: 'fine', text: !jobs.length ? 'Vacancies appear here once someone posts one.' : q || dept ? 'Try other words, or clear the search.' : 'Choose another list above.' }),
      q || dept ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { state.jobSearch = ''; state.jobDept = ''; renderJobs() } }, 'Clear the search') : null),
  ))
}

/** Screening questions: add, change, reorder. */
// ---------- application questions ----------
const Q_TYPES = [['text', 'Short text'], ['long', 'Long text'], ['choice', 'Single choice'], ['multi', 'Multiple choice'], ['dropdown', 'Dropdown'], ['yesno', 'Yes / No'], ['number', 'Number'], ['date', 'Date'], ['file', 'File upload'], ['rating', 'Rating scale (1–5)']]
const Q_LISTED = ['choice', 'multi', 'dropdown']
const Q_PICKS = ['choice', 'dropdown', 'yesno']
const MAX_QUESTIONS = 20
const qTypeName = (t) => (Q_TYPES.find((x) => x[0] === t) || [, 'Short text'])[1]
const answersOf = (q) => (q.type === 'yesno' ? ['Yes', 'No'] : q.options || [])
const newQid = () => `q_${Math.random().toString(36).slice(2, 8)}`
/** Follow-ups must come after the question they depend on, and that question must still offer the answer. */
function tidyConditions(list) {
  let dropped = 0
  list.forEach((q, i) => {
    if (!q.showIf) return
    const parent = list.slice(0, i).find((p) => p.id === q.showIf.q)
    if (!parent || !Q_PICKS.includes(parent.type) || !answersOf(parent).includes(q.showIf.equals)) { q.showIf = null; dropped++ }
  })
  return dropped
}

/** The question builder: add, edit, reorder, duplicate and remove questions; follow-ups shown only for one answer. */
function questionsEditor(list, onChange) {
  list.forEach((q) => { if (!q.id) q.id = newQid() })
  const wrap = h('div', { class: 'q-list' })
  const changed = (redraw = false) => { const n = tidyConditions(list); if (n) toast(`${n} follow-up ${n === 1 ? 'question lost its' : 'questions lost their'} condition`); onChange(); if (redraw || n) draw() }
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= list.length) return; list.splice(j, 0, list.splice(i, 1)[0]); changed(true) }
  const draw = () => fill(wrap,
    list.length ? null : h('div', { class: 'empty-hint' }, h('b', { text: 'No questions yet' }), h('span', { class: 'fine', text: 'Add your own, use the assistant, or start from a saved template.' })),
    ...list.map((q, i) => {
      const parents = list.slice(0, i).filter((p) => Q_PICKS.includes(p.type) && p.label)
      const parent = q.showIf ? list.find((p) => p.id === q.showIf.q) : null
      const optBox = h('textarea', { rows: Math.min(6, Math.max(3, (q.options || []).length + 1)), placeholder: 'One answer per line', oninput: (e) => { q.options = fromLines(e.target.value); changed() }, onblur: () => draw() }, linesOf(q.options))
      const pref = h('select', { 'aria-label': 'Preferred answer', onchange: (e) => { q.preferred = e.target.value; changed() } },
        ...options([['', 'No preferred answer'], ...answersOf(q).map((o) => [o, `Prefer “${o}”`])], q.preferred || ''))
      const condQ = h('select', { 'aria-label': 'Only ask when', onchange: (e) => {
        const p = list.find((x) => x.id === e.target.value)
        q.showIf = p ? { q: p.id, equals: answersOf(p)[0] || '' } : null
        changed(true)
      } }, ...options([['', 'Always ask this question'], ...parents.map((p) => [p.id, `Only if “${p.label.slice(0, 50)}${p.label.length > 50 ? '…' : ''}” is…`])], q.showIf?.q || ''))
      const condA = parent ? h('select', { 'aria-label': 'Answer', onchange: (e) => { q.showIf.equals = e.target.value; changed() } }, ...options(answersOf(parent).map((a) => [a, a]), q.showIf.equals)) : null
      return h('div', { class: `q-item${q.showIf ? ' follow' : ''}` },
        h('div', { class: 'q-top' },
          h('span', { class: 'q-n', text: i + 1 }),
          h('input', { value: q.label, placeholder: 'The question applicants answer', maxlength: 200, 'aria-label': `Question ${i + 1}`, oninput: (e) => { q.label = e.target.value; changed() } }),
          q.source && q.source !== 'manual' ? h('span', { class: `q-src ${q.source}`, title: 'Suggested, then added by you', text: q.source === 'ai' ? 'AI' : 'Library' }) : null,
          h('div', { class: 'q-tools' },
            h('button', { type: 'button', class: 'icon-btn sm', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0 ? true : null, onclick: () => move(i, -1) }, '↑'),
            h('button', { type: 'button', class: 'icon-btn sm', title: 'Move down', 'aria-label': 'Move down', disabled: i === list.length - 1 ? true : null, onclick: () => move(i, 1) }, '↓'),
            h('button', { type: 'button', class: 'icon-btn sm', title: 'Duplicate', 'aria-label': 'Duplicate', disabled: list.length >= MAX_QUESTIONS ? true : null, onclick: () => { list.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(q)), id: newQid(), source: 'manual' }); changed(true) } }, '⧉'),
            h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove', 'aria-label': 'Remove', onclick: () => { list.splice(i, 1); changed(true) } }, '✕'))),
        h('div', { class: 'q-opts' },
          h('select', { 'aria-label': 'Answer type', onchange: (e) => {
            const was = q.type; q.type = e.target.value
            if (!Q_LISTED.includes(q.type)) q.options = q.type === 'rating' ? (q.options || []).slice(0, 2) : []
            if (Q_LISTED.includes(q.type) && !Q_LISTED.includes(was)) q.options = []
            if (!Q_PICKS.includes(q.type)) q.preferred = ''
            changed(true)
          } }, ...options(Q_TYPES, q.type)),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: q.required ? true : null, onchange: (e) => { q.required = e.target.checked; changed() } }), 'Required'),
          Q_PICKS.includes(q.type) && answersOf(q).length ? pref : null,
          Q_PICKS.includes(q.type) && q.preferred ? h('label', { class: 'check', title: 'A different answer marks the application “Did not meet” on the Screening page' }, h('input', { type: 'checkbox', checked: q.knockout ? true : null, onchange: (e) => { q.knockout = e.target.checked; changed() } }), 'Knock-out') : null,
          parents.length || q.showIf ? condQ : null, condA),
        Q_LISTED.includes(q.type) ? optBox : null,
        q.type === 'rating' ? h('div', { class: 'grid-form two' },
          fieldBox('Label for 1', h('input', { value: q.options?.[0] || '', maxlength: 40, placeholder: 'e.g. Not confident', oninput: (e) => { q.options = [e.target.value, q.options?.[1] || '']; changed() } })),
          fieldBox('Label for 5', h('input', { value: q.options?.[1] || '', maxlength: 40, placeholder: 'e.g. Very confident', oninput: (e) => { q.options = [q.options?.[0] || '', e.target.value]; changed() } }))) : null,
        q.type === 'file' ? h('span', { class: 'fine', text: 'Applicants can attach a PDF, Word document or photo (for example a certificate or licence). Needs file storage, like CVs.' }) : null,
        q.preferred ? h('span', { class: 'fine', text: q.knockout ? 'Knock-out: applicants who answer differently are marked “Did not meet” on the Screening page, where you can filter them. They are not told, and nobody is rejected automatically.' : 'Applicants who answer differently get a “Check” tag. They are not told, and nobody is rejected automatically.' }) : null,
        h('details', { class: 'q-more' }, h('summary', { text: q.help ? 'Help text' : 'Add help text' }),
          h('input', { value: q.help || '', maxlength: 200, placeholder: 'A hint shown under the question', oninput: (e) => { q.help = e.target.value; changed() } })))
    }),
    list.length < MAX_QUESTIONS ? h('div', { class: 'btn-row' },
      h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: () => { list.push({ id: newQid(), label: '', type: 'text', options: [], required: true, preferred: '', source: 'manual' }); changed(true); wrap.querySelector('.q-item:last-of-type input')?.focus() } }, '+ Add a question'),
      h('span', { class: 'fine', text: `${list.length} of ${MAX_QUESTIONS}` })) : h('p', { class: 'fine', text: `The most a form can have is ${MAX_QUESTIONS} questions.` }))
  draw()
  return wrap
}

const FORM_FIELD_LABELS = [['phone', 'Phone number'], ['location', 'Current location'], ['qualification', 'Highest qualification'], ['experience', 'Years of experience'], ['linkedin', 'LinkedIn or portfolio'], ['salary', 'Salary expectation'], ['notice', 'Notice period'], ['coverLetter', 'Cover letter']]
/** The core questions every application asks: required, optional or not asked. */
function formFieldsEditor(ff, onChange) {
  return h('div', { class: 'ff-grid' },
    h('div', { class: 'ff-row head' }, h('span', { text: 'Question' }), h('span', { text: 'Ask it?' })),
    h('div', { class: 'ff-row' }, h('span', {}, h('b', { text: 'Full name, email address and consent to data processing' })), h('span', { class: 'fine', text: 'Always required' })),
    h('div', { class: 'ff-row' }, h('span', {}, h('b', { text: 'Upload CV' })), h('select', { onchange: (e) => { ff.cv = e.target.value; onChange() } }, ...options([['required', 'Required'], ['optional', 'Optional']], ff.cv || 'required'))),
    ...FORM_FIELD_LABELS.map(([k, label]) => h('div', { class: 'ff-row' }, h('span', { text: label }),
      h('select', { onchange: (e) => { ff[k] = e.target.value; onChange() } }, ...options([['required', 'Required'], ['optional', 'Optional'], ['hidden', 'Don’t ask']], ff[k] || 'optional')))))
}

/** Minutes an applicant needs, roughly. */
function applyMinutes(fields, questions) {
  const per = { text: 0.5, long: 2, choice: 0.3, multi: 0.4, dropdown: 0.3, yesno: 0.2, number: 0.2, date: 0.3, file: 1, rating: 0.2 }
  let m = 1 + 0.2 // name, email, consent
  for (const [k] of FORM_FIELD_LABELS) if ((fields[k] || 'optional') !== 'hidden') m += k === 'coverLetter' ? 3 : 0.3
  m += 1 // CV
  for (const q of questions) m += (per[q.type] || 0.5) * (q.showIf ? 0.5 : 1)
  return Math.max(2, Math.round(m))
}

/** The vacancy as candidates see it: the advert, then the application form (which works, including follow-ups). */
function candidatePreview(d, form, device = 'desktop') {
  const F = form.fields || {}
  const list = (title, text) => { const items = (text || '').split('\n').map((x) => x.replace(/^[\s•\-*]+/, '').trim()).filter(Boolean); return items.length ? h('div', {}, h('h4', { text: title }), h('ul', {}, ...items.map((x) => h('li', { text: x })))) : null }
  const answers = {}
  const qBox = h('div', { class: 'cp-qs' })
  const visible = (q) => !q.showIf || answers[q.showIf.q] === q.showIf.equals
  const input = (q) => {
    const set = (v) => { answers[q.id] = v; drawQs() }
    if (q.type === 'long') return h('textarea', { rows: 3 })
    if (q.type === 'yesno' || q.type === 'choice') return h('div', { class: 'cp-pills' }, ...answersOf(q).map((o) => h('button', { type: 'button', 'aria-pressed': String(answers[q.id] === o), onclick: () => set(answers[q.id] === o ? '' : o) }, o)))
    if (q.type === 'dropdown') return h('select', { onchange: (e) => set(e.target.value) }, h('option', { value: '', text: 'Select' }), ...options(answersOf(q).map((o) => [o, o]), answers[q.id] || ''))
    if (q.type === 'multi') return h('div', { class: 'cp-checks' }, ...answersOf(q).map((o) => h('label', {}, h('input', { type: 'checkbox' }), o)))
    if (q.type === 'rating') return h('div', { class: 'cp-rating' }, h('span', { class: 'fine', text: q.options?.[0] || '' }), ...[1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', 'aria-pressed': String(answers[q.id] === String(n)), onclick: () => set(String(n)) }, String(n))), h('span', { class: 'fine', text: q.options?.[1] || '' }))
    if (q.type === 'file') return h('input', { type: 'file', disabled: true })
    return h('input', { type: q.type === 'number' ? 'number' : q.type === 'date' ? 'date' : 'text' })
  }
  const drawQs = () => fill(qBox, ...form.questions.filter(visible).map((q) => h('label', { class: `cp-f${q.type === 'long' || Q_LISTED.includes(q.type) || q.type === 'rating' ? ' wide' : ''}${q.showIf ? ' follow' : ''}` },
    h('span', { text: `${q.label || 'Untitled question'}${q.required ? ' *' : ''}` }), input(q), q.help ? h('small', { text: q.help }) : null)))
  drawQs()
  const core = [['Full name *', 'text'], ['Email address *', 'email'],
    ...FORM_FIELD_LABELS.filter(([k]) => (F[k] || 'optional') !== 'hidden').map(([k, l]) => [`${l}${F[k] === 'required' ? ' *' : ''}`, k === 'coverLetter' ? 'long' : 'text'])]
  const meta = [d.department, d.location, d.work_mode, d.employment_type, d.salary].filter(Boolean)
  return h('div', { class: `cand-preview ${device}` },
    h('div', { class: 'cp-ad' },
      d.field ? h('span', { class: 'jpv-field', text: d.field }) : null,
      h('h3', { text: d.title || 'Job title' }),
      meta.length ? h('div', { class: 'jp-meta' }, ...meta.map((t) => h('span', { text: t }))) : null,
      d.closing_date ? h('p', { class: 'fine', text: `Apply by ${shortDate(d.closing_date)}` }) : null,
      h('p', { class: 'cp-sum', text: d.summary || 'The short summary appears here.' }),
      d.description ? h('div', { class: 'cp-text' }, ...d.description.split(/\n{2,}/).map((p) => h('p', { text: p }))) : null,
      list('Key responsibilities', d.responsibilities), list('Minimum qualifications', d.qualifications),
      d.experience ? h('div', {}, h('h4', { text: 'Experience' }), h('p', { text: d.experience })) : null,
      list('Skills', d.skills), list('Competencies', d.competencies), list('What we offer', d.benefits),
      d.reporting_line ? h('p', { class: 'fine', text: `Reports to: ${d.reporting_line}` }) : null),
    h('div', { class: 'cp-form' },
      h('div', { class: 'row-between' }, h('h4', { text: 'Apply for this role' }), h('span', { class: 'cp-time', text: `About ${applyMinutes(F, form.questions)} minutes` })),
      h('div', { class: 'cp-qs' }, ...core.map(([l, t]) => h('label', { class: `cp-f${t === 'long' ? ' wide' : ''}` }, h('span', { text: l }), t === 'long' ? h('textarea', { rows: 3 }) : h('input', { type: t })))),
      form.questions.length ? h('h5', { text: 'About this role' }) : null,
      qBox,
      h('label', { class: 'cp-f wide' }, h('span', { text: `Upload CV${F.cv === 'optional' ? ' (optional)' : ' *'}` }), h('input', { type: 'file', disabled: true })),
      h('label', { class: 'cp-consent' }, h('input', { type: 'checkbox' }), h('span', { text: 'I agree to my details being used for this application, as described in the Privacy Policy. *' })),
      h('span', { class: 'jp-btn', text: 'Send application' })))
}

/** Talks to the vacancy assistant. Returns null (after a message) if it failed. */
async function askAssistant(task, d, extra = {}) {
  const r = rec()
  try {
    return await call('/api/portal/jobs/assist', { method: 'POST', body: JSON.stringify({ task, ...extra,
      job: { title: d.title, field: d.field, department: d.department, location: d.location, workMode: d.work_mode, employmentType: d.employment_type, summary: d.summary,
        description: d.description, responsibilities: d.responsibilities, qualifications: d.qualifications, experience: d.experience, skills: d.skills, competencies: d.competencies },
      lists: { fields: TYPES.cv, employmentTypes: r.employmentTypes, workModes: r.workModes } }) })
  } catch (e) { toast(e.message, true); return null }
}
const sourceNote = (res) => h('p', { class: 'fine assist-src' },
  res.source === 'ai' ? 'Written by AI (Claude). Check every suggestion before using it.' : 'From the built-in role library. Add an AI key in Settings → Hiring process for suggestions written for each vacancy.',
  res.notice ? h('span', { class: 'assist-warn', text: ` ${res.notice}` }) : null)

const JOB_STEPS = [['info', 'Job information'], ['desc', 'Job description'], ['questions', 'Application questions'], ['review', 'Review & preview'], ['publish', 'Publish']]
const AUTOSAVE = ['draft']

/** A vacancy: the guided builder (new and existing), the pipeline and candidate comparison. */
async function renderJobEditor(id) {
  const box = document.getElementById('content')
  const r = rec()
  let res = null
  let clientCos = []
  let job = { title: '', field: '', department: '', location: r.locations?.[0] || 'Nairobi, Kenya', work_mode: r.workModes?.[0] || '', employment_type: r.employmentTypes?.[0] || 'Permanent', salary: '', openings: '',
    summary: '', description: '', responsibilities: '', qualifications: '', education: '', certifications: '', skills: '', benefits: '', reporting_line: '', experience: '', competencies: '', criteria: null,
    screening: null, required_docs: null, ref: '', currency: r.currency || 'KES', salary_min: '', salary_max: '', salary_period: 'month', show_salary: 0,
    hiring_manager: '', recruiter: me(), opening_date: '', interview_from: '', interview_to: '', requested_by: me(), request_reason: '', budget: '', approver: '', client_company_id: null,
    closing_date: '', status: 'draft', questions: null, form_fields: null, form_std: 1 }
  const editable = canManageJobs()
  const [templates, assist] = await Promise.all([
    editable ? call('/api/portal/job-templates').then((x) => x.templates).catch(() => []) : [],
    editable ? call('/api/portal/jobs/assist').catch(() => ({ ai: false, enabled: false })) : { ai: false, enabled: false },
    editable && !state.jobs ? loadJobs() : null,
    editable ? call('/api/clients/companies').then((x) => { clientCos = x.companies }).catch(() => {}) : null,
    id !== 'new' ? call(`/api/portal/jobs/${id}`).then((x) => { res = x; job = x.job }).catch((e) => { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); res = false }) : null,
  ])
  if (res === false || state.page !== 'job') return
  // Opened from "Import a job description": start with what was read.
  const prefilled = id === 'new' && state.jobPrefill ? fromPrefill(state.jobPrefill) : null
  if (prefilled) {
    state.jobPrefill = null
    Object.assign(job, prefilled)
    job.employment_type = nearest(job.employment_type, r.employmentTypes)
    if (job.work_mode) job.work_mode = nearest(job.work_mode, r.workModes)
  }
  let currentId = id === 'new' ? null : Number(id)
  const isNew = () => currentId === null
  const autosaves = () => isNew() || AUTOSAVE.includes(job.status)
  const draft = { ...job, questions: job.questions ? JSON.parse(JSON.stringify(job.questions)) : null, form_fields: job.form_fields ? { ...job.form_fields } : null,
    criteria: job.criteria ? [...job.criteria] : null, form_std: job.form_std !== 0,
    screening: job.screening ? job.screening.map((c) => ({ ...c })) : null, required_docs: job.required_docs ? [...job.required_docs] : null }
  state.jobStep = state.jobStepFor === (currentId ?? 'new') ? state.jobStep : 'info'
  state.jobStepFor = currentId ?? 'new'
  let dirty = false, saving = false, again = false, timer = null, savedAt = null, saveError = ''

  // ---- saving: drafts save themselves; live vacancies wait for "Save changes" ----
  const saveState = h('span', { class: 'save-state', 'aria-live': 'polite' })
  const saveBar = h('div', { class: 'save-bar', hidden: true })
  const drawSaveState = () => {
    fill(saveState, saving ? 'Saving…' : saveError ? h('span', { class: 'error', text: saveError }) : dirty && autosaves() ? (draft.title.trim() ? 'Unsaved changes' : 'Add a job title to save the draft')
      : savedAt ? `Draft saved ${savedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : autosaves() ? 'Drafts save automatically' : '')
    saveBar.hidden = !(dirty && !autosaves())
  }
  const body = () => ({ title: draft.title, field: draft.field, department: draft.department, location: draft.location, workMode: draft.work_mode, employmentType: draft.employment_type, salary: draft.salary,
    openings: draft.openings, summary: draft.summary, description: draft.description, responsibilities: draft.responsibilities, qualifications: draft.qualifications, skills: draft.skills,
    benefits: draft.benefits, reportingLine: draft.reporting_line, experience: draft.experience, competencies: draft.competencies, criteria: draft.criteria, formStd: draft.form_std,
    closingDate: draft.closing_date, questions: draft.questions, formFields: draft.form_fields,
    ref: draft.ref, education: draft.education, certifications: draft.certifications, currency: draft.currency, salaryMin: draft.salary_min, salaryMax: draft.salary_max,
    salaryPeriod: draft.salary_period, showSalary: !!draft.show_salary, hiringManager: draft.hiring_manager, recruiter: draft.recruiter, openingDate: draft.opening_date,
    interviewFrom: draft.interview_from, interviewTo: draft.interview_to, requestedBy: draft.requested_by, requestReason: draft.request_reason, budget: draft.budget,
    approver: draft.approver, screening: draft.screening, requiredDocs: draft.required_docs, clientCompanyId: draft.client_company_id || null,
    applyMethod: draft.apply_method || 'portal', applyUrl: draft.apply_url, applyEmail: draft.apply_email, applyCv: draft.apply_cv || 'upload', applyForward: draft.apply_forward, applyHook: draft.apply_hook })
  async function persist(status) {
    if (saving) { again = true; return null }
    if (!draft.title.trim()) { drawSaveState(); return null }
    saving = true; saveError = ''; drawSaveState()
    try {
      let out
      if (isNew()) {
        out = await call('/api/portal/jobs', { method: 'POST', body: JSON.stringify({ ...body(), status: status || 'draft' }) })
        currentId = out.id; job = { ...job, ...draft, id: out.id, status: out.status, ref: out.ref }; state.jobStepFor = currentId
        if (!draft.ref) draft.ref = out.ref
        history.replaceState(null, '', `#/jobs/${out.id}`); lastHash = location.hash
      } else {
        out = await call(`/api/portal/jobs/${currentId}`, { method: 'PUT', body: JSON.stringify({ ...body(), status: status || job.status }) })
        job = { ...job, status: out.status }
      }
      dirty = false; savedAt = new Date()
      return out
    } catch (x) { saveError = x.message; return null } finally {
      saving = false; drawSaveState()
      if (again) { again = false; if (dirty) schedule() }
    }
  }
  const schedule = () => { clearTimeout(timer); if (autosaves()) timer = setTimeout(() => persist(), 1200) }
  const touch = () => { dirty = true; drawSaveState(); schedule(); refreshSide() }
  const reopen = async () => { await loadJobs(); renderJobEditor(String(currentId)) }

  const inp = (k, extra = {}) => h('input', { value: draft[k] ?? '', disabled: editable ? null : true, ...extra, oninput: (e) => { draft[k] = e.target.value; touch() } })
  const area = (k, rows, extra = {}) => h('textarea', { rows, disabled: editable ? null : true, ...extra, oninput: (e) => { draft[k] = e.target.value; touch() } }, draft[k] || '')
  const pick = (k, list) => {
    const opts = [...new Set([...(list || []), ...(draft[k] ? [draft[k]] : [])])]
    return h('select', { disabled: editable ? null : true, onchange: (e) => { draft[k] = e.target.value; touch() } }, h('option', { value: '', text: 'Choose…' }), ...opts.map((o) => h('option', { value: o, selected: draft[k] === o ? true : null, text: o })))
  }
  const dl = (idName, list) => h('datalist', { id: idName }, ...(list || []).map((x) => h('option', { value: x })))
  const usingStandard = () => draft.questions === null && draft.form_fields === null
  const currentForm = () => {
    const fields = draft.form_fields || r.formFields || {}
    if (draft.questions === null) return { fields, questions: r.defaultQuestions || [] }
    return { fields, questions: [...(draft.form_std ? (r.defaultQuestions || []).filter((d) => !draft.questions.some((o) => o.id === d.id)) : []), ...draft.questions] }
  }
  const stepEl = h('div', { class: 'job-step' })
  const sideEl = h('aside', { class: 'stack sticky-side' })
  const stepNav = h('ol', { class: 'wiz-steps job-steps' })
  const stepDone = {
    info: () => !!draft.title.trim(),
    desc: () => !!(draft.summary && draft.description),
    questions: () => usingStandard() || (draft.questions || []).every((q) => q.label.trim()),
    review: () => !!(draft.summary && draft.description),
    publish: () => ['open', 'pending', 'approved'].includes(job.status),
  }
  const go = (k) => { state.jobStep = k; drawStep(); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const stepIndex = () => JOB_STEPS.findIndex((s) => s[0] === state.jobStep)

  // ---- the side: a live job card and what's missing ----
  function refreshSide() {
    const missing = [!draft.title.trim() && 'a job title', !draft.summary && 'a short summary', !draft.description && 'the “About the role” text'].filter(Boolean)
    fill(sideEl,
      h('div', { class: 'job-preview' }, h('span', { class: 'fine', text: 'Job card on the Careers page' }),
        h('div', { class: 'jp-card' }, h('span', { class: 'jpv-field', text: draft.field || 'Career field' }), h('b', { text: draft.title || 'Job title' }),
          h('p', { text: draft.summary || 'The short summary appears here.' }),
          h('div', { class: 'jp-meta' }, ...[draft.location, draft.work_mode, draft.employment_type, draft.closing_date ? `Closes ${shortDate(draft.closing_date)}` : ''].filter(Boolean).map((t) => h('span', { text: t }))),
          h('span', { class: 'jp-btn', text: 'Apply' }))),
      h('section', { class: 'panel pad stack-sm' },
        h('div', { class: 'row-between' }, h('b', { text: 'Status' }), h('span', { class: `st job-${job.status}`, text: isNew() ? 'New' : JOB_STATUS[job.status] })),
        h('p', { class: 'fine', text: isNew() ? 'Saved as a draft as soon as it has a title.' : JOB_HINT[job.status] }),
        missing.length ? h('p', { class: 'fine warn-line', text: `Before publishing, add ${missing.join(', ')}.` }) : h('p', { class: 'fine ok-line', text: 'Ready to publish.' }),
        h('p', { class: 'fine', text: `Applying takes about ${applyMinutes(currentForm().fields, currentForm().questions)} minutes.` })))
  }

  function drawStep() {
    // A progress track: a tick only on steps already passed and complete, so nothing ahead looks finished.
    const cur = stepIndex()
    stepNav.dataset.cap = `Step ${cur + 1} of ${JOB_STEPS.length} · ${JOB_STEPS[cur][1]}`
    fill(stepNav, ...JOB_STEPS.map(([k, label], i) => {
      const done = i < cur && stepDone[k]()
      return h('li', { class: [k === state.jobStep ? 'now' : done ? 'done' : '', i <= cur ? 'reached' : ''].filter(Boolean).join(' ') },
        h('button', { type: 'button', title: label, 'aria-current': k === state.jobStep ? 'step' : null, 'aria-label': `Step ${i + 1}: ${label}${done ? ' (done)' : ''}`, onclick: () => go(k) },
          h('span', { class: 'dot', text: done ? '✓' : String(i + 1) }), h('span', { class: 'lbl', text: label })))
    }))
    const i = stepIndex()
    const el = ({ info: stepInfo, desc: stepDesc, questions: stepQuestions, review: stepReview, publish: stepPublish })[state.jobStep]()
    fill(stepEl, el,
      h('div', { class: 'btn-row job-foot' },
        i > 0 ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => go(JOB_STEPS[i - 1][0]) }, `← ${JOB_STEPS[i - 1][1]}`) : h('span'),
        saveState,
        i < JOB_STEPS.length - 1 ? h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => go(JOB_STEPS[i + 1][0]) }, `${JOB_STEPS[i + 1][1]} →`) : h('span')))
    if (!editable) stepEl.querySelectorAll('.job-step-body input, .job-step-body select, .job-step-body textarea, .job-step-body button').forEach((x) => { x.disabled = true })
    drawSaveState(); refreshSide()
  }

  // ---- 1. Job information ----
  const suggestBox = h('div', {})
  let suggestedFor = ''
  async function suggestDetails(auto = false) {
    const title = draft.title.trim()
    if (!title || (auto && (suggestedFor === title || draft.field && draft.department))) return
    suggestedFor = title
    fill(suggestBox, h('p', { class: 'fine assist-busy', text: 'Looking at the job title…' }))
    const s = await askAssistant('suggest', draft)
    if (!s) { fill(suggestBox); return }
    const rows = [['field', 'Career field', s.field], ['department', 'Department', s.department], ['employment_type', 'Employment type', s.employmentType], ['work_mode', 'Work arrangement', s.workMode]].filter(([k, , v]) => v && v !== draft[k])
    const skillsNew = (s.skills || []).filter((x) => !fromLines(draft.skills || '').includes(x))
    if (!rows.length && !skillsNew.length) { fill(suggestBox, h('p', { class: 'fine', text: 'No new suggestions for this title.' })); return }
    const use = (k, v) => { draft[k] = v; touch(); drawStep() }
    fill(suggestBox, h('div', { class: 'assist-card' },
      h('div', { class: 'row-between' }, h('b', { text: `Suggestions for “${title}”` }), h('button', { class: 'link-btn', type: 'button', onclick: () => fill(suggestBox), text: 'Dismiss' })),
      ...rows.map(([k, label, v]) => h('div', { class: 'assist-row' }, h('span', { class: 'fine', text: label }), h('b', { text: v }), h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => use(k, v) }, 'Use'))),
      skillsNew.length ? h('div', { class: 'assist-row' }, h('span', { class: 'fine', text: 'Skills' }), h('span', { class: 'chips wrap' }, ...skillsNew.map((x) => h('span', { class: 'chip', text: x }))),
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { draft.skills = [...fromLines(draft.skills || ''), ...skillsNew].join('\n'); touch(); toast('Skills added to the job description'); drawStep() } }, 'Add')) : null,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => {
        rows.forEach(([k, , v]) => { draft[k] = v })
        if (skillsNew.length) draft.skills = [...fromLines(draft.skills || ''), ...skillsNew].join('\n')
        touch(); drawStep()
      } }, 'Use all')),
      sourceNote(s)))
  }
  const startFrom = () => {
    const vt = templates.filter((t) => t.kind === 'vacancy')
    const others = (state.jobs || []).filter((j) => j.id !== currentId)
    if (!editable || (!vt.length && !others.length) || draft.title) return null
    const apply = (d) => {
      const map = { title: 'title', field: 'field', department: 'department', location: 'location', workMode: 'work_mode', employmentType: 'employment_type', salary: 'salary', openings: 'openings', summary: 'summary',
        description: 'description', responsibilities: 'responsibilities', qualifications: 'qualifications', skills: 'skills', benefits: 'benefits', reportingLine: 'reporting_line', experience: 'experience', competencies: 'competencies' }
      for (const [from, to] of Object.entries(map)) if (d[from] != null || d[to] != null) draft[to] = d[from] ?? d[to] ?? ''
      if (d.questions !== undefined) draft.questions = d.questions ? JSON.parse(JSON.stringify(d.questions)) : null
      if (d.formFields !== undefined || d.form_fields !== undefined) draft.form_fields = (d.formFields ?? d.form_fields) ? { ...(d.formFields ?? d.form_fields) } : null
      if (d.criteria) draft.criteria = [...d.criteria]
      if (d.formStd !== undefined || d.form_std !== undefined) draft.form_std = (d.formStd ?? d.form_std) !== false && (d.formStd ?? d.form_std) !== 0
      touch(); drawStep(); toast('Filled in. Change anything you need.')
    }
    return h('section', { class: 'start-from' },
      h('span', { class: 'sf-icon', 'aria-hidden': 'true' }, icon('copy')),
      h('div', { class: 'sf-text' }, h('b', { text: 'Save time: start from something you already have' }), h('span', { class: 'fine', text: 'Everything it fills in can be changed afterwards.' })),
      h('div', { class: 'sf-picks' },
        vt.length ? h('label', { class: 'field' }, 'From a template', h('select', { 'aria-label': 'Vacancy template', onchange: (e) => { const t = vt.find((x) => String(x.id) === e.target.value); if (t) apply(t.data) } },
          h('option', { value: '', text: 'Choose a template' }), ...vt.map((t) => h('option', { value: t.id, text: t.name })))) : null,
        others.length ? h('label', { class: 'field' }, 'Copy an earlier vacancy', h('select', { 'aria-label': 'Earlier vacancy', onchange: async (e) => {
          if (!e.target.value) return
          try { const x = await call(`/api/portal/jobs/${e.target.value}`); apply({ ...x.job, title: `${x.job.title}` }) } catch (err) { toast(err.message, true) }
        } }, h('option', { value: '', text: 'Choose a vacancy' }), ...others.map((j) => h('option', { value: j.id, text: `${j.title} (${JOB_STATUS[j.status]})` })))) : null))
  }
  function stepInfo() {
    const title = inp('title', { maxlength: 120, placeholder: 'For example, Payroll Officer', onblur: () => { if (editable && assist.enabled) suggestDetails(true) } })
    const teamPick = (k, empty) => {
      const names = [...new Set([...(state.team || []).map((u) => u.name), ...(draft[k] ? [draft[k]] : [])])]
      return h('select', { disabled: editable ? null : true, onchange: (e) => { draft[k] = e.target.value; touch() } }, h('option', { value: '', text: empty }), ...names.map((n) => h('option', { value: n, selected: draft[k] === n ? true : null, text: n })))
    }
    const showSalary = h('input', { type: 'checkbox', checked: draft.show_salary ? true : null, disabled: editable ? null : true, onchange: (e) => { draft.show_salary = e.target.checked ? 1 : 0; touch() } })
    const section = (heading, text, ...kids) => h('section', { class: 'panel pad stack' }, h('div', {}, h('h3', { text: heading }), text ? h('p', { class: 'fine', text }) : null), ...kids)
    return h('div', { class: 'stack job-step-body' },
      startFrom(),
      section('Job information', 'The basics shown on the job card. Only the title is needed to save a draft.',
        h('div', { class: 'title-row' }, fieldBox('Job title', title),
          editable && assist.enabled ? h('button', { class: 'btn btn-quiet btn-small assist-btn', type: 'button', onclick: () => suggestDetails(false) }, '✨ Suggest details') : null),
        suggestBox,
        h('div', { class: 'grid-form' },
          fieldBox('Reference number', inp('ref', { maxlength: 30, placeholder: 'Given when saved, e.g. VAC-2026-004' }), 'Used in reports and on documents.'),
          fieldBox('Department', inp('department', { list: 'dl-dept', maxlength: 80 })),
          fieldBox('Career field', pick('field', TYPES.cv)),
          fieldBox('Reports to (optional)', inp('reporting_line', { maxlength: 120, placeholder: 'e.g. Finance Manager' })),
          fieldBox('Positions', inp('openings', { type: 'number', min: 1, max: 999, placeholder: '1' })))),
      section('Employment details', null,
        h('div', { class: 'grid-form' },
          fieldBox('Employment type', pick('employment_type', r.employmentTypes)),
          fieldBox('Location', inp('location', { list: 'dl-loc', maxlength: 120 })),
          fieldBox('Work arrangement', pick('work_mode', r.workModes)))),
      section('Compensation', 'The budgeted range. Shown on the website only if you choose to.',
        h('div', { class: 'grid-form' },
          fieldBox('Currency', inp('currency', { maxlength: 6, list: 'dl-cur' })),
          fieldBox('Lowest', inp('salary_min', { inputmode: 'numeric', placeholder: 'e.g. 80000' })),
          fieldBox('Highest', inp('salary_max', { inputmode: 'numeric', placeholder: 'e.g. 100000' })),
          fieldBox('Per', h('select', { disabled: editable ? null : true, onchange: (e) => { draft.salary_period = e.target.value; touch() } }, ...options([['month', 'Month'], ['year', 'Year']], draft.salary_period || 'month')))),
        h('label', { class: 'check' }, showSalary, h('span', { text: 'Show the salary range on the website' })),
        fieldBox('Salary note on the website (optional)', inp('salary', { maxlength: 120, placeholder: 'e.g. Competitive, depending on experience' }), 'Shown instead of the range when filled in.'),
        fieldBox('Benefits', area('benefits', 3, { maxlength: 2000, placeholder: 'One per line, e.g. Medical cover' }))),
      section('Recruitment team', 'Who runs this recruitment. They are kept up to date on approvals and applications.',
        h('div', { class: 'grid-form' },
          fieldBox('Hiring manager', teamPick('hiring_manager', 'Choose…'), 'The manager the new person will work for.'),
          fieldBox('Recruitment officer', teamPick('recruiter', 'Choose…'), 'Runs screening and interviews. Reports group vacancies by this person.'))),
      section('Recruitment timeline', null,
        h('div', { class: 'grid-form' },
          fieldBox('Opening date', inp('opening_date', { type: 'date' })),
          fieldBox('Application deadline', inp('closing_date', { type: 'date', min: isoDate(0) }), 'The vacancy leaves the website after this day.'),
          fieldBox('Interviews from', inp('interview_from', { type: 'date' })),
          fieldBox('Interviews until', inp('interview_to', { type: 'date' })))),
      dl('dl-dept', r.departments), dl('dl-loc', r.locations), dl('dl-cur', ['KES', 'USD', 'EUR', 'GBP', 'UGX', 'TZS', 'RWF']))
  }

  // ---- 2. Job description ----
  const writeBox = h('div', {})
  const notes = h('textarea', { rows: 2, maxlength: 1500, placeholder: 'Optional: anything to include, e.g. “handles payroll for 300 staff across 3 sites”' })
  async function writeDescription() {
    if (!draft.title.trim()) { toast('Enter the job title first (step 1).', true); return }
    fill(writeBox, h('p', { class: 'fine assist-busy', text: assist.ai ? 'Writing a draft… this can take up to half a minute.' : 'Looking up the role…' }))
    const s = await askAssistant('describe', draft, { focus: notes.value })
    if (!s) { fill(writeBox); return }
    const FIELDS = [['summary', 'Short summary', false], ['description', 'About the role', false], ['responsibilities', 'Key responsibilities', true], ['qualifications', 'Minimum qualifications', true],
      ['experience', 'Required experience', false], ['skills', 'Technical skills', true], ['competencies', 'Competencies', true]]
    const value = (k, isList) => (isList ? linesOf(s[k]) : s[k] || '')
    const has = (k) => (Array.isArray(s[k]) ? s[k].length > 0 : !!s[k])
    const used = new Set()
    const draw = () => fill(writeBox, h('div', { class: 'assist-card' },
      h('div', { class: 'row-between' }, h('b', { text: 'Suggested description' }), h('button', { class: 'link-btn', type: 'button', onclick: () => fill(writeBox), text: 'Dismiss' })),
      ...FIELDS.filter(([k]) => has(k) && !used.has(k)).map(([k, label, isList]) => h('div', { class: 'assist-block' },
        h('div', { class: 'row-between' }, h('b', { text: label }), h('div', { class: 'btn-row' },
          isList && draft[k] ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { draft[k] = [...fromLines(draft[k]), ...s[k].filter((x) => !fromLines(draft[k]).includes(x))].join('\n'); used.add(k); touch(); drawStep() } }, 'Add to mine') : null,
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { if (draft[k] && !confirm(`Replace what you wrote in “${label}”?`)) return; draft[k] = value(k, isList); used.add(k); touch(); drawStep() } }, draft[k] ? 'Replace mine' : 'Use'))),
        isList ? h('ul', {}, ...s[k].map((x) => h('li', { text: x }))) : h('p', { class: 'pre', text: s[k] }))),
      FIELDS.some(([k]) => !draft[k] && has(k) && !used.has(k)) ? h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => {
        FIELDS.forEach(([k, , isList]) => { if (!draft[k] && value(k, isList)) { draft[k] = value(k, isList); used.add(k) } })
        touch(); drawStep()
      } }, 'Fill the empty fields')) : null,
      sourceNote(s)))
    draw()
  }
  function stepDesc() {
    const crit = h('textarea', { rows: 5, disabled: editable ? null : true, oninput: (e) => {
      const v = fromLines(e.target.value)
      draft.criteria = v.length && linesOf(v) !== linesOf(r.criteria || []) ? v : null; touch()
    } }, linesOf(draft.criteria || r.criteria || []))
    return h('div', { class: 'stack job-step-body' },
      editable && assist.enabled ? h('section', { class: 'panel pad stack assist-panel' },
        h('div', {}, h('h3', { text: '✨ Writing assistant' }), h('p', { class: 'fine', text: 'Drafts the summary, responsibilities, qualifications, experience, skills and competencies from the job title and what you have written. You choose what to use.' })),
        notes,
        h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: writeDescription }, 'Draft the description'),
          h('span', { class: 'fine', text: assist.ai ? 'AI: Claude' : 'Built-in role library' })),
        writeBox) : null,
      h('section', { class: 'panel pad stack' },
        h('div', {}, h('h3', { text: 'Job description' }), h('p', { class: 'fine', text: 'The summary and “About the role” are needed before publishing. Lists: one item per line.' })),
        fieldBox('Short summary', area('summary', 2, { maxlength: 400 }), 'One or two sentences for the job card.'),
        fieldBox('About the role', area('description', 6, { maxlength: 8000 })),
        h('div', { class: 'grid-form' },
          fieldBox('Key responsibilities', area('responsibilities', 6, { maxlength: 4000, placeholder: 'One per line' })),
          fieldBox('Competencies', area('competencies', 6, { maxlength: 2000, placeholder: 'e.g. Attention to detail' })))),
      h('section', { class: 'panel pad stack' },
        h('div', {}, h('h3', { text: 'Requirements' }), h('p', { class: 'fine', text: 'What candidates need. Shown on the website, and used when screening applications. One item per line.' })),
        h('div', { class: 'grid-form' },
          fieldBox('Education', area('education', 3, { maxlength: 2000, placeholder: 'e.g. Bachelor’s degree in Accounting or Finance' })),
          fieldBox('Other qualifications', area('qualifications', 3, { maxlength: 4000, placeholder: 'One per line' })),
          fieldBox('Experience', area('experience', 3, { maxlength: 1000, placeholder: 'e.g. At least 3 years of payroll processing' })),
          fieldBox('Skills', area('skills', 3, { maxlength: 2000, placeholder: 'One per line' })),
          fieldBox('Certifications', area('certifications', 3, { maxlength: 2000, placeholder: 'e.g. CPA (K)' })))),
      screeningCriteriaEditor(),
      h('section', { class: 'panel pad stack' },
        h('div', {}, h('h3', { text: 'Interview scorecard' }), h('p', { class: 'fine', text: 'What interviewers score each candidate on (1 to 5), one per line. Not shown to applicants. Empty: the company defaults from Settings → Hiring process.' })),
        crit))
  }

  function screeningCriteriaEditor() {
    const list = draft.screening || (rec().screening || []).map((c) => ({ ...c }))
    const host = h('div', { class: 'stack-sm' })
    const save = () => { draft.screening = list.filter((c) => c.label.trim()).length ? list : null; touch() }
    const draw = () => fill(host, screenCriteriaRows(list, (redraw) => { save(); if (redraw) draw() }, editable),
      editable && list.length < 12 ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { list.push({ label: '', kind: 'rating' }); draw(); host.querySelector('.crit-edit:last-of-type input')?.focus() } }, '+ Add a criterion') : null)
    draw()
    return h('section', { class: 'panel pad stack' },
      h('div', {}, h('h3', { text: 'Screening criteria' }), h('p', { class: 'fine', text: 'How applications are checked before shortlisting. Must-haves are marked “meets” or “does not meet”; the rest are rated 1 to 5. Not shown to applicants.' })),
      host,
      !draft.screening ? h('p', { class: 'fine', text: 'Using the company defaults from Settings → Hiring process. Change any line to set this vacancy’s own.' }) : null)
  }

  // ---- 3. Application questions ----
  const genBox = h('div', {})
  let genOpen = false
  const gen = { count: 5, level: 'intermediate' }
  async function generateQuestions(focusEl) {
    if (!draft.title.trim()) { toast('Enter the job title first (step 1).', true); return }
    fill(genBox, h('p', { class: 'fine assist-busy', text: assist.ai ? 'Writing questions for this vacancy… this can take up to half a minute.' : 'Looking up the role…' }))
    const s = await askAssistant('questions', draft, { count: gen.count, level: gen.level, focus: focusEl.value })
    if (!s) { fill(genBox); return }
    const pending = s.questions.map((q) => ({ ...q }))
    const source = s.source === 'ai' ? 'ai' : 'library'
    const add = (q) => {
      if (draft.questions.length >= MAX_QUESTIONS) { toast(`A form can have at most ${MAX_QUESTIONS} questions.`, true); return false }
      const main = { id: newQid(), label: q.label, type: q.type, options: q.options || [], required: q.required, preferred: q.preferred || '', source }
      draft.questions.push(main)
      if (q.followUp && draft.questions.length < MAX_QUESTIONS) draft.questions.push({ id: newQid(), label: q.followUp.label, type: q.followUp.type, options: q.followUp.options || [], required: false, preferred: '', showIf: { q: main.id, equals: q.followUp.equals }, source })
      return true
    }
    const draw = () => fill(genBox, pending.length ? h('div', { class: 'assist-card' },
      h('div', { class: 'row-between' }, h('b', { text: `Suggested questions (${pending.length})` }), h('button', { class: 'link-btn', type: 'button', onclick: () => fill(genBox), text: 'Dismiss all' })),
      h('p', { class: 'fine', text: 'Nothing is added until you choose it. Check that each question is relevant to the job and fair to every applicant.' }),
      ...pending.map((q, i) => h('div', { class: 'sugg-q' },
        h('div', { class: 'row-between' }, h('b', { text: `${i + 1}. ${q.label}` }), h('div', { class: 'btn-row' },
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { pending.splice(i, 1); draw() } }, 'Dismiss'),
          h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => { if (add(q)) { pending.splice(i, 1); touch(); drawQuestions(); draw() } } }, 'Add'))),
        h('span', { class: 'fine', text: `${qTypeName(q.type)}${q.required ? ' · required' : ' · optional'}${q.preferred ? ` · prefers “${q.preferred}”` : ''}${q.options?.length && q.type !== 'rating' ? ` · ${q.options.join(' / ')}` : ''}` }),
        q.why ? h('span', { class: 'fine why', text: q.why }) : null,
        q.followUp ? h('span', { class: 'fine follow-note', text: `Follow-up if “${q.followUp.equals}”: ${q.followUp.label}` }) : null)),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => { while (pending.length && add(pending[0])) pending.shift(); touch(); drawQuestions(); draw() } }, 'Add all')),
      sourceNote(s)) : h('p', { class: 'fine ok-line', text: 'All suggestions handled. Review the questions below.' }))
    draw()
  }
  const qHost = h('div', {})
  function drawQuestions() { fill(qHost, questionsEditor(draft.questions, touch)) }
  function setMode(mode) {
    if (mode === 'standard') {
      if (!usingStandard() && (draft.questions || []).length && !confirm('Use the standard company form? The questions you added for this vacancy will be removed.')) return
      draft.questions = null; draft.form_fields = null; genOpen = false
    } else {
      if (usingStandard()) { draft.questions = []; draft.form_fields = { ...(r.formFields || {}) } }
      genOpen = mode === 'generate'
    }
    touch(); drawStep()
  }
  function stepQuestions() {
    const std = r.defaultQuestions || []
    const mode = usingStandard() ? 'standard' : genOpen ? 'generate' : 'custom'
    const modeCard = (k, title, text) => h('button', { type: 'button', class: 'tpl', 'aria-pressed': String(mode === k), onclick: () => setMode(k) }, h('b', { text: title }), h('span', { class: 'fine', text }))
    const ft = templates.filter((t) => t.kind === 'form')
    const focus = h('textarea', { rows: 3, maxlength: 1500 }, [draft.responsibilities, draft.qualifications, draft.skills].filter(Boolean).join('\n').slice(0, 1200))
    const seg = (key, opts) => h('div', { class: 'seg-ctl mini', role: 'group' }, ...opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(gen[key] === v), onclick: (e) => { gen[key] = v; e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))) } }, t)))
    if (!usingStandard()) drawQuestions()
    return h('div', { class: 'stack job-step-body' },
      h('section', { class: 'panel pad stack' },
        h('div', {}, h('h3', { text: 'Application form' }), h('p', { class: 'fine', text: 'Every form starts with the core questions. Add questions for this vacancy to find the right people faster.' })),
        h('div', { class: 'tpl-grid three' },
          modeCard('standard', 'Standard company form', 'The organisation’s default questions, the same for every vacancy.'),
          modeCard('custom', 'Customise for this vacancy', 'Add, remove or change questions for this job only.'),
          modeCard('generate', assist.ai ? 'Generate with AI' : 'Suggest questions', assist.ai ? 'Questions written from this job description. You review them before publishing.' : 'Questions for this kind of role from the built-in library. You review them first.'))),
      usingStandard() ? h('section', { class: 'panel pad stack' },
        h('h3', { text: 'Standard company form' }),
        h('div', { class: 'ff-readonly' }, formFieldsEditor({ ...(r.formFields || {}) }, () => {})),
        std.length ? h('div', {}, h('b', { text: `Plus ${std.length} standard ${std.length === 1 ? 'question' : 'questions'}:` }), h('ul', { class: 'fine' }, ...std.map((q) => h('li', { text: `${q.label} (${qTypeName(q.type)})` })))) : null,
        h('p', { class: 'fine', text: 'Change the standard form in Settings → Hiring process. Published vacancies keep the form they were published with.' })) : null,
      !usingStandard() && genOpen && editable ? h('section', { class: 'panel pad stack assist-panel' },
        h('div', {}, h('h3', { text: assist.ai ? '✨ Generate questions with AI' : '✨ Suggest questions' }),
          h('p', { class: 'fine', text: 'Reads the job title and description, then suggests job-related questions with the best answer type. Nothing is added or published by itself.' })),
        fieldBox('What should the questions assess?', focus, 'Filled in from the responsibilities, qualifications and skills. Change it to focus on what matters most.'),
        h('div', { class: 'gen-opts' },
          h('div', {}, h('span', { class: 'fine', text: 'How many questions' }), seg('count', [[3, '3'], [5, '5'], [8, '8'], [10, '10']])),
          h('div', {}, h('span', { class: 'fine', text: 'Level' }), seg('level', [['entry', 'Entry'], ['intermediate', 'Intermediate'], ['senior', 'Senior']]))),
        h('div', {}, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => generateQuestions(focus) }, 'Generate questions')),
        genBox) : null,
      !usingStandard() ? h('section', { class: 'panel pad stack' },
        h('div', {}, h('h3', { text: 'Core questions' }), h('p', { class: 'fine', text: 'Asked on every application for this vacancy.' })),
        formFieldsEditor(draft.form_fields, touch),
        std.length ? switchRow(`Keep the ${std.length} standard ${std.length === 1 ? 'question' : 'questions'} (recommended)`, `From Settings → Hiring process: ${std.map((q) => q.label).join('; ')}. Asked before the questions below.`, draft.form_std, (v) => { draft.form_std = v; touch() }) : null) : null,
      !usingStandard() ? h('section', { class: 'panel pad stack' },
        h('div', { class: 'row-between' }, h('div', {}, h('h3', { text: 'Questions for this vacancy' }), h('p', { class: 'fine', text: 'Use follow-ups to ask only the people they apply to, for example “How many people have you supervised?” only after “Yes”.' })),
          editable ? h('div', { class: 'btn-row' },
            !genOpen ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { genOpen = true; drawStep() } }, assist.ai ? '✨ Generate with AI' : '✨ Suggest questions') : null,
            ft.length ? h('select', { 'aria-label': 'Add from a template', onchange: (e) => {
              const t = ft.find((x) => String(x.id) === e.target.value); e.target.value = ''
              if (!t) return
              const incoming = (t.data.questions || []).map((q) => ({ ...q, id: newQid(), showIf: null }))
              // Keep follow-ups pointing at their copied parent.
              ;(t.data.questions || []).forEach((q, i) => { if (q.showIf) { const pi = t.data.questions.findIndex((p) => p.id === q.showIf.q); if (pi >= 0) incoming[i].showIf = { q: incoming[pi].id, equals: q.showIf.equals } } })
              const room = MAX_QUESTIONS - draft.questions.length
              draft.questions.push(...incoming.slice(0, room))
              if (t.data.formFields) draft.form_fields = { ...t.data.formFields }
              touch(); drawQuestions(); toast(`Added ${Math.min(room, incoming.length)} questions from “${t.name}”`)
            } }, h('option', { value: '', text: 'Add from a template…' }), ...ft.map((t) => h('option', { value: t.id, text: t.name }))) : null,
            draft.questions.length ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => {
              const name = prompt('Name this form template, e.g. “Finance roles”:', draft.field || draft.title)
              if (!name) return
              try { const x = await call('/api/portal/job-templates', { method: 'POST', body: JSON.stringify({ kind: 'form', name, data: { questions: draft.questions, formFields: draft.form_fields, formStd: draft.form_std } }) }); toast(x.replaced ? 'Template updated' : 'Saved as a template for future vacancies'); templates.push({ id: Date.now(), kind: 'form', name, data: { questions: JSON.parse(JSON.stringify(draft.questions)), formFields: draft.form_fields } }) } catch (err) { toast(err.message, true) }
            } }, 'Save as template') : null) : null),
        qHost) : null,
      applyEditor(),
      requiredDocsEditor())
  }
  // How people apply: the same panel as the quick post and the employer portal (job-posting.js).
  function applyEditor() {
    const col = { applyMethod: 'apply_method', applyUrl: 'apply_url', applyEmail: 'apply_email', applyCv: 'apply_cv', applyForward: 'apply_forward', applyHook: 'apply_hook' }
    return h('section', { class: 'panel pad stack jp' }, applyOptions({ get: (k) => draft[col[k]] || '', set: (k, v) => { draft[col[k]] = v; touch() }, disabled: !editable }))
  }
  function requiredDocsEditor() {
    const chosen = draft.required_docs || []
    const all = [...new Set([...(rec().documents || []), ...chosen])]
    const extra = h('input', { placeholder: 'Another document, e.g. Driving licence', maxlength: 80, disabled: editable ? null : true })
    const toggle = (name, on) => { const set = new Set(draft.required_docs || []); if (on) set.add(name); else set.delete(name); draft.required_docs = [...set]; touch() }
    return h('section', { class: 'panel pad stack' },
      h('div', {}, h('h3', { text: 'Required documents' }), h('p', { class: 'fine', text: 'Documents shortlisted candidates must provide. The team ticks each one off as received and verified on the application.' })),
      h('div', { class: 'check-grid' }, ...all.map((name) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: chosen.includes(name) ? true : null, disabled: editable ? null : true, onchange: (e) => toggle(name, e.target.checked) }), h('span', { text: name })))),
      editable ? h('div', { class: 'btn-row' }, extra, h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { const v = extra.value.trim(); if (v) { toggle(v, true); drawStep() } } }, 'Add')) : null)
  }

  // ---- 4. Review & preview ----
  let device = 'desktop'
  function stepReview() {
    const form = currentForm()
    const reviewed = (draft.questions || []).filter((q) => q.source === 'ai' || q.source === 'library').length
    const checks = [
      [!!draft.title.trim(), 'Job title', true], [!!draft.summary, 'Short summary', true], [!!draft.description, 'About the role', true],
      [!!draft.responsibilities, 'Key responsibilities', false], [!!draft.qualifications, 'Minimum qualifications', false], [!!draft.closing_date, 'Application deadline', false],
      [form.questions.every((q) => q.label.trim()), 'Every question has text', true],
    ]
    const frame = h('div', { class: 'preview-frame' })
    const drawFrame = () => fill(frame, candidatePreview(draft, form, device))
    drawFrame()
    return h('div', { class: 'stack job-step-body' },
      h('section', { class: 'panel pad stack' },
        h('div', {}, h('h3', { text: 'Review' }), h('p', { class: 'fine', text: 'What applicants will see, and anything still missing. Items marked “needed” must be done before publishing.' })),
        h('ul', { class: 'checklist' }, ...checks.map(([ok, label, needed]) => h('li', { class: ok ? 'ok' : needed ? 'bad' : 'warn' }, h('span', { text: ok ? '✓' : needed ? '!' : '–' }), label, !ok ? h('span', { class: 'fine', text: needed ? ' · needed' : ' · recommended' }) : null))),
        reviewed ? h('p', { class: 'fine', text: `${reviewed} question${reviewed === 1 ? '' : 's'} came from suggestions. You added each one; read them once more in the preview.` }) : null,
        h('p', { class: 'fine', text: `Applicants answer ${form.questions.length} question${form.questions.length === 1 ? '' : 's'} besides the core ones. It takes about ${applyMinutes(form.fields, form.questions)} minutes.` })),
      h('section', { class: 'panel pad stack' },
        h('div', { class: 'row-between' }, h('h3', { text: 'Preview as a candidate' }),
          h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'Device' }, ...[['desktop', 'Desktop'], ['mobile', 'Mobile']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(device === k), onclick: (e) => {
            device = k; e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); drawFrame()
          } }, t)))),
        h('p', { class: 'fine', text: 'The form works here: try the answers to see follow-up questions appear. Nothing is sent.' }),
        frame))
  }

  // ---- 5. Publish ----
  async function setStatus(to, note = '') {
    // Save the changes first, then change the status (so approvals are recorded).
    if (dirty || isNew()) {
      const out = await persist()
      if (!out) { if (saveError) toast(saveError, true); else if (!draft.title.trim()) toast('Add a job title first.', true); return }
      if (to === job.status) { toast('Saved'); return reopen() }
    }
    try { const r2 = await call(`/api/portal/jobs/${currentId}/status`, { method: 'POST', body: JSON.stringify({ status: to, note }) }); toast(r2.status === 'pending' ? 'Sent for approval' : r2.status === 'open' ? 'Published on the Careers page' : JOB_STATUS[r2.status]); reopen() } catch (x) { toast(x.message, true) }
  }
  function stepPublish() {
    const btn = (cls, text, onclick) => h('button', { class: `btn ${cls} btn-small`, type: 'button', onclick }, text)
    const st = isNew() ? 'draft' : job.status
    const approver = can('jobs.publish')
    const needsOk = rec().requireApproval !== false
    const actions = editable || approver ? [
      st === 'draft' ? btn('btn-quiet', 'Save draft', async () => { const out = await persist(); if (out) toast('Draft saved'); else if (!draft.title.trim()) toast('Add a job title first.', true) }) : null,
      st === 'draft' && !canPublishJobs() ? btn('btn-primary', 'Submit for approval', () => setStatus('open')) : null,
      st === 'draft' && approver && needsOk ? btn('btn-quiet', 'Approve (publish later)', () => setStatus('approved')) : null,
      st === 'draft' && canPublishJobs() ? btn('btn-primary', 'Publish now', () => setStatus('open')) : null,
      st === 'pending' && approver ? btn('btn-primary', 'Approve', () => { const note = prompt('Approve this vacancy? Add a note for the team (optional):'); if (note !== null) setStatus('approved', note) }) : null,
      st === 'pending' && approver ? btn('btn-quiet', 'Approve and publish', () => setStatus('open')) : null,
      st === 'pending' && (approver || job.created_by === me()) ? btn('btn-quiet', job.created_by === me() && !approver ? 'Take back as a draft' : 'Return for changes', () => {
        const note = prompt(job.created_by === me() && !approver ? 'Take it back as a draft? Add a note (optional):' : 'What should be changed? (sent to the team)') ?? null
        if (note !== null) setStatus('draft', note)
      }) : null,
      st === 'approved' && editable ? btn('btn-primary', 'Publish on the Careers page', () => setStatus('open')) : null,
      st === 'open' && canPublishJobs() ? btn('btn-quiet', 'Pause (hide from the website)', () => setStatus('paused')) : null,
      st === 'paused' && canPublishJobs() ? btn('btn-primary', 'Resume', () => setStatus('open')) : null,
      !isNew() && st === 'open' ? btn('btn-quiet', 'Share and job boards', () => shareVacancy({ ...job, ...draft })) : null,
      !isNew() && st !== 'closed' && (editable || approver) ? btn('btn-quiet danger', 'Close the vacancy…', () => closeVacancy({ ...job, ...draft, id: currentId }, res?.applications || [], reopen)) : null,
      st === 'closed' && editable ? btn('btn-quiet', 'Reopen as a draft', () => setStatus('draft')) : null,
    ].filter(Boolean) : []
    const flow = [['draft', 'Draft'], ['pending', 'Pending approval'], ['approved', 'Approved'], ['open', 'Published'], ['closed', 'Closed']]
    const at = st === 'paused' ? 3 : flow.findIndex((x) => x[0] === st)
    const teamPick = (k) => h('select', { disabled: editable ? null : true, onchange: (e) => { draft[k] = e.target.value; touch() } }, h('option', { value: '', text: k === 'approver' ? 'Anyone who can approve' : 'Choose…' }),
      ...[...new Set([...(state.team || []).map((u) => u.name), ...(draft[k] ? [draft[k]] : [])])].map((n) => h('option', { value: n, selected: draft[k] === n ? true : null, text: n })))
    return h('div', { class: 'stack job-step-body' },
      h('section', { class: 'panel pad stack' },
        h('div', {}, h('h3', { text: 'Approval to recruit' }), h('p', { class: 'fine', text: 'Why this position is needed and who approves it. Sent with the approval request and kept with the vacancy.' })),
        h('div', { class: 'grid-form' },
          fieldBox('Requested by', teamPick('requested_by')),
          fieldBox('Approver', teamPick('approver'), 'Leave empty to ask everyone who can approve vacancies.'),
          fieldBox('Approved budget (optional)', inp('budget', { maxlength: 120, placeholder: 'e.g. KES 1.2M a year' })),
          fieldBox('Client company', h('select', { disabled: editable ? null : true, onchange: (e) => { draft.client_company_id = Number(e.target.value) || null; touch() } },
            h('option', { value: '', text: 'None (our own vacancy)' }),
            ...[...clientCos, ...(draft.client_company_id && !clientCos.some((c) => c.id === draft.client_company_id) ? [{ id: draft.client_company_id, name: 'Linked company' }] : [])]
              .map((c) => h('option', { value: c.id, selected: draft.client_company_id === c.id ? true : null, text: c.users ? `${c.name} (${c.users} in the client portal)` : c.name }))),
            'The client sees this vacancy, and the candidates you share, in the client portal.')),
        fieldBox('Reason for the position', area('request_reason', 3, { maxlength: 2000, placeholder: 'e.g. Replacement for a staff member who resigned; new client contract from March' })),
        job.approved_by ? h('p', { class: 'fine ok-line', text: `Approved by ${job.approved_by} ${agoLong(job.approved_at)}${job.approval_note ? ` · “${job.approval_note}”` : ''}` }) : null,
        !job.approved_by && job.approval_note && st === 'draft' ? h('p', { class: 'fine warn-line', text: `Returned: ${job.approval_note}` }) : null),
      h('section', { class: 'panel pad stack' },
        h('div', {}, h('h3', { text: 'Publish vacancy' }), h('p', { class: 'fine', text: canPublishJobs() ? 'Publishing puts the vacancy on the Careers page straight away.' : 'Submit the vacancy for approval. Once approved, you can publish it.' })),
        h('ol', { class: 'life-flow' }, ...flow.map(([k, label], i) => h('li', { class: i < at ? 'done' : i === at ? 'now' : '' }, h('span', { text: i < at ? '✓' : String(i + 1) }), k === 'open' && st === 'paused' ? 'Paused' : label))),
        h('div', { class: 'row-between' }, h('span', { class: `st job-${st}`, text: isNew() ? 'New draft' : JOB_STATUS[st] }), h('span', { class: 'fine', text: isNew() ? 'Not saved yet' : JOB_HINT[st] })),
        st === 'closed' && job.outcome ? h('p', { class: 'fine', text: `Outcome: ${JOB_OUTCOME[job.outcome] || job.outcome}${job.close_note ? ` · ${job.close_note}` : ''}` }) : null,
        actions.length ? h('div', { class: 'btn-row' }, ...actions) : h('p', { class: 'fine', text: 'You can view this vacancy but not change it.' }),
        h('p', { class: 'fine', text: 'When a vacancy is published, its application form is frozen as a version. Later changes to the standard company form don’t change what its applicants see.' })),
      res?.versions?.length ? h('section', { class: 'panel pad stack-sm' }, h('h3', { text: 'Application form versions' }),
        h('ul', { class: 'mlist' }, ...res.versions.map((v) => h('li', {}, h('div', { class: 'ml-main' }, h('span', { text: `Version ${v.version}${v.version === job.form_version ? ' (live)' : ''}` }), h('span', { class: 'fine', text: `${v.created_by || 'Someone'} · ${full(v.created_at)}` })))))) : null,
      editable ? h('section', { class: 'panel pad stack-sm' }, h('h3', { text: 'Reuse' }),
        h('div', { class: 'btn-row' },
          btn('btn-quiet', 'Save as vacancy template', async () => {
            const name = prompt('Name this vacancy template:', draft.title)
            if (!name) return
            try { const x = await call('/api/portal/job-templates', { method: 'POST', body: JSON.stringify({ kind: 'vacancy', name, data: body() }) }); toast(x.replaced ? 'Template updated' : 'Saved. Choose it under “Start from” on a new vacancy.') } catch (err) { toast(err.message, true) }
          }),
          !isNew() ? btn('btn-quiet', 'Make a copy', async () => { try { const r2 = await call(`/api/portal/jobs/${currentId}/duplicate`, { method: 'POST' }); toast('Copied as a new draft'); dirty = false; location.hash = `#/jobs/${r2.id}` } catch (x) { toast(x.message, true) } }) : null,
          !isNew() && !res?.applications?.length ? btn('btn-quiet danger', 'Delete', async () => {
            if (!confirm(`Delete “${job.title}”? This can’t be undone.`)) return
            try { await call(`/api/portal/jobs/${currentId}`, { method: 'DELETE' }); toast('Vacancy deleted'); dirty = false; location.hash = '#/jobs' } catch (x) { toast(x.message, true) }
          }) : null)) : null)
  }

  fill(saveBar, h('span', { text: job.status === 'open' ? 'Unsaved changes. Saving updates the live vacancy.' : 'You have unsaved changes.' }),
    h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { dirty = false; renderJobEditor(String(currentId)) } }, 'Discard'),
    h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: async () => { const out = await persist(); if (out) { toast('Saved'); reopen() } else if (saveError) toast(saveError, true) } }, 'Save changes'))

  // The employer asked to change the wording of their live vacancy: what it says now, what they want, and Apply / Decline.
  const pendingPanel = () => {
    const list = res?.pendingChanges
    if (!list?.length) return null
    const show = (v) => (v == null || String(v).trim() === '' ? '(empty)' : String(v))
    const decide = (action) => async (e) => {
      if (dirty) { toast('Save or undo your own changes to this vacancy first.', true); return }
      const note = action === 'decline' ? prompt('Decline these changes? Add a note for the record (optional):') : ''
      if (note === null) return
      e.currentTarget.disabled = true
      try {
        await call(`/api/portal/jobs/${currentId}/changes`, { method: 'POST', body: JSON.stringify({ action, note, at: job.pending_changes_at }) })
        toast(action === 'apply' ? 'The changes are on the live vacancy.' : 'Changes declined. The vacancy is unchanged.')
      } catch (x) { toast(x.message, true) }
      reopen()
    }
    return h('section', { class: 'panel pad stack-sm chg-panel' },
      h('div', {},
        h('h3', { text: 'Employer changes waiting for review' }),
        h('p', { class: 'fine', text: `${(job.pending_changes_by || 'The employer').replace(/ \(client\)$/, ' at the employer')} sent these on ${full(job.pending_changes_at)}. The live vacancy keeps its current wording until you apply them.` })),
      h('dl', { class: 'chg-list' }, ...list.flatMap((c) => [
        h('dt', { text: c.label }),
        h('dd', {}, h('div', { class: 'chg-old' }, h('span', { class: 'fine', text: 'Now' }), h('p', { text: show(c.from) })),
          h('div', { class: 'chg-new' }, h('span', { class: 'fine', text: 'Asked for' }), h('p', { text: show(c.to) }))),
      ])),
      canManageJobs() ? h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: decide('apply') }, 'Apply the changes'),
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: decide('decline') }, 'Decline')) : null)
  }
  const builder = h('div', { class: 'stack' }, stepNav, h('div', { class: 'job-edit' }, stepEl, sideEl))
  drawStep()
  if (prefilled) { touch(); toast('Filled in from your import. Check each step before publishing.') }
  const tabs = isNew() ? null : [
    ['pipeline', `Pipeline (${res.applications.length})`, () => pipelineBoard(res, () => renderJobEditor(String(currentId)))],
    ['compare', 'Compare candidates', () => compareCandidates(res, () => renderJobEditor(String(currentId)))],
    ['edit', editable ? 'Edit vacancy' : 'Vacancy details', () => builder],
    ['history', 'History', () => historyList(res.history || [])],
  ]
  fill(box, h('div', { class: 'page' },
    h('a', { class: 'back-link', href: '#/jobs' }, icon('back'), 'Vacancies'),
    pageHead(isNew() ? 'Create a new vacancy' : job.title, isNew() ? 'Five short steps from the job details to publishing. Your draft saves itself as you go.'
      : [job.ref, JOB_STATUS[job.status], job.department, job.location, job.employment_type, job.closing_date ? `Closes ${shortDate(job.closing_date)}` : null].filter(Boolean).join(' · '),
      !isNew() && job.status === 'open' ? h('span', { class: 'st job-open', text: 'Live on the website' }) : null,
      !isNew() && job.status === 'open' ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => shareVacancy(job) }, 'Share') : null,
      !isNew() && res.applications.length ? h('a', { class: 'btn btn-quiet btn-small', href: `#/screening?job=${currentId}` }, 'Screening') : null,
      !isNew() && res.applications.length && (can('analytics.view') || can('jobs.manage') || can('jobs.publish')) ? h('a', { class: 'btn btn-quiet btn-small', href: `#/recruit-reports?job=${currentId}` }, icon('chart'), 'Analytics') : null,
      !isNew() && editable ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => openApplicationModal({ job_id: currentId, onDone: (ref) => { location.hash = `#/${ref}` } }) }, '+ Application') : null,
      !isNew() && editable ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => openTaskModal({ job_id: currentId, kind: 'task', onDone: () => renderJobEditor(String(currentId)) }) }, '+ Task') : null),
    pendingPanel(),
    tabs ? subTabs('job-one', tabs) : builder,
    editable ? saveBar : null))
  window.onbeforeunload = () => (dirty ? true : undefined)
  state.leaveGuard = () => {
    if (!dirty) return true
    if (autosaves() && draft.title.trim()) { clearTimeout(timer); persist(); return true }
    return confirm('Leave without saving this vacancy?')
  }
}

/** Candidates side by side: scorecard averages per criterion. Scores help people decide; nobody is filtered out automatically. */
function compareCandidates(res, redraw) {
  const apps = [...res.applications].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (b.screen_score ?? -1) - (a.screen_score ?? -1) || (b.rating || 0) - (a.rating || 0))
  const crit = res.criteria || []
  const shortOnly = state.compareShort ?? apps.some((a) => a.screen_decision === 'shortlist')
  const shown = shortOnly ? apps.filter((a) => a.screen_decision === 'shortlist') : apps
  if (!apps.length) return h('div', { class: 'empty-hint' }, h('b', { text: 'No applications yet' }), h('span', { class: 'fine', text: 'Candidates appear here once people apply.' }))
  const cell = (v) => h('td', { class: 'c' }, scoreBadge(v))
  const mayOffer = can('recruit.offers') || can('jobs.manage')
  return h('div', { class: 'stack' },
    h('div', { class: 'row-between' },
      h('p', { class: 'fine', text: 'Screening scores and the average of every interviewer’s scorecard (1 to 5). Scores support your decision; they never reject anyone automatically.' }),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: shortOnly ? true : null, onchange: (e) => { state.compareShort = e.target.checked; redraw?.() } }), 'Shortlisted only')),
    shown.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable compare' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Candidate' }), h('th', { text: 'Stage' }), h('th', { class: 'c', text: 'Must-haves' }), h('th', { class: 'c', text: 'Screening' }), h('th', { class: 'c', text: 'Interviews' }),
        ...crit.map((c) => h('th', { class: 'c', text: c })), h('th', { class: 'c', text: 'Scorecards' }), h('th', { text: '' }))),
      h('tbody', {}, ...shown.map((a) => h('tr', {},
        h('td', {}, h('a', { href: `#/${a.ref}`, text: a.name }), ' ', decisionTag(a.screen_decision), a.screening ? h('span', { class: 'tag warn', title: a.screening, text: 'Check' }) : null),
        h('td', {}, stageTag(a.stage)),
        h('td', { class: 'c fine', text: a.screen_musts || '–' }),
        cell(a.screen_score), cell(a.score), ...crit.map((c) => cell(a.scores?.[c] ?? null)),
        h('td', { class: 'c fine', text: a.evaluations || '–' }),
        h('td', {}, a.offer ? offerTag(a.offer) : mayOffer && !['lost', 'closed'].includes(stageList().find((x) => x.key === a.stage)?.status) ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => openSelectModal({ ref: a.ref, name: a.name, job: res.job }) }, 'Select') : null)))))) :
      h('p', { class: 'fine', text: 'No one is shortlisted yet. Shortlist candidates on the Screening page, or untick “Shortlisted only”.' }))
}

/** The pipeline: one column per stage. Drag a card, or use its menu, to move it. */
function pipelineBoard(res, redraw) {
  const apps = res.applications
  const stagesAll = stageList()
  const editable = can('inbox.edit')
  const showFinal = state.showFinal ?? false
  const cols = stagesAll.filter((s) => showFinal || !isFinal(s))
  const move = async (ref, stage) => {
    await moveStage([ref], stage, redraw)
  }
  const finals = stagesAll.filter(isFinal)
  const card = (a) => h('div', { class: `p-card${a.screening ? ' flag' : ''}`, draggable: editable ? 'true' : null, 'data-ref': a.ref,
    ondragstart: (e) => { e.dataTransfer.setData('text/plain', a.ref); e.currentTarget.classList.add('dragging') }, ondragend: (e) => e.currentTarget.classList.remove('dragging') },
  h('a', { href: `#/${a.ref}`, class: 'p-name' }, h('span', { class: 'avatar xs form-cv', text: initials(a.name) }), h('b', { text: a.name })),
  h('div', { class: 'p-meta fine' }, h('span', { text: agoLong(a.created_at) }), a.location ? h('span', { text: a.location }) : null, a.has_cv ? h('span', { title: 'CV attached', text: '📎' }) : null),
  h('div', { class: 'p-foot' }, stars(a.rating), a.score != null ? h('span', { class: `score s${Math.round(a.score)}`, title: `Scorecard average from ${a.evaluations} ${a.evaluations === 1 ? 'person' : 'people'}`, text: a.score.toFixed(1) }) : null, a.owner ? h('span', { class: 'avatar xxs', title: `Owner: ${a.owner}`, text: initials(a.owner) }) : null),
  a.screening ? h('span', { class: 'tag tag-due', title: a.screening, text: 'Check answers' }) : null,
  a.screen_decision || a.offer ? h('div', { class: 'chips-row' }, decisionTag(a.screen_decision), offerTag(a.offer)) : null,
  editable ? stageMover({ name: a.name, current: a.stage, onMove: (k) => move(a.ref, k),
    stages: stagesAll.map((s) => ({ key: s.key, label: s.label, tone: s.status === 'won' ? 'good' : s.status === 'lost' ? 'bad' : s.status === 'closed' ? 'muted' : '' })) }) : null)
  const column = (s) => {
    const list = apps.filter((a) => a.stage === s.key)
    return h('section', { class: `p-col st-${s.status}`, ondragover: (e) => { if (editable) { e.preventDefault(); e.currentTarget.classList.add('over') } }, ondragleave: (e) => e.currentTarget.classList.remove('over'),
      ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('over'); const ref = e.dataTransfer.getData('text/plain'); const a = apps.find((x) => x.ref === ref); if (a && a.stage !== s.key) move(ref, s.key) } },
    h('div', { class: 'p-col-h' }, h('b', { text: s.label }), h('span', { class: 'c', text: list.length })),
    h('div', { class: 'p-cards' }, ...list.map(card), list.length ? null : h('p', { class: 'fine p-empty', text: editable ? 'Drop here' : 'No one' })))
  }
  const finalCounts = finals.map((s) => [s, apps.filter((a) => a.stage === s.key).length])
  return h('div', { class: 'stack' },
    apps.length ? null : h('div', { class: 'status-line' }, res.job.status === 'open' ? 'No applications yet. They appear here as soon as someone applies on the website.' : 'Publish the vacancy to start receiving applications.'),
    h('div', { class: 'row-between' },
      h('div', { class: 'chips-row' }, ...finalCounts.map(([s, n]) => h('span', { class: `tag tag-st-${s.status}`, text: `${s.label} ${n}` }))),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: showFinal ? true : null, onchange: (e) => { state.showFinal = e.target.checked; redraw() } }), 'Show final stages')),
    h('div', { class: 'board' }, ...cols.map(column)),
    res.tasks.length ? h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Coming up' }), h('a', { class: 'fine', href: '#/tasks', text: 'All tasks' })),
      h('ul', { class: 'task-list' }, ...res.tasks.map((t) => taskRow(t, redraw, { compact: true })))) : null)
}

// ---------- Settings → Hiring process ----------
function recruitmentPanels(draft, touch, panel, note) {
  const r = draft.recruitment = JSON.parse(JSON.stringify(draft.recruitment || {}))
  const stagesBox = h('div', { class: 'stage-list' })
  const STATUS_OPTS = [['new', 'New (where applications start)'], ['contacted', 'In touch'], ['in_progress', 'In progress'], ['won', 'Final: success (hired)'], ['lost', 'Final: not successful'], ['closed', 'Final: closed']]
  const drawStages = () => fill(stagesBox,
    ...r.stages.map((s, i) => h('div', { class: 'stage-row' },
      h('span', { class: `dot-st st-${s.status}` }),
      h('input', { value: s.label, maxlength: 40, 'aria-label': `Stage ${i + 1} name`, oninput: (e) => { s.label = e.target.value; touch() } }),
      h('select', { 'aria-label': 'Counts as', onchange: (e) => { s.status = e.target.value; touch(); drawStages() } }, ...options(STATUS_OPTS, s.status)),
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0 ? true : null, onclick: () => { r.stages.splice(i - 1, 0, r.stages.splice(i, 1)[0]); touch(); drawStages() } }, '↑'),
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove', 'aria-label': 'Remove', disabled: r.stages.length <= 2 ? true : null, onclick: () => { r.stages.splice(i, 1); touch(); drawStages() } }, '✕'))),
    r.stages.length < 15 ? h('button', { type: 'button', class: 'btn btn-quiet btn-small', onclick: () => { r.stages.splice(r.stages.findIndex(isFinal) >= 0 ? r.stages.findIndex(isFinal) : r.stages.length, 0, { key: '', label: 'New stage', status: 'in_progress' }); touch(); drawStages() } }, '+ Add a stage') : null)
  drawStages()
  const list = (label, k, help) => fieldBox(label, h('textarea', { rows: 4, oninput: (e) => { r[k] = fromLines(e.target.value); touch() } }, linesOf(r[k])), help)
  return {
    stages: panel('Stages', note, h('div', { class: 'pad stack' },
      h('p', { class: 'fine', text: 'The steps candidates go through, in order. “Counts as” keeps the Inbox and reports right: every stage belongs to New, In touch, In progress or a final outcome.' }),
      stagesBox,
      h('p', { class: 'fine', text: 'Renaming is safe. If you remove a stage, applications in it show the first stage with the same “counts as”.' }))),
    options: panel('Job options', note, h('div', { class: 'pad grid-form' },
      list('Employment types', 'employmentTypes', 'One per line.'), list('Work arrangements', 'workModes', 'For example On-site, Hybrid, Remote.'),
      list('Departments', 'departments', 'Suggested when writing a vacancy.'), list('Locations', 'locations', 'Suggested when writing a vacancy.'),
      list('Application sources', 'sources', 'Where applications come from, for reports. Website applications are “Company website”.'),
      list('Documents to ask for', 'documents', 'Offered as “Required documents” on each vacancy.'))),
    screening: panel('Screening', note, (() => {
      r.screening = (r.screening || []).map((c) => ({ ...c }))
      const host = h('div', {})
      const draw = () => fill(host, screenCriteriaRows(r.screening, (redraw) => { touch(); if (redraw) draw() }),
        r.screening.length < 12 ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { r.screening.push({ label: '', kind: 'rating' }); touch(); draw() } }, '+ Add a criterion') : null)
      draw()
      return h('div', { class: 'pad stack' },
        h('p', { class: 'fine', text: 'How applications are checked before shortlisting, unless a vacancy sets its own. Must-haves are marked “meets” or “does not meet”; the rest are rated 1 to 5.' }),
        host,
        h('p', { class: 'fine', text: 'The screening score is the average of the ratings. It helps compare candidates; the screening officer always makes the decision and records why.' }))
    })()),
    interviews: panel('Interview rounds', note, (() => {
      r.rounds = (r.rounds || []).map((x) => ({ ...x }))
      const host = h('div', { class: 'stack-sm' })
      const draw = () => fill(host, ...r.rounds.map((x, i) => h('div', { class: 'stage-row' },
        h('input', { value: x.label, maxlength: 60, 'aria-label': `Round ${i + 1}`, oninput: (e) => { x.label = e.target.value; touch() } }),
        h('button', { type: 'button', class: 'icon-btn sm', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0 ? true : null, onclick: () => { r.rounds.splice(i - 1, 0, r.rounds.splice(i, 1)[0]); touch(); draw() } }, '↑'),
        h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove', 'aria-label': 'Remove', disabled: r.rounds.length <= 1 ? true : null, onclick: () => { r.rounds.splice(i, 1); touch(); draw() } }, '✕'))),
        r.rounds.length < 10 ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { r.rounds.push({ key: '', label: 'New round' }); touch(); draw() } }, '+ Add a round') : null)
      draw()
      return h('div', { class: 'pad stack' }, h('p', { class: 'fine', text: 'The kinds of interview you hold, in the usual order, for example initial screening, technical, panel and final. A round called “assessment” counts as an assessment or test.' }), host)
    })()),
    offers: panel('Offers and onboarding', note, h('div', { class: 'pad stack' },
      switchRow('Selections need approval', 'Before an offer is prepared, someone who can approve hiring decisions approves the selected candidate. They are notified.', r.offerApproval !== false, (v) => { r.offerApproval = v; touch() }),
      h('div', { class: 'grid-form' }, fieldBox('Usual currency', h('input', { value: r.currency || 'KES', maxlength: 6, oninput: (e) => { r.currency = e.target.value.toUpperCase(); touch() } }))),
      templateStudio({ label: 'Offer letter', sample: () => tplSample(draft), items: () => [{ key: 'letter', label: 'Offer letter', letter: true,
        fields: ['{date}', '{name}', '{first_name}', '{position}', '{department}', '{salary}', '{start_date}', '{expiry_date}', '{company}', '{my_name}'],
        body: [() => r.offerLetter || '', (v) => { r.offerLetter = v; touch() }], hint: 'Each letter can be changed before it is sent.' }] }),
      list('Onboarding checklist', 'onboarding', 'One step per line. Each accepted offer gets this list to tick off.'))),
    candidates: panel('Candidates and privacy', note, h('div', { class: 'pad stack' },
      switchRow('Applicant link', 'Each applicant gets a private page to follow their application, send documents, choose interview times, answer the offer, withdraw, and keep or delete their details. The link is in the confirmation email and in stage emails.', r.applicantLink !== false, (on) => { r.applicantLink = on; touch() }),
      switchRow('Blind screening', 'On the Screening page, names, contact details and personal answers (age, gender, nationality and similar) are hidden until an application is screened. The CV may still show them.', !!r.blindScreening, (on) => { r.blindScreening = on; touch() }),
      fieldBox('Reading CVs', h('select', { onchange: (e) => { r.cvReading = e.target.value; touch() } }, ...options([['auto', 'Read each new CV into the candidate’s profile'], ['manual', 'Only when someone clicks “Read CV”']], r.cvReading || 'auto')),
        'Fills empty profile fields (summary, education, experience, skills, certifications) and makes the CV searchable. Word CVs are read by the portal; PDF CVs need the AI assistant. Nothing personal like age or gender is recorded.'),
      h('p', { class: 'fine', text: 'Exporting or deleting one person’s data on request: open the candidate and use “Their data”. It needs the “Candidate data requests” permission.' }))),
    // Candidate data periods: shown with the other retention periods (Privacy & data → Keeping data).
    keep: panel('Keeping candidate data', note, h('div', { class: 'pad stack' },
      fieldBox('Candidates who didn’t join the talent pool', h('select', { onchange: (e) => { r.candidateMonths = Number(e.target.value); touch() } }, ...options([[0, 'Keep until deleted by hand'], [6, 'Delete 6 months after their last application ends'], [12, 'After 12 months'], [24, 'After 24 months'], [36, 'After 36 months']], r.candidateMonths ?? 12))),
      fieldBox('Candidates who agreed to stay in the talent pool', h('select', { onchange: (e) => { r.poolMonths = Number(e.target.value); touch() } }, ...options([[0, 'Keep until deleted by hand'], [12, '12 months, then ask them'], [24, '24 months, then ask them'], [36, '36 months, then ask them']], r.poolMonths ?? 24)),
        'A month before, they get an email with a “Keep my details” button. People with an open application, and people who were hired, are never deleted automatically.'),
      h('h3', { class: 'sub-h', text: 'Deleting job applications' }),
      h('p', { class: 'fine', text: 'Rules for one application at a time. Open applications and hires are never deleted, by hand or automatically, and nor is an application an invoice points at. Every deletion is recorded in the activity log with its reason.' }),
      deleteRulesEditor(r, touch),
    )),
    appform: panel('Standard application form', note, h('div', { class: 'pad stack' },
      h('p', { class: 'fine', text: 'The company form. The core questions are asked on general CVs and every vacancy; the standard questions on vacancies only (vacancies with their own questions can keep them).' }),
      h('h3', { class: 'sub-h', text: 'Core questions' }),
      formFieldsEditor(r.formFields, touch),
      h('h3', { class: 'sub-h', text: 'Standard questions (vacancies)' }),
      questionsEditor(r.defaultQuestions, touch),
      h('p', { class: 'fine', text: 'Published vacancies keep the form they were published with, so changes here apply to new vacancies and general CVs.' }))),
    assess: panel('Interview scorecard', note, h('div', { class: 'pad stack' },
      h('p', { class: 'fine', text: 'What interviewers score candidates on (1 to 5), unless a vacancy sets its own. One per line, up to 10.' }),
      h('textarea', { rows: 6, oninput: (e) => { r.criteria = fromLines(e.target.value); touch() } }, linesOf(r.criteria || [])),
      h('p', { class: 'fine', text: 'Scores help the team compare candidates on Compare candidates. They never reject anyone automatically.' }))),
    ai: panel('AI assistant', note, aiPanel(r, touch)),
    approval: panel('Approval', note, h('div', { class: 'pad stack' },
      switchRow('Vacancies need approval', 'People without “Approve vacancies and hiring decisions” send vacancies for approval. Once approved, the recruitment team can publish them. Approvers are notified.', r.requireApproval !== false, (v) => { r.requireApproval = v; touch() }),
      h('p', { class: 'fine' }, 'Who can approve is set per role under ', h('a', { href: '#/roles', text: 'Roles and access' }), '.'))),
  }
}

/**
 * Settings → Emails & templates: every email text in one editor. The list folds by kind
 * (confirmations, reply templates, candidate emails, stage emails); you can add as many reply
 * templates as you need, and more than one version of each stage email.
 */
function allEmailsStudio(draft, touch, meta, defs, panel) {
  const r = draft.recruitment = draft.recruitment || {}
  r.emails = { ...(r.emails || {}) }
  r.stageEmails = r.stageEmails || {}
  const se = (k) => (r.stageEmails[k] = r.stageEmails[k] || { on: false, text: '', more: [] })
  const cand = ['{first_name}', '{name}', '{job}', '{company}', '{my_name}']
  const reply = meta.placeholders
  const versionsOf = (get, label, fields, extra = {}) => (get().more || []).map((v, i, l) => ({
    key: `${extra.base}:v${i}`, section: extra.section, sub: true, label: v.name || `Version ${i + 2}`, fields,
    name: (t) => { v.name = t; touch() }, body: [() => v.text, (t) => { v.text = t; touch() }],
    hint: 'Another version of this email. When you move an application, you choose which one to send.',
    remove: () => { l.splice(i, 1); touch() },
  }))
  const items = () => [
    // Sent automatically when the website forms are used
    ...[['confirmContact', 'Contact form'], ['confirmCv', 'CV for the talent pool'], ['confirmApply', 'Job application']].map(([k, label]) => ({
      key: k, section: 'Confirmations', label, sign: true, fields: k === 'confirmApply' ? [...reply, '{job}'] : reply,
      extra: k === 'confirmContact' ? 'What you sent us:\nReference: AVG-1042\nName: {name}\n…' : k === 'confirmApply' ? 'What you sent us:\nReference: {ref}\nName: {name}\nApplying for: {job}\n…' : 'What you sent us:\nReference: {ref}\nName: {name}\n…',
      hint: { confirmContact: 'Sent straight away when someone sends the contact form.', confirmCv: 'Sent straight away when someone sends a CV without choosing a vacancy.', confirmApply: 'Sent straight away when someone applies for a vacancy. {job} is filled with the vacancy’s title.' }[k],
      subject: [() => draft[k].subject, (v) => { draft[k].subject = v; touch() }], body: [() => draft[k].body, (v) => { draft[k].body = v; touch() }],
      restore: () => { draft[k] = JSON.parse(JSON.stringify(defs[k])); touch() } })),
    { key: 'signature', section: 'Confirmations', label: 'Company signature', fields: ['{company}'], body: [() => draft.signature, (v) => { draft.signature = v; touch() }],
      hint: 'Added under confirmations and the emails the portal sends candidates. Emails someone writes in the mailbox use their own signature (My account → Email signature).' },
    // Picked from “Insert a template” when replying
    ...['enquiry', 'cv'].flatMap((f) => draft.templates[f].map((t, i, l) => ({
      key: `${f}:${i}`, section: 'Reply templates', group: f === 'cv' ? 'For CVs and applications' : 'For contact form enquiries', label: t.name, sign: true, fields: reply,
      name: (v) => { t.name = v; touch() }, body: [() => t.body, (v) => { t.body = v; touch() }],
      hint: 'Offered under “Insert a template” when someone replies. The fill-ins are completed for them.',
      remove: () => { l.splice(i, 1); touch() },
      move: (d) => { const j = i + d; if (j < 0 || j >= l.length) return null; l.splice(j, 0, l.splice(i, 1)[0]); touch(); return `${f}:${j}` } }))),
    // Starting texts for emails to candidates
    ...[['invite', 'Interview invitation', ['{round}', '{date}', '{time}', '{place}']], ['shortlist', 'Shortlisted', []], ['regret', 'Not successful', []], ['offer', 'Offer', ['{position}', '{expiry_date}'], 'The offer letter (Hiring process → Offers & onboarding) is added below it.']]
      .map(([k, label, more, hint]) => ({ key: `e:${k}`, section: 'Candidate emails', label, sign: true, fields: [...cand, ...more],
        body: [() => r.emails[k] || '', (v) => { r.emails[k] = v; touch() }], hint: hint || 'The starting text. It can be changed before it is sent.' })),
    // Offered when an application is moved to a stage
    ...(r.stages || []).flatMap((st) => [{
      key: `s:${st.key}`, section: 'Stage emails', label: st.label, sign: true, fields: [...cand, '{ref}', '{status_link}'],
      on: [() => !!se(st.key).on, (v) => { se(st.key).on = v; touch() }], body: [() => se(st.key).text, (v) => { se(st.key).text = v; touch() }],
      hint: `Offered when an application is moved to “${st.label}”. They see it first and can change it, or move without emailing.`,
      addVersion: () => { const e = se(st.key); e.more = e.more || []; if (e.more.length >= 10) { toast('Up to 10 versions of each email.', true); return null }
        e.more.push({ name: `Version ${e.more.length + 2}`, text: e.text || 'Dear {first_name},\n\n\n\nKind regards,\n{my_name}' }); touch(); return `s:${st.key}:v${e.more.length - 1}` },
    }, ...versionsOf(() => se(st.key), st.label, [...cand, '{ref}', '{status_link}'], { base: `s:${st.key}`, section: 'Stage emails' })]),
    { key: 's:_slots', section: 'Stage emails', label: 'Choose an interview time', sign: true, fields: [...cand, '{round}', '{status_link}'],
      body: [() => r.slotEmail || '', (v) => { r.slotEmail = v; touch() }], hint: 'Sent when you offer interview times (Interviews → Offer interview times). The link is where they choose.' },
  ]
  const studio = templateStudio({ label: 'Emails and templates', items, sample: () => tplSample(draft), from: () => `${draft.senderName} <${draft.senderEmail}>`, signature: () => draft.signature,
    adds: ['enquiry', 'cv'].map((f) => ({ section: 'Reply templates', label: f === 'cv' ? '+ New template for CVs' : '+ New template for enquiries', onAdd: () => {
      const l = draft.templates[f]
      if (l.length >= 50) { toast('Up to 50 templates for each form.', true); return null }
      l.push({ name: 'New template', body: 'Dear {first_name},\n\n\n\nKind regards,\n{my_name}' }); touch(); return `${f}:${l.length - 1}`
    } })) })
  return h('div', { class: 'stack' }, studio,
    h('details', { class: 'ts-more' }, h('summary', { text: 'Quick replies: short lines added with one click in the reply box' }), quickRepliesPanel(draft, touch, panel, null)))
}

/** Users & security → Who changes settings: for each group, admins only, settings managers or the whole team. Only admins change it. */
function settingsAccessPanel(draft, touch, panel, note) {
  draft.settingsAccess = { ...(draft.settingsAccess || {}) }
  const admin = state.user?.role === 'admin'
  const box = h('div', { class: 'acc-rows' })
  const draw = () => fill(box, ...SETTINGS_GROUPS.map(([g, label, ic, , , , blurb]) => {
    const fixed = !SHAREABLE.includes(g)
    const cur = draft.settingsAccess[g] || 'managers'
    return h('div', { class: 'acc-row' },
      h('span', { class: 'set-ic' }, icon(ic)),
      h('span', { class: 'acc-text' }, h('b', { text: label }), h('span', { class: 'fine', text: blurb })),
      fixed ? h('span', { class: 'acc-fixed fine', text: g === 'portals' ? 'Admins only (always)' : 'People with API access' })
        : h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': `Who can change ${label}` }, ...SET_ACCESS_LEVELS.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(cur === k), disabled: admin ? null : true,
          onclick: () => { if (k === 'managers') delete draft.settingsAccess[g]; else draft.settingsAccess[g] = k; touch(); draw() } }, t))))
  }))
  draw()
  return panel('Who changes settings', note, h('div', { class: 'pad stack' },
    h('p', { class: 'fine', text: 'Choose who can change each group. Admins only: just admins. Settings managers: people whose role has “Manage settings” (the usual choice). Whole team: everyone who signs in to the portal, for things the team keeps up to date themselves, such as email templates.' }),
    h('p', { class: 'fine', text: 'People who can’t change a group still see it, locked, so they know what is set. Admins can always change everything.' }),
    admin ? null : h('div', { class: 'lock-note' }, icon('lock'), h('span', { text: 'Only an admin can change who changes settings.' })),
    box))
}

// ---------- Settings landing page ----------
async function renderSettingsHome() {
  const box = document.getElementById('content')
  let setup = null
  if (can('settings.manage')) { try { setup = await call('/api/setup') } catch { /* optional */ } }
  if (!state.settings) await loadSettings()
  if (state.page !== 'settings') return
  const groups = settingsAllowed()
  const link = (href, ic, title, text) => h('a', { class: 'set-card', href }, h('span', { class: 'set-ic' }, icon(ic)), h('span', {}, h('b', { text: title }), h('span', { class: 'fine', text })), h('span', { class: 'go', text: '›' }))
  const card = ([key, title, ic, , , , text]) => link(`#/settings/${key}`, ic, title, text)
  const done = setup ? setup.steps.filter((s) => s.done).length : 0
  fill(box, h('div', { class: 'page settings-home' },
    pageHead('Settings', 'Grouped by what you come to do. Search to jump straight to a setting.'),
    settingsFinder(),
    setup && !setup.complete ? h('a', { class: 'setup-banner', href: '#/setup' }, h('span', { class: 'ring', style: `--p:${Math.round((done / setup.steps.length) * 100)}` }, `${done}/${setup.steps.length}`),
      h('span', {}, h('b', { text: 'Finish setting up the portal' }), h('span', { class: 'fine', text: 'A short checklist with the essentials. Each step takes a minute.' })), h('span', { class: 'go', text: '›' })) : null,
    ...SETTINGS_SECTIONS.flatMap(([sec, label]) => {
      const mine = groups.filter((g) => g[5] === sec)
      return mine.length ? [h('h3', { class: 'set-h', text: label }), h('div', { class: 'set-grid' }, ...mine.map(card))] : []
    }),
    // People are managed on their own pages (also in the menu under Admin → Team).
    h('h3', { class: 'set-h', text: 'People' }),
    h('div', { class: 'set-grid' },
      can('users.manage') ? link('#/users', 'users', 'Users', 'Invite people and change their access.') : null,
      can('roles.manage') ? link('#/roles', 'shield', 'Roles and access', 'What each role can see and do.') : null,
      link('#/account', 'users', 'My account', 'Your profile, password and preferences.')),
  ))
}

// ---------- Setup guide ----------
async function renderSetupGuide() {
  const box = document.getElementById('content')
  if (!can('settings.manage')) { fill(box, emptyCard('Only people who manage settings can use the setup guide.')); return }
  let setup
  try { [setup] = await Promise.all([call('/api/setup'), loadSettings()]) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'setup') return
  const s = state.settings.settings
  const saveSetup = async (change, msg) => {
    try { await call('/api/settings', { method: 'PUT', body: JSON.stringify(change) }); await loadSettings(); if (msg) toast(msg); renderSetupGuide() } catch (x) { toast(x.message, true) }
  }
  const markDone = (key) => saveSetup({ setup: { ...s.setup, done: [...new Set([...(s.setup?.done || []), key])] } }, 'Marked as done')
  const open = state.setupOpen ?? setup.steps.find((x) => !x.done)?.key
  // Quick forms for the steps that need only a field or two.
  const inline = {
    organisation: () => {
      const name = h('input', { value: general().portalName || '', maxlength: 60 })
      return h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); saveSetup({ general: { ...general(), portalName: name.value } }, 'Saved').then(() => renderFrame()) } },
        fieldBox('Portal name', name, 'Shown in the menu and in the browser tab.'), h('div', {}, h('button', { class: 'btn btn-primary btn-small', type: 'submit', text: 'Save' })))
    },
    team: () => {
      const sender = h('input', { value: s.senderName || '', maxlength: 80 })
      const team = h('textarea', { rows: 3 }, (s.teamEmails || []).join('\n'))
      return h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); saveSetup({ senderName: sender.value, teamEmails: team.value.split(/[\s,;]+/).filter(Boolean) }, 'Saved') } },
        fieldBox('Sender name', sender, 'People see this name on emails from the portal.'), fieldBox('Team addresses for alerts', team, 'One per line. They get an email for each new submission and the daily digest.'),
        h('div', {}, h('button', { class: 'btn btn-primary btn-small', type: 'submit', text: 'Save' })))
    },
    email: () => h('div', { class: 'stack' },
      h('p', { class: 'fine', text: state.provider === 'log' ? 'The portal is in test mode: emails are saved but not sent. The test still shows that everything else works.' : 'Sends a sample confirmation to your own address.' }),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: async () => {
        try { const res = await call('/api/settings/test', { method: 'POST', body: JSON.stringify({ form: 'enquiry' }) }); toast(res.delivery === 'logged' ? 'Test saved (test mode: not sent)' : `Test email sent to ${res.to}`); renderSetupGuide() } catch (x) { toast(x.message, true) }
      } }, icon('mail'), 'Send a test email'), h('a', { class: 'btn btn-quiet btn-small', href: '#/settings/email', text: 'Email connection' }))),
  }
  fill(box, h('div', { class: 'page narrow' },
    h('a', { class: 'back-link', href: '#/settings' }, icon('back'), 'Settings'),
    pageHead('Set up the portal', `${setup.steps.filter((x) => x.done).length} of ${setup.steps.length} done. Every step can be changed later in Settings.`),
    h('ol', { class: 'setup-steps' }, ...setup.steps.map((st, i) => {
      const isOpen = open === st.key
      return h('li', { class: `setup-step${st.done ? ' done' : ''}${isOpen ? ' open' : ''}` },
        h('button', { class: 'ss-h', type: 'button', 'aria-expanded': String(isOpen), onclick: () => { state.setupOpen = isOpen ? '' : st.key; renderSetupGuide() } },
          h('span', { class: 'ss-n', text: st.done ? '✓' : i + 1 }), h('span', {}, h('b', { text: st.title }), h('span', { class: 'fine', text: st.text })), h('span', { class: 'caret', text: '▾' })),
        isOpen ? h('div', { class: 'ss-b' },
          inline[st.key] ? inline[st.key]() : h('a', { class: 'btn btn-primary btn-small', href: st.link, text: 'Open' }),
          !st.done ? h('button', { class: 'link-btn', type: 'button', onclick: () => markDone(st.key), text: 'Skip / mark as done' }) : null) : null)
    })),
    h('div', { class: 'row-between' },
      h('span', { class: 'fine', text: setup.complete ? 'All done. The portal is ready.' : 'You can come back to this from Settings.' }),
      h('button', { class: 'link-btn', type: 'button', onclick: () => saveSetup({ setup: { ...s.setup, dismissed: !s.setup?.dismissed } }, s.setup?.dismissed ? 'Shown on the Overview again' : 'Hidden from the Overview'), text: s.setup?.dismissed ? 'Show it on the Overview' : 'Hide it from the Overview' })),
  ))
}

// ---------- the Overview: key figures, the action centre, quick actions and charts ----------
async function loadOverview(spinner = true) {
  const box = document.getElementById('content')
  if (spinner && !state.home) box.replaceChildren(h('p', { class: 'muted', text: 'Loading…' }))
  try {
    const days = state.days || 30
    const [homeData, stats, ov] = await Promise.all([call(`/api/home?days=${days}`), call('/api/stats'), can('analytics.view') ? call(`/api/overview?days=${days}`) : null])
    state.home = homeData
    state.stats = stats
    state.overview = ov
    updateNav()
    if (state.page === 'overview') renderOverview()
  } catch (e) { if (e.message !== 'signed out') toast(e.message, true) }
}

const delta = (cur, prev) => {
  if (prev == null) return null
  if (!prev) return cur ? { text: 'New', cls: 'up' } : { text: 'No change', cls: 'flat' }
  const p = Math.round(((cur - prev) / prev) * 100)
  return { text: `${p > 0 ? '▲' : p < 0 ? '▼' : ''} ${Math.abs(p)}%`, cls: p > 0 ? 'up' : p < 0 ? 'down' : 'flat' }
}

function renderOverview() {
  const d = state.home
  if (!d) return
  const k = d.kpis
  const o = state.overview
  const box = document.getElementById('content')
  const rangeCtl = h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Period' },
    ...[[7, '7 days'], [30, '30 days'], [90, '90 days']].map(([n, text]) => h('button', { type: 'button', 'aria-pressed': String((state.days || 30) === n), onclick: () => { state.days = n; loadOverview(false) } }, text)))
  const kpi = (cls, label, value, sub, href, dl) => h(href ? 'a' : 'div', { class: `kpi ${cls}`, href },
    h('span', { class: 'k', text: label }),
    h('span', { class: 'v' }, String(value), dl ? h('span', { class: `chg ${dl.cls}`, text: dl.text }) : null),
    sub ? h('span', { class: 's', text: sub }) : null)
  const kpis = [
    k.pending ? kpi(k.pending.value ? 'hot' : '', 'Waiting for a reply', k.pending.value, k.pending.oldest ? `Longest: ${k.pending.oldest.name}, ${agoLong(k.pending.oldest.last_inbound_at)}` : 'Everyone has had a reply', '#/inbox?view=needs_reply') : null,
    k.followUps ? kpi(k.followUps.overdue ? 'warn' : '', 'Follow-ups due', k.followUps.value, k.followUps.overdue ? `${k.followUps.overdue} overdue` : 'None overdue', '#/inbox?view=due') : null,
    k.enquiries && !o?.pulse ? kpi('', 'Enquiries', k.enquiries.value, `vs ${k.enquiries.previous} the ${d.days} days before`, '#/contact?view=all', delta(k.enquiries.value, k.enquiries.previous)) : null,
    k.applicants && !o?.pulse ? kpi('', 'Applicants', k.applicants.value, `${k.applicants.active} in progress now`, '#/cvs?view=all', delta(k.applicants.value, k.applicants.previous)) : null,
    k.vacancies ? kpi('', 'Open vacancies', k.vacancies.value, [k.vacancies.pending ? `${k.vacancies.pending} to approve` : '', k.vacancies.closingSoon ? `${k.vacancies.closingSoon} closing this week` : '', k.vacancies.drafts ? `${k.vacancies.drafts} drafts` : ''].filter(Boolean).join(' · ') || 'None closing soon', '#/jobs') : null,
    kpi(k.tasks?.overdue ? 'warn' : '', 'Your tasks', k.tasks?.value ?? 0, [k.tasks?.overdue ? `${k.tasks.overdue} overdue` : '', k.interviews?.value ? `${k.interviews.value} interviews this week` : ''].filter(Boolean).join(' · ') || 'Nothing overdue', '#/tasks'),
  ].filter(Boolean)

  const quick = [
    can('jobs.manage') ? h('button', { class: 'qa', type: 'button', onclick: () => postJob() }, icon('briefcase'), 'Post a job') : null,
    can('contacts.edit') ? h('button', { class: 'qa', type: 'button', onclick: () => openContactModal() }, icon('users'), 'New contact') : null,
    h('button', { class: 'qa', type: 'button', onclick: () => openTaskModal({ onDone: () => loadOverview(false) }) }, icon('check'), 'New task'),
    k.vacancies && (k.vacancies.pending || k.vacancies.drafts) && (can('jobs.publish') || can('jobs.manage')) ? h('a', { class: 'qa', href: '#/jobs', onclick: () => { state.jobFilter = k.vacancies.pending && can('jobs.publish') ? 'pending' : 'draft' } }, icon('rocket'), k.vacancies.pending && can('jobs.publish') ? `Approve vacancies (${k.vacancies.pending})` : `Publish a vacancy (${k.vacancies.drafts})`) : null,
    can('website.edit') ? h('a', { class: 'qa', href: '#/website' }, icon('globe'), 'Edit the website') : null,
  ].filter(Boolean)

  const toneTag = { hot: 'tag-hot', bad: 'tag-bad', due: 'tag-due', new: 'tag-new', soft: '' }
  const when = (w) => (w || '').replace(/(Waiting since|Received) (\d{4}-[\d\-T:.Z]+)/, (_, a, iso) => `${a === 'Received' ? 'Received' : 'Waiting'} ${agoLong(iso)}`).replace(/^(Due|Follow-up|Closes) (\d{4}-\d{2}-\d{2})$/, (_, a, dd) => `${a} ${dateLabel(dd).toLowerCase()}`)
  const action = h('section', { class: 'panel action-centre' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Needs you now' }), h('span', { class: 'fine', text: 'Just yours, most urgent first' })),
    d.groups.length ? h('div', { class: 'ac-groups' }, ...d.groups.map((g) => h('div', { class: 'ac-group' },
      h('div', { class: 'ac-h' }, h('b', { text: g.title }), g.more ? h('a', { class: 'fine', href: g.more, text: 'See all' }) : null),
      h('ul', { class: 'todo' }, ...g.items.map((it) => h('li', {}, h('a', { href: it.link },
        h('span', { class: `avatar sm ${it.form ? `form-${it.form}` : 'task'}`, text: g.key === 'tasks' ? '✓' : g.key === 'approve' || g.key === 'closing' ? '◆' : initials(it.title) }),
        h('span', { class: 't' }, h('b', { text: it.title }), h('span', { text: it.sub })),
        h('span', { class: 'r' }, it.when ? h('span', { class: `tag ${toneTag[it.tone] || ''}`, text: when(it.when) }) : null))))))))
      : h('div', { class: 'empty' }, icon('check'), h('b', { text: 'You’re all caught up.' }), h('span', { class: 'fine', text: 'Nothing is waiting for you. New work appears here as it comes in.' })))

  const setupCard = d.setup && !d.setup.dismissed && !d.setup.complete ? (() => {
    const done = d.setup.steps.filter((s) => s.done).length
    const next = d.setup.steps.find((s) => !s.done)
    return h('a', { class: 'setup-banner', href: '#/setup' }, h('span', { class: 'ring', style: `--p:${Math.round((done / d.setup.steps.length) * 100)}` }, `${done}/${d.setup.steps.length}`),
      h('span', {}, h('b', { text: 'Finish setting up the portal' }), h('span', { class: 'fine', text: `Next: ${next.title}` })), h('span', { class: 'go', text: '›' }))
  })() : null

  fill(box, h('div', { class: 'dash' },
    h('div', { class: 'dash-head' },
      h('div', {}, h('h2', { class: 'dash-title', text: `${greeting()}, ${firstName(me())}` }),
        h('p', { class: 'muted', text: d.groups.length ? `${d.groups.reduce((a, g) => a + g.items.length, 0)} things need you today.` : 'Nothing needs you right now.' })),
      h('div', { class: 'dash-tools' }, o?.pulse ? dashViewCtl() : null, rangeCtl, can('inbox.export') ? h('a', { class: 'icon-btn', href: '/api/export.csv', title: 'Export CSV', 'aria-label': 'Export CSV' }, icon('download')) : null)),
    setupCard,
    ...dashSectionsFor(d, o, { kpis, quick, action })))
}

/** The sections of the Overview this person chose (or the version's), leaving out what they can't see. */
function dashSectionsFor(d, o, parts) {
  const p = o?.pulse
  const work = () => [
    p ? h('div', { class: 'sec-h' }, h('h3', { text: 'Your work' }), h('span', { class: 'fine', text: 'What is waiting for you and your team' })) : null,
    h('div', { class: 'kpis' }, ...parts.kpis),
    h('div', { class: 'quick-actions', role: 'group', 'aria-label': 'Quick actions' }, ...parts.quick)]
  const make = {
    pulse: () => (p ? pulseRow(p, o) : null),
    insights: () => (p ? insightsCard(p, o) : null),
    money: () => (p?.finance ? moneyCard(p) : null),
    recruit: () => (o?.business && can('inbox.cv') ? recruitGlance(o) : null),
    website: () => (p ? websiteGlance(p, o) : null),
    system: () => (p ? systemCard(p) : null),
    work,
    board: () => dashBoard(d, o, parts.action),
  }
  // Without analytics only the person's own work shows.
  const keys = p ? dashSections() : ['work', 'board']
  const out = keys.flatMap((k) => { const x = make[k]?.(); return x == null ? [] : [x].flat().filter(Boolean) })
  return out.length ? out : [h('div', { class: 'empty panel pad' }, h('b', { text: 'Nothing chosen to show.' }), h('button', { class: 'link-btn', type: 'button', onclick: customiseDash, text: 'Customise your Overview' }))]
}

// ---------- Overview: sections, versions and the person's own choice ----------

/** The Overview's sections, in their usual order. `need` says when a section has something to show. */
const DASH_SECTIONS = [
  ['pulse', 'The company at a glance', 'Headline numbers with their trend'],
  ['insights', 'Management summary', 'From visitor to hire, key rates and what changed'],
  ['money', 'Money', 'Payments, invoices, what is owed and who pays'],
  ['recruit', 'Recruitment', 'Funnel, busiest vacancies and where applicants come from'],
  ['website', 'Website', 'Visitors and the pages that bring in work'],
  ['system', 'How the portal is used', 'Team activity, sign-ins and emails'],
  ['work', 'Your work', 'Your waiting replies, follow-ups and tasks, and quick actions'],
  ['board', 'Details', 'Needs you now, pipeline, topics and team'],
]
/** Ready-made versions of the Overview. */
const DASH_VIEWS = [
  ['all', 'Everything', DASH_SECTIONS.map((s) => s[0])],
  ['management', 'Management', ['pulse', 'insights', 'money', 'recruit', 'system']],
  ['recruitment', 'Recruitment', ['recruit', 'pulse', 'work', 'board']],
  ['money', 'Money', ['money', 'pulse']],
  ['myday', 'My day', ['work', 'board']],
]
const dashPrefs = () => state.user?.prefs?.dashboard || { view: 'all', order: [], hidden: [] }
/** The sections to show, in order, for the chosen version. */
function dashSections() {
  const p = dashPrefs()
  if (p.view === 'custom') {
    const order = [...p.order, ...DASH_SECTIONS.map((s) => s[0]).filter((k) => !p.order.includes(k))]
    return order.filter((k) => !p.hidden.includes(k))
  }
  return (DASH_VIEWS.find((v) => v[0] === p.view) || DASH_VIEWS[0])[2]
}
async function saveDash(next, message) {
  const before = state.user.prefs
  state.user = { ...state.user, prefs: { ...state.user.prefs, dashboard: { ...dashPrefs(), ...next } } }
  renderOverview()
  try {
    const r = await call('/api/me', { method: 'PATCH', body: JSON.stringify({ prefs: { dashboard: state.user.prefs.dashboard } }) })
    state.user = { ...state.user, ...r.user }
    if (message) toast(message)
  } catch (x) { state.user = { ...state.user, prefs: before }; renderOverview(); toast(x.message, true) }
}
/** Choose which sections show and in what order. */
function customiseDash() {
  const p = dashPrefs()
  const shown = dashSections()
  let order = [...shown, ...DASH_SECTIONS.map((s) => s[0]).filter((k) => !shown.includes(k))]
  let hidden = DASH_SECTIONS.map((s) => s[0]).filter((k) => !shown.includes(k))
  const list = h('ul', { class: 'dash-pick' })
  const draw = () => fill(list, ...order.map((k, i) => {
    const s = DASH_SECTIONS.find((x) => x[0] === k)
    return h('li', { class: hidden.includes(k) ? 'off' : '' },
      h('label', { class: 'dp-main' }, h('input', { type: 'checkbox', checked: !hidden.includes(k), onchange: (e) => { hidden = e.target.checked ? hidden.filter((x) => x !== k) : [...hidden, k]; draw() } }),
        h('span', {}, h('b', { text: s[1] }), h('span', { class: 'fine', text: s[2] }))),
      h('span', { class: 'dp-move' },
        h('button', { class: 'icon-btn sm', type: 'button', disabled: !i, 'aria-label': `Move ${s[1]} up`, onclick: () => { [order[i - 1], order[i]] = [order[i], order[i - 1]]; draw() } }, '↑'),
        h('button', { class: 'icon-btn sm', type: 'button', disabled: i === order.length - 1, 'aria-label': `Move ${s[1]} down`, onclick: () => { [order[i + 1], order[i]] = [order[i], order[i + 1]]; draw() } }, '↓')))
  }))
  draw()
  const close = openModal('Customise your Overview', h('div', { class: 'stack' },
    h('p', { class: 'fine', text: 'Tick what you want to see and move it up or down. Only you see this choice; sections you have no access to stay hidden.' }),
    list,
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { close(); saveDash({ view: 'custom', order, hidden }, 'Your Overview is saved') } }, 'Save my Overview'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close() }, 'Cancel'),
      p.view === 'custom' ? h('button', { class: 'link-btn', type: 'button', onclick: () => { close(); saveDash({ view: 'all', order: [], hidden: [] }, 'Back to the full Overview') } }, 'Reset') : null)))
}
function dashViewCtl() {
  const p = dashPrefs()
  return h('div', { class: 'dash-views' },
    h('label', { class: 'sr-only', for: 'dash-view', text: 'Dashboard version' }),
    h('select', { id: 'dash-view', class: 'dash-view-sel', onchange: (e) => saveDash({ view: e.target.value }) },
      ...options([...DASH_VIEWS.map((v) => [v[0], `${v[1]} view`]), ...(p.view === 'custom' || p.order.length ? [['custom', 'My own view']] : [])], p.view)),
    h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: customiseDash }, icon('gear'), 'Customise'))
}

/** A ring showing a share (0 to 100), with its label under it. */
const rateRing = (label, value, sub) => h('div', { class: 'rate' },
  h('span', { class: 'ring big', style: `--p:${value == null ? 0 : Math.max(0, Math.min(100, value))}` }, value == null ? '–' : `${value}%`),
  h('b', { text: label }), sub ? h('span', { class: 'fine', text: sub }) : null)
const pctOf = (a, b) => (b ? Math.round((a / b) * 100) : null)

/** Management summary: the path from visitor to hire, the key rates, and plain-language highlights. */
function insightsCard(p, o) {
  const m = p.metrics, u = p.usage || {}
  const subs = m.enquiries.value + m.applications.value
  const step = (label, n, href) => h('a', { class: 'flow-step', href }, h('b', { text: n.toLocaleString('en-US') }), h('span', { text: label }))
  const arrow = (rate, what) => h('span', { class: 'flow-arrow', title: what }, h('span', { text: rate == null ? '–' : `${rate}%` }), h('i', { 'aria-hidden': 'true' }))
  const r = o.response || {}
  // Highlights: the biggest movements against the period before, only on numbers big enough to mean something.
  const names = { visitors: 'Website visitors', enquiries: 'Enquiries', applications: 'Job applications', interviews: 'Interviews', hires: 'People placed', clients: 'Clients won', vacancies: 'Vacancies published' }
  const moves = Object.entries(names).map(([k, n]) => ({ n, x: m[k] })).filter(({ x }) => x && x.previous >= 5).map(({ n, x }) => ({ n, ch: Math.round(((x.value - x.previous) / x.previous) * 100), x }))
    .filter((v) => Math.abs(v.ch) >= 10).sort((a, b) => Math.abs(b.ch) - Math.abs(a.ch)).slice(0, 3)
  const notes = [
    ...moves.map((v) => `${v.n} ${v.ch > 0 ? 'rose' : 'fell'} ${Math.abs(v.ch)}% (${v.x.value} against ${v.x.previous}).`),
    r.waiting ? `${r.waiting} ${r.waiting === 1 ? 'submission is' : 'submissions are'} still waiting for a first reply.` : null,
    p.unpaid?.overdue ? `${p.unpaid.overdue} ${p.unpaid.overdue === 1 ? 'invoice is' : 'invoices are'} overdue.` : null,
    u.emailsFailed ? `${u.emailsFailed} ${u.emailsFailed === 1 ? 'email' : 'emails'} could not be sent: see Settings → Email.` : null,
    u.activeApplications ? `${u.activeApplications} applications are in progress across ${u.openJobs} open ${u.openJobs === 1 ? 'vacancy' : 'vacancies'}.` : null,
  ].filter(Boolean)
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Management summary' }), h('span', { class: 'fine', text: `Last ${p.days} days` })),
    h('div', { class: 'pad stack' },
      h('div', { class: 'flow', role: 'group', 'aria-label': 'From website visitor to hire' },
        step('Website visitors', m.visitors.value, '#/analytics/website'), arrow(pctOf(subs, m.visitors.value), 'Visitors who sent an enquiry or application'),
        step('Enquiries and applications', subs, '#/analytics/enquiries'), arrow(pctOf(m.interviews.value, m.applications.value), 'Interviews per application'),
        step('Interviews', m.interviews.value, '#/interviews'), arrow(pctOf(m.hires.value, m.interviews.value), 'People placed per interview'),
        step('People placed', m.hires.value, '#/recruit-reports')),
      h('div', { class: 'rates' },
        rateRing('Replied within target', pctOf(r.withinTarget || 0, r.answered || 0), r.targetHours ? `First reply within ${r.targetHours} h` : null),
        rateRing('Interview conversion', pctOf(m.interviews.value, m.applications.value), 'Interviews per application'),
        rateRing('Offers accepted', pctOf(u.offersAccepted || 0, u.offersDecided || 0), u.offersDecided ? `${u.offersAccepted} of ${u.offersDecided} answered` : 'No offers answered'),
        rateRing('Enquiry win rate', o.winRate, 'Won of decided enquiries')),
      notes.length ? h('div', {}, h('h4', { class: 'sub-h', text: 'Worth knowing' }), h('ul', { class: 'biz-notes' }, ...notes.map((n) => h('li', { text: n })))) : null))
}

/** Money: what came in, what is owed and how old it is, how people pay and who pays most. */
function moneyCard(p) {
  const f = p.finance, cur = p.currency
  const kes = (n) => `${cur} ${Math.round(n || 0).toLocaleString('en-US')}`
  const m = p.metrics.revenue
  const ag = f.aging || {}
  const owed = ['current', 'late30', 'late60', 'late90'].reduce((a, k) => a + (ag[k]?.amount || 0), 0)
  const late = ['late30', 'late60', 'late90'].reduce((a, k) => a + (ag[k]?.amount || 0), 0)
  const tile = (label, v, sub, tone) => h('div', { class: `biz-tile${tone ? ` ${tone}` : ''}` }, h('span', { class: 'k', text: label }), h('b', { text: v }), sub ? h('span', { class: 'fine', text: sub }) : null)
  const AG = [['current', 'Not yet due', 'ag-ok'], ['late30', '1–30 days late', 'ag-1'], ['late60', '31–60 days late', 'ag-2'], ['late90', 'Over 60 days late', 'ag-3']]
  const METHOD = { mpesa: 'M-Pesa', card: 'Card', manual: 'Bank or by hand' }
  const series = [{ key: 'paid', label: 'Received', cls: 'cv' }, { key: 'invoiced', label: 'Invoiced', cls: 'enquiry' }]
  return h('section', { class: 'panel biz' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Money' }), h('a', { class: 'fine', href: '#/billing', text: 'Billing' })),
    h('div', { class: 'pad stack' },
      h('div', { class: 'biz-tiles five' },
        tile(`Received, last ${p.days} days`, kes(m?.value), m ? `${kes(m.previous)} the ${p.days} days before` : null),
        tile(`Invoiced, last ${p.days} days`, kes(f.issued?.n), `${f.issued?.c || 0} invoices · ${f.issued?.placements || 0} placements · ${f.issued?.plans || 0} plans`),
        tile('Owed to us now', kes(owed), `${p.unpaid?.n || 0} unpaid invoices`),
        tile('Overdue', kes(late), p.unpaid?.overdue ? `${p.unpaid.overdue} invoices past their due date` : 'Nothing overdue', late ? 'warn' : ''),
        tile('Typical time to pay', f.daysToPay == null ? '–' : `${f.daysToPay} days`, 'From invoice to payment, last 12 months')),
      owed ? h('div', {}, h('h4', { class: 'sub-h', text: 'What is owed, by age' }),
        h('div', { class: 'aging', role: 'img', 'aria-label': AG.map(([k, l]) => `${l}: ${kes(ag[k]?.amount)}`).join(', ') },
          ...AG.filter(([k]) => ag[k]?.amount).map(([k, , c]) => h('span', { class: `ag ${c}`, style: `flex:${ag[k].amount}`, title: kes(ag[k].amount) }))),
        h('div', { class: 'legend ag-legend' }, ...AG.map(([k, l, c]) => h('span', {}, h('i', { class: `ag ${c}` }), `${l}: ${kes(ag[k]?.amount)}`)))) : null,
      h('div', { class: 'biz-grid' },
        h('div', { class: 'biz-chart' },
          h('div', { class: 'biz-h' }, h('div', {}, h('h4', { text: 'Received and invoiced' }), h('span', { class: 'fine', text: 'Each month, last 12 months' })),
            h('div', { class: 'legend' }, ...series.map((s) => h('span', {}, h('i', { class: `sw-${s.cls}` }), s.label)))),
          f.months.some((x) => x.paid || x.invoiced) ? monthChart(f.months, series, 'bar') : h('div', { class: 'biz-empty' }, h('b', { text: 'No invoices yet' }), h('span', { class: 'fine', text: 'Payments and invoices will show here month by month.' }))),
        h('div', { class: 'stack' },
          h('div', { class: 'biz-chart' }, h('div', { class: 'biz-h' }, h('div', {}, h('h4', { text: 'How employers pay' }), h('span', { class: 'fine', text: `Last ${p.days} days` }))),
            f.methods.length ? bizBars(f.methods.map((x) => ({ label: METHOD[x.label] || x.label, n: x.n, note: `${x.c} payments` }))) : h('p', { class: 'fine', text: 'No payments in this period.' })),
          h('div', { class: 'biz-chart' }, h('div', { class: 'biz-h' }, h('div', {}, h('h4', { text: 'Who pays most' }), h('span', { class: 'fine', text: 'Last 12 months' }))),
            f.top.length ? bizBars(f.top.map((x) => ({ label: x.label, n: x.n }))) : h('p', { class: 'fine', text: 'No payments yet.' }))))))
}

/** Recruitment at a glance: funnel, the busiest vacancies (each opens its own analytics) and sources. */
function recruitGlance(o) {
  const b = o.business, f = b.funnel, applied = f[0]?.n || 0
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Recruitment' }), h('a', { class: 'fine', href: '#/recruit-reports', text: 'Recruitment analytics' })),
    h('div', { class: 'pad biz-grid three' },
      h('div', { class: 'biz-chart' }, h('div', { class: 'biz-h' }, h('div', {}, h('h4', { text: 'Hiring funnel' }), h('span', { class: 'fine', text: 'Last 12 months' }))),
        bizBars(f.map((x, i) => ({ label: x.label, n: x.n, note: i && applied ? `${Math.round((x.n / applied) * 100)}%` : null })))),
      h('div', { class: 'biz-chart' }, h('div', { class: 'biz-h' }, h('div', {}, h('h4', { text: 'Busiest vacancies' }), h('span', { class: 'fine', text: 'Choose one for its analytics' }))),
        b.topJobs.length ? h('ul', { class: 'job-links' }, ...b.topJobs.map((j) => h('li', {}, h('a', { href: `#/recruit-reports?job=${j.id}` }, h('span', { text: j.title }), h('b', { text: j.n }), h('span', { class: 'fine', text: j.hired ? `${j.hired} hired` : 'applications' })))))
          : h('p', { class: 'fine', text: 'No applications to vacancies yet.' })),
      h('div', { class: 'biz-chart' }, h('div', { class: 'biz-h' }, h('div', {}, h('h4', { text: 'Where applicants come from' }), h('span', { class: 'fine', text: 'Last 12 months' }))),
        b.sources.length ? bizBars(b.sources.map((x) => ({ label: x.label, n: x.n }))) : h('p', { class: 'fine', text: 'No applications yet.' }))))
}

function websiteGlance(p, o) {
  const v = p.metrics.visitors
  const subs = p.metrics.enquiries.value + p.metrics.applications.value
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Website' }), h('a', { class: 'fine', href: '#/analytics/website', text: 'Website analytics' })),
    h('div', { class: 'pad biz-grid' },
      h('div', { class: 'mini-stats three' },
        h('div', {}, h('span', { text: 'Visitors' }), h('b', { text: v.value.toLocaleString('en-US') })),
        h('div', {}, h('span', { text: 'Sent a form' }), h('b', { text: subs })),
        h('div', {}, h('span', { text: 'Visitors who sent one' }), h('b', { text: v.value ? `${Math.round((subs / v.value) * 1000) / 10}%` : '–' }))),
      h('div', { class: 'biz-chart' }, h('div', { class: 'biz-h' }, h('div', {}, h('h4', { text: 'Pages that bring in work' }), h('span', { class: 'fine', text: `Submissions by page, last ${p.days} days` }))),
        o.pages?.length ? bizBars(o.pages.map((x) => ({ label: x.page, n: x.n })), 'enquiry') : h('p', { class: 'fine', text: 'No submissions in this period.' }))))
}

function systemCard(p) {
  const u = p.usage || {}
  const item = (label, v, sub, tone) => h('div', { class: `sys-item${tone ? ` ${tone}` : ''}` }, h('b', { text: v }), h('span', { text: label }), sub ? h('span', { class: 'fine', text: sub }) : null)
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'How the portal is used' }), can('activity.view') ? h('a', { class: 'fine', href: '#/activity', text: 'Activity log' }) : null),
    h('div', { class: 'pad sys-grid' },
      item('People active', `${u.activeUsers ?? 0} of ${u.users ?? 0}`, 'Did something in the portal'),
      item('Actions recorded', (u.actions ?? 0).toLocaleString('en-US'), 'Replies, moves, edits and more'),
      item('Sign-ins', u.signIns ?? 0, u.failedSignIns ? `${u.failedSignIns} failed attempts` : 'No failed attempts', u.failedSignIns > 5 ? 'warn' : ''),
      item('Emails sent', (u.emailsSent ?? 0).toLocaleString('en-US'), u.emailsFailed ? `${u.emailsFailed} could not be sent` : 'All delivered to the mail service', u.emailsFailed ? 'warn' : '')))
}

// ---------- Overview → the company's pulse: headline numbers with their trend ----------

/** A small trend line with a soft area under it; hover or focus a point to read it. */
function sparkline(values, labels, unitLabel, fmt = (n) => n.toLocaleString('en-US')) {
  const W = 132, H = 40, P = 3
  const max = Math.max(1, ...values)
  const step = values.length > 1 ? (W - P * 2) / (values.length - 1) : 0
  const pt = (v, i) => [P + i * step, H - P - (v / max) * (H - P * 2)]
  const pts = values.map(pt)
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
  const area = `${line}L${pts[pts.length - 1][0].toFixed(1)},${H - P}L${P},${H - P}Z`
  const dot = svgEl('circle', { class: 'sp-dot', r: 3, cx: pts[pts.length - 1][0], cy: pts[pts.length - 1][1] })
  const tip = h('div', { class: 'tip sp-tip', hidden: true })
  const hits = values.map((v, i) => svgEl('rect', { class: 'ch-hit', x: P + i * step - step / 2, y: 0, width: Math.max(step, 6), height: H }))
  const root = svgEl('svg', { class: 'sp-svg', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svgEl('path', { class: 'sp-area', d: area }), svgEl('path', { class: 'sp-line', d: line }), dot, hits)
  const wrap = h('div', { class: 'sp-wrap' }, root, tip)
  hits.forEach((r, i) => {
    r.addEventListener('mouseenter', () => {
      dot.setAttribute('cx', pts[i][0]); dot.setAttribute('cy', pts[i][1])
      fill(tip, h('b', { text: fmt(values[i]) }), ` ${unitLabel(labels[i])}`)
      tip.hidden = false
      tip.style.left = `${(pts[i][0] / W) * 100}%`
    })
    r.addEventListener('mouseleave', () => { tip.hidden = true; const l = pts[pts.length - 1]; dot.setAttribute('cx', l[0]); dot.setAttribute('cy', l[1]) })
  })
  return wrap
}

function pulseRow(p, o) {
  const m = p.metrics
  const week = p.unit === 'week'
  const when = (d) => (week ? `in the week of ${shortDate(d)}` : `on ${shortDate(d)}`)
  const kes = (n) => `${p.currency} ${Math.round(n).toLocaleString('en-US')}`
  const hrs = o.response?.medianHours
  const tile = (key, label, href, sub, fmt) => {
    const x = m[key]
    if (!x) return null
    const dl = delta(x.value, x.previous)
    return h('a', { class: 'pulse', href, 'aria-label': `${label}: ${fmt ? fmt(x.value) : x.value}, ${x.previous} the period before` },
      h('span', { class: 'k', text: label }),
      h('span', { class: 'v' }, fmt ? fmt(x.value) : x.value.toLocaleString('en-US'), dl ? h('span', { class: `chg ${dl.cls}`, text: dl.text }) : null),
      sparkline(x.series, p.start, when, fmt),
      h('span', { class: 's', text: sub || `${fmt ? fmt(x.previous) : x.previous} the ${p.days} days before` }))
  }
  const tiles = [
    tile('visitors', 'Website visitors', '#/analytics/website'),
    tile('enquiries', 'Enquiries', '#/analytics/enquiries', hrs != null ? `Typical first reply: ${hrs < 1 ? `${Math.round(hrs * 60)} min` : `${Math.round(hrs)} h`}` : null),
    tile('applications', 'Job applications', '#/recruit-reports'),
    tile('interviews', 'Interviews', '#/interviews'),
    tile('hires', 'People placed', '#/recruit-reports', o.recruitment?.medianDaysToHire != null ? `Typical time to hire: ${o.recruitment.medianDaysToHire} days` : null),
    tile('clients', 'Clients won', '#/analytics/enquiries', o.winRate != null ? `Win rate: ${o.winRate}% of decided enquiries` : null),
    tile('vacancies', 'Vacancies published', '#/jobs'),
    m.revenue ? tile('revenue', 'Payments received', '#/billing', p.unpaid?.n ? `${kes(p.unpaid.total)} unpaid${p.unpaid.overdue ? ` · ${p.unpaid.overdue} overdue` : ''}` : 'No unpaid invoices', kes) : null,
  ].filter(Boolean)
  return h('section', { class: 'pulse-sec', 'aria-label': 'The company at a glance' },
    h('div', { class: 'sec-h' }, h('h3', { text: 'The company at a glance' }), h('span', { class: 'fine', text: `Last ${p.days} days, against the ${p.days} days before · each line is one ${p.unit}` })),
    h('div', { class: 'pulses' }, ...tiles))
}

// ---------- Overview → How we're doing: the company's results so far ----------

const SVG_NS = 'http://www.w3.org/2000/svg'
/** An SVG element: svgEl('path', { d: '…' }, …children). */
function svgEl(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v))
  for (const k of kids.flat()) if (k != null) el.append(k)
  return el
}
const monthName = (ym, long = false) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: long ? 'long' : 'short', ...(long ? { year: 'numeric' } : {}) })
/** A round top for the y-axis, with four steps. */
const niceTop = (max) => { const m = Math.max(4, max); const step = 10 ** Math.floor(Math.log10(m / 4)); const s = [1, 2, 2.5, 5, 10].map((x) => x * step).find((x) => x * 4 >= m); return s * 4 }
const bizChange = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null)

/**
 * Month-by-month chart for one or two counts: lines (trend) or grouped bars (results).
 * series: [{ key, label, cls (colour class: enquiry | cv) }]. Hover or focus shows the month's numbers.
 */
function monthChart(rows, series, kind = 'line', opt = {}) {
  const xs = (r) => (opt.short ? opt.short(r) : monthName(r.month)), xl_ = (r) => (opt.long ? opt.long(r) : monthName(r.month, true))
  const W = opt.width || 420, H = 210, L = 30, R = kind === 'line' ? (opt.width ? 140 : 86) : 8, T = 12, B = 24
  const pw = W - L - R, ph = H - T - B
  const top = niceTop(Math.max(...rows.flatMap((r) => series.map((s) => r[s.key]))))
  const y = (v) => T + ph - (v / top) * ph
  const step = pw / rows.length
  const cx = (i) => L + step * i + step / 2
  const grid = [0, 1, 2, 3, 4].map((k) => { const v = (top / 4) * k; return svgEl('g', {}, svgEl('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: k ? 'ch-grid' : 'ch-base' }), svgEl('text', { x: L - 6, y: y(v) + 4, class: 'ch-ax', 'text-anchor': 'end' }, String(v))) })
  const every = Math.ceil(rows.length / Math.floor(pw / 42))
  const xl = rows.map((r, i) => (i % every ? null : svgEl('text', { x: cx(i), y: H - 6, class: 'ch-ax', 'text-anchor': 'middle' }, xs(r))))
  let marks = []
  if (kind === 'line') {
    marks = series.map((s) => {
      const pts = rows.map((r, i) => [cx(i), y(r[s.key])])
      const last = pts[pts.length - 1]
      return svgEl('g', { class: `ch-s ch-${s.cls}` },
        svgEl('path', { d: pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join(''), class: 'ch-line' }),
        svgEl('circle', { cx: last[0], cy: last[1], r: 4, class: 'ch-dot' }),
        svgEl('text', { x: last[0] + 9, y: last[1] + 4, class: 'ch-end' }, `${s.label} ${rows[rows.length - 1][s.key]}`))
    })
    // keep the two end labels apart
    const ends = marks.map((g) => g.querySelector('.ch-end'))
    if (ends.length === 2) { const [a, b] = ends.map((e) => Number(e.getAttribute('y'))); if (Math.abs(a - b) < 14) { const mid = (a + b) / 2; ends[0].setAttribute('y', a <= b ? mid - 7 : mid + 7); ends[1].setAttribute('y', a <= b ? mid + 7 : mid - 7) } }
  } else {
    const bw = Math.min(18, (step - 10) / series.length - 2)
    marks = rows.map((r, i) => svgEl('g', {}, ...series.map((s, k) => {
      const v = r[s.key]; if (!v) return null
      const x = cx(i) - (series.length * (bw + 2)) / 2 + k * (bw + 2) + 1, yt = y(v), hgt = T + ph - yt, rr = Math.min(4, hgt)
      return svgEl('path', { class: `ch-bar ch-${s.cls}`, d: `M${x},${T + ph}V${yt + rr}Q${x},${yt} ${x + rr},${yt}H${x + bw - rr}Q${x + bw},${yt} ${x + bw},${yt + rr}V${T + ph}Z` })
    })))
  }
  const cross = svgEl('line', { class: 'ch-cross', y1: T, y2: T + ph, x1: 0, x2: 0, visibility: 'hidden' })
  const tip = h('div', { class: 'tip ch-tip', hidden: true })
  const hits = rows.map((r, i) => svgEl('rect', { x: L + step * i, y: T, width: step, height: ph + B, class: 'ch-hit', tabindex: 0, 'aria-label': `${xl_(r)}: ${series.map((s) => `${s.label} ${r[s.key]}`).join(', ')}` }))
  const root = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ch-svg', role: 'img', 'aria-label': `${series.map((s) => s.label).join(' and ')} per ${opt.unit || 'month'}` }, grid, xl, marks, cross, hits)
  const wrap = h('div', { class: 'ch-wrap' }, root, tip)
  const show = (i) => {
    const r = rows[i]
    cross.setAttribute('x1', cx(i)); cross.setAttribute('x2', cx(i)); cross.setAttribute('visibility', kind === 'line' ? 'visible' : 'hidden')
    hits.forEach((x, j) => x.classList.toggle('on', j === i))
    fill(tip, h('b', { text: xl_(r) }), ...series.map((s) => h('div', {}, h('i', { class: `sw-${s.cls}` }), `${s.label}  ${r[s.key]}`)))
    tip.hidden = false
    const box = root.getBoundingClientRect(), k = box.width / W
    tip.style.left = `${Math.min(Math.max(cx(i) * k, 70), box.width - 70)}px`
    tip.style.top = `${Math.min(...series.map((s) => y(r[s.key]))) * k}px`
  }
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); hits.forEach((x) => x.classList.remove('on')) }
  hits.forEach((x, i) => { x.addEventListener('mouseenter', () => show(i)); x.addEventListener('focus', () => show(i)); x.addEventListener('mouseleave', hide); x.addEventListener('blur', hide) })
  return wrap
}
const monthTable = (rows, series) => h('table', { class: 'data-table' },
  h('thead', {}, h('tr', {}, h('th', { text: 'Month' }), ...series.map((s) => h('th', { class: 'num', text: s.label })))),
  h('tbody', {}, ...rows.map((r) => h('tr', {}, h('td', { text: monthName(r.month, true) }), ...series.map((s) => h('td', { class: 'num', text: r[s.key] }))))))

/** A horizontal bar list: label, bar, number (and an optional note). */
const bizBars = (items, cls = 'cv') => {
  const max = Math.max(1, ...items.map((x) => x.n))
  return h('ul', { class: 'biz-bars' }, ...items.map((x) => h('li', {},
    h('span', { class: 'lbl', text: x.label }), h('b', { text: x.n }), x.note ? h('span', { class: 'fine note', text: x.note }) : null,
    h('span', { class: 'track', 'aria-hidden': 'true' }, h('span', { class: `fill sw-${cls}`, style: `width:${x.n ? Math.max(3, (x.n / max) * 100) : 0}%` })))))
}

function companyCard(b) {
  const t = b.totals || {}
  const m = b.months
  const cur = m[m.length - 1], prev = m[m.length - 2] || { applications: 0, enquiries: 0 }
  const tile = (label, value, sub, tone) => h('div', { class: `biz-tile${tone ? ` ${tone}` : ''}` }, h('span', { class: 'k', text: label }), h('b', { text: value ?? '–' }), sub ? h('span', { class: 'fine', text: sub }) : null)
  const yoy = (now, before) => (before ? `${now >= before ? '▲' : '▼'} ${Math.abs(bizChange(now, before))}% on last year so far` : `${now} this year`)
  // Plain-language notes, only from numbers big enough to mean something.
  const notes = []
  const best = [...m].sort((a, c) => (c.applications + c.enquiries) - (a.applications + a.enquiries))[0]
  if (best && best.applications + best.enquiries) notes.push(`Busiest month: ${monthName(best.month, true)}, with ${best.applications} applications and ${best.enquiries} enquiries.`)
  const ch = bizChange(prev.applications, m[m.length - 3]?.applications || 0)
  if (ch !== null && (m[m.length - 3]?.applications || 0) >= 10 && Math.abs(ch) < 500) notes.push(`Applications in ${monthName(prev.month, true)} were ${ch >= 0 ? 'up' : 'down'} ${Math.abs(ch)}% on the month before.`)
  if (b.sources[0] && t.applications) notes.push(`Most applications come through ${b.sources[0].label} (${Math.round((b.sources[0].n / b.sources.reduce((a, s) => a + s.n, 0)) * 100)}%).`)
  const f = b.funnel, applied = f[0]?.n || 0
  const iv = f.find((x) => /interview/i.test(x.label))
  if (iv && applied >= 10) notes.push(`${Math.round((iv.n / applied) * 100)}% of applicants reach the ${iv.label.toLowerCase()} stage.`)
  if (t.winRate != null) notes.push(`${t.winRate}% of decided enquiries became clients.`)
  if (!t.hires) notes.push('No hires recorded yet: hires count when an application is moved to the “Hired” stage.')

  const demand = [{ key: 'applications', label: 'Applications', cls: 'cv' }, { key: 'enquiries', label: 'Enquiries', cls: 'enquiry' }]
  const results = [{ key: 'hires', label: 'People placed', cls: 'cv' }, { key: 'clients', label: 'Clients won', cls: 'enquiry' }]
  const chartBox = (title, sub, series, kind) => h('div', { class: 'biz-chart' },
    h('div', { class: 'biz-h' }, h('div', {}, h('h4', { text: title }), h('span', { class: 'fine', text: sub })),
      h('div', { class: 'legend' }, ...series.map((s) => h('span', {}, h('i', { class: `sw-${s.cls}` }), s.label)))),
    state.bizTable ? monthTable(m, series) : m.some((r) => series.some((x) => r[x.key])) ? monthChart(m, series, kind)
      : h('div', { class: 'biz-empty' }, h('b', { text: 'Nothing recorded yet' }), h('span', { class: 'fine', text: series.map((x) => x.label).join(' and ') + ' will show here month by month.' })))
  return h('section', { class: 'panel biz' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'How we’re doing' }), h('span', { class: 'fine', text: `${monthName(m[0].month, true)} to now` })),
    h('div', { class: 'pad stack' },
      h('div', { class: 'biz-tiles' },
        tile('Clients won', t.clients ?? 0, yoy(b.year.clients, b.year.clientsBefore)),
        tile('People placed', t.hires ?? 0, yoy(b.year.hires, b.year.hiresBefore)),
        tile('Enquiry win rate', t.winRate == null ? '–' : `${t.winRate}%`, 'Won ÷ (won + lost)'),
        tile('Applications to hire', t.hireRate == null ? '–' : `${t.hireRate}%`, `${t.hires ?? 0} of ${t.applications ?? 0} applications`),
        tile('Employers', t.companies ?? 0, `${t.employerAccounts ?? 0} with a portal login`),
        tile('Open vacancies', t.openJobs ?? 0, `${t.publishedJobs ?? 0} published in all · ${t.talentPool ?? 0} in the talent pool`)),
      notes.length ? h('ul', { class: 'biz-notes' }, ...notes.slice(0, 4).map((n) => h('li', { text: n }))) : null,
      h('div', { class: 'biz-grid' },
        chartBox('Demand', 'Applications and enquiries each month', demand, 'line'),
        chartBox('Results', 'People placed and clients won each month', results, 'bar')),
      h('div', { class: 'biz-grid three' },
        h('div', { class: 'biz-chart' }, h('div', { class: 'biz-h' }, h('div', {}, h('h4', { text: 'Hiring funnel' }), h('span', { class: 'fine', text: 'Applications in the last 12 months that got at least this far' }))),
          bizBars(f.map((x, i) => ({ label: x.label, n: x.n, note: i && applied ? `${Math.round((x.n / applied) * 100)}%` : null })))),
        h('div', { class: 'biz-chart' }, h('div', { class: 'biz-h' }, h('div', {}, h('h4', { text: 'Where applications come from' }), h('span', { class: 'fine', text: 'Last 12 months' }))),
          b.sources.length ? bizBars(b.sources.map((x) => ({ label: x.label, n: x.n }))) : h('p', { class: 'fine', text: 'No applications yet.' })),
        h('div', { class: 'biz-chart' }, h('div', { class: 'biz-h' }, h('div', {}, h('h4', { text: 'Busiest vacancies' }), h('span', { class: 'fine', text: 'Applications, and how many were hired' }))),
          b.topJobs.length ? bizBars(b.topJobs.map((x) => ({ label: x.title, n: x.n, note: x.hired ? `${x.hired} hired` : null }))) : h('p', { class: 'fine', text: 'No applications to vacancies yet.' }))),
      h('button', { class: 'table-toggle', type: 'button', onclick: () => { state.bizTable = !state.bizTable; renderOverview() }, text: state.bizTable ? 'Show as charts' : 'Show the months as tables' })))
}

/**
 * The Overview's cards in one place: a short list of sections on the left (with a count where
 * it helps), and the one chosen on the right. Nothing to scroll past; the choice is remembered.
 */
function dashBoard(d, o, action) {
  const active = o?.recruitment ? o.recruitment.stages.filter((s) => !['won', 'lost', 'closed'].includes(s.status)).reduce((a, s) => a + s.n, 0) : null
  const secs = [
    o?.business ? ['company', 'How we’re doing', 'chart', null, () => companyCard(o.business)] : null,
    ['now', 'Needs you now', 'check', d.groups.reduce((a, g) => a + g.items.length, 0), () => action],
    o && can('inbox.cv') ? ['recruit', 'Recruitment', 'briefcase', active, () => recruitCard(o)] : null,
    o ? ['trend', 'Submissions', 'chart', o.total, () => trendCard(o)] : null,
    o ? ['pipeline', 'Pipeline', 'inbox', null, () => pipelineCard(o)] : null,
    o && o.types?.length ? ['ask', 'Topics', 'reply', o.types.length, () => askCard(o)] : null,
    o ? ['team', 'Team', 'users', null, () => teamCard(o)] : null,
  ].filter(Boolean)
  let cur = secs.some((x) => x[0] === localStorage.getItem('avg-dash')) ? localStorage.getItem('avg-dash') : secs[0][0]
  const list = h('div', { class: 'db-list', role: 'tablist', 'aria-label': 'Overview sections', 'aria-orientation': 'vertical' })
  const pane = h('div', { class: 'db-pane', role: 'tabpanel' })
  const draw = () => {
    fill(list, ...secs.map(([k, label, ic, n]) => h('button', { type: 'button', role: 'tab', class: 'db-item', 'aria-selected': String(k === cur),
      onclick: () => { cur = k; try { localStorage.setItem('avg-dash', k) } catch { /* private mode */ } draw() },
      onkeydown: (e) => {
        if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
        e.preventDefault()
        const i = secs.findIndex((x) => x[0] === k)
        cur = secs[(i + (e.key === 'ArrowDown' ? 1 : secs.length - 1)) % secs.length][0]
        draw(); list.querySelector('[aria-selected="true"]')?.focus()
      } },
      h('span', { class: 'db-ic' }, icon(ic)), h('span', { class: 'db-name', text: label }), n != null ? h('span', { class: 'db-n', text: String(n) }) : null)))
    fill(pane, secs.find((x) => x[0] === cur)[4]())
  }
  draw()
  return h('div', { class: 'db' }, list, pane)
}

function recruitCard(o) {
  const r = o.recruitment
  const active = r.stages.filter((s) => !['won', 'lost', 'closed'].includes(s.status))
  const max = Math.max(1, ...active.map((s) => s.n))
  const hired = r.stages.filter((s) => s.status === 'won').reduce((a, s) => a + s.n, 0)
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Recruitment' }), h('a', { class: 'fine', href: '#/talent', text: 'Candidates' })),
    h('div', { class: 'pad stack-sm' },
      h('div', { class: 'mini-stats three' },
        h('div', {}, h('span', { text: 'In the pipeline' }), h('b', { text: active.reduce((a, s) => a + s.n, 0) })),
        h('div', {}, h('span', { text: 'Hired (all time)' }), h('b', { text: hired })),
        h('div', {}, h('span', { text: 'Typical time to hire' }), h('b', { text: r.medianDaysToHire == null ? '–' : `${r.medianDaysToHire} days` }))),
      h('ul', { class: 'funnel-list' }, ...active.map((s) => h('li', {}, h('a', { href: `#/talent`, onclick: () => { state.talent = { q: '', field: '', stage: s.key, job: '', rating: '' } } },
        h('span', { class: 'lbl', text: s.label }), h('b', { text: s.n }),
        h('span', { class: 'track', 'aria-hidden': 'true' }, h('span', { class: 'fill sw-cv', style: `width:${s.n ? Math.max(4, (s.n / max) * 100) : 0}%` }))))))))
}

// ---------- contacts: add one, with a duplicate check ----------
function openContactModal(prefill = {}) {
  const v = { name: prefill.name || '', email: '', phone: '', company: '', job_title: '', tags: '' }
  const err = h('div', { class: 'error', role: 'alert' })
  const inp = (k, lbl, extra = {}) => fieldBox(lbl, h('input', { value: v[k], ...extra, oninput: (e) => { v[k] = e.target.value } }))
  let force = false
  const save = h('button', { class: 'btn btn-primary', type: 'submit', text: 'Add contact' })
  const f = h('form', { class: 'stack' },
    h('div', { class: 'grid-form' }, inp('name', 'Name', { required: true, maxlength: 120 }), inp('email', 'Email', { type: 'email', required: true }), inp('phone', 'Phone', { type: 'tel' }),
      inp('company', 'Company', { list: 'company-list-m' }), inp('job_title', 'Job title'), inp('tags', 'Tags (comma separated)')),
    h('datalist', { id: 'company-list-m' }),
    err,
    h('div', { class: 'btn-row' }, save, h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close(), text: 'Cancel' })))
  call('/api/companies').then((r) => fill(f.querySelector('#company-list-m'), ...r.items.map((x) => h('option', { value: x.name })))).catch(() => {})
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); fill(err)
    try {
      const res = await call('/api/contacts', { method: 'POST', body: JSON.stringify({ ...v, force }) })
      close(); toast(`${v.name} added`); location.hash = `#/contacts/${res.id}`
    } catch (x) {
      fill(err, h('span', { text: x.message }), x.data?.existing ? h('a', { href: `#/contacts/${x.data.existing}`, onclick: () => close(), text: ' Open their record' }) : null,
        x.data?.canForce ? h('button', { class: 'link-btn', type: 'button', onclick: () => { force = true; f.requestSubmit() }, text: 'Add anyway' }) : null)
    }
  })
  const close = openModal('New contact', f)
}

// ---------- global search (top bar) ----------
const SEARCH_PAGES = () => [
  ['Overview', '#/', true], ['Inbox', '#/inbox', can('inbox.contact') || can('inbox.cv')], ['Tasks and interviews', '#/tasks', true],
  ['Recruitment overview', '#/recruit', seesRecruit()], ['Vacancies', '#/jobs', can('jobs.view') || can('jobs.manage')], ['New vacancy', '#/jobs/new', can('jobs.manage')], ['Candidates', '#/talent', can('inbox.cv')],
  ['Screening and shortlisting', '#/screening', can('inbox.cv')], ['Interviews and assessments', '#/interviews', seesRecruit()], ['Recruitment calendar', '#/interviews?when=calendar', seesRecruit()],
  ['Offers and selection', '#/offers', can('recruit.offers') || can('jobs.publish')], ['Talent pool', '#/pool', can('inbox.cv')], ['Recruitment analytics', '#/recruit-reports', can('analytics.view') || can('jobs.manage') || can('jobs.publish')],
  ['Contacts', '#/contacts', can('contacts.view')], ['Companies', '#/companies', can('contacts.view')], ['Website content', '#/website', can('website.edit')],
  ['Analytics overview', '#/analytics', can('analytics.view')], ['Website analytics', '#/analytics/website', can('analytics.view')], ['Enquiry analytics', '#/analytics/enquiries', can('analytics.view')],
  ['Team performance', '#/analytics/team', can('analytics.team')], ['Reports and exports', '#/reports', can('reports.export')],
  ['Activity log', '#/activity', can('activity.view')], ['Security events', '#/security', can('audit.security')], ['Users', '#/users', can('users.manage')], ['Roles and access', '#/roles', can('roles.manage')],
  ['Settings', '#/settings', anySettings()], ['Setup guide', '#/setup', can('settings.manage')], ['My account', '#/account', true],
  ...SETTINGS_GROUPS.filter((g) => can(g[4])).map((g) => [`Settings: ${g[1]}`, `#/settings/${g[0]}`, true]),
].filter((x) => x[2])

function globalSearch(input, pop) {
  let active = -1
  let results = []
  const go = (link) => { pop.hidden = true; input.blur(); if (link.startsWith('inbox-q:')) { state.q = link.slice(8); location.hash = inboxHash() ; if (state.page === 'inbox') refresh() } else location.hash = link }
  const draw = (groups, q) => {
    const pages = SEARCH_PAGES().filter(([t]) => t.toLowerCase().includes(q.toLowerCase())).slice(0, 4)
    results = []
    const sec = (title, items) => items.length ? h('div', { class: 'sp-g' }, h('div', { class: 'sp-h', text: title }), ...items.map((it) => {
      const i = results.push(it) - 1
      return h('a', { class: 'sp-i', href: it.link.startsWith('inbox-q:') ? '#' : it.link, 'data-i': i, onmousedown: (e) => { e.preventDefault(); go(it.link) } },
        h('span', { class: 'sp-t' }, h('b', { text: it.title }), it.sub ? h('span', { class: 'fine', text: it.sub }) : null), it.tag ? h('span', { class: 'tag', text: it.tag === 'open' ? 'Published' : it.tag }) : null)
    })) : null
    fill(pop,
      ...groups.map((g) => sec(g.title, g.items)),
      sec('Pages', pages.map(([t, link]) => ({ title: t, sub: '', link }))),
      (can('inbox.contact') || can('inbox.cv')) ? sec('Inbox', [{ title: `Search the inbox for “${q}”`, sub: 'Messages, answers and notes too', link: `inbox-q:${q}` }]) : null,
      results.length ? null : h('p', { class: 'fine sp-empty', text: 'Nothing found.' }))
    active = results.length ? 0 : -1
    mark()
    pop.hidden = false
  }
  const mark = () => pop.querySelectorAll('.sp-i').forEach((el) => el.classList.toggle('on', Number(el.dataset.i) === active))
  input.addEventListener('input', () => {
    const q = input.value.trim()
    clearTimeout(state.gsT)
    if (q.length < 2) { pop.hidden = true; return }
    state.gsT = setTimeout(async () => {
      try { const res = await call(`/api/search?q=${encodeURIComponent(q)}`); if (input.value.trim() === q) draw(res.groups, q) } catch { /* ignore */ }
    }, 180)
  })
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { pop.hidden = true; input.blur() }
    if (pop.hidden || !results.length) { if (e.key === 'Enter' && input.value.trim()) { state.q = input.value.trim(); location.hash = inboxHash() } return }
    if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % results.length; mark() }
    if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + results.length) % results.length; mark() }
    if (e.key === 'Enter' && active >= 0) { e.preventDefault(); go(results[active].link) }
  })
  input.addEventListener('blur', () => setTimeout(() => { pop.hidden = true }, 150))
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2 && pop.childElementCount) pop.hidden = false })
}

// ---------- notification centre ----------
async function loadNotes() {
  try {
    const res = await call('/api/notifications')
    state.notes = res
    const n = document.getElementById('bell-n')
    if (n) { n.hidden = !res.unread; n.textContent = res.unread > 9 ? '9+' : res.unread }
    if (!document.getElementById('bell-pop')?.hidden) drawNotes()
  } catch { /* the bell just stays as it was */ }
}
function drawNotes() {
  const pop = document.getElementById('bell-pop')
  if (!pop) return
  const items = state.notes?.items || []
  const ICON = { assigned: 'users', reply: 'reply', task: 'check', done: 'check', application: 'briefcase', approval: 'rocket', approved: 'rocket', returned: 'back' }
  fill(pop,
    h('div', { class: 'np-h' }, h('b', { text: 'Notifications' }),
      state.notes?.unread ? h('button', { class: 'link-btn', type: 'button', onclick: async () => { await call('/api/notifications/read', { method: 'POST', body: '{}' }).catch(() => {}); loadNotes() }, text: 'Mark all as read' }) : null),
    items.length ? h('ul', { class: 'np-list' }, ...items.map((n) => h('li', { class: n.read_at ? '' : 'unread' },
      h('a', { href: n.link || '#/', onclick: async () => { pop.hidden = true; if (!n.read_at) { await call('/api/notifications/read', { method: 'POST', body: JSON.stringify({ ids: [n.id] }) }).catch(() => {}); loadNotes() } } },
        h('span', { class: 'np-ic' }, icon(ICON[n.kind] || 'inbox')),
        h('span', { class: 'np-t' }, h('b', { text: n.title }), n.body ? h('span', { class: 'fine', text: n.body }) : null, h('span', { class: 'fine', text: agoLong(n.created_at) }))))))
      : h('div', { class: 'empty' }, icon('check'), h('span', { text: 'No notifications yet.' }), h('span', { class: 'fine', text: 'You’ll hear here when something is assigned to you, someone replies, or a vacancy needs you.' })))
}

// ---------- contextual help ----------
const PAGE_HELP = {
  overview: ['The Overview', ['The cards at the top show the numbers that matter, compared with the period before.', '“Needs you now” lists only your work: your tasks and interviews, submissions waiting for your reply and your follow-ups.', 'Use the quick actions to start common jobs in one click.']],
  inbox: ['The Inbox', ['Everything sent through the website forms. Pick a view (Needs reply, Follow-ups…) and open a submission on the right.', 'Keys: J / K to move, X to select, Esc to close.', 'For CVs, the stage shows where the candidate is in recruitment.']],
  tasks: ['Tasks and interviews', ['Tasks belong to one person. Interviews and assessments made from an application are linked to it and appear in its history.', 'Tick a task to finish it; you can undo straight away.']],
  jobs: ['Vacancies', ['Draft → Pending approval → Approved → Published → Closed. Without “Approve vacancies and hiring decisions”, vacancies are sent for approval first.', 'Published vacancies appear on the Careers page within a minute and leave it after the closing date.']],
  job: ['A vacancy', ['Pipeline: drag candidates between stages, or use “Move to…”.', 'Application form: use the standard form from Settings or give this vacancy its own questions.']],
  talent: ['Candidates', ['A candidate is a person; each application is their submission for one vacancy. One line per person, across all their applications.', 'Open someone for their profile, every application, interviews and possible duplicates.']],
  pool: ['Talent pool', ['People worth contacting about future vacancies. Add someone from their candidate profile with “Keep in talent pool”, with a note on what they suit.']],
  candidate: ['A candidate', ['The person’s profile and every application they made. Possible duplicate profiles (same name or phone) can be merged.']],
  recruit: ['Recruitment overview', ['The whole recruitment process at a glance: figures, the pipeline from application to hire, and what is coming up.', 'The lifecycle on the right opens the page for each step.']],
  screening: ['Screening and shortlisting', ['Choose a vacancy, then screen each application against its criteria: must-haves (meets / does not meet) and ratings from 1 to 5.', 'Record the decision and the reason. Shortlisting moves the application to Shortlisted; scores never reject anyone automatically.', 'Select several to assign a screening officer or send the “not successful” email.']],
  interviews: ['Interviews and assessments', ['Each interview has a round, format, panel and questions. Every panel member submits their own scorecard; others’ feedback shows after you submit yours.', 'The calendar shows interviews, interview periods, closing dates, offer expiry and start dates.']],
  offers: ['Offers and selection', ['Pending selection → awaiting approval → offer prepared → offer sent → accepted or declined.', 'Approvers (Approve vacancies and hiring decisions) approve the selection. After acceptance, tick off the onboarding checklist and complete the recruitment.']],
  analytics: ['Analytics', ['Pick a period at the top; every number is compared with the period of the same length just before it.', 'A small “only N” next to a rate means it rests on too few cases to judge.', '“Not counted yet” means the figure is unavailable, which is not the same as zero.']],
  reports: ['Reports and exports', ['Choose a period, department and team member, tick the parts to include, then download for Excel or print to PDF.', 'Reports by email go out at about 08:00 to the addresses you list.']],
  activity: ['Activity log', ['Every action in the portal, newest first. Click an entry for the full details: what changed, from what to what, who did it and from where.', 'Entries can’t be edited or deleted; they are removed only after the retention period in Settings → Data and privacy.']],
  'recruit-reports': ['Recruitment analytics', ['Figures for the period and filters you choose. Time to hire is the median number of days from application to accepted offer.', 'Export the table by vacancy as a spreadsheet.']],
  contacts: ['Contacts', ['One record per email address. Submissions, tasks and emails all appear on the person’s timeline.', 'If two records are the same person, open one and use “Merge”.']],
  contact: ['A contact', ['Everything about this person in one place. Possible duplicates (same phone or name) are shown with a merge button.']],
  settings: ['Settings', ['Everyday settings are first; connection and security settings are under Advanced.', 'Use the setup guide for the essentials.']],
}
function showHelp(btn) {
  const key = PAGE_HELP[state.page] ? state.page : null
  const [title, tips] = key ? PAGE_HELP[key] : ['Help', ['Use the menu on the left to move between parts of the portal.', 'Press / or Ctrl + K to search everything.']]
  const body = h('div', { class: 'stack' }, h('ul', { class: 'help-list' }, ...tips.map((t) => h('li', { text: t }))),
    h('p', { class: 'fine', text: 'Shortcuts: / or Ctrl + K search · J / K move in lists · Esc closes.' }))
  openModal(title, body)
  btn?.blur()
}

/** On a contact who applied: where they are, for which vacancy, their rating and key answers. */
function candidateCard(apps) {
  if (!apps.length) return null
  const latest = apps[0]
  const facts = ['Career field', 'Location', 'Years of experience', 'Highest qualification', 'Salary expectation', 'Notice period', 'LinkedIn or portfolio']
    .map((k) => [k, apps.map((a) => a.details?.[k]).find(Boolean)]).filter(([, v]) => v)
  return h('section', { class: 'panel cand' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Candidate' }), can('inbox.cv') ? h('a', { class: 'fine', href: '#/talent', text: 'All candidates' }) : null),
    h('div', { class: 'pad stack-sm' },
      h('div', { class: 'cand-top' }, stageTag(latest.stage), stars(Math.max(...apps.map((a) => a.rating || 0))),
        h('span', { class: 'fine', text: `${apps.length} ${apps.length === 1 ? 'application' : 'applications'}` })),
      facts.length ? h('dl', { class: 'facts two' }, ...facts.map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', { text: v })))) : null,
      h('ul', { class: 'app-hist' }, ...apps.map((a) => h('li', {}, h('a', { href: `#/${a.ref}`, text: a.job || 'General CV' }), h('span', { class: 'fine', text: `${a.ref} · ${agoLong(a.created_at)}` }), stageTag(a.stage))))))
}

// ---------- scorecards ----------
const RECOMMEND = [['', 'No recommendation yet'], ['strong_yes', 'Strong yes'], ['yes', 'Yes'], ['maybe', 'Maybe'], ['no', 'No']]
/** One application's scorecard: your scores per criterion (1–5), a recommendation and notes, and the team's averages. */
async function loadScorecard(ref, body) {
  let r
  try { r = await call(`/api/enquiries/${ref}/evaluation`) } catch (x) { fill(body, h('p', { class: 'fine', text: x.message })); return }
  const canScore = can('inbox.edit') || can('jobs.manage')
  const mine = { scores: { ...(r.mine?.scores || {}) }, recommendation: r.mine?.recommendation || '', notes: r.mine?.notes || '' }
  const others = r.evaluations.filter((x) => x.author !== me())
  const avg = (c) => r.average[c]
  const save = async () => {
    try { r = await call(`/api/enquiries/${ref}/evaluation`, { method: 'PUT', body: JSON.stringify(mine) }); toast('Scorecard saved'); loadScorecard(ref, body) } catch (x) { toast(x.message, true) }
  }
  const row = (c) => h('div', { class: 'sc-row' },
    h('span', { class: 'sc-c', text: c }),
    canScore ? h('span', { class: 'sc-pick', role: 'group', 'aria-label': c }, ...[1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', 'aria-pressed': String(mine.scores[c] === n), title: `${n} of 5`,
      onclick: (ev) => { mine.scores[c] = mine.scores[c] === n ? undefined : n; ev.currentTarget.parentElement.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(mine.scores[c] === i + 1))) } }, String(n)))) : null,
    h('span', { class: 'sc-avg fine', title: 'Team average', text: avg(c) != null ? `avg ${avg(c).toFixed(1)}` : '' }))
  fill(body,
    h('p', { class: 'fine', text: canScore ? 'Score against the criteria for this vacancy (1 = weak, 5 = excellent). Scores help the team compare; nobody is rejected automatically.' : 'The team’s average scores.' }),
    ...r.criteria.map(row),
    canScore ? h('label', { class: 'field' }, 'Your recommendation', h('select', { onchange: (ev) => { mine.recommendation = ev.target.value } }, ...options(RECOMMEND, mine.recommendation))) : null,
    canScore ? h('label', { class: 'field' }, 'Notes (team only)', h('textarea', { rows: 2, maxlength: 2000, oninput: (ev) => { mine.notes = ev.target.value } }, mine.notes)) : null,
    canScore ? h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: save }, r.mine ? 'Update my scorecard' : 'Save my scorecard')) : null,
    others.length ? h('div', { class: 'sc-others' }, h('b', { class: 'fine', text: 'Others' }), ...others.map((x) => h('div', { class: 'fine' },
      h('b', { text: x.author }), `: ${RECOMMEND.find((o) => o[0] === x.recommendation)?.[1] || 'no recommendation'}`, x.notes ? ` · “${x.notes.slice(0, 120)}”` : ''))) : null)
}

/** Settings → AI assistant: switch it on or off, and connect an Anthropic API key. */
function aiPanel(r, touch) {
  const box = h('div', { class: 'pad stack' })
  const statusBox = h('div', {})
  const keyIn = h('input', { type: 'password', autocomplete: 'off', placeholder: 'sk-ant-…', 'aria-label': 'Anthropic API key' })
  const result = h('p', { class: 'fine', 'aria-live': 'polite' })
  const drawStatus = (st) => fill(statusBox,
    st.saved ? h('p', { class: 'status-line ok' }, `Connected to Claude with a key saved by ${st.by} ${agoLong(st.at)}.`)
      : st.fromWrangler ? h('p', { class: 'status-line ok', text: 'Connected to Claude with the key set on the server (ANTHROPIC_API_KEY).' })
        : h('p', { class: 'status-line', text: 'No AI key yet. The assistant uses the built-in role library: good suggestions for common jobs, the same for every vacancy of that kind.' }))
  const load = async () => { try { drawStatus(await call('/api/settings/ai')) } catch (e) { fill(statusBox, h('p', { class: 'fine', text: e.message })) } }
  fill(box,
    switchRow('Use the vacancy assistant', 'Suggests job details, writes descriptions and proposes application questions in the vacancy builder. Nothing is used or published until someone chooses it.', r.aiAssist !== false, (v) => { r.aiAssist = v; touch() }),
    statusBox,
    h('div', { class: 'stack-sm' },
      h('b', { text: 'Connect Claude (optional)' }),
      h('p', { class: 'fine', text: 'With an Anthropic API key, suggestions are written for each vacancy from its own description. The job details you have written are sent to Anthropic; applicants’ details never are. Usage is billed to your Anthropic account (usually a few cents per suggestion).' }),
      h('div', { class: 'btn-row' }, keyIn,
        h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: async () => {
          try { drawStatus(await call('/api/settings/ai', { method: 'PUT', body: JSON.stringify({ key: keyIn.value.trim() }) })); keyIn.value = ''; result.textContent = 'Saved. Test the connection to check it works.' } catch (e) { result.textContent = e.message }
        } }, 'Save key'),
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async (ev) => {
          ev.currentTarget.disabled = true; result.textContent = 'Testing… this takes a few seconds.'
          try { result.textContent = (await call('/api/settings/ai/test', { method: 'POST' })).message } catch (e) { result.textContent = e.message } finally { ev.currentTarget.disabled = false }
        } }, 'Test connection'),
        h('button', { class: 'btn btn-quiet btn-small danger', type: 'button', onclick: async () => {
          if (!confirm('Remove the saved AI key? The assistant goes back to the built-in role library.')) return
          try { drawStatus(await call('/api/settings/ai', { method: 'DELETE' })); result.textContent = 'Key removed.' } catch (e) { result.textContent = e.message }
        } }, 'Remove key')),
      result,
      h('p', { class: 'fine' }, 'Get a key at ', h('a', { href: 'https://console.anthropic.com/settings/keys', target: '_blank', rel: 'noopener', text: 'console.anthropic.com' }), '. The key is stored encrypted and never shown again.')))
  load()
  return box
}

// ---------- recruitment lifecycle: shared ----------
const OFFER_STATUS = { selection: 'Pending selection', approval: 'Awaiting approval', prepared: 'Offer prepared', sent: 'Offer sent', accepted: 'Offer accepted', declined: 'Offer declined', withdrawn: 'Withdrawn' }
const DECISION = { shortlist: ['Shortlisted', 'tag-st-won'], hold: ['On hold', 'tag-due'], reject: ['Not progressing', 'tag-st-lost'] }
const FORMATS = [['physical', 'In person'], ['virtual', 'Video call'], ['phone', 'Phone call']]
const REC_WORD = { strong_yes: 'Strong yes', yes: 'Yes', maybe: 'Maybe', no: 'No' }
const offerTag = (st) => (st ? h('span', { class: `tag offer-${st}`, text: OFFER_STATUS[st] || st }) : null)
const decisionTag = (d) => (d && DECISION[d] ? h('span', { class: `tag ${DECISION[d][1]}`, text: DECISION[d][0] }) : null)
const scoreBadge = (v, title) => (v == null ? h('span', { class: 'fine', text: '–' }) : h('span', { class: `score s${Math.max(1, Math.round(v))}`, title, text: Number(v).toFixed(1) }))
const roundName = (k, kind) => (rec().rounds || []).find((r) => r.key === k)?.label || (kind === 'assessment' ? 'Assessment' : 'Interview')
const canRecruit = () => can('jobs.manage') || can('inbox.edit')
const seesRecruit = () => can('jobs.view') || can('jobs.manage') || can('inbox.cv') || can('jobs.publish')
const money = (n, cur, per) => (n ? `${cur || rec().currency || 'KES'} ${Number(n).toLocaleString('en-US')}${per ? ` a ${per}` : ''}` : '–')
/** Candidate emails: {first_name}, {job}, {round}, {date}, {time}, {place}, {company}, {my_name}. */
const fillRec = (text, vars = {}) => String(text || '').replace(/\{([a-z_]+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : ({
  first_name: firstName(vars.name) || 'there', company: state.settings?.settings?.senderName || '', my_name: me(),
})[k] ?? m))
const teamOptions = (value, empty) => [h('option', { value: '', text: empty }), ...[...new Set([...(state.team || []).map((u) => u.name), ...(value ? [value] : [])])].map((n) => h('option', { value: n, selected: n === value ? true : null, text: n === me() ? `${n} (you)` : n }))]
const longDay = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : '')

/** Screening criteria rows: label, must-have or rated, remove. */
function screenCriteriaRows(list, onChange, editable = true) {
  return h('div', { class: 'stack-sm' }, ...list.map((c, i) => h('div', { class: 'crit-edit' },
    h('input', { value: c.label, maxlength: 80, placeholder: 'e.g. Relevant degree', disabled: editable ? null : true, 'aria-label': `Criterion ${i + 1}`, oninput: (e) => { c.label = e.target.value; onChange(false) }, onchange: () => onChange(true) }),
    h('select', { disabled: editable ? null : true, 'aria-label': 'How it is judged', onchange: (e) => { c.kind = e.target.value; onChange(true) } }, ...options([['must', 'Must-have (meets / does not meet)'], ['rating', 'Rated 1 to 5']], c.kind)),
    editable ? h('button', { class: 'icon-btn sm', type: 'button', title: 'Remove', 'aria-label': `Remove ${c.label || 'criterion'}`, onclick: () => { list.splice(i, 1); onChange(true) } }, '✕') : null)))
}

/** The nine steps of the recruitment lifecycle, each opening the page where it happens. */
const LIFECYCLE = [
  ['Plan and approve', 'Identify the need, budget and approval to recruit.', '#/jobs?filter=pending'],
  ['Create and publish', 'Write the vacancy, set deadlines and publish it.', '#/jobs'],
  ['Collect applications', 'CVs, cover letters and documents arrive.', '#/talent'],
  ['Screen', 'Check qualifications, experience and answers.', '#/screening'],
  ['Shortlist', 'Choose who goes on to interview.', '#/screening?show=shortlist'],
  ['Interview and assess', 'Schedule interviews and record feedback.', '#/interviews'],
  ['Select and approve', 'Compare finalists and approve the choice.', '#/offers?status=approval'],
  ['Offer and onboard', 'Send the offer, record acceptance, onboard.', '#/offers'],
  ['Close', 'Record the outcome and tell other applicants.', '#/jobs?filter=closed'],
]

// ---------- Recruitment overview ----------
async function renderRecruitOverview() {
  const box = document.getElementById('content')
  let d
  try { d = await call('/api/recruit/overview') } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'recruit') return
  const k = d.kpis
  const kpi = (label, v, sub, href, cls = '') => h('a', { class: `kpi ${cls}`, href }, h('span', { class: 'k', text: label }), h('span', { class: 'v', text: String(v) }), sub ? h('span', { class: 's', text: sub }) : null)
  const top = Math.max(1, ...d.pipeline.map((p) => p.n))
  const pipeHref = { received: '#/talent', screening: '#/screening?show=todo', shortlisted: '#/screening?show=shortlist', interview: '#/interviews', offers: '#/offers', hired: '#/offers?status=accepted' }
  const actIcon = { interview: '◷', feedback: '✎', screening: '☰', approval: '◆', closing: '⏳', offer: '✉' }
  fill(box, h('div', { class: 'page' },
    pageHead('Recruitment overview', 'Monitor vacancies, applications and recruitment progress.',
      can('jobs.manage') ? h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => openApplicationModal({ onDone: (ref) => { location.hash = `#/${ref}` } }) }, '+ Add application') : null,
      canRecruit() ? h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => openInterviewModal({ onDone: renderRecruitOverview }) }, '+ Schedule interview') : null,
      can('jobs.manage') ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => postJob() }, '+ Post a job') : null),
    h('div', { class: 'kpis' },
      kpi('Total vacancies', k.vacancies, `${k.active} published`, '#/jobs'),
      kpi('Applications', k.applications, k.newThisWeek ? `${k.newThisWeek} in the last 7 days` : 'None this week', '#/talent'),
      kpi('Shortlisted', k.shortlisted, 'After screening', '#/screening?show=shortlist'),
      kpi('Interviews scheduled', k.interviews, k.interviewsToday ? `${k.interviewsToday} today` : 'Upcoming', '#/interviews', k.interviewsToday ? 'hot' : ''),
      kpi('Offers issued', k.offers, `${k.hired} hired`, '#/offers'),
      k.pendingApproval ? kpi('Waiting for approval', k.pendingApproval, 'Vacancies and selections', can('jobs.publish') ? '#/jobs?filter=pending' : '#/jobs', 'warn') : null),
    h('div', { class: 'dash-grid' },
      h('div', { class: 'col-left' },
        h('section', { class: 'panel' },
          h('div', { class: 'panel-h' }, h('h3', { text: 'Recruitment pipeline' }), h('span', { class: 'fine', text: 'All applications' })),
          h('ul', { class: 'funnel-list big pad' }, ...d.pipeline.map((p) => h('li', {}, h('a', { href: pipeHref[p.key] },
            h('span', { class: 'lbl', text: p.label }), h('b', { text: p.n }),
            h('span', { class: 'track', 'aria-hidden': 'true' }, h('span', { class: 'fill sw-cv', style: `width:${p.n ? Math.max(3, (p.n / top) * 100) : 0}%` }))))))),
        h('section', { class: 'panel' },
          h('div', { class: 'panel-h' }, h('h3', { text: 'Active vacancies' }), h('a', { class: 'fine', href: '#/jobs', text: 'All vacancies' })),
          d.vacancies.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable' },
            h('thead', {}, h('tr', {}, ...['Vacancy', 'Closes', 'Applications', 'Shortlisted', 'Hired'].map((t, i) => h('th', { class: i > 1 ? 'c' : null, text: t })))),
            h('tbody', {}, ...d.vacancies.map((j) => h('tr', { onclick: () => { location.hash = `#/jobs/${j.id}` } },
              h('td', {}, h('a', { href: `#/jobs/${j.id}`, text: j.title }), h('small', { class: 'fine block', text: [j.ref, j.department].filter(Boolean).join(' · ') })),
              h('td', { class: 'fine', text: j.closing_date ? dateLabel(j.closing_date) : '–' }),
              h('td', { class: 'c', text: j.applications }), h('td', { class: 'c', text: j.shortlisted }), h('td', { class: 'c', text: `${j.hired}/${j.openings || 1}` }))))))
            : h('p', { class: 'pad fine', text: 'No vacancies are published right now.' }))),
      h('div', { class: 'col-right' },
        h('section', { class: 'panel' },
          h('div', { class: 'panel-h' }, h('h3', { text: 'Upcoming recruitment activities' })),
          d.activities.length ? h('ul', { class: 'todo' }, ...d.activities.map((a) => h('li', {}, h('a', { href: a.link },
            h('span', { class: `avatar sm act-${a.kind}`, text: actIcon[a.kind] || '•' }),
            h('span', { class: 't' }, h('b', { text: a.title }), h('span', { text: a.sub })),
            h('span', { class: 'r' }, a.date || a.tone ? h('span', { class: `tag ${a.tone === 'warn' ? 'tag-hot' : a.tone === 'pending' ? 'tag-due' : ''}`, text: a.date ? `${dateLabel(a.date)}${a.when ? ` ${a.when}` : ''}` : 'Pending' }) : null)))))
            : h('div', { class: 'empty pad' }, icon('check'), h('b', { text: 'Nothing coming up.' }), h('span', { class: 'fine', text: 'Interviews, screening and approvals appear here.' }))),
        h('section', { class: 'panel' },
          h('div', { class: 'panel-h' }, h('h3', { text: 'The recruitment lifecycle' })),
          h('ol', { class: 'lifecycle' }, ...LIFECYCLE.map(([t, sub, href], i) => h('li', {}, h('a', { href }, h('span', { class: 'n', text: String(i + 1) }), h('span', {}, h('b', { text: t }), h('span', { class: 'fine', text: sub }))))))))),
  ))
}

// ---------- adding an application (referral, walk-in, agency) ----------
function openApplicationModal(opts = {}) {
  const v = { name: '', email: '', phone: '', job_id: opts.job_id ? String(opts.job_id) : '', source: 'Referral', referrer: '', location: '', note: '' }
  const err = h('p', { class: 'error', role: 'alert' })
  const inp = (k, lbl, extra = {}) => fieldBox(lbl, h('input', { value: v[k], ...extra, oninput: (e) => { v[k] = e.target.value } }))
  const jobs = (state.jobs || []).filter((j) => ['open', 'paused', 'approved', 'closed'].includes(j.status) || String(j.id) === v.job_id)
  const save = h('button', { class: 'btn btn-primary', type: 'submit', text: 'Add application' })
  const f = h('form', { class: 'stack' },
    h('p', { class: 'fine', text: 'For candidates who did not apply on the website: referrals, walk-ins, agencies. No email is sent to them. If the email address is already known, the application joins their existing profile.' }),
    h('div', { class: 'grid-form' }, inp('name', 'Full name', { required: true, maxlength: 120 }), inp('email', 'Email', { type: 'email', required: true, maxlength: 254 }), inp('phone', 'Phone', { maxlength: 40 }), inp('location', 'Location', { maxlength: 120 })),
    h('div', { class: 'grid-form' },
      fieldBox('Vacancy', h('select', { onchange: (e) => { v.job_id = e.target.value } }, h('option', { value: '', text: 'General CV (no vacancy)' }), ...jobs.map((j) => h('option', { value: j.id, selected: String(j.id) === v.job_id ? true : null, text: `${j.title}${j.ref ? ` (${j.ref})` : ''}` })))),
      fieldBox('Source', h('select', { onchange: (e) => { v.source = e.target.value } }, ...options((rec().sources || ['Referral', 'Other']).filter((x) => x !== 'Company website').map((x) => [x, x]), v.source))),
      inp('referrer', 'Referred by (optional)', { maxlength: 120 })),
    fieldBox('Note', h('textarea', { rows: 3, maxlength: 5000, oninput: (e) => { v.note = e.target.value } }), 'For example how you met them. Attach their CV by replying to them, or note where it is.'),
    err, h('div', { class: 'btn-row' }, save, h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close(), text: 'Cancel' })))
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; save.disabled = true
    try {
      const r = await call('/api/recruit/applications', { method: 'POST', body: JSON.stringify(v) })
      close(); toast(`Added · ${r.ref}`); opts.onDone?.(r.ref)
    } catch (x) { err.textContent = x.message; save.disabled = false }
  })
  const close = openModal('Add an application', f, true)
}

// ---------- vacancy history (audit trail) and closing ----------
function historyList(items) {
  if (!items.length) return h('div', { class: 'empty-hint' }, h('b', { text: 'Nothing recorded yet' }))
  return h('div', { class: 'stack' },
    h('p', { class: 'fine', text: 'Every change to this vacancy and every decision on its applications: who did it and when.' }),
    h('ul', { class: 'act-list panel' }, ...items.map((a) => h('li', {},
      h('span', { class: 'avatar xs', text: initials(a.actor) }),
      h('div', {}, h('span', {}, h('b', { text: a.actor }), ' ', a.summary), h('span', { class: 'fine block', text: full(a.created_at) }))))))
}

/** Close a vacancy: the outcome, a note, and optionally the "not successful" email to everyone still waiting. */
function closeVacancy(job, apps, after) {
  const finalStatus = (a) => stageList().find((x) => x.key === a.stage)?.status
  const waiting = apps.filter((a) => !a.regret_sent_at && !['won', 'closed'].includes(finalStatus(a)) && !['accepted', 'sent', 'prepared', 'approval'].includes(a.offer))
  const hired = apps.filter((a) => finalStatus(a) === 'won').length
  const outcome = h('select', {}, ...options(Object.entries(JOB_OUTCOME), hired >= (Number(job.openings) || 1) ? 'filled' : hired ? 'partly' : 'not_filled'))
  const note = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'Optional, e.g. budget frozen until next quarter' })
  const regret = h('input', { type: 'checkbox', checked: waiting.length && can('inbox.reply') ? true : null, disabled: can('inbox.reply') ? null : true })
  const msg = h('textarea', { rows: 8 }, fillRec(rec().emails?.regret, { job: job.title, name: '{name}' }).replace('{name}', '{first_name}'))
  const msgWrap = h('div', { class: 'stack-sm' }, msg, h('span', { class: 'fine', text: '{first_name} becomes each person’s first name. Each email is kept in that application’s conversation.' }))
  regret.addEventListener('change', () => { msgWrap.hidden = !regret.checked })
  msgWrap.hidden = !regret.checked
  const err = h('p', { class: 'error', role: 'alert' })
  const save = h('button', { class: 'btn btn-primary danger', type: 'submit', text: 'Close the vacancy' })
  const f = h('form', { class: 'stack' },
    h('p', { class: 'fine', text: 'Closing takes the vacancy off the website. Its applications stay here.' }),
    h('div', { class: 'grid-form' }, fieldBox('Outcome', outcome, `${hired} of ${job.openings || 1} ${Number(job.openings) === 1 || !job.openings ? 'position' : 'positions'} filled.`)),
    fieldBox('Note', note),
    waiting.length ? h('label', { class: 'check' }, regret, h('span', { text: `Tell the ${waiting.length} ${waiting.length === 1 ? 'applicant' : 'applicants'} still waiting that they were not successful` })) : h('p', { class: 'fine', text: 'Everyone has already had an outcome.' }),
    waiting.length ? msgWrap : null,
    err, h('div', { class: 'btn-row' }, save, h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close(), text: 'Cancel' })))
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; save.disabled = true
    try {
      const r = await call(`/api/portal/jobs/${job.id}/close`, { method: 'POST', body: JSON.stringify({ outcome: outcome.value, note: note.value, regret: !!(waiting.length && regret.checked), message: msg.value }) })
      close()
      const rg = r.regrets || {}
      toast(rg.sent ? `Closed. ${rg.sent} “not successful” ${rg.sent === 1 ? 'email' : 'emails'} sent${rg.failed ? `, ${rg.failed} failed` : ''}${rg.left ? `; ${rg.left} still to send` : ''}.` : 'Vacancy closed')
      after?.()
    } catch (x) { err.textContent = x.message; save.disabled = false }
  })
  const close = openModal(`Close “${job.title}”`, f, true)
}

/** Email many applicants that they were not successful (moves them to the final stage). */
function openRegretModal(refs, jobTitle, after) {
  const msg = h('textarea', { rows: 9 }, fillRec(rec().emails?.regret, { job: jobTitle || 'the position', name: '{first_name}' }).replace(/^Dear \{first_name\}/, 'Dear {first_name}'))
  const err = h('p', { class: 'error', role: 'alert' })
  const save = h('button', { class: 'btn btn-primary', type: 'submit', text: `Send ${refs.length} ${refs.length === 1 ? 'email' : 'emails'}` })
  const f = h('form', { class: 'stack' },
    h('p', { class: 'fine', text: 'Each person gets their own email ({first_name} becomes their name), and moves to the “not successful” stage. People who already had this email are skipped.' }),
    msg, err, h('div', { class: 'btn-row' }, save, h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close(), text: 'Cancel' })))
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; save.disabled = true
    try {
      const r = await call('/api/recruit/regret', { method: 'POST', body: JSON.stringify({ refs, message: msg.value }) })
      close(); toast(`${r.sent} sent${r.skipped ? `, ${r.skipped} skipped` : ''}${r.failed ? `, ${r.failed} failed` : ''}${r.left ? `; ${r.left} left: send again for the rest` : ''}`, !!r.failed); after?.()
    } catch (x) { err.textContent = x.message; save.disabled = false }
  })
  const close = openModal('Tell applicants they were not successful', f, true)
}

// ---------- Screening and shortlisting ----------
async function renderScreening(params = {}) {
  const box = document.getElementById('content')
  const f = state.screen || (state.screen = { job: '', show: 'active', mine: false })
  if (params.job) f.job = params.job
  if (params.show) f.show = params.show
  const load = (job) => call(`/api/recruit/screening?job=${job}&show=${f.show}${f.mine ? '&mine=1' : ''}`)
  let d
  try {
    d = await load(f.job || '')
    // No vacancy chosen yet: the first with applications waiting, else the first published one.
    if (!f.job && d.jobs.length) {
      const first = d.jobs.find((j) => j.to_screen) || d.jobs.find((j) => j.status === 'open') || d.jobs[0]
      f.job = String(first.id); d = await load(f.job)
    }
  } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'screening') return
  const sel = state.screenSel || (state.screenSel = new Set())
  for (const ref of [...sel]) if (!d.items.some((x) => x.ref === ref)) sel.delete(ref)
  const redraw = () => renderScreening()
  const musts = d.criteria.filter((c) => c.kind === 'must')
  const jobPick = h('select', { 'aria-label': 'Vacancy', onchange: (e) => { f.job = e.target.value; sel.clear(); redraw() } },
    ...d.jobs.map((j) => h('option', { value: j.id, selected: String(j.id) === f.job ? true : null, text: `${j.title}${j.ref ? ` · ${j.ref}` : ''}${j.to_screen ? ` (${j.to_screen} to screen)` : ''}${j.status !== 'open' ? ` · ${JOB_STATUS[j.status]}` : ''}` })),
    h('option', { value: 'general', selected: f.job === 'general' ? true : null, text: `General CVs (no vacancy)${d.generalToScreen ? ` (${d.generalToScreen} to screen)` : ''}` }))
  const seg = h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Show' }, ...[['todo', 'To screen'], ['active', 'In progress'], ['knockout', 'Did not meet'], ['shortlist', 'Shortlisted'], ['all', 'All']]
    .map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(f.show === k), onclick: () => { f.show = k; redraw() } }, t)))
  const bulk = sel.size && d.canEdit ? h('div', { class: 'bulk-bar' },
    h('b', { text: `${sel.size} selected` }),
    h('select', { 'aria-label': 'Assign screening officer', onchange: async (e) => {
      const who = e.target.value; if (who === '-') return
      try { const r = await call('/api/recruit/screening/assign', { method: 'POST', body: JSON.stringify({ refs: [...sel], screener: who }) }); toast(`${r.updated} assigned`); sel.clear(); redraw() } catch (x) { toast(x.message, true) }
    } }, h('option', { value: '-', text: 'Assign screening officer…' }), ...teamOptions('', 'Nobody (remove)').slice(1), h('option', { value: '', text: 'Nobody (remove)' })),
    d.canEmail ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => openRegretModal([...sel], d.job?.title, () => { sel.clear(); redraw() }) }, 'Send “not successful” email') : null,
    h('button', { class: 'link-btn', type: 'button', onclick: () => { sel.clear(); redraw() }, text: 'Clear' })) : null
  const req = d.job ? [['Education', d.job.education], ['Qualifications', d.job.qualifications], ['Experience', d.job.experience]].filter(([, v]) => v) : []
  const shortlisted = d.items.filter((x) => x.screen_decision === 'shortlist')
  const row = (x, i) => h('tr', { class: sel.has(x.ref) ? 'selected' : null },
    d.canEdit ? h('td', { class: 'pick' }, h('input', { type: 'checkbox', 'aria-label': `Select ${x.name}`, checked: sel.has(x.ref) ? true : null, onchange: (e) => { if (e.target.checked) sel.add(x.ref); else sel.delete(x.ref); redraw() } })) : null,
    h('td', {}, h(x.blind ? 'span' : 'a', { class: 'cell-main', href: x.blind ? null : `#/candidates/${x.contact_id}` }, h('span', { class: 'avatar xs form-cv', text: x.blind ? '?' : initials(x.name) }),
      h('span', {}, h('b', { text: x.name }), h('small', { class: 'fine block', text: [x.location, x.experience ? `${x.experience} experience` : '', x.qualification].filter(Boolean).join(' · ') || x.email }))),
      x.flags ? h('span', { class: 'tag tag-due', title: x.flags, text: 'Check answers' }) : null,
      x.knockouts?.length ? h('span', { class: 'tag tag-hot', title: x.knockouts.join('; '), text: 'Did not meet' }) : null),
    h('td', { 'data-label': 'Source', class: 'fine', text: x.source || '–' }),
    musts.length ? h('td', { 'data-label': 'Must-haves', class: 'c' }, x.screen_musts ? h('span', { class: `tag ${x.screen_musts.split('/')[0] === x.screen_musts.split('/')[1] ? 'tag-st-won' : 'tag-st-lost'}`, text: x.screen_musts }) : h('span', { class: 'fine', text: '–' })) : null,
    h('td', { 'data-label': 'Score', class: 'c' }, scoreBadge(x.screen_score)),
    h('td', { 'data-label': 'Decision' }, decisionTag(x.screen_decision) || h('span', { class: 'fine', text: x.screened_at ? 'Screened' : 'Not yet' }), x.screen_reason ? h('small', { class: 'fine block clip', title: x.screen_reason, text: x.screen_reason }) : null),
    h('td', { 'data-label': 'Officer', class: 'fine', text: x.screener || '–' }),
    h('td', { 'data-label': 'Stage' }, stageTag(x.stage)),
    h('td', {}, d.canEdit ? h('button', { class: `btn ${x.screened_at ? 'btn-quiet' : 'btn-primary'} btn-small`, type: 'button', onclick: () => openScreenModal(d, i, redraw) }, x.screened_at ? 'Review' : 'Screen') : h('a', { class: 'btn btn-quiet btn-small', href: `#/${x.ref}` }, 'Open')))
  fill(box, h('div', { class: 'page' },
    pageHead('Screening and shortlisting', 'Check each application against the vacancy’s criteria, record your decision and why, then shortlist for interview.',
      h('a', { class: 'btn btn-quiet', href: `/api/recruit/screening.csv?job=${f.job}&show=${f.show}` }, icon('download'), 'Export'),
      shortlisted.length > 1 ? h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => compareShortlist(d, shortlisted) }, 'Compare shortlisted') : null,
      d.job ? h('a', { class: 'btn btn-quiet', href: `#/jobs/${d.job.id}` }, icon('briefcase'), 'Vacancy') : null),
    d.blind ? h('p', { class: 'status-line', text: 'Blind screening is on: names, contact details and personal answers stay hidden until each application is screened. Score on skills and experience; the CV may still show personal details.' }) : null,
    h('div', { class: 'toolbar filters-row' }, h('label', { class: 'field inline' }, 'Vacancy', jobPick), seg,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.mine ? true : null, onchange: (e) => { f.mine = e.target.checked; redraw() } }), 'Assigned to me')),
    h('details', { class: 'panel pad criteria-box' },
      h('summary', {}, h('b', { text: 'Screening criteria' }), h('span', { class: 'fine', text: ` · ${musts.length} must-have${musts.length === 1 ? '' : 's'}, ${d.criteria.length - musts.length} rated` })),
      h('div', { class: 'grid-2' },
        h('ul', { class: 'crit-list' }, ...d.criteria.map((c) => h('li', {}, h('span', { class: `tag ${c.kind === 'must' ? 'tag-hot' : ''}`, text: c.kind === 'must' ? 'Must-have' : '1–5' }), c.label))),
        req.length ? h('dl', { class: 'facts' }, ...req.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])) : null),
      h('p', { class: 'fine', text: d.job ? 'Change the criteria on the vacancy (Edit vacancy → Job description). Scores support the screening officer’s judgement; nobody is rejected automatically.' : 'General CVs use the company criteria from Settings → Hiring process.' })),
    bulk,
    d.items.length ? h('div', { class: 'panel table-wrap' }, h('table', { class: 'table screen-table' },
      h('thead', {}, h('tr', {}, d.canEdit ? h('th', { class: 'pick' }, h('input', { type: 'checkbox', 'aria-label': 'Select all', checked: sel.size === d.items.length ? true : null, onchange: (e) => { d.items.forEach((x) => (e.target.checked ? sel.add(x.ref) : sel.delete(x.ref))); redraw() } })) : null,
        ...['Candidate', 'Source', musts.length ? 'Must-haves' : null, 'Score', 'Decision', 'Officer', 'Stage', ''].filter((t) => t !== null).map((t) => h('th', { class: ['Must-haves', 'Score'].includes(t) ? 'c' : null, text: t })))),
      h('tbody', {}, ...d.items.map(row))))
      : h('div', { class: 'card empty' }, icon('check'), h('b', { text: f.show === 'todo' ? 'Nothing left to screen.' : 'No applications in this list.' }), h('span', { class: 'fine', text: 'Choose another list or vacancy above.' }))))
}

/** Screen one application: each criterion, the decision and the reason. "Save and next" moves down the list. */
function openScreenModal(d, index, after) {
  const x = d.items[index]
  const res = { ...(x.screening || {}) }
  let decision = x.screen_decision || ''
  const summary = h('div', { class: 'screen-sum' })
  const drawSum = () => {
    const m = d.criteria.filter((c) => c.kind === 'must')
    const met = m.filter((c) => res[c.label] === 'meets').length
    const nums = d.criteria.filter((c) => c.kind === 'rating').map((c) => res[c.label]).filter((v) => typeof v === 'number')
    fill(summary, m.length ? h('span', { class: `tag ${met === m.length ? 'tag-st-won' : 'tag-st-lost'}`, text: `Must-haves ${met}/${m.length}` }) : null,
      h('span', {}, 'Score ', scoreBadge(nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null)))
  }
  const critRow = (c) => {
    const opts = c.kind === 'must' ? [['meets', 'Meets'], ['not', 'Does not meet']] : [1, 2, 3, 4, 5].map((n) => [n, String(n)])
    const ctl = h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': c.label }, ...opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(res[c.label] === v), onclick: (e) => {
      res[c.label] = res[c.label] === v ? undefined : v
      ctl.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(res[c.label] === opts[i][0])))
      drawSum()
    } }, t)))
    return h('div', { class: 'crit-row' }, h('span', {}, c.label, c.kind === 'must' ? h('span', { class: 'tag tag-hot', text: 'Must-have' }) : null), ctl)
  }
  const reason = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'Why? For example “Meets all must-haves; strong payroll experience.”' }, x.screen_reason || '')
  const screener = h('select', { 'aria-label': 'Screening officer' }, ...teamOptions(x.screener || '', 'Nobody'))
  const emailBox = h('input', { type: 'checkbox' })
  const emailText = h('textarea', { rows: 7 })
  const emailWrap = h('div', { class: 'stack-sm', hidden: true }, emailText)
  const emailLabel = h('span')
  const emailRow = h('label', { class: 'check', hidden: true }, emailBox, emailLabel)
  const syncEmail = () => {
    const kind = decision === 'shortlist' ? 'shortlist' : decision === 'reject' ? 'regret' : null
    emailRow.hidden = !kind || !d.canEmail || (kind === 'regret' && !!x.regret_sent_at)
    if (!kind) { emailBox.checked = false }
    emailLabel.textContent = kind === 'shortlist' ? `Email ${firstName(x.name)} that they are shortlisted` : `Send ${firstName(x.name)} the “not successful” email`
    if (kind && !emailText.dataset.edited) emailText.value = fillRec(rec().emails?.[kind], { name: x.name, job: d.job?.title || 'the position' })
    emailWrap.hidden = !emailBox.checked
  }
  emailText.addEventListener('input', () => { emailText.dataset.edited = '1' })
  emailBox.addEventListener('change', syncEmail)
  const decCtl = h('div', { class: 'seg-ctl', role: 'group', 'aria-label': 'Decision' }, ...[['shortlist', 'Shortlist'], ['hold', 'On hold'], ['reject', 'Not progressing']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(decision === k), onclick: (e) => {
    decision = decision === k ? '' : k
    decCtl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'))
    if (decision) e.currentTarget.setAttribute('aria-pressed', 'true')
    reason.placeholder = decision === 'reject' ? 'Needed: why this application is not going further (kept for the record).' : 'Why? For example “Meets all must-haves; strong payroll experience.”'
    emailText.dataset.edited = ''; syncEmail()
  } }, t)))
  const answers = Object.entries(x.answers || {})
  const err = h('p', { class: 'error', role: 'alert' })
  const next = d.items.findIndex((y, i) => i > index && !y.screened_at)
  const submit = async (goNext) => {
    err.textContent = ''
    const results = Object.fromEntries(Object.entries(res).filter(([, v]) => v !== undefined))
    try {
      const r = await call(`/api/enquiries/${x.ref}/screening`, { method: 'PUT', body: JSON.stringify({ results, decision, reason: reason.value, screener: screener.value, email: emailBox.checked ? emailText.value : '' }) })
      if (r.warning) toast(r.warning, true); else toast(decision === 'shortlist' ? `${x.name} shortlisted` : decision === 'reject' ? 'Saved: not progressing' : 'Screening saved')
      close()
      if (goNext && next >= 0) { const fresh = await call(`/api/recruit/screening?job=${state.screen?.job || ''}&show=${state.screen?.show || 'active'}${state.screen?.mine ? '&mine=1' : ''}`).catch(() => null); const i = fresh?.items.findIndex((y) => y.ref === d.items[next].ref); if (fresh && i >= 0) { openScreenModal(fresh, i, after) } }
      after?.()
    } catch (e2) { err.textContent = e2.message }
  }
  const body = h('div', { class: 'screen-modal' },
    h('div', { class: 'screen-cand' },
      h('div', { class: 'row-between' }, h('div', {}, h('b', { text: x.name }), h('span', { class: 'fine block', text: [x.email, x.phone].filter(Boolean).join(' · ') })),
        h('div', { class: 'btn-row' }, x.has_cv && can('inbox.cv_download') ? h('a', { class: 'btn btn-quiet btn-small', href: `/api/enquiries/${x.ref}/cv`, target: '_blank', rel: 'noopener' }, icon('file'), 'CV') : null,
          h('a', { class: 'btn btn-quiet btn-small', href: `#/${x.ref}`, onclick: () => close() }, 'Application'))),
      h('dl', { class: 'facts' }, ...[['Location', x.location], ['Qualification', x.qualification], ['Experience', x.experience], ['Source', x.source], ['Applied', agoLong(x.created_at)]].filter(([, v]) => v).flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])),
      x.flags ? h('p', { class: 'warn-line fine', text: `Answers that differ from the preferred ones: ${x.flags}` }) : null,
      answers.length ? h('details', {}, h('summary', { class: 'fine', text: `Their answers (${answers.length})` }), h('dl', { class: 'facts' }, ...answers.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]))) : null),
    h('div', { class: 'stack' },
      h('div', { class: 'row-between' }, h('h3', { class: 'sub-h', text: 'Criteria' }), summary),
      ...d.criteria.map(critRow),
      h('h3', { class: 'sub-h', text: 'Decision' }), decCtl,
      fieldBox('Reason', reason),
      fieldBox('Screening officer', screener),
      emailRow, emailWrap,
      h('p', { class: 'fine', text: 'Scores help you compare. The decision is yours: nothing is rejected automatically.' }),
      err,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => submit(false) }, 'Save'),
        next >= 0 ? h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => submit(true) }, 'Save and screen the next') : null,
        h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close() }, 'Cancel'))))
  drawSum(); syncEmail()
  const close = openModal(`Screen: ${x.name}`, body, true)
}

/** The shortlist side by side, criterion by criterion. */
function compareShortlist(d, list) {
  const cell = (v) => (v === 'meets' ? h('span', { class: 'ok-t', text: '✓' }) : v === 'not' ? h('span', { class: 'late-t', text: '✕' }) : typeof v === 'number' ? scoreBadge(v) : h('span', { class: 'fine', text: '–' }))
  const sorted = [...list].sort((a, b) => (b.screen_score ?? 0) - (a.screen_score ?? 0))
  openModal('Shortlisted candidates', h('div', { class: 'stack' },
    h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable compare' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Criterion' }), ...sorted.map((x) => h('th', { class: 'c' }, h('a', { href: `#/${x.ref}`, text: x.name }))))),
      h('tbody', {},
        ...d.criteria.map((c) => h('tr', {}, h('td', { text: c.label }), ...sorted.map((x) => h('td', { class: 'c' }, cell(x.screening?.[c.label]))))),
        h('tr', { class: 'total' }, h('td', { text: 'Screening score' }), ...sorted.map((x) => h('td', { class: 'c' }, scoreBadge(x.screen_score)))),
        h('tr', {}, h('td', { text: 'Reason' }), ...sorted.map((x) => h('td', { class: 'fine', text: x.screen_reason || '–' })))))),
    d.job ? h('p', { class: 'fine' }, 'Interview scores appear under ', h('a', { href: `#/jobs/${d.job.id}`, text: 'the vacancy → Compare candidates' }), '.') : null), true)
}

// ---------- Interviews and assessments ----------
async function renderInterviews(params = {}) {
  if (params.id) return renderInterview(params.id)
  const box = document.getElementById('content')
  const f = state.iv || (state.iv = { when: 'upcoming', who: can('tasks.all') || can('jobs.manage') ? 'all' : 'mine' })
  if (params.when) f.when = params.when
  if (f.when === 'calendar') return renderCalendar(box, f)
  let d
  try { d = await call(`/api/recruit/interviews?when=${f.when}&who=${f.who}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'interviews') return
  const groups = groupBy(d.items.map((t) => ({ ...t, day: t.due_on || '' })), 'day')
  const days = Object.keys(groups).sort((a, b) => (f.when === 'past' ? b.localeCompare(a) : a.localeCompare(b)))
  fill(box, h('div', { class: 'page' },
    interviewsHead(f, d),
    d.items.length ? h('div', { class: 'stack' }, ...days.map((day) => h('section', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('h3', { class: day && day < d.today && f.when !== 'past' ? 'late-t' : '', text: day ? `${dateLabel(day)}${day === d.today ? '' : ` · ${longDay(day)}`}` : 'No date' }), h('span', { class: 'fine', text: String(groups[day].length) })),
      h('ul', { class: 'iv-list' }, ...groups[day].map((t) => interviewRow(t))))))
      : h('div', { class: 'card empty' }, icon('chat'),
        h('b', { text: f.when === 'feedback' ? 'No feedback waiting for you.' : f.when === 'past' ? 'No past interviews yet.' : 'No interviews scheduled.' }),
        h('span', { class: 'fine', text: 'Schedule interviews from an application, the Screening page or here.' }),
        d.canSchedule ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => openInterviewModal({ onDone: () => renderInterviews() }), text: 'Schedule an interview' }) : null)))
}
function interviewsHead(f, d) {
  const seg = h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Show' }, ...[['upcoming', 'Upcoming'], ['feedback', 'Needs my feedback'], ['past', 'Past'], ['calendar', 'Calendar']]
    .map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(f.when === k), onclick: () => { f.when = k; renderInterviews() } }, t)))
  return h('div', { class: 'stack-sm' },
    pageHead('Interviews and assessments', 'Every interview with its panel, format and scorecards. Each interviewer gives feedback on their own.',
      canRecruit() ? h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => openSlotsModal(() => renderInterviews()) }, icon('calendar'), 'Schedule interviews') : null,
      canRecruit() ? h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => showSlots() }, 'Times offered') : null,
      canRecruit() ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openInterviewModal({ onDone: () => renderInterviews() }) }, '+ Schedule interview') : null),
    h('div', { class: 'toolbar' }, seg,
      d?.all || can('tasks.all') || can('jobs.manage') ? h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'Whose' }, ...[['mine', 'Mine'], ['all', 'Everyone']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(f.who === k), onclick: () => { f.who = k; renderInterviews() } }, t))) : null))
}
function interviewRow(t) {
  const cancelled = t.attendance === 'cancelled'
  return h('li', { class: `iv${cancelled ? ' cancelled' : ''}${t.done_at ? ' done' : ''}` }, h('a', { href: `#/interviews/${t.id}` },
    h('span', { class: 'iv-time', text: t.due_time || '–' }),
    h('span', { class: 'iv-b' },
      h('span', { class: 'iv-t' }, h('span', { class: `kind kind-${t.kind}`, text: roundName(t.round, t.kind) }), h('b', { text: t.candidate || t.title })),
      h('span', { class: 'fine' }, [t.job, FORMATS.find((x) => x[0] === t.format)?.[1], t.format === 'virtual' ? '' : t.location].filter(Boolean).join(' · '))),
    h('span', { class: 'iv-panel' }, ...t.panel.slice(0, 4).map((n) => h('span', { class: 'avatar xxs', title: n, text: initials(n) })), t.panel.length > 4 ? h('span', { class: 'fine', text: `+${t.panel.length - 4}` }) : null),
    h('span', { class: 'iv-r' },
      cancelled ? h('span', { class: 'tag tag-st-lost', text: 'Cancelled' }) : t.attendance === 'no_show' ? h('span', { class: 'tag tag-st-lost', text: 'Did not attend' }) : null,
      t.feedback ? h('span', { class: 'tag', text: `${t.feedback} ${t.feedback === 1 ? 'scorecard' : 'scorecards'}` }) : null,
      t.onPanel && !t.mine && t.due_on && t.due_on <= isoDate(0) && !cancelled ? h('span', { class: 'tag tag-hot', text: 'Your feedback' }) : null)))
}

/** The calendar: interviews, closing dates, interview periods, offer expiry and start dates. */
async function renderCalendar(box, f) {
  const month = state.calMonth || isoDate(0).slice(0, 7)
  const first = new Date(`${month}-01T12:00:00Z`)
  const start = new Date(first); start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7))
  const iso = (d) => d.toISOString().slice(0, 10)
  const end = new Date(start); end.setUTCDate(start.getUTCDate() + 41)
  let d
  try { d = await call(`/api/recruit/calendar?from=${iso(start)}&to=${iso(end)}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'interviews') return
  const byDay = groupBy(d.events, 'date')
  const shift = (n) => { const m = new Date(first); m.setUTCMonth(m.getUTCMonth() + n); state.calMonth = m.toISOString().slice(0, 7); renderInterviews() }
  const cells = []
  for (let i = 0; i < 42; i++) {
    const day = new Date(start); day.setUTCDate(start.getUTCDate() + i)
    const k = iso(day)
    const ev = (byDay[k] || []).sort((a, b) => String(a.time || '99').localeCompare(String(b.time || '99')))
    cells.push(h('div', { class: `cal-day${k.slice(0, 7) !== month ? ' other' : ''}${k === isoDate(0) ? ' today' : ''}` },
      h('span', { class: 'cal-n', text: String(day.getUTCDate()) }),
      ...ev.slice(0, 4).map((e) => h('a', { class: `cal-ev ev-${e.kind}${e.muted ? ' muted' : ''}`, href: e.link, title: [e.time, e.title, e.sub, e.end ? `until ${shortDate(e.end)}` : ''].filter(Boolean).join(' · ') },
        e.time ? h('b', { text: e.time }) : null, e.title)),
      ev.length > 4 ? h('span', { class: 'fine', text: `+${ev.length - 4} more` }) : null))
  }
  fill(box, h('div', { class: 'page' },
    interviewsHead(f, null),
    h('section', { class: 'panel cal' },
      h('div', { class: 'panel-h' },
        h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Previous month', onclick: () => shift(-1) }, '‹'),
        h('h3', { text: first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) }),
        h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Next month', onclick: () => shift(1) }, '›'),
        h('button', { class: 'link-btn', type: 'button', onclick: () => { state.calMonth = null; renderInterviews() }, text: 'Today' })),
      h('div', { class: 'cal-grid' }, ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => h('span', { class: 'cal-w', text: w })), ...cells),
      h('div', { class: 'cal-key fine' }, ...[['interview', 'Interview'], ['assessment', 'Assessment'], ['window', 'Interview period'], ['closing', 'Closing date'], ['offer', 'Offer expires'], ['start', 'Start date']]
        .map(([k, t]) => h('span', {}, h('i', { class: `ev-${k}` }), t))))))
}

/**
 * Schedule (or change) an interview. opts: { ref, name, job, interview, onDone }.
 * Without a ref: choose the vacancy and the candidate first.
 */
async function openInterviewModal(opts = {}) {
  const t = opts.interview || {}
  const team = state.team || []
  let ref = opts.ref || t.ref || ''
  let name = opts.name || t.candidate || ''
  let jobTitle = opts.job?.title || t.job || ''
  const err = h('p', { class: 'error', role: 'alert' })
  // Choosing the candidate (only when scheduling from the Interviews page or the overview).
  const candSel = h('select', { 'aria-label': 'Candidate', disabled: true }, h('option', { value: '', text: 'Choose the vacancy first' }))
  const jobSel = h('select', { 'aria-label': 'Vacancy', onchange: async () => {
    fill(candSel, h('option', { value: '', text: 'Loading…' }))
    try {
      const r = await call(`/api/portal/jobs/${jobSel.value}`)
      jobTitle = r.job.title
      const apps = r.applications.filter((a) => !isFinal(stageList().find((x) => x.key === a.stage) || { status: 'new' }))
        .sort((a, b) => (b.screen_decision === 'shortlist') - (a.screen_decision === 'shortlist'))
      fill(candSel, h('option', { value: '', text: apps.length ? 'Choose…' : 'No open applications' }), ...apps.map((a) => h('option', { value: a.ref, 'data-name': a.name, text: `${a.name}${a.screen_decision === 'shortlist' ? ' · shortlisted' : ''} (${stageName(a.stage)})` })))
      candSel.disabled = !apps.length
    } catch (x) { err.textContent = x.message }
  } }, h('option', { value: '', text: 'Choose…' }), ...(state.jobs || await loadJobs()).filter((j) => ['open', 'paused', 'closed'].includes(j.status)).map((j) => h('option', { value: j.id, text: j.title })))
  candSel.addEventListener('change', () => { ref = candSel.value; name = candSel.selectedOptions[0]?.dataset.name || ''; draftMail() })
  const round = h('select', { 'aria-label': 'Interview round' }, ...options((rec().rounds || []).map((r) => [r.key, r.label]), t.round || (rec().rounds || [])[0]?.key))
  const date = h('input', { type: 'date', value: t.due_on || isoDate(3), required: true })
  const time = h('input', { type: 'time', value: t.due_time || '10:00' })
  let format = t.format || 'physical'
  const location = h('input', { value: t.location || '', maxlength: 200, placeholder: 'e.g. Head office, 3rd floor boardroom' })
  const link = h('input', { value: t.meeting_link || '', maxlength: 500, placeholder: 'https://…' })
  const locField = fieldBox('Location', location)
  const linkField = fieldBox('Meeting link', link)
  const formatCtl = h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'Format' }, ...FORMATS.map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String(format === k), onclick: (e) => {
    format = k; formatCtl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); syncFormat(); draftMail()
  } }, label)))
  const syncFormat = () => { locField.hidden = format !== 'physical'; linkField.hidden = format !== 'virtual'; location.placeholder = format === 'phone' ? 'Who calls whom, and the number' : 'e.g. Head office, 3rd floor boardroom'; if (format === 'phone') locField.hidden = false }
  const lead = h('select', { 'aria-label': 'Lead interviewer' }, ...teamOptions(t.panel?.[0] || t.assignee || me(), 'Choose…').slice(1))
  const panelSet = new Set((t.panel || []).filter((n) => n !== (t.assignee || '')))
  const panelBox = h('div', { class: 'check-grid' }, ...team.map((u) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: panelSet.has(u.name) ? true : null, onchange: (e) => { if (e.target.checked) panelSet.add(u.name); else panelSet.delete(u.name) } }), h('span', { text: u.name }))))
  const questions = h('textarea', { rows: 4, maxlength: 4000, placeholder: 'One per line. The panel sees them with the scorecard.' }, t.questions || '')
  const notes = h('textarea', { rows: 2, maxlength: 2000 }, t.notes || '')
  const move = h('input', { type: 'checkbox', checked: true })
  const sendMail = h('input', { type: 'checkbox' })
  const mailText = h('textarea', { rows: 9 })
  const mailWrap = h('div', { class: 'stack-sm', hidden: true }, mailText, h('span', { class: 'fine', text: 'Sent from the portal like a reply, and kept in the conversation.' }))
  function draftMail() {
    if (mailText.dataset.edited) return
    const place = format === 'virtual' ? `The interview will be held online${link.value ? `: ${link.value}` : '. We will send the link before the interview.'}` : format === 'phone' ? `We will call you${location.value ? ` (${location.value})` : ''}.` : location.value ? `Venue: ${location.value}` : ''
    mailText.value = fillRec(rec().emails?.invite, { name, job: jobTitle || 'the position', round: roundName(round.value).toLowerCase(), date: longDay(date.value), time: time.value || 'a time to be confirmed', place })
  }
  ;[date, time, location, link, round].forEach((el) => el.addEventListener('change', draftMail))
  mailText.addEventListener('input', () => { mailText.dataset.edited = '1' })
  sendMail.addEventListener('change', () => { mailWrap.hidden = !sendMail.checked; draftMail() })
  const save = h('button', { class: 'btn btn-primary', type: 'submit', text: t.id ? 'Save changes' : 'Schedule' })
  const f = h('form', { class: 'stack' },
    !ref ? h('div', { class: 'grid-form' }, fieldBox('Vacancy', jobSel), fieldBox('Candidate', candSel)) : h('p', { class: 'fine', text: `${name}${jobTitle ? ` · ${jobTitle}` : ''}` }),
    h('div', { class: 'grid-form' }, fieldBox('Round', round), fieldBox('Date', date), fieldBox('Time', time)),
    h('div', {}, h('span', { class: 'fine', text: 'Format' }), formatCtl),
    h('div', { class: 'grid-form' }, locField, linkField),
    h('div', { class: 'grid-form' }, fieldBox('Lead interviewer', lead)),
    h('div', {}, h('span', { class: 'fine', text: 'Panel (each scores the candidate on their own)' }), panelBox),
    fieldBox('Interview questions', questions),
    fieldBox('Notes for the panel', notes),
    !t.id ? h('label', { class: 'check' }, move, h('span', { text: 'Move the application to the interview stage' })) : null,
    !t.id && can('inbox.reply') ? h('label', { class: 'check' }, sendMail, h('span', { text: 'Email the candidate an invitation' })) : null,
    mailWrap, err,
    h('div', { class: 'btn-row' }, save, h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close(), text: 'Cancel' })))
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''
    if (!ref && !t.id) { err.textContent = 'Choose the candidate.'; return }
    save.disabled = true
    const body = { ref, round: round.value, date: date.value, time: time.value, format, location: location.value, link: link.value, lead: lead.value, panel: [...panelSet], questions: questions.value, notes: notes.value, move: move.checked, email: sendMail.checked ? mailText.value : '' }
    try {
      const r = t.id ? await call(`/api/recruit/interviews/${t.id}`, { method: 'PATCH', body: JSON.stringify(body) }) : await call('/api/recruit/interviews', { method: 'POST', body: JSON.stringify(body) })
      close(); toast(r.warning || (t.id ? 'Interview updated' : `${roundName(round.value)} scheduled`), !!r.warning); opts.onDone?.(r.id)
    } catch (x) { err.textContent = x.message; save.disabled = false }
  })
  syncFormat(); draftMail()
  const close = openModal(t.id ? 'Change the interview' : name ? `Schedule an interview with ${name}` : 'Schedule an interview', f, true)
}

async function renderInterview(id) {
  const box = document.getElementById('content')
  let d
  try { d = await call(`/api/recruit/interviews/${id}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'interviews') return
  const t = d.interview
  const redraw = () => renderInterview(id)
  const attend = async (a) => { try { await call(`/api/recruit/interviews/${id}`, { method: 'PATCH', body: JSON.stringify({ attendance: a, round: t.round, date: t.due_on, time: t.due_time, format: t.format, location: t.location, link: t.meeting_link, lead: t.assignee, panel: t.panel.filter((n) => n !== t.assignee), questions: t.questions, notes: t.notes }) }); toast('Saved'); redraw() } catch (x) { toast(x.message, true) } }
  // My scorecard.
  const mine = { scores: { ...(d.mine?.scores || {}) }, recommendation: d.mine?.recommendation || '', notes: d.mine?.notes || '' }
  const scoreRow = (c) => h('div', { class: 'crit-row' }, h('span', { text: c }), h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': c }, ...[1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', 'aria-pressed': String(mine.scores[c] === n), onclick: (e) => {
    mine.scores[c] = mine.scores[c] === n ? undefined : n
    e.currentTarget.parentElement.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(mine.scores[c] === i + 1)))
  } }, String(n)))))
  const myCard = d.canFeedback ? h('section', { class: 'panel pad stack' },
    h('div', {}, h('h3', { text: d.mine ? 'Your scorecard' : 'Give your feedback' }), h('p', { class: 'fine', text: '1 = well below what the role needs, 5 = excellent. Score on your own before reading others’ feedback.' })),
    ...d.criteria.map(scoreRow),
    fieldBox('Your recommendation', h('select', { onchange: (e) => { mine.recommendation = e.target.value } }, ...options(RECOMMEND, mine.recommendation))),
    fieldBox('Notes', h('textarea', { rows: 4, maxlength: 4000, oninput: (e) => { mine.notes = e.target.value } }, mine.notes), 'Evidence for your scores: what they said or did.'),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: async () => {
      try { await call(`/api/recruit/interviews/${id}/feedback`, { method: 'PUT', body: JSON.stringify({ ...mine, scores: Object.fromEntries(Object.entries(mine.scores).filter(([, v]) => v)) }) }); toast('Feedback saved'); redraw() } catch (x) { toast(x.message, true) }
    } }, d.mine ? 'Update my feedback' : 'Submit my feedback'))) : null
  const avg = Object.fromEntries(d.criteria.map((c) => { const v = d.feedback.map((f) => f.scores[c]).filter(Boolean); return [c, v.length ? v.reduce((a, b) => a + b, 0) / v.length : null] }))
  const fbCard = h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h3', { text: 'Panel feedback' }), h('span', { class: 'fine', text: `${d.feedback.length + d.hidden} of ${t.panel.length} submitted` })),
    d.hidden ? h('p', { class: 'pad fine', text: `${d.hidden} ${d.hidden === 1 ? 'scorecard is' : 'scorecards are'} in. You’ll see them once you submit yours.` }) : null,
    d.feedback.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable compare' },
      h('thead', {}, h('tr', {}, h('th', { text: '' }), ...d.feedback.map((f) => h('th', { class: 'c', text: f.author })), d.feedback.length > 1 ? h('th', { class: 'c', text: 'Average' }) : null)),
      h('tbody', {},
        ...d.criteria.map((c) => h('tr', {}, h('td', { text: c }), ...d.feedback.map((f) => h('td', { class: 'c' }, scoreBadge(f.scores[c] ?? null))), d.feedback.length > 1 ? h('td', { class: 'c' }, scoreBadge(avg[c])) : null)),
        h('tr', {}, h('td', { text: 'Recommendation' }), ...d.feedback.map((f) => h('td', { class: 'c', text: REC_WORD[f.recommendation] || '–' })), d.feedback.length > 1 ? h('td') : null))))
      : !d.hidden ? h('p', { class: 'pad fine', text: 'No feedback yet.' }) : null,
    ...d.feedback.filter((f) => f.notes).map((f) => h('div', { class: 'pad fb-note' }, h('b', { text: f.author }), h('p', { text: f.notes }))))
  const fmt = FORMATS.find((x) => x[0] === t.format)?.[1] || 'In person'
  fill(box, h('div', { class: 'page' },
    h('a', { class: 'back-link', href: '#/interviews' }, icon('back'), 'Interviews'),
    pageHead(`${roundName(t.round, t.kind)}: ${t.candidate || t.title}`, [t.job, t.due_on ? `${longDay(t.due_on)}${t.due_time ? ` at ${t.due_time}` : ''}` : null, fmt].filter(Boolean).join(' · '),
      t.ref ? h('a', { class: 'btn btn-quiet btn-small', href: `#/${t.ref}` }, 'Application') : null,
      d.canEdit ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => openInterviewModal({ interview: t, onDone: redraw }) }, 'Change') : null),
    h('div', { class: 'two-col' },
      h('div', { class: 'stack' },
        h('section', { class: 'panel pad stack-sm' },
          h('dl', { class: 'facts' }, ...[['When', t.due_on ? `${longDay(t.due_on)}${t.due_time ? ` at ${t.due_time}` : ''}` : 'No date'], ['Format', fmt], ['Where', t.format === 'virtual' ? null : t.location],
            ['Lead', t.assignee], ['Panel', t.panel.join(', ')], ['Status', t.attendance === 'cancelled' ? 'Cancelled' : t.attendance === 'no_show' ? 'Did not attend' : t.attendance === 'attended' || t.done_at ? 'Took place' : 'Scheduled']]
            .filter(([, v]) => v).flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])),
          t.meeting_link ? h('a', { class: 'btn btn-quiet btn-small', href: t.meeting_link, target: '_blank', rel: 'noopener noreferrer' }, 'Join the meeting') : null,
          t.due_on && t.due_time && t.attendance !== 'cancelled' ? h('p', { class: 'fine' }, 'Add to your calendar: ', calendarLinks({ uid: `task-${t.id}`, title: `${roundName(t.round, t.kind)}: ${t.candidate || t.title}`, date: t.due_on, time: t.due_time, minutes: 45,
            location: t.format === 'virtual' ? (t.meeting_link || 'Video call') : t.location || '', details: [t.job, t.ref ? `Application ${t.ref}` : '', t.meeting_link || ''].filter(Boolean).join('\n') })) : null,
          d.canEdit && t.attendance !== 'cancelled' ? h('div', { class: 'btn-row' },
            t.attendance !== 'attended' ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => attend('attended') }, 'Took place') : null,
            t.attendance !== 'no_show' ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => attend('no_show') }, 'Did not attend') : null,
            h('button', { class: 'btn btn-quiet btn-small danger', type: 'button', onclick: () => { if (confirm('Cancel this interview? The panel is not emailed; tell the candidate from their application.')) attend('cancelled') } }, 'Cancel interview')) : null,
          t.attendance === 'cancelled' && d.canEdit ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => attend('') }, 'Reinstate') : null),
        t.questions ? h('section', { class: 'panel pad stack-sm' }, h('h3', { text: 'Interview questions' }), h('ol', { class: 'q-list' }, ...t.questions.split('\n').filter((x) => x.trim()).map((q) => h('li', { text: q })))) : null,
        t.notes ? h('section', { class: 'panel pad stack-sm' }, h('h3', { text: 'Notes for the panel' }), h('p', { class: 'pre', text: t.notes })) : null,
        fbCard),
      h('div', { class: 'stack' }, myCard, d.criteria.length ? null : h('p', { class: 'fine', text: 'Add scorecard criteria to the vacancy to score interviews.' })))))
}

// ---------- Offers and selection ----------
/** Choose the preferred candidate: the recommendation starts the selection and offer. */
function openSelectModal({ ref, name, job }) {
  const rec_ = h('textarea', { rows: 5, maxlength: 3000, required: true, placeholder: 'Why this candidate: interview results, experience, references…' })
  const position = h('input', { value: job?.title || '', maxlength: 120 })
  const approver = h('select', {}, ...teamOptions(job?.approver || '', 'Anyone who can approve'))
  const err = h('p', { class: 'error', role: 'alert' })
  const save = h('button', { class: 'btn btn-primary', type: 'submit', text: 'Select and continue' })
  const f = h('form', { class: 'stack' },
    h('p', { class: 'fine', text: `Records ${name} as the preferred candidate. Next you add the salary and start date, get approval and send the offer.` }),
    h('div', { class: 'grid-form' }, fieldBox('Position offered', position), fieldBox('Approver', approver)),
    fieldBox('Selection recommendation', rec_, 'Kept with the decision for the audit trail.'),
    err, h('div', { class: 'btn-row' }, save, h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close(), text: 'Cancel' })))
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; save.disabled = true
    try { const r = await call('/api/recruit/offers', { method: 'POST', body: JSON.stringify({ ref, recommendation: rec_.value, position: position.value, approver: approver.value }) }); close(); toast(r.existing ? 'Opened the existing selection' : `${name} selected`); location.hash = `#/offers/${r.id}` } catch (x) { err.textContent = x.message; save.disabled = false }
  })
  const close = openModal(`Select ${name}`, f, true)
}

async function renderOffers(params = {}) {
  if (params.id) return renderOffer(params.id)
  const box = document.getElementById('content')
  const status = params.status || state.offerFilter || 'active'
  state.offerFilter = status
  let d
  try { d = await call(`/api/recruit/offers?status=${status === 'all' ? '' : status}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'offers') return
  const count = Object.fromEntries(d.counts.map((c) => [c.status, c.n]))
  const onboarding = d.counts.reduce((a, c) => a + (c.onboarding || 0), 0)
  const tabs = [['active', 'In progress', (count.selection || 0) + (count.approval || 0) + (count.prepared || 0) + (count.sent || 0)], ['approval', 'Awaiting approval', count.approval || 0],
    ['onboarding', 'Onboarding', onboarding], ['accepted', 'Accepted', count.accepted || 0], ['declined', 'Declined', count.declined || 0], ['withdrawn', 'Withdrawn', count.withdrawn || 0], ['all', 'All', null]]
  fill(box, h('div', { class: 'page' },
    pageHead('Offers and selection', 'From the preferred candidate to a signed offer: recommendation, approval, the offer letter, acceptance and onboarding.'),
    h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Show' }, ...tabs.map(([k, t, n]) => h('button', { type: 'button', 'aria-pressed': String(status === k), onclick: () => { state.offerFilter = k; renderOffers() } }, t, n != null ? h('span', { class: 'c', text: n }) : null))),
    d.items.length ? h('div', { class: 'panel table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ...['Candidate', 'Position', 'Status', 'Salary', 'Start date', 'Offer expires', 'Updated'].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...d.items.map((o) => {
        const expired = o.status === 'sent' && o.expiry_date && o.expiry_date < isoDate(0)
        const left = o.onboarding?.length ? o.onboarding.filter((x) => !x.done).length : null
        return h('tr', { onclick: () => { location.hash = `#/offers/${o.id}` } },
          h('td', {}, h('a', { class: 'cell-main', href: `#/offers/${o.id}` }, h('span', { class: 'avatar xs form-cv', text: initials(o.name) }), h('span', {}, h('b', { text: o.name }), h('small', { class: 'fine block', text: o.ref })))),
          h('td', { 'data-label': 'Position', text: o.position || o.job || '–' }),
          h('td', { 'data-label': 'Status' }, offerTag(o.status), expired ? h('span', { class: 'tag tag-hot', text: 'Expired' }) : null, o.status === 'accepted' && left != null ? h('span', { class: `tag ${left ? 'tag-due' : 'tag-st-won'}`, text: o.completed_at ? 'Completed' : left ? `${left} onboarding steps left` : 'Onboarding done' }) : null),
          h('td', { 'data-label': 'Salary', text: o.salary ? money(o.salary, o.currency, o.salary_period) : '–' }),
          h('td', { 'data-label': 'Start', text: o.start_date ? shortDate(o.start_date) : '–' }),
          h('td', { 'data-label': 'Expires', class: expired ? 'late-t' : '', text: o.expiry_date ? shortDate(o.expiry_date) : '–' }),
          h('td', { 'data-label': 'Updated', class: 'fine', text: agoLong(o.updated_at) }))
      }))))
      : h('div', { class: 'card empty' }, icon('mail'), h('b', { text: 'Nothing here.' }),
        h('span', { class: 'fine', text: 'Choose the preferred candidate from their application (“Select as preferred candidate”) or from Compare candidates on the vacancy.' }))))
}

async function renderOffer(id) {
  const box = document.getElementById('content')
  let d
  try { d = await call(`/api/recruit/offers/${id}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'offers') return
  const o = d.offer
  const redraw = () => renderOffer(id)
  const act = async (action, extra = {}, done) => {
    try { const r = await call(`/api/recruit/offers/${id}/${action}`, { method: 'POST', body: JSON.stringify(extra) }); toast(r.warning || OFFER_STATUS[r.status] || 'Done'); done?.(r); redraw() } catch (x) { toast(x.message, true) }
  }
  const editable = d.canManage && ['selection', 'approval', 'prepared'].includes(o.status)
  const v = { position: o.position || '', salary: o.salary || '', currency: o.currency || rec().currency || 'KES', salary_period: o.salary_period || 'month', start_date: o.start_date || '', expiry_date: o.expiry_date || '', approver: o.approver || '', recommendation: o.recommendation || '' }
  const inp = (k, extra = {}) => h('input', { value: v[k], disabled: editable ? null : true, ...extra, oninput: (e) => { v[k] = e.target.value } })
  const saveDetails = async () => { try { await call(`/api/recruit/offers/${id}`, { method: 'PATCH', body: JSON.stringify(v) }); toast('Saved'); return true } catch (x) { toast(x.message, true); return false } }
  const flow = ['selection', 'approval', 'prepared', 'sent', 'accepted']
  const at = flow.indexOf(o.status)
  const letter = h('textarea', { class: 'letter', rows: 18, disabled: d.canManage && o.status === 'prepared' ? null : true }, o.letter || d.draftLetter)
  const printLetter = () => {
    document.querySelector('.print-sheet')?.remove()
    document.body.append(h('div', { class: 'print-sheet' }, h('pre', { text: letter.value })))
    document.body.classList.add('print-letter'); window.print(); setTimeout(() => document.body.classList.remove('print-letter'), 500)
  }
  const sendOffer = () => {
    const msg = h('textarea', { rows: 8 }, d.draftEmail)
    const err = h('p', { class: 'error', role: 'alert' })
    const f = h('form', { class: 'stack' }, h('p', { class: 'fine', text: `To ${o.email}. The offer letter is added below your message.` }), msg, err,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', type: 'submit', text: 'Send the offer' }), h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close(), text: 'Cancel' })))
    f.addEventListener('submit', async (e) => { e.preventDefault(); close(); await act('send', { message: msg.value, letter: letter.value }) })
    const close = openModal(`Email the offer to ${o.name}`, f, true)
  }
  const withNote = (action, question, required = false) => () => { const note = prompt(question); if (note === null || (required && !note.trim())) return; act(action, { note }, action === 'accept' ? (r) => { if (r.allFilled && r.jobId && confirm('All positions for this vacancy are now filled. Close the vacancy?')) location.hash = `#/jobs/${r.jobId}` } : null) }
  const btn = (cls, text, onclick) => h('button', { class: `btn ${cls} btn-small`, type: 'button', onclick }, text)
  const actions = [
    o.status === 'selection' && d.canManage ? btn('btn-primary', d.needsApproval && !d.canApprove ? 'Send for approval' : 'Prepare the offer', async () => { if (editable && !(await saveDetails())) return; act('submit') }) : null,
    o.status === 'approval' && d.canApprove ? btn('btn-primary', 'Approve', async () => { const note = prompt('Approve this selection? Add a note (optional):'); if (note !== null) act('approve', { note }) }) : null,
    o.status === 'approval' && d.canApprove ? btn('btn-quiet', 'Return for changes', withNote('reject', 'What should change? (sent to the recruiter)', true)) : null,
    o.status === 'prepared' && d.canManage && can('inbox.reply') ? btn('btn-primary', 'Email the offer', async () => { if (await saveDetails()) sendOffer() }) : null,
    o.status === 'prepared' && d.canManage ? btn('btn-quiet', 'Mark as sent (handed over)', async () => { if (await saveDetails() && confirm('Record the offer as sent without emailing it?')) act('send', { email: false, letter: letter.value }) }) : null,
    o.status === 'sent' && d.canManage ? btn('btn-primary', 'Offer accepted', withNote('accept', 'Offer accepted. Add a note (optional), e.g. signed copy received:')) : null,
    o.status === 'sent' && d.canManage ? btn('btn-quiet', 'Offer declined', withNote('decline', 'Why did they decline? (optional)')) : null,
    ['selection', 'approval', 'prepared', 'sent'].includes(o.status) && d.canManage ? btn('btn-quiet danger', 'Withdraw', withNote('withdraw', 'Why is this withdrawn?', true)) : null,
  ].filter(Boolean)
  // Onboarding checklist.
  const items = (o.onboarding || []).map((x) => ({ ...x }))
  const saveOnb = async () => { try { await call(`/api/recruit/offers/${id}/onboarding`, { method: 'PUT', body: JSON.stringify({ items }) }); redraw() } catch (x) { toast(x.message, true) } }
  const onb = o.status === 'accepted' ? h('section', { class: 'panel pad stack' },
    h('div', { class: 'row-between' }, h('h3', { text: 'Onboarding' }), h('span', { class: 'fine', text: `${items.filter((x) => x.done).length} of ${items.length} done` })),
    h('ul', { class: 'onb-list' }, ...items.map((x) => h('li', { class: x.done ? 'done' : '' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: x.done ? true : null, disabled: d.canManage && !o.completed_at ? null : true, onchange: (e) => { x.done = e.target.checked; saveOnb() } }), h('span', { text: x.item })),
      x.done && x.by ? h('span', { class: 'fine', text: `${x.by} · ${agoLong(x.at)}` }) : null))),
    d.canManage && !o.completed_at ? h('div', { class: 'btn-row' },
      h('input', { placeholder: 'Add a step…', maxlength: 120, onkeydown: (e) => { if (e.key === 'Enter' && e.target.value.trim()) { e.preventDefault(); items.push({ item: e.target.value.trim(), done: false }); saveOnb() } } }),
      btn(items.every((x) => x.done) ? 'btn-primary' : 'btn-quiet', 'Complete recruitment', () => { if (items.some((x) => !x.done) && !confirm('Some onboarding steps are not ticked. Complete anyway?')) return; act('complete') })) : null,
    o.completed_at ? h('p', { class: 'fine ok-line', text: `Recruitment completed ${agoLong(o.completed_at)}.` }) : null) : null
  const timeline = [['Selected', o.recommended_by, o.created_at], ['Approved', o.approved_by, o.approved_at], ['Sent', null, o.sent_at], [o.status === 'declined' ? 'Declined' : o.status === 'withdrawn' ? 'Withdrawn' : 'Accepted', null, o.responded_at]].filter(([, , at2]) => at2)
  fill(box, h('div', { class: 'page' },
    h('a', { class: 'back-link', href: '#/offers' }, icon('back'), 'Offers'),
    pageHead(`${o.name}: ${o.position || o.job || 'Offer'}`, [OFFER_STATUS[o.status], o.job_ref, o.department].filter(Boolean).join(' · '),
      h('a', { class: 'btn btn-quiet btn-small', href: `#/${o.ref}` }, 'Application'),
      h('a', { class: 'btn btn-quiet btn-small', href: `#/candidates/${o.contact_id}` }, 'Candidate')),
    !['declined', 'withdrawn'].includes(o.status) ? h('ol', { class: 'life-flow' }, ...['Pending selection', 'Approval', 'Offer prepared', 'Offer sent', 'Accepted'].map((label, i) => h('li', { class: i < at ? 'done' : i === at ? 'now' : '' }, h('span', { text: i < at ? '✓' : String(i + 1) }), label)))
      : h('div', { class: 'status-line warn' }, `${OFFER_STATUS[o.status]}${o.response_note ? `: ${o.response_note}` : ''}`),
    o.status === 'selection' && o.approval_note ? h('div', { class: 'status-line warn' }, `Returned by the approver: ${o.approval_note}`) : null,
    o.status === 'sent' && o.expiry_date && o.expiry_date < isoDate(0) ? h('div', { class: 'status-line warn' }, `The offer expired on ${shortDate(o.expiry_date)}. Record the answer, or withdraw it.`) : null,
    h('div', { class: 'two-col' },
      h('div', { class: 'stack' },
        h('section', { class: 'panel pad stack' },
          h('h3', { text: 'Offer details' }),
          h('div', { class: 'grid-form' },
            fieldBox('Position', inp('position', { maxlength: 120 })),
            fieldBox('Salary', inp('salary', { inputmode: 'numeric', placeholder: 'e.g. 95000' })),
            fieldBox('Currency', inp('currency', { maxlength: 6 })),
            fieldBox('Per', h('select', { disabled: editable ? null : true, onchange: (e) => { v.salary_period = e.target.value } }, ...options([['month', 'Month'], ['year', 'Year']], v.salary_period))),
            fieldBox('Expected start date', inp('start_date', { type: 'date' })),
            fieldBox('Offer expires', inp('expiry_date', { type: 'date', min: isoDate(0) })),
            fieldBox('Approver', h('select', { disabled: editable ? null : true, onchange: (e) => { v.approver = e.target.value } }, ...teamOptions(v.approver, 'Anyone who can approve')))),
          fieldBox('Selection recommendation', h('textarea', { rows: 4, maxlength: 3000, disabled: editable ? null : true, oninput: (e) => { v.recommendation = e.target.value } }, v.recommendation)),
          editable ? h('div', { class: 'btn-row' }, btn('btn-quiet', 'Save details', async () => { if (await saveDetails()) redraw() })) : null,
          actions.length ? h('div', { class: 'btn-row action-row' }, ...actions) : o.status === 'approval' ? h('p', { class: 'fine', text: `Waiting for ${o.approver || 'an approver'}.` }) : null),
        onb),
      h('div', { class: 'stack' },
        ['prepared', 'sent', 'accepted'].includes(o.status) || (d.canManage && o.status !== 'withdrawn') ? h('section', { class: 'panel pad stack' },
          h('div', { class: 'row-between' }, h('h3', { text: 'Offer letter' }), btn('btn-quiet', 'Print or save as PDF', printLetter)),
          o.status === 'prepared' ? h('p', { class: 'fine', text: 'Check and edit the letter before sending. The template is in Settings → Hiring process → Offers.' }) : o.status === 'selection' || o.status === 'approval' ? h('p', { class: 'fine', text: 'A draft from the template. It can be edited once the selection is approved.' }) : null,
          letter) : null,
        h('section', { class: 'panel pad stack-sm' }, h('h3', { text: 'Decision record' }),
          h('ul', { class: 'mlist' }, ...timeline.map(([k, who, when]) => h('li', {}, h('div', { class: 'ml-main' }, h('span', { text: `${k}${who ? ` by ${who}` : ''}` }), h('span', { class: 'fine', text: full(when) }))))),
          o.approval_note && o.status !== 'selection' ? h('p', { class: 'fine', text: `Approver’s note: ${o.approval_note}` }) : null)))))
}

// ---------- Candidate profile ----------
async function renderCandidate(id) {
  const box = document.getElementById('content')
  let d
  try { d = await call(`/api/recruit/candidates/${id}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'candidate') return
  const c = d.contact
  const p = d.profile || {}
  const said = d.from_applications
  const edit = canRecruit()
  const redraw = () => renderCandidate(id)
  const v = { location: p.location || '', education: p.education || '', experience: p.experience || '', skills: p.skills || '', certifications: p.certifications || '', linkedin: p.linkedin || '', portfolio: p.portfolio || '', summary: p.summary || '' }
  let dirty = false
  const saveBtn = h('button', { class: 'btn btn-primary btn-small', type: 'button', hidden: true, onclick: async () => {
    try { await call(`/api/recruit/candidates/${id}`, { method: 'PUT', body: JSON.stringify(v) }); dirty = false; toast('Profile saved'); redraw() } catch (x) { toast(x.message, true) }
  } }, 'Save profile')
  const field = (k, label, ph, rows = 0) => fieldBox(label, h(rows ? 'textarea' : 'input', { rows: rows || null, value: rows ? null : v[k], placeholder: ph || '', disabled: edit ? null : true, maxlength: 2000, oninput: (e) => { v[k] = e.target.value; dirty = true; saveBtn.hidden = false } }, rows ? v[k] : null))
  const togglePool = async () => {
    const note = !p.pool ? prompt('Keep in the talent pool. Add a note for future vacancies (optional), e.g. “Strong for finance roles”:', p.pool_note || '') : null
    if (!p.pool && note === null) return
    try { await call(`/api/recruit/candidates/${id}/pool`, { method: 'POST', body: JSON.stringify({ pool: !p.pool, note }) }); toast(p.pool ? 'Removed from the talent pool' : 'Kept in the talent pool'); redraw() } catch (x) { toast(x.message, true) }
  }
  state.leaveGuard = () => !dirty || confirm('Leave without saving the profile?')
  fill(box, h('div', { class: 'page' },
    h('a', { class: 'back-link', href: p.pool ? '#/pool' : '#/talent' }, icon('back'), p.pool ? 'Talent pool' : 'Candidates'),
    pageHead(c.name, [c.email, c.phone].filter(Boolean).join(' · '),
      edit ? h('button', { class: `btn ${p.pool ? 'btn-quiet' : 'btn-primary'} btn-small`, type: 'button', onclick: togglePool }, p.pool ? '★ In the talent pool' : '☆ Keep in talent pool') : p.pool ? h('span', { class: 'tag', text: '★ Talent pool' }) : null,
      can('contacts.view') ? h('a', { class: 'btn btn-quiet btn-small', href: `#/contacts/${c.id}` }, 'Contact record') : null,
      edit ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', title: 'Fill empty profile fields from the latest CV and make it searchable', onclick: () => readCvNow(id, redraw) }, 'Read CV') : null,
      can('recruit.privacy') ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => candidateData(c, () => { location.hash = '#/talent' }) }, 'Their data') : null),
    p.erase_requested_at ? h('div', { class: 'status-line warn' }, `The candidate asked for their data to be deleted (${dayName(p.erase_requested_at)}).`, can('recruit.privacy') ? ' Use “Their data” to delete it.' : ' Someone with the “Candidate data requests” permission can delete it.') : null,
    p.pool_consent ? h('p', { class: 'fine', text: `Agreed to be kept for future vacancies${p.consent_at ? ` on ${dayName(p.consent_at)}` : ''}${p.keep_until ? ` · kept until ${dayName(p.keep_until)}` : ''}.` }) : null,
    p.cv_read_at ? h('p', { class: 'fine', text: `Profile read from the CV of ${p.cv_read_from} (${dayName(p.cv_read_at)}).` }) : null,
    p.pool && p.pool_note ? h('div', { class: 'status-line' }, `Talent pool note: ${p.pool_note}`) : null,
    d.duplicates.length ? h('section', { class: 'panel pad stack-sm dup-box' },
      h('b', { text: 'Possible duplicate profiles' }), h('p', { class: 'fine', text: 'Same name or phone number under another email. If it is the same person, merge them so all applications are in one place.' }),
      h('ul', { class: 'mlist' }, ...d.duplicates.map((x) => h('li', {}, h('div', { class: 'ml-main' }, h('a', { href: `#/candidates/${x.id}`, text: x.name }), h('span', { class: 'fine', text: [x.email, x.phone, `${x.applications} applications`].filter(Boolean).join(' · ') })),
        d.canMerge ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => {
          if (!confirm(`Merge ${x.name} (${x.email}) into this profile? Their applications move here and the other record is removed.`)) return
          try { await call(`/api/contacts/${c.id}/merge`, { method: 'POST', body: JSON.stringify({ from: x.id }) }); toast('Merged'); redraw() } catch (err) { toast(err.message, true) }
        } }, 'Merge into this one') : null)))) : null,
    h('div', { class: 'two-col' },
      h('div', { class: 'stack' },
        h('section', { class: 'panel pad stack' },
          h('div', { class: 'row-between' }, h('h3', { text: 'Profile' }), saveBtn),
          h('div', { class: 'grid-form' },
            field('location', 'Location', said.location), field('linkedin', 'LinkedIn', said.linkedin || 'https://linkedin.com/in/…'), field('portfolio', 'Portfolio or website', 'https://…'),
            field('education', 'Education', said.education, 2), field('experience', 'Professional experience', said.experience ? `${said.experience} (from their application)` : 'Roles and years', 3),
            field('skills', 'Skills and competencies', 'One per line', 3), field('certifications', 'Certifications', 'One per line', 2)),
          field('summary', 'Recruiter’s summary', 'What stands out about this person', 3),
          said.field ? h('p', { class: 'fine', text: `Career field (from their CV): ${said.field}` }) : null)),
      h('div', { class: 'stack' },
        h('section', { class: 'panel' },
          h('div', { class: 'panel-h' }, h('h3', { text: `Applications (${d.applications.length})` }), h('span', { class: 'fine', text: 'One person, every vacancy they applied for' })),
          h('ul', { class: 'app-list' }, ...d.applications.map((a) => h('li', {}, h('a', { href: `#/${a.ref}` },
            h('div', { class: 'row-between' }, h('b', { text: a.job || 'General CV' }), stageTag(a.stage)),
            h('span', { class: 'fine' }, [a.ref, a.job_ref, a.source, `Applied ${agoLong(a.created_at)}`, a.owner ? `Recruiter: ${a.owner}` : ''].filter(Boolean).join(' · ')),
            h('div', { class: 'chips-row' }, a.screen_score != null ? h('span', { class: 'fine' }, 'Screening ', scoreBadge(a.screen_score)) : null, decisionTag(a.screen_decision), offerTag(a.offer),
              a.regret_sent_at ? h('span', { class: 'tag', text: 'Told: not successful' }) : null)))))),
        d.interviews.length ? h('section', { class: 'panel' },
          h('div', { class: 'panel-h' }, h('h3', { text: 'Interview history' })),
          h('ul', { class: 'iv-list' }, ...d.interviews.map((t) => h('li', { class: 'iv' }, h('a', { href: `#/interviews/${t.id}` },
            h('span', { class: 'iv-time', text: t.due_on ? shortDate(t.due_on) : '–' }),
            h('span', { class: 'iv-b' }, h('span', { class: 'iv-t' }, h('span', { class: `kind kind-${t.kind}`, text: roundName(t.round, t.kind) }), h('b', { text: t.job || '' })),
              h('span', { class: 'fine', text: [t.assignee, t.attendance === 'cancelled' ? 'Cancelled' : t.attendance === 'no_show' ? 'Did not attend' : '', t.feedback ? `${t.feedback} scorecards` : 'No feedback yet'].filter(Boolean).join(' · ') }))))))) : null))))
}

// ---------- Recruitment reports ----------
async function renderRecruitReports() {
  const box = document.getElementById('content')
  const f = state.rr || (state.rr = { from: isoDate(-365), to: isoDate(0), department: '', job: '', recruiter: '' })
  const qs = new URLSearchParams(Object.entries(f).filter(([, x]) => x)).toString()
  let d
  try { d = await call(`/api/recruit/reports?${qs}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'recruit-reports') return
  const m = d.metrics
  const j = d.job
  const set = (k, v) => { f[k] = v; renderRecruitReports() }
  const pickJob = (id) => { f.job = id ? String(id) : ''; if (id) { f.department = ''; f.recruiter = '' } renderRecruitReports(); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const tile = (label, v, sub) => h('div', { class: 'kpi' }, h('span', { class: 'k', text: label }), h('span', { class: 'v', text: v == null ? '–' : String(v) }), sub ? h('span', { class: 's', text: sub }) : null)
  const pc = (v) => (v == null ? '–' : `${v}%`)
  const table = (title, rows, first) => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: title })),
    rows.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable' },
      h('thead', {}, h('tr', {}, h('th', { text: first }), ...['Applications', 'Shortlisted', 'Interviewed', 'Offers', 'Hired', 'Interview rate', 'Days to hire'].map((t) => h('th', { class: 'c', text: t })))),
      h('tbody', {}, ...rows.map((r) => h('tr', {}, h('td', { text: r.key }), ...[r.applications, r.shortlisted, r.interviewed, r.offers, r.hired, pc(r.interviewRate), r.timeToHire ?? '–'].map((x) => h('td', { class: 'c', text: String(x) })))))))
      : h('p', { class: 'pad fine', text: 'No applications in this period.' }))
  const preset = (days, label) => h('button', { type: 'button', 'aria-pressed': String(f.from === isoDate(-days) && f.to === isoDate(0)), onclick: () => { f.from = isoDate(-days); f.to = isoDate(0); renderRecruitReports() } }, label)

  // Applications over time: a week or a month per point, with how many of them reached an interview.
  const t = d.trend || { unit: 'month', rows: [] }
  const week = t.unit === 'week'
  const trendSeries = [{ key: 'applications', label: 'Applications', cls: 'cv' }, { key: 'interviewed', label: 'Reached interview', cls: 'enquiry' }]
  const trendOpt = { unit: t.unit, width: 560, short: (r) => (week ? shortDate(r.start) : monthName(r.start)), long: (r) => `${week ? `Week of ${shortDate(r.start)}` : monthName(r.start, true)}${r === t.rows[t.rows.length - 1] ? ' (so far)' : ''}` }
  const trendPanel = h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('div', {}, h('h3', { text: 'Applications over time' }), h('span', { class: 'fine', text: `One point per ${t.unit}${j ? `, for ${j.title}` : ''}` })),
      h('div', { class: 'legend' }, ...trendSeries.map((s) => h('span', {}, h('i', { class: `sw-${s.cls}` }), s.label)))),
    h('div', { class: 'pad' }, t.rows.some((r) => r.applications)
      ? (state.rrTable ? h('table', { class: 'data-table' }, h('thead', {}, h('tr', {}, h('th', { text: week ? 'Week of' : 'Month' }), ...trendSeries.map((s) => h('th', { class: 'num', text: s.label })))),
        h('tbody', {}, ...t.rows.map((r) => h('tr', {}, h('td', { text: trendOpt.long(r) }), ...trendSeries.map((s) => h('td', { class: 'num', text: r[s.key] }))))))
        : monthChart(t.rows, trendSeries, 'line', trendOpt))
      : h('p', { class: 'fine', text: 'No applications in this period.' }),
    t.rows.some((r) => r.applications) ? h('button', { class: 'table-toggle', type: 'button', onclick: () => { state.rrTable = !state.rrTable; renderRecruitReports() }, text: state.rrTable ? 'Show as a chart' : 'Show as a table' }) : null))

  // The funnel: how many applications in the period reached each stage.
  const path = (d.stages || []).filter((s) => !['lost', 'closed'].includes(s.status))
  const applied = m.applications
  const funnelPanel = h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('div', {}, h('h3', { text: 'Hiring funnel' }), h('span', { class: 'fine', text: 'Applications in the period that reached each stage' }))),
    h('div', { class: 'pad' }, applied ? bizBars(path.map((s, i) => { const n = i ? s.reached : applied; return { label: s.label, n, note: i ? `${Math.round((n / applied) * 100)}%` : null } }))
      : h('p', { class: 'fine', text: 'No applications in this period.' })))

  // One vacancy chosen: what it is, and how far along it is.
  const jobHead = j ? h('section', { class: 'panel job-focus' },
    h('div', { class: 'jf-main' },
      h('span', { class: 'fine', text: 'Analytics for one vacancy' }),
      h('h3', {}, j.title, ' ', h('span', { class: `st job-${j.status}`, text: j.outcome || JOB_STATUS[j.status] || j.status })),
      h('span', { class: 'fine', text: [j.ref, j.department, j.location, j.officer ? `Recruiter: ${j.officer}` : null, j.published_at ? `Published ${shortDate(String(j.published_at).slice(0, 10))}` : 'Not published yet', j.closing_date ? `Closes ${shortDate(j.closing_date)}` : null].filter(Boolean).join(' · ') })),
    h('div', { class: 'jf-stats' },
      h('div', {}, h('b', { text: `${m.filled}/${j.openings || 1}` }), h('span', { text: 'Positions filled' })),
      h('div', {}, h('b', { text: j.daysOpen ?? '–' }), h('span', { text: 'Days open' })),
      h('div', {}, h('b', { text: j.allApplications }), h('span', { text: 'Applications, all time' })),
      h('div', {}, h('b', { text: j.inProgress }), h('span', { text: 'Still in progress' }))),
    h('div', { class: 'jf-acts' },
      h('a', { class: 'btn btn-quiet btn-small', href: `#/jobs/${j.id}` }, 'Open the vacancy'),
      j.allApplications ? h('a', { class: 'btn btn-quiet btn-small', href: `#/screening?job=${j.id}` }, 'Screening') : null,
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => pickJob('') }, 'All vacancies'))) : null

  fill(box, h('div', { class: 'page' }, can('analytics.view') ? analyticsStrip('recruitment') : null,
    pageHead('Recruitment analytics', 'How effective recruitment is: from applications to people hired. Choose a vacancy to see the figures for that job alone.',
      h('a', { class: 'btn btn-quiet', href: `/api/recruit/reports?${qs}&format=csv` }, icon('download'), j ? 'Export' : 'Export by vacancy')),
    h('div', { class: 'toolbar filters-row' },
      h('label', { class: 'field inline job-pick' }, 'Vacancy', h('select', { onchange: (e) => pickJob(e.target.value) }, ...options([['', 'All vacancies'], ...d.filters.jobs.map((x) => [String(x.id), x.ref ? `${x.title} (${x.ref})` : x.title])], f.job))),
      h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'Period' }, preset(30, '30 days'), preset(90, '90 days'), preset(365, '12 months')),
      h('label', { class: 'field inline' }, 'From', h('input', { type: 'date', value: f.from, onchange: (e) => set('from', e.target.value) })),
      h('label', { class: 'field inline' }, 'To', h('input', { type: 'date', value: f.to, onchange: (e) => set('to', e.target.value) })),
      j ? null : h('label', { class: 'field inline' }, 'Department', h('select', { onchange: (e) => set('department', e.target.value) }, ...options([['', 'All'], ...d.filters.departments.map((x) => [x, x])], f.department))),
      j ? null : h('label', { class: 'field inline' }, 'Officer', h('select', { onchange: (e) => set('recruiter', e.target.value) }, ...options([['', 'All'], ...d.filters.officers.map((x) => [x, x])], f.recruiter)))),
    jobHead,
    h('div', { class: 'kpis' },
      j ? null : tile('Total vacancies', m.vacancies, 'Created in the period'), j ? null : tile('Active vacancies', m.active, 'Published now'),
      tile('Applications', m.applications, j ? 'In the period' : null),
      tile('Shortlisted', m.shortlisted, applied ? `${Math.round((m.shortlisted / applied) * 100)}% of applications` : null),
      tile('Interview conversion', pc(m.interviewRate), `${m.interviewed} reached interview`), tile('Offers issued', m.offers, `${pc(m.offerAcceptance)} accepted`),
      tile('Hired', m.filled), tile('Time to hire', m.timeToHire == null ? null : `${m.timeToHire} days`, 'Median, application to acceptance'),
      j ? null : tile('Vacancy success rate', pc(m.successRate), 'Closed vacancies filled')),
    h('div', { class: 'grid-2 rr-charts' }, trendPanel, funnelPanel),
    stageTimesPanel(d.stages || []),
    j ? table('Source of applicants', d.bySource, 'Source') : h('div', { class: 'grid-2' }, table('Source of applicants', d.bySource, 'Source'), table('By department', d.byDepartment, 'Department')),
    j ? null : table('By recruitment officer', d.byOfficer, 'Officer'),
    j ? null : h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'By vacancy' }), h('span', { class: 'fine', text: 'Choose a row to see that vacancy’s analytics' })),
      d.byVacancy.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable' },
        h('thead', {}, h('tr', {}, ...['Vacancy', 'Department', 'Officer', 'Status', 'Days open', 'Applications', 'Shortlisted', 'Interviewed', 'Offers', 'Hired'].map((x, i) => h('th', { class: i > 3 ? 'c' : null, text: x })))),
        h('tbody', {}, ...d.byVacancy.map((v) => h('tr', { class: 'clickable', tabindex: 0, onclick: () => pickJob(v.id), onkeydown: (e) => { if (e.key === 'Enter') pickJob(v.id) } },
          h('td', {}, h('b', { text: v.title }), h('small', { class: 'fine block', text: v.ref || '' })),
          h('td', { text: v.department || '–' }), h('td', { text: v.officer || '–' }),
          h('td', {}, h('span', { class: `st job-${v.status}`, text: v.outcome || JOB_STATUS[v.status] })),
          ...[v.daysOpen ?? '–', v.applications, v.shortlisted, v.interviewed, v.offers, `${v.hired}/${v.openings}`].map((x) => h('td', { class: 'c', text: String(x) }))))))) : h('p', { class: 'pad fine', text: 'No vacancies match.' }))))
}

// ---------- deleting one finished application ----------
const DELETE_REASONS = ['The keeping period has ended', 'The candidate asked us to delete it', 'Duplicate application', 'Sent by mistake or spam', 'Other']
function deleteApplicationModal(e) {
  let reason = DELETE_REASONS[0], note = '', typed = ''
  const err = h('div', { class: 'error', role: 'alert' })
  const go = h('button', { class: 'btn btn-danger', type: 'submit', disabled: true, text: 'Delete for good' })
  const f = h('form', { class: 'stack' },
    h('p', { text: `This deletes ${e.ref}${e.job ? ` (${e.job.title})` : ''} with its CV, files, emails, scores, interviews and offer. If ${e.name} has no other applications or enquiries, their candidate profile goes too. It can’t be undone.` }),
    h('p', { class: 'fine', text: 'The activity log keeps the reference, who deleted it and why, without the person’s name.' }),
    fieldBox('Why is it being deleted?', h('select', { onchange: (x) => { reason = x.target.value } }, ...options(DELETE_REASONS.map((r) => [r, r]), reason))),
    fieldBox('Note (optional)', h('input', { maxlength: 200, oninput: (x) => { note = x.target.value } })),
    fieldBox(`Type ${e.ref} to confirm`, h('input', { autocomplete: 'off', oninput: (x) => { typed = x.target.value.trim().toUpperCase(); go.disabled = typed !== e.ref } })),
    err,
    h('div', { class: 'btn-row' }, go, h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close(), text: 'Cancel' })))
  f.addEventListener('submit', async (x) => {
    x.preventDefault(); fill(err)
    try {
      const r = await call(`/api/recruit/applications/${e.ref}`, { method: 'DELETE', body: JSON.stringify({ confirm: typed, reason: note ? `${reason}: ${note}` : reason }) })
      close(); toast(r.profileDeleted ? `${e.ref} and the candidate’s profile were deleted` : `${e.ref} was deleted`)
      location.hash = inboxHash()
    } catch (y) { fill(err, y.message) }
  })
  const close = openModal('Delete this application?', f)
}

// ---------- the application (inbox): screening, documents, references and selection ----------
/** Cards shown on a CV application in the inbox. */
function applicationCards(e, refresh) {
  const box = h('div', { class: 'stack' })
  const draw = async () => {
    const [docs, refs] = await Promise.all([
      call(`/api/enquiries/${e.ref}/documents`).catch(() => null),
      call(`/api/enquiries/${e.ref}/references`).catch(() => null)])
    const edit = canRecruit()
    // Screening summary.
    const scr = e.screen_decision || e.screened_at || e.screen_score != null ? h('div', { class: 'stack-sm' },
      h('div', { class: 'chips-row' }, decisionTag(e.screen_decision), e.screen_musts ? h('span', { class: 'tag', text: `Must-haves ${e.screen_musts}` }) : null, e.screen_score != null ? h('span', { class: 'fine' }, 'Score ', scoreBadge(e.screen_score)) : null),
      e.screen_reason ? h('p', { class: 'fine', text: e.screen_reason }) : null,
      e.screened_by ? h('span', { class: 'fine', text: `By ${e.screened_by}, ${agoLong(e.screened_at)}` }) : null)
      : h('p', { class: 'fine', text: e.screener ? `Waiting for ${e.screener} to screen.` : 'Not screened yet.' })
    const docRows = docs ? docs.items : []
    const DOC = [['missing', 'Missing'], ['received', 'Received'], ['verified', 'Verified'], ['rejected', 'Not valid']]
    const saveDocs = async () => { try { await call(`/api/enquiries/${e.ref}/documents`, { method: 'PUT', body: JSON.stringify({ items: docRows }) }); draw() } catch (x) { toast(x.message, true) } }
    const REFS = [['pending', 'To contact'], ['contacted', 'Contacted'], ['received', 'Reference received'], ['unable', 'Could not reach']]
    const OUT = [['', 'No outcome yet'], ['positive', 'Positive'], ['neutral', 'Neutral'], ['concerns', 'Concerns']]
    fill(box,
      h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h3', { text: 'Screening' }), edit && e.job ? h('a', { class: 'link-btn', href: `#/screening?job=${e.job.id}`, text: 'Open screening' }) : null),
        h('div', { class: 'card-b' }, scr)),
      h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h3', { text: 'Next steps' })),
        h('div', { class: 'card-b btn-col' },
          edit ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => openInterviewModal({ ref: e.ref, name: e.name, job: e.job, onDone: refresh }) }, '+ Schedule interview') : null,
          (can('recruit.offers') || can('jobs.manage')) && !e.offer ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => openSelectModal({ ref: e.ref, name: e.name, job: e.job }) }, 'Select as preferred candidate') : null,
          e.offer ? h('a', { class: 'btn btn-quiet btn-small', href: `#/offers/${e.offer.id}` }, `Offer: ${OFFER_STATUS[e.offer.status]}`) : null,
          h('a', { class: 'btn btn-quiet btn-small', href: `#/candidates/${e.contact_id}` }, 'Candidate profile'),
          can('recruit.delete') && ['lost', 'closed'].includes(e.status) ? h('button', { class: 'btn btn-quiet btn-small danger-text', type: 'button', onclick: () => deleteApplicationModal(e) }, 'Delete application') : null)),
      docs ? h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h3', { text: 'Documents' }), h('span', { class: 'fine', text: `${docRows.filter((x) => x.status === 'verified').length}/${docRows.length} verified` })),
        h('div', { class: 'card-b stack-sm' },
          ...docRows.map((x) => h('div', { class: 'doc-row' }, h('span', { class: `dot-doc d-${x.status}` }), h('span', { class: 'grow', title: x.by ? `${x.by} · ${full(x.at)}` : null, text: x.name }),
            edit ? h('select', { 'aria-label': x.name, onchange: (ev) => { x.status = ev.target.value; saveDocs() } }, ...options(DOC, x.status)) : h('span', { class: 'fine', text: DOC.find((o) => o[0] === x.status)?.[1] }))),
          docs.files.length ? h('p', { class: 'fine', text: `Attached with the application: ${docs.files.map((f) => f.label).join(', ')}` }) : null,
          edit ? h('button', { class: 'link-btn', type: 'button', onclick: () => { const n = prompt('Document name, e.g. Driving licence'); if (n?.trim()) { docRows.push({ name: n.trim(), status: 'missing' }); saveDocs() } }, text: '+ Another document' }) : null)) : null,
      refs ? h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h3', { text: 'Reference checks' }), edit ? h('button', { class: 'link-btn', type: 'button', onclick: () => {
          const v = { name: '', organisation: '', relationship: '', phone: '', email: '' }
          const inp = (k, l) => fieldBox(l, h('input', { maxlength: 120, oninput: (ev) => { v[k] = ev.target.value } }))
          const err = h('p', { class: 'error', role: 'alert' })
          const f = h('form', { class: 'stack' }, h('div', { class: 'grid-form' }, inp('name', 'Referee name'), inp('organisation', 'Organisation'), inp('relationship', 'Relationship, e.g. former manager'), inp('phone', 'Phone'), inp('email', 'Email')), err,
            h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', type: 'submit', text: 'Add referee' }), h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close(), text: 'Cancel' })))
          f.addEventListener('submit', async (ev) => { ev.preventDefault(); try { await call(`/api/enquiries/${e.ref}/references`, { method: 'POST', body: JSON.stringify(v) }); close(); draw() } catch (x) { err.textContent = x.message } })
          const close = openModal('Add a referee', f)
        }, text: '+ Add' }) : null),
        h('div', { class: 'card-b stack-sm' }, refs.items.length ? null : h('p', { class: 'fine', text: 'No referees recorded yet.' }),
          ...refs.items.map((r) => h('div', { class: 'ref-row' },
            h('div', { class: 'row-between' }, h('b', { text: r.name }), r.outcome ? h('span', { class: `tag ${r.outcome === 'positive' ? 'tag-st-won' : r.outcome === 'concerns' ? 'tag-st-lost' : ''}`, text: OUT.find((o) => o[0] === r.outcome)?.[1] }) : null),
            h('span', { class: 'fine', text: [r.relationship, r.organisation, r.phone, r.email].filter(Boolean).join(' · ') }),
            edit ? h('div', { class: 'btn-row' },
              h('select', { 'aria-label': 'Status', onchange: async (ev) => { try { await call(`/api/recruit/references/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: ev.target.value, outcome: r.outcome, notes: r.notes }) }); draw() } catch (x) { toast(x.message, true) } } }, ...options(REFS, r.status)),
              h('select', { 'aria-label': 'Outcome', onchange: async (ev) => { try { await call(`/api/recruit/references/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: r.status, outcome: ev.target.value, notes: r.notes }) }); draw() } catch (x) { toast(x.message, true) } } }, ...options(OUT, r.outcome || '')),
              h('button', { class: 'link-btn', type: 'button', onclick: async () => { const n = prompt('What did the referee say?', r.notes || ''); if (n === null) return; try { await call(`/api/recruit/references/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: r.status === 'pending' ? 'received' : r.status, outcome: r.outcome, notes: n }) }); draw() } catch (x) { toast(x.message, true) } }, text: 'Notes' }),
              h('button', { class: 'link-btn danger', type: 'button', onclick: async () => { if (!confirm(`Remove ${r.name}?`)) return; await call(`/api/recruit/references/${r.id}`, { method: 'DELETE' }).catch((x) => toast(x.message, true)); draw() }, text: 'Remove' })) : null,
            r.notes ? h('p', { class: 'fine pre', text: r.notes }) : null)))) : null)
  }
  draw()
  return box
}

// ==================== posting and importing vacancies ====================

// The chooser, Quick post and both imports are in job-posting.js, shared with the employer portal:
// change them there and both sides change. This is what the staff site plugs into it.
const jobPosting = () => {
  const r = rec()
  return {
    call: (path, body) => call(path, { method: 'POST', body: JSON.stringify(body) }),
    paths: { create: '/api/portal/jobs', extract: '/api/portal/jobs/extract', import: '/api/portal/jobs/import' },
    lists: () => ({ employmentTypes: r.employmentTypes, workModes: r.workModes, departments: r.departments, locations: r.locations?.length ? r.locations : ['Nairobi, Kenya'], fields: TYPES.cv, aiAssist: r.aiAssist }),
    btn: { primary: 'btn btn-primary', quiet: 'btn btn-quiet', small: 'btn-small', link: 'link-btn' },
    icon, toast, canPublish: canPublishJobs(),
    extra: () => ({ recruiter: me() }),
    assist: (d) => askAssistant('describe', { ...d, employment_type: d.employmentType, work_mode: d.workMode }),
    full: (prefill) => { state.jobPrefill = prefill; location.hash = '#/jobs/new'; if (state.page === 'job') renderJobEditor('new') },
    draft: (p) => call('/api/portal/jobs', { method: 'POST', body: JSON.stringify({ ...p, status: 'draft' }) }),
    jobLink: (x) => `#/jobs/${x.id}`,
    notes: { ai: r.aiAssist ? 'With the AI assistant on, PDFs and unusual layouts are read too.' : 'PDFs need the AI assistant (Settings → Hiring process). Word files and pasted text work without it.' },
    after: (kind, out) => {
      state.jobs = null
      if (kind === 'full') { state.sub = { ...(state.sub || {}), 'job-one': 'edit' }; location.hash = `#/jobs/${out.id}`; return }
      if (kind === 'draft') { toast(`Saved as a draft (${out.ref})`); goJobs('draft'); return }
      if (kind === 'imported') { goJobs(out.rows.some((x) => ['open', 'pending'].includes(x.status)) ? 'all' : 'draft'); return }
      toast(out.status === 'open' ? `Published (${out.ref}). It shows on the Careers page within a minute.` : out.status === 'pending' ? `Sent for approval (${out.ref})` : `Saved (${out.ref})`)
      goJobs(out.status === 'open' ? 'active' : out.status === 'pending' ? 'pending' : 'draft')
    },
  }
}
function postJob() { if (canManageJobs()) postJobChooser(jobPosting()) }
const openQuickPost = (p = {}) => sharedQuickPost(jobPosting(), p)
const openDocImport = () => sharedDocImport(jobPosting())
const openSheetImport = () => sharedSheetImport(jobPosting())
const goJobs = (filter) => { state.jobFilter = filter; if (state.page === 'jobs') renderJobs(); else location.hash = '#/jobs' }

// ==================== analytics, reports and the audit trail ====================

// ---------- shared: periods, numbers, charts ----------

const AN_TABS = () => [
  ['overview', 'Overview', '#/analytics', can('analytics.view')],
  ['website', 'Website', '#/analytics/website', can('analytics.view')],
  ['enquiries', 'Enquiries', '#/analytics/enquiries', can('analytics.view')],
  ['recruitment', 'Recruitment', '#/recruit-reports', can('analytics.view') || can('jobs.manage') || can('jobs.publish')],
  ['team', 'Team performance', '#/analytics/team', can('analytics.team')],
  ['reports', 'Reports and exports', '#/reports', can('reports.export')],
].filter((t) => t[3])
const analyticsStrip = (current) => h('nav', { class: 'an-strip', 'aria-label': 'Analytics sections' },
  ...AN_TABS().map(([k, label, href]) => h('a', { href, 'aria-current': k === current ? 'page' : null, text: label })))

const AN_PRESETS = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['365', '12 months']]
/** The period shared by the analytics pages: a preset or a custom range (Nairobi days). */
function anRange() {
  const a = state.an || (state.an = { preset: '30', from: '', to: '', who: '' })
  if (a.preset !== 'custom') { a.to = isoDate(0); a.from = isoDate(-(Number(a.preset) - 1)) }
  return a
}
const anQs = (extra = {}) => { const a = anRange(); return new URLSearchParams(Object.entries({ from: a.from, to: a.to, ...extra }).filter(([, v]) => v)).toString() }
function rangeBar(redraw, extra = null) {
  const a = anRange()
  return h('div', { class: 'an-range' },
    h('div', { class: 'seg-ctl range', role: 'group', 'aria-label': 'Period' },
      ...AN_PRESETS.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(a.preset === k), onclick: () => { a.preset = k; redraw() } }, t)),
      h('button', { type: 'button', 'aria-pressed': String(a.preset === 'custom'), onclick: () => { a.preset = 'custom'; redraw() } }, 'Custom')),
    a.preset === 'custom' ? h('span', { class: 'an-dates' },
      h('input', { type: 'date', value: a.from, max: isoDate(0), 'aria-label': 'From', onchange: (e) => { a.from = e.target.value; redraw() } }), '–',
      h('input', { type: 'date', value: a.to, max: isoDate(0), 'aria-label': 'To', onchange: (e) => { a.to = e.target.value; redraw() } })) : null,
    extra)
}
const fmtNum = (n) => (n === null || n === undefined ? '–' : Number(n).toLocaleString('en-GB'))
const periodText = (d) => (d.from === d.to ? longDay(d.from) : `${shortDate(d.from)} – ${shortDate(d.to)}`)
/** A rate, with a warning when the base is too small to mean much (1 of 1 is not "100%"). */
function rateEl(a, b, few = 10, suffix = '') {
  if (!b) return h('span', { class: 'muted', text: '–', title: 'Nothing to measure yet' })
  const p = Math.round((a / b) * 1000) / 10
  return h('span', { class: 'rate' }, `${p}%${suffix}`, b < few ? h('span', { class: 'few', title: `Based on only ${b}: too few to judge`, text: `only ${b}` }) : null)
}
const changeBadge = (c, upIsGood = true) => (c === null || c === undefined ? null
  : h('span', { class: `chg ${c === 0 ? 'flat' : (c > 0) === upIsGood ? 'good' : 'bad'}`, title: 'Compared with the previous period of the same length' }, c > 0 ? '↑' : c < 0 ? '↓' : '→', ` ${c > 0 ? '+' : ''}${c}%`))
/** A headline number. `value` null means "not available" (not zero). */
function anKpi(label, value, { change: c = null, sub = '', href = '', upIsGood = true, unavailable = 'Not counted yet' } = {}) {
  const body = [h('span', { class: 'k', text: label }),
    value === null ? h('span', { class: 'v na', text: unavailable }) : h('span', { class: 'v-row' }, typeof value === 'object' ? h('span', { class: 'v' }, value) : h('span', { class: 'v', text: typeof value === 'number' ? fmtNum(value) : value }), value === 0 && !c ? null : changeBadge(c, upIsGood)),
    sub ? h('span', { class: 's', text: sub }) : null]
  return href ? h('a', { class: 'kpi an-kpi', href }, ...body) : h('div', { class: 'kpi an-kpi' }, ...body)
}
const anPanel = (title, sub, ...body) => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: title }), sub ? h('span', { class: 'fine', text: sub }) : null), ...body)
const anEmpty = (text) => h('p', { class: 'pad fine', text })

const SERIES = ['#7149CC', '#DF6E28'] // validated pair (light surface): brand purple, brand orange
/** A line chart: one y-axis, ≤ 2 series, a legend, end labels, a hover tooltip and a table view. */
function lineChart(labels, series, { height = 200, fmtLabel = (l) => l } = {}) {
  const W = 640, H = height, L = 36, R = 54, T = 12, B = 24
  const all = series.flatMap((s) => s.values.filter((v) => v !== null))
  const top = niceMax(Math.max(1, ...all))
  const x = (i) => L + (labels.length < 2 ? (W - L - R) / 2 : (i * (W - L - R)) / (labels.length - 1))
  const y = (v) => T + (H - T - B) * (1 - v / top)
  const ns = 'http://www.w3.org/2000/svg'
  const el = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e }
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'an-chart', role: 'img', 'aria-label': `${series.map((s) => s.name).join(' and ')} over time` })
  for (const t of [0, top / 2, top]) {
    svg.append(el('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: t ? 'grid' : 'base' }))
    const tx = el('text', { x: L - 6, y: y(t) + 4, class: 'ax', 'text-anchor': 'end' }); tx.textContent = fmtNum(Math.round(t)); svg.append(tx)
  }
  const step = Math.max(1, Math.ceil(labels.length / 6))
  labels.forEach((l, i) => { if (i % step && i !== labels.length - 1) return; const tx = el('text', { x: x(i), y: H - 6, class: 'ax', 'text-anchor': i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle' }); tx.textContent = fmtLabel(l); svg.append(tx) })
  series.forEach((s, si) => {
    const pts = s.values.map((v, i) => (v === null ? null : [x(i), y(v)]))
    const d = pts.reduce((acc, p, i) => (p ? `${acc}${acc && pts[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}` : acc), '')
    svg.append(el('path', { d, class: 'ln', stroke: s.color || SERIES[si], fill: 'none' }))
    const lastI = s.values.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0).pop()
    if (lastI !== undefined) {
      svg.append(el('circle', { cx: x(lastI), cy: y(s.values[lastI]), r: 4, fill: s.color || SERIES[si], class: 'end' }))
      const tx = el('text', { x: x(lastI) + 8, y: y(s.values[lastI]) + 4 + (si && series.length > 1 && Math.abs(y(s.values[lastI]) - y(series[0].values[lastI] ?? 0)) < 12 ? 12 : 0), class: 'end-lbl' }); tx.textContent = fmtNum(s.values[lastI]); svg.append(tx)
    }
  })
  // Hover: a crosshair and the values for that day.
  const cross = el('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' }); svg.append(cross)
  const tip = h('div', { class: 'an-tip', hidden: true })
  const hit = el('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'transparent' }); svg.append(hit)
  const show = (clientX) => {
    const box = svg.getBoundingClientRect()
    const px = ((clientX - box.left) / box.width) * W
    const i = Math.max(0, Math.min(labels.length - 1, Math.round(((px - L) / (W - L - R)) * (labels.length - 1))))
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible')
    fill(tip, h('b', { text: fmtLabel(labels[i], true) }), ...series.map((s, si) => h('span', {}, h('i', { style: `background:${s.color || SERIES[si]}` }), `${s.name}: `, h('b', { text: fmtNum(s.values[i]) }))))
    tip.hidden = false
    tip.style.left = `${Math.min(box.width - 150, Math.max(0, (x(i) / W) * box.width + 10))}px`
  }
  hit.addEventListener('mousemove', (e) => show(e.clientX))
  hit.addEventListener('touchstart', (e) => show(e.touches[0].clientX), { passive: true })
  hit.addEventListener('mouseleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden') })
  const legend = series.length > 1 ? h('div', { class: 'an-legend' }, ...series.map((s, si) => h('span', {}, h('i', { style: `background:${s.color || SERIES[si]}` }), s.name))) : null
  const table = h('details', { class: 'an-table' }, h('summary', { text: 'Show as a table' }),
    h('div', { class: 'table-wrap flat' }, h('table', { class: 'data-table' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Period' }), ...series.map((s) => h('th', { class: 'num', text: s.name })))),
      h('tbody', {}, ...labels.map((l, i) => h('tr', {}, h('td', { text: fmtLabel(l, true) }), ...series.map((s) => h('td', { class: 'num', text: fmtNum(s.values[i]) }))))))))
  return h('div', { class: 'an-chart-wrap' }, legend, h('div', { class: 'an-plot' }, svg, tip), table)
}
function niceMax(v) { const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p }
const bucketLabel = (l, long = false) => (/^\d{4}-\d{2}$/.test(l) ? new Date(`${l}-01T00:00:00`).toLocaleDateString('en-GB', { month: long ? 'long' : 'short', year: long ? 'numeric' : '2-digit' }) : long ? longDay(l) : shortDate(l))

/** Ranked horizontal bars, one hue; the number is written next to each bar. */
function barList(rows, { empty = 'Nothing yet.', max = 8, total = null } = {}) {
  const shown = rows.slice(0, max)
  if (!shown.length) return anEmpty(empty)
  const top = Math.max(1, ...shown.map((r) => r.value))
  return h('ul', { class: 'an-bars' }, ...shown.map((r) => h('li', { title: `${r.label}: ${fmtNum(r.value)}` },
    h('div', { class: 'bl' }, r.href ? h('a', { href: r.href, text: r.label }) : h('span', { text: r.label }), r.sub ? h('span', { class: 'fine', text: r.sub }) : null),
    h('div', { class: 'bt' }, h('span', { class: 'bf', style: `width:${r.value ? Math.max(2, (r.value / top) * 100) : 0}%` })),
    h('b', { class: 'bv', text: total ? `${fmtNum(r.value)} · ${Math.round((r.value / total) * 100)}%` : fmtNum(r.value) }))))
}
/** A funnel: each step's share of the first, and of the step before. */
function funnelSteps(steps) {
  const first = steps[0]?.[1] || 0
  return h('div', { class: 'pad funnel' }, ...steps.map(([label, n], i) => h('div', { class: 'f-step' },
    h('div', { class: 'f-lbl' }, h('span', { text: label }), h('b', { text: fmtNum(n) }),
      i ? h('span', { class: 'f-rate' }, steps[i - 1][1] ? rateEl(n, steps[i - 1][1], 10, ' of previous') : '') : null),
    h('div', { class: 'f-track', 'aria-hidden': 'true' }, h('span', { class: 'f-fill sw-an', style: `width:${n && first ? Math.max(2, (n / first) * 100) : 0}%` })))))
}
const PAGE_NAMES = { '/': 'Home', '/about': 'About', '/contact': 'Contact', '/careers': 'Careers', '/services': 'Services', '/industries': 'Industries', '/insights': 'Insights', '/privacy': 'Privacy Policy', '/terms': 'Terms' }
const pageName = (p) => PAGE_NAMES[p] || (p.split('/').filter(Boolean).pop() || 'Home').replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase())
const SOURCE_NAMES = { search: 'Search engines', social: 'Social media', referral: 'Other websites', direct: 'Direct (typed or bookmarked)', campaign: 'Campaigns (utm links)' }

// ---------- the pages ----------

async function renderAnalytics(tab = 'overview') {
  state.anTab = tab
  updateNav()
  if (tab === 'team') return renderTeamPerformance()
  const box = document.getElementById('content')
  const redraw = () => renderAnalytics(tab)
  const extra = tab === 'enquiries' ? h('select', { 'aria-label': 'Team member', onchange: (e) => { anRange().who = e.target.value; redraw() } }, h('option', { value: '', text: 'Everyone' })) : null
  let d
  try { d = await call(`/api/analytics/${tab}?${anQs(tab === 'enquiries' ? { who: anRange().who } : {})}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'analytics' || state.anTab !== tab) return
  if (extra) fill(extra, h('option', { value: '', text: 'Everyone' }), ...options(d.people.map((p) => [p, p]), anRange().who))
  const head = (title, sub) => [analyticsStrip(tab), pageHead(title, sub, rangeBar(redraw, extra))]
  const partial = d.tracking?.partial ? h('p', { class: 'status-line warn', text: `Website visits are counted from ${longDay(d.tracking.since)}: earlier days show no visits.` }) : null
  if (tab === 'overview') {
    const k = d.kpis
    const labels = d.trend.map((t) => t.label)
    fill(box, h('div', { class: 'page' }, ...head('Analytics overview', `Your organisation’s performance at a glance · ${periodText(d)}`), partial,
      h('div', { class: 'kpis an-kpis' },
        anKpi('Website visitors', k.visitors.value, { change: k.visitors.change, sub: k.visitors.value === null ? 'Starts when the website is published with this version' : 'Counted once a day each', href: '#/analytics/website' }),
        anKpi('Enquiries received', k.enquiries.value, { change: k.enquiries.change, sub: `${k.enquiries.prev} in the previous period`, href: '#/analytics/enquiries' }),
        anKpi('Job applications', k.applications.value, { change: k.applications.change, sub: `${k.applications.prev} in the previous period`, href: '#/recruit-reports' }),
        anKpi('Vacancies published', k.vacancies.value, { change: k.vacancies.change, sub: `${k.vacancies.open} open now`, href: '#/jobs' })),
      h('div', { class: 'pair' },
        anPanel('Website visitors', 'Visitors counted once a day each', d.tracking.since ? lineChart(labels, [{ name: 'Visitors', values: d.trend.map((t) => t.visitors) }], { fmtLabel: bucketLabel }) : anEmpty('Visits are not counted yet. They start once the website is published with this version.')),
        anPanel('Enquiries and job applications', null, lineChart(labels, [{ name: 'Enquiries', values: d.trend.map((t) => t.enquiries) }, { name: 'Job applications', values: d.trend.map((t) => t.applications) }], { fmtLabel: bucketLabel }))),
      h('div', { class: 'pair' },
        anPanel('Quick insights', 'Only shown when the numbers are big enough to mean something',
          d.insights.length ? h('ul', { class: 'an-insights' }, ...d.insights.map((x) => h('li', { class: x.tone }, h('span', { class: 'ic', 'aria-hidden': 'true', text: x.tone === 'up' ? '↑' : x.tone === 'down' ? '↓' : x.tone === 'warn' ? '!' : 'i' }), x.text)))
            : anEmpty('Nothing stands out in this period.')),
        anPanel('Needs attention now', null, h('div', { class: 'an-attn' },
          attn('Enquiries without a reply', d.attention.unanswered, '#/inbox?view=needs_reply'),
          attn('Overdue follow-ups', d.attention.overdue, '#/inbox?view=due'),
          attn('Vacancies to approve', d.attention.approvals, '#/jobs?filter=pending'),
          attn('Applications to screen', d.attention.toScreen, '#/screening')))),
    ))
    return
  }
  if (tab === 'website') {
    const conv = (form) => d.forms[form]
    const groups = [['Most popular services', d.services, 'No service pages viewed yet.'], ['Most viewed industries', d.industries, 'No industry pages viewed yet.'], ['Careers pages', d.careers, 'No careers pages viewed yet.'], ['Popular articles and insights', d.insights, 'No articles viewed yet.']]
    const totalSources = d.sources.reduce((a, s) => a + s.visits, 0)
    const funnelCard = (form) => {
      const f = conv(form)
      const dropped = Math.max(0, f.start - f.submit)
      return anPanel(form === 'cv' ? 'CV form' : 'Contact form', f.view ? null : 'No form activity in this period',
        funnelSteps([['Saw the form', f.view], ['Started filling it in', f.start], ['Sent it', f.submit]]),
        f.start ? h('p', { class: 'f-note' }, dropped ? `${dropped} ${dropped === 1 ? 'person' : 'people'} started but didn’t send (abandoned: ` : 'Everyone who started also sent it.', dropped ? rateEl(dropped, f.start) : null, dropped ? ').' : null) : null)
    }
    fill(box, h('div', { class: 'page' }, ...head('Website analytics', `Visits, pages, where visitors come from and how the forms perform · ${periodText(d)}`), partial,
      d.tracking.since ? null : h('div', { class: 'status-line warn' }, 'Visits are not counted yet. Counting starts once the website is published with this version (form counts below already work).'),
      h('div', { class: 'kpis an-kpis' },
        anKpi('Visitors', d.visitors, { change: d.prev.visitors === null || d.visitors === null ? null : pctChange(d.visitors, d.prev.visitors), sub: 'Counted once a day each' }),
        anKpi('Page views', d.views, { change: d.prev.views === null || d.views === null ? null : pctChange(d.views, d.prev.views), sub: d.pagesPerVisit ? `${d.pagesPerVisit} pages a visit` : '' }),
        anKpi('Enquiry conversion', d.visitors ? h('span', {}, rateEl(d.forms.enquiry.submit, d.visitors, 50)) : null, { sub: `${d.forms.enquiry.submit} contact forms sent`, unavailable: '–' }),
        anKpi('CV conversion', d.visitors ? h('span', {}, rateEl(d.forms.cv.submit, d.visitors, 50)) : null, { sub: `${d.forms.cv.submit} CV forms sent`, unavailable: '–' })),
      d.tracking.since ? anPanel('Visitors and page views', null, lineChart(d.series.map((s) => s.label), [{ name: 'Page views', values: d.series.map((s) => s.views) }, { name: 'Visitors', values: d.series.map((s) => s.visitors) }], { fmtLabel: bucketLabel })) : null,
      h('div', { class: 'pair' },
        anPanel('Popular pages', 'Page views', barList(d.topPages.map((p) => ({ label: pageName(p.path), sub: p.path, value: p.views })), { empty: 'No pages viewed in this period.', max: 10 })),
        anPanel('Traffic sources', 'Where visits started', barList(d.sources.map((s) => ({ label: SOURCE_NAMES[s.source] || s.source, value: s.visits })), { empty: 'No visits in this period.', total: totalSources }),
          d.referrers.length ? h('details', { class: 'pad an-more' }, h('summary', { text: 'Referring sites' }), barList(d.referrers.map((r) => ({ label: r.referrer, sub: SOURCE_NAMES[r.source], value: r.visits })), { max: 12 })) : null)),
      h('div', { class: 'an-grid4' }, ...groups.map(([t, rows, empty]) => anPanel(t, null, barList(rows.map((p) => ({ label: pageName(p.path), value: p.views })), { empty, max: 6 })))),
      h('h2', { class: 'an-sub', text: 'Forms' }),
      h('div', { class: 'pair' }, funnelCard('enquiry'), funnelCard('cv')),
      anPanel('Forms by page', null, d.formPages.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'data-table' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Page' }), h('th', { text: 'Form' }), h('th', { class: 'num', text: 'Saw' }), h('th', { class: 'num', text: 'Started' }), h('th', { class: 'num', text: 'Sent' }), h('th', { class: 'num', text: 'Sent / saw' }))),
        h('tbody', {}, ...d.formPages.map((p) => h('tr', {}, h('td', { text: p.page }), h('td', {}, formTag(p.form)), h('td', { class: 'num', text: p.view }), h('td', { class: 'num', text: p.start }), h('td', { class: 'num', text: p.submit }), h('td', { class: 'num' }, rateEl(p.submit, p.view)))))))
        : anEmpty('Pages appear here as visitors use the forms.')),
      h('p', { class: 'fine', text: 'Counts only: no cookies, and nothing that identifies a visitor is stored.' })))
    return
  }
  if (tab === 'enquiries') {
    const f = d.funnel
    const total = d.total
    fill(box, h('div', { class: 'page' }, ...head('Enquiry analytics', `Contact form enquiries: what comes in, how fast the team responds and how they end · ${periodText(d)}`),
      h('div', { class: 'kpis an-kpis' },
        anKpi('Enquiries received', total, { change: pctChange(total, d.prev), sub: `${d.prev} in the previous period`, href: '#/contact' }),
        anKpi('Resolved', d.resolved, { sub: `${d.open} still open` }),
        anKpi('Waiting for a first reply', d.unansweredAll, { sub: 'All open enquiries, any date', href: '#/inbox?view=needs_reply', upIsGood: false }),
        anKpi('First reply (median)', fmtHours(d.firstResponse.median), { sub: d.firstResponse.n ? `Average ${fmtHours(d.firstResponse.average)} · ${d.firstResponse.n} replied${d.firstResponse.n < 10 ? ': too few to judge' : ''}` : 'No replies yet' }),
        anKpi('Time to resolve (median)', d.resolution.median === null ? '–' : `${d.resolution.median} days`, { sub: d.resolution.n ? `Average ${d.resolution.average} days · ${d.resolution.n} resolved${d.resolution.n < 10 ? ': too few to judge' : ''}` : 'None resolved yet' })),
      h('div', { class: 'pair' },
        anPanel('Enquiry funnel', total < 10 && total ? `Only ${total} enquiries: read the rates with care` : null, total ? funnelSteps([['Received', f.received], ['Contacted', f.contacted], ['In progress', f.inProgress], ['Won', f.won]]) : anEmpty('No enquiries in this period.'),
          total ? h('p', { class: 'f-note', text: `${f.lost} lost · ${f.closed} closed without a result.` }) : null),
        anPanel('New and resolved', null, lineChart(d.trend.map((t) => t.label), [{ name: 'Received', values: d.trend.map((t) => t.received) }, { name: 'Resolved', values: d.trend.map((t) => t.resolved) }], { fmtLabel: bucketLabel }))),
      h('div', { class: 'an-grid4' },
        anPanel('By service', null, barList(d.byService.map((x) => ({ label: x.key, value: x.n })), { total })),
        anPanel('By enquiry type', null, barList(d.byType.map((x) => ({ label: x.key, value: x.n })), { total })),
        anPanel('By industry', 'From the organisation’s record', barList(d.byIndustry.map((x) => ({ label: x.key, value: x.n })), { total })),
        anPanel('By organisation', null, barList(d.byOrganisation.map((x) => ({ label: x.key, value: x.n })), { empty: 'No organisations linked yet.' }))),
      anPanel('By status', 'Where the period’s enquiries are now', barList(d.byStatus.map((x) => ({ label: x.label, value: x.n })), { total, max: 6 })),
      anPanel('By team member', 'Who handles them, and how quickly', d.byStaff.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'data-table' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Owner' }), ...['Received', 'Replied', 'Resolved', 'Waiting for reply', 'First reply (median)'].map((t) => h('th', { class: 'num', text: t })))),
        h('tbody', {}, ...d.byStaff.map((s) => h('tr', {}, h('td', { text: s.name }), h('td', { class: 'num', text: s.received }), h('td', { class: 'num', text: s.replied }), h('td', { class: 'num', text: s.resolved }), h('td', { class: 'num', text: s.unanswered }), h('td', { class: 'num', text: fmtHours(s.firstResponse) }))))))
        : anEmpty('No enquiries in this period.')),
    ))
  }
}
const pctChange = (now, before) => (before ? Math.round(((now - before) / before) * 1000) / 10 : now ? null : 0)
const attn = (label, n, href) => h('a', { class: `an-attn-i${n ? ' on' : ''}`, href }, h('b', { text: fmtNum(n || 0) }), h('span', { text: label }))

async function renderTeamPerformance() {
  const box = document.getElementById('content')
  let d
  try { d = await call(`/api/analytics/team?${anQs({ who: anRange().who })}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'analytics' || state.anTab !== 'team') return
  const redraw = () => renderAnalytics('team')
  const people = d.people
  const sum = (k) => people.reduce((a, p) => a + (p[k] || 0), 0)
  const who = h('select', { 'aria-label': 'Team member', onchange: (e) => { anRange().who = e.target.value; redraw() } }, ...options([['', 'Everyone'], ...(state.team || []).map((u) => [u.name, u.name])], anRange().who))
  const cols = [['assigned', 'Submissions assigned'], ['replies', 'Replies sent'], ['firstResponse', 'First reply (median)'], ['overdueFollowUps', 'Overdue follow-ups'], ['tasksDone', 'Tasks completed'], ['tasksOverdue', 'Tasks overdue'], ['vacancies', 'Vacancies managed'], ['interviews', 'Interviews conducted']]
  fill(box, h('div', { class: 'page' }, analyticsStrip('team'),
    pageHead('Team performance', `How work is shared and how quickly people are served · ${periodText(d)}`, rangeBar(redraw, who)),
    h('p', { class: 'status-line', text: 'This shows workload and service delivery, not surveillance: sign-in times, screen time and private activity are never measured. Use it to balance work and spot where help is needed.' }),
    h('div', { class: 'kpis an-kpis' },
      anKpi('Submissions assigned', sum('assigned')), anKpi('Replies sent', sum('replies')), anKpi('Tasks completed', sum('tasksDone')),
      anKpi('Overdue follow-ups', sum('overdueFollowUps'), { sub: 'Now, across the team' }), anKpi('Interviews conducted', sum('interviews'))),
    anPanel('By team member', 'Overdue counts are as of today; the rest are for the period', h('div', { class: 'table-wrap flat' }, h('table', { class: 'data-table team-table' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Team member' }), ...cols.map(([, t]) => h('th', { class: 'num', text: t })))),
      h('tbody', {}, ...people.map((p) => h('tr', {},
        h('td', {}, h('b', { text: p.name }), p.jobTitle ? h('span', { class: 'fine', text: ` · ${p.jobTitle}` }) : null),
        ...cols.map(([k]) => h('td', { class: `num${(k === 'overdueFollowUps' || k === 'tasksOverdue') && p[k] ? ' warn-num' : ''}`, text: k === 'firstResponse' ? (p.responses ? `${fmtHours(p[k])}${p.responses < 5 ? ` (${p.responses})` : ''}` : '–') : fmtNum(p[k]) }))))))),
      h('p', { class: 'pad fine', text: 'First reply: from receiving a submission to the first email sent. A number in brackets means only that many replies: too few to judge.' })),
    h('div', { class: 'pair' },
      anPanel('Submissions assigned', null, barList(people.map((p) => ({ label: p.name, value: p.assigned })).sort((a, b) => b.value - a.value), { empty: 'Nothing assigned in this period.' })),
      anPanel('Tasks completed', null, barList(people.map((p) => ({ label: p.name, value: p.tasksDone })).sort((a, b) => b.value - a.value), { empty: 'No tasks completed in this period.' })))))
}

// ---------- reports and exports ----------

const REPORT_PERIODS = () => {
  const t = isoDate(0), y = isoDate(-1)
  const dow = (new Date().getDay() + 6) % 7
  const monthStart = `${t.slice(0, 7)}-01`
  const lastMonthEnd = isoDate(-Number(t.slice(8, 10)))
  return [['today', 'Today', t, t], ['yesterday', 'Yesterday (daily)', y, y], ['week', 'This week', isoDate(-dow), t], ['lastweek', 'Last week (weekly)', isoDate(-dow - 7), isoDate(-dow - 1)],
    ['month', 'This month', monthStart, t], ['lastmonth', 'Last month (monthly)', `${lastMonthEnd.slice(0, 7)}-01`, lastMonthEnd], ['custom', 'Custom dates', '', '']]
}
const REPORT_PARTS = [['overview', 'Overview'], ['website', 'Website'], ['enquiries', 'Enquiries'], ['recruitment', 'Recruitment'], ['team', 'Team performance']]

async function renderReports() {
  const box = document.getElementById('content')
  if (!can('reports.export')) { fill(box, emptyCard('You don’t have access to reports.')); return }
  const r = state.rep || (state.rep = { period: 'lastmonth', from: '', to: '', department: '', who: '', parts: REPORT_PARTS.map(([k]) => k).filter((k) => k !== 'team' || can('analytics.team')) })
  const p = REPORT_PERIODS().find((x) => x[0] === r.period)
  if (r.period !== 'custom') { r.from = p[2]; r.to = p[3] }
  if (!r.from || !r.to) { r.from = r.from || isoDate(-30); r.to = r.to || isoDate(0) }
  let d
  try { d = await call(`/api/reports/summary?${new URLSearchParams(Object.entries({ from: r.from, to: r.to, department: r.department, who: r.who }).filter(([, v]) => v))}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'reports') return
  const redraw = () => renderReports()
  const depts = [...new Set((d.recruitment.byDepartment || []).map((x) => x.key).filter((x) => x && x !== '—' && x !== 'General CVs' && x !== 'No department'))]
  const sections = reportSections(d, r)
  const preview = h('div', { class: 'report-sheet', id: 'report-sheet' }, ...reportHtml(d, r, sections))
  fill(box, h('div', { class: 'page' }, analyticsStrip('reports'),
    pageHead('Reports and exports', 'Build a report for a day, week, month or any dates, then download it for Excel or save it as a PDF.'),
    h('section', { class: 'panel pad stack' },
      h('div', { class: 'grid-form report-form' },
        fieldBox('Period', h('select', { onchange: (e) => { r.period = e.target.value; redraw() } }, ...options(REPORT_PERIODS().map(([k, t]) => [k, t]), r.period))),
        r.period === 'custom' ? fieldBox('From', h('input', { type: 'date', value: r.from, max: isoDate(0), onchange: (e) => { r.from = e.target.value; redraw() } })) : null,
        r.period === 'custom' ? fieldBox('To', h('input', { type: 'date', value: r.to, max: isoDate(0), onchange: (e) => { r.to = e.target.value; redraw() } })) : null,
        fieldBox('Department', h('select', { onchange: (e) => { r.department = e.target.value; redraw() } }, ...options([['', 'All departments'], ...depts.map((x) => [x, x])], r.department)), 'Applies to recruitment'),
        fieldBox('Team member', h('select', { onchange: (e) => { r.who = e.target.value; redraw() } }, ...options([['', 'Everyone'], ...(state.team || []).map((u) => [u.name, u.name])], r.who)), 'Applies to enquiries, recruitment and team')),
      h('div', { class: 'check-row' }, h('span', { class: 'fine', text: 'Include:' }), ...REPORT_PARTS.filter(([k]) => k !== 'team' || can('analytics.team')).map(([k, t]) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: r.parts.includes(k) ? true : null, onchange: (e) => { r.parts = e.target.checked ? [...r.parts, k] : r.parts.filter((x) => x !== k); redraw() } }), t))),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { downloadXlsx(`avenyra-report-${r.from}-to-${r.to}.xlsx`, sections.map((s) => ({ name: s.title, rows: s.rows }))); logReport(r) } }, icon('download'), 'Download for Excel'),
        h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => { document.body.classList.add('print-report'); window.print(); setTimeout(() => document.body.classList.remove('print-report'), 500); logReport(r) } }, icon('file'), 'Print or save as PDF'),
        h('span', { class: 'fine', text: 'For a PDF, choose “Save as PDF” as the printer.' }))),
    scheduleBox(),
    h('h2', { class: 'an-sub', text: 'Preview' }),
    preview))
}
const logReport = (r) => call(`/api/reports/summary?${new URLSearchParams({ from: r.from, to: r.to, log: '1' })}`).catch(() => {})

/** The report as sheets: one title, then rows (first row is the header). */
function reportSections(d, r) {
  const out = []
  const k = d.overview.kpis
  const ch = (c) => (c === null || c === undefined ? '' : `${c > 0 ? '+' : ''}${c}%`)
  if (r.parts.includes('overview')) out.push({ title: 'Overview', rows: [['Measure', 'This period', 'Previous period', 'Change'],
    ['Website visitors', k.visitors.value ?? 'Not counted', k.visitors.prev ?? '', ch(k.visitors.change)], ['Enquiries received', k.enquiries.value, k.enquiries.prev, ch(k.enquiries.change)],
    ['Job applications', k.applications.value, k.applications.prev, ch(k.applications.change)], ['Vacancies published', k.vacancies.value, k.vacancies.prev, ch(k.vacancies.change)],
    ['Vacancies open now', k.vacancies.open, '', ''], ...d.overview.insights.map((x) => ['Note', x.text, '', ''])] })
  if (r.parts.includes('website')) {
    const w = d.website
    out.push({ title: 'Website', rows: [['Measure', 'Value', '', ''], ['Visitors', w.visitors ?? 'Not counted', '', ''], ['Page views', w.views ?? 'Not counted', '', ''],
      ['Contact forms seen / started / sent', w.forms.enquiry.view, w.forms.enquiry.start, w.forms.enquiry.submit], ['CV forms seen / started / sent', w.forms.cv.view, w.forms.cv.start, w.forms.cv.submit],
      ['', '', '', ''], ['Popular page', 'Views', 'Visits started here', ''], ...w.topPages.map((p) => [p.path, p.views, p.entries, '']),
      ['', '', '', ''], ['Traffic source', 'Visits', '', ''], ...w.sources.map((s) => [SOURCE_NAMES[s.source] || s.source, s.visits, '', ''])] })
  }
  if (r.parts.includes('enquiries')) {
    const e = d.enquiries
    out.push({ title: 'Enquiries', rows: [['Measure', 'Value', '', '', ''], ['Received', e.total, '', '', ''], ['Resolved', e.resolved, '', '', ''], ['Still open', e.open, '', '', ''],
      ['Waiting for a first reply (all open)', e.unansweredAll, '', '', ''], ['First reply, median hours', e.firstResponse.median ?? '', '', '', ''], ['Time to resolve, median days', e.resolution.median ?? '', '', '', ''],
      ['', '', '', '', ''], ['Funnel', 'Received', 'Contacted', 'In progress', 'Won'], ['', e.funnel.received, e.funnel.contacted, e.funnel.inProgress, e.funnel.won],
      ['', '', '', '', ''], ['Service', 'Enquiries', '', '', ''], ...e.byService.map((x) => [x.key, x.n, '', '', '']),
      ['', '', '', '', ''], ['Organisation', 'Enquiries', '', '', ''], ...e.byOrganisation.map((x) => [x.key, x.n, '', '', '']),
      ['', '', '', '', ''], ['Owner', 'Received', 'Replied', 'Resolved', 'First reply, median hours'], ...e.byStaff.map((s) => [s.name, s.received, s.replied, s.resolved, s.firstResponse ?? ''])] })
  }
  if (r.parts.includes('recruitment')) {
    const m = d.recruitment.metrics
    out.push({ title: 'Recruitment', rows: [['Measure', 'Value', '', '', '', '', ''], ['Vacancies created', m.vacancies, '', '', '', '', ''], ['Active vacancies', m.active, '', '', '', '', ''], ['Applications', m.applications, '', '', '', '', ''],
      ['Shortlisted', m.shortlisted, '', '', '', '', ''], ['Interviewed', m.interviewed, '', '', '', '', ''], ['Offers', m.offers, '', '', '', '', ''], ['Hired', m.filled, '', '', '', '', ''], ['Median days to hire', m.timeToHire ?? '', '', '', '', '', ''],
      ['', '', '', '', '', '', ''], ['Vacancy', 'Department', 'Applications', 'Shortlisted', 'Interviewed', 'Offers', 'Hired'],
      ...d.recruitment.byVacancy.map((v) => [`${v.title}${v.ref ? ` (${v.ref})` : ''}`, v.department || '', v.applications, v.shortlisted, v.interviewed, v.offers, v.hired]),
      ['', '', '', '', '', '', ''], ['Source', 'Applications', 'Hired', '', '', '', ''], ...d.recruitment.bySource.map((x) => [x.key, x.applications, x.hired, '', '', '', '']),
      ['', '', '', '', '', '', ''], ['Recruitment officer', 'Applications', 'Hired', '', '', '', ''], ...d.recruitment.byOfficer.map((x) => [x.key, x.applications, x.hired, '', '', '', ''])] })
  }
  if (r.parts.includes('team') && d.team) out.push({ title: 'Team performance', rows: [['Team member', 'Assigned', 'Replies sent', 'First reply, median hours', 'Overdue follow-ups', 'Tasks completed', 'Vacancies', 'Interviews'],
    ...d.team.map((p) => [p.name, p.assigned, p.replies, p.firstResponse ?? '', p.overdueFollowUps, p.tasksDone, p.vacancies, p.interviews])] })
  return out
}
function reportHtml(d, r, sections) {
  return [h('div', { class: 'rs-head' }, h('b', { text: `${portalName()}: analytics report` }), h('span', { text: `${periodText(d)}${r.department ? ` · ${r.department}` : ''}${r.who ? ` · ${r.who}` : ''} · made ${new Date().toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })} by ${me()}` })),
    ...sections.map((s) => h('section', { class: 'rs-sec' }, h('h3', { text: s.title }),
      ...splitTables(s.rows).map((rows) => h('table', { class: 'data-table' }, h('thead', {}, h('tr', {}, ...rows[0].filter((c, i) => i === 0 || c !== '' || rows.some((x) => x[i] !== '')).map((c) => h('th', { text: String(c) })))),
        h('tbody', {}, ...rows.slice(1).map((row) => h('tr', {}, ...row.filter((c, i) => i === 0 || rows[0][i] !== '' || rows.some((x) => x[i] !== '')).map((c) => h('td', { class: typeof c === 'number' ? 'num' : '', text: typeof c === 'number' ? fmtNum(c) : String(c) }))))))))),
    sections.length ? null : anEmpty('Choose at least one part to include.')]
}
/** A sheet's rows split at blank rows into separate tables (each starts with its header). */
function splitTables(rows) {
  const out = [[]]
  for (const r of rows) { if (r.every((c) => c === '')) { out.push([]); continue } out[out.length - 1].push(r) }
  return out.filter((t) => t.length > 1)
}

/** Settings → reports sent by email (daily, weekly, monthly): the same box as the employer portal's (scheduling.js). */
function scheduleBox() {
  return anPanel('Reports by email', 'Sent at about 08:00 (Nairobi time)', h('div', { class: 'pad' }, reportSchedule({
    value: state.settings?.settings?.reports, editable: can('settings.manage'), btn: { primary: 'btn btn-primary', quiet: 'btn btn-quiet', small: 'btn-small' }, toast,
    contents: 'Each report has the headline numbers for enquiries, recruitment and the website, and a link to the full analytics.',
    readOnlyNote: 'Only people who can change portal settings can change this.',
    save: async (d) => { await call('/api/settings', { method: 'PUT', body: JSON.stringify({ reports: { daily: d.daily, weekly: d.weekly, monthly: d.monthly, recipients: d.recipients } }) }); await loadSettings() },
  })))
}

/** A real Excel workbook (.xlsx): one sheet per part, numbers stay numbers. */
function downloadXlsx(filename, sheets) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  const colName = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26) } return s }
  const sheetXml = (rows) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="44" customWidth="1"/><col min="2" max="12" width="16" customWidth="1"/></cols><sheetData>${
    rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => {
      const ref = `${colName(ci)}${ri + 1}`
      const bold = ri === 0 || (rows[ri - 1] && rows[ri - 1].every((x) => x === '')) ? ' s="1"' : ''
      return typeof c === 'number' && Number.isFinite(c) ? `<c r="${ref}"${bold}><v>${c}</v></c>` : c === '' || c === null || c === undefined ? '' : `<c r="${ref}" t="inlineStr"${bold}><is><t xml:space="preserve">${esc(c)}</t></is></c>`
    }).join('')}</row>`).join('')}</sheetData></worksheet>`
  const names = sheets.map((s, i) => (s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || `Sheet${i + 1}`))
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows)]),
  ]
  const blob = new Blob([zipStore(files.map(([n, t]) => [n, new TextEncoder().encode(t)]))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const a = h('a', { href: URL.createObjectURL(blob), download: filename })
  document.body.append(a); a.click(); a.remove()
}
/** A zip file with its entries stored (not compressed): all a small workbook needs. */
function zipStore(files) {
  const crcTable = zipStore.t || (zipStore.t = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 }))
  const crc32 = (u8) => { let c = 0xFFFFFFFF; for (const b of u8) c = crcTable[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0 }
  const enc = new TextEncoder()
  const parts = [], central = []
  let offset = 0
  for (const [name, data] of files) {
    const nm = enc.encode(name), crc = crc32(data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, nm.length, true)
    parts.push(new Uint8Array(local.buffer), nm, data)
    const cd = new DataView(new ArrayBuffer(46))
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true); cd.setUint16(28, nm.length, true); cd.setUint32(42, offset, true)
    central.push(new Uint8Array(cd.buffer), nm)
    offset += 30 + nm.length + data.length
  }
  const size = central.reduce((a, b) => a + b.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, offset, true)
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)])
}

// ---------- the activity log and security events ----------

const ACT_CATS = [['submissions', 'Submissions'], ['communication', 'Communication'], ['recruitment', 'Recruitment'], ['contacts', 'Contacts'], ['website', 'Website'], ['users', 'Users'], ['security', 'Security'], ['settings', 'Settings'], ['integrations', 'Integrations']]
const catName = (k) => (ACT_CATS.find((c) => c[0] === k) || [, k || 'Other'])[1]
const SOURCE_TEXT = { portal: 'Portal', api: 'API', system: 'Automatic', website: 'Website' }
const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const exactTime = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })

async function renderActivity(opts = {}) {
  const security = !!opts.security
  const box = document.getElementById('content')
  if (security && !can('audit.security')) { fill(box, emptyCard('Security events need the “Security events and audit exports” permission.')); return }
  const key = security ? 'secFilter' : 'actFilter'
  const f = state[key] || (state[key] = { q: '', category: security ? 'security' : '', actor: '', action: '', outcome: '', source: '', from: '', to: '' })
  if (security) f.category = 'security'
  const params = () => { const p = new URLSearchParams({ limit: '60' }); for (const [k, v] of Object.entries(f)) if (v) p.set(k, v); return p }
  let data, sum
  try { [data, sum] = await Promise.all([call(`/api/activity?${params()}`), call(`/api/activity/summary?${params()}`)]) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'activity' || !!state.actSecurity !== security) return
  const reload = () => renderActivity(opts)
  const set = (k, v) => { f[k] = v; reload() }
  let items = data.items
  const listEl = h('div', {})
  const draw = () => {
    const rows = []
    let day = ''
    for (const a of items) {
      const dn = dayName(a.created_at)
      if (dn !== day) { day = dn; rows.push(h('li', { class: 'day-sep', text: dn })) }
      const c0 = a.changes?.[0]
      rows.push(h('li', {}, h('button', { class: `act-row${a.outcome === 'failure' ? ' fail' : ''}`, type: 'button', onclick: () => openActivity(a.id) },
        h('span', { class: 'avatar xs', text: a.actor === 'System' ? '⚙' : initials(a.actor) }),
        h('span', { class: 't' },
          h('b', { text: a.summary }),
          c0 ? h('span', { class: 'act-change' }, `${c0.field}: `, h('s', { text: c0.from ?? '–' }), ' → ', h('ins', { text: c0.to ?? '–' }), a.changes.length > 1 ? ` · ${a.changes.length - 1} more` : '') : null,
          h('span', { class: 'act-meta' }, `${a.actor}${a.actor_role ? ` · ${roleName(a.actor_role)}` : ''} · ${timeOf(a.created_at)}`,
            h('span', { class: `act-cat c-${a.category}`, text: catName(a.category) }),
            a.ref ? h('span', { class: 'chip', text: a.ref }) : null,
            a.outcome === 'failure' ? h('span', { class: 'tag tag-hot', text: 'Failed' }) : null,
            a.source && a.source !== 'portal' ? h('span', { class: 'act-src', text: SOURCE_TEXT[a.source] || a.source }) : null)))))
    }
    fill(listEl, items.length ? h('ul', { class: 'todo activity act-list' }, ...rows) : h('div', { class: 'empty' }, icon('check'), h('span', { text: Object.values(f).some((v) => v && v !== 'security') ? 'Nothing matches these filters.' : 'Nothing recorded yet.' })),
      data.more ? h('div', { class: 'pad' }, h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => {
        const p = params(); p.set('before', String(items[items.length - 1].id))
        const more = await call(`/api/activity?${p}`); data.more = more.more; items = [...items, ...more.items]; draw()
      }, text: 'Show older' })) : null)
  }
  draw()
  const failures30 = sum.failures
  const cats = Object.fromEntries((sum.byCategory || []).map((x) => [x.category, x.n]))
  const filtersOn = ['q', 'actor', 'action', 'outcome', 'source', 'from', 'to', ...(security ? [] : ['category'])].some((k) => f[k])
  const search = h('input', { class: 'mini-search', type: 'search', placeholder: 'Search names, references and descriptions', value: f.q, 'aria-label': 'Search the log', onchange: (e) => set('q', e.target.value.trim()) })
  fill(box, h('div', { class: 'page' },
    pageHead(security ? 'Security events' : 'Activity log', security ? 'Sign-ins, failed sign-ins, lock-outs, password changes and changes to access, with the address they came from.' : 'A complete, unchangeable history of who did what across the portal, and what changed.',
      can('activity.view') && can('audit.security') ? h('div', { class: 'seg-ctl mini', role: 'group', 'aria-label': 'Show' },
        h('button', { type: 'button', 'aria-pressed': String(!security), onclick: () => { location.hash = '#/activity' }, text: 'Everything' }),
        h('button', { type: 'button', 'aria-pressed': String(security), onclick: () => { location.hash = '#/security' }, text: 'Security events' })) : null,
      can('audit.security') ? h('a', { class: 'btn btn-quiet', href: `/api/activity.csv?${(() => { const p = params(); p.delete('limit'); return p })()}`, title: 'Download the entries matching these filters' }, icon('download'), 'Export') : null),
    h('div', { class: 'kpis an-kpis' },
      anKpi(filtersOn ? 'Matching entries' : security ? 'Security events' : 'Total activities', sum.total),
      !security ? anKpi('Team members active', sum.activePeople, { sub: 'In the last 30 days' }) : null,
      failures30 !== null && failures30 !== undefined ? anKpi('Failed actions', failures30, { sub: 'Failed sign-ins and deliveries, last 30 days', upIsGood: false }) : null,
      !security ? anKpi('Largest category', Object.keys(cats).length ? catName(Object.entries(cats).sort((a, b) => b[1] - a[1])[0][0]) : '–', { sub: Object.keys(cats).length ? `${fmtNum(Math.max(...Object.values(cats)))} entries` : '' }) : null),
    !security ? h('div', { class: 'act-cats', role: 'group', 'aria-label': 'Category' },
      h('button', { type: 'button', 'aria-pressed': String(!f.category), onclick: () => set('category', '') }, 'All'),
      ...ACT_CATS.filter(([k]) => k !== 'security' || can('audit.security')).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(f.category === k), onclick: () => set('category', k) }, t, cats[k] ? h('span', { class: 'c', text: fmtNum(cats[k]) }) : null))) : null,
    h('div', { class: 'act-filters' },
      search,
      h('select', { 'aria-label': 'Team member', onchange: (e) => set('actor', e.target.value) }, ...options([['', 'Everyone'], ...data.actors.map((a) => [a, a])], f.actor)),
      h('select', { 'aria-label': 'Action', onchange: (e) => set('action', e.target.value) }, ...options([['', 'Any action'], ...data.actions.map((a) => [a, a.replace(/^./, (c) => c.toUpperCase())])], f.action)),
      h('select', { 'aria-label': 'Result', onchange: (e) => set('outcome', e.target.value) }, ...options([['', 'Success or failure'], ['success', 'Succeeded'], ['failure', 'Failed']], f.outcome)),
      h('select', { 'aria-label': 'Source', onchange: (e) => set('source', e.target.value) }, ...options([['', 'Any source'], ['portal', 'Portal'], ['api', 'API'], ['system', 'Automatic'], ['website', 'Website']], f.source)),
      h('label', { class: 'act-date' }, 'From', h('input', { type: 'date', value: f.from, max: isoDate(0), onchange: (e) => set('from', e.target.value) })),
      h('label', { class: 'act-date' }, 'To', h('input', { type: 'date', value: f.to, max: isoDate(0), onchange: (e) => set('to', e.target.value) })),
      filtersOn ? h('button', { class: 'link-btn', type: 'button', onclick: () => { Object.assign(f, { q: '', actor: '', action: '', outcome: '', source: '', from: '', to: '', category: security ? 'security' : '' }); reload() } }, 'Clear filters') : null),
    h('section', { class: 'panel' }, listEl),
    h('p', { class: 'fine', text: `Entries can’t be edited or deleted by anyone. They are kept for ${(state.settings?.settings?.auditMonths ?? 24) ? `${Math.round((state.settings?.settings?.auditMonths ?? 24) / 12)} year(s)` : 'ever'} (Settings → Data and privacy).` })))
}
const roleName = (k) => (state.roles || []).find?.((r) => r.key === k)?.name || ({ admin: 'Admin', manager: 'Manager', staff: 'Staff', recruiter: 'Recruiter', editor: 'Website editor', viewer: 'Viewer' })[k] || k

/** One entry in a side panel: who, when, what, what changed, and related entries. */
async function openActivity(id) {
  let d
  try { d = await call(`/api/activity/${id}`) } catch (e) { toast(e.message, true); return }
  document.querySelector('.act-drawer-wrap')?.remove()
  const a = d.item
  const link = activityLink(a)
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey) }
  const onKey = (e) => { if (e.key === 'Escape') close() }
  const row = (k, v) => (v === null || v === undefined || v === '' ? null : h('div', { class: 'ad-row' }, h('dt', { text: k }), h('dd', {}, v)))
  const wrap = h('div', { class: 'act-drawer-wrap', onclick: (e) => { if (e.target === wrap) close() } },
    h('aside', { class: 'act-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Activity details' },
      h('div', { class: 'modal-h' }, h('h3', { text: a.action.replace(/^./, (c) => c.toUpperCase()) }), h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Close', onclick: close, text: '✕' })),
      h('div', { class: 'modal-b stack' },
        h('p', { class: 'ad-sum', text: a.summary }),
        a.outcome === 'failure' ? h('p', { class: 'status-line bad', text: 'This action failed.' }) : null,
        a.changes?.length ? h('div', {}, h('h4', { text: 'What changed' }), h('table', { class: 'data-table ad-changes' },
          h('thead', {}, h('tr', {}, h('th', { text: 'Field' }), h('th', { text: 'Before' }), h('th', { text: 'After' }))),
          h('tbody', {}, ...a.changes.map((c) => h('tr', {}, h('td', { text: c.field }), h('td', { class: 'before', text: c.from ?? '–' }), h('td', { class: 'after', text: c.to ?? '–' })))))) : null,
        h('dl', { class: 'ad-facts' },
          row('Performed by', `${a.actor}${a.actor_role ? ` · ${roleName(a.actor_role)}` : ''}`),
          row('When', exactTime(a.created_at)),
          row('Category', catName(a.category)),
          row('Record', link ? h('a', { href: link, onclick: close, text: a.ref || a.entity_id || a.entity_type }) : (a.ref || a.entity_id || null)),
          row('Source', `${SOURCE_TEXT[a.source] || a.source}${a.source === 'system' ? ' (done automatically by the portal)' : a.source === 'api' ? ' (another system, with an API key)' : ''}`),
          row('Address', a.ip),
          row('Entry number', `#${a.id}`)),
        d.related.length ? h('div', {}, h('h4', { text: 'Related activity' }), h('ul', { class: 'ad-related' }, ...d.related.map((x) => h('li', {}, h('button', { class: 'link-btn', type: 'button', onclick: () => openActivity(x.id) }, x.summary), h('span', { class: 'fine', text: ` · ${x.actor} · ${dayName(x.created_at)} ${timeOf(x.created_at)}` }))))) : null)))
  document.body.append(wrap)
  document.addEventListener('keydown', onKey)
  wrap.querySelector('.act-drawer .icon-btn')?.focus()
}
const AN_TITLES = { overview: 'Analytics overview', website: 'Website analytics', enquiries: 'Enquiry analytics', team: 'Team performance' }

// ==================== applicant tracking: stage emails, interview times, candidate data ====================

/**
 * Moves applications to a stage. If that stage has an email (Settings → Emails & templates → Stage emails),
 * it is shown first: send it as written, change it, or move without emailing. Resolves true when moved.
 */
async function moveStage(refs, stage, after) {
  const st = stageList().find((x) => x.key === stage)
  const tpl = rec().stageEmails?.[stage]
  const go = async (email, text) => {
    try {
      const r = await call('/api/recruit/move', { method: 'POST', body: JSON.stringify({ refs, stage, email, text }), checked: true })
      toast(`${refs.length === 1 ? `Moved to ${st?.label || stage}` : `${r.moved} moved to ${st?.label || stage}`}${r.emailed ? ` · ${r.emailed} ${r.emailed === 1 ? 'email' : 'emails'} sent` : ''}${r.failed.length ? ` · ${r.failed.length} problem(s): ${r.failed[0]}` : ''}`, r.failed.length > 0)
      if (after) await after()
      return true
    } catch (x) { toast(x.message, true); return false }
  }
  if (!tpl?.on || !can('inbox.reply')) return go(false)
  let preview = ''
  try { preview = refs.length === 1 ? (await call(`/api/recruit/stage-email?stage=${encodeURIComponent(stage)}&ref=${encodeURIComponent(refs[0])}`)).preview : '' } catch { /* the template is enough */ }
  return new Promise((resolve) => {
    const area = h('textarea', { rows: 12 }, refs.length === 1 && preview ? preview : tpl.text)
    const versions = [{ name: 'The usual email', text: tpl.text }, ...(tpl.more || []).filter((v) => v.text)]
    const pick = versions.length > 1 ? fieldBox('Which email', h('select', { onchange: async (e) => {
      const v = Number(e.target.value)
      area.value = versions[v].text
      if (refs.length === 1) { try { area.value = (await call(`/api/recruit/stage-email?stage=${encodeURIComponent(stage)}&ref=${encodeURIComponent(refs[0])}&v=${v}`)).preview || area.value } catch { /* the template is enough */ } }
    } }, ...versions.map((v, i) => h('option', { value: i, text: v.name || `Version ${i + 1}` })))) : null
    let close = null
    const body = h('div', { class: 'stack' },
      h('p', { class: 'fine', text: refs.length === 1 ? `This email goes to the candidate when you move them to “${st?.label}”. Change it if you need to.` : `Each of the ${refs.length} candidates gets this email, with their own name, vacancy and link filled in.` }),
      pick, area,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: async (e) => { e.currentTarget.disabled = true; close(); resolve(await go(true, area.value)) } }, icon('mail'), 'Move and send'),
        h('button', { class: 'btn btn-quiet', type: 'button', onclick: async () => { close(); resolve(await go(false)) } }, 'Move without email'),
        h('button', { class: 'link-btn', type: 'button', onclick: () => { close(); resolve(false) } }, 'Cancel')))
    close = openModal(`Move to ${st?.label || stage}`, body, true)
  })
}

/** Copies the applicant's private page link (and shows it, in case copying isn't allowed). */
async function copyApplicantLink(ref) {
  try {
    const r = await call(`/api/recruit/applicant-link?ref=${encodeURIComponent(ref)}`)
    if (!r.on) toast('The applicant link is switched off (Settings → Privacy & data → Candidates & privacy).', true)
    try { await navigator.clipboard.writeText(r.url); toast('Applicant link copied. Send it only to the applicant.') }
    catch { openModal('Applicant link', h('div', { class: 'stack' }, h('p', { class: 'fine', text: 'Send this only to the applicant: anyone with it can see their application.' }), h('input', { value: r.url, readonly: true, onfocus: (e) => e.target.select() }))) }
  } catch (x) { toast(x.message, true) }
}

async function readCvNow(id, redraw) {
  toast('Reading the CV…')
  try {
    const r = await call(`/api/recruit/candidates/${id}/read-cv`, { method: 'POST', body: '{}' })
    toast(r.filled.length ? `Filled in from the CV: ${r.filled.join(', ')}` : 'CV read. The profile already had everything it found, and the CV is now searchable.')
    redraw()
  } catch (x) { toast(x.message, true) }
}

/** A candidate's data: download everything held about them, or delete it. */
function candidateData(c, afterErase) {
  const reason = h('select', {}, ...options([['The candidate asked for their data to be deleted', 'The candidate asked for it to be deleted'], ['No longer needed', 'No longer needed'], ['Added by mistake', 'Added by mistake']], ''))
  const confirmName = h('input', { placeholder: c.name, autocomplete: 'off' })
  const close = openModal(`Their data: ${c.name}`, h('div', { class: 'stack' },
    h('h4', { text: 'Export' }),
    h('p', { class: 'fine', text: 'Everything the portal holds about this person as a candidate: profile, applications, answers, emails, notes, scores, interviews, references and offers. Review it before sending it to them. CV and document files are listed by name; send them separately if asked.' }),
    h('div', { class: 'btn-row' }, h('a', { class: 'btn btn-quiet', href: `/api/recruit/candidates/${c.id}/export` }, icon('download'), 'Download their data (JSON)')),
    h('h4', { text: 'Delete' }),
    h('p', { class: 'fine', text: 'Deletes their applications, CV and document files, emails, notes, scores, interviews, references, offers and profile. If they also used the contact form, those enquiries and their contact record are kept. This can’t be undone. The activity log keeps a note that data was deleted, without their name.' }),
    fieldBox('Why', reason),
    fieldBox(`Type “${c.name}” to confirm`, confirmName),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-quiet danger', type: 'button', onclick: async () => {
      try {
        const r = await call(`/api/recruit/candidates/${c.id}/erase`, { method: 'POST', body: JSON.stringify({ confirm: confirmName.value, reason: reason.value }) })
        close(); toast(`Deleted: ${r.applications} ${r.applications === 1 ? 'application' : 'applications'}${r.contactKept ? ' (their contact-form enquiries are kept)' : ''}`); afterErase?.()
      } catch (x) { toast(x.message, true) }
    } }, 'Delete their data'))), true)
}

/** Data requests and deletions due soon (Candidates page). */
async function showDataRequests() {
  let d
  try { d = await call('/api/recruit/privacy') } catch (x) { toast(x.message, true); return }
  openModal('Candidate data', h('div', { class: 'stack' },
    h('h4', { text: 'Asked to be deleted' }),
    d.requests.length ? h('ul', { class: 'plain-list' }, ...d.requests.map((r) => h('li', {}, h('a', { href: `#/candidates/${r.id}`, text: r.name }), h('span', { class: 'fine', text: ` · asked ${dayName(r.erase_requested_at)}` })))) : h('p', { class: 'fine', text: 'No open requests.' }),
    h('h4', { text: 'Deleted automatically in the next 30 days' }),
    h('p', { class: 'fine', text: `Candidates without an open application: ${d.candidateMonths ? `${d.candidateMonths} months after their last application` : 'kept until deleted by hand'}; talent pool: ${d.poolMonths ? `${d.poolMonths} months, after a reminder email` : 'kept until deleted by hand'} (Settings → Privacy & data → Candidates & privacy).` }),
    d.due.length ? h('ul', { class: 'plain-list' }, ...d.due.slice(0, 50).map((r) => h('li', {}, h('a', { href: `#/candidates/${r.id}`, text: r.name }), h('span', { class: 'fine', text: ` · ${dayName(r.due)}${r.pool ? ' · talent pool, reminder sent' : ''}` })))) : h('p', { class: 'fine', text: 'None.' }),
    h('h4', { text: 'Applications deleted automatically in the next 30 days' }),
    h('p', { class: 'fine', text: deleteRulesText(d.deleteRules) }),
    d.appsDue?.length ? h('ul', { class: 'plain-list' }, ...d.appsDue.map((a) => h('li', {}, h('a', { href: `#/${a.ref}`, text: `${a.ref} · ${a.name}` }), h('span', { class: 'fine', text: ` · ${a.job || 'General CV'} · ${a.status === 'lost' ? 'not successful' : 'withdrawn'} · ${dayName(a.due)}` })))) : h('p', { class: 'fine', text: 'None.' })), true)
}

function deleteRulesEditor(r, touch) {
  const d = r.deleteRules || (r.deleteRules = { manual: true, unsuccessfulMonths: 0, withdrawnMonths: 0, waitForClose: true })
  const months = (k) => h('select', { onchange: (e) => { d[k] = Number(e.target.value); touch() } }, ...options([[0, 'Keep until deleted by hand'], [3, 'Delete after 3 months'], [6, 'After 6 months'], [12, 'After 12 months'], [24, 'After 24 months']], d[k] ?? 0))
  return h('div', { class: 'stack' },
    h('div', { class: 'grid-form' },
      fieldBox('Not successful applications', months('unsuccessfulMonths'), 'Counted from when the application was marked not successful.'),
      fieldBox('Withdrawn applications', months('withdrawnMonths'), 'Counted from when the candidate withdrew.')),
    switchRow('Keep applications until the vacancy closes', 'Nothing is deleted while its vacancy is still open, so the whole selection stays on record. The months then count from the day it closed, if that was later.', d.waitForClose !== false, (on) => { d.waitForClose = on; touch() }),
    switchRow('Allow deleting by hand', 'People with the “Delete applications” permission can delete a finished application (not successful or withdrawn), typing its reference and giving a reason.', d.manual !== false, (on) => { d.manual = on; touch() }))
}

/** The application deletion rules in one sentence. */
function deleteRulesText(r = {}) {
  const m = (n) => (n ? `after ${n} months` : 'kept until deleted by hand')
  return `Not successful: ${m(r.unsuccessfulMonths)}; withdrawn: ${m(r.withdrawnMonths)}${r.waitForClose !== false ? ', counted from when the vacancy closed if that was later' : ''}. Open and hired applications are never deleted automatically (Settings → Privacy & data).`
}

/** Interviews for many candidates at once: the shared scheduler (scheduling.js), also used by the employer portal. */
async function openSlotsModal(onDone, preset = {}) {
  let base
  try { base = await call('/api/recruit/screening?show=active') } catch (x) { toast(x.message, true); return }
  const jobs = base.jobs.filter((j) => j.status === 'open' || j.status === 'paused' || j.status === 'closed')
  if (!jobs.length) { toast('There are no vacancies with candidates to interview.', true); return }
  openPlanner({
    call: (path, body) => call(path, { method: 'POST', body: JSON.stringify(body) }),
    paths: { plan: '/api/recruit/slots/plan' },
    btn: { primary: 'btn btn-primary', quiet: 'btn btn-quiet', small: 'btn-small' }, icon, toast,
    jobs: jobs.map((j) => ({ id: j.id, title: `${j.title}${j.ref ? ` (${j.ref})` : ''}` })),
    loadPeople: async (job) => {
      const d = await call(`/api/recruit/screening?job=${job}&show=active&reveal=1`)
      return d.items.filter((x) => !['won', 'lost', 'closed'].includes(stageList().find((st) => st.key === x.stage)?.status))
        .map((x) => ({ ref: x.ref, name: x.name, note: `${stageName(x.stage)}${x.screen_decision === 'shortlist' ? ' · shortlisted' : ''}`, pre: x.screen_decision === 'shortlist' }))
    },
    team: (state.team || []).map((u) => u.name), me: me(), rounds: rec().rounds || [], canEmail: can('inbox.reply'), max: 120,
    after: () => onDone?.(),
  }, preset)
}

/** The times offered, who booked which, and who hasn't chosen yet. */
async function showSlots() {
  let d
  try { d = await call('/api/recruit/slots') } catch (x) { toast(x.message, true); return }
  const body = h('div', { class: 'stack' })
  const draw = () => fill(body, ...(d.batches.length ? d.batches.map((b) => h('section', { class: 'panel pad stack-sm' },
    h('b', { text: `${b.job || 'General'} · ${b.round}` }), h('span', { class: 'fine', text: [b.format, b.location, `led by ${b.lead}`].filter(Boolean).join(' · ') }),
    h('ul', { class: 'plain-list' }, ...b.slots.map((s) => h('li', {}, `${dayName(s.date)} ${s.time} (${s.minutes} min) · `,
      s.booked ? h('a', { href: s.booked.taskId ? `#/interviews/${s.booked.taskId}` : `#/${s.booked.ref}`, text: s.booked.name }) : h('span', { class: 'fine' }, 'free ', d.canEdit ? h('button', { class: 'link-btn', type: 'button', onclick: async () => { try { await call(`/api/recruit/slots/${s.id}`, { method: 'DELETE' }); b.slots = b.slots.filter((x) => x.id !== s.id); draw() } catch (x) { toast(x.message, true) } } }, 'remove') : null)))),
    b.waiting?.length ? h('p', { class: 'fine', text: `Not chosen yet: ${b.waiting.map((w) => w.name).join(', ')}` }) : null)) : [h('p', { class: 'fine', text: 'No interview times offered in the last two weeks or coming up.' })]))
  draw()
  openModal('Interview times offered', body, true)
}

/** Links to share a vacancy: each records where the applicant came from (Recruitment analytics → Source). */
async function shareVacancy(job) {
  let info
  try { info = await call('/api/recruit/share-info') } catch (x) { toast(x.message, true); return }
  if (!info.site) { toast('Set the website address first (Website → Publishing → connection).', true); return }
  const link = (source) => `${info.site}/careers?job=${encodeURIComponent(job.slug)}&source=${encodeURIComponent(source)}`
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast('Copied') } catch { prompt('Copy this link:', text) } }
  const row = (label, url, open) => h('div', { class: 'share-row' }, h('b', { text: label }), h('input', { value: url, readonly: true, onfocus: (e) => e.target.select() }),
    h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => copy(url) }, 'Copy'), open ? h('a', { class: 'btn btn-quiet btn-small', href: open, target: '_blank', rel: 'noopener' }, 'Share') : null)
  const text = `${job.title}${job.location ? ` (${job.location})` : ''}: we are hiring.`
  const custom = h('input', { placeholder: 'e.g. BrighterMonday', list: 'share-sources' })
  const customOut = h('div', {})
  openModal(`Share: ${job.title}`, h('div', { class: 'stack' },
    h('p', { class: 'fine', text: 'Each link opens the vacancy on the Careers page. Applications through it are recorded with that source, so Recruitment analytics shows which channels bring applicants.' }),
    row('LinkedIn', link('LinkedIn'), `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link('LinkedIn'))}`),
    row('Facebook', link('Facebook'), `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link('Facebook'))}`),
    row('X', link('X'), `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link('X'))}`),
    row('WhatsApp', link('WhatsApp'), `https://wa.me/?text=${encodeURIComponent(`${text} ${link('WhatsApp')}`)}`),
    row('Email', link('Email'), `mailto:?subject=${encodeURIComponent(text)}&body=${encodeURIComponent(link('Email'))}`),
    row('Referral (staff)', link('Referral')),
    h('h4', { text: 'A job board or another channel' }),
    h('div', { class: 'btn-row' }, custom, h('datalist', { id: 'share-sources' }, ...(info.sources || []).map((s) => h('option', { value: s }))),
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { if (custom.value.trim()) fill(customOut, row(custom.value.trim(), link(custom.value.trim()))) } }, 'Make link')),
    customOut,
    h('h4', { text: 'Job feed' }),
    row('RSS feed of all open vacancies', info.feed),
    h('p', { class: 'fine', text: 'For job boards and aggregators that read feeds. Each vacancy in it links back with the source “Job feed”.' })), true)
}

/** Recruitment analytics: how long applications stay in each stage, and where candidates leave. */
function stageTimesPanel(stages) {
  const rows = stages.filter((s) => s.reached || s.now)
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Time in each stage and where candidates leave' }), h('span', { class: 'fine', text: 'Applications made in the period' })),
    rows.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable' },
      h('thead', {}, h('tr', {}, ...['Stage', 'Reached', 'There now', 'Days there (median)', 'Average', 'Left from here'].map((t, i) => h('th', { class: i ? 'c' : null, text: t })))),
      h('tbody', {}, ...rows.map((s) => h('tr', {}, h('td', {}, stageTag(s.key)),
        h('td', { class: 'c', text: String(s.reached) }), h('td', { class: 'c', text: String(s.now) }),
        h('td', { class: 'c', title: s.measured ? `From ${s.measured} completed ${s.measured === 1 ? 'stay' : 'stays'}` : 'No one has left this stage yet', text: s.medianDays == null ? '–' : `${s.medianDays}${s.measured < 5 ? ` (${s.measured})` : ''}` }),
        h('td', { class: 'c', text: s.averageDays == null ? '–' : String(s.averageDays) }),
        h('td', { class: 'c', title: 'Moved from this stage straight to not successful or withdrawn', text: ['won', 'lost', 'closed'].includes(s.status) ? '–' : `${s.endedHere}${s.reached ? ` (${Math.round((s.endedHere / s.reached) * 100)}%)` : ''}` })))))) : h('p', { class: 'pad fine', text: 'No applications in this period.' }),
    h('p', { class: 'pad fine', text: 'Days are counted from entering a stage to leaving it. A number in brackets means only that many stays were measured: too few to judge. Stage times start from when this version went live; older applications show only their current stage.' }))
}

/** Settings → Emails & templates → Reply templates: short replies offered as one click above the reply box. */
function quickRepliesPanel(draft, touch, panel, note) {
  draft.inbox = { followUpDays: 0, overdueAlerts: true, quickReplies: [], undoSeconds: 10, trackOpens: false, attachMaxMb: 10, ...(draft.inbox || {}) }
  const box = h('div', { class: 'stack-sm' })
  const draw = () => fill(box, ...draft.inbox.quickReplies.map((q, i) => h('div', { class: 'qr-row' },
    h('textarea', { rows: 2, maxlength: 600, 'aria-label': `Quick reply ${i + 1}`, oninput: (e) => { draft.inbox.quickReplies[i] = e.target.value; touch() } }, q),
    h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Remove quick reply ${i + 1}`, title: 'Remove', onclick: () => { draft.inbox.quickReplies.splice(i, 1); touch(); draw() } }, '✕'))),
    draft.inbox.quickReplies.length < 12 ? h('div', {}, h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { draft.inbox.quickReplies.push(''); touch(); draw(); box.querySelector('.qr-row:last-of-type textarea')?.focus() } }, '+ Add a quick reply')) : null)
  draw()
  return panel('Quick replies', note, h('div', { class: 'pad stack' },
    h('p', { class: 'fine', style: 'margin: 0', text: 'One or two sentences the team often writes. They appear as buttons above the reply box and are added to the email in one click, where they can still be changed. The same fill-ins work here, such as {first_name}.' }),
    box))
}

/** Settings → Inbox & forms → Follow-ups & reminders. Acknowledgement emails and assignment rules have their own tabs. */
function inboxAutomationPanel(draft, touch, panel, note) {
  draft.inbox = { followUpDays: 0, overdueAlerts: true, quickReplies: [], undoSeconds: 10, trackOpens: false, attachMaxMb: 10, ...(draft.inbox || {}) }
  const x = draft.inbox
  return panel('Follow-ups and alerts', note, h('div', { class: 'pad stack' },
    h('div', {}, h('label', { class: 'field' }, 'After a reply is sent',
      h('select', { onchange: (e) => { x.followUpDays = Number(e.target.value); touch() } },
        ...options([[0, 'Don’t set a follow-up'], [1, 'Follow up the next day'], [2, 'Follow up after 2 days'], [3, 'Follow up after 3 days'], [5, 'Follow up after 5 days'], [7, 'Follow up after a week'], [14, 'Follow up after 2 weeks']].map(([v, t]) => [String(v), t]), String(x.followUpDays)))),
      h('p', { class: 'fine hint-under', text: 'Only when the submission has no follow-up date yet, so nothing set by hand is changed. It then shows under “Follow-ups due” on that day.' })),
    switchRow('Overdue alerts', `Every morning, owners are told under the bell which of their submissions have waited longer than the reply target (${draft.replyTargetHours || 24} hours) or have a follow-up due. Unassigned ones go to everyone who can assign them.`, x.overdueAlerts !== false, (v) => { x.overdueAlerts = v; touch() }),
    h('h4', { class: 'sub-h', text: 'Writing emails' }),
    h('div', { class: 'grid-2' },
      h('div', {}, h('label', { class: 'field' }, 'Time to undo sending', h('select', { onchange: (e) => { x.undoSeconds = Number(e.target.value); touch() } },
        ...options([[0, 'Send at once (no undo)'], [5, '5 seconds'], [10, '10 seconds'], [20, '20 seconds'], [30, '30 seconds']].map(([v, t]) => [String(v), t]), String(x.undoSeconds ?? 10)))),
        h('p', { class: 'fine hint-under', text: 'After pressing Send, an Undo button shows for this long.' })),
      h('div', {}, h('label', { class: 'field' }, 'Largest attachment', h('select', { onchange: (e) => { x.attachMaxMb = Number(e.target.value); touch() } },
        ...options([5, 10, 15, 20].map((v) => [String(v), `${v} MB`]), String(x.attachMaxMb ?? 10)))),
        h('p', { class: 'fine hint-under', text: 'Per file; up to 25 MB for one email. Without file storage (R2) the limit is 5 MB.' }))),
    switchRow('Show when emails are opened', 'Adds an invisible image to emails written in the portal; the conversation then shows “Opened”. Some mail programs block it or open emails on their own, so it is a guide, not proof. Tell people in your privacy notice if you switch it on.', !!x.trackOpens, (v) => { x.trackOpens = v; touch() }),
    h('div', { class: 'status-line' }, 'Also part of the inbox’s automation: ',
      h('a', { href: '#/settings/emails/confirm', text: 'acknowledgement emails' }), ' (Emails & templates → Confirmations), ',
      h('a', { href: '#/settings/inbox/assignment', text: 'automatic assignment' }), ' (Workflow → Assignment), the reply-time target (Messages → Alerts) and the daily digest email.')))
}

/** The Nairobi calendar day of a timestamp (YYYY-MM-DD). */
function isoDay(iso) { return new Date(new Date(iso).getTime() + 3 * 3600e3).toISOString().slice(0, 10) }

// ---------- email workspace: folders, labels, the composer and conversation tools ----------
// Mail folders (Inbox, Starred, Archive…) and labels sort the same conversations as the workflow
// views (Needs reply, Follow-ups…) and recruitment stages, but never change them.
const MAIL_BOXES = [['inbox', 'Inbox'], ['starred', 'Starred'], ['snoozed', 'Snoozed'], ['sent', 'Sent'], ['drafts', 'Drafts'], ['scheduled', 'Scheduled'], ['archive', 'Archive'], ['spam', 'Spam'], ['trash', 'Trash']]
const BOX_NAME = { ...Object.fromEntries(MAIL_BOXES), unread: 'Unread' }
const DRAFT_BOXES = ['drafts', 'scheduled']
const LABEL_COLORS = [['peri', 'Purple'], ['blue', 'Blue'], ['teal', 'Teal'], ['green', 'Green'], ['orange', 'Orange'], ['red', 'Red'], ['pink', 'Pink'], ['grey', 'Grey']]
const ATTACH_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.png,.jpg,.jpeg,.gif,.webp'
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
const anyInboxAccess = () => can('inbox.contact') || can('inbox.cv')
const labelById = (id) => (state.mail?.labels || []).find((l) => l.id === Number(id))
const labelChip = (l, onRemove) => h('span', { class: `lbl-chip lc-${l.color}` }, h('span', { text: l.name }),
  onRemove ? h('button', { type: 'button', 'aria-label': `Remove the label ${l.name}`, title: 'Remove label', onclick: (ev) => { ev.stopPropagation(); onRemove() }, text: '✕' }) : null)
const plainOf = (html) => { const d = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html'); return (d.body.textContent || '').replace(/\s+/g, ' ').trim() }
const whenShort = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Counts for the menu (unread in Inbox, drafts, scheduled), and the labels. */
async function loadMailSummary() {
  if (!anyInboxAccess()) return
  try { state.mail = await call('/api/mail/summary'); renderNavLabels(); updateNav(); if (state.page === 'inbox') renderFilters() } catch { /* the menu shows no counts */ }
}

/** The labels under Inbox in the side menu. */
function renderNavLabels() {
  const box = document.getElementById('nav-labels')
  if (!box) return
  const labels = state.mail?.labels || []
  fill(box, ...labels.map((l) => h('a', { class: 'nav sub nav-lbl', href: `#/inbox?label=${l.id}`, 'data-nav': `label-${l.id}`, title: l.name },
    h('span', { class: `sub-dot lc-${l.color}`, 'aria-hidden': 'true' }), h('span', { class: 'lbl', text: l.name }), l.n ? h('span', { class: 'n soft', text: l.n }) : null)),
  can('inbox.edit') ? h('button', { class: 'nav sub nav-manage', type: 'button', onclick: manageLabels }, h('span', { class: 'sub-dot', 'aria-hidden': 'true' }), h('span', { class: 'lbl', text: labels.length ? 'Manage labels' : 'Add a label' })) : null)
  updateNav()
}

/** Add, rename, recolour and delete labels. */
function manageLabels() {
  const body = h('div', { class: 'stack' })
  const close = openModal('Labels', body)
  const draw = async () => {
    await loadMailSummary()
    const labels = state.mail?.labels || []
    const name = h('input', { maxlength: 40, placeholder: 'e.g. Finance', 'aria-label': 'New label name' })
    const color = h('select', { 'aria-label': 'Colour' }, ...options(LABEL_COLORS, 'peri'))
    fill(body,
      h('p', { class: 'fine', text: 'Labels sort conversations by topic, such as Finance or Partnerships. A conversation can have several. They don’t change its status or recruitment stage.' }),
      h('ul', { class: 'lbl-admin' }, ...labels.map((l) => {
        const nm = h('input', { value: l.name, maxlength: 40, 'aria-label': `Name of ${l.name}` })
        const cl = h('select', { 'aria-label': `Colour of ${l.name}` }, ...options(LABEL_COLORS, l.color))
        const save = async () => { try { await call(`/api/mail/labels/${l.id}`, { method: 'PATCH', body: JSON.stringify({ name: nm.value, color: cl.value }) }); toast('Label saved'); draw(); refresh(false) } catch (x) { toast(x.message, true) } }
        return h('li', {}, h('span', { class: `lbl-dot lc-${l.color}`, 'aria-hidden': 'true' }), nm, cl,
          h('span', { class: 'fine', text: `${l.n} ${l.n === 1 ? 'conversation' : 'conversations'}` }),
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: save }, 'Save'),
          can('settings.manage') ? h('button', { class: 'icon-btn sm', type: 'button', title: 'Delete', 'aria-label': `Delete the label ${l.name}`, onclick: async () => {
            if (!confirm(`Delete the label “${l.name}”? It is taken off ${l.n} conversation${l.n === 1 ? '' : 's'}; the conversations stay.`)) return
            try { await call(`/api/mail/labels/${l.id}`, { method: 'DELETE' }); toast('Label deleted'); draw(); refresh(false) } catch (x) { toast(x.message, true) }
          } }, icon('trash')) : null)
      })),
      h('form', { class: 'lbl-new', onsubmit: async (ev) => {
        ev.preventDefault()
        if (!name.value.trim()) return
        try { await call('/api/mail/labels', { method: 'POST', body: JSON.stringify({ name: name.value, color: color.value }) }); toast(`Added “${name.value.trim()}”`); draw() } catch (x) { toast(x.message, true) }
      } }, name, color, h('button', { class: 'btn btn-primary btn-small', type: 'submit' }, 'Add label')),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => close() }, 'Done')))
  }
  draw()
}

/** Star, read, folders, snooze, labels and deleting, for one conversation or several. */
async function mailAct(refs, action, value, message, after) {
  try {
    const r = await call('/api/mail/conversations', { method: 'POST', body: JSON.stringify({ refs, action, value }) })
    if (message) toast(typeof message === 'function' ? message(r.updated) : message)
    if (after) await after()
    else {
      await refresh(false)
      if (state.selected && refs.includes(state.selected)) await loadDetail(state.selected)
    }
  } catch (x) { toast(x.message, true) }
}

/** Times to snooze to or send at: later today, tomorrow morning, the weekend, next week. */
function laterChoices(kind) {
  const at = (days, hour, minute = 0) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, minute, 0, 0); return d }
  const now = new Date()
  const toMonday = ((8 - now.getDay()) % 7) || 7
  const toSaturday = ((6 - now.getDay() + 7) % 7) || 7
  const list = []
  if (now.getHours() < 15) list.push(['Later today', at(0, now.getHours() + 3, 0)])
  list.push(['Tomorrow morning', at(1, 8)])
  if (kind === 'send') list.push(['Tomorrow afternoon', at(1, 14)])
  if (kind === 'snooze' && now.getDay() !== 6 && now.getDay() !== 0) list.push(['This weekend', at(toSaturday, 9)])
  list.push([kind === 'send' ? 'Monday morning' : 'Next week', at(toMonday, 8)])
  return list
}

/** A small menu under a button. items: [label, onclick, { icon, danger }] or null, or 'hr'. */
function dropMenu(button, items, cls = '') {
  const pop = h('div', { class: `menu-pop ${cls}`, role: 'menu', hidden: true }, ...items.filter(Boolean).map((it) => it === 'hr' ? h('hr') : it instanceof Node ? it
    : h('button', { type: 'button', role: 'menuitem', class: it[2]?.danger ? 'danger' : null, onclick: (ev) => { ev.stopPropagation(); closeMenus(); it[1]() } }, it[2]?.icon ? icon(it[2].icon) : null, it[0])))
  button.classList.add('menu-btn')
  button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-expanded', 'false')
  button.addEventListener('click', (ev) => {
    ev.stopPropagation()
    const open = pop.hidden
    closeMenus()
    pop.hidden = !open
    button.setAttribute('aria-expanded', String(open))
    if (open) pop.querySelector('button, a, input')?.focus()
  })
  pop.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); closeMenus(); button.focus() } })
  return h('span', { class: 'menu-wrap' }, button, pop)
}

/** Snooze until a chosen time, or one of the usual ones. */
function snoozeMenu(refs, btn, after) {
  const pick = h('input', { type: 'datetime-local', 'aria-label': 'Snooze until', min: new Date(Date.now() + 5 * 60000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) })
  const custom = h('form', { class: 'menu-form', onsubmit: (ev) => { ev.preventDefault(); if (!pick.value) return; closeMenus(); mailAct(refs, 'snooze', new Date(pick.value).toISOString(), `Snoozed until ${whenShort(pick.value)}`, after) } },
    h('label', { class: 'fine', text: 'Pick a date and time' }), pick, h('button', { class: 'btn btn-primary btn-small', type: 'submit' }, 'Snooze'))
  custom.addEventListener('click', (ev) => ev.stopPropagation())
  return dropMenu(btn, [
    ...laterChoices('snooze').map(([t, d]) => [h('span', { class: 'mi' }, h('span', { text: t }), h('span', { class: 'fine', text: whenShort(d) })), () => mailAct(refs, 'snooze', d.toISOString(), `Snoozed until ${whenShort(d)}`, after)]),
    'hr', custom])
}

/** Add or remove labels. */
function labelMenu(refs, current, btn, after) {
  const labels = state.mail?.labels || []
  return dropMenu(btn, [
    ...labels.map((l) => {
      const on = current.includes(l.id)
      return [h('span', { class: 'mi' }, h('span', { class: `lbl-dot lc-${l.color}`, 'aria-hidden': 'true' }), h('span', { text: l.name }), on ? h('b', { class: 'tick-on', text: '✓' }) : null),
        () => mailAct(refs, 'label', { id: l.id, on: !on }, `${on ? 'Removed' : 'Added'} “${l.name}”`, after)]
    }),
    labels.length ? 'hr' : null,
    can('inbox.edit') ? ['Manage labels…', manageLabels, { icon: 'gear' }] : null], 'menu-labels')
}

// ---------- the list: drafts and scheduled emails ----------
function draftRow(d) {
  const to = d.to_addrs || d.contact || 'No recipient yet'
  const text = plainOf(d.html)
  const open = () => openDraft(d)
  return h('div', { class: `row-item draft-item${d.status === 'failed' ? ' failed' : ''}`, role: 'listitem' },
    h('span', { class: 'sel static' }, h('span', { class: 'avatar', text: d.status === 'scheduled' ? '⏱' : '✎' })),
    h('button', { class: 'row', type: 'button', onclick: open, 'aria-label': `${d.status === 'scheduled' ? 'Scheduled' : 'Draft'} to ${to}: ${d.subject || 'no subject'}` },
      h('span', { class: 'body' },
        h('span', { class: 'l1' }, h('span', { class: 'name', text: `To: ${to}` }),
          h('span', { class: 'time', title: full(d.send_at || d.updated_at), text: d.status === 'scheduled' ? whenShort(d.send_at) : ago(d.updated_at) })),
        h('span', { class: 'l2' }, h('span', { class: 'l2-main' }, h('b', { text: d.subject || '(no subject)' }), d.ref ? ` · ${d.ref}` : ' · New conversation')),
        text ? h('span', { class: 'l-snip', text: text.slice(0, 160) }) : null,
        h('span', { class: 'l3' },
          d.status === 'failed' ? h('span', { class: 'tag tag-late', title: d.error || '', text: `Not sent: ${(d.error || '').slice(0, 60)}` }) : null,
          d.status === 'scheduled' ? h('span', { class: 'tag tag-due', text: `Sends ${whenShort(d.send_at)}` }) : h('span', { class: 'tag', text: 'Draft' }),
          d.kind === 'forward' ? h('span', { class: 'tag', text: 'Forward' }) : null,
          d.important ? h('span', { class: 'tag tag-pri-high', text: 'Important' }) : null,
          d.files.length ? h('span', { class: 'clip', title: `${d.files.length} attachment${d.files.length === 1 ? '' : 's'}`, text: `📎 ${d.files.length}` }) : null))),
    d.status === 'scheduled' ? h('span', { class: 'draft-acts' },
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => { try { await call(`/api/mail/drafts/${d.id}/now`, { method: 'POST' }); toast('Sent'); refresh(false) } catch (x) { toast(x.message, true) } } }, 'Send now'),
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => { try { await call(`/api/mail/drafts/${d.id}/cancel`, { method: 'POST' }); toast('Moved back to Drafts'); refresh(false) } catch (x) { toast(x.message, true) } } }, 'Cancel')) : null)
}

/** Opens a saved draft (or a scheduled email, after taking it off the schedule) in a large composer. */
async function openDraft(d) {
  if (d.status === 'scheduled') {
    if (!confirm('Take this email off the schedule to change it? It goes back to Drafts until you send it again.')) return
    try { d = (await call(`/api/mail/drafts/${d.id}/cancel`, { method: 'POST' })).draft } catch (x) { toast(x.message, true); return }
  }
  let e = null
  if (d.ref) { try { e = (await call(`/api/enquiries/${d.ref}?peek=1`)).enquiry } catch { e = null } }
  composeModal({ e, draft: d })
}

/** A new email, or a draft, in a dialog that can go full screen. */
function composeModal({ e = null, draft = null, kind } = {}) {
  const holder = h('div', { class: 'compose-holder' })
  let close = () => {}
  const c = mailComposer({ e, draft, kind: kind || draft?.kind || (e ? 'reply' : 'new'), inModal: true, onClose: () => close(),
    onSent: async () => { close(); if (state.selected) await loadDetail(state.selected) } })
  holder.append(c.el)
  close = openModal(draft ? 'Draft' : e ? `Email to ${e.name}` : 'New email', holder, true)
  const wrap = holder.closest('.modal-wrap')
  holder.closest('.modal')?.classList.add('compose-modal')
  // However the dialog closes (✕, Escape, outside, or after sending): keep what was written, update the list.
  const watch = new MutationObserver(() => { if (!wrap.isConnected) { watch.disconnect(); c.flush(); refresh(false) } })
  watch.observe(document.body, { childList: true })
  setTimeout(() => c.focus(), 30)
}

// ---------- the composer ----------
/** The person's signature as it will appear: name, position and company, phone and website. */
function signatureText() {
  const s = state.user?.prefs?.signature || {}
  const company = state.settings?.settings?.senderName || ''
  const name = s.name || state.user?.name || ''
  const position = s.position || state.user?.job_title || ''
  const phone = s.phone || state.user?.phone || ''
  return { lines: [name, [position, company].filter(Boolean).join(' · '), [phone, s.website].filter(Boolean).join(' · ')].filter(Boolean), logo: s.logo !== false, on: s.on !== false }
}

function editSignature(after) {
  const s = { on: true, logo: true, name: '', position: '', phone: '', website: '', ...(state.user?.prefs?.signature || {}) }
  const f = (k, lbl, ph) => fieldBox(lbl, h('input', { value: s[k], maxlength: k === 'website' ? 120 : 80, placeholder: ph, oninput: (ev) => { s[k] = ev.target.value; draw() } }))
  const preview = h('div', { class: 'sig-preview', 'aria-live': 'polite' })
  const draw = () => {
    const company = state.settings?.settings?.senderName || ''
    fill(preview, s.logo ? h('img', { src: '/brand/avenyra-mark.png', alt: '', width: 34, height: 36 }) : null,
      h('div', {}, h('b', { text: s.name || state.user?.name || '' }), h('div', { text: [s.position || state.user?.job_title, company].filter(Boolean).join(' · ') }),
        h('div', { text: [s.phone || state.user?.phone, s.website].filter(Boolean).join(' · ') })))
  }
  draw()
  const close = openModal('Your email signature', h('form', { class: 'stack', onsubmit: async (ev) => {
    ev.preventDefault()
    try {
      const r = await call('/api/me', { method: 'PATCH', body: JSON.stringify({ prefs: { signature: s } }) })
      state.user = { ...state.user, ...r.user }
      if (s.website && !r.user.prefs.signature.website) toast('Saved, but the website was left out: enter a plain web address such as avenyraglobal.com', true)
      else toast('Signature saved')
      close(); after?.()
    } catch (x) { toast(x.message, true) }
  } },
  h('p', { class: 'fine', text: 'Added under the emails you write in the portal. Empty boxes use your profile. The company name comes from Settings → Email connection → Sender.' }),
  h('div', { class: 'grid-2' }, f('name', 'Name', state.user?.name || ''), f('position', 'Position', state.user?.job_title || 'e.g. Recruitment Lead'),
    f('phone', 'Phone', state.user?.phone || '+254 …'), f('website', 'Website', 'avenyraglobal.com')),
  switchRow('Show the company logo', 'The logo from the website, next to your name.', s.logo, (v) => { s.logo = v; draw() }),
  switchRow('Add it to new emails', 'You can still leave it off any single email.', s.on, (v) => { s.on = v }),
  h('div', {}, h('span', { class: 'fine', text: 'Preview' }), preview),
  h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save signature'))))
}

/** Upload one file to a draft. */
async function uploadAttachment(draftId, file) {
  const fd = new FormData()
  fd.append('draft', String(draftId)); fd.append('file', file)
  const res = await confirmAndSend('POST', '/api/mail/files', null, (extra) => fetch('/api/mail/files', { method: 'POST', body: fd, headers: { 'x-crm': '1', ...extra }, credentials: 'same-origin' }))
  const data = await res.json().catch(() => ({ ok: false, error: `Error ${res.status}` }))
  if (!res.ok || !data.ok) throw new Error(data.error || `Error ${res.status}`)
  return data.file
}

/** Names and addresses for the To, Cc and Bcc boxes: the team, and this conversation's contact. */
function addressList() {
  const id = 'addr-suggest'
  let dl = document.getElementById(id)
  if (!dl) { dl = h('datalist', { id }); document.body.append(dl) }
  const seen = new Set()
  const opts = []
  const add = (email, name) => { if (email && !seen.has(email)) { seen.add(email); opts.push(h('option', { value: email, text: name || '' })) } }
  const d = state.detail
  if (d?.enquiry) add(d.enquiry.email, d.enquiry.name)
  for (const p of [...(d?.related?.colleagues || []), ...(d?.related?.duplicates || [])]) add(p.email, p.name)
  for (const t of state.team || []) add(t.email, t.name)
  dl.replaceChildren(...opts)
  return id
}
const splitAddrs = (v) => String(v || '').split(/[,;\n]+/).map((x) => (x.match(/<([^>]+)>/)?.[1] || x).trim()).filter(Boolean)
const badAddr = (v) => splitAddrs(v).find((x) => !/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/.test(x))

/**
 * Writing an email: To, CC and BCC, subject, formatting (bold, italic, underline, lists, quotes,
 * links), attachments, signature, important, templates and quick replies. Saved as a draft
 * while you write; sends with a few seconds to undo, or at a chosen time.
 * opts: { e: the conversation (null for a new email), draft, kind, quote (message), inModal, onSent, onClose }
 */
function mailComposer(opts) {
  let e = opts.e
  const form = e?.form || 'enquiry'
  const st = { id: opts.draft?.id || null, kind: opts.draft?.kind || opts.kind || 'reply', quote: opts.draft?.quote_id || null, ref: e?.ref || opts.draft?.ref || null, files: [...(opts.draft?.files || [])], timer: null, saving: null, dirty: false, uploading: 0, sending: false }
  const defaults = { to: e?.email || '', subject: state.detail?.enquiry?.ref === e?.ref ? state.detail?.mail?.subject || '' : '' }
  const sig = signatureText()
  const list = addressList()
  const to = h('input', { type: 'text', inputmode: 'email', list, autocomplete: 'off', 'aria-label': 'To', placeholder: 'name@example.com', value: opts.draft ? opts.draft.to_addrs : defaults.to })
  const cc = h('input', { type: 'text', inputmode: 'email', list, autocomplete: 'off', 'aria-label': 'Cc', value: opts.draft?.cc || '' })
  const bcc = h('input', { type: 'text', inputmode: 'email', list, autocomplete: 'off', 'aria-label': 'Bcc', value: opts.draft?.bcc || '' })
  const subject = h('input', { type: 'text', maxlength: 200, 'aria-label': 'Subject', placeholder: 'Subject', value: opts.draft ? opts.draft.subject : defaults.subject })
  const editor = h('div', { class: 'rte', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Message', spellcheck: 'true', 'data-placeholder': e ? `Write to ${firstName(e.name)}…` : 'Write your email…' })
  if (opts.draft?.html) setRich(editor, opts.draft.html)
  let important = !!opts.draft?.important
  let withSig = opts.draft ? !!opts.draft.signature : sig.on
  const status = h('span', { class: 'save-state fine', role: 'status' })
  const ccRow = h('label', { class: 'addr-row', hidden: !cc.value }, h('span', { text: 'Cc' }), cc)
  const bccRow = h('label', { class: 'addr-row', hidden: !bcc.value }, h('span', { text: 'Bcc' }), bcc)
  const showCc = h('button', { class: 'link-btn', type: 'button', hidden: !ccRow.hidden ? true : null, onclick: () => { ccRow.hidden = false; showCc.hidden = true; cc.focus() } }, 'Cc')
  const showBcc = h('button', { class: 'link-btn', type: 'button', hidden: !bccRow.hidden ? true : null, onclick: () => { bccRow.hidden = false; showBcc.hidden = true; bcc.focus() } }, 'Bcc')
  // For a new email: which conversation it goes into (the person's latest one, or a new one).
  const convo = h('select', { 'aria-label': 'Conversation', onchange: () => { st.ref = convo.value || null; touch() } })
  const convoRow = h('label', { class: 'addr-row convo-row', hidden: true }, h('span', { text: 'Into' }), convo)
  const lookup = async () => {
    if (e || st.kind !== 'new') return
    const first = splitAddrs(to.value)[0]
    if (!first || badAddr(first)) { convoRow.hidden = true; return }
    try {
      const r = await call(`/api/mail/lookup?email=${encodeURIComponent(first)}`)
      const choices = r.conversations.map((c) => [c.ref, `${c.ref} · ${c.form === 'cv' ? (c.job || 'Application') : (c.enquiry_type || 'Enquiry')} · ${shortDate(isoDay(c.created_at))}`])
      if (!choices.length) { convoRow.hidden = true; st.ref = null; return }
      fill(convo, ...options([...choices, ['', 'Start a new conversation']], st.ref ?? choices[0][0]))
      if (st.ref === null && !opts.draft) { st.ref = choices[0][0]; convo.value = st.ref }
      convoRow.hidden = false
      convoRow.title = `${r.contact?.name || first} already has ${choices.length} conversation${choices.length === 1 ? '' : 's'}. Adding to one keeps everything about them together.`
    } catch { convoRow.hidden = true }
  }

  // ---- formatting ----
  let saved = null
  const keep = () => { const s = getSelection(); if (s?.rangeCount && editor.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange() }
  const restore = () => { editor.focus(); if (saved) { const s = getSelection(); s.removeAllRanges(); s.addRange(saved) } }
  const cmd = (c, v) => { restore(); document.execCommand(c, false, v); keep(); touch(); syncTools() }
  const tool = (label, title, c, cls) => h('button', { type: 'button', class: `rt-btn ${cls || ''}`, title, 'aria-label': title, 'aria-pressed': 'false', 'data-cmd': c, onmousedown: (ev) => ev.preventDefault(), onclick: () => cmd(c) }, label)
  const linkInput = h('input', { type: 'url', placeholder: 'https://… or name@example.com', 'aria-label': 'Link address' })
  const linkRow = h('form', { class: 'link-row', hidden: true, onsubmit: (ev) => {
    ev.preventDefault()
    let url = linkInput.value.trim()
    if (!url) return
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url)) url = `mailto:${url}`
    else if (!/^(https?:|mailto:|tel:)/i.test(url)) url = `https://${url}`
    restore()
    const sel = getSelection()
    if (sel && !sel.isCollapsed) document.execCommand('createLink', false, url)
    else { const a = h('a', { href: url, text: linkInput.value.trim() }); const r = sel.getRangeAt(0); r.insertNode(a); r.setStartAfter(a); sel.removeAllRanges(); sel.addRange(r) }
    linkRow.hidden = true; linkInput.value = ''; touch()
  } }, linkInput, h('button', { class: 'btn btn-quiet btn-small', type: 'submit' }, 'Add link'), h('button', { class: 'link-btn', type: 'button', onclick: () => { linkRow.hidden = true; restore() } }, 'Cancel'))
  const tools = h('div', { class: 'rt-tools', role: 'toolbar', 'aria-label': 'Formatting' },
    tool(h('b', { text: 'B' }), 'Bold (Ctrl+B)', 'bold'), tool(h('i', { text: 'I' }), 'Italic (Ctrl+I)', 'italic'), tool(h('u', { text: 'U' }), 'Underline (Ctrl+U)', 'underline'),
    h('span', { class: 'rt-sep', 'aria-hidden': 'true' }),
    tool(icon('list'), 'Bulleted list', 'insertUnorderedList'), tool(h('span', { class: 'ol', text: '1.' }), 'Numbered list', 'insertOrderedList'),
    h('button', { type: 'button', class: 'rt-btn', title: 'Quote', 'aria-label': 'Quote', onmousedown: (ev) => ev.preventDefault(), onclick: () => cmd('formatBlock', 'blockquote') }, icon('quote')),
    h('button', { type: 'button', class: 'rt-btn', title: 'Link', 'aria-label': 'Add a link', onmousedown: (ev) => { ev.preventDefault(); keep() }, onclick: () => { linkRow.hidden = false; linkInput.focus() } }, icon('link')),
    h('button', { type: 'button', class: 'rt-btn', title: 'Clear formatting', 'aria-label': 'Clear formatting', onmousedown: (ev) => ev.preventDefault(), onclick: () => { cmd('removeFormat'); cmd('unlink') } }, h('span', { class: 'tx', text: 'T✕' })))
  const syncTools = () => tools.querySelectorAll('[data-cmd]').forEach((b) => { try { b.setAttribute('aria-pressed', String(document.queryCommandState(b.dataset.cmd))) } catch { /* not supported */ } })
  editor.addEventListener('keyup', () => { keep(); syncTools() })
  editor.addEventListener('mouseup', () => { keep(); syncTools() })
  editor.addEventListener('input', () => touch())
  // Pasted text arrives as plain text, so formatting from elsewhere doesn't come along.
  editor.addEventListener('paste', (ev) => {
    const text = ev.clipboardData?.getData('text/plain')
    if (text == null) return
    ev.preventDefault()
    document.execCommand('insertText', false, text)
  })
  editor.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); send() }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); keep(); linkRow.hidden = false; linkInput.focus() }
  })

  // ---- templates and quick replies ----
  const insert = (text) => {
    const filled = fillIn(text, { name: e?.name || '', ref: e?.ref || '' })
    const empty = !plainOf(editor.innerHTML)
    if (empty) editor.replaceChildren()
    for (const p of filled.trim().split(/\n{2,}/)) {
      const el = h('p')
      p.split('\n').forEach((line, i) => { if (i) el.append(h('br')); el.append(line) })
      editor.append(el)
    }
    editor.focus()
    const r = document.createRange(); r.selectNodeContents(editor); r.collapse(false)
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); keep()
    touch()
  }
  const tpl = tplList(form).length ? h('select', { class: 'tpl-pick', 'aria-label': 'Insert a template', onchange: (ev) => { const t = tplList(form)[Number(ev.target.value)]; ev.target.value = ''; if (t) insert(t.body) } },
    h('option', { value: '', text: 'Template…' }), ...tplList(form).map((t, i) => h('option', { value: i, text: t.name }))) : null
  const quick = state.settings?.settings?.inbox?.quickReplies || []
  const quickRow = quick.length && e ? h('div', { class: 'quick-replies', role: 'group', 'aria-label': 'Quick replies', hidden: !!plainOf(editor.innerHTML) ? true : null },
    h('span', { class: 'fine', text: 'Quick replies' }),
    ...quick.map((q) => h('button', { type: 'button', title: q, onclick: () => insert(q) }, q.length > 46 ? `${q.slice(0, 44).trim()}…` : q))) : null

  // ---- attachments ----
  const fileBox = h('div', { class: 'att-list', 'aria-live': 'polite' })
  const quoteBox = h('div', { class: 'fwd-box', hidden: true })
  const picker = h('input', { type: 'file', multiple: true, accept: ATTACH_ACCEPT, hidden: true, onchange: () => { addFiles([...picker.files]); picker.value = '' } })
  const maxMb = () => Math.min(state.settings?.settings?.inbox?.attachMaxMb || 10, state.mail?.storage === 'db' ? 5 : 99)
  const drawFiles = () => {
    fill(fileBox, ...st.files.map((f) => h('span', { class: `att${f.uploading ? ' up' : ''}`, title: f.name },
      h('span', { class: 'ic', text: f.uploading ? '…' : (f.name.split('.').pop() || '').toUpperCase().slice(0, 4) }),
      h('span', { class: 'att-n', text: f.name }), h('span', { class: 'fine', text: f.uploading ? 'Uploading…' : fmtSize(f.size) }),
      f.uploading ? null : h('button', { type: 'button', class: 'att-x', 'aria-label': `Remove ${f.name}`, title: 'Remove', onclick: async () => {
        try { await call(`/api/mail/files/${f.id}`, { method: 'DELETE' }); st.files = st.files.filter((x) => x !== f); drawFiles() } catch (x) { toast(x.message, true) }
      } }, '✕'))))
  }
  async function addFiles(files) {
    if (!files.length) return
    const limit = maxMb() * 1024 * 1024
    const ok = []
    for (const f of files) {
      const ext = (f.name.split('.').pop() || '').toLowerCase()
      if (!ATTACH_ACCEPT.split(',').includes(`.${ext}`)) { toast(`“${f.name}”: attach PDF, Word, Excel, PowerPoint, text, CSV or image files.`, true); continue }
      if (f.size > limit) { toast(`“${f.name}” is larger than ${maxMb()} MB.`, true); continue }
      ok.push(f)
    }
    if (!ok.length) return
    if (!(await save(true))) return
    for (const f of ok) {
      const tmp = { name: f.name, size: f.size, uploading: true }
      st.files.push(tmp); st.uploading++; drawFiles()
      try { Object.assign(tmp, await uploadAttachment(st.id, f), { uploading: false }) } catch (x) { st.files = st.files.filter((y) => y !== tmp); toast(x.message, true) }
      st.uploading--; drawFiles()
    }
  }
  const dropZone = (el) => {
    el.addEventListener('dragover', (ev) => { if (ev.dataTransfer?.types?.includes('Files')) { ev.preventDefault(); el.classList.add('drop') } })
    el.addEventListener('dragleave', () => el.classList.remove('drop'))
    el.addEventListener('drop', (ev) => { if (!ev.dataTransfer?.files?.length) return; ev.preventDefault(); el.classList.remove('drop'); addFiles([...ev.dataTransfer.files]) })
  }

  // ---- signature and important ----
  const sigBox = h('div', { class: 'sig-line' })
  const drawSig = () => {
    const s = signatureText()
    fill(sigBox,
      h('label', { class: 'mini-switch' }, h('input', { type: 'checkbox', role: 'switch', checked: withSig ? true : null, onchange: (ev) => { withSig = ev.target.checked; drawSig(); touch() } }), 'Signature'),
      withSig ? h('span', { class: 'sig-text', text: s.lines.join(' · ') }) : h('span', { class: 'fine', text: 'Not added to this email' }),
      h('button', { class: 'link-btn', type: 'button', onclick: () => editSignature(drawSig) }, 'Edit'))
  }
  drawSig()
  const impBtn = h('button', { type: 'button', class: 'btn btn-quiet btn-small imp-btn', 'aria-pressed': String(important), title: 'Mark as important: shown as high priority in their mail program', onclick: () => { important = !important; impBtn.setAttribute('aria-pressed', String(important)); touch() } }, '! Important')

  // ---- drafts ----
  const fields = () => ({ to_addrs: to.value, cc: cc.value, bcc: bcc.value, subject: subject.value, html: editor.innerHTML, important, signature: withSig, ...(st.kind === 'new' && !e ? { ref: st.ref || '' } : {}) })
  const hasContent = () => !!(plainOf(editor.innerHTML) || st.files.length || (st.kind === 'forward' && st.quote) || (!e && (to.value.trim() || subject.value.trim())))
  async function save(force = false) {
    clearTimeout(st.timer)
    if (st.sending) return false
    if (!force && !st.dirty) return true
    if (!force && !hasContent()) return true
    if (st.saving) await st.saving
    st.dirty = false
    status.textContent = 'Saving…'
    st.saving = (async () => {
      try {
        const body = fields()
        const r = st.id
          ? await call(`/api/mail/drafts/${st.id}`, { method: 'PUT', body: JSON.stringify(body) })
          : await call('/api/mail/drafts', { method: 'POST', body: JSON.stringify({ ...body, ref: st.ref || '', kind: st.kind, quote_id: st.quote }) })
        st.id = r.draft.id
        status.textContent = `Draft saved ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
        discardBtn.hidden = false
        return true
      } catch (x) { status.textContent = 'Not saved'; toast(x.message, true); st.dirty = true; return false }
    })()
    const ok = await st.saving
    st.saving = null
    return ok
  }
  function touch() { if (quickRow) quickRow.hidden = !!plainOf(editor.innerHTML); st.dirty = true; status.textContent = ''; clearTimeout(st.timer); st.timer = setTimeout(() => save(), 1500) }
  for (const inp of [to, cc, bcc, subject]) inp.addEventListener('input', touch)
  to.addEventListener('change', lookup)
  for (const inp of [to, cc, bcc]) inp.addEventListener('blur', () => { const bad = badAddr(inp.value); inp.classList.toggle('bad', !!bad); inp.title = bad ? `“${bad}” is not a valid email address` : '' })
  const discardBtn = h('button', { class: 'icon-btn sm', type: 'button', hidden: !st.id, title: 'Discard draft', 'aria-label': 'Discard draft', onclick: async () => {
    if (hasContent() && !confirm('Discard this draft?')) return
    clearTimeout(st.timer)
    if (st.id) { try { await call(`/api/mail/drafts/${st.id}`, { method: 'DELETE' }) } catch (x) { toast(x.message, true); return } }
    reset(); toast('Draft discarded')
    if (opts.inModal) opts.onClose?.()
    else refresh(false)
  } }, icon('trash'))

  /** Back to an empty reply, as after sending. */
  function reset() {
    st.id = null; st.files = []; st.quote = null; st.kind = e ? 'reply' : 'new'; st.dirty = false
    to.value = defaults.to; cc.value = ''; bcc.value = ''; subject.value = defaults.subject
    ccRow.hidden = true; bccRow.hidden = true; showCc.hidden = false; showBcc.hidden = false
    editor.replaceChildren(); important = false; impBtn.setAttribute('aria-pressed', 'false'); withSig = signatureText().on; drawSig()
    status.textContent = ''; discardBtn.hidden = true; drawFiles(); drawQuote(); syncSubject()
  }
  /** Fill in from a saved draft (after Undo, or when a draft is reopened). */
  function load(d) {
    st.id = d.id; st.kind = d.kind; st.quote = d.quote_id; st.files = [...(d.files || [])]
    to.value = d.to_addrs; cc.value = d.cc; bcc.value = d.bcc; subject.value = d.subject
    ccRow.hidden = !d.cc; bccRow.hidden = !d.bcc; showCc.hidden = !!d.cc; showBcc.hidden = !!d.bcc
    setRich(editor, d.html); important = !!d.important; impBtn.setAttribute('aria-pressed', String(important)); withSig = !!d.signature; drawSig()
    discardBtn.hidden = false; status.textContent = 'Draft'; drawFiles(); drawQuote(); syncSubject()
  }
  /** Reply, reply all or forward a particular email in the conversation. */
  async function start(kind, m) {
    if (st.id && hasContent() && st.quote !== (m?.id || null) && !confirm('Start a new email? The one you are writing is kept in Drafts.')) return
    if (st.id) await save()
    const mine = (state.team || []).map((t) => t.email.toLowerCase())
    const from = state.detail?.mail?.from?.toLowerCase()
    const others = (list) => splitAddrs(list).filter((x) => x.toLowerCase() !== from && !mine.includes(x.toLowerCase()) && !x.startsWith('reply+'))
    st.id = null; st.files = []; st.kind = kind; st.quote = m?.id || null
    const base = (m?.subject || defaults.subject || '').replace(/^((re|fwd?):\s*)+/i, '')
    if (kind === 'forward') { to.value = ''; cc.value = ''; subject.value = `Fwd: ${base}` }
    else {
      const replyTo = m?.kind === 'in' ? (m.from_addr || e.email) : (splitAddrs(m?.to_addr)[0] || e.email)
      to.value = replyTo
      cc.value = kind === 'reply_all' && m ? [...new Set([...others(m.to_addr), ...others(m.cc)].filter((x) => x.toLowerCase() !== replyTo.toLowerCase()))].join(', ') : ''
      subject.value = base ? `Re: ${base}` : defaults.subject
    }
    bcc.value = ''
    ccRow.hidden = !cc.value; showCc.hidden = !!cc.value; bccRow.hidden = true; showBcc.hidden = false
    editor.replaceChildren(); status.textContent = ''; discardBtn.hidden = true
    drawFiles(); drawQuote(); syncSubject(); if (quickRow) quickRow.hidden = false
    ;(kind === 'forward' ? to : editor).focus()
  }
  /** When forwarding: what goes below, and its attachments. */
  function drawQuote() {
    const m = st.kind === 'forward' && st.quote ? (state.detail?.messages || []).find((x) => x.id === st.quote) : null
    quoteBox.hidden = !m
    if (!m) return
    const files = (state.detail?.mail?.files || []).filter((f) => f.message_id === m.id)
    const isFirst = state.detail?.messages?.find((x) => x.kind === 'in')?.id === m.id
    const cv = isFirst && state.detail?.enquiry?.has_cv && can('inbox.cv_download') ? state.detail.enquiry.cv_name || 'CV' : null
    fill(quoteBox, h('b', { text: 'Forwarding' }), h('span', { text: ` the ${m.kind === 'in' ? `email from ${m.author || m.from_addr}` : `email to ${m.to_addr}`} of ${full(m.created_at)}, below your message.` }),
      files.length || cv ? h('div', { class: 'fine', text: `Its attachments go with it: ${[...files.map((f) => f.name), cv].filter(Boolean).join(', ')}` }) : null,
      h('button', { class: 'link-btn', type: 'button', onclick: () => { st.kind = e ? 'reply' : 'new'; st.quote = null; subject.value = subject.value.replace(/^Fwd:\s*/i, 'Re: '); to.value = e?.email || ''; drawQuote(); touch() } }, 'Don’t forward'))
  }

  // ---- sending ----
  const sendBtn = h('button', { class: 'btn btn-primary send-btn', type: 'button', onclick: () => send() }, icon('send'), 'Send')
  const laterBtn = h('button', { class: 'btn btn-primary send-more', type: 'button', title: 'Send later', 'aria-label': 'Send later' }, '▾')
  const laterPick = h('input', { type: 'datetime-local', 'aria-label': 'Send at' })
  const laterForm = h('form', { class: 'menu-form', onsubmit: (ev) => { ev.preventDefault(); if (laterPick.value) { closeMenus(); send(new Date(laterPick.value)) } } },
    h('label', { class: 'fine', text: 'Pick a date and time' }), laterPick, h('button', { class: 'btn btn-primary btn-small', type: 'submit' }, 'Schedule'))
  laterForm.addEventListener('click', (ev) => ev.stopPropagation())
  const laterMenu = dropMenu(laterBtn, [h('div', { class: 'menu-head' }, h('b', { text: 'Send later' })),
    ...laterChoices('send').map(([t, d]) => [h('span', { class: 'mi' }, h('span', { text: t }), h('span', { class: 'fine', text: whenShort(d) })), () => send(d)]),
    'hr', laterForm], 'up')

  async function send(at) {
    if (st.sending) return
    if (st.uploading) { toast('Wait for the attachments to finish uploading.', true); return }
    const bad = badAddr(to.value) || badAddr(cc.value) || badAddr(bcc.value)
    if (bad) { toast(`“${bad}” is not a valid email address.`, true); return }
    if (!splitAddrs(to.value).length) { toast('Add at least one recipient in To.', true); to.focus(); return }
    if (!subject.value.trim()) { toast('Add a subject.', true); subject.focus(); return }
    if (!plainOf(editor.innerHTML) && st.kind !== 'forward') { toast('Write something first.', true); editor.focus(); return }
    if (!(await save(true))) return
    st.sending = true; sendBtn.disabled = true; laterBtn.disabled = true
    const id = st.id
    const ref = st.ref
    try {
      const r = await call(`/api/mail/drafts/${id}/send`, { method: 'POST', body: JSON.stringify({ ...fields(), ...(at ? { at: at.toISOString() } : {}) }) })
      st.sending = false
      reset()
      if (r.scheduled) { toast(`Scheduled for ${whenShort(r.scheduled)}. Change or cancel it under Scheduled.`); opts.onSent?.(); loadMailSummary(); return }
      if (r.sent) { sentToast(r); opts.onSent?.(); return }
      // A few seconds to undo, then it goes.
      undoToast(r.undo, async () => {
        try { sentToast(await call(`/api/mail/drafts/${id}/now`, { method: 'POST' })) } catch (x) { toast(x.message, true) }
        if (state.selected === ref || !ref) await Promise.all([refresh(false), state.selected ? loadDetail(state.selected) : null])
      }, async () => {
        try {
          const back = await call(`/api/mail/drafts/${id}/cancel`, { method: 'POST' })
          toast('Not sent. The email is back in the editor.')
          if (opts.inModal || !document.body.contains(el)) composeModal({ e, draft: back.draft })
          else { load(back.draft); editor.focus() }
        } catch (x) { toast(x.message, true) }
      })
      if (opts.inModal) opts.onClose?.()
    } catch (x) {
      st.sending = false
      toast(x.message, true)
    } finally { sendBtn.disabled = false; laterBtn.disabled = false; st.sending = false }
  }

  // ---- layout ----
  // On a reply the subject is already "Re: …", so its row stays out of the way until asked for.
  const subjectRow = h('label', { class: 'addr-row' }, h('span', { text: 'Subject' }), subject)
  const showSubj = h('button', { class: 'link-btn', type: 'button', onclick: () => { subjectRow.hidden = false; showSubj.hidden = true; subject.focus() } }, 'Subject')
  function syncSubject() { const tuck = ['reply', 'reply_all'].includes(st.kind) && !!subject.value.trim(); subjectRow.hidden = tuck; showSubj.hidden = !tuck }
  // Formatting stays folded until someone wants it.
  tools.hidden = true
  const fmtBtn = h('button', { type: 'button', class: 'rt-btn fmt-toggle', title: 'Formatting', 'aria-label': 'Show formatting', 'aria-pressed': 'false', onmousedown: (ev) => ev.preventDefault(),
    onclick: () => { tools.hidden = !tools.hidden; fmtBtn.setAttribute('aria-pressed', String(!tools.hidden)) } }, h('span', { class: 'aa', text: 'Aa' }))
  const fullBtn = h('button', { class: 'icon-btn sm', type: 'button', title: 'Full screen', 'aria-label': 'Write in full screen', onclick: () => toggleFull() }, icon('expand'))
  const head = h('div', { class: 'mc-head' },
    h('span', { class: 'mc-from fine', text: `From ${state.settings?.settings?.senderName || ''} <${state.detail?.mail?.from || state.settings?.settings?.senderEmail || ''}>` }),
    h('span', { class: 'mc-head-acts' }, status, discardBtn, fullBtn))
  const el = h('div', { class: 'mail-composer' },
    head,
    h('label', { class: 'addr-row' }, h('span', { text: 'To' }), to, h('span', { class: 'cc-toggles' }, showCc, showBcc, showSubj)),
    convoRow, ccRow, bccRow,
    subjectRow,
    quickRow,
    h('div', { class: 'rte-wrap' }, h('div', { class: 'rt-bar' }, fmtBtn, tools, h('span', { class: 'rt-right' }, tpl)), linkRow, editor),
    quoteBox,
    fileBox,
    sigBox,
    h('div', { class: 'mc-foot' },
      h('span', { class: 'mc-left' },
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => picker.click(), title: `PDF, Word, Excel, images · up to ${maxMb()} MB each` }, icon('clip'), 'Attach'), picker,
        impBtn),
      h('span', { class: 'send-group' }, sendBtn, laterMenu)),
    h('p', { class: 'fine mc-hint', text: 'Ctrl + Enter sends · drop files here to attach' }))
  syncSubject()
  dropZone(el)
  drawFiles(); drawQuote()

  // Full screen: the same composer moves into a large dialog and back, keeping what is written.
  let fullClose = null
  let spot = null
  const newSpot = () => (spot = h('div', { class: 'mc-spot fine', text: 'Writing in full screen…' }))
  function toggleFull() {
    if (opts.inModal) { el.closest('.modal')?.classList.toggle('full'); return }
    if (fullClose) { fullClose(); return }
    const hidden = el.parentElement?.hidden
    el.replaceWith(newSpot())
    spot.hidden = !!hidden
    const holder = h('div', { class: 'compose-holder' }, el)
    fullClose = openModal(e ? `Email to ${e.name}` : 'Email', holder, true)
    const wrap = holder.closest('.modal-wrap')
    holder.closest('.modal')?.classList.add('compose-modal', 'full')
    // Back into the page when the dialog closes, however it closes.
    const watch = new MutationObserver(() => { if (!wrap.isConnected) { watch.disconnect(); fullClose = null; if (spot?.isConnected) spot.replaceWith(el); spot = null } })
    watch.observe(document.body, { childList: true })
    editor.focus()
  }

  if (opts.draft) { lookup(); if (opts.draft.kind === 'forward') drawQuote() }
  return {
    el, start, load, save, reset, insert,
    /** What to put in the page: the composer, or a placeholder while it is open full screen. */
    mount: () => (fullClose ? newSpot() : el),
    focus: () => { if (st.kind === 'new' && !to.value) to.focus(); else editor.focus() },
    flush: () => { if (st.dirty) save() },
    get ref() { return e?.ref },
    get draftId() { return st.id },
    get dirty() { return st.dirty || hasContent() },
    setConversation: (x) => { e = x },
  }
}

/** Shows formatted text in the editor, keeping only plain formatting (as the server does). */
function setRich(target, html) {
  target.replaceChildren(...richNodes(html))
}
const RICH_TAGS = new Set(['P', 'BR', 'DIV', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'UL', 'OL', 'LI', 'A', 'BLOCKQUOTE', 'H3', 'H4', 'HR', 'SUB', 'SUP'])
/** Safe nodes from stored HTML: known tags only, no attributes except safe link addresses. Nothing runs or loads. */
function richNodes(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html')
  const out = []
  const walk = (node, into) => {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { into.push(document.createTextNode(c.textContent)); continue }
      if (c.nodeType !== 1) continue
      if (!RICH_TAGS.has(c.tagName)) { walk(c, into); continue }
      let el
      if (c.tagName === 'A') {
        const href = (c.getAttribute('href') || '').trim()
        el = /^(https?:|mailto:|tel:)/i.test(href) ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }) : h('span')
      } else el = document.createElement(c.tagName.toLowerCase())
      const kids = []
      walk(c, kids)
      el.append(...kids)
      into.push(el)
    }
  }
  walk(doc.body, out)
  return out
}

function sentToast(r) {
  toast(`${r.delivery === 'logged' ? 'Saved (test mode: no email sent)' : 'Email sent'}${r.followUp ? ` · follow-up set for ${shortDate(r.followUp)}` : ''}`)
  loadMailSummary()
}

/** "Sending in 10 s · Undo": goes when the time is up, unless Undo is pressed. */
function undoToast(seconds, go, undo) {
  document.querySelector('.toast')?.remove()
  let left = seconds
  let done = false
  const text = h('span', { text: `Sending in ${left} s…` })
  const t = h('div', { class: 'toast undo-toast', role: 'status' }, icon('send'), text,
    h('button', { class: 'toast-act', type: 'button', onclick: () => { if (done) return; done = true; clearInterval(tick); t.remove(); undo() } }, 'Undo'))
  document.body.append(t)
  const tick = setInterval(() => {
    left--
    if (left > 0) { text.textContent = `Sending in ${left} s…`; return }
    clearInterval(tick)
    if (done) return
    done = true; t.remove(); go()
  }, 1000)
}

// ---------- the conversation: emails as cards ----------
/** Files of one email, with previews for images and a zip of them all. */
function mailFiles(m, files, ref) {
  if (!files.length) return null
  const isCvForm = state.detail?.enquiry?.form === 'cv'
  const allowed = (f) => !isCvForm || f.direction === 'out' || can('inbox.cv_download')
  return h('div', { class: 'mail-files' },
    ...files.map((f) => {
      const url = `/api/mail/files/${f.id}`
      const img = IMAGE_TYPES.includes(f.type)
      if (!allowed(f)) return h('span', { class: 'att', title: 'You don’t have access to download application files' }, h('span', { class: 'ic', text: (f.name.split('.').pop() || '').toUpperCase().slice(0, 4) }), h('span', { class: 'att-n', text: f.name }))
      return h('span', { class: `att${img ? ' img' : ''}` },
        img ? h('a', { class: 'thumb', href: `${url}?inline=1`, target: '_blank', rel: 'noopener', title: `Open ${f.name}` }, h('img', { src: `${url}?inline=1`, alt: f.name, loading: 'lazy' })) : h('span', { class: 'ic', text: (f.name.split('.').pop() || '').toUpperCase().slice(0, 4) }),
        h('span', { class: 'att-n', text: f.name }), h('span', { class: 'fine', text: fmtSize(f.size) }),
        f.type === 'application/pdf' || img ? h('a', { class: 'link-btn', href: `${url}?inline=1`, target: '_blank', rel: 'noopener', text: 'View' }) : null,
        h('a', { class: 'link-btn', href: url, download: f.name, text: 'Download' }))
    }),
    files.length > 1 ? h('a', { class: 'btn btn-quiet btn-small', href: `/api/mail/zip?ref=${encodeURIComponent(ref)}&message=${m.id}`, download: '' }, icon('download'), `Download all ${files.length} (zip)`) : null)
}

/** An email in the thread: collapsed to one line, or open with who it was to, the text, files and actions. */
function mailCard(m, ctx) {
  const open = ctx.isOpen(m.id)
  const metaOpen = !!ctx.metaOpen?.(m.id)
  const files = (state.detail?.mail?.files || []).filter((f) => f.message_id === m.id)
  const who = m.kind === 'in' ? (m.author || m.from_addr) : m.author || 'Team'
  const addr = m.kind === 'in' ? m.from_addr : state.detail?.mail?.from
  const time = full(m.created_at)
  const body = m.html ? h('div', { class: 'msg-body rich' }, ...richNodes(m.html)) : h('div', { class: 'msg-body', text: m.body })
  const snippet = (m.body || '').replace(/\s+/g, ' ').slice(0, 140)
  const can2 = can('inbox.reply')
  const actions = h('span', { class: 'mail-acts' },
    can2 ? h('button', { class: 'icon-btn sm', type: 'button', title: 'Reply', 'aria-label': 'Reply to this email', onclick: (ev) => { ev.stopPropagation(); state.compose?.('reply', m) } }, icon('reply')) : null,
    dropMenu(h('button', { class: 'icon-btn sm', type: 'button', title: 'More', 'aria-label': 'More actions for this email' }, icon('more')), [
      can2 ? ['Reply', () => state.compose?.('reply', m), { icon: 'reply' }] : null,
      can2 ? ['Reply all', () => state.compose?.('reply_all', m), { icon: 'replyall' }] : null,
      can2 ? ['Forward', () => state.compose?.('forward', m), { icon: 'forward' }] : null,
      ['Copy the text', async () => { try { await navigator.clipboard.writeText(m.body || ''); toast('Text copied') } catch { /* ignore */ } }, { icon: 'file' }],
      ['Mark as unread', () => mailAct([ctx.ref], 'read', false, 'Marked as unread', async () => { location.hash = inboxLink({}) }), { icon: 'mail' }],
      'hr',
      ['Print the conversation', () => printConversation(), { icon: 'print' }],
      ['Download the conversation', () => { location.href = `/api/enquiries/${ctx.ref}/export` }, { icon: 'download' }],
    ]))
  const flags = [
    m.important ? h('span', { class: 'tag tag-pri-high', title: 'Sent as important', text: '! Important' }) : null,
    m.kind === 'out' && m.delivery ? h('span', { class: `delivery delivery-${m.delivery}`, title: m.delivery === 'sent' ? 'Accepted by the mail service for delivery' : m.delivery === 'logged' ? 'Saved here but not emailed: the portal is in test mode' : 'The mail service did not accept this email', text: m.delivery === 'sent' ? '✓ Sent' : m.delivery === 'logged' ? 'Test mode' : 'Not sent' }) : null,
    m.kind === 'out' && m.opened_at ? h('span', { class: 'delivery opened', title: `First opened ${full(m.opened_at)}${m.open_count > 1 ? `, opened ${m.open_count} times` : ''}. Some mail programs open emails automatically or block this, so treat it as a guide.` }, icon('eye'), `Opened ${ago(m.opened_at)}`) : null,
    files.length ? h('span', { class: 'clip', title: `${files.length} attachment${files.length === 1 ? '' : 's'}`, text: `📎 ${files.length}` }) : null,
  ]
  const head = h('div', { class: 'mail-h', role: 'button', tabindex: 0, 'aria-expanded': String(open), onclick: (ev) => { if (!ev.target.closest('.mail-acts, .menu-wrap, a')) ctx.toggle(m.id) },
    onkeydown: (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === ev.currentTarget) { ev.preventDefault(); ctx.toggle(m.id) } } },
    h('span', { class: `avatar xs ${m.kind === 'in' ? 'them' : ''}`, text: initials(who || '?') }),
    h('span', { class: 'mail-who', title: addr || '' }, h('b', { text: who || '' }),
      open ? h('span', { class: 'fine mail-to' }, ` to ${m.kind === 'in' ? 'us' : (m.to_addr || '').split(',')[0]}`, h('button', { class: 'meta-toggle', type: 'button', 'aria-expanded': String(metaOpen), title: 'Show the full email details', 'aria-label': 'Show the full email details', onclick: (ev) => { ev.stopPropagation(); ctx.toggleMeta(m.id) } }, metaOpen ? '▴' : '▾')) : h('span', { class: 'mail-snip', text: snippet })),
    h('span', { class: 'mail-flags' }, ...flags.filter(Boolean)),
    h('span', { class: 'msg-time', title: time, text: ago(m.created_at) === 'now' ? 'now' : new Date(m.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) }),
    open ? actions : null)
  return h('article', { class: `msg mail msg-${m.kind}${open ? ' open' : ''}`, 'data-id': m.id },
    head,
    open && metaOpen ? h('dl', { class: 'mail-meta' },
      h('div', {}, h('dt', { text: 'From' }), h('dd', { text: m.kind === 'in' ? `${m.author || ''} <${m.from_addr || ''}>` : `${m.author || ''} · ${state.detail?.mail?.senderName || ''} <${state.detail?.mail?.from || ''}>` })),
      h('div', {}, h('dt', { text: 'To' }), h('dd', { text: m.kind === 'in' ? (state.detail?.mail?.from || '') : (m.to_addr || '') })),
      m.cc ? h('div', {}, h('dt', { text: 'Cc' }), h('dd', { text: m.cc })) : null,
      m.kind === 'out' && m.bcc ? h('div', {}, h('dt', { text: 'Bcc' }), h('dd', { text: m.bcc })) : null,
      m.subject ? h('div', {}, h('dt', { text: 'Subject' }), h('dd', { text: m.subject })) : null,
      h('div', {}, h('dt', { text: 'Date' }), h('dd', { text: time }))) : null,
    open ? body : null,
    open ? mailFiles(m, files, ctx.ref) : null)
}

/** Highlights a word in the conversation (search within it). */
function highlight(root, q) {
  if (!q) return 0
  const lower = q.toLowerCase()
  let n = 0
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const hits = []
  while (walker.nextNode()) if (walker.currentNode.textContent.toLowerCase().includes(lower) && !walker.currentNode.parentElement.closest('button, .mail-acts')) hits.push(walker.currentNode)
  for (const node of hits) {
    const text = node.textContent
    const frag = document.createDocumentFragment()
    let at = 0
    let i
    while ((i = text.toLowerCase().indexOf(lower, at)) !== -1) {
      frag.append(text.slice(at, i), h('mark', { text: text.slice(i, i + q.length) }))
      at = i + q.length; n++
    }
    frag.append(text.slice(at))
    node.replaceWith(frag)
  }
  return n
}

/** Prints the conversation alone: everything opened, without the menus and side cards. */
function printConversation() {
  const d = state.detail
  if (!d) return
  const box = h('div', { class: 'print-area' },
    h('h1', { text: `${d.enquiry.name} · ${d.enquiry.ref}` }),
    h('p', { class: 'fine', text: [d.enquiry.email, d.enquiry.organisation, `Printed ${full(new Date().toISOString())}`].filter(Boolean).join(' · ') }),
    ...d.messages.filter((m) => m.kind !== 'event').map((m) => h('article', { class: `p-msg p-${m.kind}` },
      h('header', {}, h('b', { text: m.kind === 'note' ? `Internal note · ${m.author}` : m.kind === 'in' ? `${m.author || ''} <${m.from_addr || ''}>` : `${m.author || ''} to ${m.to_addr || ''}${m.cc ? ` · Cc ${m.cc}` : ''}` }), h('span', { text: full(m.created_at) })),
      m.subject ? h('p', { class: 'fine', text: `Subject: ${m.subject}` }) : null,
      m.html ? h('div', {}, ...richNodes(m.html)) : h('div', { class: 'pre', text: m.body }),
      ...(d.mail?.files || []).filter((f) => f.message_id === m.id).map((f) => h('p', { class: 'fine', text: `Attachment: ${f.name}` })))))
  document.body.append(box)
  document.body.classList.add('print-thread')
  const done = () => { box.remove(); document.body.classList.remove('print-thread'); removeEventListener('afterprint', done) }
  addEventListener('afterprint', done)
  window.print()
  setTimeout(() => { if (document.body.classList.contains('print-thread') && !matchMedia('print').matches) done() }, 1500)
}

/** Star, folders, snooze, labels and the rest, above the conversation. */
function mailToolbar(e, reload) {
  const refs = [e.ref]
  const edit = can('inbox.edit')
  const after = async () => { await refresh(false); await loadDetail(e.ref) }
  const folder = e.mail_folder || 'inbox'
  // Snooze and labels open their own small menus; their buttons stay out of sight and the More menu opens them.
  const snoozeBtn = h('button', { class: 'menu-anchor', type: 'button', tabindex: '-1', 'aria-label': 'Snooze' })
  const labelBtn = h('button', { class: 'menu-anchor', type: 'button', tabindex: '-1', 'aria-label': 'Labels' })
  const bar = h('div', { class: 'mail-bar', role: 'toolbar', 'aria-label': 'Conversation' },
    edit ? (folder === 'inbox'
      ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', title: 'Move out of the Inbox. It comes back when they reply.', onclick: () => mailAct(refs, 'folder', 'archive', 'Archived. It comes back to the Inbox when they reply.', after) }, icon('archive'), 'Archive')
      : h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => mailAct(refs, 'folder', 'inbox', 'Moved to the Inbox', after) }, icon('inbox'), 'Back to Inbox')) : null,
    edit ? snoozeMenu(refs, snoozeBtn, after) : null,
    edit ? labelMenu(refs, state.detail?.mail?.labels || [], labelBtn, after) : null,
    dropMenu(h('button', { class: 'icon-btn sm', type: 'button', title: 'More', 'aria-label': 'More conversation actions' }, icon('more')), [
      [e.starred ? 'Remove the star' : 'Star', () => mailAct(refs, 'star', !e.starred, e.starred ? 'Star removed' : 'Starred', after), { icon: 'star' }],
      ['Mark as unread', () => mailAct(refs, 'read', false, 'Marked as unread', async () => { await refresh(false); location.hash = inboxLink({}) }), { icon: 'mail' }],
      edit ? ['Snooze…', () => snoozeBtn.click(), { icon: 'clock' }] : null,
      edit ? ['Labels…', () => labelBtn.click(), { icon: 'tag' }] : null,
      edit && folder !== 'spam' ? ['Report spam', () => mailAct(refs, 'folder', 'spam', 'Moved to Spam', after), { icon: 'spam' }] : null,
      edit && folder === 'spam' ? ['Not spam: back to the Inbox', () => mailAct(refs, 'folder', 'inbox', 'Moved to the Inbox', after), { icon: 'inbox' }] : null,
      edit && folder !== 'trash' ? ['Move to Trash', () => mailAct(refs, 'folder', 'trash', 'Moved to Trash', after), { icon: 'trash' }] : null,
      edit && folder === 'trash' ? ['Restore to the Inbox', () => mailAct(refs, 'folder', 'inbox', 'Restored', after), { icon: 'inbox' }] : null,
      edit && e.snoozed_until ? ['Remove the snooze', () => mailAct(refs, 'snooze', '', 'Snooze removed', after), { icon: 'clock' }] : null,
      'hr',
      ['Keyboard shortcuts', () => shortcutsHelp(), { icon: 'help' }],
      ['Print', () => printConversation(), { icon: 'print' }],
      ['Download the conversation', () => { location.href = `/api/enquiries/${e.ref}/export` }, { icon: 'download' }],
      can('inbox.note') ? ['Download with internal notes', () => { location.href = `/api/enquiries/${e.ref}/export?notes=1` }, { icon: 'download' }] : null,
      (state.detail?.mail?.files || []).length ? ['Download all attachments (zip)', () => { location.href = `/api/mail/zip?ref=${encodeURIComponent(e.ref)}` }, { icon: 'clip' }] : null,
      folder === 'trash' && can('settings.manage') ? 'hr' : null,
      folder === 'trash' && can('settings.manage') ? ['Delete for good…', () => {
        if (!confirm(`Delete ${e.ref} for good? Its emails, notes, files and history are removed and cannot be brought back.`)) return
        mailAct(refs, 'delete', true, 'Deleted for good', async () => { await refresh(false); location.hash = inboxLink({}) })
      }, { icon: 'trash', danger: true }] : null,
    ]))
  return bar
}

/** The inbox keyboard shortcuts, for anyone who wants them. */
function shortcutsHelp() {
  const keys = [['J or ↓', 'Next conversation'], ['K or ↑', 'Previous conversation'], ['R', 'Reply'], ['E', 'Archive (or back to the Inbox)'], ['S', 'Star or unstar'], ['X', 'Select for a bulk action'], ['Esc', 'Back to the list'], ['Ctrl + Enter', 'Send the email you are writing']]
  openModal('Keyboard shortcuts', h('dl', { class: 'keys-list' }, ...keys.flatMap(([k, t]) => [h('dt', {}, ...k.split(' or ').flatMap((x, i) => [i ? ' or ' : null, h('kbd', { text: x })]).filter(Boolean)), h('dd', { text: t })])))
}

/** Where it is filed: folder, snooze, labels (removable). */
function mailStatus(e) {
  const labels = (state.detail?.mail?.labels || []).map(labelById).filter(Boolean)
  const bits = [
    e.mail_folder ? h('span', { class: `tag tag-folder f-${e.mail_folder}`, text: `In ${BOX_NAME[e.mail_folder]}` }) : null,
    e.snoozed_until ? h('span', { class: 'tag tag-due', title: full(e.snoozed_until) }, icon('clock'), `Snoozed until ${whenShort(e.snoozed_until)}`) : null,
    ...labels.map((l) => labelChip(l, can('inbox.edit') ? () => mailAct([e.ref], 'label', { id: l.id, on: false }, `Removed “${l.name}”`, async () => { await refresh(false); await loadDetail(e.ref) }) : null)),
  ].filter(Boolean)
  return bits.length ? h('div', { class: 'meta mail-status' }, ...bits) : null
}

/** All the files in this conversation, with the CV and application documents. */
function filesCard(e) {
  const files = (state.detail?.mail?.files || []).filter((f) => f.direction !== 'fwd')
  if (!files.length) return null
  const isCv = e.form === 'cv'
  const allowed = (f) => !isCv || f.direction === 'out' || can('inbox.cv_download')
  return h('section', { class: 'card files-card' },
    h('div', { class: 'card-h' }, h('h3', { text: `Attachments (${files.length})` }),
      files.some(allowed) ? h('a', { class: 'link-btn', href: `/api/mail/zip?ref=${encodeURIComponent(e.ref)}`, download: '', text: 'Download all' }) : null),
    h('div', { class: 'card-b stack-sm' }, ...files.map((f) => allowed(f)
      ? h('a', { class: 'file', href: `/api/mail/files/${f.id}`, download: f.name },
        h('span', { class: 'ic', text: (f.name.split('.').pop() || '').toUpperCase().slice(0, 4) }),
        h('span', {}, h('b', { text: f.name }), h('span', { text: `${f.direction === 'in' ? 'Received' : 'Sent'} · ${fmtSize(f.size)} · Download` })))
      : h('p', { class: 'fine', text: `${f.name} (no access to application files)` }))))
}

// =====================================================================
// Client portal (the team's side): access per company, and sharing candidates
// =====================================================================

/**
 * "Open as" (admins): opens an employer's or job seeker's portal as them, in this tab, to see what they
 * see and act for them. The portal shows a banner with the way back; the log names you on all of it.
 */
async function openAs(account) {
  const side = account.kind === 'applicant' ? 'job seeker' : 'employer'
  if (!confirm(`Open ${account.name || account.email}'s ${side} portal as them?

What you do there is done for them and logged with your name. It lasts 2 hours, or until you go back to the team portal.`)) return
  try {
    const r = await call(`/api/clients/open-as/${account.id}`, { method: 'POST', body: '{}' })
    location.assign(`/?as=${r.side}`)
  } catch (x) { toast(x.message, true) }
}
const openAsBtn = (account, cls = 'link-btn') => state.user?.role === 'admin' && account.status !== 'disabled' && account.status !== 'paused'
  ? h('button', { class: cls, type: 'button', title: 'See their portal exactly as they do, and act for them', onclick: () => openAs(account) }, 'Open as them') : null

/** Company page: who at this company can use the client portal, and their vacancies. */
function clientPortalPanel(companyId, company) {
  const box = h('section', { class: 'panel client-portal' }, h('div', { class: 'panel-h' }, h('h3', { text: 'Client portal' })), h('p', { class: 'muted pad', text: 'Loading…' }))
  const draw = async () => {
    let d
    try { d = await call(`/api/clients/company/${companyId}`) } catch (x) { box.remove(); return }
    const manage = d.canManage
    const name = h('input', { type: 'text', maxlength: 120, placeholder: 'e.g. Jane Wanjiku' })
    const email = h('input', { type: 'email', maxlength: 254, placeholder: 'name@company.com' })
    const role = h('input', { type: 'text', maxlength: 80, placeholder: 'Optional' })
    const invite = h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Invite' })
    invite.addEventListener('click', async () => {
      invite.disabled = true
      try {
        await call(`/api/clients/company/${companyId}/users`, { method: 'POST', body: JSON.stringify({ name: name.value, email: email.value, jobTitle: role.value }) })
        toast(`Invitation sent to ${email.value.trim()}`); draw()
      } catch (x) { toast(x.message, true); invite.disabled = false }
    })
    const userRow = (u) => h('li', { class: 'cp-user' },
      h('span', { class: 'avatar sm', text: initials(u.name || u.email) }),
      h('span', { class: 't' }, h('b', { text: u.name || u.email }), h('span', { text: [u.job_title, u.email, u.status === 'disabled' ? 'paused' : u.last_seen_at ? `last signed in ${ago(u.last_seen_at)}` : 'not signed in yet'].filter(Boolean).join(' · ') })),
      manage || state.user?.role === 'admin' ? h('span', { class: 'r cp-acts' },
        openAsBtn({ ...u, kind: 'client' }),
        manage ? h('button', { class: 'link-btn', type: 'button', text: u.client_role === 'viewer' ? 'Viewer · make manager' : 'Manager · make viewer', title: 'Managers can move candidates, propose interviews, post vacancies and invite colleagues. Viewers only look.', onclick: async () => {
          try { await call(`/api/clients/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ role: u.client_role === 'viewer' ? 'manager' : 'viewer' }) }); draw() } catch (x) { toast(x.message, true) }
        } }) : null,
        manage ? h('button', { class: 'link-btn', type: 'button', text: u.status === 'disabled' ? 'Restore' : 'Pause', onclick: async () => {
          try { await call(`/api/clients/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ status: u.status === 'disabled' ? 'active' : 'disabled' }) }); draw() } catch (x) { toast(x.message, true) }
        } }) : null,
        manage ? h('button', { class: 'link-btn danger', type: 'button', text: 'Remove', onclick: async () => {
          if (!confirm(`Remove ${u.name || u.email}'s access to the client portal?`)) return
          try { await call(`/api/clients/users/${u.id}`, { method: 'DELETE' }); toast('Access removed'); draw() } catch (x) { toast(x.message, true) }
        } }) : null) : null)
    const cpField = (lbl, input) => h('label', { class: 'cp-field' }, h('span', { text: lbl }), input)
    fill(box,
      h('div', { class: 'panel-h' }, h('h3', { text: 'Client portal' }),
        // Admins open the company's portal as one of its managers (see openAs); others get the sign-in page.
        (() => {
          const lead = state.user?.role === 'admin' ? d.users.find((u) => u.status === 'active' && u.client_role !== 'viewer') || d.users.find((u) => u.status === 'active') : null
          return lead ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', title: `Open ${company.name}'s portal as ${lead.name || lead.email}`, onclick: () => openAs({ ...lead, kind: 'client' }) }, 'Open their portal')
            : h('a', { class: 'btn btn-quiet btn-small', href: d.portal, target: '_blank', rel: 'noopener' }, 'Open the portal', h('span', { 'aria-hidden': 'true', text: ' ↗' }))
        })()),
      h('div', { class: 'pad cp-body' },
        h('p', { class: 'fine cp-intro', text: `People at ${company.name} sign in to follow their vacancies, move candidates through their own pipeline, rate them, propose interview times and post new vacancies (which wait for your review before they go live).` }),
        planSection(companyId, company, d, draw),
        h('div', { class: 'cp-sect' },
          h('h4', { text: 'What they see of the applicants' }),
          h('div', { class: 'cp-access' }, ...[
            ['shortlist', 'Only the candidates we share', 'Our team picks who they see, and whether the CV goes with it. Contact details stay with us.'],
            ['full', 'Every applicant', 'All applicants to their vacancies, with names, email, phone and CVs. Only choose this when the client is the data controller for these applications (for example, under your agreement with them).'],
          ].map(([key, title, note]) => h('label', { class: `cp-choice${d.access === key ? ' on' : ''}` },
            h('input', { type: 'radio', name: `cp-access-${companyId}`, value: key, checked: d.access === key, disabled: !manage, onchange: async () => {
              if (key === 'full' && !confirm(`Give ${company.name} every applicant to their vacancies, with contact details and CVs?`)) { draw(); return }
              try { await call(`/api/clients/company/${companyId}`, { method: 'PATCH', body: JSON.stringify({ access: key }) }); toast('Access changed'); draw() } catch (x) { toast(x.message, true); draw() }
            } }),
            h('span', {}, h('b', { text: title }), h('span', { class: 'fine', text: note })))))),
        // Their portal's own settings (logo, details, hiring inbox, reports, pages) live in one place: Settings → Portals.
        state.user?.role === 'admin' ? h('div', { class: 'cp-sect' }, h('h4', { text: 'Their portal settings' }),
          h('p', { class: 'fine', text: 'Logo, company details, hiring inbox, report emails, the pages in their portal and their people’s email choices.' }),
          h('div', {}, h('a', { class: 'btn btn-quiet btn-small', href: '#/settings/portals/employer', onclick: () => { state.portalCo = Number(companyId) } }, icon('gear'), 'Open their portal settings'))) : null,
        h('div', { class: 'cp-sect' },
          h('h4', { text: `Who has access${d.users.length ? ` (${d.users.length})` : ''}` }),
          d.users.length ? h('ul', { class: 'todo' }, ...d.users.map(userRow)) : h('p', { class: 'cp-empty', text: manage ? 'No one has access yet. Invite someone below.' : 'No one has access yet.' })),
        manage ? h('div', { class: 'cp-sect' },
          h('h4', { text: 'Invite someone' }),
          h('div', { class: 'cp-invite' }, cpField('Full name', name), cpField('Email', email), cpField('Job title', role), invite),
          h('p', { class: 'fine', text: 'They get an email with a link to sign in.' })) : null,
        h('div', { class: 'cp-sect' },
          h('h4', { text: 'Vacancies for this client' }),
          d.jobs.length ? h('ul', { class: 'cp-jobs' }, ...d.jobs.map((j) => h('li', {}, h('a', { href: `#/jobs/${j.id}`, text: `${j.title}${j.ref ? ` (${j.ref})` : ''}` }), h('span', { class: 'fine', text: `${JOB_STATUS[j.status] || j.status} · ${j.shared} shared` }))))
            : h('p', { class: 'cp-empty', text: 'None yet. To link one, choose this company as the client when publishing a vacancy (Publish step → Client company).' }))))
  }
  draw()
  return box
}

/** Settings → Portals → Employer settings → Pages in their portal (admins): the defaults, or this company's own choice. */
function companyPagesSection(companyId, company) {
  const sect = h('div', { class: 'cp-sect' }, h('h4', { text: 'Pages in their portal' }), h('p', { class: 'fine', text: 'Loading…' }))
  ;(async () => {
    let d
    try { d = await call('/api/clients/portal-pages') } catch { sect.remove(); return }
    const own = d.companies.find((c) => c.id === Number(companyId))
    let custom = !!own
    const draft = own ? { hidden: [...own.hidden], labels: { ...own.labels } } : structuredClone(d.portalPages.client)
    const save = h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Save pages' })
    const editor = h('div', { hidden: !custom }, portalPageEditor(d.catalogue.client, draft), h('div', { class: 'chips-row' }, save))
    save.addEventListener('click', async () => {
      save.disabled = true
      try { await call(`/api/clients/company/${companyId}/pages`, { method: 'PUT', body: JSON.stringify({ pages: draft }) }); toast(`${company.name}'s portal pages saved`) } catch (x) { toast(x.message, true) }
      save.disabled = false
    })
    const pick = (value, title, note) => h('label', { class: `cp-choice${custom === value ? ' on' : ''}` },
      h('input', { type: 'radio', name: `cp-pages-${companyId}`, checked: custom === value, onchange: async () => {
        custom = value
        sect.querySelectorAll('.cp-choice').forEach((el, i) => el.classList.toggle('on', (i === 1) === value))
        editor.hidden = !value
        if (!value && own) {
          try { await call(`/api/clients/company/${companyId}/pages`, { method: 'PUT', body: JSON.stringify({ pages: null }) }); toast('Back to the default pages') } catch (x) { toast(x.message, true) }
        }
      } }),
      h('span', {}, h('b', { text: title }), h('span', { class: 'fine', text: note })))
    sect.replaceChildren(h('h4', { text: 'Pages in their portal' }),
      h('div', { class: 'cp-access' },
        pick(false, 'The default pages', 'As set in Settings → Portals → Portal pages, for every employer.'),
        pick(true, `Pages just for ${company.name}`, 'Switch pages off or rename them for this company only.')),
      editor)
  })()
  return sect
}

/** Company page → Client portal: the subscription. Admins change it; others see it. */
function planSection(companyId, company, d, redraw) {
  const p = d.plan
  const eff = p.effective
  const head = h('h4', {}, 'Plan ', h('span', { class: `tag ${eff.expired ? '' : 'tag-ok'}`, text: eff.expired ? `${eff.name} ended · ${d.plans[0]?.name} for now` : eff.name }))
  const tools = h('ul', { class: 'cp-tools' }, ...Object.entries(d.featureNames).map(([k, l]) => h('li', { class: eff.features[k] ? 'on' : 'off', text: `${eff.features[k] ? '✓' : '–'} ${l}` })))
  const summary = h('p', { class: 'fine', text: `${p.until ? `${eff.expired ? 'Ended' : 'Paid until'} ${p.until}. ` : 'No end date. '}Up to ${eff.seats} ${eff.seats === 1 ? 'person' : 'people'}.${p.note ? ` Note: ${p.note}` : ''}` })
  if (!d.canPlan) return h('div', { class: 'cp-sect' }, head, summary, tools)
  const plan = h('select', {}, ...d.plans.map((x) => h('option', { value: x.key, selected: x.key === p.key, text: `${x.name}${x.price ? ` (${x.price})` : ''}` })))
  const until = h('input', { type: 'date', value: p.until || '' })
  const seats = h('input', { type: 'number', min: 1, max: 999, value: p.seats || '', placeholder: 'Plan default' })
  const note = h('input', { type: 'text', maxlength: 500, value: p.note || '', placeholder: 'e.g. invoice INV-104, paid by M-Pesa' })
  const over = { ...p.features }
  const switches = h('div', { class: 'cp-switches' }, ...Object.entries(d.featureNames).map(([k, l]) => {
    const sel = h('select', { 'aria-label': l, onchange: (e) => { if (e.target.value === '') delete over[k]; else over[k] = e.target.value === 'on' } },
      h('option', { value: '', text: 'As the plan', selected: over[k] === undefined }), h('option', { value: 'on', text: 'On', selected: over[k] === true }), h('option', { value: 'off', text: 'Off', selected: over[k] === false }))
    return h('label', { class: 'cp-switch' }, h('span', { text: l }), sel)
  }))
  const save = h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Save plan' })
  save.addEventListener('click', async () => {
    save.disabled = true
    try {
      await call(`/api/clients/company/${companyId}`, { method: 'PATCH', body: JSON.stringify({ plan: plan.value, until: until.value, seats: seats.value, note: note.value, features: over }) })
      toast(`${company.name}: plan saved`); redraw()
    } catch (x) { toast(x.message, true); save.disabled = false }
  })
  const field = (lbl, input) => h('label', { class: 'cp-field' }, h('span', { text: lbl }), input)
  return h('div', { class: 'cp-sect' }, head, summary, tools,
    h('details', { class: 'cp-plan' }, h('summary', { text: 'Change the plan' }),
      h('div', { class: 'cp-plan-grid' }, field('Plan', plan), field('Paid until', until), field('People', seats), field('Payment note', note)),
      h('p', { class: 'fine', text: 'Single tools for this company only (they override the plan while it’s paid):' }), switches,
      h('div', { class: 'chips-row' }, save, h('a', { class: 'link-btn', href: '#/plans', text: 'Edit the plans' }))))
}

/** Application: share it with the vacancy's client, with or without the CV, and see their feedback. */
function clientCard(e) {
  const box = h('div')
  const draw = async () => {
    let d
    try { d = await call(`/api/clients/application/${e.ref}`) } catch { return }
    if (!d.client) { fill(box); return }
    const set = async (share, cv) => {
      try {
        await call(`/api/clients/application/${e.ref}`, { method: 'PUT', body: JSON.stringify({ share, cv }) })
        toast(share ? `Shared with ${d.client.name}` : 'No longer shared'); draw()
      } catch (x) { toast(x.message, true) }
    }
    fill(box, h('section', { class: 'card client-card' },
      h('div', { class: 'card-h' }, h('h3', { text: `Client: ${d.client.name}` }), h('a', { class: 'link-btn', href: `#/companies/${d.client.id}`, text: 'Company' })),
      h('div', { class: 'card-b stack-sm' },
        d.shared
          ? h('p', { class: 'fine', text: `Shared in the client portal${d.cv ? ' with the CV' : ' without the CV'}${d.sharedBy ? ` by ${d.sharedBy}` : ''}, ${agoLong(d.sharedAt)}.` })
          : h('p', { class: 'fine', text: d.client.users ? `Not shared. ${d.client.users} ${d.client.users === 1 ? 'person' : 'people'} at ${d.client.name} can see candidates you share.` : `Not shared. No one at ${d.client.name} has portal access yet (add them on the company page).` }),
        d.canShare ? h('div', { class: 'chips-row' },
          d.shared
            ? [d.canShareCv && d.hasCv ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', text: d.cv ? 'Hide the CV' : 'Share the CV too', onclick: () => set(true, !d.cv) }) : null,
              h('button', { class: 'btn btn-quiet btn-small', type: 'button', text: 'Stop sharing', onclick: () => set(false, false) })]
            : [h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Share with client', onclick: () => set(true, false) }),
              d.canShareCv && d.hasCv ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', text: 'Share with the CV', onclick: () => set(true, true) }) : null]) : null,
        d.shared ? h('p', { class: 'fine', text: 'They see the name, location, experience, education, skills and summary: never your notes or scores, nor contact details unless the CV is shared or the company has full access.' }) : null,
        d.clientStage ? h('p', { class: 'fine' }, 'In their pipeline: ', h('b', { text: d.clientStage })) : null,
        d.feedback.length ? h('ul', { class: 'client-fb' }, ...d.feedback.map((f) => h('li', {},
          h('span', { class: `tag fb-${f.decision}`, text: f.label }), h('span', { class: 'fine', text: ` ${f.author} · ${agoLong(f.created_at)}` }), f.note ? h('div', { class: 'fb-note', text: f.note }) : null))) : null)))
  }
  draw()
  return box
}

// ---------- System (Admin): what changed, what is being worked on, and maintenance ----------
const SYS_STATUS = [['planned', 'Planned'], ['in-progress', 'In progress'], ['testing', 'Testing'], ['done', 'Done']]
async function renderSystem() {
  const box = document.getElementById('content')
  if (state.user?.role !== 'admin') { fill(box, emptyCard('You don’t have access to System: it is for admins only.')); return }
  let d
  try { d = await call('/api/system') } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'system') return
  const again = () => renderSystem()
  const downList = d.modules.filter((m) => d.down[m.key])
  const banner = downList.length ? h('div', { class: 'sys-banner', role: 'status' }, icon('alert'),
    h('span', {}, h('b', { text: 'Down for maintenance now: ' }), downList.map((m) => m.label).join(', '), '. Admins can still use everything, to check the update.')) : null

  // ----- Maintenance -----
  const takeDown = (m) => {
    const msg = h('textarea', { rows: 3, maxlength: 400, text: m.message || 'We’re making some improvements. Please come back shortly.' })
    const until = h('input', { type: 'datetime-local' })
    const go = h('button', { class: 'btn btn-primary', type: 'button', text: `Take down ${m.label.toLowerCase()}` })
    const close = openModal(`Take down: ${m.label}`, h('div', { class: 'stack' },
      h('p', { class: 'muted', text: m.desc }),
      h('label', { class: 'field' }, 'Message people see', msg, h('span', { class: 'hint', text: 'Shown on the page and to anyone who tries to use it.' })),
      h('label', { class: 'field' }, 'Back by (optional)', until, h('span', { class: 'hint', text: 'It comes back by itself at this time. Leave empty to bring it back yourself.' })),
      m.key === 'all' || m.key === 'team' ? h('p', { class: 'sys-warn', text: 'Everyone except admins is stopped at once. Unsaved work on their pages can be lost, so warn the team first.' }) : null,
      h('div', { class: 'btn-row' }, go, h('button', { class: 'btn btn-quiet', type: 'button', text: 'Cancel', onclick: () => close() }))))
    go.addEventListener('click', () => act(async () => {
      await call('/api/system/maintenance', { method: 'PUT', checked: true, body: JSON.stringify({ module: m.key, on: true, message: msg.value, until: until.value ? new Date(until.value).toISOString() : '' }) })
      close()
    }, `${m.label} is down for maintenance`, again))
  }
  const bringBack = (m) => act(() => call('/api/system/maintenance', { method: 'PUT', body: JSON.stringify({ module: m.key, on: false, message: m.message }) }), `${m.label} is back online`, again)
  const maint = () => h('div', { class: 'stack' },
    h('p', { class: 'muted', text: 'Switch off a part of the system while it is being updated. People see your message instead; admins can still get in to check the update. Payments already sent are always recorded.' }),
    h('div', { class: 'sys-mods' }, ...d.modules.map((m) => {
      const down = d.down[m.key]
      const viaAll = !down && d.down.all && m.key !== 'all'
      return h('article', { class: `sys-mod${down ? ' down' : ''}${m.key === 'all' ? ' all' : ''}` },
        h('div', { class: 'sys-mod-t' },
          h('b', { text: m.label }),
          h('span', { class: `sys-pill ${down ? 'down' : viaAll ? 'via' : 'up'}`, text: down ? 'Down' : viaAll ? 'Down (everything)' : 'Online' })),
        h('p', { class: 'fine', text: m.desc }),
        down ? h('p', { class: 'sys-msg' }, h('span', { text: `“${down.message}”` }), h('small', { text: `${down.until ? `Back by ${new Date(down.until).toLocaleString()}` : 'Until switched back on'} · ${m.by || ''}` })) : null,
        h('div', { class: 'btn-row' }, down
          ? h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Bring back online', onclick: () => bringBack(m) })
          : h('button', { class: `btn ${m.key === 'all' ? 'btn-danger' : 'btn-quiet'} btn-small`, type: 'button', text: m.key === 'all' ? 'Take everything down…' : 'Take down…', onclick: () => takeDown(m) })))
    })))

  // ----- Changes -----
  let ongoing = d.ongoing.map((x) => ({ ...x }))
  const saveOngoing = (msg) => act(async () => { ongoing = (await call('/api/system/changes', { method: 'PUT', checked: true, body: JSON.stringify({ ongoing }) })).ongoing; d.ongoing = ongoing }, msg, again)
  const editChange = (c) => {
    const x = c || { title: '', area: '', status: 'in-progress', note: '', due: '' }
    const title = h('input', { value: x.title, maxlength: 160, required: true, placeholder: 'e.g. Pay invoices by M-Pesa' })
    const area = h('input', { value: x.area, maxlength: 60, placeholder: 'e.g. Payments, Website, Employer portal' })
    const status = h('select', {}, ...SYS_STATUS.map(([k, l]) => h('option', { value: k, text: l, selected: x.status === k })))
    const due = h('input', { type: 'date', value: x.due || '' })
    const note = h('textarea', { rows: 3, maxlength: 1000, text: x.note || '' })
    const close = openModal(c ? 'Edit change' : 'Add a change', h('div', { class: 'stack' },
      h('label', { class: 'field' }, 'What is changing', title),
      h('div', { class: 'grid-2' }, h('label', { class: 'field' }, 'Part of the system', area), h('label', { class: 'field' }, 'Status', status)),
      h('label', { class: 'field' }, 'Expected (optional)', due),
      h('label', { class: 'field' }, 'Notes', note),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', type: 'button', text: 'Save', onclick: () => {
          if (!title.value.trim()) { title.focus(); return }
          const next = { ...x, title: title.value.trim(), area: area.value.trim(), status: status.value, due: due.value, note: note.value.trim(), by: x.by || state.user.name, at: new Date().toISOString() }
          ongoing = c ? ongoing.map((y) => (y === c ? next : y)) : [next, ...ongoing]
          close(); saveOngoing(c ? 'Change updated' : 'Change added')
        } }),
        c ? h('button', { class: 'btn btn-quiet danger', type: 'button', text: 'Remove', onclick: () => { ongoing = ongoing.filter((y) => y !== c); close(); saveOngoing('Change removed') } }) : null,
        h('button', { class: 'btn btn-quiet', type: 'button', text: 'Cancel', onclick: () => close() }))))
  }
  const work = () => h('div', { class: 'stack' },
    h('div', { class: 'row-between' }, h('p', { class: 'muted', text: 'What is being built or fixed, so the team knows what to expect. Move a change along as it goes.' }),
      h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => editChange(null) }, icon('plus'), 'Add a change')),
    h('div', { class: 'sys-lanes' }, ...SYS_STATUS.map(([k, l]) => {
      const list = ongoing.filter((x) => x.status === k)
      return h('section', { class: `sys-lane st-${k}` },
        h('div', { class: 'sys-lane-h' }, h('b', { text: l }), h('span', { class: 'c', text: list.length })),
        ...list.map((c) => h('button', { class: 'sys-card', type: 'button', onclick: () => editChange(c) },
          c.area ? h('span', { class: 'area', text: c.area }) : null,
          h('b', { text: c.title }),
          c.note ? h('span', { class: 'fine', text: c.note }) : null,
          h('span', { class: 'fine sys-card-f', text: [c.due ? `Expected ${c.due}` : '', c.by].filter(Boolean).join(' · ') }))),
        list.length ? null : h('p', { class: 'fine sys-empty', text: 'Nothing here' }))
    })))
  const recent = () => h('div', { class: 'stack' },
    h('div', { class: 'row-between' }, h('p', { class: 'muted', text: 'Changes made in the portal: settings, security, the website, connections and users.' }),
      can('activity.view') ? h('a', { class: 'btn btn-quiet btn-small', href: '#/activity', text: 'Full activity log' }) : null),
    d.recent.length ? h('ol', { class: 'sys-time' }, ...d.recent.map((a) => h('li', {},
      h('span', { class: `sys-dot c-${a.category}` }),
      h('div', {}, h('b', { text: a.summary }), h('span', { class: 'fine', text: `${a.actor} · ${agoLong(a.created_at)} · ${a.category}` }))))) : emptyCard('No changes yet.'))
  const released = () => h('div', { class: 'stack' },
    h('p', { class: 'muted', text: 'Every update to the portal and the website, newest first. “Ready, not yet released” is finished and waiting for the next release.' }),
    ...d.releases.map((r, i) => h('details', { class: 'sys-rel', open: i < 2 ? true : null },
      h('summary', {}, h('b', { text: r.version === 'Unreleased' ? 'Ready, not yet released' : `Version ${r.version}` }), r.date ? h('span', { class: 'fine', text: r.date }) : null,
        h('span', { class: 'c', text: r.sections.reduce((n, s) => n + s.items.length, 0) })),
      ...r.sections.map((s) => h('div', { class: 'sys-rel-s' }, h('span', { class: `sys-kind k-${s.kind.toLowerCase()}`, text: s.kind }),
        h('ul', {}, ...s.items.map((t) => { const m = t.match(/^\*\*(.+?)\*\*:?\s*(.*)$/); return h('li', {}, m ? [h('b', { text: m[1].replace(/:$/, '') }), m[2] ? ` ${m[2].replace(/\*\*/g, '').replace(/\*/g, '')}` : ''] : t.replace(/\*\*/g, '').replace(/\*/g, '')) })))))))

  // ----- Check before changes: require the confirmation box, portal by portal -----
  const CONFIRM_SIDES = [['team', 'Team portal', 'Everyone on the team, admins included.'], ['employer', 'Employer portal', 'Employers’ managers and viewers.'], ['applicant', 'Job seeker portal', 'Job seekers in their account.']]
  const CONFIRM_LEVELS = [['choice', 'Each person chooses', 'The box asks before important actions; each person can change that, or switch it off.'],
    ['important', 'Always before important actions', 'Sending, deleting, publishing, approving, moving, payments and access. Nobody can switch it off.'],
    ['all', 'Before every change', 'Every save, too, naming what is being changed. Nobody can switch it off.']]
  const confirmTab = () => {
    const pol = { ...(d.confirm || {}) }
    const save = (k, v) => act(async () => { d.confirm = (await call('/api/system/confirm', { method: 'PUT', checked: true, body: JSON.stringify({ [k]: v }) })).confirm }, 'Saved. It applies the next time each page opens.', again)
    return h('div', { class: 'stack' },
      h('p', { class: 'muted', text: 'Before a change is made, a short box says what is about to happen, and what is being changed, with Continue and Cancel. Require it here so nobody changes anything without seeing what it does. Every change is still recorded in the activity log, with who made it.' }),
      ...CONFIRM_SIDES.map(([k, label, who]) => h('section', { class: 'card sys-conf' },
        h('div', { class: 'sys-conf-h' }, h('b', { text: label }), h('span', { class: 'fine', text: who })),
        h('div', { class: 'sys-conf-opts', role: 'radiogroup', 'aria-label': `${label}: when to ask` }, ...CONFIRM_LEVELS.map(([v, t, sub]) => h('button', {
          type: 'button', role: 'radio', 'aria-checked': String((pol[k] || 'choice') === v), class: `sys-conf-opt${(pol[k] || 'choice') === v ? ' on' : ''}`,
          onclick: () => { if ((pol[k] || 'choice') !== v) save(k, v) },
        }, h('span', { class: 'sys-radio' }), h('span', {}, h('b', { text: t }), h('small', { text: sub }))))))))
  }

  fill(box, h('div', { class: 'stack' },
    pageHead('System', 'What has changed, what is being worked on, and taking parts down for an update.'),
    banner,
    subTabs('system', [
      ['maintenance', 'Maintenance', maint, downList.length || ''],
      ['confirm', 'Check before changes', confirmTab],
      ['work', 'In progress', work, ongoing.filter((x) => x.status !== 'done').length || ''],
      ['recent', 'Recent changes', recent],
      ['released', 'Released', released],
    ])))
}

// ---------- Billing (Admin): invoices to employers, payments, and the payment connection ----------
const billMoney = (n, cur = 'KES') => `${cur} ${Math.round(Number(n) || 0).toLocaleString()}`
const INV_STATUS = { draft: ['Draft', 'muted'], open: ['Waiting for payment', 'warn'], paid: ['Paid', 'ok'], void: ['Cancelled', 'muted'], refunded: ['Refunded', 'muted'] }
const invTag = (i) => i.overdue ? h('span', { class: 'bill-tag bad', text: 'Overdue' }) : h('span', { class: `bill-tag ${INV_STATUS[i.status]?.[1] || ''}`, text: INV_STATUS[i.status]?.[0] || i.status })
const PAY_METHOD = { mpesa: 'M-Pesa', card: 'Card', manual: 'Bank or cheque' }
async function renderBilling() {
  const box = document.getElementById('content')
  if (!can('billing.manage')) { fill(box, emptyCard('Billing needs the “Billing” permission.')); return }
  const f = state.billFilter || (state.billFilter = { status: '', company: '' })
  let d
  try { d = await call(`/api/billing?${new URLSearchParams(Object.entries(f).filter(([, v]) => v))}`) } catch (e) { if (e.message !== 'signed out') fill(box, emptyCard(e.message)); return }
  if (state.page !== 'billing') return
  const cur = d.terms.currency
  const again = () => renderBilling()

  // A new invoice: by hand, or for a hired candidate (pre-filled).
  const newInvoice = (pre = {}) => {
    const company = h('select', { required: true }, h('option', { value: '', text: 'Choose the employer…' }), ...d.companies.map((c) => h('option', { value: c.id, text: c.name, selected: String(pre.company_id) === String(c.id) })))
    const kind = h('select', {}, ...[['placement', 'Placement fee'], ['plan', 'Plan subscription'], ['other', 'Something else']].map(([k, l]) => h('option', { value: k, text: l, selected: (pre.kind || 'other') === k })))
    const plan = h('select', {}, ...(d.plans || []).map((p) => h('option', { value: p.key, text: p.name })))
    const months = h('select', {}, ...d.terms.terms.map((m) => h('option', { value: m, text: `${m} month${m === 1 ? '' : 's'}` })))
    const planRow = h('div', { class: 'grid-2' }, h('label', { class: 'field' }, 'Plan', plan), h('label', { class: 'field' }, 'Months', months))
    const desc = h('input', { maxlength: 300, value: pre.description || '', placeholder: 'e.g. Placement: Jane W., Finance Officer' })
    const amount = h('input', { type: 'number', min: 1, step: 1, value: pre.amount || '', placeholder: '0' })
    const due = h('input', { type: 'date' })
    const note = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'Shown on the invoice (optional)' })
    const send = h('input', { type: 'checkbox', checked: true })
    const syncPlan = () => { planRow.hidden = kind.value !== 'plan'; if (kind.value === 'plan') { const p = d.terms.planPrices[plan.value] || 0; if (p) amount.value = p * Number(months.value); if (!desc.value || desc.dataset.auto) { desc.value = `${plan.selectedOptions[0]?.textContent || plan.value} plan, ${months.value} month${months.value === '1' ? '' : 's'}`; desc.dataset.auto = '1' } } }
    ;[kind, plan, months].forEach((x) => x.addEventListener('change', syncPlan)); syncPlan()
    const go = h('button', { class: 'btn btn-primary', type: 'button', text: 'Create invoice' })
    send.addEventListener('change', () => { go.textContent = send.checked ? 'Create and send' : 'Save as draft' }); go.textContent = 'Create and send'
    const close = openModal('New invoice', h('div', { class: 'stack' },
      h('div', { class: 'grid-2' }, h('label', { class: 'field' }, 'Employer', company), h('label', { class: 'field' }, 'For', kind)),
      planRow,
      h('label', { class: 'field' }, 'Description', desc),
      h('div', { class: 'grid-2' }, h('label', { class: 'field' }, `Amount (${cur}, with ${d.terms.vatPercent}% VAT)`, amount), h('label', { class: 'field' }, 'Due (optional)', due, h('span', { class: 'hint', text: `Default: ${d.terms.dueDays} days` }))),
      h('label', { class: 'field' }, 'Note', note),
      h('label', { class: 'check' }, send, 'Email it to the employer’s managers now, with a link to pay'),
      h('div', { class: 'btn-row' }, go, h('button', { class: 'btn btn-quiet', type: 'button', text: 'Cancel', onclick: () => close() }))))
    go.addEventListener('click', () => act(async () => {
      const r = await call('/api/billing/invoices', { method: 'POST', body: JSON.stringify({ company_id: Number(company.value), kind: kind.value, plan: plan.value, months: Number(months.value), description: desc.value, amount: Number(amount.value), due_on: due.value, note: note.value, send: send.checked, enquiry_id: pre.enquiry_id || null }) })
      close()
      toast(r.invoice.status === 'open' ? `Invoice ${r.invoice.number} sent${r.emailed ? ` to ${r.emailed} manager${r.emailed === 1 ? '' : 's'}` : ' (no managers to email yet)'}` : `Draft ${r.invoice.number} saved`)
    }, '', again))
  }

  // One invoice: its payments and what can be done with it.
  const openInvoice = async (id) => {
    let i
    try { i = (await call(`/api/billing/invoices/${id}`)).invoice } catch (e) { toast(e.message, true); return }
    const post = (what, body, msg) => act(async () => { await call(`/api/billing/invoices/${id}/${what}`, { method: 'POST', body: JSON.stringify(body || {}) }); close() }, msg, again)
    const recAmount = h('input', { type: 'number', min: 1, value: i.due || '' })
    const recRef = h('input', { maxlength: 60, placeholder: 'Bank reference or cheque number' })
    const record = h('details', { class: 'bill-record' }, h('summary', { text: 'Record a bank transfer or cheque' }),
      h('div', { class: 'stack' }, h('div', { class: 'grid-2' }, h('label', { class: 'field' }, `Amount received (${i.currency})`, recAmount), h('label', { class: 'field' }, 'Reference', recRef)),
        h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Record payment', onclick: () => post('record', { amount: Number(recAmount.value), receipt: recRef.value }, 'Payment recorded') })))
    // Giving money back: card through Paystack; M-Pesa and bank recorded once sent.
    const refund = (p) => {
      const amt = h('input', { type: 'number', min: 1, max: p.refundable, value: p.refundable })
      const why = h('input', { maxlength: 300, placeholder: 'e.g. Plan cancelled within the first week' })
      const ref = h('input', { maxlength: 60, placeholder: p.method === 'mpesa' ? 'M-Pesa transaction code of the money sent back' : 'Bank reference' })
      const go = h('button', { class: 'btn btn-primary', type: 'button', text: p.method === 'card' ? 'Refund through Paystack' : 'Record the refund' })
      const close2 = openModal('Refund a payment', h('div', { class: 'stack' },
        h('p', { class: 'muted', text: p.method === 'card' ? 'Paystack sends the money back to the card. It usually arrives in 5 to 10 working days.' : p.method === 'mpesa' ? 'First send the money back from your M-Pesa business account (M-Pesa org portal), then record it here with its transaction code.' : 'First send the money back by bank, then record it here.' }),
        h('div', { class: 'grid-2' }, h('label', { class: 'field' }, `Amount (${p.currency}), up to ${billMoney(p.refundable, p.currency)}`, amt), p.method === 'card' ? null : h('label', { class: 'field' }, 'Reference', ref)),
        h('label', { class: 'field' }, 'Reason (sent to the employer)', why),
        h('div', { class: 'btn-row' }, go, h('button', { class: 'btn btn-quiet', type: 'button', text: 'Cancel', onclick: () => close2() }))))
      go.addEventListener('click', () => act(async () => { await call(`/api/billing/payments/${p.id}/refund`, { method: 'POST', body: JSON.stringify({ amount: Number(amt.value), reason: why.value, receipt: ref.value }) }); close2(); close() }, 'Refund recorded', again))
    }
    const close = openModal(`Invoice ${i.number}`, h('div', { class: 'stack' },
      h('div', { class: 'bill-head' }, h('div', {}, h('b', { text: i.company }), h('p', { class: 'muted', text: i.description })), invTag(i)),
      h('div', { class: 'bill-sums' },
        h('div', {}, h('span', { class: 'fine', text: 'Amount' }), h('b', { text: billMoney(i.amount, i.currency) })),
        h('div', {}, h('span', { class: 'fine', text: 'Paid' }), h('b', { text: billMoney(i.paid, i.currency) })),
        h('div', {}, h('span', { class: 'fine', text: 'Still due' }), h('b', { text: billMoney(i.due, i.currency) })),
        h('div', {}, h('span', { class: 'fine', text: 'Due date' }), h('b', { text: i.due_on || '–' }))),
      i.tax ? h('p', { class: 'fine', text: `Includes VAT of ${billMoney(i.tax, i.currency)}.` }) : null,
      i.refunded ? h('p', { class: 'fine', text: `Refunded so far: ${billMoney(i.refunded, i.currency)}.` }) : null,
      i.payments?.length ? h('table', { class: 'utable' }, h('thead', {}, h('tr', {}, ...['When', 'How', 'Amount', 'Result', 'Reference', ''].map((t) => h('th', { text: t })))),
        h('tbody', {}, ...i.payments.map((p) => h('tr', {}, h('td', { text: agoLong(p.paid_at || p.created_at) }), h('td', { text: p.amount < 0 ? `Refund (${PAY_METHOD[p.method] || p.method})` : PAY_METHOD[p.method] || p.method }),
          h('td', { text: `${p.amount < 0 ? '−' : ''}${billMoney(Math.abs(p.amount), p.currency)}` }),
          h('td', {}, h('span', { class: `bill-tag ${p.amount < 0 ? 'muted' : p.status === 'paid' ? 'ok' : p.status === 'failed' ? 'bad' : 'warn'}`, title: p.note || '', text: p.amount < 0 ? 'Refunded' : p.status === 'paid' ? 'Paid' : p.status === 'failed' ? (p.failure || 'Failed') : 'Waiting' })),
          h('td', { class: 'fine', text: p.receipt || '–' }),
          h('td', {}, p.status === 'paid' && p.amount > 0 && p.refundable > 0 ? h('button', { class: 'link-btn', type: 'button', text: 'Refund…', onclick: () => refund(p) }) : null)))))
        : h('p', { class: 'fine', text: 'No payments yet.' }),
      i.status === 'open' ? record : null,
      h('div', { class: 'btn-row' },
        i.status === 'draft' ? h('button', { class: 'btn btn-primary', type: 'button', text: 'Send to the employer', onclick: () => post('send', {}, 'Invoice sent') }) : null,
        h('a', { class: 'btn btn-quiet', href: `/api/billing/invoices/${i.id}/pdf`, download: '' }, icon('download'), i.status === 'paid' || i.status === 'refunded' ? 'Receipt (PDF)' : 'Invoice (PDF)'),
        i.status === 'open' ? h('button', { class: 'btn btn-quiet', type: 'button', text: 'Email it again', onclick: () => post('send', {}, 'Invoice emailed again') }) : null,
        i.payments?.some((p) => p.status === 'pending') ? h('button', { class: 'btn btn-quiet', type: 'button', text: 'Check waiting payments', onclick: () => post('check', {}, 'Checked with the provider') }) : null,
        i.status !== 'paid' && i.status !== 'void' && !i.paid ? h('button', { class: 'btn btn-quiet danger', type: 'button', text: 'Cancel invoice', onclick: () => post('void', { reason: '' }, 'Invoice cancelled') }) : null)), true)
  }

  // ----- tabs -----
  const maxM = Math.max(1, ...d.months.map((m) => m.collected))
  const overview = () => h('div', { class: 'stack' },
    h('div', { class: 'bill-tiles' },
      h('div', { class: 'bill-tile' }, h('span', { text: 'Collected this month' }), h('b', { text: billMoney(d.totals.month, cur) })),
      h('div', { class: 'bill-tile' }, h('span', { text: 'Collected this year' }), h('b', { text: billMoney(d.totals.year, cur) })),
      h('div', { class: 'bill-tile' }, h('span', { text: 'Waiting to be paid' }), h('b', { text: billMoney(d.totals.owed, cur) })),
      h('div', { class: `bill-tile${d.totals.overdueCount ? ' bad' : ''}` }, h('span', { text: 'Overdue' }), h('b', { text: billMoney(d.totals.overdue, cur) }), h('small', { text: `${d.totals.overdueCount} invoice${d.totals.overdueCount === 1 ? '' : 's'}` }))),
    h('section', { class: 'card bill-chart' }, h('div', { class: 'row-between' }, h('b', { text: 'Collected each month' }), h('span', { class: 'fine', text: d.byMethod.filter((x) => x.amount).map((x) => `${PAY_METHOD[x.method]} ${billMoney(x.amount, cur)}`).join(' · ') || 'No payments this year yet' })),
      h('div', { class: 'bill-bars', role: 'img', 'aria-label': 'Money collected each month for the last 12 months' }, ...d.months.map((m) => h('div', { class: 'bill-bar', title: `${monthName(m.month)}: ${billMoney(m.collected, cur)}` },
        h('span', { class: 'v', style: `height:${Math.max(m.collected ? 3 : 0, (m.collected / maxM) * 100)}%` }), h('small', { text: monthName(m.month) }))))),
    d.toInvoice.length ? h('div', { class: 'status-line' }, `${d.toInvoice.length} hired candidate${d.toInvoice.length === 1 ? ' has' : 's have'} no placement invoice yet. `, h('button', { class: 'link-btn', type: 'button', text: 'See them', onclick: () => { state.sub.billing = 'hired'; again() } })) : null)
  const invoices = () => h('div', { class: 'stack' },
    h('div', { class: 'row-between' },
      h('div', { class: 'btn-row' },
        h('select', { 'aria-label': 'Status', onchange: (e) => { f.status = e.target.value; again() } }, ...[['', 'All invoices'], ['open', 'Waiting for payment'], ['overdue', 'Overdue'], ['paid', 'Paid'], ['draft', 'Drafts'], ['void', 'Cancelled']].map(([k, l]) => h('option', { value: k, text: l, selected: f.status === k }))),
        h('select', { 'aria-label': 'Employer', onchange: (e) => { f.company = e.target.value; again() } }, h('option', { value: '', text: 'Every employer' }), ...d.companies.map((c) => h('option', { value: c.id, text: c.name, selected: String(f.company) === String(c.id) }))))),
    d.invoices.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable bill-table' },
      h('thead', {}, h('tr', {}, ...['Invoice', 'Employer', 'For', 'Amount', 'Still due', 'Due', 'Status'].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...d.invoices.map((i) => h('tr', { class: 'click', tabindex: 0, onclick: () => openInvoice(i.id), onkeydown: (e) => { if (e.key === 'Enter') openInvoice(i.id) } },
        h('td', {}, h('b', { text: i.number })), h('td', { text: i.company }), h('td', { class: 'fine', text: i.description }),
        h('td', { text: billMoney(i.amount, i.currency) }), h('td', { text: i.status === 'open' ? billMoney(i.due, i.currency) : '–' }), h('td', { class: 'fine', text: i.due_on || '–' }), h('td', {}, invTag(i))))))) : emptyCard(f.status || f.company ? 'No invoices match.' : 'No invoices yet. Employers can renew their plan from their portal, or create one here.'))
  const hired = () => h('div', { class: 'stack' },
    h('p', { class: 'muted', text: `Candidates moved to Hired on an employer’s vacancy, with no placement invoice yet. The fee is suggested from the latest offer (${d.terms.placementFee.kind === 'percent' ? `${d.terms.placementFee.value}% of the yearly salary` : billMoney(d.terms.placementFee.value, cur)}); you can change it.` }),
    d.toInvoice.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'utable' },
      h('thead', {}, h('tr', {}, ...['Candidate', 'Vacancy', 'Employer', 'Hired', 'Suggested fee', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, ...d.toInvoice.map((x) => h('tr', {},
        h('td', {}, h('a', { href: `#/${x.ref}`, text: x.name })), h('td', { text: x.title }), h('td', { text: x.company }), h('td', { class: 'fine', text: agoLong(x.updated_at) }),
        h('td', {}, x.suggested ? billMoney(x.suggested, cur) : '–', h('small', { class: 'fine bill-basis', text: { offer: 'From the offer', vacancy: 'From the vacancy’s salary', fixed: d.terms.placementFee.kind === 'fixed' ? 'Fixed fee' : 'Minimum fee', none: 'No salary on the offer or vacancy' }[x.basis] || '' })),
        h('td', {}, h('button', { class: 'btn btn-quiet btn-small', type: 'button', text: 'Invoice', onclick: () => newInvoice({ company_id: x.company_id, kind: 'placement', description: `Placement: ${x.name}, ${x.title}`, amount: x.suggested || '', enquiry_id: x.id }) }))))))) : emptyCard('Everyone hired has been invoiced.'))
  const setup = () => {
    const t = d.terms
    const ro = !d.canSetUp
    const prices = Object.fromEntries((d.plans || []).map((p) => [p.key, p.name]))
    const planKeys = [...new Set([...Object.keys(prices), ...Object.keys(t.planPrices)])]
    const priceIn = Object.fromEntries(planKeys.map((k) => [k, h('input', { type: 'number', min: 0, value: t.planPrices[k] || '', placeholder: 'Not sold online', disabled: ro })]))
    const fee = h('input', { type: 'number', min: 0, value: t.placementFee.value, disabled: ro })
    const feeKind = h('select', { disabled: ro }, h('option', { value: 'percent', text: '% of yearly salary', selected: t.placementFee.kind === 'percent' }), h('option', { value: 'fixed', text: `Fixed amount (${cur})`, selected: t.placementFee.kind === 'fixed' }))
    const dueDays = h('input', { type: 'number', min: 0, max: 90, value: t.dueDays, disabled: ro })
    const feeMin = h('input', { type: 'number', min: 0, value: t.placementMin || '', placeholder: 'No minimum', disabled: ro })
    const remind = h('input', { type: 'checkbox', checked: t.reminders !== false, disabled: ro })
    const vat = h('input', { type: 'number', min: 0, max: 30, step: 0.5, value: t.vatPercent, disabled: ro })
    const prefix = h('input', { maxlength: 8, value: t.prefix, disabled: ro })
    const note = h('textarea', { rows: 3, maxlength: 1000, text: t.note, disabled: ro, placeholder: 'e.g. Bank: … Account: … KRA PIN: …' })
    const terms = [1, 3, 6, 12, 24].map((m) => [m, h('input', { type: 'checkbox', checked: t.terms.includes(m), disabled: ro })])
    const saveTerms = () => act(() => call('/api/billing/terms', { method: 'PUT', body: JSON.stringify({ currency: cur, planPrices: Object.fromEntries(planKeys.map((k) => [k, Number(priceIn[k].value) || 0])), terms: terms.filter(([, c]) => c.checked).map(([m]) => m), placementFee: { kind: feeKind.value, value: Number(fee.value) }, placementMin: Number(feeMin.value) || 0, reminders: remind.checked, dueDays: Number(dueDays.value), vatPercent: Number(vat.value), prefix: prefix.value, note: note.value }) }), 'Payment settings saved', again)
    const mp = d.methods.mpesa, cd = d.methods.card
    const mEnv = h('select', { disabled: ro }, h('option', { value: 'sandbox', text: 'Sandbox (testing)', selected: mp.env !== 'live' }), h('option', { value: 'live', text: 'Live', selected: mp.env === 'live' }))
    const mType = h('select', { disabled: ro }, h('option', { value: 'paybill', text: 'Paybill', selected: mp.type !== 'till' }), h('option', { value: 'till', text: 'Till (Buy Goods)', selected: mp.type === 'till' }))
    // No autofill: browsers otherwise put the signed-in email and password into these key fields.
    const plain = (value, ph) => h('input', { value, placeholder: ph, autocomplete: 'off', spellcheck: 'false', 'data-1p-ignore': '', 'data-lpignore': 'true', disabled: ro })
    const mShort = plain(mp.shortcode || '', 'e.g. 174379'), mTill = plain(mp.till || '', 'e.g. 5123456')
    const secret = (ph) => h('input', { type: 'password', autocomplete: 'new-password', 'data-1p-ignore': '', 'data-lpignore': 'true', placeholder: ph, disabled: ro })
    const mKey = secret(mp.ready ? 'Saved; type to replace' : 'Consumer key'), mSec = secret(mp.ready ? 'Saved; type to replace' : 'Consumer secret'), mPass = secret(mp.ready ? 'Saved; type to replace' : 'Passkey')
    // Paybill: one number. Till (Buy Goods): the store number and the till number.
    const tillRow = { short: h('label', { class: 'field' }, 'Paybill number', mShort), till: h('label', { class: 'field' }, 'Till number', mTill) }
    const drawTill = () => {
      const till = mType.value === 'till'
      tillRow.short.firstChild.textContent = till ? 'Store number' : 'Paybill number'
      tillRow.short.classList.toggle('span-2', !till)
      tillRow.till.hidden = !till
    }
    mType.addEventListener('change', drawTill); drawTill()
    const cPub = plain(cd.publicKey || '', 'pk_test_…'), cSec = secret(cd.ready ? 'Saved; type to replace' : 'sk_test_…')
    const conn = (what, body) => act(() => call(`/api/billing/${what}`, { method: 'PUT', body: JSON.stringify(body) }), what === 'mpesa' ? 'M-Pesa connected' : 'Card payments connected', again)
    const off = (what) => act(() => call(`/api/billing/${what}`, { method: 'DELETE' }), 'Disconnected', again)
    const status = (m, label) => h('span', { class: `bill-tag ${m.ready ? 'ok' : 'muted'}`, text: m.ready ? `${label}${m.env === 'sandbox' || m.test ? ' · test mode' : ''}` : 'Not connected' })
    return h('div', { class: 'stack' },
      ro ? h('div', { class: 'lock-note', text: 'Only an admin can change payment settings.' }) : null,
      h('section', { class: 'card bill-set' }, h('div', { class: 'bill-set-h' }, h('h3', { text: 'M-Pesa (Daraja)' }), status(mp, 'Connected')),
        h('p', { class: 'fine', text: 'Employers get a prompt on their phone and enter their M-Pesa PIN. Create an app at developer.safaricom.co.ke (Lipa Na M-Pesa Online) and paste its keys here. Start in sandbox to test.' }),
        h('div', { class: 'grid-form two' },
          h('label', { class: 'field' }, 'Mode', mEnv), h('label', { class: 'field' }, 'Account type', mType),
          tillRow.short, tillRow.till,
          h('label', { class: 'field' }, 'Consumer key', mKey), h('label', { class: 'field' }, 'Consumer secret', mSec),
          h('label', { class: 'field span-2' }, 'Passkey', mPass, h('span', { class: 'fine', text: 'From the Lipa Na M-Pesa Online section of the app (sandbox has a test one).' }))),
        ro ? null : h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', text: mp.ready ? 'Save and test' : 'Connect and test', onclick: () => conn('mpesa', { env: mEnv.value, type: mType.value, shortcode: mShort.value, till: mTill.value, key: mKey.value, secret: mSec.value, passkey: mPass.value }) }),
          mp.ready ? h('button', { class: 'btn btn-quiet btn-small danger', type: 'button', text: 'Disconnect', onclick: () => off('mpesa') }) : null)),
      h('section', { class: 'card bill-set' }, h('div', { class: 'bill-set-h' }, h('h3', { text: 'Card (Paystack)' }), status(cd, 'Connected')),
        h('p', { class: 'fine' }, 'Employers pay by card on Paystack’s secure page. Copy the keys from Paystack → Settings → API keys, and set the webhook URL there to ', h('code', { text: `${location.origin}/api/pay/card/webhook` }), '.'),
        h('div', { class: 'grid-form two' }, h('label', { class: 'field' }, 'Public key', cPub), h('label', { class: 'field' }, 'Secret key', cSec)),
        ro ? null : h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', text: cd.ready ? 'Save and test' : 'Connect and test', onclick: () => conn('card', { publicKey: cPub.value, secret: cSec.value }) }),
          cd.ready ? h('button', { class: 'btn btn-quiet btn-small danger', type: 'button', text: 'Disconnect', onclick: () => off('card') }) : null)),
      h('section', { class: 'card bill-set' }, h('div', { class: 'bill-set-h' }, h('h3', { text: 'Prices and invoices' })),
        h('p', { class: 'fine', text: `Monthly price of each employer plan, in ${cur}. Plans with a price can be renewed or bought in the employer portal.` }),
        planKeys.length ? h('div', { class: 'grid-form two' }, ...planKeys.map((k) => h('label', { class: 'field' }, prices[k] || k, priceIn[k]))) : h('p', { class: 'fine', text: 'Add plans under Admin → Portals → Employer plans first.' }),
        h('div', { class: 'field' }, 'Months employers can pay for at once', h('div', { class: 'btn-row' }, ...terms.map(([m, c]) => h('label', { class: 'check' }, c, `${m}`)))),
        h('div', { class: 'grid-form two' },
          h('label', { class: 'field' }, 'Placement fee', fee), h('label', { class: 'field' }, 'Fee is', feeKind),
          h('label', { class: 'field span-2' }, `Minimum placement fee (${cur})`, feeMin, h('span', { class: 'fine', text: 'Used when the offer and the vacancy have no salary, or the percentage comes to less.' })),
          h('label', { class: 'field' }, 'Days to pay', dueDays), h('label', { class: 'field' }, 'VAT included (%)', vat),
          h('label', { class: 'field' }, 'Invoice number prefix', prefix)),
        h('label', { class: 'check' }, remind, 'Email payment reminders: 3 days before the due date, on the day, then 7, 14 and 30 days after'),
        h('label', { class: 'field' }, 'Note on every invoice', note),
        ro ? null : h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Save', onclick: saveTerms }))))
  }
  fill(box, h('div', { class: 'stack' },
    pageHead('Billing', 'Invoices to employers, and payments by M-Pesa, card or bank.', h('button', { class: 'btn btn-primary', type: 'button', onclick: () => newInvoice() }, icon('plus'), 'New invoice')),
    !d.methods.mpesa.ready && !d.methods.card.ready ? h('div', { class: 'status-line' }, 'No payment method is connected yet, so employers can’t pay online. ', h('button', { class: 'link-btn', type: 'button', text: 'Connect M-Pesa or card', onclick: () => { state.sub.billing = 'setup'; again() } })) : null,
    subTabs('billing', [
      ['overview', 'Overview', overview],
      ['invoices', 'Invoices', invoices, d.invoices.filter((i) => i.status === 'open').length || ''],
      ['hired', 'Hired, not invoiced', hired, d.toInvoice.length || ''],
      ['setup', 'Payment settings', setup],
    ])))
}
