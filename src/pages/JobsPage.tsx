import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Link from '../components/SiteLink'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import Reveal from '../components/Reveal'
import PageHero from '../components/PageHero'
import { ArrowRightIcon, CheckIcon, PinIcon, TeamIcon } from '../components/icons'
import { CONTACT } from '../content/company'
import { jobs as builtInJobs, jobsPulled } from '../content/jobs'
import { CRM_API, externalApply, useLiveCareers, type LiveJob } from '../lib/portal'
import { longDate } from '../lib/format'
import { canonicalUrl, jobPosting } from '../lib/seo'
import { copy } from '../content/copy'
import { sectionShown } from '../content/archive'
import { linkLive } from '../content/live'
import JobText from '../components/JobText'

const c = copy.jobs

/** Whether the Careers page's application form can take this job's application (no account needed). */
const guestForm = () => !!CRM_API && sectionShown('careers', 'cv') && linkLive('/careers')

/** The job's application in the applicant portal: for people who already have an account and a saved CV. */
export const accountApplyHref = (job: LiveJob) => `${CRM_API}/account#apply=${encodeURIComponent(job.slug)}`

/**
 * Where Apply goes. Everyone gets the same short form, with no account needed first: the Careers page's
 * application form, opened for this job (/careers?job=…), which asks the job's own questions. The
 * employer's own page or email when they take applications themselves; the applicant portal when the
 * form is off the website; an email without the portal.
 */
export const applyHref = (job: LiveJob) => {
  const away = externalApply(job)
  if (away) return away
  if (guestForm()) {
    // Keep where the visit came from (a job board, a social post) for the recruitment reports.
    const from = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search)
    const source = from?.get('source') || from?.get('utm_source') || ''
    return `/careers?${new URLSearchParams({ job: job.slug, ...(source ? { source } : {}) })}#submit-cv`
  }
  return CRM_API
    ? accountApplyHref(job)
    : `mailto:${CONTACT.email}?subject=${encodeURIComponent(`Application: ${job.title}`)}&body=${encodeURIComponent('Please attach your CV (PDF or DOCX) before sending.')}`
}

// Jobs: every open vacancy, with search and a field filter. Opening one shows
// its full details on this page (/jobs?role=<slug>), so roles published in the
// portal after the last build still have a working, shareable link.
export default function JobsPage() {
  const careers = useLiveCareers()
  const jobs: LiveJob[] = careers?.jobs ?? builtInJobs
  // Built with the portal's list: show it at once (the live list replaces it when it arrives).
  const loading = !!CRM_API && careers === null && !jobsPulled
  const { search } = useLocation()
  const navigate = useNavigate()
  // Read ?role= after the first render, so the prerendered list hydrates cleanly.
  const [role, setRole] = useState('')
  useEffect(() => { setRole(new URLSearchParams(search).get('role') ?? '') }, [search])

  const open = (slug: string) => { navigate(`/jobs?role=${encodeURIComponent(slug)}`); window.scrollTo({ top: 0 }) }

  if (role) {
    const job = jobs.find((j) => j.slug === role)
    return (
      <Layout>
        {job ? <JobView job={job} /> : (
          <section className={styles.section}>
            <div className={`${styles.wrap} ${styles.legal}`}>
              <div className={styles.eyebrow}>Jobs</div>
              <h1>{loading ? 'Loading the role…' : 'This role is no longer open.'}</h1>
              {!loading && <p>It may have been filled or closed. Have a look at the roles open now, or join the talent pool.</p>}
              {!loading && (
                <div className={styles.jobEmptyActions}>
                  <Link to="/jobs" className={`${styles.btn} ${styles.btnPrimary}`}>See open roles</Link>
                  <Link to="/talent-pool" className={styles.workforceLink}>{c.poolButton} <ArrowRightIcon /></Link>
                </div>
              )}
            </div>
          </section>
        )}
      </Layout>
    )
  }

  return (
    <Layout>
      <PageHero
        crumbs={[{ label: 'Jobs' }]}
        eyebrow={c.hero.eyebrow}
        title={c.hero.title}
        lede={c.hero.lede}
        image={c.hero.image}
        imageAlt={c.hero.imageAlt}
        badge={{ icon: <TeamIcon />, title: c.hero.badgeTitle, detail: c.hero.badgeDetail }}
        hidePhotoOnPhone
      />
      <JobBoard jobs={jobs} loading={loading} onOpen={open} />
    </Layout>
  )
}

