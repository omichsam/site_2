// Website → Archive in the portal: parts of the site taken off it, archived or deleted, so they can
// be brought back later. Only website developers archive, delete and restore. Deleted parts are
// kept in the portal's "Recently deleted" list; for the website, archived and deleted are the same:
// off the site.
//
// - Built-in pages, their sections and parts of those (subsections) are listed in the "archive"
//   document below.
// - Articles, services, industries, service pillars, custom pages and extra sections carry their own
//   mark (archived: { at, by }) and are left out where they are loaded (cms.ts listFromCms, blocks.ts).
// - So do the cards of the lists in the page wording (`lists` below): cms.ts fromCms leaves them out.
import { fromCms } from './cms'

export interface ArchivedPage { path: string; at?: string; by?: string; deleted?: boolean }
export interface ArchivedSection { page: string; part: string; at?: string; by?: string; deleted?: boolean }
export interface ArchiveData { pages: ArchivedPage[]; sections: ArchivedSection[] }

export const defaultArchive: ArchiveData = { pages: [], sections: [] }

/**
 * What can be archived. The home page and each page's opening stay. The portal reads this list
 * (through crm/src/site-defaults.json), so a section added here can be archived there.
 *
 * A subsection's part is its section's part, a dot and its own name (portals.client): it goes with
 * its section, and on its own. Wrap it in <Archivable page part> where the page draws it.
 */
export const archivable = {
  pages: [
    { path: '/about', label: 'About Us' },
    { path: '/services', label: 'Our Services', note: 'and every service and pillar page' },
    { path: '/industries', label: 'Industries' },
    { path: '/careers', label: 'Careers' },
    { path: '/jobs', label: 'Jobs' },
    { path: '/talent-pool', label: 'Talent Pool' },
    { path: '/insights', label: 'Insights', note: 'and every article' },
    { path: '/contact', label: 'Contact Us' },
    { path: '/privacy', label: 'Privacy policy' },
    { path: '/terms', label: 'Terms of use' },
    { path: '/releases', label: 'What’s New' },
  ],
  sections: [
    { page: 'home', path: '/', part: 'strip', label: 'Strip under the opening' },
    { page: 'home', path: '/', part: 'about', label: 'Better workplaces' },
    { page: 'home', path: '/', part: 'about.photos', label: 'Photos' },
    { page: 'home', path: '/', part: 'about.principles', label: 'Principles' },
    { page: 'home', path: '/', part: 'about.link', label: 'Link to About Us' },
    { page: 'home', path: '/', part: 'services', label: 'Services' },
    { page: 'home', path: '/', part: 'savings', label: 'Savings calculator' },
    { page: 'home', path: '/', part: 'why', label: 'Why Avenyra' },
    { page: 'home', path: '/', part: 'why.photos', label: 'Photo mosaic' },
    { page: 'home', path: '/', part: 'why.list', label: 'How we work with you' },
    { page: 'home', path: '/', part: 'industries', label: 'Industries' },
    { page: 'home', path: '/', part: 'process', label: 'How we work' },
    { page: 'home', path: '/', part: 'whyKenya', label: 'Why Kenya' },
    { page: 'home', path: '/', part: 'whyKenya.photo', label: 'Photo' },
    { page: 'home', path: '/', part: 'careers', label: 'Careers' },
    { page: 'home', path: '/', part: 'careers.buttons', label: 'Buttons' },
    { page: 'home', path: '/', part: 'careers.photos', label: 'Photo collage' },
    { page: 'home', path: '/', part: 'portals', label: 'Sign in (portals)' },
    { page: 'home', path: '/', part: 'portals.applicant', label: 'Candidate portal card' },
    { page: 'home', path: '/', part: 'portals.client', label: 'Client portal card' },
    { page: 'home', path: '/', part: 'portals.recruiter', label: 'Staff portal card' },
    { page: 'home', path: '/', part: 'insights', label: 'Insights' },
    { page: 'home', path: '/', part: 'insights.link', label: 'Link to all insights' },
    { page: 'about', path: '/about', part: 'who', label: 'Who we are' },
    { page: 'about', path: '/about', part: 'who.photos', label: 'Photo collage' },
    { page: 'about', path: '/about', part: 'vision', label: 'Vision and mission' },
    { page: 'about', path: '/about', part: 'vision.vision', label: 'Vision card' },
    { page: 'about', path: '/about', part: 'vision.mission', label: 'Mission card' },
    { page: 'about', path: '/about', part: 'values', label: 'Values' },
    { page: 'about', path: '/about', part: 'commitment', label: 'Commitment' },
    { page: 'about', path: '/about', part: 'commitment.photo', label: 'Photo' },
    { page: 'about', path: '/about', part: 'commitment.principles', label: 'Principles' },
    { page: 'about', path: '/about', part: 'commitment.link', label: 'Link to Contact Us' },
    { page: 'services', path: '/services', part: 'startingPoints', label: 'Starting points' },
    { page: 'services', path: '/services', part: 'startingPoints.entries', label: 'Three ways in' },
    { page: 'services', path: '/services', part: 'startingPoints.pillars', label: 'Pillar cards' },
    { page: 'services', path: '/services', part: 'pillars', label: 'Service pillars' },
    { page: 'services', path: '/services', part: 'process', label: 'How we work' },
    { page: 'industries', path: '/industries', part: 'jump', label: 'Jump to an industry' },
    { page: 'careers', path: '/careers', part: 'jobs', label: 'Jobs' },
    { page: 'careers', path: '/careers', part: 'jobs.promises', label: 'Promises under the jobs' },
    { page: 'careers', path: '/careers', part: 'cv', label: 'Register your CV' },
    { page: 'careers', path: '/careers', part: 'process', label: 'How it works' },
    { page: 'careers', path: '/careers', part: 'fields', label: 'Career fields' },
  ],
  /**
   * Lists of cards in the page wording: each card can be archived or deleted on its own (it gets
   * archived: { at, by } in the document, and fromCms leaves it out). `doc` and `path` say where the
   * list is; `where` names the places it shows.
   */
  lists: [
    { doc: 'company', path: 'principles', label: 'Principles', where: 'Home · Better workplaces, About Us · Commitment' },
    { doc: 'company', path: 'differentiators', label: 'How we work with you', where: 'Home · Why Avenyra' },
    { doc: 'company', path: 'process', label: 'How we work (steps)', where: 'Home and Our Services · How we work' },
    { doc: 'company', path: 'values', label: 'Values', where: 'About Us · Values' },
    { doc: 'copy.home', path: 'whyKenya.items', label: 'Why Kenya reasons', where: 'Home · Why Kenya' },
    { doc: 'copy.home', path: 'careers.photos', label: 'Careers photos', where: 'Home · Careers' },
    { doc: 'copy.about', path: 'who.photos', label: 'Who we are photos', where: 'About Us · Who we are' },
    { doc: 'copy.careers', path: 'steps', label: 'How it works (steps)', where: 'Careers · How it works' },
    { doc: 'copy.careers', path: 'fieldCards', label: 'Career fields', where: 'Careers · Career fields' },
    { doc: 'copy.talentPool', path: 'benefits', label: 'Talent pool benefits', where: 'Talent Pool' },
  ],
}

