// Website → Archive: parts of the website taken off it, archived or deleted, to bring back later.
// Only website developers archive, delete and restore. Each change is a draft of the document it
// touches, like any other edit, and reaches the website when it is published.
//
// A part is in one of four states: on the website, hidden, archived, or deleted. Hidden is the quick
// off-switch: anyone who edits the website hides and shows. Archiving and deleting are for website
// developers. Deleted is "recently deleted": off the website like an archived part, but listed apart
// in the portal, and still brought back (to the website or to the archive). Nothing is erased here.
//
// - Built-in pages, their sections and subsections: listed in the "archive" document ({ pages,
//   sections }; an entry is { path | page, part, at, by, deleted? }). What may be archived comes
//   from the website's code (src/content/archive.ts → site-defaults.json).
// - Articles, services, industries, service pillars, custom pages and extra sections: the item gets
//   archived: { at, by, deleted? } in its own document, and the website leaves it out.
// - Cards in the lists of the page wording (catalogue.lists, such as the company's values): the same
//   mark on the card, in its document (company, copy.home…).
import type { User } from './auth'
import { logActivity } from './activity'
import { can, denied } from './permissions'
import { type Env, clean, fail, json, nowIso } from './util'
import { ITEM_DOCS, RETIRED_SECTIONS, cardKey, editorMove, findIn, isObj, itemKey, itemState, markId, stateOf, twinOf, type Catalogue, type Obj, type State } from './archive-rules'

export { ITEM_DOCS, archivedKeys, withoutArchiveDetails } from './archive-rules'

const stamp = (v: unknown) => (isObj(v) ? { at: typeof v.at === 'string' ? v.at : '', by: typeof v.by === 'string' ? v.by : '' } : null)

/** A document's current version (draft, else published, else built-in) and what is live. */
export interface DocState { row: { draft: string | null; published: string | null } | null; current: unknown; live: unknown }
export interface ArchiveDeps {
  catalogue: Catalogue
  load: (key: string) => Promise<DocState>
  /** Every document's draft and published versions (as JSON text), with its name, to find links to a page. */
  all: () => Promise<{ key: string; label: string; texts: string[] }[]>
  /** Saves a draft the way the document editor does (with a revision), after checkDoc, unless the
   *  document changed since it was loaded (then it answers STALE). */
  save: (key: string, row: DocState['row'], value: unknown) => Promise<string | null>
}

const itemTitle = (doc: string, item: Obj) =>
  doc === 'sections' ? `${String(item.page ?? '?')} · ${item.position === 'start' ? 'top' : 'bottom'} of the page · ${Array.isArray(item.blocks) ? item.blocks.length : 0} section(s)`
    : String(item.title || item.name || item.slug || 'Untitled')
const itemPath = (doc: string, item: Obj) =>
  doc === 'articles' ? `/insights/${item.slug}` : doc === 'services' || doc === 'pillars' ? `/services/${item.slug}` : doc === 'pages' ? `/${item.slug}` : doc === 'industries' ? `/industries#${item.slug}` : String(item.page ?? '')
const cardTitle = (card: Obj, n: number) => {
  const t = [card.title, card.alt, card.name].find((x) => typeof x === 'string' && x.trim())
  return t ? String(t) : typeof card.src === 'string' ? `Photo ${card.src.split('/').pop()}` : `Card ${n + 1}`
}

/** The list at a dotted path in a document (whyKenya.items), or null. */
const listAt = (value: unknown, path: string): unknown[] | null => {
  let v: unknown = value
  for (const k of path.split('.')) v = isObj(v) ? v[k] : undefined
  return Array.isArray(v) ? v : null
}

/** The state asked for: { to: 'on' | 'archived' | 'deleted' }, or the older { archive: true | false }. */
const wanted = (b: Obj): State | null =>
  b.to === 'on' || b.to === 'hidden' || b.to === 'archived' || b.to === 'deleted' ? b.to : typeof b.archive === 'boolean' ? (b.archive ? 'archived' : 'on') : null
const VERB: Record<State, string> = { on: 'restored', hidden: 'hid', archived: 'archived', deleted: 'deleted' }

