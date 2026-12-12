// Employer settings that are still being built: notifications, the careers page, scorecards, offer
// letters, the AI assistant and integrations. Each section works on the page (choices, live previews),
// but nothing is saved yet: the section says so (devNote) and its save button is switched off (devSave).
// When a feature is built, swap its devSave for a real save and drop devNote; the layout stays.
import { choice, comingSoon, devNote, devSave, h, ICON, setCard, setRow, subTabs, svg, toggle } from './portal-kit.js'

const LETTER = `{date}

Dear {candidate},

Offer of employment: {position}

Following your interviews, we are pleased to offer you the position of {position} at {company}.

Your starting salary will be {salary}, and your expected start date is {start_date}. This offer is subject to satisfactory references and verification of your documents.

Please accept or decline this offer by {respond_by}, using the link in the email or your applicant account.

We look forward to welcoming you to the team.

Yours sincerely,

{signer}
{company}`

/** The choices made on these pages, kept while the portal is open (nothing is saved yet). */
const P = {
  digest: 'instant', digestAt: '08:00', include: { application: true, shared: true, interviews: true, offers: true, team: false },
  phone: '', channel: 'whatsapp', phoneEvents: { shared: true, booking: true, reply: false, offer: true }, quiet: false, quietFrom: '19:00', quietTo: '07:00', weekends: true,
  careers: { on: false, which: 'live', salary: true, apply: 'site', color: '#271E60', layout: 'list', heading: 'Join our team', search: true },
  criteria: [['Relevant experience', 2], ['Technical skills', 2], ['Communication', 1], ['Culture and values', 1], ['Motivation', 1]],
  byJob: {}, scale: '5', blind: true, required: false, verdicts: ['Strong yes', 'Yes', 'Not sure', 'No'],
  offer: { subject: 'Offer of employment: {position}', letter: LETTER, logo: true, approval: 'manager', validDays: '7', portal: true, signer: '' },
  ai: { mode: {}, approve: true, limit: '50', tone: 'warm' },
}

/**
 * The team's rules for this portal (Settings → Portals → AI & messaging on the team's side): what is
 * switched on, and the limits the choices here stay within. Set by previewSections.
 */
let POL = null
let AGENCY = ''
let polSeen = false
const MODE_ORDER = ['off', 'suggest', 'approve', 'auto']
/** A card saying the team switched this off. */
const offByTeam = (what, agency) => setCard(what, '', h('p', { class: 'fine', text: `${agency || 'Our team'} has switched this off for the employer portal. Ask them if you need it.` }))

const fmt = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const plus = (n) => new Date(Date.now() + n * 864e5)
const pick = (value, options, label, set) => choice(value, options, label, (v) => { set(v); return true })
const sw = (on, label, set) => toggle(on, label, (v) => { set(v); return true })
const sel = (value, options, set, label) => {
  const s = h('select', { 'aria-label': label }, ...options.map(([v, l]) => h('option', { value: v, text: l })))
  s.value = value
  s.addEventListener('change', () => set(s.value))
  return s
}
const iconBtn = (icon, label, on, disabled, turn = 0) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, disabled, onclick: on },
  h('span', { style: `display:grid;transform:rotate(${turn}deg)` }, svg(ICON[icon] || ICON.more, 15)))
const hours = [...Array(24)].map((_, i) => { const t = `${String(i).padStart(2, '0')}:00`; return [t, t] })

/**
 * The sections, for client.js settingsPage. ctx: { data, href(section, tab) }.
 * Each has group, key, label, icon, dev or soon, and body(tab).
 */
