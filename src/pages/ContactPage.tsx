import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import Reveal from '../components/Reveal'
import EnquiryForm from '../components/EnquiryForm'
import { EnvelopeIcon, PhoneIcon, PinIcon } from '../components/icons'
import { CONTACT } from '../content/company'
import Photo from '../components/Photo'
import { getPillar } from '../content/pillars'
import Extra from '../components/Extra'
import { copy } from '../content/copy'
import { settings, telHref, whatsappHref } from '../content/settings'

const c = copy.contact

const TYPE_FROM_QUERY: Record<string, string> = {
  consultation: 'Request a consultation',
  service: 'Service enquiry',
  partnership: 'Partnership',
  careers: 'Careers',
}

export default function ContactPage() {
  const [params] = useSearchParams()
  // Read after load: the prerendered page has no query string, so choosing the
  // enquiry type during the first render would not match the HTML.
  const [defaultType, setDefaultType] = useState<string | undefined>()
  const [defaultSolution, setDefaultSolution] = useState<string | undefined>()
  useEffect(() => {
    setDefaultType(TYPE_FROM_QUERY[params.get('enquiry') ?? ''])
    setDefaultSolution(getPillar(params.get('solution') ?? '')?.title)
  }, [params])

  return (
    <Layout>
      <section className={styles.contactHero}>
        <Photo src={c.hero.image} alt="" priority sizes="100vw" />
        <div className={styles.wrap}>
          <div className={`${styles.eyebrow} ${styles.eyebrowLight}`}>{c.hero.eyebrow}</div>
          <h1>{c.hero.title}</h1>
          <p>{c.hero.text}</p>
        </div>
      </section>
      <Extra at="start" />

      <section id="contact" className={styles.section}>
        <div className={`${styles.wrap} ${styles.contactGrid}`}>
          <Reveal className={styles.contactIntro}>
            <div className={styles.eyebrow}>{c.intro.eyebrow}</div>
            <h2>{c.intro.title}</h2>
            <p className={styles.contactLede}>{c.intro.text}</p>
            <ul className={styles.contactChips}>
              <li><a href={`mailto:${CONTACT.email}`}><EnvelopeIcon /> {CONTACT.email}</a></li>
              <li><a href={telHref(CONTACT.phone)}><PhoneIcon /> {CONTACT.phone}</a></li>
              {settings.contact.whatsapp && <li><a href={whatsappHref(settings.contact.whatsapp)} target="_blank" rel="noopener noreferrer"><PhoneIcon /> WhatsApp</a></li>}
              <li>{CONTACT.mapUrl ? <a href={CONTACT.mapUrl} target="_blank" rel="noopener noreferrer"><PinIcon /> {CONTACT.location}</a> : <span><PinIcon /> {CONTACT.location}</span>}</li>
              {CONTACT.hours && <li><span>{CONTACT.hours}</span></li>}
            </ul>
            <div className={styles.contactPhoto}>
              <Photo src={c.intro.photo.src} alt={c.intro.photo.alt} />
            </div>
          </Reveal>
          <div className={styles.contactFormCard}>
            <h2 className={styles.formTitle}>{settings.forms.enquiryTitle}</h2>
            <EnquiryForm key={`${defaultType}-${defaultSolution}`} kind="enquiry" defaultType={defaultType} defaultSolution={defaultSolution} />
          </div>
        </div>
      </section>
    </Layout>
  )
}
