// Settings that admins change on the portal's Settings page. Stored in D1 as
// JSON; anything not saved yet falls back to the defaults below (which come
// from wrangler.toml where they exist). API keys stay as Wrangler secrets.
import { type Env, clean, isEmail, list, parseAddress, STATUSES, type Status } from './util'

export interface Template { name: string; body: string }
/** "When a <form> submission's <match> is <value>, give it to <owner>." */
export interface AssignRule { form: 'enquiry' | 'cv'; match: 'any' | 'type' | 'service' | 'career'; value: string; owner: string }
export interface Assignment {
  enabled: boolean
  rules: AssignRule[]
  /** When no rule matches, take turns between these people (empty: leave unassigned). */
  rotate: string[]
  /** Email the new owner as well as the alert list. */
  notifyOwner: boolean
}
/** Inbox automation (Settings → Inbox & forms → Follow-ups & reminders) and quick replies (Emails & templates → Reply templates). */
export interface InboxAuto {
  /** After a reply is sent, set a follow-up this many days later if none is set. 0: off. */
  followUpDays: number
  /** Every morning, tell owners in the portal about replies past the reply target and follow-ups due. */
  overdueAlerts: boolean
  /** Short replies offered as one-click chips above the reply box. */
  quickReplies: string[]
  /** Seconds to change your mind after pressing Send (0: send at once). */
  undoSeconds: number
  /** Add an invisible image to emails to see when they are opened. Many mail programs block it. */
  trackOpens: boolean
  /** Largest attachment, in MB, and the most for one email. */
  attachMaxMb: number
}
export const INBOX_DEFAULTS: InboxAuto = {
  followUpDays: 0,
  overdueAlerts: true,
  undoSeconds: 10,
  trackOpens: false,
  attachMaxMb: 10,
  quickReplies: [
    'Thank you for your message. We are looking into it and will come back to you shortly.',
    'Could you tell us a little more about what you need, and a good time to call you?',
    'Thank you. We have passed this to the right person, who will contact you directly.',
  ],
}
export type { Schedule as ReportSchedule } from './scheduling'
import { readSchedule, type Schedule as ReportSchedule } from './scheduling'

export interface Settings {
  senderName: string
  senderEmail: string
  /** Everyone who gets alerts and the daily digest. */
  teamEmails: string[]
  /** Optional: who gets Contact form alerts instead of the team list. */
  contactEmails: string[]
  /** Optional: who gets CV alerts instead of the team list. */
  cvEmails: string[]
  digest: boolean
  /** Shown to senders, e.g. "within one working day". */
  replyPromise: string
  /** Reply-time target used on the Overview. */
  replyTargetHours: number
  signature: string
  confirmContact: { subject: string; body: string }
  confirmCv: { subject: string; body: string }
  /** Sent instead of confirmCv when the CV is an application for a vacancy. */
  confirmApply: { subject: string; body: string }
  templates: { enquiry: Template[]; cv: Template[] }
  assignment: Assignment
  /** Delete finished submissions (won, lost, closed) this many months after their last activity. 0 keeps them. */
  retentionMonths: number
  /** Delete CV files this many months after they were sent. 0 keeps them. */
  cvMonths: number
  /** Delete activity log entries this many months old. 0 keeps them; never less than 12. */
  auditMonths: number
  /** Analytics reports emailed every day, week (Mondays) or month (the 1st). */
  reports: ReportSchedule
  inbox: InboxAuto
  security: Security
  general: General
  intake: Intake
  userDefaults: UserDefaults
  api: ApiSettings
  recruitment: Recruitment
  setup: SetupState
  /** Applicant and client portals: whether one email can hold both a job seeker and an employer profile (admins switch it in Settings → Demo accounts). */
  portalAccess: { dualProfiles: boolean }
  /** Which pages the employer portal and job seeker accounts show, and what they're called (Admin → Portals → Portal pages). */
  portalPages: { client: PortalPageSet; applicant: PortalPageSet }
  /** What employers may use in their portal (Settings → Portals → AI & messaging). Read it with employerPolicy(). */
  employerPortal: Partial<EmployerPortal>
  /** What each employer subscription includes (Admin → Employer plans). The first plan is the free one companies fall back to. */
  employerPlans: EmployerPlan[]
  /** Who may change each Settings group: admins only, people who manage settings (the default), or the whole team. */
  settingsAccess: Partial<Record<AccessGroup, AccessLevel>>
}

// ---------- recruitment ----------
/** A step candidates move through. status is the coarse state reports and the inbox use. */
export interface Stage { key: string; label: string; status: Status }
export type FieldRule = 'required' | 'optional' | 'hidden'
/** Which standard questions the application form asks. The name, email and consent are always asked. */
export interface FormFields { phone: FieldRule; location: FieldRule; qualification: FieldRule; experience: FieldRule; linkedin: FieldRule; salary: FieldRule; notice: FieldRule; coverLetter: FieldRule; cv: 'required' | 'optional' }
export const QUESTION_TYPES = ['text', 'long', 'choice', 'multi', 'dropdown', 'yesno', 'number', 'date', 'file', 'rating'] as const
export type QuestionType = (typeof QUESTION_TYPES)[number]
/** Types with a fixed list of answers: they can have a preferred answer and be the condition of a follow-up. */
export const PICK_TYPES: QuestionType[] = ['choice', 'dropdown', 'yesno']
/**
 * An application question. choice: pick one (buttons); dropdown: pick one (list); multi: pick several;
 * rating: 1 to 5; file: a document such as a certificate. showIf: only asked when an earlier answer matches.
 */