export function previewSections(ctx) {
  const { data } = ctx
  POL = data.policy || null
  AGENCY = data.agency
  // Start from the team's defaults, once per visit.
  if (POL && !polSeen) {
    polSeen = true
    P.digest = POL.summary.freq; P.digestAt = POL.summary.at
    P.quiet = POL.quiet.on; P.quietFrom = POL.quiet.from; P.quietTo = POL.quiet.to; P.weekends = POL.quiet.weekends
    P.ai.tone = POL.ai.tone; P.ai.approve = true; P.ai.limit = String(Math.min(Number(P.ai.limit), POL.ai.dailyLimit))
    P.channel = POL.phone.whatsapp ? 'whatsapp' : 'sms'
  }
  const live = (data.jobs || []).filter((j) => j.status === 'open')
  const jobs = live.length ? live : [{ id: 0, title: 'Customer Success Lead', location: 'Nairobi', workMode: 'Hybrid', type: 'Permanent', salary: 'KES 120,000 – 150,000', closing: null }]
  const tabs = (section, items, current) => subTabs(items, current, (k) => ctx.href(section, k))
  // A section with tabs (subTabs), shown above its content.
  const section = (key, label, icon, flag, hint, sub) => ({
    key, label, icon, [flag]: true, hint, ownTabs: true, items: sub.map((x) => [x.key, x.label, x.count]),
    body: (t) => tabs(key, sub, t),
  })
  return {
    notifications: section('notifications', 'Notifications', 'bell', 'dev', 'How and when we tell you about new things.', [
      { key: 'summary', label: 'Daily summary', body: () => summaryTab(data) },
      { key: 'phone', label: 'Phone & WhatsApp', body: phoneTab },
      { key: 'quiet', label: 'Quiet hours', body: quietTab },
    ]),
    careers: section('careers', 'Careers page', 'employer', 'dev', 'Your vacancies on your own website.', [
      { key: 'setup', label: 'Set up', body: () => careersSetup(jobs) },
      { key: 'look', label: 'Look & feel', body: () => careersLook(data, jobs) },
      { key: 'embed', label: 'Add to your website', body: () => careersEmbed(data) },
    ]),
    scorecards: section('scorecards', 'Scorecards', 'star', 'dev', 'Rate candidates on the same criteria.', [
      { key: 'criteria', label: 'Criteria', count: P.criteria.length, body: () => criteriaTab() },
      { key: 'vacancies', label: 'By vacancy', count: live.length, body: () => byVacancyTab(live) },
      { key: 'scale', label: 'Rating & decision', body: scaleTab },
    ]),
    offers: section('offers', 'Offer letters', 'file', 'dev', 'Prepare, send and track offers.', [
      { key: 'template', label: 'Letter template', body: () => offerTemplate(data, jobs) },
      { key: 'sending', label: 'Approval & sending', body: () => offerSending(data) },
      { key: 'sent', label: 'Sent offers', count: 0, body: () => offerSent() },
    ]),
    ai: section('ai', 'AI assistant', 'spark', 'soon', 'Agentic AI that does routine hiring work.', [
      { key: 'overview', label: 'Overview', body: aiOverview },
      { key: 'tasks', label: 'What it can do', body: aiTasks },
      { key: 'controls', label: 'Controls', body: aiControls },
    ]),
    integrations: section('integrations', 'Integrations', 'plug', 'dev', 'Connect the tools you already use.', [
      { key: 'mail', label: 'Email & calendar', body: () => integrations(MAIL_APPS) },
      { key: 'hr', label: 'HR & payroll', body: () => integrations(HR_APPS) },
      { key: 'api', label: 'API', body: () => apiTab(data) },
    ]),
    soon: { key: 'more', label: 'Coming soon', icon: 'clock', soon: true, body: () => soonTab(ctx) },
  }
}

// ---------- notifications ----------

function summaryTab(data) {
  if (POL && !POL.summary.on) return offByTeam('Daily summary', AGENCY)
  const box = h('div', { class: 'preview-box' })
  const draw = () => {
    const rows = [
      P.include.application && ['New applications', '12 people applied to 2 vacancies'],
      P.include.shared && ['Shared with you', '3 candidates shortlisted by our team'],
      P.include.interviews && ['Interviews today', '2 booked: 10:00 and 14:30'],
      P.include.offers && ['Offers', '1 waiting for the candidate’s answer'],
      P.include.team && ['Your team', 'Two colleagues added 5 notes'],
    ].filter(Boolean)
    box.replaceChildren(h('span', { class: 'fine', text: 'The email, as it would look' }),
      h('div', { class: 'letter', style: 'font-family: inherit; white-space: normal' },
        h('div', { class: 'letter-head' }, `Your hiring summary · ${fmt(new Date())}`),
        P.digest === 'instant' ? h('p', { class: 'muted', text: 'You get one email each time something happens. Choose “Once a day” to get one summary instead.' })
          : rows.length ? h('div', {}, ...rows.map(([t, d]) => h('div', { class: 'score-row' }, h('span', {}, h('b', { text: t }), h('br'), h('small', { text: d })), h('span', { class: 'pill xs', text: 'Open' }))))
            : h('p', { class: 'muted', text: 'Nothing chosen to include.' }),
        h('p', { class: 'fine', style: 'margin-top:12px', text: `Sent to ${data.me.mail?.to || data.me.email}${P.digest === 'daily' ? ` every day at ${P.digestAt}` : P.digest === 'weekly' ? ` on Mondays at ${P.digestAt}` : ''}.` })))
  }
  draw()
  const inc = (k, label, hint) => setRow(label, hint, sw(P.include[k], label, (v) => { P.include[k] = v; draw() }))
  return h('div', { class: 'stack' }, devNote('One email a day with everything new, instead of an email for each thing. You can try the options; they are not saved yet.'),
    setCard('How often', 'For the alerts you chose under Email & calendar.',
      setRow('Send me', 'Each alert as it happens, or one summary.', pick(P.digest, [['instant', 'As it happens'], ['daily', 'Once a day'], ['weekly', 'Once a week']], 'How often', (v) => { P.digest = v; draw() })),
      setRow('At', 'Nairobi time.', sel(P.digestAt, hours.slice(5, 20), (v) => { P.digestAt = v; draw() }, 'Time'))),
    h('div', { class: 'set-split' },
      setCard('What to include', '',
        inc('application', 'New applications', 'Only if you see every applicant.'), inc('shared', 'Candidates shared with you', ''),
        inc('interviews', 'Today’s interviews', ''), inc('offers', 'Offers and answers', ''), inc('team', 'What your team did', 'Notes, ratings and stage moves.')),
      box),
    devSave('Save summary'))
}

