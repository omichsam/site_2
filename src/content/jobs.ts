// Published vacancies, shown first on the Careers page. Add a vacancy only once
// the hiring organisation has approved it for publication; remove it after
// its closing date. With no entries, the page shows a "no vacancies" notice.
//
// Example:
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

export const jobs: Job[] = []
