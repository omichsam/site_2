// Website → Archive: parts of the website taken off it without deleting them, to bring back later.
// Only website developers archive and restore. Each change is a draft of the document it touches,
// like any other edit, and reaches the website when it is published.
//
// - Built-in pages and sections of them: listed in the "archive" document ({ pages, sections }).
//   What may be archived comes from the website's code (src/content/archive.ts → site-defaults.json).
// - Articles, services, industries, service pillars, custom pages and extra sections: the item gets
//   archived: { at, by } in its own document, and the website leaves it out.
import type { User } from './auth'
import { logActivity } from './activity'
import { can, denied } from './permissions'
import { type Env, clean, fail, json, nowIso } from './util'
import type { Catalogue } from './archive-rules'

/** The lists whose items can be archived, with a name for one item. */
export const ITEM_DOCS: Record<string, string> = {
  articles: 'Insights article', services: 'Service', industries: 'Industry', pillars: 'Service pillar', pages: 'Custom page', sections: 'Extra section',
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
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

/** A short fingerprint of a text (FNV-1a), to tell extra sections apart: they have no address. */
const fingerprint = (t: string) => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) } return (h >>> 0).toString(36) }
/** What identifies an item: its address, or for an extra section its page and content (without the mark). */
const itemKey = (doc: string, item: unknown) => {
  if (!isObj(item)) return ''
  if (doc !== 'sections') return typeof item.slug === 'string' ? item.slug : ''
  const { archived: _a, ...rest } = item
  return `${String(item.page ?? '')}~${fingerprint(JSON.stringify(rest))}`
}

