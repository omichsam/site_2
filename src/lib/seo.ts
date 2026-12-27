// Every page's title, description, share image and structured data, in one
// place. Used by the browser (useRouteMeta, on each navigation) and by
// scripts/prerender.mjs (written into each page's HTML at build time), so the
// two can never disagree.
import { company, CONTACT } from '../content/company'
import { services } from '../content/services'
import { getPillar, pillarOf, pillars } from '../content/pillars'
import { articles } from '../content/insights'
import { industries } from '../content/industries'
import { jobs } from '../content/jobs'
import type { LiveJob } from './portal'
import { copy } from '../content/copy'
import { customPages, getCustomPage } from '../content/blocks'
import { hasOgImage } from '../content/cms'
import { pageEnabled, settings, socialLinks } from '../content/settings'
import { sectionShown } from '../content/archive'
import { photoName } from '../components/Photo'

/** The public address the site is served from, without a trailing slash. Set VITE_SITE_URL for a custom domain. */
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) || 'https://omichsam.github.io/site_2').replace(/\/$/, '')
export const SITE_NAME = settings.identity.name
const HOME_TITLE = settings.seo.homeTitle || SITE_NAME
const SUFFIX = settings.seo.titleSuffix

export interface Crumb { name: string; path: string }
export interface PageMeta {
  title: string
  description: string
  /** Share image name in public/og (without .jpg). */
  og: string
  /** Used for the share image when public/og has no image named `og` (pages added in the portal). */
  photo?: string
  type?: 'website' | 'article'
  crumbs?: Crumb[]
  noindex?: boolean
  jsonLd?: Record<string, unknown>[]
}

/** Canonical address of a page. Folders end with a slash, matching how GitHub Pages serves them. */
export function canonicalUrl(path: string) {
  // A query (/jobs?role=…) stays after the page's address: /jobs/?role=…
  const [page, query] = path.split('?') as [string, string | undefined]
  const url = page === '/' ? `${SITE_URL}/` : `${SITE_URL}${page.replace(/\/$/, '')}/`
  return query ? `${url}?${query}` : url
}
export function fullTitle(meta: PageMeta) {
  if (meta.title === SITE_NAME) return HOME_TITLE
  if (!SUFFIX) return meta.title
  const branded = `${meta.title} | ${SUFFIX}`
  // Search results cut titles at about 60 characters: long article titles go without the brand.
  return branded.length > 60 ? meta.title : branded
}
export function ogImageUrl(meta: PageMeta) {
  if (hasOgImage(meta.og) || !meta.photo) return `${SITE_URL}/og/${hasOgImage(meta.og) ? meta.og : 'home'}.jpg`
  const photo = meta.photo
  if (/^https?:/.test(photo)) return photo
  // A library photo's largest WebP copy, or an upload as it is. SITE_URL already includes any base folder.
  const file = /^\/images\/[^/]+\.jpe?g$/i.test(photo) ? `/images/opt/${photoName(photo)}-1400.webp` : photo
  return `${SITE_URL}${file}`
}

const ORG_ID = `${SITE_URL}/#organization`
/**
 * Other ways people write the name. Tells search engines that "Avenyra" is this company (and not a
 * misspelling of a similar word), and gives Google's site name a fallback.
 */
