// What a content editor (without "Website developer") may change in a website document: the words
// and the photos, within a word limit per field. Links, web addresses, layout choices and the list
// of sections stay as they are, so the site can't be broken by accident. Developers may change all.
//
// The word limit of a field:
// - set by a website developer for that field (Website → the page → Developer view → Set limit), or
// - worked out from the website's built-in wording of that field (or, for a field the built-in site
//   doesn't have, from its current wording), with some room to spare, between a floor and a ceiling
//   for its kind (a title, a button, a paragraph…). It comes from the built-in wording so that it
//   doesn't creep up each time someone fills a field to its limit.
// The same limits are sent to the page editor, which counts as you type.
//
// Besides the limits, a content editor can't empty a field that has words (the page has a place for
// it), remove a photo (only replace it), or add a word over 40 letters (a pasted address or a
// run-together word stretches the layout on phones).

export const IMAGE_KEY = /^(image|image2|src|photo)$/
/** Fields only a developer changes: addresses, ids and layout. */
const LAYOUT = /^(to|slug|type|id|anchor|themeColor|icon|tone|background|imageSide|align|columns|position|height|page|date|category|noindex)$/
/** Fields named like a link: locked when they hold an address. (Some hold a button's wording, such as link: “All solutions”.) */
const LINKISH = /(href|Href|link|Link|url|Url)/
const looksLikeLink = (v: unknown) => typeof v !== 'string' || v === '' || /^(\/|#|https?:|mailto:|tel:|www\.)/i.test(v) || (!/\s/.test(v) && /\.[a-z]{2,}/i.test(v))
const TITLE = /^(title|headline|heading|photoTitle|noteTitle|ctaTitle|homeTitle|emptyTitle|enquiryTitle|name|question|subtitle)$/
const SHORT = /(Short$|^link$|^linkText$)|^(eyebrow|chip|photoTag|badgeTitle|label|step|role|author|ctaPrimary|ctaSecondary|buttonLabel|secondaryLabel|ctaLabel|ctaButton|linkLabel|apply|emptyButton|ctaEyebrow|value|tag)$/
const ARTICLE = /^(body|paragraphs|answer)$/
const LONG = /^(text|intro|lede|description|quote|support|delivery|summary|hero|introduction|idealFor|ctaText|metaDescription|roles|emptyText|noteText|caption|detail)$/
/** The longest word a content editor may add. */
export const LONGEST_WORD = 40

export const isLocked = (key: string, value: unknown) => LAYOUT.test(key) || (LINKISH.test(key) && looksLikeLink(value))
const withoutLinks = (s: string) => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
export const wordsIn = (s: string) => (withoutLinks(s).match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) || []).length
const linksIn = (s: string) => [...s.matchAll(/\]\(([^)\s]*)\)/g)].map((m) => m[1])
const longWords = (s: string) => withoutLinks(s).split(/\s+/).filter((w) => [...w].length > LONGEST_WORD)

/** The most words a field may hold, worked out from its built-in (or current) wording. */
export function wordLimit(key: string, current: string) {
  const [floor, ceiling] = TITLE.test(key) ? [8, 18] : SHORT.test(key) ? [4, 8] : /Alt$|^alt$/.test(key) ? [12, 30]
    : ARTICLE.test(key) ? [300, 3000] : LONG.test(key) || current.length > 90 ? [40, 220] : [12, 40]
  const words = wordsIn(current)
  return Math.max(words, Math.min(ceiling, Math.max(floor, Math.ceil(words * 1.3) + 2)))
}

type Json = unknown
type Path = (string | number)[]
const isObj = (v: Json): v is Record<string, Json> => !!v && typeof v === 'object' && !Array.isArray(v)
const textOf = (v: Json) => (Array.isArray(v) ? v.map(String).join('\n\n') : String(v ?? ''))
const at = (v: Json, path: Path): Json => path.reduce<Json>((x, k) => (x == null ? undefined : (x as Record<string, Json>)[k as string]), v)

/**
 * Every text field a content editor may change, with its word limit: { 'hero.title': 16, … }.
 * builtIn: the website's built-in version of the document; custom: limits a developer set ({ path: n }).
 */
