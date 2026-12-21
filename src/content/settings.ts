// Site-wide settings, editable in the portal under Website → Site settings.
// The values here are the defaults; the portal's published values replace them
// at the next build (see cms.ts).
import { fromCms } from './cms'
import { pageArchived, sitePath } from './archive'

export interface NavItem {
  label: string
  href: string
  visible: boolean
}

export const defaultSettings = {
  identity: {
    /** Used in titles, structured data and the footer. */
    name: 'Avenyra Global',
    /** The wordmark beside the logo: first word, then the accented word. */
    wordmarkLead: 'Avenyra',
    wordmarkAccent: 'Global',
    tagline: 'New Avenues. Shared Growth.',
    /** One line under the logo in the footer. */
    footerBlurb: 'Human resource outsourcing, recruitment and workforce solutions.',
    themeColor: '#271e60',
  },
  contact: {
    phone: '+254 753 590 369',
    email: 'info@avenyraglobal.com',
    location: 'Nairobi, Kenya',
    /** Town for structured data and the address line. */
    city: 'Nairobi',
    /** Two-letter country code for structured data. */
    countryCode: 'KE',
    /** International number for WhatsApp, digits only (e.g. 254753590369). Empty hides the button. */
    whatsapp: '',
    hours: '',
    /** A Google Maps link for the office. Empty hides the map link. */
    mapUrl: '',
  },
  social: {
    linkedin: '',
    facebook: '',
    x: '',
    instagram: '',
    youtube: '',
    tiktok: '',
  },
  /** The social links floating at the side of the page (Website → Site settings → Social links). */
  socialBar: {
    enabled: true,
    /** left or right */
    side: 'right',
    /** home: the home page only; all: every page */
    pages: 'home',
    /** Also on phones (smaller, lower down). */
    phones: false,
    /** Read out by screen readers and shown when hovering. */
    label: 'Follow us',
    /** The order the networks appear in, here and in the footer. */
    order: ['linkedin', 'facebook', 'instagram', 'x', 'youtube', 'tiktok'],
  },
  announcement: {
    enabled: false,
    text: '',
    linkLabel: '',
    linkUrl: '',
    /** brand, dark or warning */
    tone: 'brand',
  },
  navigation: {
    items: [
      { label: 'Home', href: '/', visible: true },
      { label: 'About Us', href: '/about', visible: true },
      { label: 'Our Services', href: '/services', visible: true },
      { label: 'Industries', href: '/industries', visible: true },
      { label: 'Jobs', href: '/jobs', visible: true },
      { label: 'Talent Pool', href: '/talent-pool', visible: true },
      { label: 'Careers', href: '/careers', visible: false },
      { label: 'Insights', href: '/insights', visible: true },
      { label: 'Contact Us', href: '/contact', visible: true },
    ] as NavItem[],
    ctaLabel: 'Request a Consultation',
    ctaHref: '/contact?enquiry=consultation',
  },
  footer: {
    ctaEnabled: true,
    ctaEyebrow: 'Let’s talk',
    ctaTitle: 'Ready to build your team in Kenya?',
    ctaText:
      'Tell us which roles you need, how your team will work and where you need support. We will help you shape the right recruitment, staffing and workforce management approach.',
    ctaButton: 'Request a Solution',
    ctaHref: '/contact?enquiry=consultation',
    /** Shown after © year. */
    copyright: 'Avenyra Global. All rights reserved.',
    showVersion: true,
    companyLinks: [
      { label: 'About', href: '/about', visible: true },
      { label: 'Industries', href: '/industries', visible: true },
      { label: 'Careers', href: '/careers', visible: true },
      { label: 'Jobs', href: '/jobs', visible: true },
      // Careers leads to the talent pool; the footer keeps to the main pages.
      { label: 'Talent Pool', href: '/talent-pool', visible: false },
      { label: 'Insights', href: '/insights', visible: true },
      { label: 'Contact', href: '/contact', visible: true },
    ] as NavItem[],
  },
  seo: {
    /** The home page's full title. */
    homeTitle: 'Avenyra Global | HR Services, Recruitment & Payroll in Kenya',
    /** Added after each page's title: "About Us | Avenyra Global". */
    titleSuffix: 'Avenyra Global',
    /** Verification codes from Google Search Console and Bing Webmaster Tools. */
    googleVerification: '',
    bingVerification: '',
    /** Off: search engines are asked not to index any page (for a staging site). */
    allowIndexing: true,
  },
  analytics: {
    /** GoatCounter code (the part before .goatcounter.com). Empty turns visit counting off. */
    goatcounter: 'avenyra',
  },
  pages: {
    /** Switch whole sections of the site off. A switched-off page is left out of menus and the sitemap. */
    industries: true,
    careers: true,
    insights: true,
    releases: true,
  },
  forms: {
    enquiryTypes: ['Request a consultation', 'Service enquiry', 'Partnership', 'Careers', 'General enquiry'],
    headcountBands: ['1 person', '2 to 5', '6 to 20', '21 to 50', 'More than 50'],
    careerFields: ['Human Resources', 'Finance & Payroll', 'Administration', 'Healthcare', 'Engineering', 'Hospitality', 'General'],
    employmentTypes: ['Permanent', 'Contract', 'Temporary', 'Internship'],
    qualifications: ['Secondary education', 'Certificate', 'Diploma', 'Bachelor’s degree', 'Postgraduate degree', 'Other'],
    experienceBands: ['Less than 1 year', '1 to 3 years', '4 to 7 years', '8 to 12 years', 'More than 12 years'],
    enquiryTitle: 'Send an enquiry',
    /** Shown above the reference number after a form is sent. */
    enquiryThanks: 'Thank you. Your enquiry has been sent.',
    cvThanks: 'Thank you. Your CV has been received.',
  },
}

export type SiteSettings = typeof defaultSettings

export const settings: SiteSettings = fromCms('settings', defaultSettings)

/** Visible items only. */
export const visible = (items: NavItem[]) => items.filter((i) => i.visible !== false && i.label && i.href)

/** Whether a site path is on the website: not in a section switched off here, and not archived (Website → Archive). */
export function pageEnabled(path: string) {
  const first = sitePath(path).split(/[/?#]/)[1]
  // Jobs and the talent pool belong to the Careers section.
  const section = (first === 'jobs' || first === 'talent-pool' ? 'careers' : first) as keyof SiteSettings['pages']
  return settings.pages[section] !== false && !pageArchived(path)
}

/** Social profiles that have a link, in the order chosen in the portal. */
const rank = (k: string) => { const i = (settings.socialBar?.order ?? []).indexOf(k); return i < 0 ? 99 : i }
export const socialLinks = (Object.entries(settings.social) as [keyof SiteSettings['social'], string][])
  .filter(([, url]) => /^https?:\/\//.test(url))
  .sort((a, b) => rank(a[0]) - rank(b[0]))
  .map(([network, url]) => ({ network, url }))

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`
export const whatsappHref = (n: string) => `https://wa.me/${n.replace(/\D/g, '')}`
