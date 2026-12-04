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
}

const SIGNATURE = 'Avenyra Global\nPeople. Potential. Progress.\nNairobi, Kenya'
const firstName = (name: string) => name.split(/\s+/)[0] || name

export const subjectFor = (ref: string, form?: string) =>
  form === 'cv' ? `Your CV with Avenyra Global (${ref})` : `Your enquiry to Avenyra Global (${ref})`

/** To the visitor, straight after they send the form. */
export function confirmation(e: EnquiryForMail) {
  if (e.form === 'cv') return {
    subject: `We've received your CV (${e.ref})`,
    text: [
      `Dear ${firstName(e.name)},`,
      `Thank you for sending your CV to Avenyra Global. It is now in our talent pool, and our recruitment team will contact you when a suitable role opens.`,
      `Your reference is ${e.ref}. To update your details or add anything, simply reply to this email.`,
      `What you sent us:\n${summary(e)}`,
      SIGNATURE,
    ].join('\n\n'),
  }
  return {
    subject: `We've received your enquiry (${e.ref})`,
    text: [
      `Dear ${firstName(e.name)},`,
      `Thank you for contacting Avenyra Global. We have received your enquiry and a member of our team will reply within one working day.`,
      `Your reference is ${e.ref}. If you want to add anything, simply reply to this email and it will reach the same team.`,
      `What you sent us:\n${summary(e)}`,
      SIGNATURE,
    ].join('\n\n'),
  }
}

/** To the team, for each new enquiry. Replying to it emails the visitor through the CRM. */
export function newEnquiryAlert(env: Env, e: EnquiryForMail) {
  if (e.form === 'cv') return {
    subject: `New CV ${e.ref}: ${e.name}${e.details?.['Career field'] ? `, ${e.details['Career field']}` : ''}`,
    text: [
      `A new CV has been submitted on the Careers page.`,
      summary(e),
      `Reply to this email to answer ${firstName(e.name)}: your reply is sent to them from Avenyra Global and saved in the CRM.`,
      `Open in the CRM (the CV file is there): ${env.CRM_URL}/#/${e.ref}`,
    ].join('\n\n'),
  }
  return {
    subject: `New enquiry ${e.ref}: ${e.name}${e.organisation ? `, ${e.organisation}` : ''}`,
    text: [
      `A new enquiry has arrived from the website.`,
      summary(e),
      `Reply to this email to answer ${firstName(e.name)}: your reply is sent to them from Avenyra Global and saved in the CRM.`,
      `Open in the CRM: ${env.CRM_URL}/#/${e.ref}`,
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
      `Reply to this email to answer them, or open the thread in the CRM: ${env.CRM_URL}/#/${ref}`,
    ].join('\n\n'),
  }
}

/** To the visitor: a reply written by the team. */
export function teamReply(ref: string, body: string, form?: string) {
  return { subject: `Re: ${subjectFor(ref, form)}`, text: `${body.trim()}\n\n${SIGNATURE}\n\nReference: ${ref}` }
}

export interface DigestRow { ref: string; form: string; name: string; organisation: string | null; status: Status; reason: string }

export function digest(env: Env, rows: DigestRow[]) {
  const lines = rows.map((r) => `- ${r.ref} · ${r.name}${r.organisation ? `, ${r.organisation}` : ''} · ${statusLabel(r.form, r.status)} · ${r.reason}\n  ${env.CRM_URL}/#/${r.ref}`)
  return {
    subject: `CRM: ${rows.length} ${rows.length === 1 ? 'submission needs' : 'submissions need'} attention`,
    text: [`Good morning. These website form submissions need attention today:`, lines.join('\n'), `Open the CRM: ${env.CRM_URL}`].join('\n\n'),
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

export function inviteEmail(env: Env, name: string, invitedBy: string, token: string) {
  return {
    subject: 'You have been invited to the Avenyra Portal',
    text: [
      `Hello ${firstName(name)},`,
      `${invitedBy} has given you access to the Avenyra Portal, where the team handles the website's Contact form enquiries and CVs.`,
      `Choose your password here (the link works once, for 7 days):\n${passwordLink(env, token)}`,
      `Then sign in at ${env.CRM_URL} with this email address.`,
      SIGNATURE,
    ].join('\n\n'),
  }
}

export function resetEmail(env: Env, name: string, token: string) {
  return {
    subject: 'Reset your Avenyra Portal password',
    text: [
      `Hello ${firstName(name)},`,
      `Someone asked to reset the password for your Avenyra Portal account. If it was you, choose a new password here (the link works once, for 30 minutes):\n${passwordLink(env, token)}`,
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
