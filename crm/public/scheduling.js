// Scheduling, shared by the staff site (app.js) and the employer portal (client.js):
//  - openPlanner: interviews for many candidates at once. Choose the days, the hours, the length of
//    each interview, the gap between them and the breaks (lunch and so on). Then either give each
//    candidate a time (filled in automatically, changed by hand where needed) or let the candidates
//    choose from the times. One request to the server (ats.ts planInterviews) either way.
//  - calendarLinks: "add to Google / Outlook / any calendar" for one interview
//  - calendarSync: a private feed that keeps interviews in the person's calendar app
//  - reportSchedule: daily, weekly and monthly report emails
// Each side passes an adapter (cfg); see openPlanner.
import { fill, h, openDialog } from './job-posting.js'

const pad = (n) => String(n).padStart(2, '0')
const toMin = (t) => { const [a, b] = String(t || '0:0').split(':').map(Number); return a * 60 + (b || 0) }
const toTime = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
const nairobiNow = () => new Date(Date.now() + 3 * 3600e3).toISOString()
const todayStr = () => nairobiNow().slice(0, 10)
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const weekday = (d) => new Date(`${d}T12:00:00Z`).getUTCDay()
const dayLabel = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const btn = (cfg, kind, attrs, ...kids) => h('button', { type: 'button', ...attrs, class: [cfg.btn[kind] ?? '', attrs.class ?? ''].join(' ').trim() }, ...kids)
const field = (label, el, hint) => h('label', { class: 'jp-field' }, h('span', { class: 'jp-lbl' }, label), el, hint ? h('span', { class: 'jp-fine', text: hint }) : null)
/** The next working days after today (Monday to Friday). */
export function nextWorkdays(n, from = todayStr()) {
  const out = []
  let d = from
  while (out.length < n) { d = addDays(d, 1); if (![0, 6].includes(weekday(d))) out.push(d) }
  return out
}

/**
 * The interview times a timeline gives. o: { days: [YYYY-MM-DD], start, end (HH:MM), minutes, gap,
 * breaks: [{ from, to }], perDay }. Interviews never overlap a break or run past the end of the day,
 * and times already past are left out. Returns [{ date, time }] in order.
 */
export function buildTimes(o) {
  const out = []
  const now = nairobiNow().slice(0, 16).replace('T', ' ')
  const len = Math.max(5, Number(o.minutes) || 45), gap = Math.max(0, Number(o.gap) || 0)
  const breaks = (o.breaks || []).filter((b) => b.from && b.to && toMin(b.to) > toMin(b.from)).map((b) => [toMin(b.from), toMin(b.to)]).sort((a, b) => a[0] - b[0])
  for (const date of [...new Set(o.days || [])].sort()) {
    let t = toMin(o.start || '09:00')
    const end = toMin(o.end || '17:00')
    let n = 0
    while (t + len <= end && (!o.perDay || n < Number(o.perDay))) {
      const hit = breaks.find(([a, b]) => t < b && t + len > a)
      if (hit) { t = hit[1]; continue }
      if (`${date} ${toTime(t)}` > now) { out.push({ date, time: toTime(t) }); n++ }
      t += len + gap
    }
  }
  return out
}

/**
 * The scheduler. cfg:
 *   call(path, body) → answer;  paths.plan;  btn, icon, toast (as in job-posting.js)
 *   jobs: [{ id, title }];  loadPeople(jobId) → [{ ref, name, note, pre }] (pre: ticked to start with)
 *   team: [names] to choose who leads and who sits on the panel, or null; me: this person's name
 *   leadFixed: true when the person scheduling always leads (employers)
 *   rounds: [{ key, label }] (optional);  canEmail;  max (times at once)
 *   after(answer)
 * preset: { job, refs, mode } to start with a vacancy, candidates or a way of scheduling.
 */
