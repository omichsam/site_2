// The words and photos on each page that are not part of a list elsewhere
// (services, industries, articles…). Editable in the portal under Website →
// Pages. A page reads its copy as `copy.about.hero.title`; the portal's
// published text replaces the defaults below at the next build, field by field.
import { fromCms } from './cms'

/** A heading block: small label, heading and one line beside it. */
export interface Head { eyebrow: string; title: string; text: string }
export interface Hero { eyebrow: string; title: string; lede: string; image: string; imageAlt: string; badgeTitle: string; badgeDetail: string }
export interface Pic { src: string; alt: string }
export interface Step { step: string; title: string; text: string }

const defaults = {
  home: {
    hero: {
      ctaPrimary: 'Discuss Your Workforce Needs',
      ctaPrimaryShort: 'Discuss Your Needs',
      ctaPrimaryLink: '/contact?enquiry=consultation',
      ctaSecondary: 'Explore Our Solutions',
      ctaSecondaryShort: 'Our Solutions',
      ctaSecondaryLink: '/services',
      audience: 'Serving businesses, institutions, NGOs and people seeking work.',
    },
    showcase: {
      title: 'How we support you',
      chip: 'Nairobi, Kenya',
      foot: 'Four pillars · One Kenya-based partner',
      link: 'All solutions',
    },
    strip: ['Global Workforce', 'Remote Teams', 'Human Capital & HR', 'Workforce Technology'],
    about: {
      eyebrow: 'Who We Are',
      title: 'Building better workplaces through people-centred solutions.',
      text: 'People are the foundation of every successful organisation. Managing a workforce requires more than filling positions; it requires the right people, effective processes and professional human resource support.',
      link: 'More about Avenyra Global',
      photo: { src: '/images/team-high-five.jpg', alt: 'Colleagues celebrating with a high five over a laptop' },
      inset: { src: '/images/professional.jpg', alt: 'An African professional seated by an office window' },
      badgeTitle: 'People first',
      badgeDetail: 'Respect and clarity at every step',
    },
    services: {
      eyebrow: 'Our Services',
      title: 'Four integrated workforce solutions. One Kenya-based partner.',
      text: 'Engage one pillar, or combine them around how your team will work in Kenya.',
    } as Head,
    whyKenya: {
      show: true,
      eyebrow: 'Why Kenya',
      title: 'Why global organizations build teams in Kenya.',
      photo: { src: '/images/nairobi-skyline.jpg', alt: 'The Nairobi skyline' },
      items: [
        { title: 'A growing talent base', text: 'Kenya offers a diverse, skilled workforce across many professional sectors.' },
        { title: 'Strong regional connections', text: 'Nairobi is a major hub for business and innovation in East Africa.' },
        { title: 'Local understanding matters', text: 'Experienced local coordination helps teams navigate the operating context.' },
      ],
    },
    why: {
      eyebrow: 'Why Avenyra Global',
      title: 'Support shaped around how your organisation works.',
      photo: { src: '/images/team-portrait.jpg', alt: 'A team of African professionals standing together in their office' },
      photoTag: 'Based in Nairobi',
      photoTitle: 'Your workforce deserves the right support.',
      photo2: { src: '/images/warehouse-boxes.jpg', alt: 'A warehouse worker in a safety vest stacking boxes' },
      noteTitle: 'One partner',
      noteText: 'Outsourcing, recruitment, payroll and workforce support, together or separately.',
    },
    industries: {
      eyebrow: 'Industries',
      title: 'Supporting organisations across diverse industries.',
      text: 'Workforce support for the shifts, sites, projects and procedures each sector runs on.',
    } as Head,
    process: {
      eyebrow: 'How We Work',
      title: 'A simple approach. Meaningful results.',
      text: 'Four clear stages, from understanding your workforce needs to ongoing support.',
    } as Head,
    careers: {
      eyebrow: 'Careers',
      title: 'Talent creates possibilities. Opportunities create futures.',
      text: 'We connect talented individuals with organisations seeking capable, motivated and skilled professionals. Register your CV and we will be in touch when a suitable role is approved for publication.',
      ctaPrimary: 'Explore Job Opportunities',
      ctaPrimaryShort: 'View Jobs',
      ctaSecondary: 'Submit Your CV',
      ctaSecondaryShort: 'Submit CV',
      photos: [
        { src: '/images/cafe-paperwork.jpg', alt: 'A professional reviewing paperwork at a table' },
        { src: '/images/phone-smile.jpg', alt: 'A young professional smiling at her phone' },
        { src: '/images/remote-work.jpg', alt: 'A professional smiling at her laptop' },
      ] as Pic[],
      badge: 'CVs kept private',
    },
    portals: {
      eyebrow: 'Sign in',
      title: 'Your portal with Avenyra',
      text: 'One place for candidates, clients and our team.',
      applicant: { title: 'Job seekers', text: 'Track applications and apply in a few clicks.', cta: 'Sign in or join', note: 'One-click sign-in by email.' },
      client: { title: 'Employers', text: 'Follow vacancies and review shortlists.', cta: 'Sign in or sign up', note: 'New employers are confirmed within a working day.' },
      recruiter: { title: 'Avenyra team', text: 'Vacancies, interviews and the inbox.', cta: 'Staff sign-in', note: 'For Avenyra staff accounts.' },
    },
    insights: { eyebrow: 'Insights', title: 'Practical notes on people and work.', link: 'All insights', count: 3 },
  },

  about: {
    hero: {
      eyebrow: 'About Avenyra Global',
      title: 'A people-centred workforce partner.',
      lede: 'Avenyra Global works with organisations that need practical human resource support, and with people looking for work that suits their skills.',
      image: '/images/colleagues.jpg',
      imageAlt: 'Three colleagues talking around a meeting table',
      badgeTitle: 'Based in Nairobi',
      badgeDetail: 'Serving Kenya and beyond',
    } as Hero,
    who: {
      eyebrow: 'Who We Are',
      title: 'Flexible, dependable HR support.',
      text: 'People are the foundation of every successful organisation. Managing a workforce requires more than filling positions; it requires the right people, effective processes and professional human resource support.',
      photos: [
        { src: '/images/small-team.jpg', alt: 'A small team meeting in a modern office' },
        { src: '/images/reading-group.jpg', alt: 'Three colleagues reading through documents together' },
        { src: '/images/laptop-lounge.jpg', alt: 'A professional working on a laptop in a lounge' },
      ] as Pic[],
    },
    vision: {
      eyebrow: 'Our Vision',
      title: 'Workplaces where people can do good work.',
      text: 'Organisations in which people are supported properly, and workforce decisions are made with care, clarity and a record that stands up to review.',
      image: '/images/cafe-reading.jpg',
    },
    mission: {
      eyebrow: 'Our Mission',
      title: 'Practical support for people and organisations.',
      text: 'To provide human resource outsourcing, recruitment and workforce solutions that help organisations attract capable people, manage them well and pursue their objectives.',
      image: '/images/team-standing.jpg',
    },
    values: {
      eyebrow: 'Our Core Values',
      title: 'Six values behind every engagement.',
      text: 'How clients, candidates and employees should experience working with us.',
    } as Head,
    commitment: {
      eyebrow: 'Our Commitment',
      title: 'A professional service approach.',
      text: 'An agreed scope, respectful treatment of candidates and employees, and communication that a client can follow.',
      photo: { src: '/images/sofa-laptop.jpg', alt: 'A professional working on her laptop on an office sofa' },
      badgeTitle: 'Agreed scope',
      badgeDetail: 'Written down before work starts',
      link: 'Talk to our team',
    },
  },

  services: {
    hero: {
      eyebrow: 'Our Services',
      title: 'Hire Kenyan talent. Build your team. Support your growth.',
      lede: 'Avenyra Global helps international businesses access Kenyan talent and establish the workforce support needed to grow. From recruiting individual professionals to building dedicated remote teams, we bring together talent acquisition, employment coordination, HR operations and workforce technology.',
      image: '/images/women-team.jpg',
      imageAlt: 'A team of professionals standing together in their office',
      badgeTitle: 'Four pillars',
      badgeDetail: 'Engage one, or combine them',
    } as Hero,
    pillarNote: 'Our four service pillars can be engaged individually or combined around your business needs.',
    idealForLabel: 'Ideal for:',
    servicesLabel: 'Services:',
    explore: 'Explore',
    process: {
      eyebrow: 'How Every Engagement Runs',
      title: 'Understand, plan, deliver, support.',
      text: 'Each assignment has an agreed scope, a reporting rhythm and a named point of contact.',
    } as Head,
  },

  serviceDetail: {
    badgeDetail: 'Scoped and agreed in writing',
    pillarEyebrow: 'Service Pillar',
    discussPillar: 'Discuss This Solution',
    discussService: 'Discuss This Service',
    allSolutions: 'All Solutions',
    overview: 'Overview',
    serviceOverviewTitle: 'What the service covers.',
    includesTitle: 'Our services include',
    idealForTitle: 'Ideal for',
    activitiesTitle: 'Typical activities',
    benefitsTitle: 'What it changes for you',
    deliveryTitle: 'How it is delivered',
    sectorsTitle: 'Often used in',
    inPillarEyebrow: 'Services in this pillar',
    inPillarTitle: 'Commission one service, or the whole pillar.',
    otherPillarsEyebrow: 'Other Solutions',
    otherPillarsTitle: 'Combine pillars into one managed programme.',
    siblingsTitle: 'Combine services into one managed programme.',
    pillarsEyebrow: 'Service Pillars',
    pillarsTitle: 'Explore the wider workforce support.',
    learnMore: 'Learn more',
  },

  industries: {
    hero: {
      eyebrow: 'Industries',
      title: 'Supporting organisations across diverse industries.',
      lede: 'Each sector runs on different shifts, sites, procedures and funding cycles. Our support follows the way your sector actually works.',
      image: '/images/meeting-room.jpg',
      imageAlt: 'A team meeting around a table in a bright meeting room',
      badgeTitle: 'Eight sectors',
      badgeDetail: 'Public, private and non-profit',
    } as Hero,
    sectorLabel: 'Sector',
    challengesTitle: 'Common workforce challenges',
    servicesTitle: 'Services that help',
    cta: 'Discuss your sector',
  },

  careers: {
    hero: {
      eyebrow: 'Careers',
      title: 'Talent creates possibilities. Opportunities create futures.',
      lede: 'We connect talented individuals with organisations seeking capable, motivated and skilled professionals. Only vacancies approved for publication are shown here.',
      image: '/images/smiling-portrait.jpg',
      imageAlt: 'A smiling professional in an office',
      badgeTitle: 'Register your CV',
      badgeDetail: 'Stored privately, never published',
    } as Hero,
    ctaJobs: 'View Current Jobs',
    ctaJobsShort: 'View Jobs',
    ctaCv: 'Submit Your CV',
    ctaCvShort: 'Submit CV',
    jobs: {
      eyebrow: 'Current Opportunities',
      text: 'Every vacancy states its duties, location, employment type and closing date. Temporary roles are always described as temporary.',
      emptyTitle: 'No vacancies are published right now.',
      emptyText: 'Vacancies appear here once the hiring organisation approves them. Register your CV and we will contact you when a suitable role opens.',
      emptyButton: 'Register Your CV',
      emptyLink: 'How to read an opportunity',
      emptyLinkHref: '/insights/how-to-read-an-opportunity',
      apply: 'Apply',
      promises: ['Only roles approved for publication are listed', 'Your CV is never shown on a public page'],
    },
    cv: {
      eyebrow: 'Submit Your CV',
      title: 'Register for future opportunities.',
      text: 'Share a few details about yourself and the work you are looking for. PDF and DOCX files are accepted. Your CV is kept private and is used only for recruitment follow-up.',
      photo: { src: '/images/laptop-floor.jpg', alt: 'A professional working on her laptop' },
    },
    process: {
      eyebrow: 'For Candidates',
      title: 'How our recruitment process works.',
      text: 'A respectful, consistent process for everyone who applies.',
    } as Head,
    steps: [
      { step: '01', title: 'Read the role', text: 'Check the duties, location, employment type and closing date before you apply.' },
      { step: '02', title: 'Apply or register', text: 'Apply for a published vacancy, or register your CV for future opportunities.' },
      { step: '03', title: 'Screening', text: 'Applications are screened against the criteria agreed with the hiring organisation.' },
      { step: '04', title: 'Interview and feedback', text: 'Shortlisted candidates are invited to interview. People formally assessed receive feedback.' },
    ] as Step[],
    fields: {
      eyebrow: 'Career Fields',
      title: 'Where we place people.',
      employmentLabel: 'Employment types:',
    },
    /** The career-field cards. The icon is chosen by matching the title; others get a general icon. */
    fieldCards: [
      { title: 'Human Resources', roles: 'HR officers, generalists, assistants and administrators.' },
      { title: 'Finance & Payroll', roles: 'Payroll officers, accounts assistants and finance clerks.' },
      { title: 'Administration', roles: 'Office administrators, receptionists and data clerks.' },
      { title: 'Healthcare', roles: 'Nurses, clinical officers and healthcare assistants.' },
      { title: 'Engineering', roles: 'Site technicians, engineers and skilled trades.' },
      { title: 'Hospitality', roles: 'Chefs, waiting staff, housekeeping and front office.' },
    ],
  },

  contact: {
    hero: {
      eyebrow: 'Contact',
      title: 'Let’s start a conversation.',
      text: 'Tell us which roles you need, how your team will work and where you need support. We will reply to the email address you provide.',
      image: '/images/nairobi-skyline.jpg',
    },
    intro: {
      eyebrow: 'Get in Touch',
      title: 'Talk to our Nairobi team.',
      text: 'Whether you need one role filled or a full people function, start with a short conversation about your organisation and the support it needs.',
      photo: { src: '/images/laptop-discussion.jpg', alt: 'Two colleagues discussing work over a laptop' },
    },
  },

  insights: {
    eyebrow: 'Insights',
    title: 'Practical notes on people and work.',
    intro: 'Short, practical notes for employers and people looking for work: recruitment, payroll, employment practice and leading teams.',
    featured: 'Featured',
    readFeatured: 'Read the article',
    latest: 'Latest articles',
    all: 'All',
    empty: 'No articles in this topic yet.',
    readMore: 'Read more',
    ctaTitle: 'Need support with this?',
    ctaButton: 'Request a Consultation',
    ctaHref: '/contact?enquiry=consultation',
    moreEyebrow: 'Keep Reading',
    moreTitle: 'More insights',
  },

  legal: {
    privacy: {
      eyebrow: 'Privacy',
      title: 'Privacy Policy',
      paragraphs: [
        'Avenyra Global (“we”) collects the details you choose to submit through the contact form or the CV form. That may include your name, email address, telephone number, organisation, enquiry, and, for candidates, your location, qualification, experience, employment preference and CV.',
        'We use contact enquiries to respond to organisations and individuals. We use candidate information only for recruitment follow-up. CVs are kept private. They are not published, indexed, or shown on any public page.',
        'Do not send information you are not comfortable sharing for that purpose. You may ask us to correct or delete an enquiry or a CV by writing to us and stating that your message is a privacy request, including the email address you used originally.',
        'Data is kept for operational follow-up, and access to enquiries and CVs is limited to the people who handle them.',
        'This website does not sell personal information. It does not place advertising trackers.',
        'When you send the contact form or the CV form, your details (and your CV file, for the CV form) are stored in our private submissions system so the team can reply and follow up, and we email you a confirmation with a reference number. Replies between you and our team are kept with your submission. The system runs on Cloudflare, and emails are delivered by a transactional email provider; both may process data outside Kenya, with safeguards in place. Only the people who handle enquiries and recruitment can see them. We keep submissions for as long as they are needed for follow-up and our records, and delete them, including any CV file, on request.',
        'We count visits with GoatCounter, a privacy-friendly statistics service, and with our own submissions system. They record which pages are viewed, which buttons are clicked and the referring website, without cookies and without identifying you. Your IP address is not stored: our own count keeps only daily totals, and to count each visitor once a day it uses a code that changes every day and cannot be turned back into an address. When you use a form, only the type of enquiry or career field is counted, never what you type.',
      ],
    },
    terms: {
      eyebrow: 'Terms',
      title: 'Terms & Conditions',
      paragraphs: [
        'This website introduces Avenyra Global and provides a way to send an enquiry or a CV. It is not an offer of employment, and it is not a contract for services. A service begins only when the scope has been agreed separately.',
        'Content is provided in good faith. Do not rely on general information on this website as advice for a specific situation.',
        'Vacancies appear only when they are approved for publication. An empty careers list means there is nothing approved at that moment. Submitting a CV does not create an obligation to consider you for a particular role.',
        'You agree not to send unlawful material, malware, or a CV that is not yours to share. You are responsible for the accuracy of what you submit.',
        'These terms will be reviewed by the company’s legal advisers before they are treated as a final legal text.',
      ],
    },
    questions: 'Questions can be sent to',
  },

  releases: {
    eyebrow: 'What’s New',
    title: 'Release notes.',
    intro: 'Each version of this website is named after a place in Kenya, in alphabetical order.',
  },

  notFound: {
    eyebrow: '404',
    title: 'Page not found.',
    text: 'The page you are looking for has moved or does not exist.',
    button: 'Back to home',
  },

  /** Page titles and descriptions for search engines and link previews. */
  jobs: {
    hero: {
      eyebrow: 'Jobs',
      title: 'Find your next role.',
      lede: 'Every vacancy here has been approved by the hiring organisation. Open a role to read the full details, then apply in a few minutes through your applicant account.',
      image: '/images/woman-laptop-office.jpg',
      imageAlt: 'A professional working on a laptop in an office',
      badgeTitle: 'Apply in minutes',
      badgeDetail: 'One-click sign-in by email',
    } as Hero,
    searchLabel: 'Search jobs',
    searchPlaceholder: 'Job title, skill or location',
    allFields: 'All fields',
    emptyTitle: 'No open roles right now',
    emptyText: 'New vacancies are published as soon as they are approved. Join the talent pool and we will contact you when a suitable role opens.',
    noMatch: 'No roles match your search.',
    apply: 'Apply in the portal',
    applyNote: 'You will sign in with a code we email you, then send your application with your saved profile and CV.',
    poolTitle: 'Not the right role yet?',
    poolText: 'Join the talent pool and we will contact you when a role that suits you opens.',
    poolButton: 'Join the talent pool',
  },
  talentPool: {
    eyebrow: 'Talent pool',
    title: 'Join the Avenyra talent pool.',
    text: 'Share your details and CV once. When an organisation asks us for someone with your skills, we contact you first, often before the role is published.',
    benefits: [
      { title: 'Seen first', text: 'Recruiters search the pool before advertising a role.' },
      { title: 'Three short steps', text: 'Your details, your experience, then your CV. About three minutes.' },
      { title: 'You stay in control', text: 'Update or remove your details at any time from your link.' },
    ],
    jobsLink: 'Browse open jobs instead',
  },
  meta: {
    about: { title: 'About Us', description: 'Avenyra Global is a people-centred human resource outsourcing, recruitment and workforce solutions company based in Nairobi.' },
    services: { title: 'Our Services', description: 'Four workforce solutions for hiring in Kenya: global workforce and partner-enabled EOR support, remote staffing, human capital and HR, and workforce technology.' },
    industries: { title: 'Who We Support – Global Workforce Solutions', description: 'Kenyan talent and teams for international and Kenya-based businesses, startups, BPOs, tech firms, professional services, workforce partners and NGOs.' },
    jobs: { title: 'Jobs', description: 'Open vacancies approved for publication by Avenyra Global. Read the full details and apply through your applicant account.' },
    talentPool: { title: 'Talent Pool', description: 'Join the Avenyra Global talent pool: share your details and CV once and we will contact you when a suitable role opens.' },
    careers: { title: 'Careers', description: 'View vacancies approved for publication by Avenyra Global, or register your CV for future opportunities in Kenya.' },
    insights: { title: 'Insights', description: 'Practical notes on HR management, recruitment, employment practices, payroll, career development and leadership.' },
    contact: { title: 'Contact Us', description: 'Start a conversation with Avenyra Global about human resource, recruitment and payroll support. Based in Nairobi, Kenya.' },
    privacy: { title: 'Privacy Policy', description: 'How Avenyra Global handles enquiries, candidate details and CVs submitted through this website.' },
    terms: { title: 'Terms & Conditions', description: 'The terms that apply to using the Avenyra Global website, including its content, enquiry and CV forms, and links to other sites.' },
    releases: { title: 'What’s New', description: 'Release notes for the Avenyra Global website. Each version is named after a place in Kenya.' },
  },
}

export type SiteCopy = typeof defaults
export const defaultCopy = defaults

/** Each page's copy is its own document in the portal: copy.home, copy.about… */
export const copy: SiteCopy = Object.fromEntries(
  Object.entries(defaults).map(([page, value]) => [page, fromCms(`copy.${page}`, value)]),
) as SiteCopy