function phoneTab() {
  if (POL && (!POL.phone.on || (!POL.phone.whatsapp && !POL.phone.sms))) return offByTeam('Phone & WhatsApp alerts', AGENCY)
  const ev = (k, label) => POL && !POL.phone.events[k] ? null : setRow(label, '', sw(P.phoneEvents[k], label, (v) => { P.phoneEvents[k] = v }))
  const channels = [['whatsapp', 'WhatsApp'], ['sms', 'SMS']].filter(([k]) => !POL || POL.phone[k])
  const num = h('input', { type: 'tel', value: P.phone, placeholder: '+254 7…', 'aria-label': 'Mobile number', oninput: (e) => { P.phone = e.target.value } })
  return h('div', { class: 'stack' }, devNote('Short alerts on your phone, by WhatsApp or SMS.'),
    setCard('Your phone', 'We send short alerts only, never candidates’ personal details.',
      setRow('Mobile number', 'With the country code.', num),
      setRow('Send by', '', pick(P.channel, channels, 'Send by', (v) => { P.channel = v })),
      setRow('Check it works', 'One message to the number above.', h('button', { class: 'btn quiet small', type: 'button', disabled: true }, svg(ICON.phone, 15), 'Send a test'))),
    setCard('Alert me about', '', ev('shared', 'A candidate shared with you'), ev('booking', 'An interview booked'), ev('reply', 'A candidate’s reply'), ev('offer', 'An offer accepted or declined')),
    devSave('Save phone alerts'))
}

function quietTab() {
  if (POL && !POL.quiet.ownHours) {
    return setCard('Quiet hours', `Set by ${AGENCY || 'our team'} for everyone.`,
      setRow('Pause alerts at night', '', h('span', { class: 'pill xs', text: POL.quiet.on ? `${POL.quiet.from} – ${POL.quiet.to}` : 'Off' })),
      setRow('Weekends too', '', h('span', { class: 'pill xs', text: POL.quiet.on && POL.quiet.weekends ? 'Yes' : 'No' })))
  }
  return h('div', { class: 'stack' }, devNote('No emails or phone alerts in the hours you choose; they wait until the morning.'),
    setCard('Quiet hours', 'Applies to emails and phone alerts. Reports and calendar invitations still arrive.',
      setRow('Pause alerts at night', '', sw(P.quiet, 'Quiet hours', (v) => { P.quiet = v })),
      setRow('From', '', sel(P.quietFrom, hours, (v) => { P.quietFrom = v }, 'From')),
      setRow('Until', '', sel(P.quietTo, hours, (v) => { P.quietTo = v }, 'Until')),
      setRow('Weekends too', 'Hold alerts on Saturdays and Sundays.', sw(P.weekends, 'Weekends', (v) => { P.weekends = v }))),
    devSave('Save quiet hours'))
}

// ---------- careers page ----------

function careersSetup(jobs) {
  const c = P.careers
  return h('div', { class: 'stack' }, devNote('Show your live vacancies on your own website, always up to date. Applications come straight to this portal.'),
    setCard('Your careers page', '',
      setRow('Show our vacancies', 'Turn on, then add the code to your website.', sw(c.on, 'Show our vacancies', (v) => { c.on = v })),
      setRow('Which vacancies', `${jobs.length} live now.`, pick(c.which, [['live', 'All live'], ['chosen', 'Ones I choose']], 'Which vacancies', (v) => { c.which = v })),
      setRow('Show salaries', 'When the vacancy has one.', sw(c.salary, 'Show salaries', (v) => { c.salary = v })),
      setRow('Search box', 'For when you have many vacancies.', sw(c.search, 'Search box', (v) => { c.search = v })),
      setRow('Apply on', 'Where the Apply button goes.', pick(c.apply, [['site', 'Our job page'], ['popup', 'A window on your site']], 'Apply on', (v) => { c.apply = v }))),
    devSave('Save careers page'))
}