export interface Question {
  id: string; label: string; type: QuestionType; options: string[]; required: boolean; preferred: string
  /** A knock-out question: a different answer flags the application as "did not meet" (nobody is rejected automatically). */
  knockout?: boolean
  help?: string; showIf?: { q: string; equals: string } | null; source?: 'ai' | 'library' | 'manual'
}
export const MAX_QUESTIONS = 20
export interface Recruitment {
  stages: Stage[]
  employmentTypes: string[]
  workModes: string[]
  departments: string[]
  locations: string[]
  /** Vacancies from people without "Approve and publish vacancies" wait for approval. */
  requireApproval: boolean
  formFields: FormFields
  /** Asked on every application unless a job has its own questions. */
  defaultQuestions: Question[]
  /** What applicants are scored on, unless a vacancy sets its own. */
  criteria: string[]
  /** The writing assistant in the vacancy builder (needs an AI key, or uses the built-in role library). */
  aiAssist: boolean
  /** How applications are screened, unless a vacancy sets its own: must-have requirements and rated criteria. */
  screening: ScreenCriterion[]
  /** Interview rounds, in order. */
  rounds: { key: string; label: string }[]
  /** Where applications come from (the website adds "Company website"). */
  sources: string[]
  /** Documents usually asked of candidates, offered when writing a vacancy. */
  documents: string[]
  /** What a new employee goes through after accepting an offer. */
  onboarding: string[]
  /** Offers need approval before they are sent (by someone who can approve vacancies). */
  offerApproval: boolean
  /** The usual salary currency. */
  currency: string
  /** Candidate emails: interview invitation, shortlisted, not successful, the offer. */
  emails: { invite: string; shortlist: string; regret: string; offer: string }
  /** The offer letter, with fill-ins such as {name}, {position}, {salary}, {start_date}. */
  offerLetter: string
  /** An email offered when an application moves to a stage (the team confirms or edits it first). Keyed by stage. */
  /** more: other versions of the email, chosen when moving an application. */
  stageEmails: Record<string, { on: boolean; text: string; more?: { name: string; text: string }[] }>
  /** The email inviting candidates to choose an interview time. */
  slotEmail: string
  /** Applicants get a private link to follow their application, send documents, book interviews, answer the offer and withdraw. */
  applicantLink: boolean
  /** Months a candidate's data is kept after their last application ends. 0: until deleted by hand. */
  candidateMonths: number
  /** Months for candidates who agreed to stay in the talent pool. */
  poolMonths: number
  /** Read each new CV with the AI assistant to fill in the candidate's profile. */
  cvReading: 'auto' | 'manual'
  /** Screen without names, contact details or personal answers, to reduce bias. */
  blindScreening: boolean
  /** When job applications are deleted: by hand, and automatically some months after the decision. */
  deleteRules: DeleteRules
}
export interface DeleteRules {
  /** People with “Delete applications” may delete a finished application by hand. */
  manual: boolean
  /** Months after an application was marked not successful before it is deleted. 0: never automatically. */
  unsuccessfulMonths: number
  /** The same for withdrawn applications. */
  withdrawnMonths: number
  /** Nothing is deleted while its vacancy is still open, so the whole process stays on record until the vacancy closes. */
  waitForClose: boolean
}
export interface ScreenCriterion { label: string; kind: 'must' | 'rating' }
export const FORM_FIELD_KEYS = ['phone', 'location', 'qualification', 'experience', 'linkedin', 'salary', 'notice', 'coverLetter'] as const
export const RECRUITMENT_DEFAULTS: Recruitment = {
  stages: [
    { key: 'applied', label: 'Applied', status: 'new' },
    { key: 'screening', label: 'Screening', status: 'contacted' },
    { key: 'shortlisted', label: 'Shortlisted', status: 'in_progress' },
    { key: 'interview', label: 'Interview', status: 'in_progress' },
    { key: 'assessment', label: 'Assessment', status: 'in_progress' },
    { key: 'offer', label: 'Offer', status: 'in_progress' },
    { key: 'hired', label: 'Hired', status: 'won' },
    { key: 'rejected', label: 'Not successful', status: 'lost' },
    { key: 'withdrawn', label: 'Withdrawn', status: 'closed' },
  ],
  employmentTypes: ['Permanent', 'Contract', 'Temporary', 'Internship', 'Part-time'],
  workModes: ['On-site', 'Hybrid', 'Remote'],
  departments: [],
  locations: ['Nairobi, Kenya'],
  requireApproval: true,
  formFields: { phone: 'required', location: 'optional', qualification: 'optional', experience: 'optional', linkedin: 'optional', salary: 'hidden', notice: 'hidden', coverLetter: 'optional', cv: 'required' },
  defaultQuestions: [],
  criteria: ['Qualifications', 'Relevant experience', 'Technical skills', 'Communication', 'Interview performance'],
  aiAssist: true,
  screening: [
    { label: 'Meets the minimum education', kind: 'must' },
    { label: 'Relevant work experience', kind: 'rating' },
    { label: 'Technical skills', kind: 'rating' },
    { label: 'Certifications', kind: 'rating' },
    { label: 'Communication (CV and answers)', kind: 'rating' },
  ],
  rounds: [
    { key: 'screening_call', label: 'Initial screening interview' },
    { key: 'technical', label: 'Technical interview' },
    { key: 'panel', label: 'Panel interview' },
    { key: 'final', label: 'Final interview' },
    { key: 'assessment', label: 'Assessment or test' },
  ],
  sources: ['Company website', 'Referral', 'LinkedIn', 'Job board', 'Walk-in', 'Recruitment agency', 'Internal', 'Other'],
  documents: ['National ID or passport', 'Academic certificates', 'Professional certificates', 'KRA PIN certificate', 'Certificate of good conduct'],
  onboarding: ['Signed offer letter received', 'ID and KRA PIN copies', 'NSSF and SHA numbers', 'Bank details', 'Employment contract signed', 'Work equipment and accounts ready', 'Induction scheduled'],
  offerApproval: true,
  currency: 'KES',
  emails: {
    invite: 'Dear {first_name},\n\nThank you for your application for {job}. We are pleased to invite you to a {round} on {date} at {time}.\n\n{place}\n\nPlease reply to confirm that this suits you, or suggest another time.\n\nKind regards,\n{my_name}\n{company}',
    shortlist: 'Dear {first_name},\n\nThank you for applying for {job}. We are pleased to let you know that you have been shortlisted. We will contact you shortly about the next step.\n\nKind regards,\n{my_name}\n{company}',
    regret: 'Dear {first_name},\n\nThank you for your interest in the {job} position and for the time you put into your application.\n\nAfter careful consideration, we have decided not to take your application further on this occasion. We will keep your details and may contact you about future opportunities.\n\nWe wish you every success.\n\nKind regards,\n{my_name}\n{company}',
    offer: 'Dear {first_name},\n\nWe are delighted to offer you the position of {position}. Your offer letter is below.\n\nPlease reply to accept the offer by {expiry_date}, or let us know if you have any questions.\n\nKind regards,\n{my_name}\n{company}',
  },
  stageEmails: {
    screening: { on: false, text: 'Dear {first_name},\n\nThank you for applying for {job}. Your application is now being reviewed by our recruitment team. We will be in touch about the next step.\n\nYou can follow your application here: {status_link}\n\nKind regards,\n{my_name}\n{company}' },
    shortlisted: { on: true, text: 'Dear {first_name},\n\nThank you for applying for {job}. We are pleased to let you know that you have been shortlisted. We will contact you shortly about the next step.\n\nYou can follow your application here: {status_link}\n\nKind regards,\n{my_name}\n{company}' },
    rejected: { on: true, text: 'Dear {first_name},\n\nThank you for your interest in the {job} position and for the time you put into your application.\n\nAfter careful consideration, we have decided not to take your application further on this occasion. We wish you every success.\n\nKind regards,\n{my_name}\n{company}' },
    withdrawn: { on: false, text: 'Dear {first_name},\n\nThis is to confirm that your application for {job} has been withdrawn. Thank you for your interest in {company}.\n\nKind regards,\n{my_name}\n{company}' },
  },
  slotEmail: 'Dear {first_name},\n\nThank you for applying for {job}. We would like to invite you to a {round}.\n\nPlease choose a time that suits you here: {status_link}\n\nTimes are given first come, first served. If none of them suits you, simply reply to this email.\n\nKind regards,\n{my_name}\n{company}',
  applicantLink: true,
  candidateMonths: 12,
  poolMonths: 24,
  cvReading: 'auto',
  blindScreening: false,
  deleteRules: { manual: true, unsuccessfulMonths: 0, withdrawnMonths: 0, waitForClose: true },
  offerLetter: '{date}\n\nDear {name},\n\nOffer of employment: {position}\n\nFollowing your recent interviews, we are pleased to offer you the position of {position} in the {department} department at {company}.\n\nYour starting salary will be {salary}, and your expected start date is {start_date}. This offer is subject to satisfactory references and verification of your documents.\n\nPlease confirm your acceptance by {expiry_date}.\n\nWe look forward to welcoming you to the team.\n\nYours sincerely,\n\n{my_name}\n{company}',
}
/** Settings → the setup checklist: steps marked done by hand, and whether it was put away. */
export interface SetupState { dismissed: boolean; done: string[] }

/** Settings → General. */
export interface General {
  /** Shown in the portal's menu, page titles and emails about the portal. */
  portalName: string
  /** Layout for people who haven't chosen their own (My account → Preferences). */
  defaultDensity: 'compact' | 'comfortable'
  /** Open menu groups by default, only the one you are in, or none. */
  navGroups: 'open' | 'current' | 'closed'
  /** Rows per page in long lists. */
  pageSize: number
  /** How the side menu looks and behaves, and what it holds (Settings → General → Navigation menu). */
  nav?: NavConfig
}
/** Changes to one menu item or group. Anything left out keeps the built-in value. */
export interface NavEntry { label?: string; hidden?: boolean; group?: string }
export interface NavConfig {
  /** Classic highlight, pills, accent bar, or a floating card. */
  design: 'classic' | 'pills' | 'bar' | 'float'
  style: 'light' | 'tint' | 'brand'
  width: 'narrow' | 'normal' | 'wide'
  icons: boolean
  counts: boolean
  heads: boolean
  /** People can fold groups open and shut. */
  foldable: boolean
  /** Start with the icon-only menu on laptops and desktops (people can still widen it). */
  startMini: boolean
  /** Show the "Coming next" link at the foot of the menu. */
  roadmap: boolean
  items: Record<string, NavEntry>
  groups: Record<string, NavEntry>
  /** Item and group keys in the order chosen; keys not listed keep their built-in place. */
  order: string[]
  groupOrder: string[]
  /** Up to four sections for the bar at the bottom of a phone screen. */
  phone: string[]
  /** Set when the open-groups choice changes: every device forgets its own open and closed groups once. */
  groupsReset?: string
}
export const NAV_DEFAULTS: NavConfig = { design: 'classic', style: 'light', width: 'normal', icons: true, counts: true, heads: true, foldable: true, startMini: false, roadmap: true, items: {}, groups: {}, order: [], groupOrder: [], phone: [] }

