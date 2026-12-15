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
  /** Every document's current version, with its name, to find links to a page. */
  all: () => Promise<{ key: string; label: string; current: unknown }[]>
  /** Saves a draft the way the document editor does (with a revision), after checkDoc. */
  save: (key: string, row: DocState['row'], value: unknown) => Promise<string | null>
}

const itemTitle = (doc: string, item: Obj) =>
  doc === 'sections' ? `${String(item.page ?? '?')} · ${item.position === 'start' ? 'top' : 'bottom'} of the page · ${Array.isArray(item.blocks) ? item.blocks.length : 0} section(s)`
    : String(item.title || item.name || item.slug || 'Untitled')
const itemPath = (doc: string, item: Obj) =>
  doc === 'articles' ? `/insights/${item.slug}` : doc === 'services' || doc === 'pillars' ? `/services/${item.slug}` : doc === 'pages' ? `/${item.slug}` : doc === 'industries' ? `/industries#${item.slug}` : String(item.page ?? '')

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
    // Parts of the content that link to each page (a button's link, or [text](/about) in wording), so
    // whoever archives it knows what to change. Links built into the website's pages aren't listed.
    const docs = await deps.all()
    const linkedFrom = (path: string) => docs.filter((d) => d.key !== 'archive' && new RegExp(`["(]${path.replace(/[/-]/g, '\\$&')}(?:[/?#")])`).test(JSON.stringify(d.current))).map((d) => d.label)
    const items = []
    for (const doc of Object.keys(ITEM_DOCS)) {
      const st = await deps.load(doc)
      const list = Array.isArray(st.current) ? st.current : []
      const liveList = Array.isArray(st.live) ? st.live : []
      for (const [index, item] of list.entries()) {
        if (!isObj(item)) continue
        // What is live for this item: the published one with the same address (or place, for extra sections).
        const twin = (doc === 'sections' ? liveList[index] : liveList.find((x) => isObj(x) && x.slug === item.slug)) as Obj | undefined
        items.push({
          doc, kind: ITEM_DOCS[doc], index, slug: typeof item.slug === 'string' ? item.slug : '', page: typeof item.page === 'string' ? item.page : '',
          title: itemTitle(doc, item), path: itemPath(doc, item), hidden: item.hidden === true,
          archived: !!item.archived, live: isObj(twin) ? !!twin.archived : false, ...(stamp(item.archived) ?? {}),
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
  const archive = b.archive === true
  const mark = { at: nowIso(), by: me.name }
  const verb = archive ? 'archived' : 'restored'

  if (b.what === 'page' || b.what === 'section') {
    const st = await deps.load('archive')
    const value = structuredClone(isObj(st.current) ? st.current : { pages: [], sections: [] }) as { pages: Obj[]; sections: Obj[] }
    value.pages = Array.isArray(value.pages) ? value.pages : []
    value.sections = Array.isArray(value.sections) ? value.sections : []
    let what = ''
    if (b.what === 'page') {
      const p = ARCHIVABLE.pages.find((x) => x.path === b.path)
      if (!p) return fail('That page can’t be archived.')
      value.pages = value.pages.filter((x) => x.path !== p.path)
      if (archive) value.pages.push({ path: p.path, ...mark })
      what = `the ${p.label} page (${p.path})`
    } else {
      const s = ARCHIVABLE.sections.find((x) => x.page === b.page && x.part === b.part)
      if (!s) return fail('That section can’t be archived.')
      value.sections = value.sections.filter((x) => !(x.page === s.page && x.part === s.part))
      if (archive) value.sections.push({ page: s.page, part: s.part, ...mark })
      what = `the ${s.label} section of ${s.path}`
    }
    const problem = await deps.save('archive', st.row, value)
    if (problem) return fail(problem)
    await logActivity(env, me.name, verb, 'content', 'archive', `${me.name} ${verb} ${what} (a draft until published)`)
    return json({ ok: true, keys: ['archive'] })
  }

  if (b.what === 'item') {
    const doc = clean(b.doc, 40)
    if (!ITEM_DOCS[doc]) return fail('That list can’t be archived from.')
    const st = await deps.load(doc)
    const list = structuredClone(Array.isArray(st.current) ? st.current : []) as unknown[]
    const index = Number(b.index)
    const item = list[index]
    // The item must still be the one shown: same address, or same page for extra sections.
    if (!isObj(item) || (doc === 'sections' ? item.page !== b.page : item.slug !== b.slug)) return fail('This list has changed since the page was opened. Reload and try again.', 409)
    if (archive) item.archived = mark
    else delete item.archived
    const problem = await deps.save(doc, st.row, list)
    if (problem) return fail(problem)
    await logActivity(env, me.name, verb, 'content', doc, `${me.name} ${verb} the ${ITEM_DOCS[doc].toLowerCase()} “${itemTitle(doc, item)}” (a draft until published)`)
    return json({ ok: true, keys: [doc] })
  }
  return fail('Choose what to archive.')
}
