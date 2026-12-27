// Published vacancies, shown on the Jobs and Careers pages.
//
// With the portal connected, the build downloads the open vacancies (scripts/pull-content.mjs, into
// cms.json), so the pages are built with them and the sitemap and Google's job search list them. The
// pages ask the portal again when they open, for roles published or closed since the build.
//
// Without the portal, add vacancies to BUILT_IN by hand, once the hiring organisation has approved
// them for publication, and remove them after their closing date. With none, the pages show a
// "no vacancies" notice. Example:
// {
//   slug: 'payroll-officer-nairobi',
//   title: 'Payroll Officer',
//   field: 'Finance & Payroll',
//   location: 'Nairobi',
//   employmentType: 'Permanent',
//   datePosted: '2026-12-10',
//   closingDate: '2027-01-31',
//   summary: 'Run the monthly payroll for a 120-person manufacturer, from inputs to statutory returns.',
// },
import type { LiveJob } from '../lib/portal'
import { cms } from './cms'

export type Job = {
  slug: string
  title: string
  /** One of the career fields listed on the Careers page. */
  field: string
  location: string
  employmentType: string
  /** ISO date (YYYY-MM-DD) the vacancy was published. */
  datePosted: string
  /** ISO date (YYYY-MM-DD). */
  closingDate: string
  summary: string
}

const BUILT_IN: Job[] = []

/** True when the build has the portal's list (even an empty one), so the pages need not wait for it. */
export const jobsPulled = Array.isArray(cms.jobs)

// The day of the download, not the visitor's day: the browser must render the same list as the
// prerender (the live list replaces it a moment later anyway).
const pulledOn = (cms.pulledAt ?? '').slice(0, 10)
const isJob = (j: unknown): j is LiveJob => {
  const o = j as Partial<LiveJob> | null
  return !!o && typeof o === 'object' && typeof o.slug === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(o.slug) && typeof o.title === 'string' && !!o.title.trim()
}

export const jobs: LiveJob[] = jobsPulled
  ? (cms.jobs as unknown[]).filter(isJob).filter((j) => !j.closingDate || j.closingDate >= pulledOn)
  : BUILT_IN
