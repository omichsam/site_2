// Wording of every email the CRM sends.
import { type Env, type Status, statusLabel } from './util'

export interface EnquiryForMail {
  ref: string
  form?: string
  details?: Record<string, string>
  cv?: { name: string } | null
  name: string
  email: string
  phone?: string | null
  organisation?: string | null
  enquiry_type?: string | null
  solution?: string | null
  roles?: string | null
  headcount?: string | null
  team_location?: string | null
  start_date?: string | null
  message: string
  /** The applicant's private link, for CVs. */
  statusLink?: string
}

import { fillIn, type Settings } from './settings'

const SIGNATURE = 'Avenyra Global\nNew Avenues. Shared Growth.\nNairobi, Kenya'
const firstName = (name: string) => name.split(/\s+/)[0] || name
const withSignature = (text: string, s: Settings) => (s.signature ? `${text.trim()}\n\n${s.signature}` : text.trim())

export const subjectFor = (s: Settings, ref: string, form?: string) =>
  form === 'cv' ? `Your CV with ${s.senderName} (${ref})` : `Your enquiry to ${s.senderName} (${ref})`

/** To the visitor, straight after they send the form. Wording from Settings. */
export function confirmation(s: Settings, e: EnquiryForMail) {
  // An application for a vacancy gets its own wording, naming the vacancy; a CV for the talent pool keeps the CV wording.
  const job = e.form === 'cv' ? e.details?.['Applying for'] : undefined
  const t = job ? s.confirmApply : e.form === 'cv' ? s.confirmCv : s.confirmContact
  const vars = { name: e.name, ref: e.ref, job: job ?? '' }
  return {
    subject: fillIn(t.subject, s, vars),
    text: withSignature(`${fillIn(t.body, s, vars)}${e.statusLink ? `\n\nFollow your application, send documents, choose interview times or withdraw here:\n${e.statusLink}\nKeep this link private: anyone with it can see your application.` : ''}\n\nWhat you sent us:\n${summary(e)}`, s),
  }
}

/** To the team, for each new submission. Replying to it emails the visitor through the portal. */
export function newEnquiryAlert(env: Env, s: Settings, e: EnquiryForMail) {
  const cv = e.form === 'cv'
  return {
    subject: cv
      ? `New CV ${e.ref}: ${e.name}${e.details?.['Career field'] ? `, ${e.details['Career field']}` : ''}`
      : `New enquiry ${e.ref}: ${e.name}${e.organisation ? `, ${e.organisation}` : ''}`,
    text: [
      cv ? 'A new CV has been submitted on the Careers page.' : 'A new enquiry has arrived from the website.',
      summary(e),
      `Reply to this email to answer ${firstName(e.name)}: your reply is sent to them from ${s.senderName} and saved in the portal.`,
      `Open in the portal${cv ? ' (the CV file is there)' : ''}: ${env.CRM_URL}/#/${e.ref}`,
    ].join('\n\n'),
  }
}

/** To the team, when the visitor writes back. */
export function replyAlert(env: Env, ref: string, name: string, body: string) {
  return {
    subject: `New reply on ${ref} from ${name}`,
    text: [
      `${name} replied to ${ref}:`,
      body,
      `Reply to this email to answer them, or open the thread in the portal: ${env.CRM_URL}/#/${ref}`,
    ].join('\n\n'),
  }
}

/** To the visitor: a reply written by the team, with the signature from Settings. */
export function teamReply(s: Settings, ref: string, body: string, form?: string) {
  return { subject: `Re: ${subjectFor(s, ref, form)}`, text: `${withSignature(body, s)}\n\nReference: ${ref}` }
}

export interface DigestRow { ref: string; form: string; name: string; organisation: string | null; status: Status; reason: string }

export function digest(env: Env, rows: DigestRow[]) {
  const lines = rows.map((r) => `- ${r.ref} · ${r.name}${r.organisation ? `, ${r.organisation}` : ''} · ${statusLabel(r.form, r.status)} · ${r.reason}\n  ${env.CRM_URL}/#/${r.ref}`)
  return {
    subject: `Portal: ${rows.length} ${rows.length === 1 ? 'submission needs' : 'submissions need'} attention`,
    text: [`Good morning. These website form submissions need attention today:`, lines.join('\n'), `Open the portal: ${env.CRM_URL}`].join('\n\n'),
  }
}

function summary(e: EnquiryForMail) {
  const rows: [string, string | null | undefined][] = [
    ['Reference', e.ref],
    ['Name', e.name],
    ['Email', e.email],
    ['Telephone', e.phone],
    ['Organisation', e.organisation],
    ['Enquiry type', e.enquiry_type],
    ['Solution of interest', e.solution],
    ['Roles needed', e.roles],
    ['Number of people', e.headcount],
    ['Team location', e.team_location],
    ['Intended start date', e.start_date],
    ...Object.entries(e.details ?? {}),
    ['CV file', e.cv?.name],
  ]
  const lines = rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n')
  return e.message ? `${lines}\n\nMessage:\n${e.message}` : lines
}

// ---------- Portal accounts ----------

/** Links use the # part of the address, which browsers never send to servers or logs. */
export const passwordLink = (env: Env, token: string) => `${env.CRM_URL}/#/set-password/${token}`

export function inviteEmail(env: Env, name: string, invitedBy: string, token: string, days = 7, note = '') {
  return {
    subject: 'You have been invited to the Avenyra Portal',
    text: [
      `Hello ${firstName(name)},`,
      `${invitedBy} has given you access to the Avenyra Portal, where the team handles the website's Contact form enquiries and CVs.`,
      `Choose your password here (the link works once, for ${days === 1 ? '1 day' : `${days} days`}):\n${passwordLink(env, token)}`,
      `Then sign in at ${env.CRM_URL} with this email address.`,
      ...(note ? [note] : []),
      SIGNATURE,
    ].join('\n\n'),
  }
}

export function resetEmail(env: Env, name: string, token: string, minutes = 30) {
  return {
    subject: 'Reset your Avenyra Portal password',
    text: [
      `Hello ${firstName(name)},`,
      `Someone asked to reset the password for your Avenyra Portal account. If it was you, choose a new password here (the link works once, for ${minutes % 60 === 0 ? `${minutes / 60} hour${minutes === 60 ? '' : 's'}` : `${minutes} minutes`}):\n${passwordLink(env, token)}`,
      `If you didn't ask for this, you can ignore this email. Your password stays the same.`,
      SIGNATURE,
    ].join('\n\n'),
  }
}

export function passwordChangedEmail(env: Env, name: string) {
  return {
    subject: 'Your Avenyra Portal password was changed',
    text: [
      `Hello ${firstName(name)},`,
      `The password for your Avenyra Portal account was just changed, and every device signed in to the account was signed out.`,
      `If this wasn't you, reset your password straight away at ${env.CRM_URL} (choose "Forgot password?") and tell your portal admin.`,
      SIGNATURE,
    ].join('\n\n'),
  }
}
