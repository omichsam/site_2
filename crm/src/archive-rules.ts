// Website → Archive: the check of the archive document (src/archive.ts has the rest). No imports, so
// the tests run it directly.

/** What can be archived: site-defaults.json → archivable (passed in, so this file runs in tests too). */
export interface Catalogue {
  pages: { path: string; label: string; note?: string }[]
  sections: { page: string; path: string; part: string; label: string }[]
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

/** Why the archive document can't be saved, or null. */
export function archiveProblem(value: unknown, ARCHIVABLE: Catalogue): string | null {
  if (!isObj(value) || !Array.isArray(value.pages) || !Array.isArray(value.sections)) return 'The archive must list pages and sections.'
  const paths = new Set(ARCHIVABLE.pages.map((p) => p.path))
  const parts = new Set(ARCHIVABLE.sections.map((s) => `${s.page}.${s.part}`))
  const seen = new Set<string>()
  for (const p of value.pages) {
    if (!isObj(p) || typeof p.path !== 'string' || !paths.has(p.path)) return `The page ${isObj(p) ? String(p.path) : ''} can’t be archived.`
    if (seen.has(p.path)) return `${p.path} is archived twice.`
    seen.add(p.path)
  }
  for (const s of value.sections) {
    const k = isObj(s) ? `${s.page}.${s.part}` : ''
    if (!parts.has(k)) return `The section ${k} can’t be archived.`
    if (seen.has(k)) return `${k} is archived twice.`
    seen.add(k)
  }
  return null
}