export function openPlanner(cfg, preset = {}) {
  const v = {
    job: preset.job || cfg.jobs[0]?.id || '', people: [], sel: new Set(preset.refs || []), presetRefs: !!preset.refs?.length,
    days: nextWorkdays(1), start: '09:00', end: '17:00', minutes: 45, gap: 15, breaks: [{ from: '13:00', to: '14:00' }], perDay: '',
    mode: preset.mode || 'fixed', format: 'virtual', location: '', link: '', autoLink: true,
    lead: cfg.me, panel: new Set(), round: cfg.rounds?.[0]?.key || '', email: cfg.canEmail !== false, text: '',
    assign: new Map(), manual: false,
  }
  const body = h('div', { class: 'jp sp' })
  const close = openDialog(preset.title || 'Schedule interviews', body, true)
  const left = h('div', { class: 'sp-form jp-stack' }), right = h('div', { class: 'sp-preview' })
  const status = h('p', { class: 'jp-error', role: 'alert', hidden: true })
  const foot = h('div', { class: 'jp-row jp-foot' })
  body.append(h('div', { class: 'sp-cols' }, left, right), status, foot)

  const selected = () => v.people.filter((p) => v.sel.has(p.ref))
  const times = () => buildTimes(v)
  const key = (t) => `${t.date} ${t.time}`
  /** Gives each chosen candidate the next free time, in the order of the list. */
  const autoFill = () => { v.assign = new Map(); const ts = times(); selected().forEach((p, i) => { if (ts[i]) v.assign.set(key(ts[i]), p.ref) }); v.manual = false }
  const tidy = () => {
    const ts = new Set(times().map(key))
    for (const [k, ref] of [...v.assign]) if (!ts.has(k) || !v.sel.has(ref)) v.assign.delete(k)
    if (!v.manual) autoFill()
  }
  const redraw = () => { tidy(); drawPreview(); drawFoot() }

  // ---- the form ----
  const peopleBox = h('div', { class: 'sp-people' })
  const loadPeople = async () => {
    fill(peopleBox, h('p', { class: 'jp-fine', text: 'Loading candidates…' }))
    try { v.people = v.job ? await cfg.loadPeople(v.job) : [] } catch (e) { fill(peopleBox, h('p', { class: 'jp-error', text: e.message })); return }
    if (!v.presetRefs) { v.sel = new Set(v.people.filter((p) => p.pre).map((p) => p.ref)) }
    v.presetRefs = false
    drawPeople(); redraw()
  }
  const drawPeople = () => {
    if (!v.people.length) { fill(peopleBox, h('p', { class: 'jp-fine', text: v.job ? 'No candidates in progress for this vacancy.' : 'Choose a vacancy.' })); return }
    const all = h('input', { type: 'checkbox', checked: v.sel.size === v.people.length ? true : null, onchange: (e) => { v.sel = new Set(e.target.checked ? v.people.map((p) => p.ref) : []); drawPeople(); redraw() } })
    fill(peopleBox,
      h('label', { class: 'jp-check sp-all' }, all, h('b', { text: `${v.sel.size} of ${v.people.length} chosen` })),
      h('div', { class: 'sp-list' }, ...v.people.map((p) => h('label', { class: 'jp-check' },
        h('input', { type: 'checkbox', checked: v.sel.has(p.ref) ? true : null, onchange: (e) => { if (e.target.checked) v.sel.add(p.ref); else v.sel.delete(p.ref); drawPeople(); redraw() } }),
        h('span', {}, p.name, p.note ? h('small', { class: 'jp-fine', text: ` · ${p.note}` }) : null)))))
  }
  const num = (k, attrs) => h('input', { type: 'number', value: v[k], ...attrs, oninput: (e) => { v[k] = e.target.value === '' ? '' : Number(e.target.value); redraw() } })
  const time = (k) => h('input', { type: 'time', step: 300, value: v[k], oninput: (e) => { v[k] = e.target.value; redraw() } })
  const daysBox = h('div', { class: 'jp-chips sp-days' })
  const dayIn = h('input', { type: 'date', min: todayStr(), 'aria-label': 'Add a day' })
  const drawDays = () => fill(daysBox, ...v.days.map((d) => h('span', { class: 'jp-chip on' }, dayLabel(d), ' ',
    h('button', { type: 'button', class: 'sp-x', 'aria-label': `Remove ${dayLabel(d)}`, onclick: () => { v.days = v.days.filter((x) => x !== d); drawDays(); redraw() } }, '✕'))),
  v.days.length ? null : h('span', { class: 'jp-fine', text: 'No days yet.' }))
  const addDay = (d) => { if (d && !v.days.includes(d)) { v.days = [...v.days, d].sort(); drawDays(); redraw() } }
  const breaksBox = h('div', { class: 'jp-stack-sm' })
  const drawBreaks = () => fill(breaksBox, ...v.breaks.map((b, i) => h('div', { class: 'jp-row sp-break' },
    h('input', { type: 'time', step: 300, value: b.from, 'aria-label': 'Break starts', oninput: (e) => { b.from = e.target.value; redraw() } }), '–',
    h('input', { type: 'time', step: 300, value: b.to, 'aria-label': 'Break ends', oninput: (e) => { b.to = e.target.value; redraw() } }),
    h('button', { type: 'button', class: 'sp-x', 'aria-label': 'Remove this break', onclick: () => { v.breaks.splice(i, 1); drawBreaks(); redraw() } }, '✕'))),
  btn(cfg, 'quiet', { class: cfg.btn.small, onclick: () => { v.breaks.push({ from: '10:30', to: '10:45' }); drawBreaks(); redraw() } }, '+ Add a break'))
  const where = h('div', { class: 'jp-stack-sm' })
  const drawWhere = () => fill(where,
    v.format === 'virtual' ? h('label', { class: 'jp-check' }, h('input', { type: 'checkbox', checked: v.autoLink ? true : null, onchange: (e) => { v.autoLink = e.target.checked; drawWhere() } }),
      'Create a video link for each interview (Jitsi Meet, nothing to install)') : null,
    v.format === 'virtual' && !v.autoLink ? field('Meeting link', h('input', { type: 'url', value: v.link, placeholder: 'https://meet.google.com/…', oninput: (e) => { v.link = e.target.value } }), 'The same link for every interview.') : null,
    v.format === 'physical' ? field('Place', h('input', { value: v.location, maxlength: 200, placeholder: 'For example, our office, Westlands, 3rd floor', oninput: (e) => { v.location = e.target.value } })) : null)
  const modeBox = h('div', { class: 'sp-modes' })
  const textBox = h('div', {})
  const drawMode = () => {
    const opt = (k, title, text) => h('label', { class: `sp-mode${v.mode === k ? ' on' : ''}` },
      h('input', { type: 'radio', name: 'sp-mode', checked: v.mode === k ? true : null, onchange: () => { v.mode = k; drawMode(); redraw() } }),
      h('span', {}, h('b', { text: title }), h('span', { class: 'jp-fine', text })))
    fill(modeBox,
      opt('fixed', 'Give each candidate a time', 'Filled in for you in the order of the list; change any of them. Each candidate is told their time with a calendar invitation.'),
      opt('choose', 'Let candidates choose', 'The times are offered to everyone chosen; each picks one on their application page, first come, first served.'))
    fill(textBox, field(v.mode === 'fixed' ? 'Note for the candidates (optional)' : 'Invitation (optional)',
      h('textarea', { rows: 3, value: v.text, maxlength: 4000, placeholder: v.mode === 'fixed' ? 'For example, what to bring, or who they will meet.' : 'Leave empty to use the standard invitation, with the link to choose a time.', oninput: (e) => { v.text = e.target.value } })))
  }
  fill(left,
    h('section', { class: 'sp-sec' }, h('h4', { text: '1. Who' }),
      field('Vacancy', h('select', { onchange: (e) => { v.job = e.target.value; v.sel = new Set(); loadPeople() } }, ...cfg.jobs.map((j) => h('option', { value: j.id, text: j.title, selected: String(j.id) === String(v.job) ? true : null })))),
      peopleBox),
    h('section', { class: 'sp-sec' }, h('h4', { text: '2. When' }),
      h('div', { class: 'jp-row' }, dayIn, btn(cfg, 'quiet', { class: cfg.btn.small, onclick: () => { addDay(dayIn.value); dayIn.value = '' } }, 'Add day'),
        btn(cfg, 'quiet', { class: cfg.btn.small, onclick: () => { nextWorkdays(3, v.days.length ? v.days[v.days.length - 1] : todayStr()).forEach(addDay) } }, '+ 3 working days')),
      daysBox,
      h('div', { class: 'sp-grid4' },
        field('From', time('start')), field('Until', time('end')),
        field('Each interview (min)', num('minutes', { min: 10, max: 480, step: 5 })), field('Gap between (min)', num('gap', { min: 0, max: 120, step: 5 }))),
      h('div', { class: 'sp-grid4' }, field('Most a day', num('perDay', { min: 1, max: 40, placeholder: 'No limit' }))),
      h('div', {}, h('span', { class: 'jp-lbl', text: 'Breaks' }), breaksBox)),
    h('section', { class: 'sp-sec' }, h('h4', { text: '3. How' }),
      h('div', { class: 'jp-grid' },
        field('Format', h('select', { onchange: (e) => { v.format = e.target.value; drawWhere() } }, ...[['virtual', 'Video call'], ['physical', 'In person'], ['phone', 'Phone call']].map(([k, l]) => h('option', { value: k, text: l, selected: v.format === k ? true : null })))),
        cfg.rounds?.length ? field('Round', h('select', { onchange: (e) => { v.round = e.target.value } }, ...cfg.rounds.map((r) => h('option', { value: r.key, text: r.label })))) : null,
        cfg.team && !cfg.leadFixed ? field('Leads the interviews', h('select', { onchange: (e) => { v.lead = e.target.value } }, ...cfg.team.map((n) => h('option', { value: n, text: n, selected: n === v.lead ? true : null })))) : null),
      where,
      cfg.team?.length ? h('details', { class: 'jp-more' }, h('summary', {}, h('b', { text: cfg.leadFixed ? 'Interviewers' : 'Panel' }), h('span', { class: 'jp-fine', text: ' who else sits in (shown in their calendars)' })),
        h('div', { class: 'sp-list' }, ...cfg.team.filter((n) => cfg.leadFixed || n !== v.lead).map((n) => h('label', { class: 'jp-check' }, h('input', { type: 'checkbox', onchange: (e) => { if (e.target.checked) v.panel.add(n); else v.panel.delete(n) } }), n)))) : null),
    h('section', { class: 'sp-sec' }, h('h4', { text: '4. Times' }), modeBox, textBox,
      cfg.canEmail !== false ? h('label', { class: 'jp-check' }, h('input', { type: 'checkbox', checked: v.email ? true : null, onchange: (e) => { v.email = e.target.checked } }), 'Email the candidates') : null))

  // ---- the preview: the day as it will run ----
  function drawPreview() {
    const ts = times()
    const sel = selected()
    const head = v.mode === 'fixed'
      ? (() => {
        const given = [...v.assign.values()].length, left = sel.length - given
        return h('div', { class: 'sp-sum' },
          h('b', { text: `${ts.length} ${ts.length === 1 ? 'time' : 'times'} · ${given} of ${sel.length} candidates placed` }),
          left > 0 ? h('span', { class: 'jp-warn', text: ts.length < sel.length ? `${sel.length - ts.length} more ${sel.length - ts.length === 1 ? 'time is' : 'times are'} needed: add a day, lengthen the day or shorten the interviews.` : `${left} still without a time.` }) : null,
          h('div', { class: 'jp-row' }, btn(cfg, 'quiet', { class: cfg.btn.small, onclick: () => { autoFill(); drawPreview(); drawFoot() } }, 'Fill in automatically'),
            btn(cfg, 'quiet', { class: cfg.btn.small, onclick: () => { v.assign = new Map(); v.manual = true; drawPreview(); drawFoot() } }, 'Clear')))
      })()
      : h('div', { class: 'sp-sum' }, h('b', { text: `${ts.length} ${ts.length === 1 ? 'time' : 'times'} for ${sel.length} ${sel.length === 1 ? 'candidate' : 'candidates'}` }),
        ts.length < sel.length ? h('span', { class: 'jp-warn', text: 'Fewer times than candidates: some won’t find a free time.' }) : h('span', { class: 'jp-fine', text: ts.length > sel.length * 1.5 ? 'Plenty of choice.' : 'Each time can be taken once.' }))
    const days = [...new Set(ts.map((t) => t.date))]
    const brk = (v.breaks || []).filter((b) => b.from && b.to)
    fill(right, head, ts.length ? h('div', { class: 'sp-days-list' }, ...days.map((d) => {
      const rows = ts.filter((t) => t.date === d).map((t) => ({ t, at: toMin(t.time) }))
      brk.forEach((b) => rows.push({ brk: b, at: toMin(b.from) }))
      rows.sort((a, b) => a.at - b.at)
      return h('section', { class: 'sp-day' }, h('h5', { text: dayLabel(d) }), h('ol', {}, ...rows.map((r) => r.brk
        ? h('li', { class: 'sp-brk' }, h('span', { class: 'sp-time', text: `${r.brk.from}–${r.brk.to}` }), h('span', { text: 'Break' }))
        : h('li', {}, h('span', { class: 'sp-time', text: `${r.t.time}–${toTime(r.at + Number(v.minutes || 45))}` }),
          v.mode === 'fixed' ? h('select', { 'aria-label': `Candidate at ${r.t.time}`, onchange: (e) => {
            const k = key(r.t), ref = e.target.value
            for (const [kk, rr] of [...v.assign]) if (rr === ref) v.assign.delete(kk) // one time each
            if (ref) v.assign.set(k, ref); else v.assign.delete(k)
            v.manual = true; drawPreview(); drawFoot()
          } }, h('option', { value: '', text: '— free —' }), ...sel.map((p) => h('option', { value: p.ref, text: p.name, selected: v.assign.get(key(r.t)) === p.ref ? true : null })))
            : h('span', { class: 'jp-fine', text: 'Open to choose' })))))
    })) : h('p', { class: 'jp-fine', text: 'No times yet: add a day and check the hours.' }))
  }
  function drawFoot() {
    const ts = times()
    const n = v.mode === 'fixed' ? v.assign.size : ts.length
    const label = v.mode === 'fixed' ? `Schedule ${n} ${n === 1 ? 'interview' : 'interviews'}` : `Offer ${ts.length} times to ${v.sel.size} ${v.sel.size === 1 ? 'candidate' : 'candidates'}`
    fill(foot, h('span', { class: 'jp-fine', text: 'Times are Nairobi time.' }), h('span', { class: 'jp-grow' }),
      btn(cfg, 'quiet', { onclick: () => close() }, 'Cancel'),
      btn(cfg, 'primary', { disabled: n && v.sel.size ? null : true, onclick: (e) => send(e.currentTarget) }, label))
  }
  async function send(b) {
    status.hidden = true
    const ts = times()
    const fixed = v.mode === 'fixed'
    if (fixed && ts.length > (cfg.max || 60)) { status.textContent = `At most ${cfg.max || 60} times at once.`; status.hidden = false; return }
    if (!fixed && ts.length > (cfg.max || 60)) { status.textContent = `That makes ${ts.length} times; offer at most ${cfg.max || 60}. Remove a day or set “Most a day”.`; status.hidden = false; return }
    const list = fixed ? ts.filter((t) => v.assign.has(key(t))).map((t) => ({ ...t, ref: v.assign.get(key(t)) })) : ts
    const payload = { job_id: v.job, mode: v.mode, format: v.format, location: v.location, link: v.autoLink && v.format === 'virtual' ? '' : v.link, autoLink: v.format === 'virtual' && v.autoLink,
      minutes: v.minutes, lead: v.lead, panel: [...v.panel], round: v.round, refs: fixed ? list.map((t) => t.ref) : [...v.sel], times: list, email: v.email, text: v.text }
    const label = b.textContent
    b.disabled = true; b.textContent = 'Please wait…'
    try {
      const out = await cfg.call(cfg.paths.plan, payload)
      close()
      const r = out.result || out
      cfg.toast(fixed ? `${r.booked} ${r.booked === 1 ? 'interview' : 'interviews'} scheduled${r.emailed ? ` · ${r.emailed} emailed` : ''}${r.failed?.length ? ` · ${r.failed[0]}` : ''}`
        : `${r.slots} times offered to ${r.invited} ${r.invited === 1 ? 'candidate' : 'candidates'}${r.emailed ? ` · ${r.emailed} emailed` : ''}${r.failed?.length ? ` · ${r.failed[0]}` : ''}`, !!r.failed?.length)
      cfg.after(out)
    } catch (x) { status.textContent = x.message; status.hidden = false; b.disabled = false; b.textContent = label }
  }
  drawDays(); drawBreaks(); drawWhere(); drawMode(); loadPeople(); drawFoot()
}

