// Posting vacancies: one module for the staff site (app.js) and the employer portal (client.js).
// The "Post a job" chooser, Quick post, reading an advert from a document, and importing several
// vacancies from a spreadsheet all live here, so a change is made once and both sides get it.
// Each side passes an adapter (cfg) saying where to send things and what the person may do:
//   cfg.call(path, body, method)  sends JSON (POST, or PUT to change a vacancy); resolves to the answer, throws with a message
//   cfg.paths                 { create, extract, import } and, to change a vacancy, update(id)
//   cfg.lists()               { employmentTypes, workModes, departments, locations, fields, aiAssist }
//   cfg.btn                   button classes: { primary, quiet, small, link }
//   cfg.icon(name)            an icon: rocket, briefcase, file, download
//   cfg.toast(text, bad)      a short message
//   cfg.canPublish            true: "Publish now"; false: "Send for approval" (or cfg.sendLabel)
//   cfg.draft(payload, id)    keeps an unfinished vacancy; resolves to { id }
//   cfg.after(kind, out)      after 'created', 'updated', 'draft' or 'imported'
//   cfg.extra()               fields added to every vacancy sent (optional)
//   cfg.assist(d)             "Write it for me" (optional)
//   cfg.full(prefill)         opens a fuller builder (optional)
//   cfg.columns               spreadsheet columns this side may import (optional: all)
//   cfg.jobLink(row)          a link to an imported vacancy (optional)
//   cfg.notes                 { review, sheetPublish, sheetDraft, ai } wording (optional)
import { bufToBase64, csvToRows, docxToText, readAsBuffer, readAsText, sheetDate, xlsxToRows } from './files.js'

// ---------- small helpers (own copies, so the module works in either app) ----------

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue
    if (k === 'class') el.className = v
    else if (k === 'text') el.textContent = v
    else if (k === 'value') el.value = v
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)))
  if (tag === 'select' && attrs.value != null) el.value = attrs.value
  return el
}
export const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((c) => c != null && c !== false))
const opts = (list, value, empty) => [empty != null ? h('option', { value: '', text: empty }) : null,
  ...[...new Set([...(list || []), ...(value ? [value] : [])])].map((x) => h('option', { value: x, text: x, selected: x === value ? true : null }))]
const field = (label, el, hint) => h('label', { class: 'jp-field' }, h('span', { class: 'jp-lbl' }, label), el, hint ? h('span', { class: 'jp-fine', text: hint }) : null)
const today = (days = 0) => { const d = new Date(Date.now() + 3 * 3600e3); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10) }
const short = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const btn = (cfg, kind, attrs, ...kids) => h('button', { type: 'button', ...attrs, class: [cfg.btn[kind] ?? '', attrs.class ?? ''].join(' ').trim() }, ...kids)

