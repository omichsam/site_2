import { Suspense } from 'react'
import { Link, matchPath, Route, Routes } from 'react-router-dom'
import styles from './styles/site.module.css'
import Layout from './components/Layout'
import { lazyPage } from './lib/lazyPage'
// Each page is its own file, loaded when first shown (lib/lazyPage.ts).
const HomePage = lazyPage(() => import('./pages/HomePage'), 'src/pages/HomePage.tsx')
const AboutPage = lazyPage(() => import('./pages/AboutPage'), 'src/pages/AboutPage.tsx')
const ServicesPage = lazyPage(() => import('./pages/ServicesPage'), 'src/pages/ServicesPage.tsx')
const ServiceDetailPage = lazyPage(() => import('./pages/ServiceDetailPage'), 'src/pages/ServiceDetailPage.tsx')
const IndustriesPage = lazyPage(() => import('./pages/IndustriesPage'), 'src/pages/IndustriesPage.tsx')
const CareersPage = lazyPage(() => import('./pages/CareersPage'), 'src/pages/CareersPage.tsx')
const JobsPage = lazyPage(() => import('./pages/JobsPage'), 'src/pages/JobsPage.tsx')
const TalentPoolPage = lazyPage(() => import('./pages/TalentPoolPage'), 'src/pages/TalentPoolPage.tsx')
const InsightsPage = lazyPage(() => import('./pages/InsightsPage'), 'src/pages/InsightsPage.tsx')
const InsightDetailPage = lazyPage(() => import('./pages/InsightDetailPage'), 'src/pages/InsightDetailPage.tsx')
const ContactPage = lazyPage(() => import('./pages/ContactPage'), 'src/pages/ContactPage.tsx')
const LegalPage = lazyPage(() => import('./pages/LegalPage'), 'src/pages/LegalPage.tsx')
const ReleasesPage = lazyPage(() => import('./pages/ReleasesPage'), 'src/pages/ReleasesPage.tsx')
const CustomPage = lazyPage(() => import('./pages/CustomPage'), 'src/pages/CustomPage.tsx')
import { copy } from './content/copy'
import { pageEnabled } from './content/settings'

/** Pages switched off in Site settings, or archived (Website → Archive), are left out. */
const on = (path: string) => pageEnabled(path)

type Entry = readonly [path: string, page: { preload: () => Promise<void>; file: string }]
const page = (path: string, p: Entry[1]): Entry => [path, p]
/** The site's pages, in the order they are matched. */
const PAGES: Entry[] = [
  page('/', HomePage),
  ...(on('/about') ? [page('/about', AboutPage)] : []),
  ...(on('/services') ? [page('/services', ServicesPage), page('/services/:slug', ServiceDetailPage)] : []),
  ...(on('/industries') ? [page('/industries', IndustriesPage)] : []),
  ...(on('/careers') ? [page('/careers', CareersPage)] : []),
  ...(on('/jobs') ? [page('/jobs', JobsPage)] : []),
  ...(on('/talent-pool') ? [page('/talent-pool', TalentPoolPage)] : []),
  ...(on('/insights') ? [page('/insights', InsightsPage), page('/insights/:slug', InsightDetailPage)] : []),
  ...(on('/contact') ? [page('/contact', ContactPage)] : []),
  ...(on('/privacy') ? [page('/privacy', LegalPage)] : []),
  ...(on('/terms') ? [page('/terms', LegalPage)] : []),
  ...(on('/releases') ? [page('/releases', ReleasesPage)] : []),
  page('/:slug', CustomPage),
]

/** Loads the page for an address (without the site's base path), before it is shown. */
export function preloadPage(pathname: string) {
  return PAGES.find(([p]) => matchPath(p, pathname))?.[1].preload() ?? Promise.resolve()
}

/** The source file of the page for an address, for the prerender (scripts/prerender.mjs). */
export const pageFile = (pathname: string) => PAGES.find(([p]) => matchPath(p, pathname))?.[1].file

/** Loads every page: the prerender renders them all, and can't wait for a file. */
export const preloadAllPages = () => Promise.all(PAGES.map(([, page]) => page.preload()))

export function NotFound() {
  const c = copy.notFound
  return (
    <Layout>
      <section className={styles.section}>
        <div className={`${styles.wrap} ${styles.legal}`}>
          <div className={styles.eyebrow}>{c.eyebrow}</div>
          <h1>{c.title}</h1>
          <p>{c.text}</p>
          <Link to="/" className={`${styles.btn} ${styles.btnPrimary}`}>{c.button}</Link>
        </div>
      </section>
    </Layout>
  )
}

export default function App() {
  return (
    // Until the next page has loaded, the current one stays on screen.
    <Suspense>
      <Routes>
        <Route path="/" element={<HomePage />} />
        {on('/about') && <Route path="/about" element={<AboutPage />} />}
        {on('/services') && <Route path="/services" element={<ServicesPage />} />}
        {on('/services') && <Route path="/services/:slug" element={<ServiceDetailPage />} />}
        {on('/industries') && <Route path="/industries" element={<IndustriesPage />} />}
        {on('/careers') && <Route path="/careers" element={<CareersPage />} />}
        {on('/jobs') && <Route path="/jobs" element={<JobsPage />} />}
        {on('/talent-pool') && <Route path="/talent-pool" element={<TalentPoolPage />} />}
        {on('/insights') && <Route path="/insights" element={<InsightsPage />} />}
        {on('/insights') && <Route path="/insights/:slug" element={<InsightDetailPage />} />}
        {on('/contact') && <Route path="/contact" element={<ContactPage />} />}
        {on('/privacy') && <Route path="/privacy" element={<LegalPage doc="privacy" />} />}
        {on('/terms') && <Route path="/terms" element={<LegalPage doc="terms" />} />}
        {on('/releases') && <Route path="/releases" element={<ReleasesPage />} />}
        <Route path="/:slug" element={<CustomPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}