const ALT_NAMES = ['Avenyra', 'Avenyra Global Kenya', 'AvenyraGlobal', 'avenyraglobal.com'].filter((n) => n !== SITE_NAME)
const KENYA = { '@type': 'Country', name: 'Kenya' }
const AREA = [KENYA, { '@type': 'City', name: 'Nairobi' }]
/** "HR Outsourcing" → "HR Outsourcing in Kenya", for page titles people search for. */
const inKenya = (title: string) => (/kenya/i.test(title) ? title : `${title} in Kenya`)
/** Adds where we work to a description that doesn't say it, within the ~160 characters search results show. */
const withPlace = (d: string) => (/kenya|nairobi/i.test(d) ? d : `${d.replace(/\.?\s*$/, '.')} Serving employers across Kenya from Nairobi.`.slice(0, 300))
const ORGANIZATION = {
  '@type': 'ProfessionalService',
  '@id': ORG_ID,
  name: SITE_NAME,
  alternateName: ALT_NAMES,
  slogan: company.tagline,
  description: company.metaDescription,
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/logo-512.png`,
  image: `${SITE_URL}/og/home.jpg`,
  telephone: CONTACT.phone,
  email: CONTACT.email,
  address: { '@type': 'PostalAddress', addressLocality: CONTACT.city, addressRegion: CONTACT.city, addressCountry: CONTACT.countryCode },
  areaServed: AREA,
  ...(CONTACT.mapUrl ? { hasMap: CONTACT.mapUrl } : {}),
  ...(socialLinks.length ? { sameAs: socialLinks.map((l) => l.url) } : {}),
  knowsAbout: [...pillars.map((p) => p.title), ...services.map((s) => s.title)],
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer service',
    telephone: CONTACT.phone,
    email: CONTACT.email,
    areaServed: CONTACT.countryCode,
    availableLanguage: ['English'],
  },
  // Every service, grouped under the four solutions, so search engines and AI assistants can tell what we offer and where.
  hasOfferCatalog: {
    '@type': 'OfferCatalog',
    name: 'HR services in Kenya',
    itemListElement: pillars.map((p) => ({
      '@type': 'OfferCatalog',
      name: p.title,
      // Service pages archived (Website → Archive): the offers stay, without links to them.
      ...(pageEnabled('/services') ? { url: canonicalUrl(`/services/${p.slug}`) } : {}),
      itemListElement: [
        ...services.filter((x) => pillarOf(x.slug)?.slug === p.slug).map((x) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: x.title, description: x.summary, ...(pageEnabled('/services') ? { url: canonicalUrl(`/services/${x.slug}`) } : {}), areaServed: KENYA } })),
        ...p.includes.map((name) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name, areaServed: KENYA } })),
      ],
    })),
  },
}
const ORG_REF = { '@id': ORG_ID }
/** The organisation as provider, author or publisher: linked by @id, with name and URL for readers that don't follow links. */
const ORG_LINK = { '@type': 'Organization', '@id': ORG_ID, name: SITE_NAME, url: `${SITE_URL}/` }
const WEBSITE_ID = `${SITE_URL}/#website`

// Google for Jobs employment types.
const JOB_TYPE: Record<string, string> = { Permanent: 'FULL_TIME', Contract: 'CONTRACTOR', Temporary: 'TEMPORARY', Internship: 'INTERN', 'Part-time': 'PART_TIME' }

const home: Crumb = { name: 'Home', path: '/' }
const servicesCrumb: Crumb = { name: 'Our Services', path: '/services' }
const insightsCrumb: Crumb = { name: 'Insights', path: '/insights' }

const STATIC: Record<string, PageMeta> = {
  '/': {
    title: SITE_NAME,
    description: company.metaDescription,
    og: 'home',
    jsonLd: [
      { '@context': 'https://schema.org', ...ORGANIZATION },
      { '@context': 'https://schema.org', '@type': 'WebSite', '@id': WEBSITE_ID, name: SITE_NAME, alternateName: ALT_NAMES, url: `${SITE_URL}/`, description: company.metaDescription, inLanguage: 'en-KE', publisher: ORG_REF },
    ],
  },
  '/about': {
    title: copy.meta.about.title,
    description: copy.meta.about.description,
    og: 'about',
    crumbs: [home, { name: copy.meta.about.title, path: '/about' }],
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'AboutPage', name: 'About Avenyra Global', url: canonicalUrl('/about'), isPartOf: { '@id': WEBSITE_ID }, mainEntity: ORG_LINK }],
  },
  '/services': {
    title: copy.meta.services.title,
    description: copy.meta.services.description,
    og: 'services',
    crumbs: [home, servicesCrumb],
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Avenyra Global service pillars',
      itemListElement: pillars.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.title, url: canonicalUrl(`/services/${p.slug}`) })),
    }],
  },
  '/industries': {
    title: copy.meta.industries.title,
    description: copy.meta.industries.description,
    og: 'industries',
    crumbs: [home, { name: 'Industries', path: '/industries' }],
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Industries Avenyra Global supports',
      itemListElement: industries.map((ind, i) => ({ '@type': 'ListItem', position: i + 1, name: ind.title, description: ind.introduction, url: `${canonicalUrl('/industries')}#${ind.slug}` })),
    }],
  },
  '/careers': {
    title: copy.meta.careers.title,
    description: copy.meta.careers.description,
    og: 'careers',
    crumbs: [home, { name: 'Careers', path: '/careers' }],
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Careers at Avenyra Global', url: canonicalUrl('/careers'), isPartOf: { '@id': WEBSITE_ID }, about: ORG_LINK },
      // One JobPosting per published vacancy, so roles can appear in Google's job search; none when
      // neither the Jobs page nor the jobs on this page are on the website (Website → Archive).
      ...(pageEnabled('/jobs') || sectionShown('careers', 'jobs') ? jobs : []).map(jobPosting),
    ],
  },
  '/jobs': {
    title: copy.meta.jobs.title,
    description: copy.meta.jobs.description,
    og: 'careers',
    crumbs: [home, { name: 'Jobs', path: '/jobs' }],
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Jobs at Avenyra Global', url: canonicalUrl('/jobs'), isPartOf: { '@id': WEBSITE_ID }, about: ORG_LINK }],
  },
  '/talent-pool': {
    title: copy.meta.talentPool.title,
    description: copy.meta.talentPool.description,
    og: 'careers',
    crumbs: [home, { name: 'Talent Pool', path: '/talent-pool' }],
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: 'Avenyra Global talent pool', url: canonicalUrl('/talent-pool'), isPartOf: { '@id': WEBSITE_ID }, about: ORG_LINK }],
  },
  '/insights': {
    title: copy.meta.insights.title,
    description: copy.meta.insights.description,
    og: 'insights',
    crumbs: [home, insightsCrumb],
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'Blog',
      name: 'Avenyra Global Insights',
      url: canonicalUrl('/insights'),
      inLanguage: 'en-KE',
      publisher: ORG_LINK,
      blogPost: articles.map((a) => ({ '@type': 'BlogPosting', headline: a.title, description: a.description, datePublished: a.date, url: canonicalUrl(`/insights/${a.slug}`) })),
    }],
  },
  '/contact': {
    title: copy.meta.contact.title,
    description: copy.meta.contact.description,
    og: 'contact',
    crumbs: [home, { name: 'Contact Us', path: '/contact' }],
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'ContactPage', name: 'Contact Avenyra Global', url: canonicalUrl('/contact'), about: { ...ORGANIZATION } }],
  },
  '/privacy': {
    title: copy.meta.privacy.title,
    description: copy.meta.privacy.description,
    og: 'home',
    crumbs: [home, { name: 'Privacy Policy', path: '/privacy' }],
  },
  '/releases': {
    title: copy.meta.releases.title,
    description: copy.meta.releases.description,
    og: 'home',
    crumbs: [home, { name: 'What’s New', path: '/releases' }],
  },
  '/terms': {
    title: copy.meta.terms.title,
    description: copy.meta.terms.description,
    og: 'home',
    crumbs: [home, { name: 'Terms & Conditions', path: '/terms' }],
  },
}

