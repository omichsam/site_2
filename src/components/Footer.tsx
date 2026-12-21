import Link from './SiteLink'
import { linkLive } from '../content/live'
import styles from '../styles/site.module.css'
import { BrandLogo, ArrowRightIcon, PinIcon, PhoneIcon, EnvelopeIcon } from './icons'
import { pillars } from '../content/pillars'
import { company, CONTACT, footerLinks } from '../content/company'
import { pageEnabled, settings, telHref } from '../content/settings'
import { SocialLinks } from './Social'
import { currentRelease } from '../content/releases'
import MobileCollapse from './MobileCollapse'

const ClockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" />
  </svg>
)

const ArrowUpIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M8 13V3M8 3 4 7M8 3l4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export default function Footer() {
  const f = settings.footer
  return (
    <footer className={styles.footer}>
      <div className={styles.wrap}>
        {f.ctaEnabled && <div className={styles.footCta}>
          <div>
            <span className={styles.footCtaEyebrow}>{f.ctaEyebrow}</span>
            <h2>{f.ctaTitle}</h2>
            <p>{f.ctaText}</p>
          </div>
          <div className={styles.footCtaActions}>
            <Link to={f.ctaHref} className={`${styles.btn} ${styles.btnPrimary}`}>
              {f.ctaButton} <ArrowRightIcon />
            </Link>
            <a href={`mailto:${CONTACT.email}`} className={styles.footCtaMail}>
              <EnvelopeIcon /> {CONTACT.email}
            </a>
          </div>
        </div>}

        <div className={styles.footTop}>
          <div className={styles.footBrand}>
            <Link to="/" className={styles.brand}>
              <BrandLogo light alt={`${settings.identity.wordmarkLead} ${settings.identity.wordmarkAccent}`} className={styles.footBrandImg} />
            </Link>
            <p>{settings.identity.footerBlurb}</p>
            <p className={styles.footMotto}>{company.tagline}</p>
            <SocialLinks />
          </div>

          {/* On phones the link lists and contact details fold under their headings. */}
          <nav className={styles.footCol} aria-label="Services">
            <h2 className={styles.footColTitle}>Services</h2>
            <MobileCollapse label="Services" tone="dark">
              <ul>
                {pillars.filter((pillar) => linkLive(`/services/${pillar.slug}`)).map((pillar) => (
                  <li key={pillar.slug}><Link to={`/services/${pillar.slug}`}>{pillar.title}</Link></li>
                ))}
                {/* Recruitment has its own page; listed here only when no service group above is that page. */}
                {!pillars.some((p) => p.slug === 'recruitment-talent-acquisition') && linkLive('/services/recruitment-talent-acquisition') && <li><Link to="/services/recruitment-talent-acquisition">Recruitment</Link></li>}
                {linkLive('/services') && <li><Link to="/services">All services</Link></li>}
              </ul>
            </MobileCollapse>
          </nav>

          <nav className={styles.footCol} aria-label="Company">
            <h2 className={styles.footColTitle}>Company</h2>
            <MobileCollapse label="Company" tone="dark">
              <ul>
                {footerLinks.filter((link) => linkLive(link.href)).map((link) => (
                  <li key={link.href}><Link to={link.href}>{link.label}</Link></li>
                ))}
              </ul>
            </MobileCollapse>
          </nav>

          <div className={styles.footCol}>
            <h2 className={styles.footColTitle}>Get in Touch</h2>
            <MobileCollapse label="Get in touch" tone="dark">
              <ul className={styles.footContact}>
                <li>
                  <span className={styles.footContactIcon}><PinIcon /></span>
                  {CONTACT.mapUrl ? <a href={CONTACT.mapUrl} target="_blank" rel="noopener noreferrer">{CONTACT.location}</a> : CONTACT.location}
                </li>
                <li>
                  <span className={styles.footContactIcon}><PhoneIcon /></span>
                  <a href={telHref(CONTACT.phone)}>{CONTACT.phone}</a>
                </li>
                <li>
                  <span className={styles.footContactIcon}><EnvelopeIcon /></span>
                  <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
                </li>
                {CONTACT.hours && <li><span className={styles.footContactIcon}><ClockIcon /></span>{CONTACT.hours}</li>}
              </ul>
            </MobileCollapse>
          </div>
        </div>

        <div className={styles.footBottom}>
          {/* The prerendered year can lag the visitor's clock; let React fix it quietly. */}
          <p suppressHydrationWarning>© {new Date().getFullYear()} {f.copyright}</p>
          <div className={styles.footLegal}>
            {f.showVersion && pageEnabled('/releases') && (
              <Link to="/releases" title="What’s new in this version">
                Version {__APP_VERSION__} · {currentRelease(__APP_VERSION__).name}
              </Link>
            )}
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms &amp; Conditions</Link>
          </div>
          <button
            type="button"
            className={styles.footTopBtn}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            Back to top <ArrowUpIcon />
          </button>
        </div>
      </div>
    </footer>
  )
}
