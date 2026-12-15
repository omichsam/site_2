// Pages and sections built in the portal (Website → Custom pages and Website →
// Extra sections). Each is a list of blocks; components/Blocks.tsx draws them.
import { cms } from './cms'

export type Background = 'plain' | 'alt' | 'dark'

interface Base { id?: string; type: string; background?: Background; anchor?: string; hidden?: boolean }
export interface TextBlock extends Base { type: 'text'; eyebrow?: string; heading?: string; body?: string; align?: 'left' | 'center' }
export interface ImageTextBlock extends Base {
  type: 'imageText'; eyebrow?: string; heading?: string; body?: string; image?: string; imageAlt?: string
  imageSide?: 'left' | 'right'; buttonLabel?: string; buttonLink?: string
}
export interface CardsBlock extends Base { type: 'cards'; eyebrow?: string; heading?: string; intro?: string; columns?: number; items?: { title?: string; text?: string; image?: string; link?: string }[] }
export interface ListBlock extends Base { type: 'checklist'; eyebrow?: string; heading?: string; intro?: string; items?: string[] }
export interface StepsBlock extends Base { type: 'steps'; eyebrow?: string; heading?: string; intro?: string; items?: { title?: string; text?: string }[] }
export interface FaqBlock extends Base { type: 'faq'; eyebrow?: string; heading?: string; items?: { question?: string; answer?: string }[] }
export interface CtaBlock extends Base { type: 'cta'; heading?: string; text?: string; buttonLabel?: string; buttonLink?: string; secondaryLabel?: string; secondaryLink?: string }
export interface QuoteBlock extends Base { type: 'quote'; quote?: string; name?: string; role?: string; image?: string }
export interface StatsBlock extends Base { type: 'stats'; eyebrow?: string; heading?: string; items?: { value?: string; label?: string }[] }
export interface GalleryBlock extends Base { type: 'gallery'; eyebrow?: string; heading?: string; images?: { src?: string; alt?: string; caption?: string }[] }
export interface VideoBlock extends Base { type: 'video'; eyebrow?: string; heading?: string; url?: string; caption?: string }
export interface HtmlBlock extends Base { type: 'embed'; heading?: string; url?: string; height?: number }

export type Block =
  | TextBlock | ImageTextBlock | CardsBlock | ListBlock | StepsBlock | FaqBlock
  | CtaBlock | QuoteBlock | StatsBlock | GalleryBlock | VideoBlock | HtmlBlock

export interface CustomPage {
  slug: string
  title: string
  /** For search engines and link previews. */
  description: string
  eyebrow?: string
  heading?: string
  lede?: string
  image?: string
  imageAlt?: string
  showInNav?: boolean
  showInFooter?: boolean
  noindex?: boolean
  hidden?: boolean
  blocks: Block[]
}

/** Extra blocks added to one of the built-in pages, after its own content. */
export interface ExtraSection {
  /** The page path, e.g. /about or /services/hr-outsourcing. */
  page: string
  /** start: just after the page's opening section; end: before the footer. */
  position?: 'start' | 'end'
  hidden?: boolean
  blocks: Block[]
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

// Paths the site already uses; a custom page can't take one of them.
const RESERVED = new Set(['', 'about', 'services', 'industries', 'careers', 'jobs', 'talent-pool', 'insights', 'contact', 'privacy', 'terms', 'releases', 'media', 'images', 'og', 'assets'])

export const slugOk = (slug: string) => /^[a-z0-9][a-z0-9-]*$/.test(slug) && !RESERVED.has(slug)

const blocksOf = (v: unknown): Block[] => (Array.isArray(v) ? v.filter(isObj).filter((b) => typeof b.type === 'string' && b.hidden !== true) as unknown as Block[] : [])

export const customPages: CustomPage[] = (Array.isArray(cms.docs?.pages) ? cms.docs.pages : [])
  .filter(isObj)
  .filter((p) => p.hidden !== true && !p.archived && typeof p.slug === 'string' && slugOk(p.slug) && typeof p.title === 'string')
  .map((p) => ({ ...(p as unknown as CustomPage), description: String(p.description ?? ''), blocks: blocksOf(p.blocks) }))

export const getCustomPage = (slug: string) => customPages.find((p) => p.slug === slug)

const sections: ExtraSection[] = (Array.isArray(cms.docs?.sections) ? cms.docs.sections : [])
  .filter(isObj)
  .filter((s) => s.hidden !== true && !s.archived && typeof s.page === 'string')
  .map((s) => ({ ...(s as unknown as ExtraSection), blocks: blocksOf(s.blocks) }))

const clean = (path: string) => (path.length > 1 ? path.replace(/\/$/, '') : path)

/** Extra blocks for a built-in page at one position. */
export function sectionsFor(pathname: string, position: 'start' | 'end'): Block[] {
  const path = clean(pathname)
  return sections.filter((s) => clean(s.page) === path && (s.position ?? 'end') === position).flatMap((s) => s.blocks)
}

const anchorsOf = (blocks: unknown): string[] =>
  (Array.isArray(blocks) ? blocks : []).filter(isObj).map((b) => (typeof b.anchor === 'string' ? b.anchor : '')).filter(Boolean)

/** Jump targets (block anchors) on a page as the site shows it: its extra sections, or the custom page's blocks. */
export function anchorsOn(pathname: string): Set<string> {
  const path = clean(pathname)
  const own = customPages.find((p) => `/${p.slug}` === path)
  return new Set([...sections.filter((s) => clean(s.page) === path).flatMap((s) => anchorsOf(s.blocks)), ...(own ? anchorsOf(own.blocks) : [])])
}

/** Every block anchor written in the portal for a page, shown or not (archived, hidden). */
export function anchorsWritten(pathname: string): Set<string> {
  const path = clean(pathname)
  const raw = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : [])
  return new Set([
    ...raw(cms.docs?.sections).filter((s) => typeof s.page === 'string' && clean(s.page) === path).flatMap((s) => anchorsOf(s.blocks)),
    ...raw(cms.docs?.pages).filter((p) => `/${p.slug}` === path).flatMap((p) => anchorsOf(p.blocks)),
  ])
}
