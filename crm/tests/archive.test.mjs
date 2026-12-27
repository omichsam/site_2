// Website → Archive: pages, sections, subsections, items and cards taken off the website, archived
// or deleted (kept in Recently deleted), and brought back. Only website developers do it. The checks run on their own; the rest uses the
// local dev server (`npm run dev`).
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { after, before, describe, test } from 'node:test'
import { call, cannotRun, cleanup, db, q, sessions } from './helpers.mjs'
import { readFileSync } from 'node:fs'
import { archiveProblem as check, archivedKeys, withoutArchiveDetails } from '../src/archive-rules.ts'

const ARCHIVABLE = JSON.parse(readFileSync(new URL('../src/site-defaults.json', import.meta.url), 'utf8')).archivable
const archiveProblem = (v) => check(v, ARCHIVABLE)

test('the archive document lists only what can be archived, once each', () => {
  assert.equal(archiveProblem({ pages: [], sections: [] }), null)
  assert.equal(archiveProblem({ pages: [{ path: '/about' }], sections: [{ page: 'home', part: 'whyKenya' }] }), null)
  assert.match(archiveProblem({ pages: [{ path: '/' }], sections: [] }), /can’t be archived/, 'never the home page')
  assert.match(archiveProblem({ pages: [], sections: [{ page: 'home', part: 'hero' }] }), /can’t be archived/, 'never a page’s opening')
  assert.match(archiveProblem({ pages: [{ path: '/about' }, { path: '/about' }], sections: [] }), /twice/)
  assert.match(archiveProblem({ pages: 'x' }), /must list/)
  assert.equal(archiveProblem({ pages: [{ path: '/about', deleted: true }], sections: [{ page: 'home', part: 'portals.client', deleted: true }] }), null, 'deleted, and subsections')
  assert.match(archiveProblem({ pages: [{ path: '/about', deleted: 'yes' }], sections: [] }), /true or false/)
  assert.match(archiveProblem({ pages: [], sections: [{ page: 'home', part: 'portals.nope' }] }), /can’t be archived/)

  // The staff sign-in card left the home page: an archive saved before then may still list it, and must still save.
  assert.equal(archiveProblem({ pages: [], sections: [{ page: 'home', part: 'portals.recruiter', hidden: true }] }), null, 'a retired section never blocks a save')
})

test('the website gets only that a part is off it: not who, when, or whether it was deleted', () => {
  const at = '2026-12-15T10:00:00Z'
  assert.deepEqual(withoutArchiveDetails('archive', { pages: [{ path: '/about', at, by: 'A', deleted: true }], sections: [{ page: 'home', part: 'why.photos', at, by: 'A' }] }),
    { pages: [{ path: '/about' }], sections: [{ page: 'home', part: 'why.photos' }] })
  assert.deepEqual(withoutArchiveDetails('articles', [{ slug: 'a', archived: { at, by: 'A', deleted: true } }, { slug: 'b' }]), [{ slug: 'a', archived: true }, { slug: 'b' }])
  // Cards anywhere in a page's wording.
  assert.deepEqual(withoutArchiveDetails('copy.home', { whyKenya: { title: 'T', items: [{ title: 'x', archived: { at, by: 'A' } }, { title: 'y' }] } }),
    { whyKenya: { title: 'T', items: [{ title: 'x', archived: true }, { title: 'y' }] } })
})

test('archiving, deleting and restoring each change the marks a discard is checked against', () => {
  const card = (archived) => ({ values: [{ title: 'Integrity', text: 't', ...(archived ? { archived } : {}) }] })
  const on = archivedKeys('company', card()), archived = archivedKeys('company', card({ at: 'x', by: 'A' })), deleted = archivedKeys('company', card({ at: 'x', by: 'A', deleted: true }))
  assert.equal(new Set([on, archived, deleted]).size, 3)
  assert.equal(archivedKeys('company', card({ at: 'y', by: 'B' })), archived, 'who and when don’t count')
  assert.notEqual(archivedKeys('archive', { pages: [{ path: '/about' }], sections: [] }), archivedKeys('archive', { pages: [{ path: '/about', deleted: true }], sections: [] }))
  assert.notEqual(archivedKeys('articles', [{ slug: 'a', archived: {} }]), archivedKeys('articles', [{ slug: 'a', archived: { deleted: true } }]))
})