/** A dialog. Returns close(). */
export function openDialog(title, body, wide = false) {
  const prev = document.activeElement
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); if (prev && prev.isConnected) prev.focus() }
  const onKey = (e) => { if (e.key === 'Escape') close() }
  const wrap = h('div', { class: 'jp-wrap', onclick: (e) => { if (e.target === wrap) close() } },
    h('div', { class: `jp-modal${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'jp-head' }, h('h3', { text: title }), h('button', { class: 'jp-x', type: 'button', 'aria-label': 'Close', onclick: () => close(), text: '✕' })),
      h('div', { class: 'jp-body' }, body)))
  document.body.append(wrap)
  document.addEventListener('keydown', onKey)
  wrap.querySelector('.jp-body input, .jp-body button, .jp-body select, .jp-body textarea')?.focus()
  return close
}

// ---------- the vacancy fields ----------

/** Every field a vacancy can carry from an import or a copy (camelCase, as the server reads them). */
export const JOB_KEYS = ['title', 'ref', 'field', 'department', 'location', 'employmentType', 'workMode', 'reportingLine', 'closingDate', 'salary', 'openings',
  'summary', 'description', 'responsibilities', 'qualifications', 'education', 'experience', 'skills', 'competencies', 'certifications', 'benefits',
  'applyMethod', 'applyUrl', 'applyEmail', 'applyCv', 'applyForward', 'applyHook']
/** Field names from imports (camelCase) → the staff builder's keys (database names). */
export const PREFILL_KEYS = { title: 'title', ref: 'ref', field: 'field', department: 'department', location: 'location', employmentType: 'employment_type', workMode: 'work_mode',
  reportingLine: 'reporting_line', closingDate: 'closing_date', salary: 'salary', openings: 'openings', summary: 'summary', description: 'description',
  responsibilities: 'responsibilities', qualifications: 'qualifications', education: 'education', experience: 'experience', skills: 'skills',
  competencies: 'competencies', certifications: 'certifications', benefits: 'benefits',
  applyMethod: 'apply_method', applyUrl: 'apply_url', applyEmail: 'apply_email', applyCv: 'apply_cv', applyForward: 'apply_forward', applyHook: 'apply_hook' }
export const fromPrefill = (p) => Object.fromEntries(Object.entries(PREFILL_KEYS).filter(([k]) => p[k] != null && p[k] !== '').map(([k, to]) => [to, String(p[k])]))
/** A value from an import matched to one of the choices (case and wording forgiven). */
export function nearest(value, list) {
  if (!value) return ''
  const v = String(value).toLowerCase().trim()
  return (list || []).find((x) => x.toLowerCase() === v) || (list || []).find((x) => x.toLowerCase().includes(v) || v.includes(x.toLowerCase())) || String(value)
}
const LIST_COLS = ['responsibilities', 'qualifications', 'education', 'skills', 'competencies', 'certifications', 'benefits']
/** One item per line, without the bullets people paste. */
const toLines = (v) => String(v || '').split('\n').map((x) => x.replace(/^\s*([•\-*–]|\d+[.)])\s+/, '').trim()).filter(Boolean).join('\n')

// ---------- how people apply ----------

const WAYS = [
  ['portal', 'Through this portal', 'Applicants fill in the form here; you see, sort and answer them in the portal.'],
  ['link', 'On our own website or system', 'The Apply button opens your careers page or applicant system.'],
  ['email', 'By email', 'Applicants email their CV straight to you.'],
]
const CV_WAYS = [['upload', 'Upload a file'], ['link', 'A link (LinkedIn, Drive…)'], ['either', 'Either']]
const isWeb = (v) => /^https?:\/\/[^\s<>"]+\.[^\s<>"]+$/i.test(String(v || '').trim())
const isMail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim())
/** What is wrong with the way people apply, or '' (the server checks the same). get(key) reads camelCase keys. */
export function applyProblem(get) {
  const m = get('applyMethod') || 'portal'
  if (m === 'link' && !isWeb(get('applyUrl'))) return 'Enter the full address of the page where people apply, starting with https://'
  if (m === 'email' && !isMail(get('applyEmail'))) return 'Enter the email address where applications should go.'
  if (m === 'portal' && get('applyForward') && !isMail(get('applyForward'))) return 'Check the email address for the copy of each application.'
  if (m === 'portal' && get('applyHook') && !/^https:\/\//i.test(String(get('applyHook')).trim())) return 'Your system’s address must start with https://'
  return ''
}
/**
 * "How people apply": through this portal (CV as a file, a link or either; a copy by email; your own
 * system), on the employer's own page, or by email. The same in both portals. get/set use camelCase keys.
 */
export function applyOptions({ get, set, disabled = false }) {
  const detail = h('div', { class: 'jp-stack-sm' })
  const ways = h('div', { class: 'jp-ways', role: 'radiogroup', 'aria-label': 'How people apply' })
  const inp = (k, attrs) => h('input', { value: get(k) || '', disabled, oninput: (e) => set(k, e.target.value.trim()), ...attrs })
  const draw = () => {
    const m = get('applyMethod') || 'portal'
    fill(ways, ...WAYS.map(([k, title, text]) => h('button', { type: 'button', role: 'radio', class: 'jp-way', 'aria-checked': String(m === k), disabled,
      onclick: () => { set('applyMethod', k); draw() } }, h('span', { class: 'jp-way-dot' }), h('span', { class: 'jp-opt-tx' }, h('b', { text: title }), h('span', { class: 'jp-fine', text })))))
    if (m === 'link') fill(detail, field('Address of your application page *', inp('applyUrl', { type: 'url', maxlength: 500, placeholder: 'https://careers.yourcompany.com/jobs/123' }),
      'Applicants leave our site to apply there, so their applications won’t show in this portal.'))
    else if (m === 'email') fill(detail, field('Email address for applications *', inp('applyEmail', { type: 'email', maxlength: 254, placeholder: 'jobs@yourcompany.com' }),
      'The Apply button opens the applicant’s email with the job title in the subject; they attach their CV.'))
    else {
      const cv = get('applyCv') || 'upload'
      fill(detail,
        h('div', { class: 'jp-field' }, h('span', { class: 'jp-lbl', text: 'How applicants share their CV' }),
          h('div', { class: 'jp-seg', role: 'radiogroup', 'aria-label': 'How applicants share their CV' }, ...CV_WAYS.map(([k, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(cv === k), disabled, text: l,
            onclick: () => { set('applyCv', k); draw() } })))),
        h('div', { class: 'jp-grid' },
          field('Also email each application to', inp('applyForward', { type: 'email', maxlength: 254, placeholder: 'hr@yourcompany.com (optional)' }), 'A copy with the CV attached, as each one arrives.'),
          field('Also send to your own system', inp('applyHook', { type: 'url', maxlength: 500, placeholder: 'https://… (optional)' }), 'For your developers: each application is sent as JSON (a webhook).')))
    }
  }
  draw()
  return h('section', { class: 'jp-apply' },
    h('div', { class: 'jp-between' }, h('b', { text: 'How people apply' }), h('span', { class: 'jp-fine', text: 'Where applications go' })), ways, detail)
}

// ---------- "Post a job" ----------

/** The chooser: quick post, the fuller builder (where there is one), or an import. */
export function postJob(cfg) {
  const option = (ic, title, text, fn) => h('button', { class: 'jp-opt', type: 'button', onclick: () => { close(); fn() } },
    h('span', { class: 'jp-opt-ic' }, cfg.icon(ic)), h('span', { class: 'jp-opt-tx' }, h('b', { text: title }), h('span', { class: 'jp-fine', text })))
  const close = openDialog('Post a job', h('div', { class: 'jp jp-opts' },
    option('rocket', 'Quick post', 'One page: the essentials, then send. About two minutes.', () => openQuickPost(cfg)),
    cfg.full ? option('briefcase', 'Guided builder', 'Five steps with the writing assistant, application questions, screening and approval.', () => cfg.full(null)) : null,
    option('file', 'Import a job description', 'From a Word document, a PDF or pasted text. The fields are filled in for you to check.', () => openDocImport(cfg)),
    option('download', 'Import several jobs', 'From an Excel or CSV spreadsheet, one vacancy per row.', () => openSheetImport(cfg))))
}

/** Quick post: everything a vacancy needs on one page. `p` pre-fills it (camelCase keys, as from an import).
 *  o.id changes an existing vacancy; o.draftId continues a draft; o.title names the dialog. */
export function openQuickPost(cfg, p = {}, o = {}) {
  const r = cfg.lists()
  const d = { title: '', ref: '', field: '', department: '', location: r.locations?.[0] || '', employmentType: r.employmentTypes?.[0] || '', workMode: '', reportingLine: '',
    closingDate: '', openings: '', salary: '', summary: '', description: '', responsibilities: '', qualifications: '', education: '', experience: '', skills: '',
    competencies: '', certifications: '', benefits: '', applyMethod: 'portal', applyUrl: '', applyEmail: '', applyCv: 'upload', applyForward: '', applyHook: '' }
  for (const k of JOB_KEYS) if (p[k] != null && p[k] !== '') d[k] = String(p[k])
  d.employmentType = nearest(d.employmentType, r.employmentTypes); d.workMode = d.workMode ? nearest(d.workMode, r.workModes) : ''
  if (d.field) d.field = nearest(d.field, r.fields)
  let draftId = o.draftId || null
  let working = false
  const err = h('p', { class: 'jp-error', role: 'alert', hidden: true })
  const count = h('span', { class: 'jp-fine', text: `${d.summary.length}/300` })
  const set = (k) => (e) => { d[k] = e.target.value; if (k === 'summary') count.textContent = `${d.summary.length}/300` }
  const inp = (k, attrs = {}) => h('input', { value: d[k] || '', oninput: set(k), ...attrs })
  const area = (k, rows, attrs = {}) => h('textarea', { rows, value: d[k] || '', oninput: set(k), ...attrs })
  const sel = (k, list, empty) => h('select', { onchange: set(k) }, ...opts(list, d[k], empty))
  const box = h('div', { class: 'jp-stack' })
  const moreUsed = () => ['field', 'reportingLine', 'skills', 'education', 'experience', 'competencies', 'certifications', 'benefits'].some((k) => d[k])
  const draw = () => fill(box,
    field('Job title *', inp('title', { maxlength: 120, placeholder: 'For example, Payroll Officer', required: true })),
    h('div', { class: 'jp-grid' },
      field('Department', inp('department', { list: 'jp-depts', maxlength: 80 })),
      field('Location', inp('location', { list: 'jp-locs', maxlength: 120, placeholder: 'For example, Nairobi, Kenya' })),
      field('Employment type', sel('employmentType', r.employmentTypes, 'Choose…')),
      field('Work arrangement', sel('workMode', r.workModes, 'Not stated')),
      field('Closing date', inp('closingDate', { type: 'date', min: today(0) })),
      field('Positions', inp('openings', { type: 'number', min: 1, max: 999, placeholder: '1' }))),
    field('Salary (optional)', inp('salary', { maxlength: 120, placeholder: 'For example, KES 80,000 – 100,000 a month' }), 'Shown on the website as written. Leave empty to keep it private.'),
    cfg.assist ? h('div', { class: 'jp-assist' },
      h('div', { class: 'jp-between' }, h('b', { text: 'The advert' }),
        btn(cfg, 'quiet', { class: cfg.btn.small, onclick: async (e) => {
          if (!d.title.trim()) { cfg.toast('Enter the job title first.', true); return }
          e.target.disabled = true; e.target.textContent = 'Writing…'
          const res = await cfg.assist({ ...d })
          e.target.disabled = false; e.target.textContent = '✨ Write it for me'
          if (!res) return
          const lines = (v) => (Array.isArray(v) ? v.join('\n') : v || '')
          for (const k of ['summary', 'description']) if (!d[k]) d[k] = res[k] || ''
          for (const k of ['responsibilities', 'qualifications', 'skills']) if (!d[k]) d[k] = lines(res[k])
          draw(); cfg.toast(res.source === 'ai' ? 'Written by AI: check it before sending' : 'Filled from the role library: check it before sending')
        } }, '✨ Write it for me')),
      h('span', { class: 'jp-fine', text: 'Fills only the empty boxes below. Nothing is published until you choose.' })) : null,
    field(h('span', { class: 'jp-between' }, 'Short summary *', count), area('summary', 2, { maxlength: 300, placeholder: 'One or two sentences for the job card' })),
    field('About the role *', area('description', 5, { maxlength: 8000, placeholder: 'What the job is, the team, and why it matters' })),
    h('div', { class: 'jp-grid' },
      field('Key responsibilities', area('responsibilities', 5, { placeholder: 'One per line' })),
      field('Requirements', area('qualifications', 5, { placeholder: 'One per line: education, experience, licences' }))),
    applyOptions({ get: (k) => d[k], set: (k, v) => { d[k] = v } }),
    h('details', { class: 'jp-more', open: moreUsed() ? true : null },
      h('summary', {}, h('b', { text: 'More details' }), h('span', { class: 'jp-fine', text: ' career field, reporting line, skills, education, benefits…' })),
      h('div', { class: 'jp-grid' },
        field('Career field', inp('field', { list: 'jp-fields', maxlength: 80 })),
        field('Reports to', inp('reportingLine', { maxlength: 120, placeholder: 'For example, Finance Manager' })),
        field('Skills', area('skills', 4, { placeholder: 'One per line' })),
        field('Education', area('education', 4, { placeholder: 'One per line' })),
        field('Experience', area('experience', 4, { maxlength: 1000, placeholder: 'For example, 3+ years running payroll' })),
        field('Competencies', area('competencies', 4, { placeholder: 'One per line' })),
        field('Certifications and licences', area('certifications', 4, { placeholder: 'One per line' })),
        field('Benefits', area('benefits', 4, { placeholder: 'One per line' })))),
    h('datalist', { id: 'jp-depts' }, ...(r.departments || []).map((x) => h('option', { value: x }))),
    h('datalist', { id: 'jp-locs' }, ...(r.locations || []).map((x) => h('option', { value: x }))),
    h('datalist', { id: 'jp-fields' }, ...(r.fields || []).map((x) => h('option', { value: x }))))
  draw()
  const payload = () => {
    const out = { ...(cfg.extra ? cfg.extra() : {}) }
    for (const k of JOB_KEYS) out[k] = LIST_COLS.includes(k) ? toLines(d[k]) : d[k]
    if (draftId) out.draft = draftId
    return out
  }
  const save = async (kind) => {
    if (working) return
    err.hidden = true
    const full = kind === 'send' // drafts (and "the full builder") need only a title
    const problem = !d.title.trim() ? 'Enter the job title.' : full && !d.summary.trim() ? 'Add a short summary: it is shown on the job card.'
      : full && !d.description.trim() ? 'Add the “About the role” text.' : full && d.closingDate && d.closingDate < today(0) && d.closingDate !== p.closingDate ? 'The closing date has already passed.' : full ? applyProblem((k) => d[k]) : ''
    if (problem) { err.textContent = problem; err.hidden = false; return }
    working = true
    try {
      let out
      if (kind === 'draft') { out = await cfg.draft(payload(), draftId); draftId = out.id || draftId }
      else if (kind === 'full') out = await cfg.call(cfg.paths.create, { ...payload(), status: 'draft' })
      else if (o.id) out = await cfg.call(cfg.paths.update(o.id), payload(), 'PUT')
      else out = await cfg.call(cfg.paths.create, { ...payload(), status: 'open' })
      close()
      cfg.after(kind === 'send' ? (o.id ? 'updated' : 'created') : kind, out)
    } catch (x) { err.textContent = x.message; err.hidden = false } finally { working = false }
  }
  const sendLabel = o.id ? (o.updateLabel || cfg.updateLabel || 'Save changes') : cfg.canPublish ? 'Publish now' : (cfg.sendLabel || 'Send for approval')
  const close = openDialog(o.title || (o.id ? `Change: ${d.title}` : 'Quick post'), h('div', { class: 'jp jp-stack jp-quick' },
    o.note ? h('p', { class: 'jp-status ok', text: o.note }) : p.title && !o.id && !draftId ? h('p', { class: 'jp-status ok', text: 'Filled in for you. Check each box before sending.' }) : null,
    box, err,
    cfg.notes?.review ? h('p', { class: 'jp-fine', text: cfg.notes.review }) : null,
    h('div', { class: 'jp-row jp-foot' },
      cfg.full && !o.id ? h('button', { class: cfg.btn.link, type: 'button', onclick: () => save('full') }, 'More options in the full builder') : null,
      h('span', { class: 'jp-grow' }),
      cfg.draft && !o.id ? btn(cfg, 'quiet', { onclick: () => save('draft') }, draftId ? 'Save draft' : 'Save as draft') : null,
      btn(cfg, 'primary', { onclick: () => save('send') }, sendLabel))), true)
}

// ---------- one job from a document ----------

export function openDocImport(cfg) {
  const r = cfg.lists()
  let file = null
  const status = h('div', { class: 'jp-stack-sm' })
  const paste = h('textarea', { rows: 9, placeholder: 'Or paste the whole job advert here: the title, details, responsibilities, requirements…' })
  const hint = 'Word (.docx), PDF or text file, up to 8 MB'
  const fileName = h('span', { class: 'jp-fine', text: hint })
  const picker = h('input', { type: 'file', accept: '.docx,.pdf,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain', hidden: true, onchange: (e) => {
    file = e.target.files[0] || null
    fileName.textContent = file ? `${file.name} · ${Math.max(1, Math.round(file.size / 1024))} KB` : hint
    drop.classList.toggle('has-file', !!file)
  } })
  const drop = h('div', { class: 'jp-drop', role: 'button', tabindex: 0, onclick: () => picker.click(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picker.click() } },
    ondragover: (e) => { e.preventDefault(); drop.classList.add('over') }, ondragleave: () => drop.classList.remove('over'),
    ondrop: (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) { const dt = new DataTransfer(); dt.items.add(f); picker.files = dt.files; picker.dispatchEvent(new Event('change')) } } },
    cfg.icon('file'), h('b', { text: 'Choose a file or drop it here' }), fileName, picker)
  const go = btn(cfg, 'primary', { onclick: async () => {
    fill(status)
    let body
    try {
      if (file) {
        if (file.size > 8 * 1024 * 1024) throw new Error('The file is too large (the limit is 8 MB).')
        const name = file.name.toLowerCase()
        if (name.endsWith('.doc')) throw new Error('Older Word files (.doc) can’t be read. In Word, choose File → Save As → Word Document (.docx), then try again.')
        if (name.endsWith('.pdf')) body = { pdf: bufToBase64(await readAsBuffer(file)), name: file.name }
        else if (name.endsWith('.docx')) body = { text: await docxToText(await readAsBuffer(file)), name: file.name }
        else body = { text: await readAsText(file), name: file.name }
      } else if (paste.value.trim()) body = { text: paste.value }
      else throw new Error('Choose a file, or paste the job advert.')
      if (body.text !== undefined && body.text.trim().length < 20) throw new Error('There is hardly any text in this file. If it is a scanned document, paste the text instead.')
    } catch (e) { fill(status, h('p', { class: 'jp-error', role: 'alert', text: e.message })); return }
    go.disabled = true; go.textContent = 'Reading…'
    try {
      const res = await cfg.call(cfg.paths.extract, { ...body, lists: { fields: r.fields, employmentTypes: r.employmentTypes, workModes: r.workModes } })
      showFound(res)
    } catch (e) { fill(status, h('p', { class: 'jp-error', role: 'alert', text: e.message })) } finally { go.disabled = false; go.textContent = 'Read the advert' }
  } }, 'Read the advert')
  const showFound = (res) => {
    const j = res.job
    if (!j.title) j.title = (file?.name || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
    const names = { title: 'Job title', ref: 'Reference', department: 'Department', location: 'Location', employmentType: 'Employment type', workMode: 'Work arrangement', closingDate: 'Closing date',
      salary: 'Salary', openings: 'Positions', reportingLine: 'Reports to', summary: 'Summary', description: 'About the role', responsibilities: 'Responsibilities', qualifications: 'Requirements',
      education: 'Education', experience: 'Experience', skills: 'Skills', competencies: 'Competencies', certifications: 'Certifications', benefits: 'Benefits' }
    const found = Object.keys(names).filter((k) => j[k])
    const missing = ['title', 'summary', 'description', 'responsibilities', 'qualifications', 'closingDate'].filter((k) => !j[k])
    fill(status,
      h('div', { class: 'jp-found' },
        h('b', { text: j.title ? `Found: ${j.title}` : 'No job title found' }),
        h('div', { class: 'jp-chips' }, ...found.map((k) => h('span', { class: 'jp-chip ok', text: `✓ ${names[k]}` })), ...missing.map((k) => h('span', { class: 'jp-chip', text: `– ${names[k]}` }))),
        h('p', { class: 'jp-fine', text: res.source === 'ai' ? `Read by AI${res.by ? ` (${res.by})` : ''}. Check every field before sending.` : 'Read by the built-in reader, which follows the advert’s headings. Check every field before sending.' }),
        res.notice ? h('p', { class: 'jp-fine jp-warn', text: res.notice }) : null),
      h('div', { class: 'jp-row' },
        btn(cfg, 'primary', { onclick: () => { close(); openQuickPost(cfg, j) } }, 'Review and post'),
        cfg.full ? btn(cfg, 'quiet', { onclick: () => { close(); cfg.full(j) } }, 'Open in the full builder') : null))
  }
  const close = openDialog('Import a job description', h('div', { class: 'jp jp-stack' },
    h('p', { class: 'jp-muted', text: 'Use an advert you already have. The details are read into a new vacancy for you to check: nothing is sent until you choose.' }),
    drop, paste, status,
    h('div', { class: 'jp-row' }, go, h('span', { class: 'jp-fine', text: cfg.notes?.ai ?? (r.aiAssist ? 'PDFs and unusual layouts are read too.' : 'Word files and pasted text work best. For a PDF, copy its text and paste it here.') }))), true)
}

// ---------- several jobs from a spreadsheet ----------

/** Columns a spreadsheet can have, with the header names people commonly use. */
export const SHEET_COLS = [
  ['title', 'Job title', /^(job ?title|title|position( title)?|role|vacancy( title)?|post|job( name)?)$/],
  ['ref', 'Reference', /^(ref(erence)?( no\.?| number| code)?|job (ref|code|id)|vacancy (ref|no|number))$/],
  ['department', 'Department', /^(department|dept\.?|division|unit|function)$/],
  ['field', 'Career field', /^(career field|field|category|job category|sector)$/],
  ['location', 'Location', /^(location|duty station|city|town|county|work location|based in)$/],
  ['employmentType', 'Employment type', /^(employment type|job type|contract( type)?|type|terms)$/],
  ['workMode', 'Work arrangement', /^(work (mode|arrangement|model)|workplace|remote|on-?site( or remote)?)$/],
  ['openings', 'Positions', /^(openings|positions|no\.? of (positions|posts|vacancies)|number of (positions|posts|vacancies)|vacancies|headcount)$/],
  ['openingDate', 'Opening date', /^(opening date|open(s)? on|start advertising|advert date|posting date|date posted)$/],
  ['closingDate', 'Closing date', /^(closing date|close(s)?( on)?|deadline|application deadline|apply by|end date)$/],
  ['salary', 'Salary (as written)', /^(salary|pay|remuneration|compensation|salary range)$/],
  ['salaryMin', 'Salary from', /^(salary (from|min(imum)?)|min(imum)? salary|from salary|salary low)$/],
  ['salaryMax', 'Salary to', /^(salary (to|max(imum)?)|max(imum)? salary|to salary|salary high)$/],
  ['currency', 'Currency', /^(currency|ccy)$/],
  ['summary', 'Summary', /^(summary|short description|job summary|overview|purpose)$/],
  ['description', 'About the role', /^(description|job description|about (the )?(role|job)|details)$/],
  ['responsibilities', 'Responsibilities', /^((key )?responsibilities|duties|tasks)$/],
  ['qualifications', 'Requirements', /^(qualifications|requirements|minimum requirements)$/],
  ['education', 'Education', /^(education|academic (qualifications|requirements))$/],
  ['experience', 'Experience', /^(experience|years of experience|experience required)$/],
  ['skills', 'Skills', /^((key )?skills)$/],
  ['competencies', 'Competencies', /^(competencies|competences|attributes)$/],
  ['certifications', 'Certifications', /^(certifications?|licen[cs]es?|professional (membership|registration))$/],
  ['benefits', 'Benefits', /^(benefits|what we offer|perks)$/],
  ['reportingLine', 'Reports to', /^(reports to|reporting (line|to)|supervisor)$/],
  ['hiringManager', 'Hiring manager', /^(hiring manager|line manager|manager)$/],
  ['recruiter', 'Recruitment officer', /^(recruiter|recruitment officer|hr officer)$/],
]

function sheetTemplateCsv(cfg, cols) {
  const r = cfg.lists()
  const want = ['title', 'ref', 'department', 'location', 'employmentType', 'workMode', 'openings', 'closingDate', 'salary', 'summary', 'description', 'responsibilities', 'qualifications', 'skills', 'benefits']
    .filter((k) => cols.some(([c]) => c === k))
  const example = { title: 'Payroll Officer', ref: '', department: 'Finance', location: 'Nairobi, Kenya', employmentType: r.employmentTypes?.[0] || 'Permanent', workMode: r.workModes?.[0] || '', openings: '1',
    closingDate: today(30), salary: 'KES 80,000 – 100,000 a month', summary: 'Runs the monthly payroll accurately and on time.', description: 'You will run payroll for about 200 staff and keep records ready for audit.',
    responsibilities: 'Run the monthly payroll\nFile PAYE, NSSF, SHIF and Housing Levy returns\nAnswer staff payroll questions', qualifications: 'Degree in Accounting or Finance\nCPA (K)', skills: 'Payroll software\nExcel', benefits: 'Medical cover' }
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`
  return `﻿${want.map((c) => q(cols.find((x) => x[0] === c)[1])).join(',')}\n${want.map((c) => q(example[c])).join(',')}\n`
}

/** cfg.import: { publishLabel, draftLabel, okLabel } wording for the "send" choice (optional). */
export function openSheetImport(cfg) {
  const COLS = cfg.columns ? SHEET_COLS.filter(([k]) => cfg.columns.includes(k)) : SHEET_COLS
  const guessCol = (header) => { const k = String(header || '').toLowerCase().replace(/[*:_]/g, ' ').replace(/\s+/g, ' ').trim(); return (COLS.find(([, , re]) => re.test(k)) || [''])[0] }
  const r = cfg.lists()
  const words = { publish: cfg.canPublish ? 'Publish the complete ones straight away (the others are saved as drafts)' : 'Send the complete ones for approval (the others are saved as drafts)',
    on: 'Complete means it has a summary and a description, and the closing date hasn’t passed.', off: 'All rows are saved as drafts. Send them from the Vacancies list when they’re ready.',
    ready: cfg.canPublish ? 'Publish' : 'Approval', ...(cfg.import || {}) }
  let rows = null, headers = [], map = [], check = null, fileLabel = ''
  let publish = !!cfg.import?.publishFirst
  const body = h('div', { class: 'jp jp-stack' })
  const close = openDialog('Import several jobs', body, true)
  const download = () => {
    const a = h('a', { href: URL.createObjectURL(new Blob([sheetTemplateCsv(cfg, COLS)], { type: 'text/csv' })), download: 'vacancies-template.csv' })
    document.body.append(a); a.click(); a.remove()
  }
  const picker = h('input', { type: 'file', accept: '.xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]
    if (!f) return
    try {
      const name = f.name.toLowerCase()
      if (name.endsWith('.xls')) throw new Error('Older Excel files (.xls) can’t be read. In Excel, choose File → Save As → Excel Workbook (.xlsx) or CSV, then try again.')
      if (f.size > 5 * 1024 * 1024) throw new Error('The file is too large (the limit is 5 MB).')
      const all = name.endsWith('.xlsx') ? await xlsxToRows(await readAsBuffer(f)) : csvToRows(await readAsText(f))
      // The header row: the first row that names a job title column (or simply the first row).
      const hi = Math.max(0, all.slice(0, 10).findIndex((row) => row.some((c) => guessCol(c) === 'title')))
      headers = (all[hi] || []).map((x) => String(x).trim())
      rows = all.slice(hi + 1).filter((row) => row.some((c) => String(c).trim()))
      const used = new Set()
      map = headers.map((x) => { const g = guessCol(x); if (!g || used.has(g)) return ''; used.add(g); return g })
      fileLabel = `${f.name} · ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`
      const max = cfg.importMax || 100
      if (!rows.length) throw new Error('There are no rows under the header row.')
      if (rows.length > max) throw new Error(`This file has ${rows.length} rows. Import at most ${max} vacancies at a time: split the file and import each part.`)
      runCheck()
    } catch (x) { rows = null; draw(x.message) }
    picker.value = ''
  } })
  /** Rows → vacancies for the server, with the problems found here (dates). */
  const toJobs = () => rows.map((row) => {
    const j = {}, problems = []
    map.forEach((k, i) => {
      if (!k) return
      let v = String(row[i] ?? '').trim()
      if (!v) return
      if (k === 'closingDate' || k === 'openingDate') { const dt = sheetDate(v); if (dt === null) { problems.push(`“${v}” isn’t a date we understand (use 2027-01-31 or 31/01/2027)`); return } v = dt }
      if (LIST_COLS.includes(k) && !v.includes('\n') && /;|•/.test(v)) v = v.split(/\s*[;•]\s*/).filter(Boolean).join('\n')
      if (LIST_COLS.includes(k)) v = toLines(v)
      if (k === 'employmentType') v = nearest(v, r.employmentTypes)
      if (k === 'workMode') v = nearest(v, r.workModes)
      if (k === 'field') v = nearest(v, r.fields)
      j[k] = v
    })
    return { job: j, problems }
  })
  async function runCheck() {
    check = null; draw()
    if (!map.includes('title')) return
    const list = toJobs()
    try {
      const res = await cfg.call(cfg.paths.import, { jobs: list.map((x) => x.job), publish, check: true })
      check = res.rows.map((x, i) => ({ ...x, ok: x.ok && !list[i].problems.length, problem: x.problem || (list[i].problems.length ? `Row ${x.row}: ${list[i].problems.join('; ')}` : '') }))
    } catch (e) { check = { error: e.message } }
    draw()
  }
  async function runImport(b) {
    const list = toJobs()
    const ok = check.map((x, i) => (x.ok ? list[i].job : null)).filter(Boolean)
    if (!ok.length) return
    b.disabled = true; b.textContent = 'Importing…'
    try {
      const res = await cfg.call(cfg.paths.import, { jobs: ok, publish })
      const live = res.rows.filter((x) => x.status === 'open').length, waiting = res.rows.filter((x) => x.status === 'pending').length
      fill(body,
        h('p', { class: 'jp-status ok', text: `Imported ${res.created} ${res.created === 1 ? 'vacancy' : 'vacancies'}${live ? `: ${live} published` : ''}${waiting ? `${live ? ',' : ':'} ${waiting} sent for ${cfg.canPublish ? 'approval' : 'review'}` : ''}.` }),
        h('ul', { class: 'jp-list' }, ...res.rows.map((x) => h('li', {},
          x.id && cfg.jobLink?.(x) ? h('a', { href: cfg.jobLink(x), onclick: () => close() }, h('b', { text: x.title })) : h('b', { text: x.title || `Row ${x.row}` }),
          h('span', { class: 'jp-fine', text: x.id ? [x.ref, x.statusLabel, x.note].filter(Boolean).join(' · ') : x.problem })))),
        h('div', { class: 'jp-row' }, btn(cfg, 'primary', { onclick: () => { close(); cfg.after('imported', res) } }, 'See the vacancies')))
    } catch (e) { b.disabled = false; b.textContent = 'Import'; cfg.toast(e.message, true) }
  }
  function draw(error = '') {
    const intro = h('div', { class: 'jp-stack-sm' },
      h('p', { class: 'jp-muted', text: 'One vacancy per row, with a header row naming the columns. Only the job title is needed; everything else can be added later.' }),
      h('div', { class: 'jp-row' },
        btn(cfg, 'primary', { onclick: () => picker.click() }, rows ? 'Choose another file' : 'Choose an Excel or CSV file'),
        btn(cfg, 'quiet', { onclick: download }, cfg.icon('download'), 'Download the template'),
        rows ? h('span', { class: 'jp-fine', text: fileLabel }) : null, picker),
      h('p', { class: 'jp-fine', text: 'In a cell with several items (responsibilities, requirements, skills), put each on its own line or separate them with semicolons. Dates: 2027-01-31 or 31/01/2027.' }),
      error ? h('p', { class: 'jp-error', role: 'alert', text: error }) : null)
    if (!rows) { fill(body, intro); return }
    const mapping = h('details', { class: 'jp-map', open: !map.includes('title') ? true : null },
      h('summary', {}, h('b', { text: 'Columns' }), h('span', { class: 'jp-fine', text: ` ${map.filter(Boolean).length} of ${headers.length} matched${map.includes('title') ? '' : ' · choose the job title column'}` })),
      h('div', { class: 'jp-map-grid' }, ...headers.map((x, i) => h('label', { class: 'jp-map-row' },
        h('span', { text: x || `Column ${i + 1}` }),
        h('select', { onchange: (e) => { const v = e.target.value; map = map.map((m, j) => (j === i ? v : m === v && v ? '' : m)); runCheck() } },
          h('option', { value: '', text: 'Don’t import' }), ...COLS.map(([k, l]) => h('option', { value: k, text: l, selected: map[i] === k ? true : null })))))))
    const list = toJobs()
    const col = (k) => { const i = map.indexOf(k); return i < 0 ? null : i }
    const ti = col('title'), di = col('department'), li = col('location')
    const okCount = Array.isArray(check) ? check.filter((x) => x.ok).length : 0
    const drafts = Array.isArray(check) ? check.filter((x) => x.ok && x.note).length : 0
    fill(body, intro, mapping,
      !map.includes('title') ? h('p', { class: 'jp-error', text: 'Choose which column holds the job title.' }) : null,
      check?.error ? h('p', { class: 'jp-error', text: check.error }) : null,
      h('div', { class: 'jp-table-wrap' }, h('table', { class: 'jp-table' },
        h('thead', {}, h('tr', {}, h('th', { text: '#' }), h('th', { text: 'Job title' }), h('th', { text: 'Department' }), h('th', { text: 'Location' }), h('th', { text: 'Closes' }), h('th', { text: 'Check' }))),
        h('tbody', {}, ...rows.map((row, i) => {
          const c = Array.isArray(check) ? check[i] : null
          return h('tr', { class: c && !c.ok ? 'bad' : '' },
            h('td', { class: 'jp-muted', text: i + 1 }), h('td', {}, h('b', { text: ti != null ? row[ti] || '—' : '—' })),
            h('td', { text: di != null ? row[di] || '' : '' }), h('td', { text: li != null ? row[li] || '' : '' }), h('td', { text: list[i].job.closingDate ? short(list[i].job.closingDate) : '' }),
            h('td', {}, !c ? h('span', { class: 'jp-fine', text: check === null && map.includes('title') ? 'Checking…' : '' })
              : c.ok ? h('span', { class: `jp-tag ${c.note ? 'due' : 'ok'}`, title: c.note || '', text: c.note ? 'Draft' : publish ? words.ready : 'Ready' })
              : h('span', { class: 'jp-error', text: c.problem.replace(/^Row \d+: /, '') })))
        })))),
      h('label', { class: 'jp-check' }, h('input', { type: 'checkbox', checked: publish ? true : null, onchange: (e) => { publish = e.target.checked; runCheck() } }), words.publish),
      h('p', { class: 'jp-fine', text: publish ? words.on : words.off }),
      h('div', { class: 'jp-row' },
        btn(cfg, 'primary', { disabled: okCount ? null : true, onclick: (e) => runImport(e.currentTarget) }, okCount ? `Import ${okCount} ${okCount === 1 ? 'vacancy' : 'vacancies'}` : 'Import'),
        Array.isArray(check) && check.length > okCount ? h('span', { class: 'jp-fine', text: `${check.length - okCount} ${check.length - okCount === 1 ? 'row has' : 'rows have'} a problem and will be skipped.` }) : null,
        publish && drafts ? h('span', { class: 'jp-fine', text: `${drafts} will be saved as drafts (missing a summary or description).` }) : null))
  }
  draw()
}
