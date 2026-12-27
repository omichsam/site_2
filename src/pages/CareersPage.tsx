import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from '../components/SiteLink'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import Archivable from '../components/Archivable'
import { sectionShown } from '../content/archive'
import { linkLive } from '../content/live'
import Reveal from '../components/Reveal'
import PageHero from '../components/PageHero'
import EnquiryForm from '../components/EnquiryForm'
import { ArrowRightIcon, CheckIcon, PinIcon, TeamIcon } from '../components/icons'
import { CONTACT, employmentTypes } from '../content/company'
import { jobs as builtInJobs, jobsPulled } from '../content/jobs'
import { CRM_API, externalApply, useLiveCareers, type LiveJob } from '../lib/portal'
import { longDate } from '../lib/format'
import Photo from '../components/Photo'
import JumpTabs from '../components/JumpTabs'
import Extra from '../components/Extra'
import { copy } from '../content/copy'
import JobText from '../components/JobText'

const c = copy.careers

// Icons for the career-field cards, by title. Fields added in the portal get the general icon.
const FIELD_ICONS: Record<string, ReactNode> = {
  'Human Resources': <path d="M9 7.5a3 3 0 1 0 6 0 3 3 0 0 0-6 0ZM4 20c.7-3.8 3.9-6 8-6s7.3 2.2 8 6" />,
  'Finance & Payroll': <><rect x="3.5" y="6" width="17" height="12" rx="2.5" /><circle cx="12" cy="12" r="2.5" /><path d="M7 9.5v5M17 9.5v5" /></>,
  'Administration': <><path d="M8 4h7l4 4v11a1 1 0 0 1-1 1H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /><path d="M15 4v4h4M9.5 12.5h5M9.5 16h5" /></>,
  'Healthcare': <path d="M12 20s-7.5-4.5-7.5-10A4.2 4.2 0 0 1 12 7.5 4.2 4.2 0 0 1 19.5 10c0 5.5-7.5 10-7.5 10ZM12 10.5v5M9.5 13h5" />,
  'Engineering': <><path d="M4 17h16v2H4zM6 17a6 6 0 0 1 12 0" /><path d="M10 11V7.5h4V11" /></>,
  'Hospitality': <><path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V9Z" /><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 4.5v2M11 3.5v3M14 4.5v2" /></>,
}
const GENERAL_ICON = <><circle cx="12" cy="12" r="8.5" /><path d="M8.5 12h7M12 8.5v7" /></>

/** Whether the CV form is on the page (it can be archived: Website → Archive). */
const cvShown = sectionShown('careers', 'cv')
const jobsLive = linkLive('/jobs')

/** The tabs for the sections on the page (archived ones are left out: Website → Archive). */
const onThisPage = (count: number) => [
  { href: '#opportunities', label: `Jobs (${count})`, part: 'jobs' },
  { href: '#submit-cv', label: 'Register your CV', part: 'cv' },
  { href: '#how-it-works', label: 'How it works', part: 'process' },
  { href: '#career-fields', label: 'Career fields', part: 'fields' },
].filter((t) => sectionShown('careers', t.part))

const applyLink = (title: string) =>
  `mailto:${CONTACT.email}?subject=${encodeURIComponent(`Application: ${title}`)}&body=${encodeURIComponent('Please attach your CV (PDF or DOCX) before sending.')}`

