// What a content editor (without "Website developer") may change in a website document: the words
// and the photos, within a word limit per field. Links, web addresses, layout choices and the list
// of sections stay as they are, so the site can't be broken by accident. Developers may change all.
//
// The word limit of a field comes from the text it has now (its built-in or published wording),
// with some room to spare, between a floor and a ceiling for its kind (a title, a button, a
// paragraph…). The same limits are sent to the page editor, which counts as you type.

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

export const isLocked = (key: string, value: unknown) => LAYOUT.test(key) || (LINKISH.test(key) && looksLikeLink(value))
export const wordsIn = (s: string) => (s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) || []).length
const linksIn = (s: string) => [...s.matchAll(/\]\(([^)\s]*)\)/g)].map((m) => m[1])

/** The most words a field may hold, from its current text. */
export function wordLimit(key: string, current: string) {
  const [floor, ceiling] = TITLE.test(key) ? [8, 18] : SHORT.test(key) ? [4, 8] : /Alt$|^alt$/.test(key) ? [12, 30]
    : ARTICLE.test(key) ? [300, 3000] : LONG.test(key) || current.length > 90 ? [40, 220] : [12, 40]
  const words = wordsIn(current)
  return Math.max(words, Math.min(ceiling, Math.max(floor, Math.ceil(words * 1.3) + 2)))
}

type Json = unknown
const isObj = (v: Json): v is Record<string, Json> => !!v && typeof v === 'object' && !Array.isArray(v)
const textOf = (v: Json) => (Array.isArray(v) ? v.map(String).join('\n\n') : String(v ?? ''))

/** Every text field a content editor may change, with its word limit: { 'hero.title': 16, … }. */
export function wordLimits(value: Json, path: (string | number)[] = [], key = '', out: Record<string, number> = {}) {
  if (key === 'paragraphs' && Array.isArray(value)) { out[path.join('.')] = wordLimit(key, textOf(value)); return out }
  if (typeof value === 'string') { if (!isLocked(key, value) && !IMAGE_KEY.test(key)) out[path.join('.')] = wordLimit(key, value); return out }
  if (Array.isArray(value)) value.forEach((x, i) => wordLimits(x, [...path, i], key, out))
  else if (isObj(value)) for (const [k, x] of Object.entries(value)) wordLimits(x, [...path, k], k, out)
  return out
}

const where = (path: (string | number)[]) => path.map((p) => (typeof p === 'number' ? `item ${p + 1}` : p.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase())).join(' › ') || 'this part'

/** Why a content editor's change can't be saved, or null. base is the document as it is now. */
export function simpleEditProblem(base: Json, next: Json, path: (string | number)[] = [], key = ''): string | null {
  const at = where(path)
  if (key === 'paragraphs' && Array.isArray(base)) {
    if (!Array.isArray(next) || next.some((x) => typeof x !== 'string')) return `${at}: the text must stay text.`
    return textProblem(key, textOf(base), textOf(next), at)
  }
  if (typeof base === 'string') {
    if (typeof next !== 'string') return `${at} can’t be changed into something else.`
    if (base === next) return null
    if (IMAGE_KEY.test(key)) return next === '' || /^\/(media|images)\/[\w./-]+$/.test(next) ? null : `${at}: choose a photo from the website’s images.`
    if (isLocked(key, base)) return `${at} is a link or a layout setting: only a website developer can change it.`
    return textProblem(key, base, next, at)
  }
  if (Array.isArray(base)) {
    if (!Array.isArray(next)) return `${at} must stay a list.`
    if (next.length !== base.length) return `${at}: only a website developer can add or remove items.`
    for (let i = 0; i < base.length; i++) { const p = simpleEditProblem(base[i], next[i], [...path, i], key); if (p) return p }
    return null
  }
  if (isObj(base)) {
    if (!isObj(next)) return `${at} must stay a set of fields.`
    const a = Object.keys(base).sort().join(','), b = Object.keys(next).sort().join(',')
    if (a !== b) return `${at}: only a website developer can add or remove fields.`
    for (const k of Object.keys(base)) { const p = simpleEditProblem(base[k], next[k], [...path, k], k); if (p) return p }
    return null
  }
  // Switches, numbers and empty values: layout, not wording.
  return JSON.stringify(base) === JSON.stringify(next) ? null : `${at} is a setting: only a website developer can change it.`
}

function textProblem(key: string, base: string, next: string, at: string) {
  const limit = wordLimit(key, base), words = wordsIn(next)
  if (words > limit) return `${at} has ${words} words; it can have at most ${limit}. Shorten it, so it still fits its place on the page.`
  const known = new Set(linksIn(base))
  const added = linksIn(next).find((l) => !known.has(l))
  if (added !== undefined) return `${at}: the link “${added}” is new or changed. Links are kept as they are; ask a website developer to change one.`
  if (/<\s*[a-z!/]/i.test(next) && !/<\s*[a-z!/]/i.test(base)) return `${at}: HTML can’t be added to the text.`
  return null
}
