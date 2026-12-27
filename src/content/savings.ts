/**
 * Home page → Employer savings calculator. Editable in the portal under Website → Savings calculator.
 *
 * Every figure here is an INDICATIVE planning assumption, not a quote. The values below are the
 * built-in defaults; the portal's published version is laid over them before each build. All money
 * is in US dollars a year unless stated; the calculator converts to the visitor's currency with
 * each country's rate.
 */
import { fromCms } from './cms'

export interface Market {
  /** Country name, shown in the list. */
  label: string
  /** Group in the list: North America, Europe… */
  region: string
  /** Three-letter currency code (USD, GBP, EUR…). */
  currency: string
  /** Local currency per 1 US dollar. */
  perUsd: number
  /** Salaries for the same role, compared with the United States: 75 = 75% of the US salary. */
  salaryVsUsPercent: number
  /** Employer costs on top of salary (social security, pension, insurance, benefits), in percent. */
  onCostPercent: number
  /** Office space, equipment, software and recruiting per person a year, in US dollars. */
  overheadUsd: number
}

export interface Role {
  label: string
  /** Typical gross salary in the United States, per year, in US dollars. */
  usSalaryUsd: number
  /** Typical gross salary in Kenya, per month, in US dollars. */
  kenyaMonthlyUsd: number
}

export interface SavingsData {
  /** Show the calculator on the home page. */
  show: boolean
  text: {
    eyebrow: string
    title: string
    text: string
    disclaimer: string
    cta: string
    ctaLink: string
    qualityTitle: string
    quality: { title: string; text: string }[]
    /** The calculator's own labels. {market} is the country chosen. */
    figuresOpen: string
    figuresClosed: string
    marketLabel: string
    roleLabel: string
    teamLabel: string
    overheadLabel: string
    savingLabel: string
    noSaving: string
    homeBar: string
    kenyaBar: string
    perPersonHome: string
    perPersonKenya: string
    howTitle: string
    ratesNote: string
  }
  team: {
    /** Team size the calculator starts with. */
    start: number
    /** Largest team on the slider (the number box goes to 500). */
    sliderMax: number
  }
  kenya: {
    /** Employer statutory costs in Kenya on top of salary (NSSF, housing levy, NITA, insurance), in percent. */
    onCostPercent: number
    /** Equipment, internet and workspace per person a year, in US dollars. */
    overheadUsd: number
    /** Avenyra Global's recruitment, HR, payroll and management support, in percent of salary. */
    serviceFeePercent: number
  }
  markets: Market[]
  roles: Role[]
}

export const defaultSavings: SavingsData = {
  show: true,
  text: {
    eyebrow: 'Employer savings calculator',
    title: 'What could your team cost in Kenya?',
    text: 'Compare hiring in North America or Europe with building the same team in Kenya through Avenyra Global, with the quality checks that keep the work at the standard you expect.',
    disclaimer: 'An indicative estimate for planning, not a quote. Salaries and costs vary with experience, seniority and location. We confirm real figures for your roles in a tailored proposal.',
    cta: 'Get a tailored proposal',
    ctaLink: '/contact?enquiry=consultation&solution=remote-staffing-managed-workforce',
    qualityTitle: 'Lower cost, same standard of work',
    figuresOpen: 'Your figures',
    figuresClosed: 'Adjust your figures',
    marketLabel: 'Where would you otherwise hire?',
    roleLabel: 'Role',
    teamLabel: 'Team size',
    overheadLabel: 'Include office, equipment and recruiting costs',
    savingLabel: 'Estimated saving a year',
    noSaving: 'No saving on these figures',
    homeBar: 'Hiring in {market}',
    kenyaBar: 'Your team in Kenya, with Avenyra Global',
    perPersonHome: 'Per person a month, {market}',
    perPersonKenya: 'Per person a month, Kenya',
    howTitle: 'How we estimate this',
    ratesNote: 'Currencies are converted at approximate rates.',
    quality: [
      { title: 'Vetted before you meet them', text: 'Skills tests, interviews and reference checks by our recruiters. You only see a shortlist.' },
      { title: 'Managed locally', text: 'An Avenyra HR lead in Nairobi handles onboarding, attendance, leave and day-to-day people matters.' },
      { title: 'Measured performance', text: 'Agreed goals, regular check-ins and early action when anything slips.' },
      { title: 'Compliant employment', text: 'Contracts, payroll and statutory deductions handled under Kenyan law.' },
    ],
  },
  team: { start: 5, sliderMax: 50 },
  // PLACEHOLDER service fee: replace with the real pricing before launch (in the portal).
  kenya: { onCostPercent: 8, overheadUsd: 2400, serviceFeePercent: 15 },
  markets: [
    { label: 'United States', region: 'North America', currency: 'USD', perUsd: 1, salaryVsUsPercent: 100, onCostPercent: 25, overheadUsd: 12000 },
    { label: 'Canada', region: 'North America', currency: 'CAD', perUsd: 1.37, salaryVsUsPercent: 75, onCostPercent: 15, overheadUsd: 9000 },
    { label: 'United Kingdom', region: 'Europe', currency: 'GBP', perUsd: 0.79, salaryVsUsPercent: 70, onCostPercent: 18, overheadUsd: 9000 },
    { label: 'Germany', region: 'Europe', currency: 'EUR', perUsd: 0.92, salaryVsUsPercent: 75, onCostPercent: 21, overheadUsd: 9500 },
    { label: 'France', region: 'Europe', currency: 'EUR', perUsd: 0.92, salaryVsUsPercent: 62, onCostPercent: 42, overheadUsd: 9000 },
    { label: 'Netherlands', region: 'Europe', currency: 'EUR', perUsd: 0.92, salaryVsUsPercent: 75, onCostPercent: 25, overheadUsd: 9500 },
  ],
  roles: [
    { label: 'Customer support agent', usSalaryUsd: 45000, kenyaMonthlyUsd: 650 },
    { label: 'Virtual or executive assistant', usSalaryUsd: 52000, kenyaMonthlyUsd: 800 },
    { label: 'Accountant or bookkeeper', usSalaryUsd: 72000, kenyaMonthlyUsd: 1200 },
    { label: 'Sales development representative', usSalaryUsd: 65000, kenyaMonthlyUsd: 1100 },
    { label: 'Digital marketing specialist', usSalaryUsd: 70000, kenyaMonthlyUsd: 1100 },
    { label: 'HR or recruitment coordinator', usSalaryUsd: 62000, kenyaMonthlyUsd: 1000 },
    { label: 'Data analyst', usSalaryUsd: 90000, kenyaMonthlyUsd: 1600 },
    { label: 'Software developer', usSalaryUsd: 130000, kenyaMonthlyUsd: 2500 },
  ],
}

