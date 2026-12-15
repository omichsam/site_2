// Website → Archive: pages, sections and items taken off the website without deleting them.
// Only website developers archive and restore. The checks run on their own; the rest uses the
// local dev server (`npm run dev`).
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { after, before, describe, test } from 'node:test'
import { call, cannotRun, cleanup, db, q, sessions } from './helpers.mjs'
import { readFileSync } from 'node:fs'
import { archiveProblem as check } from '../src/archive-rules.ts'

const ARCHIVABLE = JSON.parse(readFileSync(new URL('../src/site-defaults.json', import.meta.url), 'utf8')).archivable
const archiveProblem = (v) => check(v, ARCHIVABLE)

test('the archive document lists only what can be archived, once each', () => {
  assert.equal(archiveProblem({ pages: [], sections: [] }), null)
  assert.equal(archiveProblem({ pages: [{ path: '/about' }], sections: [{ page: 'home', part: 'whyKenya' }] }), null)
  assert.match(archiveProblem({ pages: [{ path: '/' }], sections: [] }), /can’t be archived/, 'never the home page')
  assert.match(archiveProblem({ pages: [], sections: [{ page: 'home', part: 'hero' }] }), /can’t be archived/, 'never a page’s opening')
  assert.match(archiveProblem({ pages: [{ path: '/about' }, { path: '/about' }], sections: [] }), /twice/)
  assert.match(archiveProblem({ pages: 'x' }), /must list/)
})

test('the list comes from the website’s code', () => {
  assert.ok(ARCHIVABLE.pages.some((p) => p.path === '/services'))
  assert.ok(ARCHIVABLE.sections.some((s) => s.page === 'home' && s.part === 'savings'))
})

const why = await cannotRun()
const ID = 9105
const KEYS = ['archive', 'articles']
const sha = (t) => createHash('sha256').update(t).digest('hex')

describe('archive: who may archive, and what it changes', { skip: why || false }, () => {
  let admin, editor, kept
  before(() => {
    admin = sessions().staff // a super admin, with Website developer
    // The built-in Staff role has website.edit, not website.developer.
    db(`DELETE FROM users WHERE id = ${ID}; INSERT INTO users (id, email, name, role) VALUES (${ID}, 'test-archive-editor@example.invalid', 'Archive Editor Test', 'staff')`)
    const t = randomBytes(32).toString('hex')
    db(`INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip) VALUES ('${sha(t)}', ${ID}, '${new Date(Date.now() + 3600e3).toISOString()}', 'test', '127.0.0.1')`)
    editor = { ...admin, cookie: `crm_session=${t}` }
    kept = db(`SELECT * FROM content_docs WHERE key IN (${KEYS.map(q).join(', ')})`)
  })
  after(() => {
    db(`DELETE FROM content_docs WHERE key IN (${KEYS.map(q).join(', ')})`)
    for (const row of kept) db(`INSERT INTO content_docs (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(q).join(', ')})`)
    db(`DELETE FROM content_revisions WHERE key IN (${KEYS.map(q).join(', ')}) AND author IN ('Archive Editor Test', 'Test Admin') AND created_at > ${q(new Date(Date.now() - 3600e3).toISOString())};
        DELETE FROM sessions WHERE user_id = ${ID}; DELETE FROM users WHERE id = ${ID}`)
    cleanup()
  })

  test('an editor sees the archive but can’t change it', async () => {
    const [status, a] = await call('/api/cms/archive', editor)
    assert.equal(status, 200)
    assert.equal(a.canArchive, false)
    assert.ok(a.pages.length && a.sections.length && a.items.length)
    assert.ok(a.pages.find((p) => p.path === '/contact').linkedFrom.length > 0, 'the content’s links to a page are listed')
    assert.equal(a.pages.find((p) => p.path === '/contact').linkedFrom.includes('Archive'), false)
    const [s2, r] = await call('/api/cms/archive', editor, 'POST', { what: 'page', path: '/about', archive: true })
    assert.equal(s2, 403, r.error)
    assert.equal((await call('/api/cms/doc/archive', editor, 'PUT', { value: { pages: [{ path: '/about' }], sections: [] } }))[0], 403)
  })

  test('a developer archives a page and a section, and restores them', async () => {
    let [status, r] = await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/about', archive: true })
    assert.equal(status, 200, r.error)
    ;[status, r] = await call('/api/cms/archive', admin, 'POST', { what: 'section', page: 'home', part: 'whyKenya', archive: true })
    assert.equal(status, 200, r.error)
    let [, a] = await call('/api/cms/archive', admin)
    const about = a.pages.find((p) => p.path === '/about')
    assert.equal(about.archived, true)
    assert.equal(about.live, false, 'a draft until published')
    assert.equal(about.by, 'Test Admin')
    assert.equal(a.sections.find((s) => s.part === 'whyKenya').archived, true)
    assert.equal((await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/', archive: true }))[0], 400, 'never the home page')
    assert.equal((await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/about' }))[0], 400, 'archive or restore must be said')
    // Asking again changes nothing, and keeps when it was archived.
    const [, again] = await call('/api/cms/archive', admin, 'POST', { what: 'section', page: 'home', part: 'whyKenya', archive: true })
    assert.equal(again.unchanged, true)
    assert.equal((await call('/api/cms/archive', admin))[1].sections.find((s) => s.part === 'whyKenya').at, a.sections.find((s) => s.part === 'whyKenya').at)
    await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/about', archive: false })
    ;[, a] = await call('/api/cms/archive', admin)
    assert.equal(a.pages.find((p) => p.path === '/about').archived, false)
  })

  test('a developer archives an article; an editor can’t undo it by editing the list', async () => {
    const [, a] = await call('/api/cms/archive', admin)
    const art = a.items.find((i) => i.doc === 'articles')
    let [status, r] = await call('/api/cms/archive', admin, 'POST', { what: 'item', doc: 'articles', key: art.key, archive: true })
    assert.equal(status, 200, r.error)
    // An editor can't throw the archiving away by discarding the draft.
    const [ds, dr] = await call('/api/cms/doc/articles/discard', editor, 'POST', {})
    assert.equal(ds, 403, dr.error)
    const [, doc] = await call('/api/cms/doc/articles', editor)
    assert.ok(doc.value[art.index].archived, 'the article carries the mark')
    assert.equal(Object.keys(doc.limits).some((p) => p.includes('archived')), false, 'the mark is not wording')
    delete doc.value[art.index].archived
    ;[status, r] = await call('/api/cms/doc/articles', editor, 'PUT', { value: doc.value })
    assert.equal(status, 400)
    // A stale page: the item shown is no longer in the list.
    assert.equal((await call('/api/cms/archive', admin, 'POST', { what: 'item', doc: 'articles', key: 'not-this-one', archive: false }))[0], 409)
  })
})
