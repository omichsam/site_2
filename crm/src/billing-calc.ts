// Billing sums with no I/O, kept apart so they can be tested on their own (tests/calc.test.mjs).
// No imports here except types: Node runs this file directly in the tests.
import type { BillingTerms } from './payments'

/** Today (or another day) in Nairobi, as YYYY-MM-DD. */
export const isoDay = (offsetDays = 0) => new Date(Date.now() + 3 * 3600000 + offsetDays * 86400000).toISOString().slice(0, 10)
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000)

/**
 * When a plan is paid for: where the new period starts, and extra days carried over.
 * - Same plan, still running: the months go on after its end date.
 * - Another plan while the current one still has time left: that time is not lost. Its value (days left
 *   × the old monthly price) becomes days of the new plan (÷ the new monthly price), on top of the months bought.
 */
export function carryOver(t: Pick<BillingTerms, 'planPrices'>, co: { plan: string | null; plan_until: string | null } | null, newPlan: string, today = isoDay()) {
  if (!co?.plan_until || co.plan_until <= today) return { from: today, days: 0 }
  if (co.plan === newPlan) return { from: co.plan_until, days: 0 }
  const left = daysBetween(today, co.plan_until)
  const oldP = t.planPrices[co.plan ?? ''] || 0, newP = t.planPrices[newPlan] || 0
  return { from: today, days: oldP > 0 && newP > 0 ? Math.floor((left * oldP) / newP) : 0 }
}

/** A suggested placement fee: from the offer's salary, else the vacancy's salary range; never under the minimum. */
export function placementFee(t: Pick<BillingTerms, 'placementFee' | 'placementMin'>, x: { salary: number | null; period: string | null; job_min?: number | null; job_max?: number | null; job_period?: string | null }) {
  const yearlyOf = (n: number, period: string | null | undefined) => (/^(year|annual|yearly|annum)/i.test(period || '') ? n : /^(week)/i.test(period || '') ? n * 52 : /^(day)/i.test(period || '') ? n * 260 : /^(hour)/i.test(period || '') ? n * 2080 : n * 12)
  let basis: 'offer' | 'vacancy' | 'fixed' | 'none' = 'none'
  let fee = 0
  if (t.placementFee.kind === 'fixed') { fee = t.placementFee.value; basis = 'fixed' }
  else {
    const jobMid = x.job_min && x.job_max ? (x.job_min + x.job_max) / 2 : x.job_min || x.job_max || 0
    const yearly = x.salary ? yearlyOf(x.salary, x.period) : jobMid ? yearlyOf(jobMid, x.job_period) : 0
    if (yearly) { fee = Math.round((yearly * t.placementFee.value) / 100); basis = x.salary ? 'offer' : 'vacancy' }
  }
  if (t.placementMin && fee < t.placementMin) { fee = t.placementMin; if (basis === 'none') basis = 'fixed' }
  return { fee, basis }
}

/** Days until an invoice is due (negative once overdue), and whether a reminder goes out today:
 *  3 days before, on the day, then 7, 14 and 30 days after, and every 30 days from then. */
export function reminderDue(dueOn: string, today = isoDay()) {
  const days = daysBetween(today, dueOn), after = -days
  return { days, send: days === 3 || days === 0 || after === 7 || after === 14 || (after >= 30 && after % 30 === 0) }
}
