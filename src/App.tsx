import { Link, Route, Routes } from 'react-router-dom'
import styles from './styles/site.module.css'
import Layout from './components/Layout'
import HomePage from './pages/HomePage'
import AboutPage from './pages/AboutPage'
import ServicesPage from './pages/ServicesPage'
import ServiceDetailPage from './pages/ServiceDetailPage'
import IndustriesPage from './pages/IndustriesPage'
import CareersPage from './pages/CareersPage'
import JobsPage from './pages/JobsPage'
import TalentPoolPage from './pages/TalentPoolPage'
import InsightsPage from './pages/InsightsPage'
import InsightDetailPage from './pages/InsightDetailPage'
import ContactPage from './pages/ContactPage'
import LegalPage from './pages/LegalPage'
import ReleasesPage from './pages/ReleasesPage'
import CustomPage from './pages/CustomPage'
import { copy } from './content/copy'
import { settings } from './content/settings'

const on = settings.pages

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
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/services" element={<ServicesPage />} />
      <Route path="/services/:slug" element={<ServiceDetailPage />} />
      {on.industries && <Route path="/industries" element={<IndustriesPage />} />}
      {on.careers && <Route path="/careers" element={<CareersPage />} />}
      {on.careers && <Route path="/jobs" element={<JobsPage />} />}
      {on.careers && <Route path="/talent-pool" element={<TalentPoolPage />} />}
      {on.insights && <Route path="/insights" element={<InsightsPage />} />}
      {on.insights && <Route path="/insights/:slug" element={<InsightDetailPage />} />}
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/privacy" element={<LegalPage doc="privacy" />} />
      <Route path="/terms" element={<LegalPage doc="terms" />} />
      {on.releases && <Route path="/releases" element={<ReleasesPage />} />}
      <Route path="/:slug" element={<CustomPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