const NAV_KEY = /^[a-z0-9-]{1,40}$/
function cleanNav(raw: unknown): NavConfig {
  const x = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const pick = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d)
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
  const keys = (v: unknown, max: number) => [...new Set((Array.isArray(v) ? v : []).map(String).filter((k) => NAV_KEY.test(k)))].slice(0, max)
  const entries = (v: unknown) => {
    const out: Record<string, NavEntry> = {}
    const src = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
    for (const [k, e] of Object.entries(src).slice(0, 120)) {
      if (!NAV_KEY.test(k) || !e || typeof e !== 'object') continue
      const r = e as Record<string, unknown>
      const one: NavEntry = {}
      const label = clean(r.label, 40)
      if (label) one.label = label
      if (r.hidden === true) one.hidden = true
      if (typeof r.group === 'string' && NAV_KEY.test(r.group)) one.group = r.group
      if (Object.keys(one).length) out[k] = one
    }
    return out
  }
  return {
    design: pick(x.design, ['classic', 'pills', 'bar', 'float'] as const, 'classic'),
    style: pick(x.style, ['light', 'tint', 'brand'] as const, 'light'),
    width: pick(x.width, ['narrow', 'normal', 'wide'] as const, 'normal'),
    icons: bool(x.icons, true), counts: bool(x.counts, true), heads: bool(x.heads, true),
    foldable: bool(x.foldable, true), startMini: bool(x.startMini, false), roadmap: bool(x.roadmap, true),
    items: entries(x.items), groups: entries(x.groups),
    order: keys(x.order, 120), groupOrder: keys(x.groupOrder, 30), phone: keys(x.phone, 4),
    ...(clean(x.groupsReset, 40) ? { groupsReset: clean(x.groupsReset, 40) } : {}),
  }
}
/** Settings → Inbox & forms → Website forms: what the website may send. */
export interface Intake {
  contactOpen: boolean
  cvOpen: boolean
  /** Shown on the website when a form is switched off. */
  closedMessage: string
  /** Most submissions per connection per hour (spam protection). */
  perHour: number
  /** More website addresses allowed to send forms, besides SITE_ORIGIN (e.g. a staging site). */
  extraOrigins: string[]
  /** Largest CV file, in MB. */
  cvMaxMb: number
}
/** Settings → People → Defaults. */
export interface UserDefaults {
  /** The role picked first when inviting someone. */
  defaultRole: string
  /** Added to invitation emails, e.g. "Start with the CVs tab." */
  inviteNote: string
  /** People can change their own name, job title and phone. */
  selfEdit: boolean
  /** Who appears in "Owner" lists: everyone, or only people who can edit submissions. */
  ownerList: 'everyone' | 'editors'
}
/** Settings → Integrations → API. */
export interface ApiSettings {
  /** Turn /api/v1 on or off for every key at once. */
  enabled: boolean
  /** Requests per minute for each key. */
  perMinute: number
  /** Longest a key may last, in days. 0: no limit. */
  maxKeyDays: number
  /** Webhooks are switched off after this many failures in a row. 0: never. */
  webhookFailures: number
}

export const GENERAL_DEFAULTS: General = { portalName: 'Avenyra Portal', defaultDensity: 'compact', navGroups: 'current', pageSize: 50 }
export const INTAKE_DEFAULTS: Intake = { contactOpen: true, cvOpen: true, closedMessage: 'This form is closed for now. Please email us instead.', perHour: 20, extraOrigins: [], cvMaxMb: 5 }
export const USER_DEFAULTS: UserDefaults = { defaultRole: 'staff', inviteNote: '', selfEdit: true, ownerList: 'everyone' }
export const API_DEFAULTS: ApiSettings = { enabled: true, perMinute: 60, maxKeyDays: 365, webhookFailures: 20 }
const MERGED = ['security', 'general', 'intake', 'userDefaults', 'api', 'recruitment', 'setup', 'inbox', 'portalAccess']

/** Pages of the two outside portals. Those marked always stay on: people need them to find their way or look after their account. */
export const PORTAL_PAGES = {
  client: [
    ['dashboard', 'Recruitment overview', true], ['jobs', 'Vacancies'], ['candidates', 'All candidates'], ['screening', 'Screening'], ['shortlist', 'Shortlisted'],
    ['interviews', 'Interviews'], ['offers', 'Offers & hires'], ['reports', 'Reports'], ['team', 'Team'], ['plan', 'Plan & subscription'], ['settings', 'Settings', true],
  ],
  applicant: [
    ['dashboard', 'Dashboard', true], ['vacancies', 'Find jobs'], ['applications', 'My applications', true], ['saved', 'Saved jobs'], ['profile', 'Profile & CV'],
    ['alerts', 'Job alerts'], ['privacy', 'Privacy & account', true], ['settings', 'Settings', true],
  ],
} as const satisfies Record<'client' | 'applicant', readonly (readonly [string, string, boolean?])[]>
/** Pages switched off, and pages renamed (key → name). */
export interface PortalPageSet { hidden: string[]; labels: Record<string, string> }

/** Keeps only real pages that may be switched off, and short names. */
export function cleanPageSet(side: 'client' | 'applicant', v: unknown): PortalPageSet {
  const o = (v && typeof v === 'object' ? v : {}) as { hidden?: unknown; labels?: unknown }
  const list = PORTAL_PAGES[side] as readonly (readonly [string, string, boolean?])[]
  const can = new Set(list.filter((p) => !p[2]).map((p) => p[0]))
  const all = new Set(list.map((p) => p[0]))
  const hidden = Array.isArray(o.hidden) ? [...new Set(o.hidden.map(String).filter((k) => can.has(k)))] : []
  const labels: Record<string, string> = {}
  if (o.labels && typeof o.labels === 'object') for (const [k, t] of Object.entries(o.labels as Record<string, unknown>)) {
    const name = clean(t, 40)
    if (all.has(k) && name) labels[k] = name
  }
  return { hidden, labels }
}

/** The employer portal tools a plan can include. */
export const PLAN_FEATURES = {
  postJobs: 'Post vacancies',
  pipeline: 'Pipeline board (move candidates between stages)',
  notes: 'Notes and star ratings',
  interviews: 'Propose interview times',
  messages: 'Message candidates',
  cvDownload: 'Download CVs',
  fullAccess: 'See every applicant (when the team allows it)',
  reports: 'Hiring reports',
  export: 'Export candidates to a spreadsheet',
  team: 'Invite colleagues',
} as const
export type PlanFeature = keyof typeof PLAN_FEATURES
export interface EmployerPlan { key: string; name: string; price: string; seats: number; features: Record<PlanFeature, boolean> }
const plan = (key: string, name: string, price: string, seats: number, on: PlanFeature[]): EmployerPlan =>
  ({ key, name, price, seats, features: Object.fromEntries(Object.keys(PLAN_FEATURES).map((k) => [k, on.includes(k as PlanFeature)])) as Record<PlanFeature, boolean> })

/** Sign-in and account rules (Settings → Security). */
export interface Security {
  /** Two-step sign-in (a code from an authenticator app): up to each person, required for admins, or required for everyone. */
  twoStep: 'optional' | 'admins' | 'everyone'
  /** How long a sign-in lasts, in hours. */
  sessionHours: number
  /** Sign out after this many minutes without using the portal. 0: never. */
  idleMinutes: number
  /** Shortest password allowed. */
  passwordMin: number
  /** Ask for a mix of letters and numbers or symbols. */
  passwordMix: boolean
  /** Failed sign-ins allowed before a pause… */
  lockoutAttempts: number
  /** …of this many minutes. */
  lockoutMinutes: number
  /** How long an invitation link works, in days. */
  inviteDays: number
  /** How long a password reset link works, in minutes. */
  resetMinutes: number
  /** Only invite people with these email domains. Empty: any. */
  allowedDomains: string[]
  /** Most devices one person can be signed in on at once. 0: no limit. */
  maxSessions: number
  /** Deactivate accounts not used for this many days. 0: never. */
  inactiveDays: number
}

