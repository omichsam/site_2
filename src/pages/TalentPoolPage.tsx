import Link from '../components/SiteLink'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import EnquiryForm from '../components/EnquiryForm'
import { ArrowRightIcon, CheckIcon } from '../components/icons'
import { useLiveCareers } from '../lib/portal'
import { copy } from '../content/copy'

const c = copy.talentPool

// Talent pool: a short intro beside a three-step CV form (details → experience →
// CV and send). It posts to the portal like the Careers form, with "keep my CV
// for future vacancies" ticked from the start.
export default function TalentPoolPage() {
  const careers = useLiveCareers()
  return (
    <Layout>
      <section className={`${styles.section} ${styles.poolPage}`}>
        <div className={`${styles.wrap} ${styles.poolGrid}`}>
          <div className={styles.poolIntro}>
            <nav className={styles.jobViewBack} aria-label="Breadcrumb">
              <Link to="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">Talent pool</span>
            </nav>
            <div className={styles.eyebrow}>{c.eyebrow}</div>
            <h1>{c.title}</h1>
            <p className={styles.poolLede}>{c.text}</p>
            <ul className={styles.poolBenefits}>
              {c.benefits.map((b) => (
                <li key={b.title}>
                  <span aria-hidden="true"><CheckIcon size={14} /></span>
                  <span><b>{b.title}</b>{b.text}</span>
                </li>
              ))}
            </ul>
            <Link to="/jobs" className={styles.workforceLink}>{c.jobsLink} <ArrowRightIcon /></Link>
          </div>
          <div className={`${styles.contactFormCard} ${styles.poolFormCard}`}>
            <EnquiryForm kind="cv" stepped poolDefault applyForm={careers?.form ?? null} />
          </div>
        </div>
      </section>
    </Layout>
  )
}
