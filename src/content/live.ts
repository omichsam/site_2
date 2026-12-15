// Whether a link inside the website leads somewhere that is on the website: not a page switched off
// in Site settings or archived (Website → Archive), not an archived or hidden article, service,
// pillar or custom page, and not a jump to an archived section. components/SiteLink.tsx uses it so
// every link (in the code or in the content) to something taken off the site goes with it.
import { pageEnabled } from './settings'
import { sectionShown, sitePath } from './archive'
import { services } from './services'
import { pillars } from './pillars'
import { articles } from './insights'
import { customPages } from './blocks'

/** Jumps to a section that can be archived: '<path>#<id>' → [page, part] (src/content/archive.ts). */
const ANCHORS: Record<string, [string, string]> = {
  '/#services': ['home', 'services'],
  '/#savings': ['home', 'savings'],
  '/#why-kenya': ['home', 'whyKenya'],
  '/#portals': ['home', 'portals'],
  '/careers#opportunities': ['careers', 'jobs'],
  '/careers#submit-cv': ['careers', 'cv'],
  '/careers#how-it-works': ['careers', 'process'],
  '/careers#career-fields': ['careers', 'fields'],
}

const BUILT_IN = new Set(['/', '/about', '/services', '/industries', '/careers', '/jobs', '/talent-pool', '/insights', '/contact', '/privacy', '/terms', '/releases'])

export function linkLive(to: string): boolean {
  const href = sitePath(to)
  // Links to other websites, email and phone are not ours to check.
  if (!href.startsWith('/') || href.startsWith('//')) return true
  const [beforeHash, hash = ''] = href.split('#')
  const path = beforeHash.split('?')[0].replace(/\/+$/, '') || '/'
  if (!pageEnabled(path)) return false
  const section = ANCHORS[`${path}#${hash}`]
  if (section && !sectionShown(...section)) return false
  const detail = path.match(/^\/(services|insights)\/([^/]+)$/)
  if (detail) return detail[1] === 'services' ? [...pillars, ...services].some((x) => x.slug === detail[2]) : articles.some((a) => a.slug === detail[2])
  if (BUILT_IN.has(path)) return true
  const custom = path.match(/^\/([^/]+)$/)
  if (custom) return customPages.some((p) => p.slug === custom[1])
  return true
}
