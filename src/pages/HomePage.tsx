import Link from '../components/SiteLink'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import Reveal from '../components/Reveal'
import HeroShowcase from '../components/HeroShowcase'
import ServicesTabs from '../components/ServicesTabs'
import { ArrowRightIcon, CheckIcon, CompassIcon, PinIcon, TeamIcon } from '../components/icons'
import { company, differentiators, principles, process } from '../content/company'
import { industries } from '../content/industries'
import { articles } from '../content/insights'
import { longDate } from '../lib/format'
import Photo from '../components/Photo'
import IndustrySlides from '../components/IndustrySlides'
import Extra from '../components/Extra'
import { copy } from '../content/copy'
import { pageEnabled } from '../content/settings'
import Archivable from '../components/Archivable'
import { sectionShown } from '../content/archive'
import type { CSSProperties } from 'react'
import { CRM_API } from '../lib/portal'
import SavingsCalculator from '../components/SavingsCalculator'
import MobileCollapse from '../components/MobileCollapse'

const c = copy.home

/** The sign-in cards still on the website (each can be archived on its own: Website → Archive). */
const portalCards = ([
  ['applicant', c.portals.applicant, `${CRM_API}/account`, <CompassIcon key="a" size={18} />, 'featured'],
  ['client', c.portals.client, `${CRM_API}/client`, <TeamIcon key="c" size={18} />, 'dark'],
  ['recruiter', c.portals.recruiter, `${CRM_API}/`, <CheckIcon key="s" size={16} />, 'ghost'],
] as const).filter(([part]) => sectionShown('home', `portals.${part}`))

// The last two words of the headline ("in Kenya.") carry the accent on phones.
const HEADLINE_WORDS = company.headline.split(' ')
const HEADLINE_LEAD = HEADLINE_WORDS.slice(0, -2).join(' ')
const HEADLINE_ACCENT = HEADLINE_WORDS.slice(-2).join(' ')

const PRINCIPLE_ICONS = [<TeamIcon key="t" />, <CompassIcon key="c" />, <CheckIcon key="k" />]

