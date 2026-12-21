import Link from '../components/SiteLink'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import Archivable from '../components/Archivable'
import Reveal from '../components/Reveal'
import PageHero from '../components/PageHero'
import { ArrowRightIcon, CheckIcon, PinIcon } from '../components/icons'
import { industries } from '../content/industries'
import { services } from '../content/services'
import { pillars } from '../content/pillars'
import Photo from '../components/Photo'
import Extra from '../components/Extra'
import { copy } from '../content/copy'

const c = copy.industries

// A chip names a service group or a single service: either has its own page at /services/<slug>.
const serviceSlug = (title: string) => [...pillars, ...services].find((s) => s.title === title)?.slug

export default function IndustriesPage() {

  return (
    <Layout>
      <PageHero
        crumbs={[{ label: 'Industries' }]}
        eyebrow={c.hero.eyebrow}
        title={c.hero.title}
        lede={c.hero.lede}
        image={c.hero.image}
        imageAlt={c.hero.imageAlt}
        badge={{ icon: <PinIcon size={18} />, title: c.hero.badgeTitle, detail: c.hero.badgeDetail }}
      />
      <Extra at="start" />

      {/* Jump grid */}
      <Archivable page="industries" part="jump">
        <section className={styles.section} style={{ paddingTop: 56, paddingBottom: 40 }}>
          <div className={`${styles.wrap} ${styles.sectorJump}`}>
            {industries.map((industry) => (
              <Link keep key={industry.slug} to={`#${industry.slug}`} className={styles.sectorJumpItem}>
                <Photo src={industry.image} alt="" sizes="(max-width: 560px) 45vw, 140px" />
                <span>{industry.title}</span>
              </Link>
            ))}
          </div>
        </section>
      </Archivable>

      {industries.map((industry, i) => (
        <section key={industry.slug} id={industry.slug} className={`${styles.section} ${i % 2 === 0 ? styles.sectionAlt : ''}`}>
          <div className={styles.wrap}>
            <Reveal className={`${styles.industryRow} ${i % 2 ? styles.industryRowFlip : ''}`}>
              <div className={styles.industryPhoto}>
                <Photo src={industry.image} alt={industry.imageAlt} />
                <span className={styles.industryPhotoNum}>{String(i + 1).padStart(2, '0')}</span>
              </div>
              <div>
                <div className={styles.eyebrow}>{c.sectorLabel} {String(i + 1).padStart(2, '0')}</div>
                <h2 className={styles.industryTitle}>{industry.title}</h2>
                <p className={styles.workforceLede}>{industry.introduction}</p>
                <h3 className={styles.miniHead}>{c.challengesTitle}</h3>
                <ul className={styles.checkGrid}>
                  {industry.challenges.map((challenge) => (
                    <li key={challenge}><CheckIcon size={16} /> {challenge}</li>
                  ))}
                </ul>
                <h3 className={styles.miniHead}>{c.servicesTitle}</h3>
                <div className={styles.industryChips}>
                  {industry.services.map((title) => {
                    // A service archived or hidden since this list was written is named but not linked.
                    const slug = serviceSlug(title)
                    return slug
                      ? <Link keep key={title} to={`/services/${slug}`} className={styles.industryChip}>{title}</Link>
                      : <span key={title} className={styles.industryChip}>{title}</span>
                  })}
                </div>
                <p className={styles.supportNote}>{industry.support}</p>
                <Link to="/contact?enquiry=consultation" className={styles.workforceLink}>
                  {c.cta} <ArrowRightIcon />
                </Link>
              </div>
            </Reveal>
          </div>
        </section>
      ))}
    </Layout>
  )
}
