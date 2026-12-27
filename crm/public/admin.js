// Split out of app.js: it imports the shared helpers from there, and app.js imports what it needs from here.

import { act, agoLong, call, can, emptyCard, fill, h, icon, label, monthName, openModal, pageHead, post, state, subTabs, toast } from './app.js'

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

export { INV_STATUS, PAY_METHOD, SYS_STATUS, billMoney, invTag, renderBilling, renderSystem }