export default function HomePage() {

  return (
    <Layout>
      {/* ================= HERO ================= */}
      <section className={styles.hero}>
        <div className={`${styles.wrap} ${styles.heroGrid}`}>
          <div>
            <div className={styles.eyebrow}>{company.eyebrow}</div>
            <h1>
              {HEADLINE_LEAD}{' '}
              <span className={styles.heroAccent}>{HEADLINE_ACCENT}</span>
            </h1>
            <p className={styles.lede}>{company.hero}</p>
            <div className={`${styles.heroCtas} ${styles.heroCtasRow}`}>
              <Link to={c.hero.ctaPrimaryLink} className={`${styles.btn} ${styles.btnPrimary}`}>
                <span className={styles.labelLong}>{c.hero.ctaPrimary}</span>
                <span className={styles.labelShort}>{c.hero.ctaPrimaryShort}</span>
              </Link>
              <Link to={c.hero.ctaSecondaryLink} className={`${styles.btn} ${styles.btnGhost}`}>
                <span className={styles.labelLong}>{c.hero.ctaSecondary}</span>
                <span className={styles.labelShort}>{c.hero.ctaSecondaryShort}</span>
                <ArrowRightIcon />
              </Link>
            </div>
            <div className={styles.heroPeople}>
              <span className={styles.heroPeopleIcon} aria-hidden="true"><TeamIcon size={18} /></span>
              <span>{c.hero.audience}</span>
            </div>
          </div>
          <HeroShowcase />
        </div>
      </section>
      <Extra at="start" />

      {/* ================= STRIP ================= */}
      <Archivable page="home" part="strip">
        <div className={styles.strip}>
          <div className={styles.wrap}>
            <span className={styles.stripLabel}>{company.tagline}</span>
            {/* Wider screens: one row with dots between, while the names fit (today's six are about 125 letters);
                longer lists wrap without dots. Tablets and phones: rows of chips, a short last row centred. */}
            <div
              className={c.strip.length <= 6 && c.strip.join('').length <= 130 ? styles.stripItems : `${styles.stripItems} ${styles.stripNoDots}`}
              style={{ '--cols': c.strip.length % 2 === 0 && c.strip.length % 3 !== 0 ? 2 : 3 } as CSSProperties}
            >
              {c.strip.map((item) => (
                <span key={item}>{item}</span>
              ))}
            </div>
          </div>
        </div>
      </Archivable>

      {/* ================= BETTER WORKPLACES ================= */}
      <Archivable page="home" part="about">
        <section className={`${styles.section} ${styles.workforceSection}`}>
          <div className={`${styles.wrap} ${styles.workforceSplit} ${sectionShown('home', 'about.photos') ? '' : styles.oneCol}`}>
            <Archivable page="home" part="about.photos">
            <Reveal className={styles.workforceMedia}>
              <div className={styles.workforcePhoto}>
                <Photo src={c.about.photo.src} alt={c.about.photo.alt} style={{ objectPosition: 'center 30%' }} />
              </div>
              <div className={styles.workforceInset}>
                <Photo src={c.about.inset.src} alt={c.about.inset.alt} sizes="200px" />
              </div>
              <div className={styles.workforceBadge}>
                <span className={styles.workforceBadgeIcon}><TeamIcon /></span>
                <span>
                  <b>{c.about.badgeTitle}</b>
                  <small>{c.about.badgeDetail}</small>
                </span>
              </div>
            </Reveal>
            </Archivable>

            <Reveal className={styles.workforceText}>
              <div className={styles.eyebrow}>{c.about.eyebrow}</div>
              <h2>{c.about.title}</h2>
              <p className={styles.workforceLede}>{c.about.text}</p>
              {/* Phones: the principles fold under one tappable line. */}
              {principles.length > 0 && <Archivable page="home" part="about.principles">
              <MobileCollapse label={`Our principles (${principles.length})`}>
                <ul className={styles.workforceList}>
                  {principles.map((item, i) => (
                    <li key={item.title}>
                      <span className={styles.workforceListIcon}>{PRINCIPLE_ICONS[i % 3]}</span>
                      <span>
                        <b>{item.title}</b>
                        <span>{item.text}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </MobileCollapse>
              </Archivable>}
              <Archivable page="home" part="about.link">
                <Link to="/about" className={`${styles.workforceLink} ${styles.moreLink}`}>
                  {c.about.link} <ArrowRightIcon />
                </Link>
              </Archivable>
            </Reveal>
          </div>
        </section>
      </Archivable>

      {/* ================= SERVICES (tabs + crossfading photo) ================= */}
      <Archivable page="home" part="services">
        <section id="services" className={`${styles.section} ${styles.sectionAlt}`}>
          <div className={styles.wrap}>
            <Reveal className={`${styles.secHead} ${styles.secHeadRow}`}>
              <div>
                <div className={styles.eyebrow}>{c.services.eyebrow}</div>
                <h2>{c.services.title}</h2>
              </div>
              <p>{c.services.text}</p>
            </Reveal>
            <Reveal>
              <ServicesTabs />
            </Reveal>
          </div>
        </section>
      </Archivable>

      {/* The cost comparison sits with the services, before the longer story. */}
      <Archivable page="home" part="savings"><SavingsCalculator /></Archivable>

      {/* ================= WHY AVENYRA (mosaic + list) ================= */}
      <Archivable page="home" part="why">
        <section className={styles.section}>
          <div className={`${styles.wrap} ${styles.why} ${sectionShown('home', 'why.photos') ? '' : styles.oneCol}`}>
            <Archivable page="home" part="why.photos">
            <Reveal className={styles.mosaic}>
              <div className={`${styles.mosaicTile} ${styles.mosaicMain}`}>
                <Photo src={c.why.photo.src} className={styles.mosaicImg} alt={c.why.photo.alt} style={{ objectPosition: 'center 25%' }} />
                <div className={styles.whyVisualTag}><PinIcon size={14} /> {c.why.photoTag}</div>
                <h3>{c.why.photoTitle}</h3>
              </div>
              <div className={styles.mosaicTile}>
                <Photo src={c.why.photo2.src} className={styles.mosaicImg} sizes="(max-width: 720px) 50vw, 240px" alt={c.why.photo2.alt} />
              </div>
              <div className={`${styles.mosaicTile} ${styles.mosaicNote}`}>
                <TeamIcon size={20} />
                <b>{c.why.noteTitle}</b>
                <span>{c.why.noteText}</span>
              </div>
            </Reveal>
            </Archivable>

            <div>
              <Reveal className={styles.secHead} style={{ marginBottom: 8 }}>
                <div className={styles.eyebrow}>{c.why.eyebrow}</div>
                <h2>{c.why.title}</h2>
              </Reveal>
              {differentiators.length > 0 && <Archivable page="home" part="why.list">
              <MobileCollapse label={`How we work with you (${differentiators.length})`}>
                <div className={styles.whyList}>
                  {differentiators.map((item, i) => (
                    <Reveal key={item.title} delay={i * 100} className={styles.whyItem}>
                      <div className={styles.whyItemNum}>{String(i + 1).padStart(2, '0')}</div>
                      <div>
                        <h3>{item.title}</h3>
                        <p>{item.text}</p>
                      </div>
                    </Reveal>
                  ))}
                </div>
              </MobileCollapse>
              </Archivable>}
            </div>
          </div>
        </section>
      </Archivable>

      {/* ================= INDUSTRIES (photo tiles) ================= */}
      <Archivable page="home" part="industries">
        {pageEnabled('/industries') && industries.length > 0 && <section className={`${styles.section} ${styles.sectionAlt}`}>
          <div className={styles.wrap}>
            <Reveal className={`${styles.secHead} ${styles.secHeadRow}`}>
              <div>
                <div className={styles.eyebrow}>{c.industries.eyebrow}</div>
                <h2>{c.industries.title}</h2>
              </div>
              <p>{c.industries.text}</p>
            </Reveal>
            <IndustrySlides>
              {industries.map((industry, i) => (
                <Reveal key={industry.slug} delay={(i % 4) * 90}>
                  <Link keep to={`/industries#${industry.slug}`} className={styles.industryTile}>
                    <Photo src={industry.image} alt={industry.imageAlt} sizes="(max-width: 720px) 100vw, 560px" />
                    <span className={styles.industryTileBody}>
                      <span className={styles.industryTileNum}>{String(i + 1).padStart(2, '0')}</span>
                      <b>{industry.title}</b>
                      <small>{industry.introduction}</small>
                    </span>
                  </Link>
                </Reveal>
              ))}
            </IndustrySlides>
          </div>
        </section>}
      </Archivable>

      {/* ================= HOW WE WORK ================= */}
      <Archivable page="home" part="process">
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
                {process.map((step, i) => (
                  <li key={step.step} className={styles.timelineStep}>
                    <span className={styles.timelineNode} aria-hidden="true">{step.step}</span>
                    <h3>
                      <span className={styles.visuallyHidden}>Stage {i + 1}: </span>
                      {step.title}
                    </h3>
                    <p>{step.text}</p>
                  </li>
                ))}
              </ol>
            </Reveal>
          </div>
        </section>
      </Archivable>

      {/* ================= WHY KENYA ================= */}
      <Archivable page="home" part="whyKenya">
        {c.whyKenya.show && c.whyKenya.items.length > 0 && (
          <section id="why-kenya" className={`${styles.section} ${styles.sectionAlt}`}>
            <div className={styles.wrap}>
              <Reveal className={styles.secHead}>
                <div className={styles.eyebrow}>{c.whyKenya.eyebrow}</div>
                <h2>{c.whyKenya.title}</h2>
              </Reveal>
              <div className={`${styles.detailSplit} ${c.whyKenya.photo.src && sectionShown('home', 'whyKenya.photo') ? '' : styles.oneCol}`}>
                {c.whyKenya.photo.src && sectionShown('home', 'whyKenya.photo') && (
                  <Reveal className={`${styles.detailPhoto} ${styles.phoneHide}`}>
                    <Photo src={c.whyKenya.photo.src} alt={c.whyKenya.photo.alt} />
                  </Reveal>
                )}
                <MobileCollapse label={`See the ${c.whyKenya.items.length} reasons`}>
                  <div className={styles.detailCards}>
                    {c.whyKenya.items.map((item, i) => (
                      <Reveal key={i} delay={i * 80} className={styles.detailCard}>
                        <span className={styles.whyItemNum}>{String(i + 1).padStart(2, '0')}</span>
                        <div>
                          <h3>{item.title}</h3>
                          <p>{item.text}</p>
                        </div>
                      </Reveal>
                    ))}
                  </div>
                </MobileCollapse>
              </div>
            </div>
          </section>
        )}
      </Archivable>

      {/* ================= CAREERS (photo collage) ================= */}
      <Archivable page="home" part="careers">
        {pageEnabled('/careers') && <section className={styles.section}>
          <div className={`${styles.wrap} ${styles.careersSplit} ${sectionShown('home', 'careers.photos') && c.careers.photos.length ? '' : styles.oneCol}`}>
            <Reveal className={styles.workforceText}>
              <div className={styles.eyebrow}>{c.careers.eyebrow}</div>
              <h2>{c.careers.title}</h2>
              <p className={styles.workforceLede}>{c.careers.text}</p>
              <Archivable page="home" part="careers.buttons">
              <div className={`${styles.heroCtas} ${styles.heroCtasRow}`}>
                <Link to="/careers" className={`${styles.btn} ${styles.btnPrimary}`}>
                  <span className={styles.labelLong}>{c.careers.ctaPrimary}</span>
                  <span className={styles.labelShort}>{c.careers.ctaPrimaryShort}</span>
                </Link>
                <Link to="/careers#submit-cv" className={`${styles.btn} ${styles.btnGhost}`}>
                  <span className={styles.labelLong}>{c.careers.ctaSecondary}</span>
                  <span className={styles.labelShort}>{c.careers.ctaSecondaryShort}</span>
                  <ArrowRightIcon />
                </Link>
              </div>
              </Archivable>
            </Reveal>
            {c.careers.photos.length > 0 && <Archivable page="home" part="careers.photos">
            <Reveal className={`${styles.collage} ${styles.phoneHide}`}>
              {c.careers.photos.slice(0, 3).map((p, i) => (
                <Photo key={i} src={p.src} className={[styles.collageA, styles.collageB, styles.collageC][i]} sizes="(max-width: 980px) 50vw, 320px" alt={p.alt} />
              ))}
              <span className={styles.collageBadge}><CheckIcon /> {c.careers.badge}</span>
            </Reveal>
            </Archivable>}
          </div>
        </section>}
      </Archivable>

      {/* ================= PORTALS (sign in: applicants, employers, staff) ================= */}
      <Archivable page="home" part="portals">
        {CRM_API && portalCards.length > 0 && <section id="portals" className={`${styles.section} ${styles.sectionAlt}`}>
          <div className={styles.wrap}>
            <Reveal className={`${styles.secHead} ${styles.secHeadRow}`}>
              <div>
                <div className={styles.eyebrow}>{c.portals.eyebrow}</div>
                <h2>{c.portals.title}</h2>
              </div>
              <p>{c.portals.text}</p>
            </Reveal>
            {/* Three compact cards: icon and title, one line, one button. */}
            <div className={styles.portalGrid} style={{ '--cols': portalCards.length } as CSSProperties}>
              {portalCards.map(([, p, href, iconEl, tone], i) => (
                <Reveal key={href} delay={i * 90} className={`${styles.portalCard} ${tone === 'featured' ? styles.portalCardFeatured : ''}`}>
                  <div className={styles.portalTop}>
                    <span className={styles.portalIcon} aria-hidden="true">{iconEl}</span>
                    <h3>{p.title}</h3>
                  </div>
                  <p>{p.text}</p>
                  <a href={href} className={`${styles.btn} ${tone === 'featured' ? styles.btnPrimary : tone === 'dark' ? styles.portalBtnDark : styles.btnGhost} ${styles.portalBtn}`} rel="noopener">
                    {p.cta} <ArrowRightIcon />
                  </a>
                  <small className={styles.portalNote}>{p.note}</small>
                </Reveal>
              ))}
            </div>
          </div>
        </section>}
      </Archivable>

      {/* ================= INSIGHTS ================= */}
      <Archivable page="home" part="insights">
        {pageEnabled('/insights') && articles.length > 0 && <section className={styles.section}>
          <div className={styles.wrap}>
            <Reveal className={`${styles.secHead} ${styles.secHeadRow}`}>
              <div>
                <div className={styles.eyebrow}>{c.insights.eyebrow}</div>
                <h2>{c.insights.title}</h2>
              </div>
              <Archivable page="home" part="insights.link"><Link to="/insights" className={styles.workforceLink}>{c.insights.link} <ArrowRightIcon /></Link></Archivable>
            </Reveal>
            <div className={styles.articleGrid}>
              {articles.slice(0, c.insights.count).map((article, i) => (
                <Reveal key={article.slug} delay={i * 110} className={`${styles.audienceCard} ${i > 0 ? styles.articleCompact : ''}`}>
                  <Link keep to={`/insights/${article.slug}`} className={styles.audienceLink}>
                    <div className={styles.audienceMedia}>
                      <Photo src={article.image} alt={article.imageAlt} sizes="(max-width: 720px) 100vw, 380px" />
                      <span className={styles.audienceTag}>{article.category}</span>
                    </div>
                    <div className={styles.audienceBody}>
                      <small className={styles.articleDate}>{longDate(article.date)}</small>
                      <h3>{article.title}</h3>
                      <p>{article.description}</p>
                      <span className={styles.audienceCta}>{copy.insights.readMore} <ArrowRightIcon size={14} /></span>
                    </div>
                  </Link>
                </Reveal>
              ))}
            </div>
          </div>
        </section>}
      </Archivable>
    </Layout>
  )
}
