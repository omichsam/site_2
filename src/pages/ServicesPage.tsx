import type { CSSProperties } from 'react'
import Link from '../components/SiteLink'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import Archivable from '../components/Archivable'
import { sectionShown } from '../content/archive'
import Reveal from '../components/Reveal'
import PageHero from '../components/PageHero'
import ServiceGlyph from '../components/ServiceGlyph'
import { ArrowRightIcon, CheckIcon } from '../components/icons'
import { entryPoints, pillars, pillarServices } from '../content/pillars'
import { process } from '../content/company'
import Photo from '../components/Photo'
import Extra from '../components/Extra'
import { copy } from '../content/copy'

const c = copy.services

export default function ServicesPage() {

  return (
    <Layout>
      <PageHero
        crumbs={[{ label: 'Our Services' }]}
        eyebrow={c.hero.eyebrow}
        title={c.hero.title}
        lede={c.hero.lede}
        image={c.hero.image}
        imageAlt={c.hero.imageAlt}
        badge={{ icon: <CheckIcon />, title: c.hero.badgeTitle, detail: c.hero.badgeDetail }}
      />
      <Extra at="start" />

      {/* Three common starting points, then the four pillars */}
      <Archivable page="services" part="startingPoints">
        {((entryPoints.length > 0 && sectionShown('services', 'startingPoints.entries')) || sectionShown('services', 'startingPoints.pillars')) && <section className={styles.section} style={{ paddingTop: 56 }}>
          <div className={styles.wrap}>
            {entryPoints.length > 0 && <Archivable page="services" part="startingPoints.entries">
            <nav className={styles.entryLinks} aria-label="Where to start">
              {entryPoints.map((entry) => (
                <Link keep key={entry.to} to={entry.to} className={styles.entryLink}>
                  <span className={styles.entryLinkIcon}><ServiceGlyph name={entry.icon} /></span>
                  <span>
                    <b>{entry.title}</b>
                    <small>{entry.detail}</small>
                  </span>
                  <ArrowRightIcon />
                </Link>
              ))}
            </nav>
            </Archivable>}

            <Archivable page="services" part="startingPoints.pillars">
            <p className={styles.pillarNote}>{c.pillarNote}</p>
            {/* Four across for 4, 7 or 8 groups, otherwise three; a short last row is centred. */}
            <div className={styles.serviceIndex} style={{ '--cols': pillars.length < 3 ? pillars.length : pillars.length % 4 === 0 || (pillars.length > 4 && pillars.length % 3 === 1) ? 4 : 3 } as CSSProperties}>
              {pillars.map((pillar, i) => (
                <Reveal key={pillar.slug} delay={i * 80}>
                  <Link keep to={`#${pillar.slug}`} className={styles.serviceIndexCard}>
                    <span className={styles.serviceIndexIcon}><ServiceGlyph name={pillar.icon} /></span>
                    <span className={styles.serviceIndexNum}>{String(i + 1).padStart(2, '0')}</span>
                    <b>{pillar.title}</b>
                    <small>{pillar.summary}</small>
                  </Link>
                </Reveal>
              ))}
            </div>
            </Archivable>
          </div>
        </section>}
      </Archivable>

      {/* Each pillar as an alternating photo and text row */}
      <Archivable page="services" part="pillars">
        <section className={`${styles.section} ${styles.sectionAlt}`}>
          <div className={styles.wrap}>
            {pillars.map((pillar, i) => {
              const related = pillarServices(pillar)
              return (
                <Reveal key={pillar.slug} id={pillar.slug} className={`${styles.zigzag} ${i % 2 ? styles.zigzagFlip : ''}`}>
                  <div className={styles.zigzagMedia}>
                    <Photo src={pillar.image} className={styles.zigzagMain} alt={pillar.imageAlt} />
                    <Photo src={pillar.image2} className={styles.zigzagInset} alt={pillar.image2Alt} sizes="240px" />
                  </div>
                  <div className={styles.zigzagText}>
                    <span className={styles.solutionEyebrowDark}>
                      {String(i + 1).padStart(2, '0')} · {pillar.title}
                    </span>
                    <h2>{pillar.headline}</h2>
                    <p>{pillar.intro}</p>
                    <ul className={styles.checkList}>
                      {pillar.includes.map((item) => (
                        <li key={item}><CheckIcon size={16} /> {item}</li>
                      ))}
                    </ul>
                    <p className={styles.idealFor}><b>{c.idealForLabel}</b> {pillar.idealFor}</p>
                    {related.length > 0 && (
                      <p className={styles.pillarServices}>
                        <span>{c.servicesLabel}</span>
                        {related.map((service) => (
                          <Link keep key={service.slug} to={`/services/${service.slug}`}>{service.title}</Link>
                        ))}
                      </p>
                    )}
                    <Link to={`/services/${pillar.slug}`} className={styles.workforceLink}>
                      {c.explore} {pillar.title} <ArrowRightIcon />
                    </Link>
                  </div>
                </Reveal>
              )
            })}
          </div>
        </section>
      </Archivable>

      <Archivable page="services" part="process">
        <section className={styles.processBand}>
          <div className={styles.wrap}>
            <Reveal className={styles.processHead}>
              <div>
                <div className={`${styles.eyebrow} ${styles.eyebrowLight}`}>{c.process.eyebrow}</div>
                <h2>{c.process.title}</h2>
              </div>
              <p>{c.process.text}</p>
            </Reveal>
            <Reveal className={styles.timeline}>
              <div className={styles.timelineTrack} aria-hidden="true" />
              <ol className={styles.timelineSteps}>
                {process.map((step) => (
                  <li key={step.step} className={styles.timelineStep}>
                    <span className={styles.timelineNode} aria-hidden="true">{step.step}</span>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </li>
                ))}
              </ol>
            </Reveal>
          </div>
        </section>
      </Archivable>
    </Layout>
  )
}