// ---------- calendars ----------

const stamp = (date, time, plus = 0) => new Date(new Date(`${date}T${time || '00:00'}:00+03:00`).getTime() + plus * 60e3).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const icsEsc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** "Add to calendar" for one interview. ev: { title, date, time, minutes, location, details, uid } */
export function calendarLinks(ev, cls = '') {
  const end = stamp(ev.date, ev.time, ev.minutes || 45), start = stamp(ev.date, ev.time)
  const g = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(ev.title)}&dates=${start}/${end}&details=${encodeURIComponent(ev.details || '')}&location=${encodeURIComponent(ev.location || '')}`
  const iso = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:00Z`
  const o = `https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=${encodeURIComponent(ev.title)}&startdt=${iso(start)}&enddt=${iso(end)}&body=${encodeURIComponent(ev.details || '')}&location=${encodeURIComponent(ev.location || '')}`
  const ics = () => {
    const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Avenyra Global//Portal//EN', 'BEGIN:VEVENT', `UID:${ev.uid || `${start}-${Math.random().toString(16).slice(2)}`}@avenyraglobal.com`,
      `DTSTAMP:${stamp(todayStr(), nairobiNow().slice(11, 16))}`, `DTSTART:${start}`, `DTEND:${end}`, `SUMMARY:${icsEsc(ev.title)}`, ev.location ? `LOCATION:${icsEsc(ev.location)}` : '',
      ev.details ? `DESCRIPTION:${icsEsc(ev.details)}` : '', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n')
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/calendar' })), download: 'interview.ics' })
    document.body.append(a); a.click(); a.remove()
  }
  return h('span', { class: `cal-links ${cls}`.trim() },
    h('a', { href: g, target: '_blank', rel: 'noopener', title: 'Add to Google Calendar', text: 'Google' }),
    h('a', { href: o, target: '_blank', rel: 'noopener', title: 'Add to Outlook', text: 'Outlook' }),
    h('button', { type: 'button', class: 'linkish', title: 'Download for Apple Calendar or any other', onclick: ics, text: '.ics' }))
}

