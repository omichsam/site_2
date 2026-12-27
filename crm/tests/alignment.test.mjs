// One application seen from three sides: our team, the employer and the applicant. What one of them does
// must show the same way to the others. Uses the local dev server (`npm run dev`).
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { request } from 'node:http'
import { after, before, beforeEach, describe, test } from 'node:test'
import { BASE, call, cannotRun, cleanup, db, keepSettings, q, sessions } from './helpers.mjs'

const why = await cannotRun()
const ID = 9461, REF = 'CV-T9461', EMAIL = 'align-test@example.invalid', TOKEN = 'a1'.repeat(16), REPLY = 'b2'.repeat(12)
const BOSS = 'align-employer@example.invalid'
const sha = (t) => createHash('sha256').update(t).digest('hex')
const future = (days) => new Date(Date.now() + days * 86400e3).toISOString().slice(0, 10)
const until = async (get, ms = 8000) => { for (const end = Date.now() + ms; ;) { const v = get(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 300)) } }

describe('the team, the employer and the applicant see the same thing', { skip: why || false }, () => {
  let s, restore, company
  const wipe = () => db(`DELETE FROM portal_codes WHERE email = ${q(EMAIL)}; DELETE FROM interview_slots WHERE batch = 'aligntest'; DELETE FROM slot_invites WHERE enquiry_id = ${ID};
    DELETE FROM offers WHERE enquiry_id = ${ID}; DELETE FROM messages WHERE enquiry_id = ${ID}; DELETE FROM stage_history WHERE enquiry_id = ${ID}; DELETE FROM tasks WHERE enquiry_id = ${ID};
    DELETE FROM notifications WHERE user_id = ${ID} OR link = '#/${REF}' OR title LIKE '%Align Tester%' OR title LIKE '%Align Vacancy%'; DELETE FROM outbox WHERE to_addr IN (${q(BOSS)}, ${q(EMAIL)});
    DELETE FROM enquiries WHERE id = ${ID}; DELETE FROM jobs WHERE id = ${ID}; DELETE FROM contacts WHERE id = ${ID};
    DELETE FROM rate_limits WHERE key LIKE 'applicant%' OR key LIKE 'stepcode%'`)
  const app = () => db(`SELECT * FROM enquiries WHERE id = ${ID}`)[0]
  const job = () => db(`SELECT * FROM jobs WHERE id = ${ID}`)[0]
  const mails = () => db(`SELECT subject, body FROM outbox WHERE to_addr = ${q(BOSS)} ORDER BY id`)
  const applicant = async () => (await call(`/api/applicant/${TOKEN}`))[1]
  const act = (action, body = {}) => {
    db(`DELETE FROM portal_codes WHERE email = ${q(EMAIL)}; INSERT INTO portal_codes (kind, email, code_hash, expires_at) VALUES ('step:${REF}', ${q(EMAIL)}, ${q(sha(`step:${REF}:${EMAIL}:123456`))}, ${q(new Date(Date.now() + 600e3).toISOString())})`)
    return call(`/api/applicant/${TOKEN}/${action}`, { 'content-type': 'application/json' }, 'POST', { code: '123456', ...body })
  }
  const team = (body) => call(`/api/enquiries/${REF}`, s.staff, 'PATCH', body)
  const employerSees = async () => (await call(`/api/p/client/candidate/${REF}`, s.client))[0] === 200
  const offer = () => db(`INSERT INTO offers (enquiry_id, job_id, status, position, expiry_date, letter, created_by) VALUES (${ID}, ${ID}, 'sent', 'Align Vacancy', ${q(future(10))}, 'Dear you', 'Test Admin')`)
  const offerStatus = () => db(`SELECT status FROM offers WHERE enquiry_id = ${ID}`)[0]?.status

  before(() => {
    s = sessions()
    restore = keepSettings('recruitment')
    db(`DELETE FROM settings WHERE key = 'recruitment'`)
    // Notifications go to people who have a password: a teammate of our own, as the checks start with an empty database.
    db(`INSERT OR IGNORE INTO users (id, email, name, role, password_hash, totp_at) VALUES (${ID}, 'align-admin@example.invalid', 'Align Admin Test', 'admin', 'not-a-password', '2026-01-01T00:00:00Z')`)
    company = db(`SELECT portal_access, plan, plan_until, plan_features, portal_settings FROM companies WHERE id = ${s.companyId}`)[0]
    // The company sees every applicant and has every tool; its hiring inbox gets all the emails.
    const features = Object.fromEntries(['fullAccess', 'pipeline', 'notes', 'interviews', 'messages', 'postJobs'].map((k) => [k, true]))
    db(`UPDATE companies SET portal_access = 'full', plan_until = NULL, plan_features = ${q(JSON.stringify(features))}, portal_settings = ${q(JSON.stringify({ inbox: BOSS }))} WHERE id = ${s.companyId}`)
  })
  beforeEach(() => {
    wipe()
    const now = new Date().toISOString()
    db(`INSERT INTO contacts (id, email, name) VALUES (${ID}, ${q(EMAIL)}, 'Align Tester');
      INSERT INTO jobs (id, slug, ref, title, status, client_company_id, openings, summary, description, created_by, published_at) VALUES (${ID}, 'align-test', 'AL-${ID}', 'Align Vacancy', 'open', ${s.companyId}, 1, 'A job.', 'You will work.', 'Someone (client)', ${q(now)});
      INSERT INTO enquiries (id, ref, contact_id, job_id, form, message, status, stage, reply_token, applicant_token, created_at, updated_at)
        VALUES (${ID}, ${q(REF)}, ${ID}, ${ID}, 'cv', '', 'in_progress', 'interview', ${q(REPLY)}, ${q(TOKEN)}, ${q(now)}, ${q(now)})`)
  })
  after(() => {
    wipe(); restore()
    db(`DELETE FROM users WHERE id = ${ID}`)
    db(`UPDATE companies SET portal_access = ${q(company.portal_access)}, plan_until = ${q(company.plan_until)}, plan_features = ${q(company.plan_features)}, portal_settings = ${q(company.portal_settings)} WHERE id = ${s.companyId}`)
    cleanup()
  })

  test('a reply by email leaves a finished application as decided, and our team is told', async () => {
    db(`UPDATE enquiries SET status = 'lost', stage = 'rejected' WHERE id = ${ID}`)
    const raw = `From: Align Tester <${EMAIL}>\r\nTo: reply+${REPLY}@example.com\r\nSubject: Re: ${REF}\r\nMessage-ID: <align-${Date.now()}@example.invalid>\r\nDate: ${new Date().toUTCString()}\r\nContent-Type: text/plain\r\n\r\nThank you for letting me know.\r\n`
    // A connection of its own: the kept-alive one may have been dropped while the database steps above ran.
    const [status, text] = await new Promise((resolve, reject) => {
      const to = `${BASE}/cdn-cgi/handler/email?from=${encodeURIComponent(EMAIL)}&to=${encodeURIComponent(`reply+${REPLY}@example.com`)}`
      request(to, { method: 'POST', agent: false }, (r) => { let t = ''; r.on('data', (c) => { t += c }).on('end', () => resolve([r.statusCode, t])).on('error', reject) }).on('error', reject).end(raw)
    })
    assert.equal(status, 200, text)
    const e = app()
    assert.ok(e.last_inbound_at, 'the reply was recorded')
    assert.equal(e.stage, 'rejected')
    assert.equal(e.status, 'lost')
    assert.equal(e.unread, 1)
    assert.ok(db(`SELECT id FROM notifications WHERE link = '#/${REF}' AND title LIKE '%replied%'`).length)
  })

  test('withdrawing closes the open offer, and the employer is told', async () => {
    offer()
    assert.equal((await applicant()).offer.status, 'sent')
    const [st, d] = await act('withdraw', { reason: 'Private reason' })
    assert.equal(st, 200, d.error)
    assert.equal(d.step.key, 'withdrawn')
    assert.equal(offerStatus(), 'withdrawn')
    const [again] = await act('offer', { accept: true })
    assert.equal(again, 400)
    assert.equal(app().stage, 'withdrawn')
    assert.equal(await employerSees(), false)
    const mail = await until(() => mails().find((m) => m.subject.includes('withdrew')))
    assert.ok(mail, 'the employer is emailed')
    assert.ok(!mail.body.includes('Private reason'), 'the reason stays with our team')
  })

  test('withdrawing gives away nothing to someone turned down but not told yet', async () => {
    db(`UPDATE enquiries SET status = 'lost', stage = 'rejected' WHERE id = ${ID}`)
    const seen = await applicant()
    assert.equal(seen.step.key, 'review')
    assert.equal(seen.canWithdraw, true)
    const [st, d] = await act('withdraw')
    assert.equal(st, 200, d.error)
    assert.equal(d.step.key, 'withdrawn')
  })

  test('an offer left open on a withdrawn application can’t be accepted', async () => {
    offer()
    db(`UPDATE enquiries SET status = 'closed', stage = 'withdrawn', withdrawn_at = ${q(new Date().toISOString())} WHERE id = ${ID}`)
    assert.equal((await applicant()).offer, null)
    const [st] = await act('offer', { accept: true })
    assert.equal(st, 400)
    assert.equal(app().stage, 'withdrawn')
  })

  test('not successful closes the open offer, whether our team or the employer decides', async () => {
    for (const decide of [() => team({ stage: 'rejected' }), () => call(`/api/p/client/candidate/${REF}/stage`, s.client, 'POST', { stage: 'declined' })]) {
      db(`DELETE FROM offers WHERE enquiry_id = ${ID}; UPDATE enquiries SET status = 'in_progress', stage = 'offer' WHERE id = ${ID}`)
      offer()
      const [st, d] = await decide()
      assert.equal(st, 200, d.error)
      assert.equal(app().stage, 'rejected')
      assert.equal(offerStatus(), 'withdrawn')
      const seen = await applicant()
      assert.equal(seen.offer, null)
      assert.equal(seen.step.key, 'review')
      assert.equal((await act('offer', { accept: true }))[0], 400)
      assert.equal(app().stage, 'rejected')
    }
    // One left open from before, and one already accepted.
    db(`DELETE FROM offers WHERE enquiry_id = ${ID}`)
    offer()
    assert.equal((await applicant()).offer, null)
    assert.equal((await act('offer', { accept: true }))[0], 400)
    db(`UPDATE offers SET status = 'accepted' WHERE enquiry_id = ${ID}; UPDATE enquiries SET status = 'won', stage = 'hired' WHERE id = ${ID}`)
    assert.equal((await team({ stage: 'rejected' }))[0], 200)
    assert.equal(offerStatus(), 'accepted')
  })

  const asks = (stage) => call(`/api/p/client/candidate/${REF}/stage`, s.client, 'POST', { stage })
  const asked = async () => (await call(`/api/p/client/candidate/${REF}`, s.client))[1].candidate.asked?.stage ?? null
  const answer = (body) => call(`/api/enquiries/${REF}/stage-request`, s.staff, 'POST', body)

  test('Offer and Hired are requests from the employer: our team makes the move', async () => {
    const before = (await applicant()).step.key
    assert.equal((await asks('hired'))[0], 200)
    assert.equal(app().stage, 'interview')
    assert.equal(app().stage_request, 'hired')
    assert.equal((await applicant()).step.key, before)
    assert.equal(await asked(), 'hired')
    assert.equal((await asks('hired'))[0], 400, 'asked twice')
    assert.ok(db(`SELECT id FROM notifications WHERE link = '#/${REF}' AND title LIKE '%asks to move%'`).length)
    const [, seen] = await call(`/api/enquiries/${REF}`, s.staff)
    assert.equal(seen.enquiry.request.to, 'hired')
    const [, home] = await call('/api/home', s.staff)
    assert.ok(home.groups.find((g) => g.key === 'stage-requests')?.items.some((x) => x.link === `#/${REF}`), 'on the Overview')
    // Our team agrees.
    assert.equal((await team({ stage: 'hired' }))[0], 200)
    assert.equal(app().stage, 'hired')
    assert.equal(app().stage_request, null)
    assert.ok(await until(() => mails().find((m) => m.subject.startsWith('Moved to Hired'))))
  })

  test('a request can be declined, taken back or overtaken', async () => {
    await asks('offer')
    assert.equal((await answer({ at: 'another time' }))[0], 409)
    assert.equal((await answer({ at: app().stage_request_at, note: 'References first' }))[0], 200)
    assert.equal(app().stage, 'interview')
    assert.equal(await asked(), null)
    assert.match((await until(() => mails().find((m) => m.subject.startsWith('Not moved to Offer')))).body, /References first/)
    await asks('offer')
    assert.equal((await asks('interview'))[0], 200)
    assert.equal(app().stage_request, null)
    await asks('offer')
    assert.equal((await asks('shortlisted'))[0], 200)
    assert.equal(app().stage, 'shortlisted')
    assert.equal(app().stage_request, null)
  })

  test('several at once are asked for too, not moved', async () => {
    const [st, d] = await call('/api/p/client/candidates/bulk', s.client, 'POST', { refs: [REF], stage: 'offer' })
    assert.equal(st, 200, d.error)
    assert.deepEqual([d.moved, d.asked], [0, 1])
    assert.equal(app().stage, 'interview')
    assert.equal(app().stage_request, 'offer')
  })

  test('our team’s move to Withdrawn hides them from the employer; moving back shows them again', async () => {
    assert.equal(await employerSees(), true)
    assert.equal((await team({ stage: 'withdrawn' }))[0], 200)
    assert.equal(await employerSees(), false)
    assert.equal((await applicant()).step.key, 'withdrawn')
    db(`UPDATE enquiries SET withdrawn_at = ${q(new Date().toISOString())}, withdraw_reason = 'x' WHERE id = ${ID}`)
    assert.equal((await team({ stage: 'interview' }))[0], 200)
    assert.equal(app().withdrawn_at, null)
    assert.equal(await employerSees(), true)
    assert.equal((await applicant()).step.key, 'interview')
  })

  test('someone brought back after "not successful" isn’t shown a later rejection before being told', async () => {
    db(`UPDATE enquiries SET status = 'lost', stage = 'rejected', regret_sent_at = ${q(new Date().toISOString())} WHERE id = ${ID}`)
    assert.equal((await applicant()).step.key, 'unsuccessful')
    await team({ stage: 'interview' })
    assert.equal(app().regret_sent_at, null)
    await team({ stage: 'rejected' })
    assert.equal((await applicant()).step.key, 'review')
  })

  test('the employer hears the answer to an offer, and a cancelled booking', async () => {
    offer()
    const [st, d] = await act('offer', { accept: true, note: 'Private note' })
    assert.equal(st, 200, d.error)
    assert.equal(app().stage, 'hired')
    const mail = await until(() => mails().find((m) => m.subject.startsWith('Offer accepted')))
    assert.ok(mail)
    assert.ok(!mail.body.includes('Private note'))
    db(`UPDATE enquiries SET status = 'in_progress', stage = 'interview' WHERE id = ${ID};
      INSERT INTO interview_slots (batch, job_id, kind, starts_on, starts_at, minutes, enquiry_id, booked_at, created_by) VALUES ('aligntest', ${ID}, 'interview', ${q(future(9))}, '10:00', 45, ${ID}, ${q(new Date().toISOString())}, 'Test Admin')`)
    const slot = db(`SELECT id FROM interview_slots WHERE batch = 'aligntest'`)[0].id
    assert.equal((await act('cancel-booking', { slot }))[0], 200)
    assert.ok(await until(() => mails().find((m) => m.subject.startsWith('Interview cancelled'))))
  })

  test('our team is told when an employer turns several candidates down at once', async () => {
    const since = db('SELECT COALESCE(MAX(id), 0) AS n FROM notifications')[0].n
    const [st, d] = await call('/api/p/client/candidates/bulk', s.client, 'POST', { refs: [REF], stage: 'declined' })
    assert.equal(st, 200, d.error)
    assert.equal(d.moved, 1)
    const n = db(`SELECT id, title, body FROM notifications WHERE id > ${since} AND title LIKE '%Not successful%'`)
    db(`DELETE FROM notifications WHERE id > ${since} AND title LIKE '%moved 1 candidate to Not successful%'`)
    assert.ok(n.length)
    assert.equal((await applicant()).step.key, 'review')
  })

  test('closing a vacancy records when, whoever closes it, and the employer hears when it was us', async () => {
    assert.equal((await call(`/api/p/client/jobs/${ID}/close`, s.client, 'POST'))[0], 200)
    assert.ok(job().closed_at)
    db(`UPDATE jobs SET status = 'open', closed_at = NULL WHERE id = ${ID}; DELETE FROM outbox WHERE to_addr = ${q(BOSS)}`)
    assert.equal((await call(`/api/portal/jobs/${ID}/close`, s.staff, 'POST', { outcome: 'cancelled' }))[0], 200)
    assert.ok(job().closed_at)
    assert.ok(mails().some((m) => m.subject.startsWith('Your vacancy is closed')))
  })

  test('the employer hears what we decided about their wording changes, with our note', async () => {
    const at = new Date().toISOString()
    const ask = () => db(`UPDATE jobs SET pending_changes = '{"summary":"A better job."}', pending_changes_at = ${q(at)}, pending_changes_by = 'Someone (client)' WHERE id = ${ID}`)
    ask()
    assert.equal((await call(`/api/portal/jobs/${ID}/changes`, s.staff, 'POST', { action: 'decline', note: 'Too vague', at }))[0], 200)
    ask()
    assert.equal((await call(`/api/portal/jobs/${ID}/changes`, s.staff, 'POST', { action: 'apply', at }))[0], 200)
    const m = mails()
    assert.ok(m.find((x) => x.subject.startsWith('Your changes were not made'))?.body.includes('Too vague'))
    assert.ok(m.some((x) => x.subject.startsWith('Your changes are live')))
  })

  test('a vacancy past its closing date isn’t called live', async () => {
    db(`UPDATE jobs SET closing_date = '2026-01-01' WHERE id = ${ID}`)
    const [, d] = await call('/api/p/client', s.client)
    assert.equal(d.jobs.find((j) => j.id === ID).statusLabel, 'Closing date passed')
  })
})
