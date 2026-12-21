// An employer changing their live vacancy: practical details change at once, the wording waits for
// our team, who apply or decline it. Uses the local dev server (`npm run dev`).
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { call, cannotRun, cleanup, db, q, sessions } from './helpers.mjs'

const why = await cannotRun()
const JOB = 9401
const future = (days) => new Date(Date.now() + days * 86400e3).toISOString().slice(0, 10)

describe('employer changes to a live vacancy', { skip: why || false }, () => {
  let s
  const wipe = () => db(`DELETE FROM jobs WHERE id = ${JOB}`)
  const row = () => db(`SELECT * FROM jobs WHERE id = ${JOB}`)[0]
  const mine = async () => (await call('/api/p/client', s.client))[1].jobs.find((j) => j.id === JOB)
  // What the employer portal sends: the vacancy as it is, with some changes.
  const send = async (changes) => {
    const j = await mine()
    return call(`/api/p/client/jobs/${JOB}`, s.client, 'PUT', {
      title: j.title, field: j.field, department: j.department, location: j.location, workMode: j.workMode, employmentType: j.type, salary: j.salary, openings: j.openings,
      closingDate: j.closing, summary: j.summary, description: j.description, responsibilities: j.responsibilities, qualifications: j.qualifications,
      applyMethod: j.applyMethod, applyUrl: j.applyUrl, applyEmail: j.applyEmail, applyCv: j.applyCv, ...changes,
    })
  }

  before(() => {
    s = sessions()
    wipe()
    // Posted by our team for the employer's company, so the employer never wrote it.
    db(`INSERT INTO jobs (id, slug, ref, title, status, client_company_id, location, openings, closing_date, summary, description, created_by, published_at)
      VALUES (${JOB}, 'live-edit-test', 'LE-9401', 'Live Edit Accountant', 'open', ${s.companyId}, 'Nairobi', 1, ${q(future(30))}, 'Keeps the books.', 'You will keep the books.', 'Test Admin', ${q(new Date().toISOString())})`)
  })
  after(() => { wipe(); cleanup() })

  test('a live vacancy of the company can be changed, even one our team posted', async () => {
    const j = await mine()
    assert.equal(j.editable, true)
    assert.equal(j.pendingChanges, null)
  })

  test('practical details change at once; the wording waits and the advert keeps it', async () => {
    const [st, d] = await send({ openings: 3, closingDate: future(40), title: 'Senior Accountant', summary: 'Leads the books.' })
    assert.equal(st, 200, d.error)
    assert.deepEqual(d.liveEdit.now.sort(), ['Closing date', 'Positions'].sort())
    assert.deepEqual(d.liveEdit.review.sort(), ['Job title', 'Summary'].sort())
    const r = row()
    assert.equal(r.openings, 3)
    assert.equal(r.closing_date, future(40))
    assert.equal(r.title, 'Live Edit Accountant')
    assert.equal(r.summary, 'Keeps the books.')
    assert.deepEqual(JSON.parse(r.pending_changes), { title: 'Senior Accountant', summary: 'Leads the books.' })
    const j = await mine()
    assert.deepEqual(j.pendingChanges, { title: 'Senior Accountant', summary: 'Leads the books.' })
    // The Careers page shows the live wording.
    const [, pub] = await call('/api/jobs')
    const live = pub.jobs.find((x) => x.slug === 'live-edit-test')
    if (live) assert.equal(live.title, 'Live Edit Accountant')
  })

  test('changing back to the live wording withdraws that change', async () => {
    const [st, d] = await send({ title: 'Live Edit Accountant', summary: 'Leads the books.' })
    assert.equal(st, 200, d.error)
    assert.deepEqual(d.liveEdit.review, ['Summary'])
    assert.deepEqual(JSON.parse(row().pending_changes), { summary: 'Leads the books.' })
  })

  test('our team sees the changes against the live wording, and can apply them', async () => {
    const [, d] = await call(`/api/portal/jobs/${JOB}`, s.staff)
    assert.deepEqual(d.pendingChanges, [{ key: 'summary', label: 'Summary', from: 'Keeps the books.', to: 'Leads the books.' }])
    // A stale review (the employer changed it since) is refused.
    const [stale] = await call(`/api/portal/jobs/${JOB}/changes`, s.staff, 'POST', { action: 'apply', at: '2000-01-01T00:00:00Z' })
    assert.equal(stale, 409)
    const [st, out] = await call(`/api/portal/jobs/${JOB}/changes`, s.staff, 'POST', { action: 'apply', at: d.job.pending_changes_at })
    assert.equal(st, 200, out.error)
    const r = row()
    assert.equal(r.summary, 'Leads the books.')
    assert.equal(r.pending_changes, null)
    assert.equal(r.status, 'open')
  })

  test('declined changes leave the vacancy as it was', async () => {
    await send({ description: 'Something else entirely.' })
    // A decision must name the request it is about.
    const [none] = await call(`/api/portal/jobs/${JOB}/changes`, s.staff, 'POST', { action: 'decline' })
    assert.equal(none, 409)
    const [st] = await call(`/api/portal/jobs/${JOB}/changes`, s.staff, 'POST', { action: 'decline', note: 'Not agreed', at: row().pending_changes_at })
    assert.equal(st, 200)
    const r = row()
    assert.equal(r.description, 'You will keep the books.')
    assert.equal(r.pending_changes, null)
    const [again] = await call(`/api/portal/jobs/${JOB}/changes`, s.staff, 'POST', { action: 'apply' })
    assert.equal(again, 409)
  })

  test('a webhook or forwarding address waits for review; empty positions stay empty', async () => {
    db(`UPDATE jobs SET openings = NULL WHERE id = ${JOB}`)
    const [st, d] = await send({ openings: '', applyForward: 'someone@example.invalid' })
    assert.equal(st, 200, d.error)
    assert.deepEqual(d.liveEdit.now, [])
    assert.deepEqual(d.liveEdit.review, ['Forward applications to'])
    const r = row()
    assert.equal(r.openings, null)
    assert.equal(r.apply_forward, null)
  })

  test('sending the same request again keeps its time, so a review in progress stays valid', async () => {
    const before = row().pending_changes_at
    const [st, d] = await send({ openings: 2, applyForward: 'someone@example.invalid' })
    assert.equal(st, 200, d.error)
    assert.equal(row().pending_changes_at, before)
    assert.equal(row().openings, 2)
    const [ok] = await call(`/api/portal/jobs/${JOB}/changes`, s.staff, 'POST', { action: 'decline', at: before })
    assert.equal(ok, 200)
  })

  test('a past closing date already on the vacancy does not block other changes', async () => {
    db(`UPDATE jobs SET closing_date = '2020-01-01' WHERE id = ${JOB}`)
    const [st, d] = await send({ summary: 'Still keeps the books.' })
    assert.equal(st, 200, d.error)
    const [bad] = await send({ closingDate: '2020-02-01' })
    assert.equal(bad, 400)
    db(`UPDATE jobs SET closing_date = ${q(future(30))}, pending_changes = NULL, pending_changes_at = NULL WHERE id = ${JOB}`)
  })

  test('a closed vacancy cannot be changed', async () => {
    db(`UPDATE jobs SET status = 'closed' WHERE id = ${JOB}`)
    assert.equal((await mine()).editable, false)
    const [st] = await send({ openings: 5 })
    assert.equal(st, 400)
    db(`UPDATE jobs SET status = 'open' WHERE id = ${JOB}`)
  })
})
