// Whether a link inside the website leads somewhere that is on the website: not a page switched off
// in Site settings or archived (Website → Archive), not an archived or hidden article, service,
// pillar or custom page, and not a jump to an archived section. components/SiteLink.tsx uses it so
// every link (in the code or in the content) to something taken off the site goes with it.
import { pageEnabled } from './settings'
import { sectionShown, sitePath } from './archive'
import { services } from './services'
import { pillars } from './pillars'
import { articles } from './insights'
import { industries } from './industries'
import { copy } from './copy'
import { CRM_API } from '../lib/portal'
import { customPages, anchorsOn, anchorsWritten } from './blocks'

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

/** Whether a jump target on a page is still there. */
function hashLive(path: string, hash: string): boolean {
  const section = ANCHORS[`${path}#${hash}`]
  // Sections the home page leaves out when they would be empty (src/pages/HomePage.tsx): sign in, with
  // no portal address or no card left, and Why Kenya, switched off or with no reason left.
  if (path === '/' && hash === 'portals') return !!CRM_API && sectionShown('home', 'portals') && ['applicant', 'client', 'recruiter'].some((p) => sectionShown('home', `portals.${p}`))
  if (path === '/' && hash === 'why-kenya') return sectionShown('home', 'whyKenya') && copy.home.whyKenya.show && copy.home.whyKenya.items.length > 0
  if (section) return sectionShown(...section)
  if (anchorsOn(path).has(hash)) return true
  // Every industry and pillar has its own place on these pages; only those still shown can be jumped to.
  if (path === '/industries') return industries.some((i) => i.slug === hash)
  if (path === '/services') return sectionShown('services', 'pillars') && pillars.some((p) => p.slug === hash)
  // A section written in the portal and since archived or hidden is gone; anything else is the page's own.
  return !anchorsWritten(path).has(hash)
}

export function linkLive(to: string): boolean {
  const href = sitePath(to)
  // Links to other websites, email and phone are not ours to check.
  if (!href.startsWith('/') || href.startsWith('//')) return true
  const [beforeHash, hash = ''] = href.split('#')
  const path = beforeHash.split('?')[0].replace(/\/+$/, '') || '/'
  if (!pageEnabled(path)) return false
  if (hash && !hashLive(path, hash)) return false
  const detail = path.match(/^\/(services|insights)\/([^/]+)$/)
  if (detail) return detail[1] === 'services' ? [...pillars, ...services].some((x) => x.slug === detail[2]) : articles.some((a) => a.slug === detail[2])
  if (BUILT_IN.has(path)) return true
  const custom = path.match(/^\/([^/]+)$/)
  if (custom) return customPages.some((p) => p.slug === custom[1])
  return true
}