// The portal checks every figure before saving (crm/src/savings-rules.ts); this is a second guard,
// so a bad value can never break the home page: anything unusable falls back to the built-in value.
const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fallback)
const str = (v: unknown, fallback = '') => (typeof v === 'string' && v.trim() ? v.trim() : fallback)
const validCurrency = (c: string) => {
  if (!/^[A-Z]{3}$/.test(c)) return false
  try { new Intl.NumberFormat('en-GB', { style: 'currency', currency: c }); return true } catch { return false }
}

/** Wording that names a heading, button or field. Keep in step with SAVINGS_NAMED_TEXT in crm/src/savings-rules.ts. */
const SAVINGS_NAMED_TEXT = ['title', 'cta', 'ctaLink', 'qualityTitle', 'figuresOpen', 'figuresClosed', 'marketLabel', 'roleLabel', 'teamLabel', 'overheadLabel', 'savingLabel', 'howTitle'] as const

export function tidySavings(raw: SavingsData): SavingsData {
  const d = defaultSavings
  const markets = (Array.isArray(raw.markets) ? raw.markets : [])
    .filter((m) => m && typeof m === 'object' && str(m.label) && validCurrency(str(m.currency)) && num(m.perUsd, 0.000001, 1e6, 0) > 0)
    .map((m) => ({
      label: str(m.label), region: str(m.region, 'Other'), currency: str(m.currency), perUsd: m.perUsd,
      salaryVsUsPercent: num(m.salaryVsUsPercent, 1, 1000, 100), onCostPercent: num(m.onCostPercent, 0, 500, 0), overheadUsd: num(m.overheadUsd, 0, 1e7, 0),
    }))
  const roles = (Array.isArray(raw.roles) ? raw.roles : [])
    .filter((r) => r && typeof r === 'object' && str(r.label) && num(r.usSalaryUsd, 1, 1e8, 0) > 0 && num(r.kenyaMonthlyUsd, 1, 1e7, 0) > 0)
    .map((r) => ({ label: str(r.label), usSalaryUsd: r.usSalaryUsd, kenyaMonthlyUsd: r.kenyaMonthlyUsd }))
  const sliderMax = Math.round(num(raw.team?.sliderMax, 2, 500, d.team.sliderMax))
  // Headings, buttons and field labels name a control: empty, a button or field would have no name.
  const text = { ...d.text, ...(raw.text && typeof raw.text === 'object' ? raw.text : {}) }
  for (const k of SAVINGS_NAMED_TEXT) text[k] = str(text[k], d.text[k])
  return {
    ...raw,
    text,
    show: raw.show !== false,
    team: { sliderMax, start: Math.round(num(raw.team?.start, 1, 500, d.team.start)) },
    kenya: {
      onCostPercent: num(raw.kenya?.onCostPercent, 0, 500, d.kenya.onCostPercent),
      overheadUsd: num(raw.kenya?.overheadUsd, 0, 1e7, d.kenya.overheadUsd),
      serviceFeePercent: num(raw.kenya?.serviceFeePercent, 0, 500, d.kenya.serviceFeePercent),
    },
    markets: markets.length ? markets : d.markets,
    roles: roles.length ? roles : d.roles,
  }
}

export const savings: SavingsData = tidySavings(fromCms('savings', defaultSavings))
