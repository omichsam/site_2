// Website → Savings calculator (the home page's employer cost comparison).
//
// The figures are business assumptions, not layout, so anyone who may edit the website changes them,
// in either view. Every save is checked here, whoever makes it, so the home page never gets a
// figure it can't use (the website checks again when it is built: src/content/savings.ts).
// The words (the "text" part) follow the usual content rules for content editors.

type Json = unknown
const isObj = (v: Json): v is Record<string, Json> => !!v && typeof v === 'object' && !Array.isArray(v)

export const SAVINGS_LIMITS = {
  markets: 30,
  roles: 40,
  label: 60,
  region: 40,
}

/** A three-letter currency code that can be shown as money. */
export function validCurrency(c: unknown) {
  if (typeof c !== 'string' || !/^[A-Z]{3}$/.test(c)) return false
  try { new Intl.NumberFormat('en-GB', { style: 'currency', currency: c }); return true } catch { return false }
}

/** Wording that names a heading, button or field (the website falls back to its own wording too: src/content/savings.ts). */
const SAVINGS_TEXT_NAMES = {
  title: 'The heading', cta: 'The button text', ctaLink: 'The button link', qualityTitle: 'The quality heading',
  figuresOpen: 'The “your figures” label', figuresClosed: 'The “adjust your figures” label', marketLabel: 'The country field label',
  roleLabel: 'The role field label', teamLabel: 'The team size label', overheadLabel: 'The office costs label',
  savingLabel: 'The saving label', howTitle: 'The “how we estimate” heading',
} as const
const SAVINGS_NAMED_TEXT = Object.keys(SAVINGS_TEXT_NAMES) as (keyof typeof SAVINGS_TEXT_NAMES)[]

const fmt = (n: number) => n.toLocaleString('en-GB')

/** Why this calculator can't be saved, or null. */
export function savingsProblem(value: Json): string | null {
  if (!isObj(value)) return 'The calculator must be a set of fields.'
  const number = (v: Json, min: number, max: number, what: string) =>
    typeof v !== 'number' || !Number.isFinite(v) ? `${what}: enter a number.`
      : v < min || v > max ? `${what} must be between ${fmt(min)} and ${fmt(max)}.` : null
  const text = (v: Json, max: number, what: string) =>
    typeof v !== 'string' || !v.trim() ? `${what} can’t be empty.` : v.length > max ? `${what} is too long (at most ${max} characters).` : null

  if (typeof value.show !== 'boolean') return 'Choose whether the calculator shows on the home page.'
  if (!isObj(value.text)) return 'The calculator’s wording is missing.'
  // These name a heading, button or field: empty, it would have no name on the page (for screen readers too).
  for (const k of SAVINGS_NAMED_TEXT) {
    const v = value.text[k]
    if (v !== undefined && (typeof v !== 'string' || !v.trim())) return `${SAVINGS_TEXT_NAMES[k]} can’t be empty: it names a heading, button or field on the page.`
  }

  const team = value.team
  if (!isObj(team)) return 'The team size settings are missing.'
  const t = number(team.start, 1, 500, 'Starting team size') ?? number(team.sliderMax, 2, 500, 'Largest team on the slider')
  if (t) return t
  if (!Number.isInteger(team.start) || !Number.isInteger(team.sliderMax)) return 'Team sizes are whole numbers.'

  const k = value.kenya
  if (!isObj(k)) return 'The Kenya figures are missing.'
  const kp = number(k.onCostPercent, 0, 100, 'Kenya employer costs (%)')
    ?? number(k.overheadUsd, 0, 100_000, 'Kenya equipment and workspace (US$ a year)')
    ?? number(k.serviceFeePercent, 0, 200, 'Avenyra service fee (%)')
  if (kp) return kp

  const markets = value.markets
  if (!Array.isArray(markets) || !markets.length) return 'Add at least one country to compare with.'
  if (markets.length > SAVINGS_LIMITS.markets) return `At most ${SAVINGS_LIMITS.markets} countries.`
  const seenM = new Set<string>()
  for (const [i, m] of markets.entries()) {
    if (!isObj(m)) return `Country ${i + 1} is not filled in.`
    const name = typeof m.label === 'string' && m.label.trim() ? m.label.trim() : `Country ${i + 1}`
    const p = text(m.label, SAVINGS_LIMITS.label, `Country ${i + 1}: the name`)
      ?? text(m.region, SAVINGS_LIMITS.region, `${name}: the region`)
      ?? (validCurrency(m.currency) ? null : `${name}: the currency must be a three-letter code such as USD, GBP or EUR.`)
      ?? number(m.perUsd, 0.0001, 1_000_000, `${name}: the exchange rate (per US dollar)`)
      ?? number(m.salaryVsUsPercent, 5, 300, `${name}: salaries compared with the US (%)`)
      ?? number(m.onCostPercent, 0, 200, `${name}: employer costs (%)`)
      ?? number(m.overheadUsd, 0, 1_000_000, `${name}: office and recruiting (US$ a year)`)
    if (p) return p
    if (m.currency === 'USD' && m.perUsd !== 1) return `${name}: the currency is US dollars, so the rate per US dollar must be 1.`
    const key = name.toLowerCase()
    if (seenM.has(key)) return `${name} is in the list twice.`
    seenM.add(key)
  }

  const roles = value.roles
  if (!Array.isArray(roles) || !roles.length) return 'Add at least one role.'
  if (roles.length > SAVINGS_LIMITS.roles) return `At most ${SAVINGS_LIMITS.roles} roles.`
  const seenR = new Set<string>()
  for (const [i, r] of roles.entries()) {
    if (!isObj(r)) return `Role ${i + 1} is not filled in.`
    const name = typeof r.label === 'string' && r.label.trim() ? r.label.trim() : `Role ${i + 1}`
    const p = text(r.label, SAVINGS_LIMITS.label, `Role ${i + 1}: the name`)
      ?? number(r.usSalaryUsd, 1_000, 2_000_000, `${name}: the US salary (US$ a year)`)
      ?? number(r.kenyaMonthlyUsd, 50, 100_000, `${name}: the Kenya salary (US$ a month)`)
    if (p) return p
    const key = name.toLowerCase()
    if (seenR.has(key)) return `${name} is in the list twice.`
    seenR.add(key)
  }
  return null
}