const raw = fromCms('archive', defaultArchive)
const okPaths = new Set(archivable.pages.map((p) => p.path))
const okSections = new Set(archivable.sections.map((s) => `${s.page}.${s.part}`))
// Only what can be archived counts: the home page, say, can never be taken off by a stray entry.
const pages = (Array.isArray(raw.pages) ? raw.pages : []).map((p) => p?.path).filter((p): p is string => typeof p === 'string' && okPaths.has(p))
const sections = new Set((Array.isArray(raw.sections) ? raw.sections : []).map((s) => `${s?.page}.${s?.part}`).filter((k) => okSections.has(k)))

const SITE = ((import.meta.env.VITE_SITE_URL as string | undefined) || '').replace(/\/$/, '')
const host = (u: string) => { try { return new URL(u).host.replace(/^www\./, '') } catch { return '' } }
/** A link to the website itself (https://avenyraglobal.com/about, with or without www.) as its path (/about); other links unchanged. */
export function sitePath(href: string) {
  if (!/^https?:\/\//i.test(href) || !SITE || host(href) !== host(SITE)) return href
  const base = new URL(SITE).pathname.replace(/\/$/, '')
  const u = new URL(href)
  const p = u.pathname.startsWith(base) ? u.pathname.slice(base.length) : u.pathname
  return `${p || '/'}${u.search}${u.hash}`
}

/** Whether an address is on an archived page (or under one: /services archives /services/payroll-management too). */
export const pageArchived = (path: string) => {
  const p = sitePath(path).split(/[?#]/)[0].replace(/\/$/, '') || '/'
  return pages.some((a) => p === a || p.startsWith(`${a}/`))
}

/** Whether a section (or subsection: 'portals.client') of a built-in page is on the website: a subsection goes with its section. */
export const sectionShown = (page: string, part: string) => !part.split('.').some((_, i, all) => sections.has(`${page}.${all.slice(0, i + 1).join('.')}`))

/** An item of a list (article, service, custom page…) that has been archived. */
export const itemArchived = (item: unknown) => !!item && typeof item === 'object' && !!(item as { archived?: unknown }).archived