function careersLook(data, jobs) {
  const c = P.careers
  const box = h('div', { class: 'preview-box' })
  const draw = () => box.replaceChildren(h('span', { class: 'fine', text: 'Preview on your website' }),
    h('div', { class: 'cw' },
      h('div', { class: 'cw-head', style: `background:${c.color}`, text: c.heading || 'Vacancies' }),
      c.search ? h('div', { style: 'padding:12px 12px 0' }, h('input', { placeholder: 'Search vacancies', disabled: true, 'aria-label': 'Search vacancies (preview)' })) : null,
      h('div', { class: `cw-list${c.layout === 'cards' ? ' cards' : ''}` }, ...jobs.slice(0, 4).map((j) => h('div', { class: 'cw-job' },
        h('b', { text: j.title }), h('small', { text: [j.location, j.workMode, j.type].filter(Boolean).join(' · ') }),
        c.salary && j.salary ? h('small', { text: j.salary }) : null,
        h('span', { class: 'cw-apply', style: `background:${c.color}`, text: 'Apply' })))),
      h('div', { class: 'cw-foot', text: `${data.company.name} · vacancies by ${data.agency}` })))
  draw()
  const color = h('input', { type: 'color', value: c.color, 'aria-label': 'Colour', style: 'width:56px;height:34px;padding:2px', oninput: (e) => { c.color = e.target.value; draw() } })
  const heading = h('input', { value: c.heading, maxlength: 60, 'aria-label': 'Heading', oninput: (e) => { c.heading = e.target.value; draw() } })
  return h('div', { class: 'stack' }, devNote(),
    h('div', { class: 'set-split' },
      setCard('Look & feel', 'Match your website.',
        setRow('Heading', '', heading),
        setRow('Colour', 'Your brand colour.', color),
        setRow('Layout', '', pick(c.layout, [['list', 'List'], ['cards', 'Cards']], 'Layout', (v) => { c.layout = v; draw() })),
        setRow('Search box', '', sw(c.search, 'Search box', (v) => { c.search = v; draw() })),
        setRow('Salaries', '', sw(c.salary, 'Salaries', (v) => { c.salary = v; draw() }))),
      box),
    devSave('Save look'))
}

function careersEmbed(data) {
  const code = `<div id="avenyra-jobs"></div>\n<script src="${location.origin}/careers/your-company-key.js" async></script>`
  return h('div', { class: 'stack' }, devNote('Your personal code is created when the careers page is switched on.'),
    setCard('Add to your website', 'Paste this where the vacancies should appear, on any website: WordPress, Wix, Squarespace or your own.',
      h('div', { class: 'set-pad' }, h('pre', { class: 'code-box', text: code })),
      h('div', { class: 'set-foot' }, h('span', { class: 'fine', text: 'Or link to your own page on our site instead.' }),
        h('button', { class: 'btn quiet', type: 'button', disabled: true, text: 'Copy link' }), h('button', { class: 'btn primary', type: 'button', disabled: true, text: 'Copy code' }))),
    setCard('Not technical?', '', setRow('Send it to your web developer', 'We email them the code and how to add it.', h('input', { type: 'email', placeholder: 'developer@company.com', 'aria-label': 'Developer email' }),
      h('button', { class: 'btn quiet small', type: 'button', disabled: true, text: 'Send' }))),
    h('p', { class: 'fine', text: `Questions? ${data.agency} can add it for you.` }))
}

// ---------- scorecards ----------

