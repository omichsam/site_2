import { listFromCms } from './cms'

export type Industry = {
  slug: string;
  title: string;
  image: string;
  imageAlt: string;
  introduction: string;
  challenges: string[];
  services: string[];
  support: string;
};

export const defaultIndustries: Industry[] = [
  {
    slug: "government-public-sector",
    title: "Government & Public Sector",
    image: "/images/boardroom.jpg",
    imageAlt: "Public sector professionals in a boardroom session",
    introduction:
      "Public institutions need workforce processes that are orderly, documented and fair to applicants and employees.",
    challenges: [
      "Recruitment exercises with a clear audit trail",
      "Contract and project staff working beside established posts",
      "Consistent application of approved procedures",
      "Reporting that a responsible officer can review",
    ],
    services: [
      "Recruitment & Talent Acquisition",
      "Contract & Workforce Management",
      "HR Advisory & Compliance",
      "Payroll Management",
    ],
    support:
      "Where Avenyra Global is commissioned, the scope, the approving officer and the reporting rhythm are agreed before work starts. We do not claim a panel appointment or a public-sector contract unless the organisation has confirmed it.",
  },
  {
    slug: "ngos-development",
    title: "NGOs & Development Organisations",
    image: "/images/team-computers.jpg",
    imageAlt: "African professionals working together at computers",
    introduction:
      "Development organisations often employ a mix of continuing staff, project staff and short assignments tied to funding cycles.",
    challenges: [
      "Recruiting to project timelines",
      "Keeping assignment end dates visible",
      "Inducting people who join mid-project",
      "Maintaining records that donors or boards may ask to see",
    ],
    services: [
      "Recruitment & Talent Acquisition",
      "Contract & Workforce Management",
      "Temporary Staffing",
      "Training & Development",
    ],
    support:
      "Support is scoped to the roles and locations the organisation names. Workforce activity is reported to the named contact. Past client relationships are not implied.",
  },
  {
    slug: "financial-services",
    title: "Banking & Financial Services",
    image: "/images/banking-professional.jpg",
    imageAlt: "A smiling banking professional at her desk",
    introduction:
      "Banks and other financial organisations depend on accurate administration and careful handling of employee information.",
    challenges: [
      "Confidential handling of employee and candidate data",
      "Roles that require a documented selection process",
      "Payroll accuracy for varied allowances",
      "Cover for specialist teams during peaks or absence",
    ],
    services: [
      "Recruitment & Talent Acquisition",
      "HR Outsourcing",
      "Payroll Management",
      "Temporary Staffing",
    ],
    support:
      "We agree confidentiality expectations, the systems we may use, and which checks the organisation itself will carry out before a person starts.",
  },
  {
    slug: "healthcare",
    title: "Healthcare & Medical Services",
    image: "/images/nurse.jpg",
    imageAlt: "A smiling nurse in blue scrubs with a stethoscope",
    introduction:
      "Healthcare employers need workforce support that respects professional duties, shift patterns and the sensitivity of the workplace.",
    challenges: [
      "Filling shifts and time-limited cover without confusing the terms",
      "Keeping credentials and start requirements with the employing organisation",
      "Supervisors who have little time for administration",
      "Consistent handling of joiners and leavers",
    ],
    services: [
      "Temporary Staffing",
      "Recruitment & Talent Acquisition",
      "HR Outsourcing",
      "Contract & Workforce Management",
    ],
    support:
      "Clinical privileging, licensing and fitness-to-practise decisions stay with the healthcare organisation and the relevant regulator. Avenyra Global handles the agreed recruitment or administration steps around those decisions.",
  },
  {
    slug: "construction-engineering",
    title: "Construction & Engineering",
    image: "/images/construction.jpg",
    imageAlt: "A site technician in a hard hat working on electrical fittings",
    introduction:
      "Construction and engineering work moves with projects, sites and contracts. The workforce often does too.",
    challenges: [
      "Project staff whose dates follow the programme",
      "Site-based onboarding and role clarity",
      "Payroll inputs from different sites",
      "Demobilisation when a package of work ends",
    ],
    services: [
      "Contract & Workforce Management",
      "Recruitment & Talent Acquisition",
      "Payroll Management",
      "Temporary Staffing",
    ],
    support:
      "Assignments are recorded against the project, site and manager the organisation names. End dates are tracked so demobilisation is planned rather than discovered.",
  },
  {
    slug: "manufacturing-logistics",
    title: "Manufacturing & Logistics",
    image: "/images/warehouse-worker.jpg",
    imageAlt: "A warehouse worker in a safety vest carrying boxes",
    introduction:
      "Manufacturing and logistics employers often need both a stable core team and extra hands when volume changes.",
    challenges: [
      "Shift cover and seasonal volume",
      "Clear duties for temporary workers",
      "Attendance information that payroll can trust",
      "Supervisors balancing production with people administration",
    ],
    services: [
      "Temporary Staffing",
      "Payroll Management",
      "HR Outsourcing",
      "Training & Development",
    ],
    support:
      "Cover is briefed around the shift, the site and the duties. Attendance and pay inputs follow the cut-off the organisation sets.",
  },
  {
    slug: "hospitality-retail",
    title: "Hospitality & Retail",
    image: "/images/chef-kitchen.jpg",
    imageAlt: "A chef cooking over a flame in a restaurant kitchen",
    introduction:
      "Hospitality and retail teams change with trading hours, seasons and outlets. People processes need to keep up without becoming heavy.",
    challenges: [
      "Hiring for customer-facing roles at pace",
      "Several outlets with different managers",
      "Temporary cover for peak periods",
      "Consistent induction across sites",
    ],
    services: [
      "Recruitment & Talent Acquisition",
      "Temporary Staffing",
      "Training & Development",
      "Payroll Management",
    ],
    support:
      "We work to the outlets and roles in scope, and we keep hiring managers informed of who has been shortlisted or proposed for cover.",
  },
  {
    slug: "smes-corporates",
    title: "SMEs & Corporate Organisations",
    image: "/images/lagos-meeting.jpg",
    imageAlt: "A team meeting around a table in a bright office",
    introduction:
      "Growing companies and established corporates both need a people function that matches their stage, not a template copied from somewhere else.",
    challenges: [
      "A founder or finance lead carrying HR alongside another job",
      "A first layer of proper employee records",
      "Hiring for roles the organisation has not recruited before",
      "Several departments that need one coherent approach",
    ],
    services: [
      "HR Outsourcing",
      "Recruitment & Talent Acquisition",
      "HR Advisory & Compliance",
      "Employee Benefits Administration",
    ],
    support:
      "The service can start with a narrow scope and widen when the organisation is ready. What is in scope is written down either way.",
  },
];

const blankIndustry: Industry = { slug: '', title: '', image: '/images/boardroom.jpg', imageAlt: '', introduction: '', challenges: [], services: [], support: '' }

/** Industries from the portal (Website → Industries), or the list above. */
export const industries: Industry[] = listFromCms('industries', __PUBLISHED__.industries ? [] : defaultIndustries, blankIndustry).filter((i) => i.slug && i.title)
