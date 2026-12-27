// Content published from the Avenyra Portal (crm/ → Website).
//
// scripts/pull-content.mjs downloads the published content into cms.json just
// before every build. Each content module keeps its own built-in defaults and
// asks this file for the portal's version: when the portal has published a
// part, the site uses it; otherwise the defaults in the code are used. Without
// cms.json (a fresh checkout, or no portal) the site is built from the code alone.

export interface CmsData {
  /** When the content was pulled. */
  pulledAt?: string
  /** Published documents, by key: settings, copy.home, articles, pages… */
  docs?: Record<string, unknown>
  /** Width and height of images uploaded in the portal, by path (/media/…). */
  media?: Record<string, [number, number]>
  /** Share images that exist in public/og (without .jpg). */
  ogFiles?: string[]
  /** Open vacancies from the portal (GET /api/jobs) at build time; missing when never pulled. */
  jobs?: unknown[]
}

const files = import.meta.glob<CmsData>('./cms.json', { eager: true, import: 'default' })
export const cms: CmsData = files['./cms.json'] ?? {}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * The defaults with the portal's values laid over them. Objects merge key by
 * key, so a field added in the code later still has a value; arrays and plain
 * values are replaced whole. A value of the wrong kind is ignored.
 */
export function deepMerge<T>(base: T, over: unknown): T {
  if (over === undefined || over === null) return base
  if (isObject(base)) {
    if (!isObject(over)) return base
    const out: Record<string, unknown> = { ...base }
    for (const [k, v] of Object.entries(over)) out[k] = k in base ? deepMerge((base as Record<string, unknown>)[k], v) : v
    return out as T
  }
  if (Array.isArray(base)) return (Array.isArray(over) ? over : base) as T
  if (typeof base === 'string') return (typeof over === 'string' ? over : base) as T
  if (typeof base === 'number') return (typeof over === 'number' ? over : base) as T
  if (typeof base === 'boolean') return (typeof over === 'boolean' ? over : base) as T
  return over as T
}

/** A value without the list items archived or deleted in Website → Archive (cards in the page wording). */
function withoutArchived(v: unknown): unknown {
  if (Array.isArray(v)) return v.filter((x) => !(isObject(x) && x.archived)).map(withoutArchived)
  if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withoutArchived(x)]))
  return v
}

/** A document from the portal merged over the code's defaults. */
export function fromCms<T>(key: string, defaults: T): T {
  return deepMerge(defaults, withoutArchived(cms.docs?.[key]))
}

/**
 * A list from the portal (articles, services…), or the code's list. Each item
 * is laid over `blank` (empty values of the right kind), so a missing field
 * can never break a page. Items marked hidden in the portal, or archived (Website → Archive), are left out.
 */
export function listFromCms<T extends object>(key: string, defaults: T[], blank: T): T[] {
  const list = cms.docs?.[key]
  if (!Array.isArray(list)) return defaults
  return list
    .filter(isObject)
    .filter((item) => item.hidden !== true && !item.archived)
    .map((item) => deepMerge(blank, item))
}

/** Whether a prerendered share image exists in public/og. */
export function hasOgImage(name: string) {
  return !cms.ogFiles || cms.ogFiles.includes(name)
}
