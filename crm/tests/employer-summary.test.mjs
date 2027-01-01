// Employer alerts that wait: for a daily or weekly summary, or for quiet hours to end. A company of its
// own, real alerts (sharing a candidate, booking, withdrawing), and the every-minute job, started by hand.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { after, before, beforeEach, describe, test } from 'node:test'
import { BASE, call, cannotRun, cleanup, db, keepSettings, q, sessions } from './helpers.mjs'

const skip = await cannotRun()
const ID = 9477, REF = 'CV-99477', EMAIL = 'summary-applicant@example.invalid', TOKEN = 'c3'.repeat(16)
const ANN = 'summary-ann@example.invalid', INBOX = 'summary-inbox@example.invalid'
const sha = (t) => createHash('sha256').update(t).digest('hex')
const ago = (hours) => new Date(Date.now() - hours * 3600e3).toISOString()
/** The hour in Nairobi, `plus` hours from now. */
const hour = (plus = 0) => `${String((new Date().getUTCHours() + 3 + plus + 48) % 24).padStart(2, '0')}:00`
const DAILY = { summary: { freq: 'daily', at: '08:00', interviews: true } }
const QUIET_NOW = { quiet: { on: true, from: hour(0), to: hour(4), weekends: false } }

describe('employer summaries and quiet hours', { skip: skip || false }, () => {
  let s, restore, ann
  const wipe = () => `DELETE FROM employer_mail_queue WHERE company_id = ${ID}; DELETE FROM portal_codes WHERE email = ${q(EMAIL)};
    DELETE FROM interview_slots WHERE batch = 'summarytest'; DELETE FROM slot_invites WHERE enquiry_id = ${ID}; DELETE FROM messages WHERE enquiry_id = ${ID};
    DELETE FROM stage_history WHERE enquiry_id = ${ID}; DELETE FROM tasks WHERE enquiry_id = ${ID}; DELETE FROM notifications WHERE link = '#/${REF}';
    DELETE FROM outbox WHERE to_addr IN (${q(ANN)}, ${q(INBOX)}, ${q(EMAIL)}); DELETE FROM enquiries WHERE id = ${ID}; DELETE FROM jobs WHERE id = ${ID}; DELETE FROM contacts WHERE id = ${ID};
    DELETE FROM rate_limits WHERE key LIKE 'applicant%' OR key LIKE 'stepcode%';`
  const prefs = (p) => `UPDATE portal_accounts SET prefs = ${q(JSON.stringify(p))} WHERE id = ${ID};`
  /** An alert that has been waiting. */
  const waiting = (event, lead, hoursAgo, over = {}) => `INSERT INTO employer_mail_queue (account_id, company_id, event, enquiry_id, job_id, subject, lead, body, link, created_at)
    VALUES (${ID}, ${ID}, ${q(event)}, ${over.job ? 'NULL' : ID}, ${over.job ? ID : 'NULL'}, ${q(`Subject: ${lead}`)}, ${q(lead)}, ${q(`Whole email: ${lead}`)}, 'https://example.invalid/x', ${q(ago(hoursAgo))});`
  const queue = () => db(`SELECT * FROM employer_mail_queue WHERE company_id = ${ID} ORDER BY id`)
  const mails = (to) => db(`SELECT subject, body FROM outbox WHERE to_addr = ${q(to)} ORDER BY id`)
  const minute = async () => { const r = await fetch(`${BASE}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent('* * * * *')}`); assert.equal(r.status, 200, await r.text()) }
  const until = async (get, ms = 10000) => { for (const end = Date.now() + ms; ;) { const v = get(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 200)) } }
  const share = (on = true) => call(`/api/clients/application/${REF}`, s.staff, 'PUT', { share: on })
  const act = (action, body = {}) => {
    db(`DELETE FROM portal_codes WHERE email = ${q(EMAIL)}; INSERT INTO portal_codes (kind, email, code_hash, expires_at) VALUES ('step:${REF}', ${q(EMAIL)}, ${q(sha(`step:${REF}:${EMAIL}:123456`))}, ${q(new Date(Date.now() + 600e3).toISOString())})`)
    return call(`/api/applicant/${TOKEN}/${action}`, { 'content-type': 'application/json' }, 'POST', { code: '123456', ...body })
  }
  const save = (body) => call('/api/p/me/prefs', ann, 'POST', body)

  before(() => {
    s = sessions()
    restore = keepSettings('employerPortal')
    const token = randomBytes(32).toString('hex')
    db(`DELETE FROM settings WHERE key = 'employerPortal';
      INSERT OR REPLACE INTO companies (id, name, portal_access, plan_features) VALUES (${ID}, 'Summary Test Ltd', 'shared', NULL);
      INSERT OR REPLACE INTO portal_accounts (id, kind, email, name, company_id, status) VALUES (${ID}, 'client', ${q(ANN)}, 'Ann Summary', ${ID}, 'active');
      INSERT INTO portal_sessions (token_hash, account_id, expires_at, user_agent) VALUES (${q(sha(token))}, ${ID}, ${q(new Date(Date.now() + 864e5).toISOString())}, 'test')`)
    ann = { cookie: `avg_portal=${token}`, 'x-portal': '1', 'content-type': 'application/json' }
  })
  beforeEach(() => {
    const now = new Date().toISOString()
    db(`${wipe()} UPDATE companies SET portal_policy = NULL, portal_settings = NULL WHERE id = ${ID}; ${prefs({})}
      INSERT INTO contacts (id, email, name) VALUES (${ID}, ${q(EMAIL)}, 'Sam Summary');
      INSERT INTO jobs (id, slug, ref, title, status, client_company_id, openings, summary, description, created_by, published_at) VALUES (${ID}, 'summary-test', 'AL-${ID}', 'Summary Vacancy', 'open', ${ID}, 1, 'A job.', 'Work.', 'Test', ${q(now)});
      INSERT INTO enquiries (id, ref, contact_id, job_id, form, message, status, stage, reply_token, applicant_token, client_shared_at, created_at, updated_at)
        VALUES (${ID}, ${q(REF)}, ${ID}, ${ID}, 'cv', '', 'in_progress', 'interview', ${q('d4'.repeat(12))}, ${q(TOKEN)}, ${q(now)}, ${q(now)}, ${q(now)})`)
  })
  after(() => {
    if (!s) return
    db(`${wipe()} DELETE FROM portal_sessions WHERE account_id = ${ID}; DELETE FROM portal_accounts WHERE id = ${ID}; DELETE FROM companies WHERE id = ${ID}`)
    restore(); cleanup()
  })

  test('nothing chosen: alerts go out as they happen', async () => {
    await share(false)
    assert.equal((await share())[0], 200)
    assert.match(mails(ANN)[0]?.subject ?? '', /New candidate for Summary Vacancy/)
    assert.equal(queue().length, 0)
  })

  test('once a day: kept, then sent once; the hiring inbox hears at once', async () => {
    db(`${prefs(DAILY)} UPDATE companies SET portal_settings = ${q(JSON.stringify({ inbox: INBOX }))} WHERE id = ${ID}`)
    await share(false)
    await share()
    assert.equal(queue().length, 1)
    assert.equal(mails(ANN).length, 0)
    assert.equal(mails(INBOX).length, 1)
    await minute()
    assert.equal(mails(ANN).length, 0, 'not due yet')
    const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
    db(`UPDATE employer_mail_queue SET created_at = ${q(ago(49))} WHERE company_id = ${ID}; ${waiting('vacancy', 'Your vacancy is live.', 48, { job: true })}
      INSERT INTO interview_slots (batch, job_id, kind, starts_on, starts_at, enquiry_id) VALUES ('summarytest', ${ID}, 'interview', ${q(today)}, '23:45', ${ID})`)
    await Promise.all([minute(), minute()])
    await minute()
    const got = mails(ANN)
    assert.equal(got.length, 1, 'one email, however often the job runs')
    assert.equal(got[0].subject, 'Your hiring summary: 2 updates')
    for (const part of ['Hello Ann,', 'CANDIDATES SHARED WITH YOU (1)', 'YOUR VACANCIES (1)', 'INTERVIEWS TODAY', '23:45: Sam Summary', '#settings/notifications']) assert.ok(got[0].body.includes(part), part)
    assert.equal(queue().length, 0)
  })

  test('quiet hours hold an alert, and it goes out as itself when they end', async () => {
    db(prefs(QUIET_NOW))
    await share(false)
    await share()
    assert.equal(queue().length, 1)
    db(`UPDATE employer_mail_queue SET created_at = ${q(ago(30))} WHERE company_id = ${ID}`)
    await minute()
    assert.equal(mails(ANN).length, 0, 'still quiet, however long it has waited')
    // Quiet hours switched off: what was waiting goes out with the next run.
    assert.equal((await save({ quiet: { ...QUIET_NOW.quiet, on: false } }))[0], 200)
    await minute()
    const got = mails(ANN)
    assert.equal(got.length, 1)
    assert.match(got[0].subject, /^New candidate for Summary Vacancy/)
  })

  test('an interview that starts before the alert would arrive is not held', async () => {
    db(prefs(DAILY))
    const slot = (days) => {
      const on = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10)
      return db(`DELETE FROM interview_slots WHERE batch = 'summarytest'; INSERT INTO interview_slots (batch, job_id, kind, starts_on, starts_at) VALUES ('summarytest', ${ID}, 'interview', ${q(on)}, '10:00');
        INSERT OR IGNORE INTO slot_invites (batch, enquiry_id) VALUES ('summarytest', ${ID}); SELECT id FROM interview_slots WHERE batch = 'summarytest'`)[0].id
    }
    const far = slot(5)
    let [st, d] = await act('book', { slot: far })
    assert.equal(st, 200, d.error)
    assert.ok(await until(() => queue().length === 1), 'days away: it waits for the summary')
    assert.equal(mails(ANN).length, 0)
    // Quiet for the next 23 hours, and someone books a time 20 minutes from now.
    db(`DELETE FROM employer_mail_queue WHERE company_id = ${ID}; ${prefs({ quiet: { on: true, from: hour(0), to: hour(-1), weekends: true } })}`)
    const soon = new Date(Date.now() + 3 * 3600e3 + 20 * 60e3)
    const id = db(`DELETE FROM interview_slots WHERE batch = 'summarytest'; INSERT INTO interview_slots (batch, job_id, kind, starts_on, starts_at) VALUES ('summarytest', ${ID}, 'interview', ${q(soon.toISOString().slice(0, 10))}, ${q(soon.toISOString().slice(11, 16))}); SELECT id FROM interview_slots WHERE batch = 'summarytest'`)[0].id
    ;[st, d] = await act('book', { slot: id })
    assert.equal(st, 200, d.error)
    assert.ok(await until(() => mails(ANN).length === 1), 'in 20 minutes: straight away')
    assert.equal(queue().length, 0)
  })

  test('what they may no longer see, or no longer want, is left out', async () => {
    db(`${prefs({ ...DAILY, mail: { notify: { reply: false } } })} ${waiting('shared', 'Shared with you.', 50)} ${waiting('reply', 'A reply.', 50)}`)
    await minute()
    const [only] = mails(ANN)
    assert.ok(only.body.includes('Shared with you.') && !only.body.includes('A reply.'), 'the alert they switched off is left out')
    db(`DELETE FROM outbox WHERE to_addr = ${q(ANN)}; ${waiting('shared', 'Shared with you.', 50)}`)
    await share(false)
    await minute()
    assert.equal(mails(ANN).length, 0, 'nothing left to say: no email')
    assert.equal(queue().length, 0)
    await share()
    db(`DELETE FROM outbox WHERE to_addr = ${q(ANN)}; DELETE FROM employer_mail_queue WHERE company_id = ${ID}; ${waiting('shared', 'Shared with you.', 50)}`)
    assert.equal((await act('withdraw'))[0], 200)
    assert.ok(await until(() => queue().some((x) => x.event === 'withdrawn')))
    await minute()
    const got = mails(ANN)
    assert.equal(got.length, 1)
    assert.equal(got[0].subject, 'Your hiring summary: 1 update')
    assert.ok(got[0].body.includes('WITHDRAWN (1)') && !got[0].body.includes('Shared with you.'))
  })

  test('spam, a vacancy that moved, and interviews already over are left out', async () => {
    const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
    db(`${prefs(DAILY)} ${waiting('shared', 'Shared with you.', 50)} UPDATE enquiries SET mail_folder = 'spam' WHERE id = ${ID}`)
    await minute()
    assert.equal(mails(ANN).length, 0, 'in spam')
    db(`UPDATE enquiries SET mail_folder = NULL WHERE id = ${ID}; ${waiting('vacancy', 'Live.', 50, { job: true })} UPDATE jobs SET client_company_id = NULL WHERE id = ${ID}`)
    await minute()
    assert.equal(mails(ANN).length, 0, 'no longer their vacancy')
    db(`UPDATE jobs SET client_company_id = ${ID} WHERE id = ${ID}; ${waiting('vacancy', 'Live.', 50, { job: true })}
      INSERT INTO interview_slots (batch, job_id, kind, starts_on, starts_at, enquiry_id) VALUES ('summarytest', ${ID}, 'interview', ${q(today)}, '00:00', ${ID})`)
    await minute()
    assert.equal(mails(ANN).length, 1)
    assert.ok(!mails(ANN)[0].body.includes('INTERVIEWS TODAY'))
  })

  test('a held reply leaves out the candidate’s words once the plan has no messages', async () => {
    db(`${prefs({})} ${waiting('reply', 'Sam replied.', 50)}`)
    await minute()
    const [m] = mails(ANN)
    assert.ok(m.body.includes('Sam replied.') && !m.body.includes('Whole email'))
  })

  test('deleting an application or pausing the person removes what was waiting', async () => {
    db(`${prefs(DAILY)} ${waiting('shared', 'Shared with you.', 1)} DELETE FROM enquiries WHERE id = ${ID}`)
    assert.equal(queue().length, 0)
    db(`${waiting('vacancy', 'Live.', 50, { job: true })} UPDATE portal_accounts SET status = 'disabled' WHERE id = ${ID}`)
    await minute()
    db(`UPDATE portal_accounts SET status = 'active' WHERE id = ${ID}`)
    assert.equal(mails(ANN).length, 0)
    assert.equal(queue().length, 0)
  })

  test('saving: kept, checked, and refused where our team decides', async () => {
    let [st, r] = await save({ summary: { freq: 'weekly', at: '09:00', interviews: false } })
    assert.equal(st, 200)
    assert.deepEqual(r.summary, { freq: 'weekly', at: '09:00', interviews: false })
    assert.equal(r.quiet, null)
    assert.equal((await save({ summary: { freq: 'hourly', at: '09:00' } }))[0], 400)
    assert.equal((await save({ quiet: { on: true, from: '08:00', to: '08:00' } }))[0], 400)
    ;[st, r] = await save({ mail: { notify: { reply: false } } })
    assert.equal(r.summary.freq, 'weekly', 'other settings keep it')
    db(waiting('vacancy', 'Live.', 1, { job: true }))
    let [, c] = await call(`/api/clients/company/${ID}/settings`, s.staff)
    assert.equal(c.people[0].waiting, 1)
    assert.equal(c.people[0].timing.freq, 'weekly')
    assert.equal(c.people[0].timing.ownSummary, true)
    for (const k of ['summary.on', 'quiet.ownHours']) assert.equal((await call(`/api/clients/company/${ID}/rules`, s.staff, 'PUT', { key: k, value: false }))[0], 200)
    assert.equal((await save({ summary: { freq: 'daily', at: '09:00' } }))[0], 403)
    assert.equal((await save({ quiet: { on: true, from: '20:00', to: '06:00' } }))[0], 403)
    ;[, c] = await call(`/api/clients/company/${ID}/settings`, s.staff)
    assert.equal(c.people[0].timing.freq, 'instant')
    assert.ok(c.hidden.includes('notifications'))
    // Summaries switched off: what was waiting goes out with the next run.
    await minute()
    assert.equal(mails(ANN).length, 1)
  })
})