function JobBoard({ jobs, loading, onOpen }: { jobs: LiveJob[]; loading: boolean; onOpen: (slug: string) => void }) {
  const [query, setQuery] = useState('')
  const [field, setField] = useState('')
  const fields = useMemo(() => [...new Set(jobs.map((j) => j.field).filter(Boolean))].sort(), [jobs])
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = jobs.filter((j) => (!field || j.field === field)
    && words.every((w) => [j.title, j.field, j.location, j.summary, j.employmentType, j.workMode ?? ''].join(' ').toLowerCase().includes(w)))

  return (
    <section className={styles.section}>
      <div className={styles.wrap}>
        {jobs.length > 0 && (
          <div className={styles.jobsTools}>
            <label className={styles.jobsSearch}>
              <span className={styles.visuallyHidden}>{c.searchLabel}</span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={c.searchPlaceholder} />
            </label>
            {fields.length > 1 && (
              <div className={styles.jobsChips} role="group" aria-label="Filter by field">
                {['', ...fields].map((f) => (
                  <button key={f || 'all'} type="button" aria-pressed={field === f} onClick={() => setField(f)}>{f || c.allFields}</button>
                ))}
              </div>
            )}
          </div>
        )}

        {jobs.length > 0 && (
          <p className={styles.jobsCount} aria-live="polite">
            {shown.length} {shown.length === 1 ? 'role' : 'roles'}{field || words.length ? ' match' : ' open'}
          </p>
        )}

        {shown.length > 0 ? (
          <div className={styles.jobsGrid}>
            {shown.map((job, i) => (
              <Reveal key={job.slug} delay={(i % 3) * 70} className={styles.jobsCard}>
                <a href={`/jobs?role=${encodeURIComponent(job.slug)}`} onClick={(e) => { e.preventDefault(); onOpen(job.slug) }}>
                  <span className={styles.jobField}>{job.field}</span>
                  <h2>{job.title}</h2>
                  <p>{job.summary}</p>
                  <span className={styles.jobMeta}>
                    <span><PinIcon size={14} /> {job.location}</span>
                    <span>{job.employmentType}</span>
                    {job.workMode && <span>{job.workMode}</span>}
                  </span>
                  <span className={styles.jobsCardFoot}>
                    <small>{job.closingDate ? `Closes ${longDate(job.closingDate)}` : 'Open until filled'}</small>
                    <b>View role <ArrowRightIcon size={14} /></b>
                  </span>
                </a>
              </Reveal>
            ))}
          </div>
        ) : (
          <div className={styles.jobEmpty}>
            <div>
              <h2>{loading ? 'Loading roles…' : jobs.length ? c.noMatch : c.emptyTitle}</h2>
              {!loading && !jobs.length && <p>{c.emptyText}</p>}
            </div>
          </div>
        )}

        <PoolBand />
      </div>
    </section>
  )
}

function PoolBand() {
  return (
    <Reveal className={styles.poolBand}>
      <div>
        <h2>{c.poolTitle}</h2>
        <p>{c.poolText}</p>
      </div>
      <Link to="/talent-pool" className={`${styles.btn} ${styles.btnPrimary}`}>{c.poolButton} <ArrowRightIcon /></Link>
    </Reveal>
  )
}

