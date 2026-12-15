// Company text used across pages. Editable in the portal under Website →
// Company; contact details, menus and form options live in settings.ts.
import { fromCms } from './cms'
import { customPages } from './blocks'
import { linkLive } from './live'
import { pageEnabled, settings, telHref, visible, type NavItem } from './settings'

const defaults = {
  eyebrow: "Human Capital · Workforce · Technology Advisory · Kenya",
  headline: "Build and manage high-performing teams in Kenya.",
  hero:
    "Avenyra helps Kenyan and international organizations recruit, support and manage Kenyan talent through recruitment, remote staffing, HR outsourcing, payroll coordination and partner-enabled EOR support.",
  description:
    "Avenyra Global is a human resource outsourcing, recruitment and workforce solutions company. The firm works with businesses, institutions, government organisations, NGOs and people seeking employment.",
  metaDescription:
    "Avenyra Global is an HR services company in Nairobi, Kenya: HR outsourcing, recruitment, payroll, temporary staffing and HR compliance for employers in Kenya and abroad.",
  principles: [
    {
      title: "People First.",
      text: "Workforce decisions affect livelihoods. Candidates, employees and managers are treated with respect and clarity.",
    },
    {
      title: "Practical Solutions.",
      text: "Support is shaped around how an organisation actually works, the roles it needs and the processes it already has.",
    },
    {
      title: "Sustainable Growth.",
      text: "Services are designed so they can continue as teams, locations and requirements change.",
    },
  ],

  differentiators: [
    {
      title: "Integrated HR Solutions.",
      text: "Outsourcing, recruitment, payroll and workforce support can be commissioned together or separately, with one conversation about how the work fits.",
    },
    {
      title: "Flexible Service Delivery.",
      text: "The scope follows the organisation’s size, locations and the activities it wants a partner to carry.",
    },
    {
      title: "Professional Service Approach.",
      text: "Each assignment has an agreed scope, a reporting rhythm and a named point of contact.",
    },
    {
      title: "People-Centred Focus.",
      text: "Processes support people at work. When a matter needs a careful conversation, the process makes room for it.",
    },
  ],

  process: [
    {
      step: "01",
      title: "Understand",
      text: "We understand your organisation’s workforce needs.",
    },
    {
      step: "02",
      title: "Plan",
      text: "We develop an appropriate service approach.",
    },
    {
      step: "03",
      title: "Deliver",
      text: "We implement the agreed HR and recruitment solutions.",
    },
    {
      step: "04",
      title: "Support",
      text: "We provide ongoing communication and support.",
    },
  ],

  values: [
    {
      title: "Integrity",
      text: "We say what the work includes, keep confidence where it is required, and do not overstate what we can do.",
    },
    {
      title: "Professionalism",
      text: "Clients and candidates should experience orderly communication, careful records and a respectful manner.",
    },
    {
      title: "People First",
      text: "The person affected by a decision is kept in view, whether they are a hiring manager, an employee or a candidate.",
    },
    {
      title: "Excellence",
      text: "Routine work is done properly. Advice is considered before it is given.",
    },
    {
      title: "Innovation",
      text: "We look for clearer ways to handle workforce administration without adding process for its own sake.",
    },
    {
      title: "Collaboration",
      text: "Good workforce outcomes depend on working with managers, employees and partner organisations.",
    },
  ],
}

export const defaultCompany = defaults

const doc = fromCms('company', defaults)

export const company = {
  name: settings.identity.name,
  tagline: settings.identity.tagline,
  eyebrow: doc.eyebrow,
  headline: doc.headline,
  hero: doc.hero,
  description: doc.description,
  metaDescription: doc.metaDescription,
}

export const CONTACT = settings.contact

export const contactDetails = [
  { label: 'Office', value: CONTACT.location, href: '' },
  { label: 'Telephone', value: CONTACT.phone, href: telHref(CONTACT.phone) },
  { label: 'Email', value: CONTACT.email, href: `mailto:${CONTACT.email}` },
]

// Menus leave out what isn't on the website: pages switched off or archived, archived items (live.ts).
const menu = visible(settings.navigation.items).filter((item) => linkLive(item.href))
const extraPages = customPages.filter((p) => p.showInNav).map((p) => ({ label: p.title, href: `/${p.slug}`, visible: true }))
const contactAt = menu.findIndex((item) => item.href === '/contact')

/** The main menu: visible items for sections that are switched on, plus custom pages chosen for it (before Contact). */
export const nav = contactAt >= 0 ? [...menu.slice(0, contactAt), ...extraPages, ...menu.slice(contactAt)] : [...menu, ...extraPages]

/** Footer "Company" links, plus custom pages chosen for the footer. */
export const footerLinks = [
  ...visible(settings.footer.companyLinks).filter((item) => linkLive(item.href)),
  ...customPages.filter((p) => p.showInFooter).map((p) => ({ label: p.title, href: `/${p.slug}`, visible: true })),
]

export const { principles, differentiators, process, values } = doc

export const enquiryTypes = settings.forms.enquiryTypes
export const jobCategories = settings.forms.careerFields
export const employmentTypes = settings.forms.employmentTypes
export const qualifications = settings.forms.qualifications
export const experienceBands = settings.forms.experienceBands

/** A menu entry; a group (Careers) has its pages underneath. */
export interface MenuItem extends NavItem { children?: (NavItem & { note?: string })[] }
const CAREER_PAGES: Record<string, string> = { '/jobs': 'Open vacancies you can apply for', '/talent-pool': 'Share your CV for future roles' }

/**
 * The header menu. Jobs and the Talent Pool sit under one "Careers" entry (which opens the
 * Careers page when it is switched on), wherever the menu settings place them.
 */
export const menuTree: MenuItem[] = (() => {
  const kids = nav.filter((item) => item.href in CAREER_PAGES)
  if (kids.length < 2) return nav
  const careers = settings.navigation.items.find((item) => item.href === '/careers')
  const group: MenuItem = {
    label: careers?.label || 'Careers',
    href: pageEnabled('/careers') ? '/careers' : kids[0].href,
    visible: true,
    children: kids.map((k) => ({ ...k, note: CAREER_PAGES[k.href] })),
  }
  const out: MenuItem[] = []
  for (const item of nav) {
    if (item.href === '/careers') continue
    if (item.href in CAREER_PAGES) { if (item === kids[0]) out.push(group); continue }
    out.push(item)
  }
  return out
})()
