// Things two people (or two requests) do at the same moment: code guesses, stage moves, vacancy status
// changes and employer approvals. Uses the local dev server (`npm run dev`).
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { after, before, describe, test } from 'node:test'
import { call, cannotRun, cleanup, db, q, sessions } from './helpers.mjs'

const why = await cannotRun()
const sha = (t) => createHash('sha256').update(t).digest('hex')
const ID = 9501, REF = 'CV-TEST9501', EMAIL = 'both-at-once@example.invalid', TOKEN = randomBytes(16).toString('hex')
const COMPANY = 'Both At Once Ltd', NEW = 'new-employer@example.invalid'
const later = new Date(Date.now() + 3600e3).toISOString(), now = new Date().toISOString()

describe('two at the same time', { skip: why || false }, () => {
  let staff, companyId
  const wipe = () => db(`DELETE FROM portal_codes WHERE email = ${q(EMAIL)};
    DELETE FROM messages WHERE enquiry_id = ${ID}; DELETE FROM stage_history WHERE enquiry_id = ${ID}; DELETE FROM enquiries WHERE id = ${ID};
    DELETE FROM candidates WHERE contact_id = ${ID}; DELETE FROM contacts WHERE id = ${ID};
    DELETE FROM jobs WHERE id = ${ID} OR client_company_id IN (SELECT id FROM companies WHERE name = ${q(COMPANY)});
    DELETE FROM portal_sessions WHERE account_id = ${ID}; DELETE FROM client_job_drafts WHERE account_id = ${ID};
    DELETE FROM portal_accounts WHERE id = ${ID}; DELETE FROM companies WHERE name = ${q(COMPANY)};
    DELETE FROM rate_limits WHERE key LIKE 'applicant%' OR key LIKE '%:${ID}'`)

  before(() => {
    const s = sessions()
    staff = s.staff; companyId = s.companyId
    wipe()
    db(`INSERT INTO contacts (id, email, name) VALUES (${ID}, ${q(EMAIL)}, 'Both Atonce');
      INSERT INTO jobs (id, slug, ref, title, status, client_company_id, summary, description, created_by) VALUES (${ID}, 'both-at-once', 'BO-9501', 'Both At Once', 'pending', ${companyId}, 'A job.', 'The job.', 'Someone (client)');
      INSERT INTO enquiries (id, ref, contact_id, form, message, status, stage, reply_token, applicant_token, created_at, updated_at)
        VALUES (${ID}, ${q(REF)}, ${ID}, 'cv', '', 'new', 'applied', ${q(randomBytes(8).toString('hex'))}, ${q(TOKEN)}, ${q(now)}, ${q(now)})`)
  })
  after(() => { wipe(); cleanup() })

  const code = (c) => db(`DELETE FROM portal_codes WHERE email = ${q(EMAIL)};
    INSERT INTO portal_codes (kind, email, code_hash, expires_at) VALUES (${q(`step:${REF}`)}, ${q(EMAIL)}, ${q(sha(`step:${REF}:${EMAIL}:${c}`))}, ${q(later)})`)
  // "Choose accept or decline" or "no offer waiting" comes after the code, so 400 means the code was right.
  const answer = (c) => call(`/api/applicant/${TOKEN}/offer`, { 'content-type': 'application/json' }, 'POST', { code: c })

  test('a right code works more than once, and is not counted as a wrong try', async () => {
    code('123456')
    for (let i = 0; i < 6; i++) assert.equal((await answer('123456'))[0], 400)
  })

  test('wrong codes sent together can’t pass the limit of five', async () => {
    code('123456')
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => answer(String(200000 + i))))
    assert.ok(all.every(([s]) => s === 403))
    assert.equal(db(`SELECT attempts FROM portal_codes WHERE email = ${q(EMAIL)}`)[0].attempts, 5)
    const [s, d] = await answer('123456')
    assert.equal(s, 403, 'the right code no longer works')
    assert.match(d.error, /^Too many/)
  })

  test('the stage of an application is always the last one in its history', async () => {
    const [, set] = await call('/api/settings', staff)
    const stages = set.settings.recruitment.stages.filter((x) => ['contacted', 'in_progress'].includes(x.status)).slice(0, 3).map((x) => x.key)
    await Promise.all([...stages, ...stages].map((stage) => call(`/api/enquiries/${REF}`, staff, 'PATCH', { stage })))
    const r = db(`SELECT e.stage, (SELECT h.stage FROM stage_history h WHERE h.enquiry_id = e.id ORDER BY h.id DESC LIMIT 1) AS last FROM enquiries e WHERE e.id = ${ID}`)[0]
    assert.ok(stages.includes(r.stage))
    assert.equal(r.stage, r.last)
  })

  test('of two status changes to a vacancy, only one happens', async () => {
    const all = await Promise.all(['open', 'draft'].map((status) => call(`/api/portal/jobs/${ID}/status`, staff, 'POST', { status })))
    const ok = all.filter(([s]) => s === 200)
    assert.ok(ok.length >= 1)
    const st = db(`SELECT status FROM jobs WHERE id = ${ID}`)[0].status
    assert.ok(ok.some(([, d]) => d.status === st))
    for (const [s] of all) assert.ok(s === 200 || s === 409, `status ${s}`)
  })

  test('company details and a first vacancy saved together are both kept, and two approvals post it once', async () => {
    const t = randomBytes(32).toString('hex')
    db(`INSERT INTO portal_accounts (id, kind, email, name, status, signup, signup_at) VALUES (${ID}, 'client', ${q(NEW)}, 'New Employer', 'active', ${q(JSON.stringify({ company: COMPANY, phone: '1' }))}, ${q(now)});
      INSERT INTO portal_sessions (token_hash, account_id, expires_at, user_agent) VALUES (${q(sha(t))}, ${ID}, ${q(later)}, 'test')`)
    const me = { cookie: `avg_portal=${t}`, 'x-portal': '1', 'content-type': 'application/json' }
    const job = { title: 'First Accountant', location: 'Nairobi', employmentType: 'Permanent', openings: '1', summary: 'Keeps the books.', description: 'You will keep the books for us.' }
    const saved = await Promise.all([
      call('/api/p/client/first-job', me, 'POST', job),
      call('/api/p/client/signup', me, 'POST', { name: 'New Employer', company: COMPANY, phone: '0700 000 000' }),
    ])
    for (const [s, d] of saved) assert.equal(s, 200, d.error)
    const signup = JSON.parse(db(`SELECT signup FROM portal_accounts WHERE id = ${ID}`)[0].signup)
    assert.equal(signup.firstJob.title, job.title)
    assert.equal(signup.phone, '0700 000 000')

    const done = await Promise.all([1, 2].map(() => call(`/api/clients/signups/${ID}`, staff, 'POST', { companyName: COMPANY })))
    assert.deepEqual(done.map(([s]) => s).sort(), [200, 404])
    assert.equal(db(`SELECT COUNT(*) AS n FROM jobs WHERE title = ${q(job.title)} AND client_company_id = (SELECT id FROM companies WHERE name = ${q(COMPANY)})`)[0].n, 1)
  })

  test('a GoatCounter code that can’t be a web address is refused', async () => {
    const [, doc] = await call('/api/cms/doc/settings', staff)
    const value = doc.draft ?? doc.published ?? doc.value ?? doc.default
    assert.ok(value?.analytics, 'the website settings')
    for (const goatcounter of ['avenyra-', 'a'.repeat(64)]) {
      const [s] = await call('/api/cms/doc/settings', staff, 'PUT', { value: { ...value, analytics: { ...value.analytics, goatcounter } } })
      assert.equal(s, 400)
    }
  })
})