/** One role in full: details on the left, a sticky Apply card on the right (below the title on phones). */
function JobView({ job }: { job: LiveJob }) {
  // The role's own address and summary while it is open, so a crawler that runs the page sees this
  // role (its address is in the sitemap) rather than the list; the list's are put back on leaving.
  useEffect(() => {
    const title = document.title
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    const description = document.head.querySelector<HTMLMetaElement>('meta[name="description"]')
    const was = { href: canonical?.href, text: description?.content }
    document.title = `${job.title} | Jobs | Avenyra Global`
    if (canonical) canonical.href = canonicalUrl(`/jobs?role=${encodeURIComponent(job.slug)}`)
    if (description && job.summary) description.content = job.summary
    const posting = document.createElement('script')
    posting.type = 'application/ld+json'
    posting.textContent = JSON.stringify(jobPosting(job))
    document.head.append(posting)
    return () => {
      posting.remove()
      document.title = title
      if (canonical && was.href) canonical.href = was.href
      if (description && was.text !== undefined) description.content = was.text
    }
  }, [job])
  const lists: [string, string[] | undefined][] = [
    ['Key responsibilities', job.responsibilities], ['Minimum qualifications', job.qualifications],
    ['Skills', job.skills], ['Competencies', job.competencies], ['What we offer', job.benefits],
  ]
  const facts: [string, string | null | undefined][] = [
    ['Location', job.location], ['Work mode', job.workMode], ['Employment type', job.employmentType], ['Field', job.field],
    ['Department', job.department], ['Salary', job.salary], ['Reports to', job.reportingLine],
    ['Positions', job.openings && job.openings > 1 ? String(job.openings) : null],
    ['Posted', job.datePosted ? longDate(job.datePosted) : null], ['Closes', job.closingDate ? longDate(job.closingDate) : 'Open until filled'],
  ]
  const share = () => {
    const url = window.location.href
    if (navigator.share) navigator.share({ title: job.title, url }).catch(() => {})
    else navigator.clipboard?.writeText(url).then(() => alert('Link copied.')).catch(() => {})
  }

  return (
    <section className={`${styles.section} ${styles.jobView}`}>
      <div className={styles.wrap}>
        <nav className={styles.jobViewBack} aria-label="Breadcrumb">
          <Link to="/">Home</Link><span aria-hidden="true">/</span><Link keep to="/jobs">Jobs</Link><span aria-hidden="true">/</span><span aria-current="page">{job.title}</span>
        </nav>
        <div className={styles.jobViewGrid}>
          <article className={styles.jobViewMain}>
            <span className={styles.jobField}>{job.field}</span>
            <h1>{job.title}</h1>
            <p className={styles.jobViewLede}>{job.summary}</p>
            <div className={styles.jobMeta}>
              <span><PinIcon size={14} /> {job.location}</span>
              <span>{job.employmentType}</span>
              {job.workMode && <span>{job.workMode}</span>}
              {job.salary && <span>{job.salary}</span>}
            </div>

            {job.description && (
              <div className={styles.jobViewBlock}>
                <h2>About the role</h2>
                <JobText text={job.description} />
              </div>
            )}
            {lists.slice(0, 2).map(([title, items]) => items?.length ? (
              <div key={title} className={styles.jobViewBlock}>
                <h2>{title}</h2>
                <ul className={styles.jobViewList}>{items.map((x) => <li key={x}><CheckIcon size={14} /> {x}</li>)}</ul>
              </div>
            ) : null)}
            {job.experience && <div className={styles.jobViewBlock}><h2>Experience</h2><p>{job.experience}</p></div>}
            {lists.slice(2).map(([title, items]) => items?.length ? (
              <div key={title} className={styles.jobViewBlock}>
                <h2>{title}</h2>
                <ul className={styles.jobViewList}>{items.map((x) => <li key={x}><CheckIcon size={14} /> {x}</li>)}</ul>
              </div>
            ) : null)}
          </article>

          <aside className={styles.jobViewSide}>
            <div className={styles.jobApplyCard}>
              <a href={applyHref(job)} className={`${styles.btn} ${styles.btnPrimary}`} rel="noopener" target={job.apply?.method === 'link' ? '_blank' : undefined}>{c.apply} <ArrowRightIcon /></a>
              <p className={styles.jobApplyNote}>{job.apply?.method === 'link' ? 'You apply on the employer’s own website.' : job.apply?.method === 'email' || !CRM_API ? 'Your email app opens. Attach your CV before sending.' : guestForm() ? c.applyNoteGuest : c.applyNote}</p>
              {/* People with an account can still send their saved profile and CV in a few clicks. */}
              {!job.apply?.method || job.apply.method === 'portal' ? (CRM_API && guestForm() && <a href={accountApplyHref(job)} className={styles.jobApplyNote} rel="noopener">{c.applyWithAccount}</a>) : null}
              <dl className={styles.jobFactsList}>
                {facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
              <button type="button" className={styles.jobShare} onClick={share}>Share this role</button>
            </div>
            <Link to="/talent-pool" className={styles.jobPoolLink}>
              <b>{c.poolTitle}</b>
              <span>{c.poolButton} <ArrowRightIcon size={14} /></span>
            </Link>
          </aside>
        </div>
      </div>
      {/* Phones: Apply stays in reach at the bottom of the screen. */}
      <div className={styles.jobApplyBar}>
        <a href={applyHref(job)} className={`${styles.btn} ${styles.btnPrimary}`} rel="noopener" target={job.apply?.method === 'link' ? '_blank' : undefined}>{c.apply} <ArrowRightIcon /></a>
      </div>
    </section>
  )
}
