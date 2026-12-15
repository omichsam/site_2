import Link from '../components/SiteLink'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import { CONTACT } from '../content/company'
import { copy } from '../content/copy'
import Rich from '../components/Rich'

const DOCS = copy.legal

export default function LegalPage({ doc }: { doc: 'privacy' | 'terms' }) {
  const page = DOCS[doc]

  return (
    <Layout>
      <section className={styles.section}>
        <div className={`${styles.wrap} ${styles.legal}`}>
          <div className={styles.eyebrow}>{page.eyebrow}</div>
          <h1>{page.title}</h1>
          <Rich text={page.paragraphs.join('\n\n')} />
          <p>{DOCS.questions} <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.</p>
          <nav className={styles.legalNav}>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms &amp; Conditions</Link>
            <Link to="/contact">Contact Us</Link>
          </nav>
        </div>
      </section>
    </Layout>
  )
}
