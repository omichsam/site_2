/**
 * Home page → Employer savings calculator.
 *
 * Every figure here is an INDICATIVE planning assumption, not a quote. Check them against
 * current market data and Avenyra Global's own pricing before relying on them, and update
 * them from time to time. All money is in US dollars a year unless stated; the calculator
 * converts to the visitor's currency with the rates below.
 */

export interface Market {
  key: string
  label: string
  region: 'North America' | 'Europe'
  currency: 'USD' | 'CAD' | 'GBP' | 'EUR'
  /** Local currency per 1 US dollar. */
  rate: number
  /** Salaries for the same role, compared with the United States. */
  salaryFactor: number
  /** Employer costs on top of salary: social security, pension, insurance, benefits. 0.25 = 25%. */
  onCost: number
  /** Office space, equipment, software and recruiting per person a year, in US dollars. */
  overhead: number
}

export interface Role {
  key: string
  label: string
  /** Typical gross salary in the United States, per year, in US dollars. */
  usSalary: number
  /** Typical gross salary in Kenya, per month, in US dollars. */
  kenyaMonthly: number
}

export const markets: Market[] = [
  { key: 'us', label: 'United States', region: 'North America', currency: 'USD', rate: 1, salaryFactor: 1, onCost: 0.25, overhead: 12000 },
  { key: 'ca', label: 'Canada', region: 'North America', currency: 'CAD', rate: 1.37, salaryFactor: 0.75, onCost: 0.15, overhead: 9000 },
  { key: 'uk', label: 'United Kingdom', region: 'Europe', currency: 'GBP', rate: 0.79, salaryFactor: 0.7, onCost: 0.18, overhead: 9000 },
  { key: 'de', label: 'Germany', region: 'Europe', currency: 'EUR', rate: 0.92, salaryFactor: 0.75, onCost: 0.21, overhead: 9500 },
  { key: 'fr', label: 'France', region: 'Europe', currency: 'EUR', rate: 0.92, salaryFactor: 0.62, onCost: 0.42, overhead: 9000 },
  { key: 'nl', label: 'Netherlands', region: 'Europe', currency: 'EUR', rate: 0.92, salaryFactor: 0.75, onCost: 0.25, overhead: 9500 },
]

export const roles: Role[] = [
  { key: 'support', label: 'Customer support agent', usSalary: 45000, kenyaMonthly: 650 },
  { key: 'assistant', label: 'Virtual or executive assistant', usSalary: 52000, kenyaMonthly: 800 },
  { key: 'accounts', label: 'Accountant or bookkeeper', usSalary: 72000, kenyaMonthly: 1200 },
  { key: 'sales', label: 'Sales development representative', usSalary: 65000, kenyaMonthly: 1100 },
  { key: 'marketing', label: 'Digital marketing specialist', usSalary: 70000, kenyaMonthly: 1100 },
  { key: 'hr', label: 'HR or recruitment coordinator', usSalary: 62000, kenyaMonthly: 1000 },
  { key: 'data', label: 'Data analyst', usSalary: 90000, kenyaMonthly: 1600 },
  { key: 'developer', label: 'Software developer', usSalary: 130000, kenyaMonthly: 2500 },
]

export const kenya = {
  /** Employer statutory costs in Kenya on top of salary (NSSF, housing levy, NITA, insurance). */
  onCost: 0.08,
  /** Equipment, internet and workspace per person a year, in US dollars. */
  overhead: 2400,
  /** Avenyra Global's recruitment, HR, payroll and management support, as a share of salary.
   *  PLACEHOLDER: replace with the real pricing before launch. */
  serviceFee: 0.15,
}

export const savingsCopy = {
  eyebrow: 'Employer savings calculator',
  title: 'What could your team cost in Kenya?',
  text: 'Compare hiring in North America or Europe with building the same team in Kenya through Avenyra Global, with the quality checks that keep the work at the standard you expect.',
  disclaimer: 'An indicative estimate for planning, not a quote. Salaries and costs vary with experience, seniority and location. We confirm real figures for your roles in a tailored proposal.',
  cta: 'Get a tailored proposal',
  ctaLink: '/contact?enquiry=consultation&solution=remote-staffing-managed-workforce',
  qualityTitle: 'Lower cost, same standard of work',
  quality: [
    { title: 'Vetted before you meet them', text: 'Skills tests, interviews and reference checks by our recruiters. You only see a shortlist.' },
    { title: 'Managed locally', text: 'An Avenyra HR lead in Nairobi handles onboarding, attendance, leave and day-to-day people matters.' },
    { title: 'Measured performance', text: 'Agreed goals, regular check-ins and early action when anything slips.' },
    { title: 'Compliant employment', text: 'Contracts, payroll and statutory deductions handled under Kenyan law.' },
  ],
}