function criteriaTab() {
  const list = h('div', { class: 'set-list' })
  const view = h('div', { class: 'preview-box' })
  const max = () => Number(P.scale)
  const drawView = () => view.replaceChildren(h('span', { class: 'fine', text: 'What each reviewer fills in' }),
    h('div', { class: 'letter', style: 'font-family: inherit; white-space: normal' },
      h('div', { class: 'letter-head' }, 'Scorecard · Sample Candidate'),
      ...P.criteria.filter(([n]) => n.trim()).map(([n, w], i) => h('div', { class: 'score-row' },
        h('span', {}, n, w > 1 ? h('small', { text: ` · counts ×${w}` }) : null),
        h('span', { class: 'dots' }, ...[...Array(max() === 10 ? 5 : max())].map((_, k) => h('i', { class: k < 3 + (i % 2) ? 'on' : null, text: max() === 10 ? String((k + 1) * 2) : String(k + 1) }))))),
      h('div', { class: 'verdicts' }, ...P.verdicts.map((v) => h('span', { text: v }))),
      h('textarea', { rows: 2, placeholder: 'Why? (optional)', disabled: true, style: 'margin-top:10px', 'aria-label': 'Comment (preview)' })))
  const draw = () => {
    list.replaceChildren(...P.criteria.map((row, i) => h('div', { class: 'set-item' },
      h('span', { class: 'grip', text: String(i + 1) }),
      h('input', { value: row[0], maxlength: 60, 'aria-label': `Criterion ${i + 1}`, oninput: (e) => { row[0] = e.target.value; drawView() } }),
      sel(String(row[1]), [['1', 'Normal'], ['2', 'Counts double'], ['3', 'Counts triple']], (v) => { row[1] = Number(v); drawView() }, 'Weight'),
      iconBtn('arrow', 'Move up', () => { if (i) { P.criteria.splice(i - 1, 0, P.criteria.splice(i, 1)[0]); draw() } }, !i, -90),
      iconBtn('trash', 'Remove', () => { P.criteria.splice(i, 1); draw() }, P.criteria.length < 2))),
    h('button', { class: 'btn quiet small', type: 'button', style: 'justify-self:start', disabled: P.criteria.length >= 10, onclick: () => { P.criteria.push(['', 1]); draw(); list.querySelector('.set-item:last-of-type input')?.focus() } }, svg(ICON.plus, 14), 'Add a criterion'))
    drawView()
  }
  draw()
  return h('div', { class: 'stack' }, devNote('Everyone rates candidates against the same criteria, so your team compares like with like.'),
    h('div', { class: 'set-split' }, setCard('Your company’s criteria', 'Used for every vacancy unless you set its own. Up to 10.', list), view),
    devSave('Save criteria'))
}

function byVacancyTab(live) {
  if (!live.length) return h('div', { class: 'stack' }, devNote(), setCard('By vacancy', '', h('p', { class: 'muted set-pad', text: 'When you have live vacancies, you can give each its own criteria here.' })))
  const own = (j) => P.byJob[j.id] ?? false
  return h('div', { class: 'stack' }, devNote('A vacancy can use your company’s criteria or its own, for example technical skills for an engineer.'),
    setCard('Live vacancies', '', ...live.map((j) => setRow(j.title, own(j) ? 'Its own criteria' : 'Your company’s criteria',
      pick(own(j) ? 'own' : 'company', [['company', 'Company’s'], ['own', 'Its own']], `Criteria for ${j.title}`, (v) => { P.byJob[j.id] = v === 'own' }),
      h('button', { class: 'btn quiet small', type: 'button', disabled: true, text: 'Edit' })))),
    devSave('Save'))
}

function scaleTab() {
  const verdicts = h('input', { value: P.verdicts.join(', '), 'aria-label': 'Decisions', oninput: (e) => { P.verdicts = e.target.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6) } })
  return h('div', { class: 'stack' }, devNote(),
    setCard('Rating', '',
      setRow('Scale', '', pick(P.scale, [['5', '1 to 5'], ['10', '1 to 10']], 'Scale', (v) => { P.scale = v })),
      setRow('Decisions to choose from', 'Separated by commas.', verdicts)),
    setCard('Fair reviews', '',
      setRow('Hide others’ scores until I submit', 'So no one is swayed by the first opinion.', sw(P.blind, 'Hide others’ scores', (v) => { P.blind = v })),
      setRow('Ask for a scorecard before moving to Offer', 'At least one from the team.', sw(P.required, 'Scorecard before offer', (v) => { P.required = v }))),
    devSave('Save'))
}

// ---------- offer letters ----------

const TAGS = [['{candidate}', 'Candidate’s name'], ['{first_name}', 'First name'], ['{position}', 'Position'], ['{salary}', 'Salary'], ['{start_date}', 'Start date'],
  ['{respond_by}', 'Reply by'], ['{company}', 'Company'], ['{signer}', 'Who signs'], ['{date}', 'Today’s date']]