function pillarMeta(slug: string): PageMeta | undefined {
  const p = getPillar(slug)
  if (!p) return undefined
  const path = `/services/${p.slug}`
  return {
    title: inKenya(p.title),
    description: withPlace(`${p.headline} ${p.summary}`),
    og: `pillar-${p.slug}`,
    photo: p.image,
    crumbs: [home, servicesCrumb, { name: p.title, path }],
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: p.title,
      serviceType: p.title,
      description: p.intro,
      url: canonicalUrl(path),
      image: `${SITE_URL}/og/pillar-${p.slug}.jpg`,
      areaServed: AREA,
      provider: ORG_LINK,
      hasOfferCatalog: { '@type': 'OfferCatalog', name: p.title, itemListElement: p.includes.map((name) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name } })) },
    }],
  }
}

function serviceMeta(slug: string): PageMeta | undefined {
  const pillarPage = pillarMeta(slug)
  if (pillarPage) return pillarPage
  const s = services.find((x) => x.slug === slug)
  if (!s) return undefined
  const path = `/services/${s.slug}`
  const pillar = pillarOf(s.slug)
  return {
    title: inKenya(s.title),
    description: withPlace(s.summary),
    og: `service-${s.slug}`,
    photo: s.image,
    crumbs: [home, servicesCrumb, ...(pillar ? [{ name: pillar.title, path: `/services/${pillar.slug}` }] : []), { name: s.title, path }],
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: s.title,
      serviceType: s.title,
      description: s.description,
      url: canonicalUrl(path),
      image: `${SITE_URL}/og/service-${s.slug}.jpg`,
      areaServed: AREA,
      provider: ORG_LINK,
    }],
  }
}

