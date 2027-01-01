// The follow-up agent: who it picks, and that nothing goes out without a person. This file answers for Claude.
// Needs AI_TEST_URL=http://127.0.0.1:8799 in .dev.vars, like ai.test.mjs.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, before, describe, test } from 'node:test'
import { call, cannotRun, cleanup, db, keepSettings, q, sessions } from './helpers.mjs'

const why = await cannotRun()
const ID = 9300, ids = [...Array(12)].map((_, i) => ID + i), list = ids.join(',')
const ref = (i) => `CV-9${ID + i}`
const wipe = `DELETE FROM agent_drafts WHERE enquiry_id IN (${list}); DELETE FROM mail_drafts WHERE enquiry_id IN (${list}); DELETE FROM messages WHERE enquiry_id IN (${list}); DELETE FROM stage_history WHERE enquiry_id IN (${list});
  DELETE FROM enquiries WHERE id IN (${list}); DELETE FROM jobs WHERE id = ${ID}; DELETE FROM contacts WHERE id IN (${list}); DELETE FROM companies WHERE id = ${ID}; DELETE FROM rate_limits WHERE key LIKE 'followup:%';`
const ago = (hours) => new Date(Date.now() - hours * 3600e3).toISOString()

describe('follow-up agent', { skip: why || false }, () => {
  let s, restore, server, first, firstMail, answer
  const prompts = []
  const run = async () => { const all = { made: 0, end: 'more' }; for (let i = 0; i < 20 && all.end === 'more'; i++) { const [st, d] = await call('/api/followup/run', s.staff, 'POST', {}); assert.equal(st, 200, d.error); all.made += d.made; all.end = d.end } return all }
  const page = async () => (await call('/api/followup', s.staff))[1]
  const mine = async () => (await page()).items.filter((x) => ids.some((_, i) => ref(i) === x.ref))
  const row = (i) => db(`SELECT * FROM agent_drafts WHERE enquiry_id = ${ID + i} ORDER BY id DESC LIMIT 1`)[0]
  const mail = (i, kind, body, hours, author = 'Amina') => `INSERT INTO messages (enquiry_id, kind, author, body, created_at) VALUES (${ID + i}, '${kind}', ${q(author)}, ${q(body)}, '${ago(hours)}');`
  const person = (i, more = '', status = 'in_progress') => `INSERT INTO contacts (id, email, name) VALUES (${ID + i}, 'test-fu-${i}@example.invalid', 'Amina Number${i}');
    INSERT INTO enquiries (id, ref, contact_id, job_id, form, message, status, stage, reply_token) VALUES (${ID + i}, '${ref(i)}', ${ID + i}, ${ID}, 'cv', '', '${status}', 'screening', 'test-fu-${i}'); ${mail(i, 'in', 'APPLICATION', 200)} ${more}`

  before(async () => {
    server = createServer((req, res) => {
      let raw = ''
      req.on('data', (d) => { raw += d }).on('end', () => {
        prompts.push(raw)
        const a = answer(raw)
        res.writeHead(typeof a === 'number' ? a : 200, { 'content-type': 'application/json' })
        res.end(JSON.stringify(typeof a === 'number' ? { type: 'error', error: { type: 'x', message: 'no' } } : { id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(a) }], usage: { input_tokens: 10, output_tokens: 10 } }))
      })
    })
    await new Promise((ok, no) => server.once('error', no).listen(8799, '127.0.0.1', ok))
    s = sessions()
    restore = keepSettings('aiServices', 'aiConnection', 'followupAgent', 'followupState')
    first = db('SELECT coalesce(max(id), 0) AS n FROM ai_usage')[0].n
    firstMail = db('SELECT coalesce(max(id), 0) AS n FROM outbox')[0].n
    db(`DELETE FROM settings WHERE key IN ('aiServices', 'aiConnection', 'followupAgent', 'followupState'); ${wipe}
      INSERT INTO companies (id, name) VALUES (${ID}, 'Follow Test Ltd'); INSERT INTO jobs (id, slug, ref, title, status, client_company_id, published_at) VALUES (${ID}, 'fu', 'AL-9300', 'Accountant', 'open', ${ID}, '${ago(300)}');
      ${person(0, mail(0, 'note', 'SECRETNOTE', 60, 'Jane') + mail(0, 'in', 'Is it remote?', 50))}
      ${person(1)}
      ${person(2, mail(2, 'out', 'Hello', 60, 'Ann (Follow Test Ltd)') + mail(2, 'in', 'Thanks Ann, when?', 50))}
      ${person(3, mail(3, 'in', 'COMPLAINT about the process', 49))}
      ${person(4, mail(4, 'in', 'Any news?', 50) + mail(4, 'out', 'Soon.', 40, 'Jane'))}
      ${person(5, mail(5, 'in', 'Any news?', 50), 'lost')}
      ${person(6, mail(6, 'in', 'Any news?', 1))}
      ${person(7, mail(7, 'in', 'Any news?', 24 * 40))}
      ${person(8, mail(8, 'in', 'Any news?', 50) + `INSERT INTO mail_drafts (user_id, author, enquiry_id, html) VALUES (9100, 'Test Admin', ${ID + 8}, 'Writing');`)}
      ${person(9, mail(9, 'in', 'THANKS a lot', 48))}`)
    answer = (p) => (p.includes('COMPLAINT') ? { handle: 'person', why: 'Complains about the process', reply: 'ignored', check: [] }
      : p.includes('THANKS') ? { handle: 'nothing', why: 'A thank you', reply: '', check: [] }
        : { handle: 'reply', why: '', reply: 'Dear Amina,\n\nYes, from [start date].\n\nKind regards,', check: ['Add the date'] })
  })
  after(() => {
    server?.close()
    if (first !== undefined) db(`DELETE FROM ai_usage WHERE id > ${first}; DELETE FROM outbox WHERE id > ${firstMail}; DELETE FROM notifications WHERE link = '#/approvals'; ${wipe}`)
    restore?.()
    cleanup()
  })

  test('off at first, and it can’t be switched on without a service for replies', async () => {
    assert.equal((await page()).config.on, false)
    assert.equal((await call('/api/followup/run', s.staff, 'POST', {}))[0], 400)
    assert.equal((await call('/api/followup', s.staff, 'PUT', { on: true }))[0], 400)
    assert.equal(prompts.length, 0, 'nothing was sent to a service')
    await call('/api/settings/ai/services/claude', s.staff, 'PUT', { key: `sk-ant-${'a'.repeat(30)}` })
    await call('/api/settings/ai', s.staff, 'PUT', { tasks: { reply: 'claude' } })
    const [st, d] = await call('/api/followup', s.staff, 'PUT', { on: true, perDay: 50 })
    assert.deepEqual([st, d.config.on, d.config.perDay, d.sentTo], [200, true, 50, 'Claude'])
  })

  test('it prepares answers only for applicants who are waiting for our team, and sends nothing', async () => {
    const r = await run()
    assert.equal(r.end, 'done')
    const items = await mine()
    assert.deepEqual(items.map((x) => [x.ref, x.kind]).sort(), [[ref(0), 'reply'], [ref(3), 'person'], [ref(9), 'nothing']])
    const a = items.find((x) => x.ref === ref(0)), sent = prompts.find((p) => p.includes('Is it remote?'))
    assert.deepEqual([a.email, a.job, a.checks, a.service], ['Is it remote?', 'Accountant', ['Add the date'], 'Claude'])
    for (const no of ['SECRETNOTE', 'Number0', 'example.invalid']) assert.ok(!sent.includes(no), `${no} must not be sent`)
    assert.equal(items.find((x) => x.ref === ref(3)).reply, '', 'no draft when a person should answer')
    assert.equal(db(`SELECT count(*) AS n FROM outbox WHERE id > ${firstMail}`)[0].n, 0)
    const before = prompts.length
    assert.deepEqual(await run(), { made: 0, end: 'done' })
    assert.equal(prompts.length, before, 'the same email is never drafted twice')
    assert.ok((await call('/api/stats', s.staff))[1].approvals >= 3)
  })

  test('a gap is asked about, then it goes out once, as the person who approved it', async () => {
    const id = (await mine()).find((x) => x.ref === ref(0)).id, go = (b) => call(`/api/followup/${id}/approve`, s.staff, 'POST', b)
    assert.equal((await go({ text: '' }))[0], 400)
    const [st, d] = await go({ text: 'From [start date].' })
    assert.deepEqual([st, d.gap], [422, '[start date]'])
    const both = await Promise.all([go({ text: 'Dear Amina, yes, from Monday.' }), go({ text: 'Dear Amina, yes, from Monday.' })])
    assert.deepEqual(both.map((x) => x[0]).sort(), [200, 409])
    const out = db(`SELECT to_addr, body FROM outbox WHERE id > ${firstMail}`)
    assert.equal(out.length, 1)
    assert.ok(out[0].to_addr.includes('test-fu-0@') && out[0].body.includes('from Monday') && out[0].body.includes('Test Admin'))
    assert.deepEqual([row(0).status, row(0).edited, row(0).reply, row(0).decided_by], ['sent', 1, '', 'Test Admin'])
    const log = db(`SELECT kind, author, body FROM messages WHERE enquiry_id = ${ID} ORDER BY id DESC LIMIT 4`)
    assert.ok(log.some((m) => m.kind === 'out' && m.author === 'Test Admin') && log.some((m) => m.kind === 'event' && /drafted by the follow-up agent \(Claude\) and approved by Test Admin/.test(m.body)))
  })

  test('skipping sends nothing, and only a draft can be approved', async () => {
    const items = await mine(), id = items.find((x) => x.ref === ref(9)).id
    assert.equal((await call(`/api/followup/${items.find((x) => x.ref === ref(3)).id}/approve`, s.staff, 'POST', { text: 'Hi' }))[0], 400)
    assert.equal((await call(`/api/followup/${id}/skip`, s.staff, 'POST', {}))[0], 200)
    assert.equal((await call(`/api/followup/${id}/skip`, s.staff, 'POST', {}))[0], 409)
    assert.equal(db(`SELECT count(*) AS n FROM outbox WHERE id > ${firstMail}`)[0].n, 1)
  })

  test('a draft goes when the candidate writes again, and the new email gets its own', async () => {
    db(mail(4, 'in', 'One more question', 30)); await run()
    const old = (await mine()).find((x) => x.ref === ref(4)).id
    db(mail(4, 'in', 'Forget that, another one', 20))
    assert.equal((await call(`/api/followup/${old}/approve`, s.staff, 'POST', { text: 'Too late' }))[0], 409)
    assert.equal((await mine()).some((x) => x.ref === ref(4)), false)
    await run()
    assert.equal((await mine()).find((x) => x.ref === ref(4)).email, 'Forget that, another one')
  })

  test('when the service fails it stops for the day, says so, and loses nobody', async () => {
    db(`UPDATE messages SET created_at = '${ago(15)}' WHERE enquiry_id = ${ID + 6} AND body = 'Any news?'`)
    const normal = answer
    answer = () => 401
    assert.equal((await run()).end, 'paused')
    assert.match((await page()).problem, /did not accept the key/)
    assert.equal(row(6), undefined)
    answer = normal
    assert.equal((await run()).end, 'done')
    assert.deepEqual([row(6).status, (await page()).problem], ['waiting', ''])
  })

  test('the daily limit holds, and the switch turns it off', async () => {
    db(mail(1, 'in', 'Hello?', 30))
    const used = db(`SELECT count(*) AS n FROM agent_drafts WHERE created_at >= '${ago(0.5)}'`)[0].n
    assert.ok(used >= 5)
    await call('/api/followup', s.staff, 'PUT', { perDay: 5 })
    assert.equal((await run()).end, 'limit')
    assert.equal(row(1), undefined)
    await call('/api/followup', s.staff, 'PUT', { on: false })
    assert.equal((await call('/api/followup/run', s.staff, 'POST', {}))[0], 400)
  })

  test('only people who may reply to candidates can use it', async () => {
    assert.equal((await call('/api/followup', { cookie: '' }))[0], 401)
    assert.equal((await call('/api/followup', s.client))[0], 401)
  })
})