function offerTemplate(data, jobs) {
  const o = P.offer
  const sample = { candidate: 'Jane Wanjiku', first_name: 'Jane', position: jobs[0].title, salary: 'KES 150,000 a month', start_date: fmt(plus(30)), respond_by: fmt(plus(Number(o.validDays) || 7)),
    company: data.company.name, signer: o.signer || data.me.name || 'Hiring manager', date: fmt(new Date()) }
  const fill = (t) => t.replace(/\{([a-z_]+)\}/g, (m, k) => sample[k] ?? m)
  const box = h('div', { class: 'preview-box' })
  const draw = () => box.replaceChildren(h('span', { class: 'fine', text: 'Preview with sample details' }),
    h('div', { class: 'letter' },
      o.logo ? h('div', { class: 'letter-head' }, data.company.logo ? h('img', { src: data.company.logo, alt: '' }) : null, data.company.name) : null,
      h('b', { text: fill(o.subject) }), '\n\n', fill(o.letter)))
  draw()
  const subject = h('input', { value: o.subject, maxlength: 140, 'aria-label': 'Email subject', oninput: (e) => { o.subject = e.target.value; draw() } })
  const letter = h('textarea', { rows: 16, value: o.letter, 'aria-label': 'Letter', oninput: (e) => { o.letter = e.target.value; draw() } })
  const insert = (tag) => { const a = letter.selectionStart ?? letter.value.length; letter.setRangeText(tag, a, letter.selectionEnd ?? a, 'end'); letter.focus(); o.letter = letter.value; draw() }
  return h('div', { class: 'stack' }, devNote('Prepare, send and track offer letters from the portal. The candidate accepts or declines online.'),
    h('div', { class: 'set-split' },
      setCard('Letter template', 'Click a detail to add it where your cursor is.',
        h('div', { class: 'set-form' },
          h('label', {}, h('span', { class: 'lbl', text: 'Email subject' }), subject),
          h('div', { class: 'chips' }, ...TAGS.map(([t, l]) => h('button', { type: 'button', class: 'chip-btn', title: t, text: l, onclick: () => insert(t) }))),
          h('label', {}, h('span', { class: 'lbl', text: 'Letter' }), letter),
          setRow('Company logo at the top', '', sw(o.logo, 'Logo', (v) => { o.logo = v; draw() })),
          h('div', { class: 'set-foot' }, h('button', { class: 'btn quiet small', type: 'button', onclick: () => { o.letter = LETTER; letter.value = LETTER; draw() }, text: 'Back to the standard letter' })))),
      box),
    devSave('Save template'))
}

function offerSending(data) {
  const o = P.offer
  const team = (data.team || []).filter((t) => t.role === 'manager' && t.status === 'active')
  const signer = h('input', { value: o.signer, placeholder: data.me.name || 'Name, title', 'aria-label': 'Signed by', oninput: (e) => { o.signer = e.target.value } })
  return h('div', { class: 'stack' }, devNote(),
    setCard('Who can send offers', '',
      setRow('Before an offer goes out', '', pick(o.approval, [['manager', 'Any manager sends'], ['approve', 'A second manager approves']], 'Approval', (v) => { o.approval = v })),
      setRow('Approver', 'When a second manager approves.', sel('', [['', 'Any other manager'], ...team.map((t) => [String(t.id), t.name || t.email])], () => {}, 'Approver')),
      setRow('Signed by', 'Empty: whoever sends it.', signer)),
    setCard('The candidate’s answer', '',
      setRow('Offer valid for', 'The reply-by date in the letter.', sel(o.validDays, [['3', '3 days'], ['5', '5 days'], ['7', '7 days'], ['14', '14 days']], (v) => { o.validDays = v }, 'Valid for')),
      setRow('Accept or decline online', 'A button in the email and their applicant account.', sw(o.portal, 'Online answer', (v) => { o.portal = v })),
      setRow('When accepted', '', h('span', { class: 'pill xs', text: 'Move to Hired and tell our team' }))),
    devSave('Save'))
}

function offerSent() {
  const ghost = [['Sample Candidate 4', 'Customer Success Lead', 'Waiting'], ['Sample Candidate 9', 'Finance Officer', 'Accepted'], ['Sample Candidate 12', 'Finance Officer', 'Declined']]
  return h('div', { class: 'stack' }, devNote('Every offer you send shows here, with the candidate’s answer.'),
    setCard('Sent offers', 'No offers yet. This is how the list will look.',
      h('table', { class: 'mock-table' }, h('thead', {}, h('tr', {}, ...['Candidate', 'Vacancy', 'Sent', 'Answer'].map((t) => h('th', { text: t })))),
        h('tbody', {}, ...ghost.map(([n, j, st], i) => h('tr', { class: 'ghost' }, h('td', { text: n }), h('td', { text: j }), h('td', { text: fmt(plus(-2 - i * 3)) }), h('td', {}, h('span', { class: 'pill xs', text: st }))))))))
}

// ---------- AI assistant (coming soon) ----------