export function wordLimits(value: Json, builtIn: Json = value, custom: Record<string, number> = {}) {
  const out: Record<string, number> = {}
  const limitFor = (path: Path, key: string, text: string) => {
    const p = path.join('.')
    if (custom[p] > 0) return custom[p]
    const original = at(builtIn, path)
    return wordLimit(key, typeof original === 'string' || Array.isArray(original) ? textOf(original) : text)
  }
  const walk = (v: Json, path: Path, key: string) => {
    if (key === 'archived') return // Website → Archive's mark: not wording
    if (key === 'paragraphs' && Array.isArray(v)) { out[path.join('.')] = limitFor(path, key, textOf(v)); return }
    if (typeof v === 'string') { if (!isLocked(key, v) && !IMAGE_KEY.test(key)) out[path.join('.')] = limitFor(path, key, v); return }
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i], key))
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) walk(x, [...path, k], k)
  }
  walk(value, [], '')
  return out
}

const where = (path: Path) => path.map((p) => (typeof p === 'number' ? `item ${p + 1}` : p.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase())).join(' › ') || 'this part'

/** Why a content editor's change can't be saved, or null. base: the document as it is now; limits: from wordLimits(base, …). */
export function simpleEditProblem(base: Json, next: Json, limits: Record<string, number> = wordLimits(base), path: Path = [], key = ''): string | null {
  const here = where(path)
  // Website → Archive's mark on an item: only website developers archive and restore.
  if (key === 'archived') return JSON.stringify(base) === JSON.stringify(next) ? null : `${here}: only a website developer can archive, delete or restore it.`
  if (key === 'paragraphs' && Array.isArray(base)) {
    if (!Array.isArray(next) || next.some((x) => typeof x !== 'string')) return `${here}: the text must stay text.`
    return textProblem(textOf(base), textOf(next), limits[path.join('.')], here)
  }
  if (typeof base === 'string') {
    if (typeof next !== 'string') return `${here} can’t be changed into something else.`
    if (base === next) return null
    if (IMAGE_KEY.test(key)) {
      if (next === '' && base !== '') return `${here}: a photo can be replaced, but not removed (the page has a place for it). Choose another photo instead.`
      return next === '' || /^\/(media|images)\/[\w./-]+$/.test(next) ? null : `${here}: choose a photo from the website’s images.`
    }
    if (isLocked(key, base)) return `${here} is a link or a layout setting: only a website developer can change it.`
    return textProblem(base, next, limits[path.join('.')], here)
  }
  if (Array.isArray(base)) {
    if (!Array.isArray(next)) return `${here} must stay a list.`
    if (next.length !== base.length) return `${here}: only a website developer can add or remove items.`
    for (let i = 0; i < base.length; i++) { const p = simpleEditProblem(base[i], next[i], limits, [...path, i], key); if (p) return p }
    return null
  }
  if (isObj(base)) {
    if (!isObj(next)) return `${here} must stay a set of fields.`
    const a = Object.keys(base).sort().join(','), b = Object.keys(next).sort().join(',')
    if (a !== b) return `${here}: only a website developer can add or remove fields.`
    for (const k of Object.keys(base)) { const p = simpleEditProblem(base[k], next[k], limits, [...path, k], k); if (p) return p }
    return null
  }
  // Switches, numbers and empty values: layout, not wording.
  return JSON.stringify(base) === JSON.stringify(next) ? null : `${here} is a setting: only a website developer can change it.`
}

function textProblem(base: string, next: string, limit: number | undefined, here: string) {
  const words = wordsIn(next)
  if (wordsIn(base) > 0 && words === 0) return `${here} can’t be left empty: the page has a place for it. Write something short instead.`
  if (limit && words > limit) return `${here} has ${words} words; it can have at most ${limit}. Shorten it, so it still fits its place on the page.`
  const known = new Set(longWords(base))
  const long = longWords(next).find((w) => !known.has(w))
  if (long) return `${here}: “${long.slice(0, 30)}…” is too long for one word (over ${LONGEST_WORD} letters) and would stretch the page on phones. Add spaces, or leave web addresses out.`
  const knownLinks = new Set(linksIn(base))
  const added = linksIn(next).find((l) => !knownLinks.has(l))
  if (added !== undefined) return `${here}: the link “${added}” is new or changed. Links are kept as they are; ask a website developer to change one.`
  if (/<\s*[a-z!/]/i.test(next) && !/<\s*[a-z!/]/i.test(base)) return `${here}: HTML can’t be added to the text.`
  return null
}
