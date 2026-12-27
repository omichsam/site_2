// Website → Archive: the check of the archive document, and what identifies and strips the marks
// (src/archive.ts has the rest). No imports, so the tests run it directly.

/** What can be archived: site-defaults.json → archivable (passed in, so this file runs in tests too). */
export interface Catalogue {
  pages: { path: string; label: string; note?: string }[]
  /** Subsections too: their part is the section's, a dot and their own ('portals.client'). */
  sections: { page: string; path: string; part: string; label: string }[]
  /** Lists of cards in the page wording, each card hidden, archived or deleted on its own. */
  lists?: { doc: string; path: string; label: string; where: string }[]
}

export type Obj = Record<string, unknown>
export type State = 'on' | 'hidden' | 'archived' | 'deleted'
export const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
/** The state an archive entry or a card's mark gives: on the website, hidden, archived or deleted.
 *  Hidden is the quick off-switch every website editor has; archived and deleted are for developers. */
export const stateOf = (mark: unknown): State =>
  !mark ? 'on' : isObj(mark) && mark.deleted === true ? 'deleted' : isObj(mark) && mark.hidden === true ? 'hidden' : 'archived'
/** An article, service, custom page…: its archive mark, else its own "hidden" switch. */
export const itemState = (item: unknown): State => (!isObj(item) ? 'on' : item.archived ? stateOf(item.archived) : item.hidden === true ? 'hidden' : 'on')
/** Moves anyone who edits the website may make: hiding and showing. The rest needs "Website developer". */
export const editorMove = (from: State, to: State) => (from === 'on' || from === 'hidden') && (to === 'on' || to === 'hidden')

/** The lists whose items can be archived, with a name for one item. */
export const ITEM_DOCS: Record<string, string> = {
  articles: 'Insights article', services: 'Service', industries: 'Industry', pillars: 'Service pillar', pages: 'Custom page', sections: 'Extra section',
}

/** A short fingerprint of a text (FNV-1a), to tell apart items with no address. */
const fingerprint = (t: string) => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) } return (h >>> 0).toString(36) }
const withoutMark = (item: Obj) => { const { archived: _a, ...rest } = item; return rest }
/** What identifies an item: its address, or for an extra section its page and content (without the mark). */
export const itemKey = (doc: string, item: unknown) => {
  if (!isObj(item)) return ''
  if (doc !== 'sections') return typeof item.slug === 'string' ? item.slug : ''
  return `${String(item.page ?? '')}~${fingerprint(JSON.stringify(withoutMark(item)))}`
}
/** What identifies a card in a list: its content (without the mark). */
export const cardKey = (card: unknown) => (isObj(card) ? fingerprint(JSON.stringify(withoutMark(card))) : '')

/** Sections the website no longer has. An archive document saved before they went may still list them:
 *  they are accepted (and ignored by the website) so they never block a save, and dropped at the next change. */
export const RETIRED_SECTIONS = new Set(['home.portals.recruiter'])

/** Why the archive document can't be saved, or null. */
export function archiveProblem(value: unknown, ARCHIVABLE: Catalogue): string | null {
  if (!isObj(value) || !Array.isArray(value.pages) || !Array.isArray(value.sections)) return 'The archive must list pages and sections.'
  const paths = new Set(ARCHIVABLE.pages.map((p) => p.path))
  const parts = new Set(ARCHIVABLE.sections.map((s) => `${s.page}.${s.part}`))
  const seen = new Set<string>()
  for (const p of value.pages) {
    if (!isObj(p) || typeof p.path !== 'string' || !paths.has(p.path)) return `The page ${isObj(p) ? String(p.path) : ''} can’t be archived.`
    if (seen.has(p.path)) return `${p.path} is archived twice.`
    for (const f of ['deleted', 'hidden']) if (f in p && typeof p[f] !== 'boolean') return `${p.path}: ${f} must be true or false.`
    seen.add(p.path)
  }
  for (const s of value.sections) {
    const k = isObj(s) ? `${s.page}.${s.part}` : ''
    if (RETIRED_SECTIONS.has(k)) continue
    if (!parts.has(k)) return `The section ${k} can’t be archived.`
    if (seen.has(k)) return `${k} is archived twice.`
    for (const f of ['deleted', 'hidden']) if (isObj(s) && f in s && typeof s[f] !== 'boolean') return `${k}: ${f} must be true or false.`
    seen.add(k)
  }
  return null
}

/** Website → Archive's marks without who did it and when (and whether it was deleted), for the public
 *  content the website downloads: the website needs only to know a part is off it. */
export function withoutArchiveDetails(key: string, value: unknown): unknown {
  if (key === 'archive' && isObj(value)) {
    return {
      pages: Array.isArray(value.pages) ? value.pages.map((p) => (isObj(p) ? { path: p.path } : p)) : [],
      sections: Array.isArray(value.sections) ? value.sections.map((x) => (isObj(x) ? { page: x.page, part: x.part } : x)) : [],
    }
  }
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map((x) => (isObj(x) && x.archived ? { ...(strip(x) as Obj), archived: true } : strip(x)))
    if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x)]))
    return v
  }
  return strip(value)
}

/** The marks in a document (archived or deleted, by what identifies the part), to see whether a
 *  discard or reset would archive, delete or restore anything. */
export function archivedKeys(key: string, value: unknown) {
  if (key === 'archive') {
    return isObj(value) ? JSON.stringify([value.pages, value.sections].map((l) => (Array.isArray(l) ? l.map((x) => (isObj(x) ? `${x.path ?? ''}${x.page ?? ''}.${x.part ?? ''}:${stateOf(x)}` : '')).sort() : []))) : ''
  }
  // A marked item or card is known by its mark's id, so changing its words doesn't count. Older marks
  // have none: an article, service… by its address, anything else by its place in the list.
  const who = (x: Obj, index: number) => {
    const id = isObj(x.archived) && typeof x.archived.id === 'string' ? x.archived.id : ''
    return id ? `id:${id}` : ITEM_DOCS[key] && key !== 'sections' ? itemKey(key, x) : `#${index}`
  }
  const out: string[] = []
  const walk = (v: unknown, path: string) => {
    if (Array.isArray(v)) v.forEach((x, i) => { if (isObj(x) && x.archived) out.push(`${path}~${who(x, i)}:${stateOf(x.archived)}`); if (!ITEM_DOCS[key]) walk(x, path) })
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k)
  }
  walk(value, '')
  return out.sort().join('|')
}

/** The id of an item's or card's mark, if it has one. */
export const markId = (x: unknown) => (isObj(x) && isObj(x.archived) && typeof x.archived.id === 'string' ? x.archived.id : '')

/** The live twin of an item or card: the one with the same mark, else the same content, else in the same place. */
export function twinOf(list: unknown[], x: Obj, index: number, key: (v: unknown) => string, samePlace = true): Obj | undefined {
  const id = markId(x)
  const found = (id ? list.find((y) => markId(y) === id) : undefined) ?? list.find((y) => key(y) === key(x)) ?? (samePlace ? list[index] : undefined)
  return isObj(found) ? found : undefined
}

/** Where an item or card is in a list: at the place the page showed it if it is still there, else wherever it now is. */
export const findIn = (list: unknown[], key: (v: unknown) => string, want: string, hint: unknown) =>
  typeof hint === 'number' && key(list[hint]) === want ? hint : list.findIndex((x) => key(x) === want)
