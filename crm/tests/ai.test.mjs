// Settings → AI services through the API, with this file answering for Claude, OpenAI and Gemini.
// Needs AI_TEST_URL=http://127.0.0.1:8799 in .dev.vars, so that nothing is ever sent to the real ones.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, before, beforeEach, describe, test } from 'node:test'
import { call, cannotRun, cleanup, db, keepSettings, sessions } from './helpers.mjs'

const why = await cannotRun()
const KEYS = { claude: `sk-ant-${'a'.repeat(30)}`, openai: `sk-proj-${'b'.repeat(30)}`, gemini: `AIza${'c'.repeat(30)}` }
const CV = 9190
const noCv = `DELETE FROM candidates WHERE contact_id = ${CV}; DELETE FROM messages WHERE enquiry_id = ${CV}; DELETE FROM enquiries WHERE id = ${CV}; DELETE FROM contacts WHERE id = ${CV}; DELETE FROM blob_parts WHERE blob_id = ${CV}; DELETE FROM blobs WHERE id = ${CV};`
const ANSWER = { field: '', department: 'Finance', employmentType: '', workMode: '', skills: ['Payroll'] }

describe('AI services', { skip: why || false }, () => {
  let s, restore, server, first
  let seen = []
  /** What each service answers with next: an HTTP status, or the JSON it writes. */
  let replies = {}
  const set = (path, body, method = 'PUT') => call(`/api/settings/ai${path}`, s.staff, method, body)
  const suggest = () => call('/api/portal/jobs/assist', s.staff, 'POST', { task: 'suggest', job: { title: 'Payroll Officer' }, lists: {} })

  before(async () => {
    server = createServer((req, res) => {
      let raw = ''
      req.on('data', (d) => { raw += d }).on('end', () => {
        const id = req.url.split('/')[1], reply = replies[id] ?? ANSWER, text = JSON.stringify(reply)
        seen.push({ id, url: req.url, headers: req.headers, body: JSON.parse(raw) })
        const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
        if (typeof reply === 'number') return send(reply, { error: { message: 'no' } })
        if (id === 'claude') return send(200, { id: 'msg_1', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 1000, output_tokens: 100 } })
        if (id === 'openai') return send(200, { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }], usage: { input_tokens: 1000, output_tokens: 100 } })
        send(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100 } })
      })
    })
    await new Promise((ok, no) => server.once('error', no).listen(8799, '127.0.0.1', ok))
    s = sessions()
    restore = keepSettings('aiServices', 'aiConnection')
    first = db('SELECT coalesce(max(id), 0) AS n FROM ai_usage')[0].n
    db(`DELETE FROM settings WHERE key IN ('aiServices', 'aiConnection')`)
    const [, d] = await call('/api/settings/ai', s.staff)
    if (!d.testing) throw new Error('Add AI_TEST_URL=http://127.0.0.1:8799 to crm/.dev.vars and restart npm run dev.')
  })
  beforeEach(() => { seen = []; replies = {} })
  after(() => {
    server?.close()
    if (first !== undefined) db(`DELETE FROM ai_usage WHERE id > ${first}; ${noCv}`)
    restore?.()
    cleanup()
  })

  test('nothing connected: the built-in library answers, and nothing is sent', async () => {
    const [status, d] = await suggest()
    assert.deepEqual([status, d.source, seen.length], [200, 'library', 0])
  })

  test('keys are checked for their shape, and never come back', async () => {
    assert.equal((await set('/services/openai', { key: KEYS.claude }))[0], 400)
    assert.equal((await set('/services/claude', { key: 'hello' }))[0], 400)
    assert.equal((await set('/services/other', { key: KEYS.openai }))[0], 404)
    for (const id of Object.keys(KEYS)) {
      const [status, d] = await set(`/services/${id}`, { key: KEYS[id] })
      assert.equal(status, 200)
      assert.ok(!JSON.stringify(d).includes(KEYS[id]))
      assert.equal(d.services.find((x) => x.id === id).connected, true)
    }
    const saved = db(`SELECT value FROM settings WHERE key = 'aiServices'`)[0].value
    for (const k of Object.values(KEYS)) assert.ok(!saved.includes(k), 'stored encrypted')
  })

  test('each one can be tested, with its own key in its own header', async () => {
    replies = { claude: { department: 'Finance', skills: ['A'] }, openai: { department: 'Finance', skills: ['A'] }, gemini: { department: 'Finance', skills: ['A'] } }
    for (const id of Object.keys(KEYS)) {
      const [status, d] = await set(`/services/${id}/test`, undefined, 'POST')
      assert.deepEqual([status, d.message?.includes('Finance')], [200, true], `${id}: ${d.error}`)
    }
    assert.ok([seen[0].headers['x-api-key'], seen[0].headers.authorization].some((v) => v?.endsWith(KEYS.claude)))
    assert.equal(seen[1].headers.authorization, `Bearer ${KEYS.openai}`)
    assert.equal(seen[1].body.store, false)
    assert.equal(seen[2].headers['x-goog-api-key'], KEYS.gemini)
  })

  test('the chosen service does the task, and the backup takes over when it fails', async () => {
    await set('', { tasks: { vacancy: 'gemini' }, backup: 'openai' })
    let [, d] = await suggest()
    assert.deepEqual([d.source, d.by, d.department, seen.map((x) => x.id)], ['ai', 'Gemini', 'Finance', ['gemini']])
    seen = []; replies = { gemini: 500 }
    ;[, d] = await suggest()
    assert.deepEqual([d.source, d.by, d.notice, seen.map((x) => x.id)], ['ai', 'OpenAI', '', ['gemini', 'openai']])
  })

  test('an answer of the wrong shape is not used; when all fail, the library answers and says why', async () => {
    replies = { gemini: { nonsense: true }, openai: 401 }
    const [status, d] = await suggest()
    assert.deepEqual([status, d.source], [200, 'library'])
    assert.match(d.notice, /Gemini’s answer was incomplete.*OpenAI did not accept the key/)
  })

  test('reading an advert uses its own choice', async () => {
    await set('', { tasks: { advert: 'openai' } })
    const empty = Object.fromEntries(['title', 'ref', 'department', 'location', 'employmentType', 'workMode', 'field', 'reportingLine', 'closingDate', 'salary', 'summary', 'description', 'experience'].map((k) => [k, '']))
    const lists = Object.fromEntries(['responsibilities', 'qualifications', 'education', 'skills', 'competencies', 'certifications', 'benefits'].map((k) => [k, []]))
    replies = { openai: { ...empty, ...lists, title: 'Driver', openings: 2 } }
    const [status, d] = await call('/api/portal/jobs/extract', s.staff, 'POST', { pdf: 'JVBERi0xLjQK', lists: {} })
    assert.deepEqual([status, d.by, d.job?.title, d.job?.openings], [200, 'OpenAI', 'Driver', '2'])
    assert.equal(seen[0].body.input[0].content[0].type, 'input_file')
  })

  test('CVs go only to services allowed to read them', async () => {
    let [, d] = await set('', { tasks: { cv: 'openai' }, backup: '' })
    assert.deepEqual(d.tasks.find((t) => t.key === 'cv').used, [])
    db(`${noCv}
      INSERT INTO contacts (id, email, name) VALUES (${CV}, 'test-ai-cv@example.invalid', 'Test Candidate');
      INSERT INTO blobs (id, name, type, size) VALUES (${CV}, 'cv.pdf', 'application/pdf', 9); INSERT INTO blob_parts (blob_id, n, data) VALUES (${CV}, 0, x'255044462D312E340A');
      INSERT INTO enquiries (id, ref, contact_id, form, message, reply_token, cv_key, cv_name, cv_type) VALUES (${CV}, 'TEST-AI-CV', ${CV}, 'cv', '', 'test-ai-cv', 'db:${CV}', 'cv.pdf', 'application/pdf')`)
    const read = () => call(`/api/recruit/candidates/${CV}/read-cv`, s.staff, 'POST')
    seen = []
    const [refused, no] = await read()
    assert.deepEqual([refused, seen.length], [400, 0], 'connected, but not allowed: nothing is sent')
    assert.match(no.error, /may read candidates/)
    ;[, d] = await set('/services/openai', { candidates: true })
    assert.deepEqual(d.tasks.find((t) => t.key === 'cv').used, ['openai'])
    replies = { openai: { summary: 'An accountant.', location: 'Nairobi', education: [], experience: [], skills: ['Payroll'], certifications: [], linkedin: '' } }
    const [status, r] = await read()
    assert.deepEqual([status, r.source, seen.map((x) => x.id)], [200, 'ai', ['openai']])
    assert.ok(r.filled.includes('summary'))
  })

  test('drafting replies: off until chosen, then only for people who may send them, with nothing private sent', async () => {
    const RID = 9191, REF = 'CV-99191', now = new Date().toISOString(), base = `/api/p/client/candidate/${REF}`
    const was = db(`SELECT portal_access, plan, plan_until, plan_features, portal_policy FROM companies WHERE id = ${s.companyId}`)[0]
    const people = db(`SELECT id, client_role FROM portal_accounts WHERE kind = 'client' AND company_id = ${s.companyId}`)
    const company = db(`SELECT name FROM companies WHERE id = ${s.companyId}`)[0].name
    const q = (v) => (v == null ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`)
    const wipe = `DELETE FROM messages WHERE enquiry_id = ${RID}; DELETE FROM enquiries WHERE id = ${RID}; DELETE FROM jobs WHERE id = ${RID}; DELETE FROM contacts WHERE id = ${RID}; DELETE FROM rate_limits WHERE key LIKE 'aidraft:%';`
    const mail = (kind, author, body, i) => `INSERT INTO messages (enquiry_id, kind, author, body, created_at) VALUES (${RID}, '${kind}', ${q(author)}, ${q(body)}, '2026-12-0${i}T08:00:00Z');`
    const draft = (body = {}) => call(`/api/enquiries/${REF}/draft`, s.staff, 'POST', body)
    const theirs = (body = {}) => call(`${base}/draft`, s.client, 'POST', body)
    const rule = (key, value) => call(`/api/clients/company/${s.companyId}/rules`, s.staff, 'PUT', { key, value })
    try {
      db(`${wipe} UPDATE companies SET portal_access = 'full', plan_until = NULL, portal_policy = NULL, plan_features = '{"fullAccess":true,"messages":true}' WHERE id = ${s.companyId};
        INSERT INTO contacts (id, email, name) VALUES (${RID}, 'test-ai-draft@example.invalid', 'Amina Wanjiru');
        INSERT INTO jobs (id, slug, ref, title, status, client_company_id, summary, salary_min, salary_max, show_salary, published_at) VALUES (${RID}, 'ai-draft', 'AL-9191', 'Accountant', 'open', ${s.companyId}, 'Keeps the books.', 777000, 888000, 0, '${now}');
        INSERT INTO enquiries (id, ref, contact_id, job_id, form, message, status, stage, reply_token) VALUES (${RID}, '${REF}', ${RID}, ${RID}, 'cv', '', 'in_progress', 'interview', 'test-ai-draft');
        ${mail('in', 'Amina', 'FIRSTCONTACT', 1)} ${mail('note', 'Jane', 'PRIVATENOTE', 2)} ${mail('out', 'Jane', 'FROMOURTEAM', 3)} ${mail('out', `Ann (${company})`, 'FROMEMPLOYER', 4)} ${mail('in', 'Amina', 'Is it remote?', 5)}`)
      await set('', { tasks: { reply: 'none' } })
      assert.equal((await draft())[0], 400)
      assert.equal((await call(`/api/enquiries/${REF}?peek=1`, s.staff))[1].enquiry.draft_by, null)
      assert.equal((await call(base, s.client))[1].draftBy, null)
      assert.equal(seen.length, 0, 'off: nothing is sent')

      await set('', { tasks: { reply: 'openai' } })
      assert.equal((await call(`/api/enquiries/${REF}?peek=1`, s.staff))[1].enquiry.draft_by, 'OpenAI')
      replies = { openai: { reply: 'Dear Amina,\n\nYes.\n\nKind regards,', check: ['Confirm the days'] } }
      let [st, d] = await draft({ tone: 'formal', hint: 'Say yes' })
      assert.deepEqual([st, d.by, d.check], [200, 'OpenAI', ['Confirm the days']])
      let sent = JSON.stringify(seen.at(-1).body)
      for (const yes of ['FIRSTCONTACT', 'FROMOURTEAM', 'Is it remote?', 'Say yes', 'Formal and courteous', 'Keeps the books.']) assert.ok(sent.includes(yes), yes)
      for (const no of ['PRIVATENOTE', 'Wanjiru', 'example.invalid', '777', '888']) assert.ok(!sent.includes(no), `${no} must not be sent`)

      // The employer's draft sees only the employer's own conversation.
      assert.equal((await call(base, s.client))[1].draftBy, 'OpenAI')
      ;[st, d] = await theirs({ tone: 'brief' })
      assert.deepEqual([st, d.reply.startsWith('Dear Amina')], [200, true])
      sent = JSON.stringify(seen.at(-1).body)
      assert.ok(sent.includes('FROMEMPLOYER') && sent.includes('Brief:'))
      for (const no of ['FIRSTCONTACT', 'FROMOURTEAM', 'PRIVATENOTE']) assert.ok(!sent.includes(no), `${no} must not be sent for an employer`)
      assert.equal(db(`SELECT count(*) AS n FROM messages WHERE enquiry_id = ${RID}`)[0].n, 5, 'a draft sends and saves nothing')

      // A long conversation: the newest emails, without one that never arrived.
      db(`${[...Array(105)].map((_, i) => `INSERT INTO messages (enquiry_id, kind, author, body, created_at) VALUES (${RID}, 'in', 'Amina', 'LINE${i}.', '2026-12-06T08:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}Z');`).join(' ')}
        INSERT INTO messages (enquiry_id, kind, author, body, delivery, created_at) VALUES (${RID}, 'out', ${q(`Ann (${company})`)}, 'NEVERARRIVED', 'failed', '2026-12-07T08:00:00Z')`)
      await theirs()
      sent = JSON.stringify(seen.at(-1).body)
      assert.ok(sent.includes('LINE104.') && !sent.includes('LINE10.') && !sent.includes('NEVERARRIVED'))
      assert.equal((await call(base, s.client))[1].conversation.at(-1).body, 'NEVERARRIVED', 'the sender still sees it')

      // The notice names the backup too.
      await set('', { backup: 'claude' })
      assert.equal((await call(base, s.client))[1].draftBy, 'OpenAI (or Claude if that fails)')
      await set('', { backup: '' })

      // Our team's rules for this company.
      await rule('ai.ownTone', false); await rule('ai.tone', 'formal')
      await theirs({ tone: 'brief' })
      assert.ok(JSON.stringify(seen.at(-1).body).includes('Formal and courteous'))
      replies = { openai: 500 }
      ;[st, d] = await theirs()
      assert.deepEqual([st, /OpenAI|key/.test(d.error)], [502, false])
      const count = seen.length
      await rule('ai.tasks.reply', 'off')
      assert.equal((await theirs())[0], 403)
      await rule('ai.tasks.reply', null)
      db(`UPDATE portal_accounts SET client_role = 'viewer' WHERE kind = 'client' AND company_id = ${s.companyId}`)
      assert.equal((await theirs())[0], 403, 'viewers only look')
      db(people.map((p) => `UPDATE portal_accounts SET client_role = ${q(p.client_role)} WHERE id = ${p.id}`).join('; '))
      db(`UPDATE companies SET plan_features = '{"fullAccess":true,"messages":false}' WHERE id = ${s.companyId}`)
      assert.ok((await theirs())[0] >= 400, 'not in the plan')
      // Nothing to answer, and nothing said about what to write.
      db(`DELETE FROM messages WHERE enquiry_id = ${RID}`)
      assert.equal((await draft())[0], 400)
      assert.equal(seen.length, count, 'none of these reached the service')
    } finally {
      db(`${wipe} ${people.map((p) => `UPDATE portal_accounts SET client_role = ${q(p.client_role)} WHERE id = ${p.id};`).join(' ')}
        UPDATE companies SET portal_access = ${q(was.portal_access)}, plan = ${q(was.plan)}, plan_until = ${q(was.plan_until)}, plan_features = ${q(was.plan_features)}, portal_policy = ${q(was.portal_policy)} WHERE id = ${s.companyId}`)
    }
  })

  test('the daily limit stops requests, and the page shows what was used', async () => {
    const [, d] = await set('', { dailyLimit: 50 })
    assert.ok(d.usedToday >= 6, 'tests of a connection are not counted, tasks are')
    assert.ok(d.month.find((m) => m.service === 'openai').cost > 0)
    assert.ok(d.recent.some((x) => x.service === 'gemini' && !x.ok && x.problem === 'incomplete'))
    db(`INSERT INTO ai_usage (task, service, model, ok, created_at) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 50) SELECT 'vacancy', 'claude', 'x', 1, '${new Date().toISOString()}' FROM n`)
    const [, over] = await suggest()
    assert.deepEqual([over.source, seen.length], ['library', 0])
    assert.match(over.notice, /limit/)
  })

  test('a removed key is gone; a Claude key from before still works', async () => {
    const [, d] = await set('/services/gemini', undefined, 'DELETE')
    assert.equal(d.services.find((x) => x.id === 'gemini').connected, false)
    const { services } = JSON.parse(db(`SELECT value FROM settings WHERE key = 'aiServices'`)[0].value)
    db(`DELETE FROM settings WHERE key = 'aiServices'; INSERT INTO settings (key, value) VALUES ('aiConnection', '${JSON.stringify({ secret: services.claude.secret, by: 'Before', at: '2026-01-01T00:00:00Z' })}')`)
    const [, old] = await call('/api/settings/ai', s.staff)
    const claude = old.services.find((x) => x.id === 'claude')
    assert.deepEqual([claude.connected, claude.by], [true, 'Before'])
  })

  test('only people who manage settings can see or change it', async () => {
    assert.equal((await call('/api/settings/ai', { 'x-crm': '1' }))[0], 401)
  })
})