export const SECURITY_DEFAULTS: Security = {
  twoStep: 'admins', sessionHours: 12, idleMinutes: 0, passwordMin: 10, passwordMix: false, lockoutAttempts: 10, lockoutMinutes: 15,
  inviteDays: 7, resetMinutes: 30, allowedDomains: [], maxSessions: 0, inactiveDays: 0,
}

/** Fill-in fields available in confirmation emails and reply templates. */
export const PLACEHOLDERS = ['{first_name}', '{name}', '{ref}', '{reply_time}', '{company}', '{my_name}'] as const

export function defaults(env: Env): Settings {
  const from = parseAddress(env.MAIL_FROM || 'Avenyra Global <hello@avenyraglobal.com>')
  const company = from.name || 'Avenyra Global'
  return {
    senderName: company,
    senderEmail: from.email,
    teamEmails: list(env.TEAM_EMAIL),
    contactEmails: [],
    cvEmails: [],
    digest: true,
    replyPromise: 'within one working day',
    replyTargetHours: 24,
    signature: `${company}\nNew Avenues. Shared Growth.\nNairobi, Kenya`,
    confirmContact: {
      subject: 'We’ve received your enquiry ({ref})',
      body: 'Dear {first_name},\n\nThank you for contacting {company}. We have received your enquiry and a member of our team will reply {reply_time}.\n\nYour reference is {ref}. If you want to add anything, simply reply to this email and it will reach the same team.',
    },
    confirmCv: {
      subject: 'We’ve received your CV ({ref})',
      body: 'Dear {first_name},\n\nThank you for sending your CV to {company}. It is now in our talent pool, and our recruitment team will contact you when a suitable role opens.\n\nYour reference is {ref}. To update your details or add anything, simply reply to this email.',
    },
    confirmApply: {
      subject: 'We’ve received your application for {job} ({ref})',
      body: 'Dear {first_name},\n\nThank you for applying for the {job} role with {company}. Our recruitment team will review your application and contact you about the next step.\n\nYour reference is {ref}. To add anything, simply reply to this email.',
    },
    assignment: { enabled: false, rules: [], rotate: [], notifyOwner: true },
    retentionMonths: 0,
    cvMonths: 0,
    auditMonths: 24,
    reports: { daily: false, weekly: false, monthly: false, recipients: [] },
    inbox: structuredClone(INBOX_DEFAULTS),
    security: { ...SECURITY_DEFAULTS },
    general: { ...GENERAL_DEFAULTS },
    intake: { ...INTAKE_DEFAULTS },
    userDefaults: { ...USER_DEFAULTS },
    api: { ...API_DEFAULTS },
    recruitment: structuredClone(RECRUITMENT_DEFAULTS),
    setup: { dismissed: false, done: [] },
    portalAccess: { dualProfiles: false },
    portalPages: { client: { hidden: [], labels: {} }, applicant: { hidden: [], labels: {} } },
    employerPortal: {},
    settingsAccess: {},
    employerPlans: [
      plan('starter', 'Starter', 'Free', 1, ['postJobs', 'notes']),
      plan('professional', 'Professional', '', 5, ['postJobs', 'pipeline', 'notes', 'interviews', 'cvDownload', 'reports', 'export', 'team']),
      plan('enterprise', 'Enterprise', '', 25, Object.keys(PLAN_FEATURES) as PlanFeature[]),
    ],
    templates: {
      enquiry: [
        { name: 'Suggest a call', body: 'Dear {first_name},\n\nThank you for contacting {company}. I would be glad to discuss this with you. Are you available for a short call this week? Please let me know a day and time that suits you.\n\nKind regards,\n{my_name}' },
        { name: 'Ask for more details', body: 'Dear {first_name},\n\nThank you for your enquiry. So that we can prepare the right proposal, could you tell us a little more about:\n\n- the roles and number of people you need\n- where the team will be based\n- when you would like to start\n\nKind regards,\n{my_name}' },
        { name: 'Follow up on proposal', body: 'Dear {first_name},\n\nI wanted to follow up on the proposal we shared. Do you have any questions, or would it help to go through it together on a short call?\n\nKind regards,\n{my_name}' },
      ],
      cv: [
        { name: 'CV received, in talent pool', body: 'Dear {first_name},\n\nThank you for sending your CV. We have added it to our talent pool and will contact you when a role that matches your experience opens.\n\nKind regards,\n{my_name}' },
        { name: 'Invite to interview', body: 'Dear {first_name},\n\nThank you for your application. We would like to invite you to a short interview. Could you let us know your availability over the next few days?\n\nKind regards,\n{my_name}' },
        { name: 'Not suitable at the moment', body: 'Dear {first_name},\n\nThank you for your interest in working with {company}. We do not have a suitable role for your profile at the moment, but we will keep your CV on file and contact you if that changes.\n\nKind regards,\n{my_name}' },
      ],
    },
  }
}

// A short cache, so each request doesn't re-read settings. Saving clears it here;
// other running copies of the Worker pick changes up within CACHE_MS.
const CACHE_MS = 15_000
let cache: { at: number; value: Settings } | null = null

// ---------- who may change which settings ----------

export const ACCESS_LEVELS = ['admin', 'managers', 'team'] as const
export type AccessLevel = (typeof ACCESS_LEVELS)[number]
/** The Settings groups an admin can share or keep to admins. (Portals and integrations have fixed access.) */
export const ACCESS_GROUPS = { general: 'General', inbox: 'Inbox & forms', emails: 'Emails & templates', hiring: 'Hiring process', ai: 'AI assistant', email: 'Email & phone', people: 'Users & security', data: 'Privacy & data' } as const
export type AccessGroup = keyof typeof ACCESS_GROUPS
/** Where each saved setting is shown; the first match wins, so the more specific paths come first. */
const GROUP_OF: [string, AccessGroup][] = [
  ['inbox.quickReplies', 'emails'], ['recruitment.emails', 'emails'], ['recruitment.stageEmails', 'emails'], ['recruitment.slotEmail', 'emails'],
  ['recruitment.aiAssist', 'ai'],
  ['recruitment.applicantLink', 'data'], ['recruitment.blindScreening', 'data'], ['recruitment.cvReading', 'data'], ['recruitment.candidateMonths', 'data'], ['recruitment.poolMonths', 'data'], ['recruitment.deleteRules', 'data'],
  ['recruitment', 'hiring'], ['general', 'general'],
  ['intake', 'inbox'], ['assignment', 'inbox'], ['inbox', 'inbox'], ['replyTargetHours', 'inbox'], ['replyPromise', 'inbox'], ['teamEmails', 'inbox'], ['contactEmails', 'inbox'], ['cvEmails', 'inbox'], ['digest', 'inbox'],
  ['confirmContact', 'emails'], ['confirmCv', 'emails'], ['confirmApply', 'emails'], ['signature', 'emails'], ['templates', 'emails'],
  ['senderName', 'email'], ['senderEmail', 'email'],
  ['security', 'people'], ['userDefaults', 'people'],
  ['retentionMonths', 'data'], ['cvMonths', 'data'], ['auditMonths', 'data'],
]
export const groupOfSetting = (path: string): AccessGroup | null => GROUP_OF.find(([p]) => path === p || path.startsWith(`${p}.`))?.[1] ?? null
export const accessOf = (s: Settings, g: AccessGroup): AccessLevel => s.settingsAccess?.[g] ?? 'managers'
/** Can this person change settings at this level? isAdmin: the admin role; manages: has “settings.manage”. */
export const mayChange = (level: AccessLevel, isAdmin: boolean, manages: boolean) => isAdmin || (level === 'team' ? true : level === 'managers' ? manages : false)
/** The settings a save would change, as paths (recruitment and inbox are looked at one level down). */
export function changedPaths(before: Settings, after: Partial<Settings>): string[] {
  const out: string[] = []
  const b = before as unknown as Record<string, unknown>
  for (const [k, v] of Object.entries(after)) {
    const old = b[k]
    if (JSON.stringify(old) === JSON.stringify(v)) continue
    if ((k === 'recruitment' || k === 'inbox') && v && typeof v === 'object' && old && typeof old === 'object') {
      for (const sub of new Set([...Object.keys(v), ...Object.keys(old)])) {
        if (JSON.stringify((old as Record<string, unknown>)[sub]) !== JSON.stringify((v as Record<string, unknown>)[sub])) out.push(`${k}.${sub}`)
      }
    } else out.push(k)
  }
  return out
}