/** GET and POST /api/cms/archive. */
export async function archiveRoute(req: Request, env: Env, me: User, deps: ArchiveDeps): Promise<Response> {
  const ARCHIVABLE = deps.catalogue
  const developer = can(me, 'website.developer')
  if (req.method === 'GET') {
    const arch = await deps.load('archive')
    const cur = (isObj(arch.current) ? arch.current : {}) as { pages?: Obj[]; sections?: Obj[] }
    const live = (isObj(arch.live) ? arch.live : {}) as { pages?: Obj[]; sections?: Obj[] }
    const pageIn = (list: Obj[] | undefined, path: string) => (list ?? []).find((p) => p.path === path)
    const secIn = (list: Obj[] | undefined, page: string, part: string) => (list ?? []).find((s) => s.page === page && s.part === part)
    // Parts of the content that link to a page (a button's link, or [text](/about) in wording), in a draft
    // or on the live site. The website hides those links while the page is archived (src/components/
    // SiteLink.tsx), so whoever archives it can check the words still read well without them.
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
        const twin = (liveList.find((x) => itemKey(doc, x) === key)
          ?? (doc === 'sections' && isObj(liveList[index]) && (liveList[index] as Obj).page === item.page ? liveList[index] : undefined)) as Obj | undefined
        const path = itemPath(doc, item)
        items.push({
          doc, kind: ITEM_DOCS[doc], index, key, title: itemTitle(doc, item), path, hidden: item.hidden === true,
          archived: !!item.archived, live: isObj(twin) ? !!twin.archived : false, linkedFrom: doc === 'sections' ? [] : linkedFrom(path), ...(stamp(item.archived) ?? {}),
        })
      }
    }
    return json({
      ok: true, canArchive: developer,
      pages: ARCHIVABLE.pages.map((p) => { const a = pageIn(cur.pages, p.path); return { ...p, archived: !!a, live: !!pageIn(live.pages, p.path), linkedFrom: linkedFrom(p.path), ...(stamp(a) ?? {}) } }),
      sections: ARCHIVABLE.sections.map((s) => { const a = secIn(cur.sections, s.page, s.part); return { ...s, archived: !!a, live: !!secIn(live.sections, s.page, s.part), ...(stamp(a) ?? {}) } }),
      items,
    })
  }

  if (req.method !== 'POST') return fail('Not found', 404)
  if (!developer) return denied('archive or restore parts of the website (it needs “Website developer”)')
  const b = (await req.json().catch(() => ({}))) as Obj
  if (typeof b.archive !== 'boolean') return fail('Say whether to archive or restore.')
  const archive = b.archive
  const mark = { at: nowIso(), by: me.name }
  const verb = archive ? 'archived' : 'restored'
  const already = () => json({ ok: true, keys: [], unchanged: true })
  const stale = () => fail('This part of the website was changed by someone else just now. Reload and try again.', 409)

  if (b.what === 'page' || b.what === 'section') {
    const st = await deps.load('archive')
    const value = structuredClone(isObj(st.current) ? st.current : { pages: [], sections: [] }) as { pages: Obj[]; sections: Obj[] }
    value.pages = Array.isArray(value.pages) ? value.pages : []
    value.sections = Array.isArray(value.sections) ? value.sections : []
    let what = ''
    if (b.what === 'page') {
      const p = ARCHIVABLE.pages.find((x) => x.path === b.path)
      if (!p) return fail('That page can’t be archived.')
      // Asking again for what is already so changes nothing (and keeps who archived it, and when).
      if (value.pages.some((x) => x.path === p.path) === archive) return already()
      value.pages = value.pages.filter((x) => x.path !== p.path)
      if (archive) value.pages.push({ path: p.path, ...mark })
      what = `the ${p.label} page (${p.path})`
    } else {
      const s = ARCHIVABLE.sections.find((x) => x.page === b.page && x.part === b.part)
      if (!s) return fail('That section can’t be archived.')
      if (value.sections.some((x) => x.page === s.page && x.part === s.part) === archive) return already()
      value.sections = value.sections.filter((x) => !(x.page === s.page && x.part === s.part))
      if (archive) value.sections.push({ page: s.page, part: s.part, ...mark })
      what = `the ${s.label} section of ${s.path}`
    }
    const problem = await deps.save('archive', st.row, value)
    if (problem === STALE) return stale()
    if (problem) return fail(problem)
    await logActivity(env, me.name, verb, 'content', 'archive', `${me.name} ${verb} ${what} (a draft until published)`)
    return json({ ok: true, keys: ['archive'] })
  }

  if (b.what === 'item') {
    const doc = clean(b.doc, 40)
    if (!ITEM_DOCS[doc]) return fail('That list can’t be archived from.')
    const st = await deps.load(doc)
    const list = structuredClone(Array.isArray(st.current) ? st.current : []) as unknown[]
    // The item shown on the Archive page: found by its address (or content), wherever it now is in the list.
    const want = typeof b.key === 'string' ? b.key : ''
    const index = want ? list.findIndex((x) => itemKey(doc, x) === want) : -1
    const item = list[index]
    if (!isObj(item)) return fail('This list has changed since the page was opened. Reload and try again.', 409)
    if (!!item.archived === archive) return already()
    if (archive) item.archived = mark
    else delete item.archived
    const problem = await deps.save(doc, st.row, list)
    if (problem === STALE) return stale()
    if (problem) return fail(problem)
    await logActivity(env, me.name, verb, 'content', doc, `${me.name} ${verb} the ${ITEM_DOCS[doc].toLowerCase()} “${itemTitle(doc, item)}” (a draft until published)`)
    return json({ ok: true, keys: [doc] })
  }
  return fail('Choose what to archive.')
}

/** deps.save's answer when the document changed after it was loaded. */
export const STALE = 'stale'

/** Website → Archive's marks with who and when taken out, for the public content the website downloads. */
export function withoutArchiveDetails(key: string, value: unknown): unknown {
  if (key === 'archive' && isObj(value)) {
    return {
      pages: Array.isArray(value.pages) ? value.pages.map((p) => (isObj(p) ? { path: p.path } : p)) : [],
      sections: Array.isArray(value.sections) ? value.sections.map((x) => (isObj(x) ? { page: x.page, part: x.part } : x)) : [],
    }
  }
  if (ITEM_DOCS[key] && Array.isArray(value)) return value.map((x) => (isObj(x) && x.archived ? { ...x, archived: true } : x))
  return value
}

/** The item documents' archived items, by what identifies them, to see whether a discard or reset would change them. */
export function archivedKeys(key: string, value: unknown) {
  if (key === 'archive') return isObj(value) ? JSON.stringify([value.pages, value.sections].map((l) => (Array.isArray(l) ? l.map((x) => (isObj(x) ? `${x.path ?? ''}${x.page ?? ''}.${x.part ?? ''}` : '')).sort() : []))) : ''
  if (!ITEM_DOCS[key] || !Array.isArray(value)) return ''
  return value.filter((x) => isObj(x) && x.archived).map((x) => itemKey(key, x)).sort().join('|')
}