/**
 * Calendar sync: one private address that Google Calendar, Outlook or Apple Calendar subscribe to.
 * cfg: { call(path, body?, method), path, btn, toast, confirm(text) → Promise<boolean>, who }
 */
export function calendarSync(cfg) {
  const box = h('div', { class: 'jp jp-stack cal-sync' })
  const draw = (url) => {
    if (!url) {
      fill(box, h('p', { class: 'jp-muted', text: `Your interviews in your own calendar app: they appear by themselves and stay up to date${cfg.who ? ` (${cfg.who})` : ''}.` }),
        h('div', { class: 'jp-row' }, btn(cfg, 'primary', { onclick: async (e) => { const r = await go(e.currentTarget, {}); if (r) draw(r.url) } }, 'Turn on calendar sync')))
      return
    }
    const https = url, webcal = url.replace(/^https?:/, 'webcal:')
    const input = h('input', { value: https, readonly: true, onfocus: (e) => e.target.select(), 'aria-label': 'Your calendar address' })
    fill(box,
      h('p', { class: 'jp-muted', text: 'Add this address to your calendar once. New interviews, changes and cancellations follow by themselves (calendar apps check every few hours).' }),
      h('div', { class: 'jp-row cal-btns' },
        h('a', { class: cfg.btn.primary, href: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`, target: '_blank', rel: 'noopener' }, 'Add to Google Calendar'),
        h('a', { class: cfg.btn.quiet, href: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent('Interviews')}`, target: '_blank', rel: 'noopener' }, 'Add to Outlook'),
        h('a', { class: cfg.btn.quiet, href: webcal }, 'Apple Calendar')),
      h('div', { class: 'jp-row' }, input, btn(cfg, 'quiet', { class: cfg.btn.small, onclick: async () => { try { await navigator.clipboard.writeText(https); cfg.toast('Copied') } catch { input.select() } } }, 'Copy')),
      h('p', { class: 'jp-fine', text: 'Keep this address private: anyone with it can see your interview times and candidates’ names.' }),
      h('div', { class: 'jp-row' },
        btn(cfg, 'quiet', { class: cfg.btn.small, onclick: async (e) => { if (!(await cfg.confirm('Make a new address? The old one stops working: calendars using it need the new one.'))) return; const r = await go(e.currentTarget, { reset: true }); if (r) { draw(r.url); cfg.toast('New address made. Add it to your calendar again.') } } }, 'New address'),
        btn(cfg, 'quiet', { class: cfg.btn.small, onclick: async (e) => { if (!(await cfg.confirm('Turn off calendar sync? Your calendar stops getting interviews from here.'))) return; const r = await go(e.currentTarget, { off: true }); if (r) draw(null) } }, 'Turn off')))
  }
  const go = async (b, body) => { b.disabled = true; try { return await cfg.call(cfg.path, body, 'POST') } catch (x) { cfg.toast(x.message, true); return null } finally { if (b.isConnected) b.disabled = false } }
  fill(box, h('p', { class: 'jp-fine', text: 'Loading…' }))
  cfg.call(cfg.path, null, 'GET').then((r) => draw(r.url)).catch((x) => fill(box, h('p', { class: 'jp-error', text: x.message })))
  return box
}

