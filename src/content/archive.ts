// Website → Archive in the portal: parts of the site taken off it without deleting them, so they can
// be brought back later. Only website developers archive and restore.
//
// - Built-in pages and the sections of them are listed in the "archive" document below.
// - Articles, services, industries, service pillars, custom pages and extra sections carry their own
//   mark (archived: { at, by }) and are left out where they are loaded (cms.ts listFromCms, blocks.ts).
import { fromCms } from './cms'

export interface ArchivedPage { path: string; at?: string; by?: string }
export interface ArchivedSection { page: string; part: string; at?: string; by?: string }
export interface ArchiveData { pages: ArchivedPage[]; sections: ArchivedSection[] }

export const defaultArchive: ArchiveData = { pages: [], sections: [] }

/**
 * What can be archived. The home page and each page's opening stay. The portal reads this list
 * (through crm/src/site-defaults.json), so a section added here can be archived there.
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
    { page: 'home', path: '/', part: 'services', label: 'Services' },
    { page: 'home', path: '/', part: 'savings', label: 'Savings calculator' },
    { page: 'home', path: '/', part: 'why', label: 'Why Avenyra' },
    { page: 'home', path: '/', part: 'industries', label: 'Industries' },
    { page: 'home', path: '/', part: 'process', label: 'How we work' },
    { page: 'home', path: '/', part: 'whyKenya', label: 'Why Kenya' },
    { page: 'home', path: '/', part: 'careers', label: 'Careers' },
    { page: 'home', path: '/', part: 'portals', label: 'Sign in (portals)' },
    { page: 'home', path: '/', part: 'insights', label: 'Insights' },
    { page: 'about', path: '/about', part: 'who', label: 'Who we are' },
    { page: 'about', path: '/about', part: 'vision', label: 'Vision and mission' },
    { page: 'about', path: '/about', part: 'values', label: 'Values' },
    { page: 'about', path: '/about', part: 'commitment', label: 'Commitment' },
    { page: 'services', path: '/services', part: 'startingPoints', label: 'Starting points' },
    { page: 'services', path: '/services', part: 'pillars', label: 'Service pillars' },
    { page: 'services', path: '/services', part: 'process', label: 'How we work' },
    { page: 'industries', path: '/industries', part: 'jump', label: 'Jump to an industry' },
    { page: 'careers', path: '/careers', part: 'jobs', label: 'Jobs' },
    { page: 'careers', path: '/careers', part: 'cv', label: 'Register your CV' },
    { page: 'careers', path: '/careers', part: 'process', label: 'How it works' },
    { page: 'careers', path: '/careers', part: 'fields', label: 'Career fields' },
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

/** Whether a section of a built-in page is on the website. */
export const sectionShown = (page: string, part: string) => !sections.has(`${page}.${part}`)

/** An item of a list (article, service, custom page…) that has been archived. */
export const itemArchived = (item: unknown) => !!item && typeof item === 'object' && !!(item as { archived?: unknown }).archived