function articleMeta(slug: string): PageMeta | undefined {
  const a = articles.find((x) => x.slug === slug)
  if (!a) return undefined
  const path = `/insights/${a.slug}`
  return {
    title: a.title,
    description: a.description,
    og: `insight-${a.slug}`,
    photo: a.image,
    type: 'article',
    crumbs: [home, insightsCrumb, { name: a.title, path }],
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: a.title,
      description: a.description,
      datePublished: a.date,
      articleSection: a.category,
      image: `${SITE_URL}/og/insight-${a.slug}.jpg`,
      dateModified: a.date,
      inLanguage: 'en-KE',
      mainEntityOfPage: canonicalUrl(path),
      isPartOf: { '@id': WEBSITE_ID },
      author: ORG_LINK,
      publisher: { ...ORG_LINK, logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo-512.png` } },
    }],
  }
}

export const NOT_FOUND_META: PageMeta = {
  title: 'Page not found',
  description: 'The page you are looking for has moved or does not exist. Find HR outsourcing, recruitment and payroll services from Avenyra Global.',
  og: 'home',
  noindex: true,
}

function customMeta(slug: string): PageMeta | undefined {
  const p = getCustomPage(slug)
  if (!p) return undefined
  const path = `/${p.slug}`
  return {
    title: p.title,
    description: p.description || p.lede || company.metaDescription,
    og: `page-${p.slug}`,
    photo: p.image,
    noindex: p.noindex,
    crumbs: [home, { name: p.title, path }],
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: p.title, description: p.description, url: canonicalUrl(path), isPartOf: { '@id': WEBSITE_ID }, publisher: ORG_REF }],
  }
}

/** With indexing switched off in the portal, every page asks search engines to stay away. */
const noIndexAll = (meta: PageMeta): PageMeta => (settings.seo.allowIndexing ? meta : { ...meta, noindex: true })

/** Metadata for a route, or the "not found" metadata for an unknown one. */
export function getPageMeta(pathname: string): PageMeta {
  return noIndexAll(metaFor(pathname))
}

function metaFor(pathname: string): PageMeta {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname
  if (!pageEnabled(path)) return NOT_FOUND_META
  if (STATIC[path]) return STATIC[path]
  const service = path.match(/^\/services\/([^/]+)$/)
  if (service) return serviceMeta(service[1]) ?? NOT_FOUND_META
  const article = path.match(/^\/insights\/([^/]+)$/)
  if (article) return articleMeta(article[1]) ?? NOT_FOUND_META
  const custom = path.match(/^\/([^/]+)$/)
  if (custom) return customMeta(custom[1]) ?? NOT_FOUND_META
  return NOT_FOUND_META
}

/** Structured data blocks for a page: its own blocks plus breadcrumbs. */
export function structuredData(meta: PageMeta) {
  const blocks = [...(meta.jsonLd ?? [])]
  if (meta.crumbs) {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: meta.crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: canonicalUrl(c.path) })),
    })
  }
  return blocks
}

/** A role's JobPosting, for Google's job search: on the Careers page, and on the role's own page (JobsPage). */
export function jobPosting(job: LiveJob) {
  return {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: jobDescription(job),
    datePosted: job.datePosted,
    // Open until filled: no end date (Google accepts a posting without one).
    ...(job.closingDate ? { validThrough: `${job.closingDate}T23:59:59+03:00` } : {}),
    employmentType: JOB_TYPE[job.employmentType] ?? 'OTHER',
    occupationalCategory: job.field,
    identifier: { '@type': 'PropertyValue', name: SITE_NAME, value: job.slug },
    hiringOrganization: ORG_LINK,
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: job.location, addressCountry: 'KE' } },
    directApply: false,
    url: pageEnabled('/jobs') ? `${canonicalUrl('/jobs')}?role=${encodeURIComponent(job.slug)}` : `${canonicalUrl('/careers')}#opportunities`,
  }
}

/** A role's text for its JobPosting, as HTML: the summary and, when there is one, the full description. */
function jobDescription(job: LiveJob) {
  const escape = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const parts = [job.summary, ...(job.description ?? '').split(/\n\s*\n/)].map((t) => t?.trim()).filter(Boolean) as string[]
  const lists = ([['Key responsibilities', job.responsibilities], ['Minimum qualifications', job.qualifications], ['Skills', job.skills], ['What we offer', job.benefits]] as const)
    .filter(([, items]) => items?.length)
    .map(([title, items]) => `<p><b>${title}</b></p><ul>${items!.map((i) => `<li>${escape(i)}</li>`).join('')}</ul>`)
  return [...parts.map((t) => `<p>${escape(t)}</p>`), ...lists].join('')
}

/** Every page to prerender at build time. */
export const PRERENDER_ROUTES: string[] = [
  ...Object.keys(STATIC),
  ...pillars.map((p) => `/services/${p.slug}`),
  ...services.map((s) => `/services/${s.slug}`),
  ...articles.map((a) => `/insights/${a.slug}`),
  ...customPages.map((p) => `/${p.slug}`),
].filter((path, i, all) => pageEnabled(path) && all.indexOf(path) === i)

/** Routes for the sitemap: every prerendered page that search engines may index, then each open
 *  role's page on the Jobs page (/jobs?role=…), when the Jobs page is on the website. */
const SITEMAP_ROLES = pageEnabled('/jobs') && !getPageMeta('/jobs').noindex
export const SITEMAP_ROUTES = [
  ...PRERENDER_ROUTES.filter((p) => !getPageMeta(p).noindex),
  ...(SITEMAP_ROLES ? jobs.map((j) => `/jobs?role=${encodeURIComponent(j.slug)}`) : []),
]

/** Share images to generate: name → { title, kicker, photo }. Used by scripts/make-og.mjs. */
export function ogImageSpecs() {
  const specs: Record<string, { title: string; kicker: string; photo: string }> = {
    home: { title: 'Build and manage high-performing teams in Kenya.', kicker: 'Human Capital · Workforce · Technology Advisory', photo: '/images/team-high-five.jpg' },
    about: { title: 'A people-centred workforce partner.', kicker: 'About Avenyra Global', photo: '/images/colleagues.jpg' },
    services: { title: 'Hire Kenyan talent. Build your team. Support your growth.', kicker: 'Our Services', photo: '/images/women-team.jpg' },
    industries: { title: 'Supporting organisations across diverse industries.', kicker: 'Industries', photo: '/images/meeting-room.jpg' },
    careers: { title: 'Talent creates possibilities. Opportunities create futures.', kicker: 'Careers', photo: '/images/smiling-portrait.jpg' },
    insights: { title: 'Practical notes on people and work.', kicker: 'Insights', photo: '/images/woman-laptop-office.jpg' },
    contact: { title: 'Let’s start a conversation.', kicker: 'Contact · Nairobi, Kenya', photo: '/images/nairobi-skyline.jpg' },
  }
  for (const p of pillars) specs[`pillar-${p.slug}`] = { title: p.headline, kicker: p.title, photo: p.image }
  for (const s of services) specs[`service-${s.slug}`] = { title: s.title, kicker: 'Our Services', photo: s.image }
  for (const a of articles) specs[`insight-${a.slug}`] = { title: a.title, kicker: `Insights · ${a.category}`, photo: a.image }
  return specs
}

/** Last-modified date for the sitemap: an article's own date, otherwise the build date. */
export function lastModified(path: string, buildDate: string) {
  const article = path.match(/^\/insights\/([^/]+)$/)
  const role = path.match(/^\/jobs\?role=(.+)$/)
  return (article && articles.find((a) => a.slug === article[1])?.date)
    || (role && jobs.find((j) => j.slug === decodeURIComponent(role[1]))?.datePosted)
    || buildDate
}

/**
 * /llms.txt: a plain summary of the site for AI assistants and answer engines
 * (see llmstxt.org). Built from the same content as the pages.
 */
export function llmsTxt() {
  const lines = [
    `# ${SITE_NAME}`,
    '',
    `> ${company.description}`,
    '',
    `${company.hero}`,
    '',
    `- Location: ${CONTACT.location}`,
    `- Telephone: ${CONTACT.phone}`,
    `- Email: ${CONTACT.email}`,
    `- Website: ${SITE_URL}/`,
    '',
    '## Service pillars',
    '',
    ...pillars.map((p) => `- [${p.title}](${canonicalUrl(`/services/${p.slug}`)}): ${p.summary} Includes ${p.includes.join('; ')}.`),
    '',
    '## Services',
    '',
    ...services.map((s) => `- [${s.title}](${canonicalUrl(`/services/${s.slug}`)}): ${s.summary}`),
    '',
    '## Industries',
    '',
    ...industries.map((ind) => `- [${ind.title}](${canonicalUrl('/industries')}#${ind.slug}): ${ind.introduction}`),
    '',
    '## Careers',
    '',
    `- [Careers](${canonicalUrl('/careers')}): ${jobs.length ? `${jobs.length} published vacancies.` : 'No vacancies are published at the moment.'} Candidates can register their CV for future opportunities.`,
    ...jobs.map((j) => `- ${j.title} (${j.field}, ${j.location}, ${j.employmentType}, closes ${j.closingDate}): ${j.summary}`),
    '',
    '## Insights',
    '',
    ...articles.map((a) => `- [${a.title}](${canonicalUrl(`/insights/${a.slug}`)}) (${a.category}, ${a.date}): ${a.description}`),
    '',
    ...(customPages.length ? ['## More pages', '', ...customPages.filter((p) => !p.noindex).map((p) => `- [${p.title}](${canonicalUrl(`/${p.slug}`)})${p.description ? `: ${p.description}` : ''}`), ''] : []),
    '## Company',
    '',
    `- [About Us](${canonicalUrl('/about')})`,
    `- [Contact Us](${canonicalUrl('/contact')})`,
    `- [Privacy Policy](${canonicalUrl('/privacy')})`,
    `- [Terms & Conditions](${canonicalUrl('/terms')})`,
    '',
  ]
  return lines.join('\n')
}