test('the list comes from the website’s code', () => {
  assert.ok(ARCHIVABLE.pages.some((p) => p.path === '/services'))
  assert.ok(ARCHIVABLE.sections.some((s) => s.page === 'home' && s.part === 'savings'))
  // Every subsection belongs to a section that can be archived too.
  for (const s of ARCHIVABLE.sections.filter((x) => x.part.includes('.'))) assert.ok(ARCHIVABLE.sections.some((x) => x.page === s.page && x.part === s.part.split('.')[0]), s.part)
  assert.ok(ARCHIVABLE.sections.some((s) => s.part === 'portals.client'))
  assert.ok(ARCHIVABLE.lists.some((l) => l.doc === 'company' && l.path === 'values'))
})

const why = await cannotRun()
const ID = 9105
const KEYS = ['archive', 'articles', 'company']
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
    assert.ok(a.pages.length && a.sections.length && a.items.length && a.cards.length)
    assert.ok(a.pages.find((p) => p.path === '/contact').linkedFrom.length > 0, 'the content’s links to a page are listed')
    assert.equal(a.pages.find((p) => p.path === '/contact').linkedFrom.includes('Archive'), false)
    const [s2, r] = await call('/api/cms/archive', editor, 'POST', { what: 'page', path: '/about', archive: true })
    assert.equal(s2, 403, r.error)
    assert.equal(a.canHide, true, 'an editor may hide and show')
    assert.equal((await call('/api/cms/archive', editor, 'POST', { what: 'page', path: '/about', to: 'deleted' }))[0], 403)
    assert.equal((await call('/api/cms/doc/archive', editor, 'PUT', { value: { pages: [{ path: '/about' }], sections: [] } }))[0], 403)
  })

  test('an editor hides and shows a part, but can’t archive, delete or bring back an archived one', async () => {
    let [status, r] = await call('/api/cms/archive', editor, 'POST', { what: 'section', page: 'home', part: 'portals.applicant', to: 'hidden' })
    assert.equal(status, 200, r.error)
    let [, a] = await call('/api/cms/archive', editor)
    assert.equal(a.canHide, true)
    assert.equal(a.sections.find((s) => s.part === 'portals.applicant').state, 'hidden')
    assert.equal((await call('/api/cms/archive', editor, 'POST', { what: 'section', page: 'home', part: 'portals.applicant', to: 'archived' }))[0], 403)
    ;[status, r] = await call('/api/cms/archive', editor, 'POST', { what: 'section', page: 'home', part: 'portals.applicant', to: 'on' })
    assert.equal(status, 200, r.error)
    // A card: hidden with a mark the website leaves out.
    ;[, a] = await call('/api/cms/archive', editor)
    const card = a.cards.find((c) => c.path === 'values')
    ;[status, r] = await call('/api/cms/archive', editor, 'POST', { what: 'card', doc: 'company', path: 'values', key: card.key, index: card.index, to: 'hidden' })
    assert.equal(status, 200, r.error)
    assert.equal((await call('/api/cms/doc/company', editor))[1].value.values[card.index].archived.hidden, true)
    ;[status, r] = await call('/api/cms/archive', editor, 'POST', { what: 'card', doc: 'company', path: 'values', key: card.key, index: card.index, to: 'on' })
    assert.equal(status, 200, r.error)
    // An article: hidden with its own switch.
    const art = a.items.find((i) => i.doc === 'articles' && i.state === 'on')
    ;[status, r] = await call('/api/cms/archive', editor, 'POST', { what: 'item', doc: 'articles', key: art.key, index: art.index, to: 'hidden' })
    assert.equal(status, 200, r.error)
    const [, arts] = await call('/api/cms/doc/articles', editor)
    assert.equal(arts.value[art.index].hidden, true)
    assert.equal(arts.value[art.index].archived, undefined)
    await call('/api/cms/archive', editor, 'POST', { what: 'item', doc: 'articles', key: art.key, index: art.index, to: 'on' })
    // Something archived stays for a developer.
    await call('/api/cms/archive', admin, 'POST', { what: 'section', page: 'home', part: 'why.photos', to: 'archived' })
    assert.equal((await call('/api/cms/archive', editor, 'POST', { what: 'section', page: 'home', part: 'why.photos', to: 'on' }))[0], 403)
    assert.equal((await call('/api/cms/archive', editor, 'POST', { what: 'section', page: 'home', part: 'why.photos', to: 'hidden' }))[0], 403)
    await call('/api/cms/archive', admin, 'POST', { what: 'section', page: 'home', part: 'why.photos', to: 'on' })
  })

  test('a developer archives a page and a section, and restores them', async () => {
    let [status, r] = await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/about', archive: true })
    assert.equal(status, 200, r.error)
    ;[status, r] = await call('/api/cms/archive', admin, 'POST', { what: 'section', page: 'home', part: 'whyKenya', archive: true })
    assert.equal(status, 200, r.error)
    let [, a] = await call('/api/cms/archive', admin)
    const about = a.pages.find((p) => p.path === '/about')
    assert.equal(about.state, 'archived')
    assert.equal(about.liveState, 'on', 'a draft until published')
    assert.equal(about.by, 'Test Admin')
    assert.equal(a.sections.find((s) => s.part === 'whyKenya').state, 'archived')
    assert.equal((await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/', archive: true }))[0], 400, 'never the home page')
    assert.equal((await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/about' }))[0], 400, 'archive, delete or restore must be said')
    assert.equal((await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/about', to: 'gone' }))[0], 400)
    // Asking again changes nothing, and keeps when it was archived.
    // A confirmation opened before someone else archived it: the state it showed no longer holds.
    assert.equal((await call('/api/cms/archive', admin, 'POST', { what: 'section', page: 'home', part: 'whyKenya', to: 'deleted', from: 'on' }))[0], 409)
    const [, again] = await call('/api/cms/archive', admin, 'POST', { what: 'section', page: 'home', part: 'whyKenya', archive: true })
    assert.equal(again.unchanged, true)
    assert.equal((await call('/api/cms/archive', admin))[1].sections.find((s) => s.part === 'whyKenya').at, a.sections.find((s) => s.part === 'whyKenya').at)
    await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/about', archive: false })
    ;[, a] = await call('/api/cms/archive', admin)
    assert.equal(a.pages.find((p) => p.path === '/about').state, 'on')
  })

  test('a developer deletes a page and a subsection, moves one to the archive, and restores', async () => {
    let [status, r] = await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/terms', to: 'deleted' })
    assert.equal(status, 200, r.error)
    ;[status, r] = await call('/api/cms/archive', admin, 'POST', { what: 'section', page: 'home', part: 'portals.client', to: 'deleted' })
    assert.equal(status, 200, r.error)
    let [, a] = await call('/api/cms/archive', admin)
    assert.equal(a.pages.find((p) => p.path === '/terms').state, 'deleted')
    assert.equal(a.sections.find((s) => s.part === 'portals.client').state, 'deleted')
    assert.equal(a.sections.find((s) => s.part === 'portals').state, 'on', 'the rest of the section stays')
    assert.equal((await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/terms', to: 'deleted' }))[1].unchanged, true)
    // From Recently deleted to the archive, then back on the website.
    await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/terms', to: 'archived' })
    ;[, a] = await call('/api/cms/archive', admin)
    assert.equal(a.pages.find((p) => p.path === '/terms').state, 'archived')
    // An editor can't undo a delete by discarding the draft either.
    assert.equal((await call('/api/cms/doc/archive/discard', editor, 'POST', {}))[0], 403)
    await call('/api/cms/archive', admin, 'POST', { what: 'page', path: '/terms', to: 'on' })
    await call('/api/cms/archive', admin, 'POST', { what: 'section', page: 'home', part: 'portals.client', to: 'on' })
    ;[, a] = await call('/api/cms/archive', admin)
    assert.equal(a.pages.find((p) => p.path === '/terms').state, 'on')
    assert.equal(a.sections.find((s) => s.part === 'portals.client').state, 'on')
  })

  test('a developer deletes one card of a list in the page wording, and brings it back', async () => {
    let [, a] = await call('/api/cms/archive', admin)
    const card = a.cards.find((c) => c.doc === 'company' && c.path === 'values')
    assert.ok(card, 'the company’s values are listed')
    const [, opened] = await call('/api/cms/doc/company', editor) // an editor has the page open
    let [status, r] = await call('/api/cms/archive', admin, 'POST', { what: 'card', doc: 'company', path: 'values', key: card.key, index: card.index, to: 'deleted' })
    assert.equal(status, 200, r.error)
    // Saving what was open before the delete would bring the card back: refused, to reload.
    const stale = structuredClone(opened.value)
    stale.values[card.index === 0 ? 1 : 0].text += ' Now.'
    assert.equal((await call('/api/cms/doc/company', editor, 'PUT', { value: stale }))[0], 409)
    // After reloading, the editor can still change the words, of the deleted card too: it stays the same card.
    const [, fresh] = await call('/api/cms/doc/company', editor)
    fresh.value.values[card.index].text += ' Always.'
    ;[status, r] = await call('/api/cms/doc/company', editor, 'PUT', { value: fresh.value })
    assert.equal(status, 200, r.error)
    ;[, a] = await call('/api/cms/archive', admin)
    const moved = a.cards.find((c) => c.path === 'values' && c.index === card.index)
    assert.equal(moved.state, 'deleted')
    ;[status, r] = await call('/api/cms/archive', admin, 'POST', { what: 'card', doc: 'company', path: 'values', key: moved.key, index: moved.index, to: 'archived' })
    assert.equal(status, 200, r.error)
    ;[status, r] = await call('/api/cms/archive', admin, 'POST', { what: 'card', doc: 'company', path: 'values', key: moved.key, index: moved.index, to: 'deleted' })
    assert.equal(status, 200, r.error)
    const [, doc] = await call('/api/cms/doc/company', admin)
    assert.equal(doc.value.values[card.index].archived.deleted, true)
    assert.equal(doc.value.values.length, a.cards.filter((c) => c.doc === 'company' && c.path === 'values').length, 'the card is kept, only marked')
    ;[, a] = await call('/api/cms/archive', admin)
    assert.equal(a.cards.find((c) => c.index === card.index && c.path === 'values').state, 'deleted')
    assert.equal((await call('/api/cms/doc/company/discard', editor, 'POST', {}))[0], 403, 'an editor can’t undo it by discarding')
    assert.equal((await call('/api/cms/archive', admin, 'POST', { what: 'card', doc: 'company', path: 'nowhere', key: moved.key, to: 'on' }))[0], 400)
    ;[status, r] = await call('/api/cms/archive', admin, 'POST', { what: 'card', doc: 'company', path: 'values', key: moved.key, index: moved.index, to: 'on' })
    assert.equal(status, 200, r.error)
    assert.equal((await call('/api/cms/doc/company', admin))[1].value.values[card.index].archived, undefined)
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
    assert.equal(status, 409, 'marks change only in Website → Archive')
    // A stale page: the item shown is no longer in the list.
    assert.equal((await call('/api/cms/archive', admin, 'POST', { what: 'item', doc: 'articles', key: 'not-this-one', archive: false }))[0], 409)
  })
})