const AI_TASKS = [
  ['screen', 'Screen new applicants', 'Reads each application against the vacancy and suggests a shortlist, with reasons.'],
  ['reply', 'Draft replies to candidates', 'Writes answers to candidates’ questions in your tone, for you to send.'],
  ['schedule', 'Arrange interviews', 'Finds times that suit your team and offers them to shortlisted candidates.'],
  ['chase', 'Follow up', 'Reminds candidates who haven’t chosen a time or sent their documents.'],
  ['brief', 'Weekly hiring brief', 'A short summary of what moved, what is stuck and what to do next.'],
]

function aiOverview() {
  if (POL && !POL.ai.on) return offByTeam('AI assistant', AGENCY)
  return h('div', { class: 'stack' },
    h('div', { class: 'ai-hero' }, h('span', { class: 'ai-orb' }, svg(ICON.spark, 26)),
      h('div', {}, h('h3', {}, 'Agentic AI for your hiring ', h('span', { class: 'pill soon xs', text: 'Coming soon' })),
        h('p', { text: 'An assistant that does the routine work of hiring for you: screening, replies, scheduling and follow-ups. It works inside the limits you set and asks before anything important.' }))),
    setCard('How it will work', '',
      h('ol', { class: 'ai-steps' },
        ...[['1', 'You set the goal', 'For example: shortlist 10 people for Finance Officer.'], ['2', 'It does the work', 'Reads applications, drafts messages, finds times.'],
          ['3', 'You approve', 'Nothing important is sent without your OK.'], ['4', 'You see everything', 'Each step is recorded on the candidate.']].map(([n, t, d]) => h('li', {}, h('span', { text: `STEP ${n}` }), h('b', { text: t }), d)))),
    setCard('Be the first to try it', '', setRow('Join the early access list', 'We’ll tell you when it’s ready for your company.', h('button', { class: 'btn primary small', type: 'button', disabled: true, text: 'Join early access' }))))
}

function aiTasks() {
  if (POL && !POL.ai.on) return offByTeam('AI assistant', AGENCY)
  // Each task goes only as far as the team allows: a task they switched off isn't listed.
  const allowed = (k) => { const max = POL ? MODE_ORDER.indexOf(POL.ai.tasks[k]) : 3; return [['off', 'Off'], ['suggest', 'Suggest'], ['approve', 'With my OK'], ['auto', 'On its own']].filter(([m]) => MODE_ORDER.indexOf(m) <= max) }
  return h('div', { class: 'stack' }, devNote('Choose, for each task, whether the assistant only suggests, acts after your OK, or acts on its own.'),
    setCard('What it can do', POL ? `${AGENCY || 'Our team'} sets how far each task can go.` : '', ...AI_TASKS.filter(([k]) => !POL || POL.ai.tasks[k] !== 'off').map(([k, t, d]) => setRow(t, d,
      pick(allowed(k).some(([m]) => m === P.ai.mode[k]) ? P.ai.mode[k] : 'off', allowed(k), t, (v) => { P.ai.mode[k] = v })))),
    devSave('Save'))
}

function aiControls() {
  if (POL && !POL.ai.on) return offByTeam('AI assistant', AGENCY)
  const lockedPill = (t) => h('span', { class: 'pill xs', text: t })
  const cap = POL ? POL.ai.dailyLimit : 250
  const TONES = { warm: 'Warm', formal: 'Formal', brief: 'Brief' }
  return h('div', { class: 'stack' }, devNote(),
    setCard('Limits', POL ? `The assistant never goes beyond these. ${AGENCY || 'Our team'} sets the outer limits.` : 'The assistant never goes beyond these.',
      setRow('Ask me before emailing candidates', POL?.ai.approveEmails ? `Always on: set by ${AGENCY || 'our team'}.` : 'Recommended.',
        POL?.ai.approveEmails ? lockedPill('Always on') : sw(P.ai.approve, 'Ask before emailing', (v) => { P.ai.approve = v })),
      setRow('Most actions a day', POL ? `Up to ${cap}.` : '', sel(P.ai.limit, [['20', '20'], ['50', '50'], ['100', '100'], ['250', '250']].filter(([n]) => Number(n) <= cap), (v) => { P.ai.limit = v }, 'Daily limit')),
      setRow('Tone of messages', POL && !POL.ai.ownTone ? `Set by ${AGENCY || 'our team'}.` : '',
        POL && !POL.ai.ownTone ? lockedPill(TONES[POL.ai.tone]) : pick(P.ai.tone, [['warm', 'Warm'], ['formal', 'Formal'], ['brief', 'Brief']], 'Tone', (v) => { P.ai.tone = v }))),
    setCard('Privacy', '', setRow('Candidates’ data', 'Used only for your vacancies, never to train AI models.', h('span', { class: 'pill xs', text: 'Always on' }))),
    devSave('Save'))
}

