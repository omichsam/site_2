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

/** The public address the site is served from, without a trailing slash. Set VITE_SITE_URL for a custom domain. */
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) || 'https://omichsam.github.io/site_2').replace(/\/$/, '')
export const SITE_NAME = 'Avenyra Global'
const HOME_TITLE = 'Avenyra Global | HR Outsourcing, Recruitment & Payroll in Kenya'

export interface Crumb { name: string; path: string }
export interface PageMeta {
  title: string
  description: string
  /** Share image name in public/og (without .jpg). */
  og: string
  type?: 'website' | 'article'
  crumbs?: Crumb[]
  noindex?: boolean
  jsonLd?: Record<string, unknown>[]
}

/** Canonical address of a page. Folders end with a slash, matching how GitHub Pages serves them. */
export function canonicalUrl(path: string) {
  return path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path.replace(/\/$/, '')}/`
}
export function fullTitle(meta: PageMeta) {
  if (meta.title === SITE_NAME) return HOME_TITLE
  const branded = `${meta.title} | ${SITE_NAME}`
  // Search results cut titles at about 60 characters: long article titles go without the brand.
  return branded.length > 60 ? meta.title : branded
}
export function ogImageUrl(meta: PageMeta) {
  return `${SITE_URL}/og/${meta.og}.jpg`
}

const ORG_ID = `${SITE_URL}/#organization`
const ORGANIZATION = {
  '@type': 'ProfessionalService',
  '@id': ORG_ID,
  name: SITE_NAME,
  slogan: company.tagline,
  description: company.metaDescription,
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/logo-512.png`,
  image: `${SITE_URL}/og/home.jpg`,
  telephone: CONTACT.phone,
  email: CONTACT.email,
  address: { '@type': 'PostalAddress', addressLocality: 'Nairobi', addressCountry: 'KE' },
  areaServed: { '@type': 'Country', name: 'Kenya' },
  knowsAbout: [...pillars.map((p) => p.title), ...services.map((s) => s.title)],
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer service',
    telephone: CONTACT.phone,
    email: CONTACT.email,
    areaServed: 'KE',
    availableLanguage: ['English'],
  },
  hasOfferCatalog: {
    '@type': 'OfferCatalog',
    name: 'Workforce solutions',
    itemListElement: pillars.map((p) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: p.title, url: canonicalUrl(`/services/${p.slug}`) } })),
  },
}
const ORG_REF = { '@id': ORG_ID }
/** The organisation as provider, author or publisher: linked by @id, with name and URL for readers that don't follow links. */
const ORG_LINK = { '@type': 'Organization', '@id': ORG_ID, name: SITE_NAME, url: `${SITE_URL}/` }
const WEBSITE_ID = `${SITE_URL}/#website`

// Google for Jobs employment types.
const JOB_TYPE: Record<string, string> = { Permanent: 'FULL_TIME', Contract: 'CONTRACTOR', Temporary: 'TEMPORARY', Internship: 'INTERN' }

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
      { '@context': 'https://schema.org', '@type': 'WebSite', '@id': WEBSITE_ID, name: SITE_NAME, url: `${SITE_URL}/`, description: company.metaDescription, inLanguage: 'en-KE', publisher: ORG_REF },
    ],
  },
  '/about': {
    title: 'About Us',
    description: 'Avenyra Global is a people-centred human resource outsourcing, recruitment and workforce solutions company based in Nairobi.',
    og: 'about',
    crumbs: [home, { name: 'About Us', path: '/about' }],
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'AboutPage', name: 'About Avenyra Global', url: canonicalUrl('/about'), isPartOf: { '@id': WEBSITE_ID }, mainEntity: ORG_LINK }],
  },
  '/services': {
    title: 'Our Services',
    description: 'Four workforce solutions for hiring in Kenya: global workforce and partner-enabled EOR support, remote staffing, human capital and HR, and workforce technology.',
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
    title: 'Industries',
    description: 'Workforce support for government, NGOs, financial services, healthcare, construction, manufacturing, hospitality, SMEs and corporates.',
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
    title: 'Careers',
    description: 'View vacancies approved for publication by Avenyra Global, or register your CV for future opportunities in Kenya.',
    og: 'careers',
    crumbs: [home, { name: 'Careers', path: '/careers' }],
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Careers at Avenyra Global', url: canonicalUrl('/careers'), isPartOf: { '@id': WEBSITE_ID }, about: ORG_LINK },
      // One JobPosting per published vacancy, so roles can appear in Google's job search.
      ...jobs.map((job) => ({
        '@context': 'https://schema.org',
        '@type': 'JobPosting',
        title: job.title,
        description: `<p>${job.summary}</p>`,
        datePosted: job.datePosted,
        validThrough: `${job.closingDate}T23:59:59+03:00`,
        employmentType: JOB_TYPE[job.employmentType] ?? 'OTHER',
        occupationalCategory: job.field,
        identifier: { '@type': 'PropertyValue', name: SITE_NAME, value: job.slug },
        hiringOrganization: ORG_LINK,
        jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: job.location, addressCountry: 'KE' } },
        directApply: false,
        url: `${canonicalUrl('/careers')}#opportunities`,
      })),
    ],
  },
  '/insights': {
    title: 'Insights',
    description: 'Practical notes on HR management, recruitment, employment practices, payroll, career development and leadership.',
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
    title: 'Contact Us',
    description: 'Start a conversation with Avenyra Global about human resource, recruitment and payroll support. Based in Nairobi, Kenya.',
    og: 'contact',
    crumbs: [home, { name: 'Contact Us', path: '/contact' }],
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'ContactPage', name: 'Contact Avenyra Global', url: canonicalUrl('/contact'), about: { ...ORGANIZATION } }],
  },
  '/privacy': {
    title: 'Privacy Policy',
    description: 'How Avenyra Global handles enquiries, candidate details and CVs submitted through this website.',
    og: 'home',
    crumbs: [home, { name: 'Privacy Policy', path: '/privacy' }],
  },
  '/releases': {
    title: 'What’s New',
    description: 'Release notes for the Avenyra Global website. Each version is named after a place in Kenya.',
    og: 'home',
    crumbs: [home, { name: 'What’s New', path: '/releases' }],
  },
  '/terms': {
    title: 'Terms & Conditions',
    description: 'The terms that apply to using the Avenyra Global website, including its content, enquiry and CV forms, and links to other sites.',
    og: 'home',
    crumbs: [home, { name: 'Terms & Conditions', path: '/terms' }],
  },
}