// Careers: open jobs first, then CV registration, then how the process works
// and the fields we recruit for. Vacancies come from the portal when it is
// connected (VITE_CRM_API), otherwise from content/jobs.ts.
export default function CareersPage() {
  const careers = useLiveCareers()
  // Until the portal answers (or when it can't be reached), the roles the site was built with.
  const live = careers?.jobs ?? (jobsPulled ? builtInJobs : null)
  const jobs: LiveJob[] = live ?? builtInJobs
  const [jobSlug, setJobSlug] = useState('')
  const apply = (slug: string) => {
    // Employers who take applications themselves: their page, or an email.
    const job = jobs.find((j) => j.slug === slug)
    const away = job ? externalApply(job) : null
    if (away) { if (job?.apply?.method === 'link') window.open(away, '_blank', 'noopener'); else window.location.href = away; return }
    setJobSlug(slug)
    document.getElementById('submit-cv')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  // A link to one vacancy (/careers?job=<slug>, from job boards and shared links) opens its application form.
  // Once: the portal's list arriving later must not undo what the visitor has chosen since.
  const opened = useRef(false)
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('job')
    if (!opened.current && wanted && live?.some((j) => j.slug === wanted && !externalApply(j))) { opened.current = true; apply(wanted) }
    // A chosen role that has closed since the site was built: back to the general form.
    if (careers) setJobSlug((slug) => (careers.jobs.some((j) => j.slug === slug) ? slug : ''))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live])
  return (
    <Layout>
      <PageHero
        crumbs={[{ label: 'Careers' }]}
        eyebrow={c.hero.eyebrow}
        title={c.hero.title}
        lede={c.hero.lede}
        image={c.hero.image}
        imageAlt={c.hero.imageAlt}
        badge={{ icon: <TeamIcon />, title: c.hero.badgeTitle, detail: c.hero.badgeDetail }}
        hidePhotoOnPhone
      >
        <div className={`${styles.heroCtas} ${styles.heroCtasRow}`}>
          {/* Jumps to the jobs and the CV form, first whichever has something; each only while its section is on the page. */}
          {(jobs.length ? ['jobs', 'cv'] : ['cv', 'jobs']).filter((part) => sectionShown('careers', part)).map((part, i) => (
            <a key={part} href={part === 'jobs' ? '#opportunities' : '#submit-cv'} className={`${styles.btn} ${i === 0 ? styles.btnPrimary : styles.btnGhost}`}>
              <span className={styles.labelLong}>{part === 'jobs' ? c.ctaJobs : c.ctaCv}</span>
              <span className={styles.labelShort}>{part === 'jobs' ? c.ctaJobsShort : c.ctaCvShort}</span>
            </a>
          ))}
        </div>
      </PageHero>

      {/* On this page: tabs that stay under the header while scrolling. */}
      {onThisPage(jobs.length).length > 1 && <JumpTabs items={onThisPage(jobs.length)} />}
      <Extra at="start" />

      {/* 1. Jobs */}
      <Archivable page="careers" part="jobs">
        <section id="opportunities" className={styles.section}>
          <div className={styles.wrap}>
            <Reveal className={`${styles.secHead} ${styles.secHeadRow}`}>
              <div>
                <div className={styles.eyebrow}>{c.jobs.eyebrow}</div>
                <h2>{jobs.length ? `${jobs.length} open ${jobs.length === 1 ? 'role' : 'roles'}.` : 'Open roles.'}</h2>
              </div>
              <p>{c.jobs.text}</p>
            </Reveal>

            {jobs.length > 0 ? (
              <ul className={styles.jobList}>
                {jobs.map((job) => (
                  <li key={job.slug} className={styles.jobCard}>
                    <div className={styles.jobMain}>
                      <span className={styles.jobField}>{job.field}</span>
                      <h3>{job.title}</h3>
                      <p>{job.summary}</p>
                      <div className={styles.jobMeta}>
                        <span><PinIcon size={14} /> {job.location}</span>
                        {job.workMode && <span>{job.workMode}</span>}
                        <span>{job.employmentType}</span>
                        {job.salary && <span>{job.salary}</span>}
                        {job.closingDate && <span>Closes {longDate(job.closingDate)}</span>}
                      </div>
                      <JobDetails job={job} />
                    </div>
                    {/* Apply in the CV form below; with that form archived, on the Jobs page; with both gone, by email. */}
                    {CRM_API && !cvShown && jobsLive ? (
                      <Link to={`/jobs?role=${job.slug}`} className={`${styles.btn} ${styles.btnPrimary}`}>{c.jobs.apply} <ArrowRightIcon /></Link>
                    ) : CRM_API && cvShown ? (
                      <a href="#submit-cv" onClick={(e) => { e.preventDefault(); apply(job.slug) }} className={`${styles.btn} ${styles.btnPrimary}`}>{c.jobs.apply} <ArrowRightIcon /></a>
                    ) : (
                      <a href={applyLink(job.title)} className={`${styles.btn} ${styles.btnPrimary}`}>{c.jobs.apply} <ArrowRightIcon /></a>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <Reveal className={styles.jobEmpty}>
                <span className={styles.jobEmptyIcon} aria-hidden="true">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3.5" y="7" width="17" height="12.5" rx="2.5" /><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3.5 12.5h17" />
                  </svg>
                </span>
                <div>
                  <h3>{c.jobs.emptyTitle}</h3>
                  <p>{c.jobs.emptyText}</p>
                  <div className={styles.jobEmptyActions}>
                    {cvShown && <a href="#submit-cv" className={`${styles.btn} ${styles.btnPrimary}`}>{c.jobs.emptyButton}</a>}
                    {c.jobs.emptyLink && c.jobs.emptyLinkHref && (
                      <Link to={c.jobs.emptyLinkHref} className={styles.workforceLink}>
                        {c.jobs.emptyLink} <ArrowRightIcon />
                      </Link>
                    )}
                  </div>
                </div>
              </Reveal>
            )}

            <Archivable page="careers" part="jobs.promises">
              <ul className={`${styles.checkList} ${styles.jobPromises}`}>
                {c.jobs.promises.map((p) => <li key={p}><CheckIcon size={16} /> {p}</li>)}
              </ul>
            </Archivable>
          </div>
        </section>
      </Archivable>

      {/* 2. CV form */}
      <Archivable page="careers" part="cv">
        <section id="submit-cv" className={`${styles.section} ${styles.sectionAlt}`}>
          <div className={`${styles.wrap} ${styles.contactGrid}`}>
            <Reveal className={styles.contactIntro}>
              <div className={styles.eyebrow}>{c.cv.eyebrow}</div>
              <h2>{c.cv.title}</h2>
              <p className={styles.contactLede}>{c.cv.text}</p>
              <div className={`${styles.contactPhoto} ${styles.phoneHide}`}>
                <Photo src={c.cv.photo.src} alt={c.cv.photo.alt} />
              </div>
            </Reveal>
            <div className={styles.contactFormCard}>
              <EnquiryForm kind="cv" jobs={live ?? []} jobSlug={jobSlug} onJobChange={setJobSlug} applyForm={careers?.form ?? null} />
            </div>
          </div>
        </section>
      </Archivable>

      {/* 3. How recruitment works */}
      <Archivable page="careers" part="process">
        <section id="how-it-works" className={styles.processBand}>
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
                {c.steps.map((step) => (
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

      {/* 4. Career fields */}
      <Archivable page="careers" part="fields">
        <section id="career-fields" className={styles.section}>
          <div className={styles.wrap}>
            <Reveal className={`${styles.secHead} ${styles.secHeadRow}`}>
              <div>
                <div className={styles.eyebrow}>{c.fields.eyebrow}</div>
                <h2>{c.fields.title}</h2>
              </div>
              <p>
                {c.fields.employmentLabel} {employmentTypes.join(', ').replace(/, ([^,]*)$/, ' and $1')}.
              </p>
            </Reveal>
            <div className={styles.fieldGrid}>
              {c.fieldCards.map((field, i) => (
                <Reveal key={field.title} delay={(i % 3) * 90} className={styles.fieldCard}>
                  <span className={styles.fieldIcon}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{FIELD_ICONS[field.title] ?? GENERAL_ICON}</svg>
                  </span>
                  <b>{field.title}</b>
                  <small>{field.roles}</small>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      </Archivable>
    </Layout>
  )
}

/** The full vacancy, folded under the card until someone opens it. Works without JavaScript. */
function JobDetails({ job }: { job: LiveJob }) {
  const lists: [string, string[] | undefined][] = [
    ['Key responsibilities', job.responsibilities], ['Minimum qualifications', job.qualifications], ['Skills', job.skills], ['Competencies', job.competencies], ['What we offer', job.benefits],
  ]
  if (!job.description && !lists.some(([, l]) => l?.length)) return null
  return (
    <details className={styles.jobDetails}>
      <summary>Read the full description</summary>
      {job.description && <JobText text={job.description} />}
      {lists.slice(0, 2).map(([title, items]) => items?.length ? (
        <div key={title}>
          <h4>{title}</h4>
          <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      ) : null)}
      {job.experience && (<div><h4>Experience</h4><p>{job.experience}</p></div>)}
      {lists.slice(2).map(([title, items]) => items?.length ? (
        <div key={title}>
          <h4>{title}</h4>
          <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      ) : null)}
      {(job.department || job.openings || job.reportingLine) && (
        <p className={styles.jobFacts}>{[job.department, job.reportingLine ? `Reports to ${job.reportingLine}` : '', job.openings && job.openings > 1 ? `${job.openings} positions` : ''].filter(Boolean).join(' · ')}</p>
      )}
    </details>
  )
}
