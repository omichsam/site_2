// Website editing: content editors change words and photos within word limits; website developers
// change everything. And the upload rules for photos. Uses the local dev server (`npm run dev`).
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { deflateSync } from 'node:zlib'
import { after, before, describe, test } from 'node:test'
import { BASE, call, cannotRun, cleanup, db, keepSettings, q, sessions } from './helpers.mjs'

const why = await cannotRun()
const ID = 9102
const DOC = 'copy.home'
const sha = (t) => createHash('sha256').update(t).digest('hex')

/** A real PNG of the given size (one colour), built byte by byte. */
function png(width, height) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2
  const rows = Buffer.alloc((width * 3 + 1) * height, 0x99); for (let y = 0; y < height; y++) rows[y * (width * 3 + 1)] = 0
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}
async function upload(headers, bytes, { name = 'photo.png', type = 'image/png', alt = 'A test photo of nothing' } = {}) {
  const fd = new FormData()
  fd.append('file', new Blob([bytes], { type }), name)
  fd.append('alt', alt)
  const { 'content-type': _, ...h } = headers
  const r = await fetch(`${BASE}/api/cms/media`, { method: 'POST', headers: h, body: fd })
  return [r.status, await r.json().catch(() => ({}))]
}

describe('website: content view and developer view', { skip: why || false }, () => {
  let admin, editor, keptDoc, restoreSettings
  before(() => {
    admin = sessions().staff
    // A member of staff: the built-in Staff role has website.edit and media.manage, not website.developer.
    db(`DELETE FROM users WHERE id = ${ID}; INSERT INTO users (id, email, name, role) VALUES (${ID}, 'test-web-editor@example.invalid', 'Web Editor Test', 'staff')`)
    const t = randomBytes(32).toString('hex')
    db(`INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip) VALUES ('${sha(t)}', ${ID}, '${new Date(Date.now() + 3600e3).toISOString()}', 'test', '127.0.0.1')`)
    editor = { ...admin, cookie: `crm_session=${t}` }
    keptDoc = db(`SELECT * FROM content_docs WHERE key = ${q(DOC)}`)[0] ?? null
    restoreSettings = keepSettings('website', 'wordLimits')
  })
  after(() => {
    db(`DELETE FROM content_docs WHERE key = ${q(DOC)}`)
    if (keptDoc) db(`INSERT INTO content_docs (${Object.keys(keptDoc).join(', ')}) VALUES (${Object.values(keptDoc).map(q).join(', ')})`)
    db(`DELETE FROM content_revisions WHERE key = ${q(DOC)} AND author IN ('Web Editor Test', 'Test Admin') AND created_at > ${q(new Date(Date.now() - 3600e3).toISOString())};
        DELETE FROM media WHERE created_by = 'Web Editor Test'; DELETE FROM sessions WHERE user_id = ${ID}; DELETE FROM users WHERE id = ${ID}`)
    restoreSettings()
    cleanup()
  })

  test('the editor is told it is not a developer, and gets word limits', async () => {
    const [, cms] = await call('/api/cms', editor)
    assert.equal(cms.website.canDevelop, false)
    assert.equal((await call('/api/cms', admin))[1].website.canDevelop, true)
    const [, doc] = await call(`/api/cms/doc/${DOC}`, editor)
    assert.ok(doc.limits['about.title'] >= 8, 'a title has a word limit')
    assert.equal(doc.limits['hero.ctaPrimaryLink'], undefined, 'a link has none: it is locked')
    assert.ok(doc.limits['showcase.link'], 'a button’s wording in a “link” field is text, and can be changed')
  })

  test('the editor can change words within the limit, but not more', async () => {
    const [, doc] = await call(`/api/cms/doc/${DOC}`, editor)
    const v = structuredClone(doc.value)
    v.about.title = 'People first, always.'
    let [status, res] = await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v })
    assert.equal(status, 200, res.error)
    v.about.title = Array.from({ length: doc.limits['about.title'] + 1 }, (_, i) => `word${i}`).join(' ')
    ;[status, res] = await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v })
    assert.equal(status, 400)
    assert.match(res.error, /words; it can have at most/)
  })

  test('the editor cannot change links, add links or remove items', async () => {
    const [, doc] = await call(`/api/cms/doc/${DOC}`, editor)
    const base = doc.value
    let v = structuredClone(base); v.hero.ctaPrimaryLink = 'https://example.com/'
    assert.match((await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v }))[1].error, /only a website developer/)
    v = structuredClone(base); v.about.text += ' See [this](https://example.com).'
    assert.match((await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v }))[1].error, /link .* is new/)
    v = structuredClone(base); v.strip.pop()
    assert.match((await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v }))[1].error, /add or remove items/)
    v = structuredClone(base); v.about.photo.src = 'https://example.com/x.jpg'
    assert.match((await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v }))[1].error, /choose a photo/)
  })

  test('the editor cannot open site settings or bring back old versions; a developer can change links', async () => {
    const [, settings] = await call('/api/cms/doc/settings', editor)
    assert.equal((await call('/api/cms/doc/settings', editor, 'PUT', { value: settings.value }))[0], 403)
    assert.equal((await call(`/api/cms/doc/${DOC}/restore`, editor, 'POST', { id: 1 }))[0], 403)
    const [, doc] = await call(`/api/cms/doc/${DOC}`, admin)
    const v = structuredClone(doc.value); v.hero.ctaPrimaryLink = '/contact'
    const [status, res] = await call(`/api/cms/doc/${DOC}`, admin, 'PUT', { value: v })
    assert.equal(status, 200, res.error)
  })

  test('the editor can’t empty a field, remove a photo or add a run-together word', async () => {
    const [, doc] = await call(`/api/cms/doc/${DOC}`, editor)
    let v = structuredClone(doc.value); v.about.eyebrow = '  '
    assert.match((await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v }))[1].error, /can’t be left empty/)
    v = structuredClone(doc.value); v.about.photo.src = ''
    assert.match((await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v }))[1].error, /replaced, but not removed/)
    v = structuredClone(doc.value); v.about.title = 'Visit avenyraglobalworkforcesolutionskenyalimitedonline today'
    assert.match((await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v }))[1].error, /too long for one word/)
  })

  test('limits come from the built-in wording, so they don’t creep up; a developer can set one', async () => {
    const [, before] = await call(`/api/cms/doc/${DOC}`, editor)
    const max = before.limits['about.title']
    const v = structuredClone(before.value); v.about.title = Array.from({ length: max }, (_, i) => `w${i}`).join(' ')
    assert.equal((await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: v }))[0], 200)
    assert.equal((await call(`/api/cms/doc/${DOC}`, editor))[1].limits['about.title'], max, 'filling a field to its limit doesn’t raise the limit')

    assert.equal((await call(`/api/cms/doc/${DOC}/limits`, editor, 'PUT', { path: 'about.text', limit: 5 }))[0], 403, 'only developers set limits')
    let [status, res] = await call(`/api/cms/doc/${DOC}/limits`, admin, 'PUT', { path: 'about.text', limit: 5 })
    assert.equal(status, 200, res.error)
    assert.equal(res.limits['about.text'], 5)
    const [, doc] = await call(`/api/cms/doc/${DOC}`, editor)
    assert.equal(doc.limits['about.text'], 5)
    const w = structuredClone(doc.value); w.about.text = 'Six words are one too many.'
    assert.match((await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: w }))[1].error, /at most 5/)
    w.about.text = 'Five words fit here fine.'
    ;[status, res] = await call(`/api/cms/doc/${DOC}`, editor, 'PUT', { value: w })
    assert.equal(status, 200, res.error)
    ;[status, res] = await call(`/api/cms/doc/${DOC}/limits`, admin, 'PUT', { path: 'about.text', limit: null })
    assert.equal(status, 200, res.error)
    assert.ok(res.limits['about.text'] > 5, 'back to the automatic limit')
  })

  test('uploads: photos only, wide enough, described, and only by whom the rules allow', async () => {
    let [status, res] = await upload(editor, png(200, 150))
    assert.equal(status, 400); assert.match(res.error, /200 pixels wide/)
    ;[status, res] = await upload(editor, Buffer.from('GIF89a' + 'x'.repeat(40)), { name: 'a.gif', type: 'image/gif' })
    assert.equal(status, 400); assert.match(res.error, /JPEG, PNG or WebP/)
    ;[status, res] = await upload(editor, Buffer.from('not really a png, just text'), { name: 'fake.png' })
    assert.equal(status, 400, 'the file’s own bytes decide, not its name')
    ;[status, res] = await upload(editor, png(800, 500), { alt: '' })
    assert.equal(status, 400); assert.match(res.error, /Describe the photo/)
    ;[status, res] = await upload(editor, png(800, 500))
    assert.equal(status, 201, res.error)
    const row = db(`SELECT width, height, type FROM media WHERE file = ${q(res.path.replace('/media/', ''))}`)[0]
    assert.deepEqual(row, { width: 800, height: 500, type: 'image/png' }, 'the size is read from the file')

    assert.equal((await call('/api/cms/uploads', editor, 'PUT', { who: 'editors' }))[0], 403)
    ;[status, res] = await call('/api/cms/uploads', admin, 'PUT', { who: 'developers', maxKB: 900, minWidth: 1000, requireAlt: true })
    assert.equal(status, 200, res.error)
    assert.equal((await call('/api/cms', editor))[1].website.canUpload, false)
    assert.equal((await upload(editor, png(1200, 600)))[0], 403)
    assert.equal((await call('/api/cms/uploads', admin, 'PUT', { maxKB: 50 }))[0], 400)
  })
})