function pillarMeta(slug: string): PageMeta | undefined {
  const p = getPillar(slug)
  if (!p) return undefined
  const path = `/services/${p.slug}`
  return {
    title: p.title,
    description: `${p.headline} ${p.summary}`,
    og: `pillar-${p.slug}`,
    crumbs: [home, servicesCrumb, { name: p.title, path }],
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: p.title,
      serviceType: p.title,
      description: p.intro,
      url: canonicalUrl(path),
      image: `${SITE_URL}/og/pillar-${p.slug}.jpg`,
      areaServed: { '@type': 'Country', name: 'Kenya' },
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
    title: s.title,
    description: s.summary,
    og: `service-${s.slug}`,
    crumbs: [home, servicesCrumb, ...(pillar ? [{ name: pillar.title, path: `/services/${pillar.slug}` }] : []), { name: s.title, path }],
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: s.title,
      serviceType: s.title,
      description: s.description,
      url: canonicalUrl(path),
      image: `${SITE_URL}/og/service-${s.slug}.jpg`,
      areaServed: { '@type': 'Country', name: 'Kenya' },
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

/** Metadata for a route, or the "not found" metadata for an unknown one. */
export function getPageMeta(pathname: string): PageMeta {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname
  if (STATIC[path]) return STATIC[path]
  const service = path.match(/^\/services\/([^/]+)$/)
  if (service) return serviceMeta(service[1]) ?? NOT_FOUND_META
  const article = path.match(/^\/insights\/([^/]+)$/)
  if (article) return articleMeta(article[1]) ?? NOT_FOUND_META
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

/** Every page to prerender at build time. */
export const PRERENDER_ROUTES: string[] = [
  ...Object.keys(STATIC),
  ...pillars.map((p) => `/services/${p.slug}`),
  ...services.map((s) => `/services/${s.slug}`),
  ...articles.map((a) => `/insights/${a.slug}`),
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
  return (article && articles.find((a) => a.slug === article[1])?.date) || buildDate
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
