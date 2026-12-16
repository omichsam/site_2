import Link from '../components/SiteLink'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import Archivable from '../components/Archivable'
import { sectionShown } from '../content/archive'
import Reveal from '../components/Reveal'
import PageHero from '../components/PageHero'
import { ArrowRightIcon, CheckIcon, CompassIcon, PinIcon, TeamIcon } from '../components/icons'
import { company, principles, values } from '../content/company'
import Photo from '../components/Photo'
import Extra from '../components/Extra'
import { copy } from '../content/copy'

const c = copy.about

export default function AboutPage() {

  return (
    <Layout>
      <PageHero
        crumbs={[{ label: 'About Us' }]}
        eyebrow={c.hero.eyebrow}
        title={c.hero.title}
        lede={c.hero.lede}
        image={c.hero.image}
        imageAlt={c.hero.imageAlt}
        badge={{ icon: <PinIcon size={18} />, title: c.hero.badgeTitle, detail: c.hero.badgeDetail }}
      />
      <Extra at="start" />

      {/* Who we are */}
      <Archivable page="about" part="who">
        <section className={styles.section}>
          <div className={`${styles.wrap} ${styles.workforceSplit} ${sectionShown('about', 'who.photos') && c.who.photos.length ? '' : styles.oneCol}`}>
            <Reveal className={styles.workforceText}>
              <div className={styles.eyebrow}>{c.who.eyebrow}</div>
              <h2>{c.who.title}</h2>
              <p className={styles.workforceLede}>{c.who.text}</p>
              <p className={styles.workforceLede}>{company.description}</p>
            </Reveal>
            {c.who.photos.length > 0 && <Archivable page="about" part="who.photos">
            <Reveal className={styles.collage}>
              {c.who.photos.slice(0, 3).map((p, i) => (
                <Photo key={i} src={p.src} className={[styles.collageA, styles.collageB, styles.collageC][i]} alt={p.alt} sizes="(max-width: 980px) 50vw, 320px" />
              ))}
              <span className={styles.collageBadge}><TeamIcon /> {company.tagline}</span>
            </Reveal>
            </Archivable>}
          </div>
        </section>
      </Archivable>

      {/* Vision and mission */}
      <Archivable page="about" part="vision">
        {(sectionShown('about', 'vision.vision') || sectionShown('about', 'vision.mission')) && <section className={`${styles.section} ${styles.sectionAlt}`}>
          <div className={`${styles.wrap} ${styles.twoCards} ${sectionShown('about', 'vision.vision') && sectionShown('about', 'vision.mission') ? '' : styles.oneCol}`}>
            <Archivable page="about" part="vision.vision">
            <Reveal className={`${styles.infoCard} ${styles.infoCardPhoto}`}>
              <Photo src={c.vision.image} alt="" sizes="(max-width: 980px) 100vw, 560px" />
              <span className={styles.solutionEyebrowDark}>{c.vision.eyebrow}</span>
              <h2>{c.vision.title}</h2>
              <p>{c.vision.text}</p>
            </Reveal>
            </Archivable>
            <Archivable page="about" part="vision.mission">
            <Reveal className={`${styles.infoCard} ${styles.infoCardDark} ${styles.infoCardPhoto}`} delay={120}>
              <Photo src={c.mission.image} alt="" sizes="(max-width: 980px) 100vw, 560px" />
              <span className={styles.solutionEyebrow}>{c.mission.eyebrow}</span>
              <h2>{c.mission.title}</h2>
              <p>{c.mission.text}</p>
            </Reveal>
            </Archivable>
          </div>
        </section>}
      </Archivable>

      {/* Values */}
      <Archivable page="about" part="values">
        <section className={styles.section}>
          <div className={styles.wrap}>
            <Reveal className={`${styles.secHead} ${styles.secHeadRow}`}>
              <div>
                <div className={styles.eyebrow}>{c.values.eyebrow}</div>
                <h2>{c.values.title}</h2>
              </div>
              <p>{c.values.text}</p>
            </Reveal>
            <div className={styles.valueGrid}>
              {values.map((value, i) => (
                <Reveal key={value.title} delay={(i % 3) * 100} className={styles.valueCard}>
                  <span className={styles.whyItemNum}>{String(i + 1).padStart(2, '0')}</span>
                  <h3>{value.title}</h3>
                  <p>{value.text}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      </Archivable>

      {/* Commitment */}
      <Archivable page="about" part="commitment">
        <section className={`${styles.section} ${styles.sectionAlt}`}>
          <div className={`${styles.wrap} ${styles.workforceSplit} ${sectionShown('about', 'commitment.photo') ? '' : styles.oneCol}`}>
            <Archivable page="about" part="commitment.photo">
            <Reveal className={styles.workforceMedia}>
              <div className={styles.workforcePhoto}>
                <Photo src={c.commitment.photo.src} alt={c.commitment.photo.alt} />
              </div>
              <div className={styles.workforceBadge}>
                <span className={styles.workforceBadgeIcon}><CheckIcon /></span>
                <span>
                  <b>{c.commitment.badgeTitle}</b>
                  <small>{c.commitment.badgeDetail}</small>
                </span>
              </div>
            </Reveal>
            </Archivable>
            <Reveal className={styles.workforceText}>
              <div className={styles.eyebrow}>{c.commitment.eyebrow}</div>
              <h2>{c.commitment.title}</h2>
              <p className={styles.workforceLede}>{c.commitment.text}</p>
              {principles.length > 0 && <Archivable page="about" part="commitment.principles">
              <ul className={styles.workforceList}>
                {principles.map((item, i) => (
                  <li key={item.title}>
                    <span className={styles.workforceListIcon}>{[<TeamIcon key="a" />, <CompassIcon key="b" />, <CheckIcon key="c" />][i % 3]}</span>
                    <span>
                      <b>{item.title}</b>
                      <span>{item.text}</span>
                    </span>
                  </li>
                ))}
              </ul>
              </Archivable>}
              <Archivable page="about" part="commitment.link"><Link to="/contact" className={styles.workforceLink}>{c.commitment.link} <ArrowRightIcon /></Link></Archivable>
            </Reveal>
          </div>
        </section>
      </Archivable>

    </Layout>
  )
}
