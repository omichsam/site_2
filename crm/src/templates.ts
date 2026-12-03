// Wording of every email the CRM sends.
import { type Env, STATUS_LABEL, type Status } from './util'

export interface EnquiryForMail {
  ref: string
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

export const subjectFor = (ref: string) => `Your enquiry to Avenyra Global (${ref})`

/** To the visitor, straight after they send the form. */
export function confirmation(e: EnquiryForMail) {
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
export function teamReply(ref: string, body: string) {
  return { subject: `Re: ${subjectFor(ref)}`, text: `${body.trim()}\n\n${SIGNATURE}\n\nReference: ${ref}` }
}

export interface DigestRow { ref: string; name: string; organisation: string | null; status: Status; reason: string }

export function digest(env: Env, rows: DigestRow[]) {
  const lines = rows.map((r) => `- ${r.ref} · ${r.name}${r.organisation ? `, ${r.organisation}` : ''} · ${STATUS_LABEL[r.status]} · ${r.reason}\n  ${env.CRM_URL}/#/${r.ref}`)
  return {
    subject: `CRM: ${rows.length} ${rows.length === 1 ? 'enquiry needs' : 'enquiries need'} attention`,
    text: [`Good morning. These enquiries need attention today:`, lines.join('\n'), `Open the CRM: ${env.CRM_URL}`].join('\n\n'),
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
  ]
  return `${rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nMessage:\n${e.message}`
}