export async function settings(env: Env): Promise<Settings> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value
  const rows = await env.DB.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>().catch(() => ({ results: [] as { key: string; value: string }[] }))
  const value = defaults(env) as unknown as Record<string, unknown>
  for (const r of rows.results) {
    if (!(r.key in value)) continue
    try {
      const v = JSON.parse(r.value)
      // Security is merged over its defaults, so rules added later still get a value.
      value[r.key] = MERGED.includes(r.key) && v && typeof v === 'object' ? { ...(value[r.key] as object), ...v } : v
    } catch { /* keep the default */ }
  }
  cache = { at: Date.now(), value: value as unknown as Settings }
  return cache.value
}

/** The domain emails can be sent from: the one verified with the mail provider (from MAIL_FROM). */
export const verifiedDomain = (env: Env) => parseAddress(env.MAIL_FROM || '').email.split('@')[1]?.toLowerCase() ?? ''

/** Checks and cleans what the Settings page sent. Returns the clean values or an error message. */
export function validate(env: Env, input: Record<string, unknown>): { ok: true; value: Partial<Settings> } | { ok: false; error: string } {
  const out: Partial<Settings> = {}
  const emails = (v: unknown, label: string, required = false): string[] | string => {
    const arr = (Array.isArray(v) ? v : String(v ?? '').split(/[\s,;]+/)).map((s) => clean(s, 254).toLowerCase()).filter(Boolean)
    const bad = arr.find((e) => !isEmail(e))
    if (bad) return `“${bad}” in ${label} is not a valid email address.`
    if (required && !arr.length) return `${label} needs at least one email address.`
    if (arr.length > 20) return `${label} can have at most 20 addresses.`
    return [...new Set(arr)]
  }
  const text = (v: unknown, max: number) => clean(v, max, true)

  if ('settingsAccess' in input) {
    const x = (input.settingsAccess && typeof input.settingsAccess === 'object' ? input.settingsAccess : {}) as Record<string, unknown>
    out.settingsAccess = Object.fromEntries(Object.keys(ACCESS_GROUPS).filter((g) => (ACCESS_LEVELS as readonly string[]).includes(String(x[g])) && x[g] !== 'managers').map((g) => [g, x[g] as AccessLevel]))
  }

  if ('senderName' in input) {
    const v = clean(input.senderName, 80).replace(/[<>"]/g, '')
    if (!v) return { ok: false, error: 'Enter the sender name.' }
    out.senderName = v
  }
  if ('senderEmail' in input) {
    const v = clean(input.senderEmail, 254).toLowerCase()
    const domain = verifiedDomain(env)
    if (!isEmail(v)) return { ok: false, error: 'Enter a valid sender email address.' }
    if (domain && v.split('@')[1] !== domain) return { ok: false, error: `The sender email must end in @${domain}, the domain verified for sending.` }
    out.senderEmail = v
  }
  for (const [key, label, required] of [['teamEmails', 'Team alerts', true], ['contactEmails', 'Contact form alerts', false], ['cvEmails', 'CV alerts', false]] as const) {
    if (!(key in input)) continue
    const r = emails(input[key], label, required)
    if (typeof r === 'string') return { ok: false, error: r }
    out[key] = r
  }
  if ('digest' in input) out.digest = input.digest === true
  if ('replyPromise' in input) out.replyPromise = clean(input.replyPromise, 80) || 'within one working day'
  if ('replyTargetHours' in input) {
    const n = Number(input.replyTargetHours)
    if (!Number.isFinite(n) || n < 1 || n > 168) return { ok: false, error: 'The reply-time target must be between 1 and 168 hours.' }
    out.replyTargetHours = Math.round(n)
  }
  if ('signature' in input) out.signature = text(input.signature, 1000)
  for (const key of ['confirmContact', 'confirmCv', 'confirmApply'] as const) {
    if (!(key in input)) continue
    const v = (input[key] ?? {}) as Record<string, unknown>
    const subject = clean(v.subject, 160)
    const body = text(v.body, 5000)
    if (!subject || !body) return { ok: false, error: 'Confirmation emails need a subject and a message.' }
    out[key] = { subject, body }
  }
  if ('templates' in input) {
    const t = (input.templates ?? {}) as Record<string, unknown>
    const one = (arr: unknown) => (Array.isArray(arr) ? arr : []).slice(0, 50)
      .map((x) => ({ name: clean((x as Template)?.name, 60), body: text((x as Template)?.body, 5000) }))
      .filter((x) => x.name && x.body)
    out.templates = { enquiry: one(t.enquiry), cv: one(t.cv) }
  }
  if ('auditMonths' in input) {
    const n = Number(input.auditMonths)
    if (!Number.isInteger(n) || n < 0 || n > 120 || (n > 0 && n < 12)) return { ok: false, error: 'Keep the activity log for 12 to 120 months, or for ever.' }
    out.auditMonths = n
  }
  if ('reports' in input) {
    const r = readSchedule(input.reports)
    if (typeof r === 'string') return { ok: false, error: r }
    out.reports = r
  }
  if ('inbox' in input) {
    const x = (input.inbox ?? {}) as Record<string, unknown>
    const days = Number(x.followUpDays ?? 0)
    if (!Number.isInteger(days) || days < 0 || days > 30) return { ok: false, error: 'The automatic follow-up must be between 0 and 30 days.' }
    const quick = (Array.isArray(x.quickReplies) ? x.quickReplies : []).map((q) => clean(q, 600, true)).filter(Boolean)
    if (quick.length > 12) return { ok: false, error: 'Keep at most 12 quick replies.' }
    const undo = Number(x.undoSeconds ?? INBOX_DEFAULTS.undoSeconds)
    if (!Number.isInteger(undo) || undo < 0 || undo > 30) return { ok: false, error: 'The time to undo sending must be between 0 and 30 seconds.' }
    const mb = Number(x.attachMaxMb ?? INBOX_DEFAULTS.attachMaxMb)
    if (!Number.isInteger(mb) || mb < 1 || mb > 20) return { ok: false, error: 'The largest attachment must be between 1 and 20 MB.' }
    out.inbox = { followUpDays: days, overdueAlerts: x.overdueAlerts !== false, quickReplies: [...new Set(quick)], undoSeconds: undo, trackOpens: x.trackOpens === true, attachMaxMb: mb }
  }
  for (const key of ['retentionMonths', 'cvMonths'] as const) {
    if (!(key in input)) continue
    const n = Number(input[key])
    if (!Number.isInteger(n) || n < 0 || n > 120) return { ok: false, error: 'Keep-for periods must be whole months between 0 and 120.' }
    if (n > 0 && n < 3) return { ok: false, error: 'Keep things for at least 3 months, so follow-ups are not lost.' }
    out[key] = n
  }
  if ('assignment' in input) {
    const a = (input.assignment ?? {}) as Record<string, unknown>
    const rules = (Array.isArray(a.rules) ? a.rules : []).slice(0, 40).map((r) => {
      const x = r as Record<string, unknown>
      return {
        form: x.form === 'cv' ? 'cv' : 'enquiry',
        match: (['any', 'type', 'service', 'career'] as const).includes(x.match as AssignRule['match']) ? x.match as AssignRule['match'] : 'any',
        value: clean(x.value, 120),
        owner: clean(x.owner, 60),
      } as AssignRule
    }).filter((r) => r.owner && (r.match === 'any' || r.value))
    const rotate = [...new Set((Array.isArray(a.rotate) ? a.rotate : []).map((n) => clean(n, 60)).filter(Boolean))].slice(0, 30)
    out.assignment = { enabled: a.enabled === true, rules, rotate, notifyOwner: a.notifyOwner !== false }
  }
  if ('security' in input) {
    const x = (input.security ?? {}) as Record<string, unknown>
    const d = SECURITY_DEFAULTS
    const num = (k: keyof Security, min: number, max: number, label: string): number | string => {
      if (!(k in x)) return d[k] as number
      const n = Number(x[k])
      return Number.isInteger(n) && n >= min && n <= max ? n : `${label} must be a whole number from ${min} to ${max}.`
    }
    const checks: [keyof Security, number, number, string][] = [
      ['sessionHours', 1, 168, 'Sign-in length (hours)'], ['idleMinutes', 0, 1440, 'Idle sign-out (minutes)'], ['passwordMin', 8, 64, 'Shortest password'],
      ['lockoutAttempts', 3, 50, 'Failed sign-ins before a pause'], ['lockoutMinutes', 1, 1440, 'Pause length (minutes)'], ['inviteDays', 1, 30, 'Invitation link (days)'],
      ['resetMinutes', 10, 1440, 'Reset link (minutes)'], ['maxSessions', 0, 20, 'Devices per person'], ['inactiveDays', 0, 730, 'Deactivate unused accounts (days)'],
    ]
    const sec: Record<string, unknown> = {}
    for (const [k, min, max, label] of checks) {
      const r = num(k, min, max, label)
      if (typeof r === 'string') return { ok: false, error: r }
      sec[k] = r
    }
    if (sec.inactiveDays && Number(sec.inactiveDays) < 14) return { ok: false, error: 'Deactivate unused accounts after at least 14 days (or 0 for never).' }
    const domains = (Array.isArray(x.allowedDomains) ? x.allowedDomains : String(x.allowedDomains ?? '').split(/[\s,;]+/))
      .map((v) => clean(v, 100).toLowerCase().replace(/^@/, '')).filter(Boolean)
    const badDomain = domains.find((v) => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v))
    if (badDomain) return { ok: false, error: `“${badDomain}” is not a valid domain.` }
    const twoStep = (['optional', 'admins', 'everyone'] as const).find((v) => v === x.twoStep) ?? d.twoStep
    out.security = { ...(sec as unknown as Security), twoStep, passwordMix: x.passwordMix === true, allowedDomains: [...new Set(domains)].slice(0, 20) }
  }
  if ('general' in input) {
    const x = (input.general ?? {}) as Record<string, unknown>
    const pageSize = Number(x.pageSize ?? GENERAL_DEFAULTS.pageSize)
    if (![25, 50, 100, 200].includes(pageSize)) return { ok: false, error: 'Rows per page must be 25, 50, 100 or 200.' }
    out.general = {
      portalName: clean(x.portalName, 60) || GENERAL_DEFAULTS.portalName,
      defaultDensity: x.defaultDensity === 'comfortable' ? 'comfortable' : 'compact',
      navGroups: x.navGroups === 'open' || x.navGroups === 'closed' ? x.navGroups : 'current',
      pageSize,
      nav: cleanNav(x.nav),
    }
  }
  if ('intake' in input) {
    const x = (input.intake ?? {}) as Record<string, unknown>
    const perHour = Number(x.perHour ?? INTAKE_DEFAULTS.perHour)
    if (!Number.isInteger(perHour) || perHour < 1 || perHour > 500) return { ok: false, error: 'Submissions per hour must be from 1 to 500.' }
    const cvMaxMb = Number(x.cvMaxMb ?? INTAKE_DEFAULTS.cvMaxMb)
    if (!Number.isInteger(cvMaxMb) || cvMaxMb < 1 || cvMaxMb > 20) return { ok: false, error: 'The largest CV must be from 1 to 20 MB.' }
    const origins = (Array.isArray(x.extraOrigins) ? x.extraOrigins : String(x.extraOrigins ?? '').split(/[\s,;]+/)).map((v) => clean(v, 200).replace(/\/+$/, '')).filter(Boolean)
    const badOrigin = origins.find((o) => !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o))
    if (badOrigin) return { ok: false, error: `“${badOrigin}” is not a website address like https://staging.example.com.` }
    out.intake = {
      contactOpen: x.contactOpen !== false, cvOpen: x.cvOpen !== false,
      closedMessage: clean(x.closedMessage, 200) || INTAKE_DEFAULTS.closedMessage,
      perHour, cvMaxMb, extraOrigins: [...new Set(origins)].slice(0, 10),
    }
  }
  if ('userDefaults' in input) {
    const x = (input.userDefaults ?? {}) as Record<string, unknown>
    out.userDefaults = {
      defaultRole: clean(x.defaultRole, 40) || 'staff',
      inviteNote: text(x.inviteNote, 600),
      selfEdit: x.selfEdit !== false,
      ownerList: x.ownerList === 'editors' ? 'editors' : 'everyone',
    }
  }
  if ('api' in input) {
    const x = (input.api ?? {}) as Record<string, unknown>
    const perMinute = Number(x.perMinute ?? API_DEFAULTS.perMinute)
    const maxKeyDays = Number(x.maxKeyDays ?? API_DEFAULTS.maxKeyDays)
    const webhookFailures = Number(x.webhookFailures ?? API_DEFAULTS.webhookFailures)
    if (!Number.isInteger(perMinute) || perMinute < 1 || perMinute > 600) return { ok: false, error: 'Requests per minute must be from 1 to 600.' }
    if (!Number.isInteger(maxKeyDays) || maxKeyDays < 0 || maxKeyDays > 1825) return { ok: false, error: 'Longest key life must be from 0 to 1825 days.' }
    if (!Number.isInteger(webhookFailures) || webhookFailures < 0 || webhookFailures > 1000) return { ok: false, error: 'Failures before switching off must be from 0 to 1000.' }
    out.api = { enabled: x.enabled !== false, perMinute, maxKeyDays, webhookFailures }
  }
  if ('recruitment' in input) {
    const r = validRecruitment(input.recruitment)
    if (typeof r === 'string') return { ok: false, error: r }
    out.recruitment = r
  }
  if ('setup' in input) {
    const x = (input.setup ?? {}) as Record<string, unknown>
    out.setup = { dismissed: x.dismissed === true, done: (Array.isArray(x.done) ? x.done : []).map((d) => clean(d, 40)).filter(Boolean).slice(0, 20) }
  }
  return { ok: true, value: out }
}