/** GET and POST /api/cms/archive. */
export async function archiveRoute(req: Request, env: Env, me: User, deps: ArchiveDeps): Promise<Response> {
  const ARCHIVABLE = deps.catalogue
  const LISTS = ARCHIVABLE.lists ?? []
  const developer = can(me, 'website.developer')
  if (req.method === 'GET') {
    const arch = await deps.load('archive')
    const cur = (isObj(arch.current) ? arch.current : {}) as { pages?: Obj[]; sections?: Obj[] }
    const live = (isObj(arch.live) ? arch.live : {}) as { pages?: Obj[]; sections?: Obj[] }
    const pageIn = (list: Obj[] | undefined, path: string) => (list ?? []).find((p) => p.path === path)
    const secIn = (list: Obj[] | undefined, page: string, part: string) => (list ?? []).find((s) => s.page === page && s.part === part)
    // Parts of the content that link to a page (a button's link, or [text](/about) in wording), in a draft
    // or on the live site. The website hides those links while the page is off it (src/components/
    // SiteLink.tsx), so whoever takes it off can check the words still read well without them.
    const docs = await deps.all()
    const linkedFrom = (path: string) => {
      if (!path.startsWith('/') || path.includes('#')) return []
      const re = new RegExp(`["(]${path.replace(/[/.-]/g, '\\$&')}(?:[/?#")])`)
      return docs.filter((d) => d.key !== 'archive' && d.texts.some((t) => re.test(t))).map((d) => d.label)
    }
    const items = []
    for (const doc of Object.keys(ITEM_DOCS)) {
      const st = await deps.load(doc)
      const list = Array.isArray(st.current) ? st.current : []
      const liveList = Array.isArray(st.live) ? st.live : []
      for (const [index, item] of list.entries()) {
        if (!isObj(item)) continue
        const key = itemKey(doc, item)
        // What is live for this item: the published one with the same address (extra sections: the same
        // content, else the one in the same place on the same page).
        const near = twinOf(liveList, item, index, (x) => itemKey(doc, x), doc === 'sections')
        const twin = near && (doc !== 'sections' || near.page === item.page) ? near : undefined
        const path = itemPath(doc, item)
        items.push({
          doc, kind: ITEM_DOCS[doc], index, key, title: itemTitle(doc, item), path,
          state: itemState(item), liveState: isObj(twin) ? itemState(twin) : 'on', linkedFrom: doc === 'sections' ? [] : linkedFrom(path), ...(stamp(item.archived) ?? {}),
        })
      }
    }
    const cards = []
    for (const l of LISTS) {
      const st = await deps.load(l.doc)
      const list = listAt(st.current, l.path) ?? []
      const liveList = listAt(st.live, l.path) ?? []
      for (const [index, card] of list.entries()) {
        if (!isObj(card)) continue
        const key = cardKey(card)
        const twin = twinOf(liveList, card, index, cardKey)
        cards.push({ doc: l.doc, path: l.path, list: l.label, where: l.where, index, key, title: cardTitle(card, index), state: stateOf(card.archived), liveState: isObj(twin) ? stateOf(twin.archived) : 'on', ...(stamp(card.archived) ?? {}) })
      }
    }
    return json({
      ok: true, canArchive: developer, canHide: developer || can(me, 'website.edit'),
      pages: ARCHIVABLE.pages.map((p) => { const a = pageIn(cur.pages, p.path); return { ...p, state: stateOf(a), liveState: stateOf(pageIn(live.pages, p.path)), linkedFrom: linkedFrom(p.path), ...(stamp(a) ?? {}) } }),
      sections: ARCHIVABLE.sections.map((s) => { const a = secIn(cur.sections, s.page, s.part); return { ...s, state: stateOf(a), liveState: stateOf(secIn(live.sections, s.page, s.part)), ...(stamp(a) ?? {}) } }),
      items, cards,
    })
  }

  if (req.method !== 'POST') return fail('Not found', 404)
  if (!developer && !can(me, 'website.edit')) return denied('change the website')
  const b = (await req.json().catch(() => ({}))) as Obj
  const to = wanted(b)
  if (!to) return fail('Say whether to hide, show, archive, delete or restore.')
  // Hiding and showing are for everyone who edits the website; archiving, deleting and bringing back from them need a developer.
  // The state the page showed: if the part has changed since (someone else hid, archived or deleted it), ask to reload.
  const shown = b.from === 'on' || b.from === 'hidden' || b.from === 'archived' || b.from === 'deleted' ? b.from : null
  const mayMove = (from: State) => developer || editorMove(from, to)
  const moved = (from: State) => shown !== null && shown !== from && from !== to
  const noMove = () => denied('archive, delete or restore parts of the website (it needs “Website developer”); you can hide and show them')
  const mark: Obj = { at: nowIso(), by: me.name, ...(to === 'deleted' ? { deleted: true } : to === 'hidden' ? { hidden: true } : {}) }
  let verb = VERB[to]
  const note = to === 'deleted' ? ' (kept in Recently deleted; a draft until published)' : ' (a draft until published)'
  // Asking again for what is already so changes nothing (and keeps who did it, and when).
  const already = () => json({ ok: true, keys: [], unchanged: true })
  const stale = () => fail('This part of the website was changed by someone else just now. Reload and try again.', 409)

  if (b.what === 'page' || b.what === 'section') {
    const st = await deps.load('archive')
    const value = structuredClone(isObj(st.current) ? st.current : { pages: [], sections: [] }) as { pages: Obj[]; sections: Obj[] }
    value.pages = Array.isArray(value.pages) ? value.pages : []
    // Sections the website no longer has (RETIRED_SECTIONS) go at the first change after they were removed.
    value.sections = Array.isArray(value.sections) ? value.sections.filter((x) => !RETIRED_SECTIONS.has(`${x.page}.${x.part}`)) : []
    let what = ''
    if (b.what === 'page') {
      const p = ARCHIVABLE.pages.find((x) => x.path === b.path)
      if (!p) return fail('That page can’t be archived.')
      const from = stateOf(value.pages.find((x) => x.path === p.path))
      if (from === to) return already()
      if (moved(from)) return stale()
      if (!mayMove(from)) return noMove()
      if (to === 'on' && from === 'hidden') verb = 'showed'
      value.pages = value.pages.filter((x) => x.path !== p.path)
      if (to !== 'on') value.pages.push({ path: p.path, ...mark })
      what = `the ${p.label} page (${p.path})`
    } else {
      const s = ARCHIVABLE.sections.find((x) => x.page === b.page && x.part === b.part)
      if (!s) return fail('That section can’t be archived.')
      const from = stateOf(value.sections.find((x) => x.page === s.page && x.part === s.part))
      if (from === to) return already()
      if (moved(from)) return stale()
      if (!mayMove(from)) return noMove()
      if (to === 'on' && from === 'hidden') verb = 'showed'
      value.sections = value.sections.filter((x) => !(x.page === s.page && x.part === s.part))
      if (to !== 'on') value.sections.push({ page: s.page, part: s.part, ...mark })
      const parent = s.part.includes('.') ? ARCHIVABLE.sections.find((x) => x.page === s.page && x.part === s.part.split('.')[0]) : null
      what = parent ? `“${s.label}” in the ${parent.label} section of ${s.path}` : `the ${s.label} section of ${s.path}`
    }
    const problem = await deps.save('archive', st.row, value)
    if (problem === STALE) return stale()
    if (problem) return fail(problem)
    await logActivity(env, me.name, verb, 'content', 'archive', `${me.name} ${verb} ${what}${note}`)
    return json({ ok: true, keys: ['archive'] })
  }

  if (b.what === 'item' || b.what === 'card') {
    const doc = clean(b.doc, 40)
    const l = b.what === 'card' ? LISTS.find((x) => x.doc === doc && x.path === b.path) : null
    if (b.what === 'item' ? !ITEM_DOCS[doc] : !l) return fail('That list can’t be archived from.')
    const st = await deps.load(doc)
    const value = structuredClone(st.current ?? null)
    const list = l ? listAt(value, l.path) : Array.isArray(value) ? value : null
    // The item shown on the Archive page: found by its address (or content), wherever it now is in the list.
    const want = typeof b.key === 'string' ? b.key : ''
    const index = want && list ? findIn(list, (x) => (l ? cardKey(x) : itemKey(doc, x)), want, b.index) : -1
    const item = list?.[index]
    if (!isObj(item)) return fail('This list has changed since the page was opened. Reload and try again.', 409)
    const from = l ? stateOf(item.archived) : itemState(item)
    if (from === to) return already()
    if (moved(from)) return stale()
    if (!mayMove(from)) return noMove()
    if (to === 'on' && from === 'hidden') verb = 'showed'
    // An article, service, custom page… is hidden with its own switch; a card with a mark.
    if (!l && (to === 'hidden' || 'hidden' in item)) item.hidden = to === 'hidden'
    if (to === 'on' || (!l && to === 'hidden')) delete item.archived
    // A mark keeps its id from hidden to archived to deleted and back, so the part stays the same one however its words change.
    else item.archived = { ...mark, id: markId(item) || crypto.randomUUID().slice(0, 8) }
    const problem = await deps.save(doc, st.row, value)
    if (problem === STALE) return stale()
    if (problem) return fail(problem)
    const what = l ? `the card “${cardTitle(item, index)}” in ${l.label} (${l.where})` : `the ${ITEM_DOCS[doc].toLowerCase()} “${itemTitle(doc, item)}”`
    await logActivity(env, me.name, verb, 'content', doc, `${me.name} ${verb} ${what}${note}`)
    return json({ ok: true, keys: [doc] })
  }
  return fail('Choose what to archive.')
}

/** deps.save's answer when the document changed after it was loaded. */
export const STALE = 'stale'