// ---------- report emails ----------

/**
 * Daily, weekly and monthly reports by email. cfg: { value: { daily, weekly, monthly, recipients, csv },
 * save(value) → Promise, editable, csv (offer the spreadsheet option), contents (what a report has), btn, toast, readOnlyNote }
 */
export function reportSchedule(cfg) {
  const d = { daily: false, weekly: false, monthly: false, recipients: [], csv: false, ...(cfg.value || {}) }
  d.recipients = [...(d.recipients || [])]
  const off = cfg.editable ? null : true
  const msg = h('span', { class: 'jp-fine', role: 'status' })
  return h('div', { class: 'jp jp-stack' },
    h('div', { class: 'jp-stack-sm' }, ...[['daily', 'Every day', 'yesterday’s numbers'], ['weekly', 'Every Monday', 'the past week'], ['monthly', 'On the 1st', 'the past month']].map(([k, t, s]) =>
      h('label', { class: 'jp-check' }, h('input', { type: 'checkbox', disabled: off, checked: d[k] ? true : null, onchange: (e) => { d[k] = e.target.checked } }), h('span', {}, h('b', { text: t }), h('span', { class: 'jp-fine', text: ` · ${s}` }))))),
    field('Send to', h('textarea', { rows: 2, disabled: off, value: d.recipients.join('\n'), placeholder: 'One email address per line', oninput: (e) => { d.recipients = e.target.value.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean) } }), cfg.contents),
    cfg.csv ? h('label', { class: 'jp-check' }, h('input', { type: 'checkbox', disabled: off, checked: d.csv ? true : null, onchange: (e) => { d.csv = e.target.checked } }), 'Attach the candidate list as a spreadsheet (CSV)') : null,
    h('p', { class: 'jp-fine', text: 'Sent at about 08:00, Nairobi time.' }),
    cfg.editable ? h('div', { class: 'jp-row' }, btn(cfg, 'primary', { class: cfg.btn.small, onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true
      try { await cfg.save(d); msg.textContent = 'Saved.'; cfg.toast('Report emails saved') } catch (x) { cfg.toast(x.message, true) } finally { b.disabled = false }
    } }, 'Save'), msg) : h('p', { class: 'jp-fine', text: cfg.readOnlyNote || 'You can’t change this.' }))
}