// ---------- integrations ----------

const MAIL_APPS = [['G', '#EA4335', 'Gmail', 'Send messages from your own Gmail address.'], ['O', '#0A64C9', 'Outlook / Microsoft 365', 'Send from your Outlook address.'],
  ['C', '#1A73E8', 'Google Calendar (two-way)', 'See your free time when scheduling.'], ['T', '#4B53BC', 'Microsoft Teams', 'Teams links for video interviews.']]
const HR_APPS = [['B', '#2E7D32', 'BambooHR', 'Send hired candidates to your HR system.'], ['W', '#F57C00', 'Workpay', 'Payroll and onboarding in Kenya.'],
  ['S', '#6A1B9A', 'Sage HR', 'People records and leave.'], ['X', '#455A64', 'Spreadsheet sync', 'A live Google Sheet of your candidates.']]

function integrations(apps) {
  return h('div', { class: 'stack' }, devNote('Connections to the tools you already use.'),
    setCard('Connect', '', h('div', { class: 'int-grid' }, ...apps.map(([l, c, n, d]) => h('div', { class: 'int-card' },
      h('span', { class: 'int-logo', style: `background:${c}`, text: l }), h('span', {}, h('b', { text: n }), h('small', { text: d })),
      h('button', { class: 'btn quiet small', type: 'button', disabled: true, text: 'Connect' }))))))
}

function apiTab(data) {
  return h('div', { class: 'stack' }, devNote('For your developers: your vacancies and candidates in your own systems.'),
    setCard('API keys', 'Keys let your systems read your vacancies and candidates. Keep them secret.',
      h('table', { class: 'mock-table' }, h('thead', {}, h('tr', {}, ...['Name', 'Can', 'Created', ''].map((t) => h('th', { text: t })))),
        h('tbody', {}, h('tr', { class: 'ghost' }, h('td', { text: 'HR system' }), h('td', { text: 'Read vacancies and candidates' }), h('td', { text: fmt(new Date()) }), h('td', { text: '••••' })))),
      h('div', { class: 'set-foot' }, h('button', { class: 'btn primary', type: 'button', disabled: true }, svg(ICON.plus, 14), 'Create a key'))),
    setCard('Webhooks', 'We call your address when something happens, such as a new application.',
      setRow('Address', '', h('input', { type: 'url', placeholder: 'https://your-system.com/hooks/hiring', 'aria-label': 'Webhook address' }), h('button', { class: 'btn quiet small', type: 'button', disabled: true, text: 'Save' }))),
    h('p', { class: 'fine', text: `Documentation comes with the first key. Questions: ${data.contactEmail}` }))
}

// ---------- coming soon ----------

function soonTab(ctx) {
  const go = (key, label = 'Preview') => h('a', { class: 'soon-go', href: ctx.href(key), text: `${label} →` })
  const items = [
    ['spark', 'Agentic AI', 'An assistant that screens applicants, drafts replies, arranges interviews and follows up, with your approval.', 'ai'],
    ['star', 'Scorecards', 'Rate every candidate against the same criteria, as a team.', 'scorecards'],
    ['file', 'Offer letters', 'Prepare, send and track offer letters from the portal.', 'offers'],
    ['employer', 'Careers page for your website', 'Show your live vacancies on your own site.', 'careers'],
    ['phone', 'WhatsApp and SMS alerts', 'Hear about new candidates on your phone.', 'notifications/phone'],
    ['bell', 'Daily summary', 'One email a day with everything new.', 'notifications/summary'],
    ['plug', 'API and integrations', 'Connect your HR system, Gmail or Outlook.', 'integrations'],
  ]
  const pv = POL?.previews
  const off = (k) => POL && ((k === 'ai' && !POL.ai.on) || (k.startsWith('notifications/phone') && !POL.phone.on) || (k === 'notifications/summary' && !POL.summary.on) || (pv && pv[k] === false))
  const shown = items.filter((x) => !off(x[3]))
  const list = comingSoon(shown.map(([i, t, d]) => [i, t, d]))
  ;[...list.children].forEach((li, i) => li.querySelector('span:last-child')?.append(go(shown[i][3])))
  return setCard('On the way', 'We’re building these next. Each has a preview you can look around. Tell us which matter most to you.', list,
    h('div', { class: 'set-foot' }, h('a', { class: 'btn quiet small', href: `mailto:${ctx.data.contactEmail}?subject=${encodeURIComponent(`${ctx.data.company.name}: features we would like`)}`, text: 'Tell us what you need' })))
}