/** Website addresses allowed to send forms: SITE_ORIGIN plus Settings → Inbox & forms → Website forms. */
export async function allowedOrigins(env: Env) {
  return [...new Set([...list(env.SITE_ORIGIN), ...(await settings(env)).intake.extraOrigins])]
}

/**
 * The owner for a new submission under the assignment rules, or null.
 * Rules are checked in order; the first match wins. Otherwise people in the rotation take turns.
 */
export async function autoAssign(env: Env, s: Settings, sub: { form: string; enquiry_type?: string; solution?: string; career?: string }) {
  const a = s.assignment
  if (!a?.enabled) return null
  const active = new Set((await env.DB.prepare('SELECT name FROM users WHERE active = 1').all<{ name: string }>()).results.map((u) => u.name))
  const value = (m: AssignRule['match']) => (m === 'type' ? sub.enquiry_type : m === 'service' ? sub.solution : m === 'career' ? sub.career : '') ?? ''
  for (const r of a.rules) {
    if (r.form !== sub.form || !active.has(r.owner)) continue
    if (r.match === 'any' || value(r.match).toLowerCase() === r.value.toLowerCase()) return { owner: r.owner, how: 'rule' as const }
  }
  const pool = a.rotate.filter((n) => active.has(n))
  if (!pool.length) return null
  // A shared counter in the settings table, so turns continue across requests.
  const row = await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('rotateIndex', '1')
    ON CONFLICT(key) DO UPDATE SET value = CAST(value AS INTEGER) + 1 RETURNING value`).first<{ value: string }>()
  return { owner: pool[(Number(row?.value ?? 1) - 1) % pool.length], how: 'rotation' as const }
}

export async function save(env: Env, value: Partial<Settings>, by: string) {
  const stmts = Object.entries(value).map(([key, v]) =>
    env.DB.prepare(`INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`).bind(key, JSON.stringify(v), by))
  if (stmts.length) await env.DB.batch(stmts)
  cache = null
}

/** Fills {first_name}, {ref} and the other fields. Unknown {words} are left as they are. */
export function fillIn(text: string, s: Settings, vars: { name?: string; ref?: string; me?: string; job?: string }) {
  const map: Record<string, string> = {
    '{first_name}': (vars.name ?? '').trim().split(/\s+/)[0] || 'there',
    '{name}': vars.name ?? '',
    '{ref}': vars.ref ?? '',
    '{reply_time}': s.replyPromise,
    '{company}': s.senderName,
    '{my_name}': vars.me ?? '',
    ...(vars.job !== undefined ? { '{job}': vars.job } : {}),
  }
  return text.replace(/\{[a-z_]+\}/g, (m) => map[m] ?? m)
}

/** Who gets alerts for a form: its own list if set, otherwise the team list. */
export const alertRecipients = (s: Settings, form: string) => {
  const own = form === 'cv' ? s.cvEmails : s.contactEmails
  return own.length ? own : s.teamEmails
}

/** Addresses whose mailbox replies are sent on to the visitor (besides portal users). */
export const teamAddresses = (env: Env, s: Settings) =>
  [...new Set([...s.teamEmails, ...s.contactEmails, ...s.cvEmails, ...list(env.TEAM_EMAIL)].map((e) => e.toLowerCase()))]

const slugKey = (v: unknown) => clean(v, 40).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
const shortList = (v: unknown, max = 30) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split('\n')).map((x) => clean(x, 80)).filter(Boolean))].slice(0, max)

/** Application questions, from Settings or a job. Returns a message when something is wrong. */
export function validQuestions(v: unknown): Question[] | string {
  const arr = Array.isArray(v) ? v : []
  if (arr.length > MAX_QUESTIONS) return `A form can have at most ${MAX_QUESTIONS} questions.`
  const out: Question[] = []
  for (const [i, raw] of arr.entries()) {
    const q = (raw ?? {}) as Record<string, unknown>
    const label = clean(q.label, 200)
    if (!label) return `Question ${i + 1} needs some text.`
    const type = QUESTION_TYPES.find((t) => t === q.type) ?? 'text'
    const listed = type === 'choice' || type === 'multi' || type === 'dropdown'
    const options = listed ? shortList(q.options, 15) : type === 'rating' ? shortList(q.options, 2) : []
    if (listed && options.length < 2) return `“${label}” needs at least two answers to choose from.`
    const answers = type === 'yesno' ? ['Yes', 'No'] : options
    const preferred = PICK_TYPES.includes(type) ? clean(q.preferred, 80) : ''
    let id = slugKey(q.id) || slugKey(label).slice(0, 30) || `q${i + 1}`
    while (out.some((o) => o.id === id)) id = `${id}_${i}`
    // A follow-up is only asked when an earlier pick-one question has a given answer.
    const cond = (q.showIf ?? null) as { q?: unknown; equals?: unknown } | null
    let showIf: Question['showIf'] = null
    if (cond && cond.q) {
      const parent = out.find((o) => o.id === slugKey(cond.q))
      const equals = clean(cond.equals, 80)
      if (!parent || !PICK_TYPES.includes(parent.type)) return `“${label}” can only follow an earlier yes/no or pick-one question.`
      if (!(parent.type === 'yesno' ? ['Yes', 'No'] : parent.options).includes(equals)) return `Choose which answer to “${parent.label}” shows “${label}”.`
      showIf = { q: parent.id, equals }
    }
    const source = (['ai', 'library', 'manual'] as const).find((x) => x === q.source)
    out.push({
      id, label, type, options, required: q.required === true, preferred: preferred && answers.includes(preferred) ? preferred : '',
      ...(q.knockout === true && preferred && answers.includes(preferred) ? { knockout: true } : {}),
      ...(clean(q.help, 200) ? { help: clean(q.help, 200) } : {}), ...(showIf ? { showIf } : {}), ...(source ? { source } : {}),
    })
  }
  return out
}

/** Screening criteria: up to 12, each a must-have (meets / does not meet) or rated 1 to 5. */
export function validScreening(v: unknown): ScreenCriterion[] {
  const out: ScreenCriterion[] = []
  for (const raw of Array.isArray(v) ? v : []) {
    const x = (typeof raw === 'string' ? { label: raw, kind: 'rating' } : raw ?? {}) as Record<string, unknown>
    const label = clean(x.label, 80)
    if (label && !out.some((o) => o.label === label)) out.push({ label, kind: x.kind === 'must' ? 'must' : 'rating' })
  }
  return out.slice(0, 12)
}
function validRounds(v: unknown) {
  const out: { key: string; label: string }[] = []
  for (const raw of Array.isArray(v) ? v : []) {
    const x = (raw ?? {}) as Record<string, unknown>
    const label = clean(x.label, 60)
    if (!label) continue
    let key = slugKey(x.key) || slugKey(label)
    while (out.some((o) => o.key === key)) key = `${key}_2`
    out.push({ key, label })
  }
  return out.length ? out.slice(0, 10) : RECRUITMENT_DEFAULTS.rounds
}
function validEmails(v: unknown) {
  const x = (v ?? {}) as Record<string, unknown>
  const d = RECRUITMENT_DEFAULTS.emails
  const one = (k: keyof typeof d) => clean(x[k], 5000, true) || d[k]
  return { invite: one('invite'), shortlist: one('shortlist'), regret: one('regret'), offer: one('offer') }
}

/** What applicants are scored on: 1 to 10 short names. */
export const validCriteria = (v: unknown) => shortList(v, 10).map((x) => x.slice(0, 60))

export function validFormFields(v: unknown): FormFields {
  const x = (v ?? {}) as Record<string, unknown>
  const d = RECRUITMENT_DEFAULTS.formFields
  const rule = (k: (typeof FORM_FIELD_KEYS)[number]): FieldRule => (['required', 'optional', 'hidden'] as const).find((r) => r === x[k]) ?? d[k]
  return { phone: rule('phone'), location: rule('location'), qualification: rule('qualification'), experience: rule('experience'), linkedin: rule('linkedin'), salary: rule('salary'), notice: rule('notice'), coverLetter: rule('coverLetter'), cv: x.cv === 'optional' ? 'optional' : 'required' }
}

function validRecruitment(v: unknown): Recruitment | string {
  const x = (v ?? {}) as Record<string, unknown>
  const stages: Stage[] = []
  for (const raw of (Array.isArray(x.stages) ? x.stages : RECRUITMENT_DEFAULTS.stages)) {
    const st = (raw ?? {}) as Record<string, unknown>
    const label = clean(st.label, 40)
    if (!label) return 'Every stage needs a name.'
    const status = (STATUSES as readonly string[]).includes(String(st.status)) ? (st.status as Status) : 'in_progress'
    let key = slugKey(st.key) || slugKey(label) || `stage${stages.length + 1}`
    while (stages.some((o) => o.key === key)) key = `${key}_2`
    stages.push({ key, label, status })
  }
  if (stages.length < 2 || stages.length > 15) return 'Keep between 2 and 15 stages.'
  if (!stages.some((s) => s.status === 'new')) return 'One stage must count as “New”: it is where applications start.'
  if (!stages.some((s) => ['won', 'lost', 'closed'].includes(s.status))) return 'Add at least one final stage, such as Hired or Not successful.'
  const questions = validQuestions(x.defaultQuestions)
  if (typeof questions === 'string') return questions
  return {
    stages,
    employmentTypes: shortList(x.employmentTypes).length ? shortList(x.employmentTypes) : RECRUITMENT_DEFAULTS.employmentTypes,
    workModes: shortList(x.workModes).length ? shortList(x.workModes) : RECRUITMENT_DEFAULTS.workModes,
    departments: shortList(x.departments),
    locations: shortList(x.locations),
    requireApproval: x.requireApproval !== false,
    formFields: validFormFields(x.formFields),
    defaultQuestions: questions,
    criteria: validCriteria(x.criteria).length ? validCriteria(x.criteria) : RECRUITMENT_DEFAULTS.criteria,
    aiAssist: x.aiAssist !== false,
    screening: 'screening' in x ? validScreening(x.screening) : RECRUITMENT_DEFAULTS.screening,
    rounds: validRounds(x.rounds),
    sources: shortList(x.sources).length ? shortList(x.sources) : RECRUITMENT_DEFAULTS.sources,
    documents: 'documents' in x ? shortList(x.documents, 20) : RECRUITMENT_DEFAULTS.documents,
    onboarding: 'onboarding' in x ? shortList(x.onboarding, 25) : RECRUITMENT_DEFAULTS.onboarding,
    offerApproval: x.offerApproval !== false,
    currency: clean(x.currency, 6).toUpperCase() || 'KES',
    emails: validEmails(x.emails),
    offerLetter: clean(x.offerLetter, 8000, true) || RECRUITMENT_DEFAULTS.offerLetter,
    stageEmails: validStageEmails(x.stageEmails, stages),
    slotEmail: clean(x.slotEmail, 5000, true) || RECRUITMENT_DEFAULTS.slotEmail,
    applicantLink: x.applicantLink !== false,
    candidateMonths: monthsOr(x.candidateMonths, RECRUITMENT_DEFAULTS.candidateMonths),
    poolMonths: monthsOr(x.poolMonths, RECRUITMENT_DEFAULTS.poolMonths),
    cvReading: x.cvReading === 'manual' ? 'manual' : 'auto',
    blindScreening: x.blindScreening === true,
    deleteRules: validDeleteRules(x.deleteRules),
  }
}
function validDeleteRules(v: unknown): DeleteRules {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const d = RECRUITMENT_DEFAULTS.deleteRules
  return { manual: x.manual !== false, unsuccessfulMonths: monthsOr(x.unsuccessfulMonths, d.unsuccessfulMonths), withdrawnMonths: monthsOr(x.withdrawnMonths, d.withdrawnMonths), waitForClose: x.waitForClose !== false }
}
/** 0 (keep until deleted by hand) or 3 to 120 months. */
const monthsOr = (v: unknown, d: number) => { const n = Math.round(Number(v)); return v === undefined || v === null || v === '' || !Number.isFinite(n) ? d : n <= 0 ? 0 : Math.min(120, Math.max(3, n)) }
function validStageEmails(v: unknown, stages: Stage[]): Recruitment['stageEmails'] {
  const x = (v && typeof v === 'object' ? v : RECRUITMENT_DEFAULTS.stageEmails) as Record<string, unknown>
  const out: Recruitment['stageEmails'] = {}
  for (const st of stages) {
    const e = (x[st.key] ?? null) as { on?: unknown; text?: unknown; more?: unknown } | null
    const text = clean(e?.text, 5000, true)
    const more = (Array.isArray(e?.more) ? e.more : []).slice(0, 10)
      .map((v, i) => ({ name: clean((v as { name?: unknown })?.name, 60) || `Version ${i + 2}`, text: clean((v as { text?: unknown })?.text, 5000, true) }))
      .filter((v) => v.text)
    if (text || more.length) out[st.key] = { on: e?.on === true, text, ...(more.length ? { more } : {}) }
  }
  return out
}

// ---------- what employers may use: AI, messages, phone alerts ----------

export const AI_TASKS = ['screen', 'reply', 'schedule', 'chase', 'brief'] as const
export const AI_MODES = ['off', 'suggest', 'approve', 'auto'] as const
export const PHONE_EVENTS = ['shared', 'booking', 'reply', 'offer'] as const
export type AiTask = (typeof AI_TASKS)[number]
export type AiMode = (typeof AI_MODES)[number]
type PhoneEvent = (typeof PHONE_EVENTS)[number]

/**
 * The team's rules for the employer portal. Employers choose their own settings inside these:
 * an AI task's mode up to the most allowed, their own tone and quiet hours when allowed, and so on.
 */
export interface EmployerPortal {
  ai: { on: boolean; readAdverts: boolean; tasks: Record<AiTask, AiMode>; approveEmails: boolean; dailyLimit: number; tone: 'warm' | 'formal' | 'brief'; ownTone: boolean }
  messages: { on: boolean }
  phone: { on: boolean; whatsapp: boolean; sms: boolean; events: Record<PhoneEvent, boolean> }
  quiet: { on: boolean; from: string; to: string; weekends: boolean; ownHours: boolean }
  summary: { on: boolean; freq: 'instant' | 'daily' | 'weekly'; at: string }
  previews: { careers: boolean; scorecards: boolean; offers: boolean; integrations: boolean }
}

const EP_DEFAULTS: EmployerPortal = {
  ai: { on: true, readAdverts: true, tasks: { screen: 'approve', reply: 'approve', schedule: 'approve', chase: 'approve', brief: 'auto' }, approveEmails: true, dailyLimit: 50, tone: 'warm', ownTone: true },
  messages: { on: true },
  phone: { on: false, whatsapp: true, sms: true, events: { shared: true, booking: true, reply: true, offer: true } },
  quiet: { on: false, from: '19:00', to: '07:00', weekends: true, ownHours: true },
  summary: { on: true, freq: 'instant', at: '08:00' },
  previews: { careers: true, scorecards: true, offers: true, integrations: true },
}
export const AI_LIMITS = [20, 50, 100, 250]

/** The employer portal rules, every value checked and filled in from the defaults. */
export function employerPolicy(raw: unknown): EmployerPortal {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, unknown>>
  const d = EP_DEFAULTS
  const bool = (x: unknown, def: boolean) => (typeof x === 'boolean' ? x : def)
  const one = <T extends string>(x: unknown, list: readonly T[], def: T): T => (list.includes(x as T) ? (x as T) : def)
  const time = (x: unknown, def: string) => (typeof x === 'string' && /^([01]\d|2[0-3]):00$/.test(x) ? x : def)
  const ai = v.ai ?? {}, ph = v.phone ?? {}, q = v.quiet ?? {}, sm = v.summary ?? {}, pv = v.previews ?? {}
  const tasks = (ai.tasks ?? {}) as Record<string, unknown>
  const events = (ph.events ?? {}) as Record<string, unknown>
  return {
    ai: {
      on: bool(ai.on, d.ai.on), readAdverts: bool(ai.readAdverts, d.ai.readAdverts),
      tasks: Object.fromEntries(AI_TASKS.map((k) => [k, one(tasks[k], AI_MODES, d.ai.tasks[k])])) as Record<AiTask, AiMode>,
      approveEmails: bool(ai.approveEmails, d.ai.approveEmails), dailyLimit: AI_LIMITS.includes(Number(ai.dailyLimit)) ? Number(ai.dailyLimit) : d.ai.dailyLimit,
      tone: one(ai.tone, ['warm', 'formal', 'brief'] as const, d.ai.tone), ownTone: bool(ai.ownTone, d.ai.ownTone),
    },
    messages: { on: bool(v.messages?.on, d.messages.on) },
    phone: { on: bool(ph.on, d.phone.on), whatsapp: bool(ph.whatsapp, d.phone.whatsapp), sms: bool(ph.sms, d.phone.sms),
      events: Object.fromEntries(PHONE_EVENTS.map((k) => [k, bool(events[k], d.phone.events[k])])) as Record<PhoneEvent, boolean> },
    quiet: { on: bool(q.on, d.quiet.on), from: time(q.from, d.quiet.from), to: time(q.to, d.quiet.to), weekends: bool(q.weekends, d.quiet.weekends), ownHours: bool(q.ownHours, d.quiet.ownHours) },
    summary: { on: bool(sm.on, d.summary.on), freq: one(sm.freq, ['instant', 'daily', 'weekly'] as const, d.summary.freq), at: time(sm.at, d.summary.at) },
    previews: { careers: bool(pv.careers, d.previews.careers), scorecards: bool(pv.scorecards, d.previews.scorecards), offers: bool(pv.offers, d.previews.offers), integrations: bool(pv.integrations, d.previews.integrations) },
  }
}
