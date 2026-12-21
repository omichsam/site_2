// The built-in role library: suggestions for common jobs, used when no AI key is set up
// (and whenever the AI can't be reached). Matching is by words in the job title; the vacancy's text
// counts only when it clearly points at one kind of job. What the draft already says comes first:
// suggestions fill in what it doesn't have (libraryDescribe).
import type { QuestionType } from './settings'
import { parseJobText } from './job-parse'

export type Level = 'entry' | 'intermediate' | 'senior'
export interface SuggestedQuestion {
  label: string; type: QuestionType; options: string[]; required: boolean; preferred: string; why: string
  followUp?: { label: string; type: QuestionType; options: string[]; equals: string } | null
}
interface Family {
  key: string; match: RegExp; field: string; department: string; employmentType: string
  summary: string; skills: string[]; responsibilities: string[]; qualifications: string[]; experience: string; competencies: string[]
  questions: SuggestedQuestion[]
}

const q = (label: string, type: QuestionType, why: string, options: string[] = [], extra: Partial<SuggestedQuestion> = {}): SuggestedQuestion =>
  ({ label, type, options, required: true, preferred: '', why, ...extra })

const FAMILIES: Family[] = [
  {
    // Graduate, trainee and intern posts. With a profession in the title too ("Accounts Graduate
    // Trainee"), familyOf takes the profession's content with this family's experience and questions.
    // No employment type: a graduate post may be permanent, a contract or an internship.
    key: 'trainee', match: /\b(graduate|trainee|intern|internship|apprentice(ship)?|attach(é|e|ment)|fresh graduate)s?\b/i, field: 'General', department: '', employmentType: '',
    summary: 'A structured programme for recent graduates: learn on the job, with mentoring and real responsibility from the start.',
    skills: ['Written and spoken communication', 'Microsoft Office or Google Workspace', 'Teamwork', 'Problem solving', 'Time management'],
    responsibilities: ['Learn the business through placements across teams', 'Contribute to real projects with guidance from a mentor', 'Complete the programme’s training and development activities', 'Prepare short reports and presentations on your work', 'Take part in regular performance check-ins'],
    qualifications: ['A recently completed diploma or degree', 'Good written and spoken English', 'Good computer skills'],
    experience: 'No prior full-time work experience is needed.',
    competencies: ['Eagerness to learn', 'Initiative', 'Communication', 'Integrity'],
    questions: [
      q('When did you complete your studies?', 'date', 'Checks the programme’s graduation window.'),
      q('What did you study, and at which institution?', 'text', 'Shows the background they bring.'),
      q('Why do you want to join this programme?', 'long', 'Motivation is the best signal for a trainee.'),
      q('Tell us about a project, attachment or activity you are proud of.', 'long', 'Evidence of initiative without work experience.'),
      q('Can you work from either of the programme’s locations?', 'yesno', 'Placements may be in more than one place.', [], { required: false }),
    ],
  },
  {
    key: 'payroll', match: /payroll|salar(y|ies) admin/i, field: 'Finance & Payroll', department: 'Finance', employmentType: 'Permanent',
    summary: 'Run accurate, on-time payroll and keep every statutory deduction compliant.',
    skills: ['Payroll processing', 'PAYE and statutory deductions (NSSF, SHIF, Housing Levy)', 'Payroll reconciliation', 'Payroll systems', 'Advanced Excel', 'Confidentiality'],
    responsibilities: ['Process monthly payroll accurately and on time', 'Calculate and remit PAYE, NSSF, SHIF and Housing Levy', 'Reconcile payroll to the general ledger every month', 'Answer employee payroll queries', 'Prepare payroll reports and P9 forms', 'Keep payroll records up to date and confidential'],
    qualifications: ['Degree or diploma in Accounting, Finance or a related field', 'CPA (part or full qualification) is an advantage', 'Good working knowledge of Kenyan tax and labour laws'],
    experience: 'At least 2 years of hands-on payroll processing.',
    competencies: ['Attention to detail', 'Integrity and confidentiality', 'Meeting deadlines', 'Clear communication'],
    questions: [
      q('Which payroll systems have you used?', 'multi', 'Shows whether they can work with your tools from day one.', ['Sage', 'QuickBooks', 'SAP', 'Oracle', 'Excel only', 'Other']),
      q('How many years of practical payroll processing experience do you have?', 'choice', 'Checks the experience the role needs.', []),
      q('Describe your experience handling PAYE, statutory deductions and payroll reconciliation.', 'long', 'Tests the core technical knowledge of the role.'),
      q('Have you handled payroll for more than 100 employees?', 'yesno', 'Indicates the scale they are used to.', [], { preferred: 'Yes', followUp: { label: 'For about how many employees?', type: 'number', options: [], equals: 'Yes' } }),
      q('Have you filed statutory returns on iTax and the NSSF/SHIF portals?', 'yesno', 'Direct experience with Kenyan statutory filing.', [], { preferred: 'Yes' }),
      q('How do you keep payroll information confidential?', 'long', 'Payroll data is sensitive.', [], { required: false }),
    ],
  },
  {
    key: 'accounts', match: /account(ant|s|ing)|finance officer|bookkeep|auditor|financial/i, field: 'Finance & Payroll', department: 'Finance', employmentType: 'Permanent',
    summary: 'Keep the books accurate and deliver timely, reliable financial reporting.',
    skills: ['Financial reporting', 'Bookkeeping and reconciliations', 'IFRS', 'Tax compliance (VAT, PAYE, withholding tax)', 'Accounting software', 'Advanced Excel'],
    responsibilities: ['Maintain accurate books of account', 'Prepare monthly management accounts', 'Reconcile bank, supplier and customer accounts', 'Prepare and file VAT and withholding tax returns', 'Support budgeting and the annual audit', 'Keep financial controls working'],
    qualifications: ['Degree in Accounting, Finance or Commerce', 'CPA(K) or ACCA (full or part)', 'Knowledge of IFRS and Kenyan tax'],
    experience: '2 to 4 years in an accounting role.',
    competencies: ['Accuracy', 'Analytical thinking', 'Integrity', 'Time management'],
    questions: [
      q('Have you prepared full financial statements?', 'yesno', 'Core requirement for most accounting roles.', [], { preferred: 'Yes' }),
      q('Which accounting systems have you used?', 'multi', 'Shows how quickly they can start.', ['QuickBooks', 'Sage', 'Xero', 'SAP', 'Odoo', 'Other']),
      q('What is your professional qualification status?', 'dropdown', 'Professional qualifications matter for this role.', ['CPA(K) complete', 'CPA(K) in progress', 'ACCA complete', 'ACCA in progress', 'None yet']),
      q('Describe a time you found and fixed an error in the accounts.', 'long', 'Shows attention to detail and judgement.'),
      q('How confident are you with month-end close and reconciliations?', 'rating', 'Self-assessment of a key task.', ['Not confident', 'Very confident']),
    ],
  },
  {
    key: 'hr', match: /\bhr\b|human resource|people (officer|partner|manager)|talent|recruit/i, field: 'Human Resources', department: 'Human Resources', employmentType: 'Permanent',
    summary: 'Support the full employee life cycle, from hiring to employee relations, in line with Kenyan labour law.',
    skills: ['Recruitment and onboarding', 'Employee relations', 'Kenyan labour law (Employment Act 2007)', 'HR records and HRIS', 'Performance management', 'Disciplinary procedures'],
    responsibilities: ['Run recruitment from job posting to onboarding', 'Keep employee records accurate and confidential', 'Advise managers on employee relations and discipline', 'Support performance reviews', 'Coordinate training and development', 'Make sure HR policies follow the law'],
    qualifications: ['Degree in Human Resource Management or a related field', 'Higher Diploma in HRM; IHRM membership is an advantage', 'Knowledge of Kenyan labour law'],
    experience: 'At least 2 years in a generalist HR role.',
    competencies: ['Discretion', 'Fairness', 'Communication', 'Problem solving'],
    questions: [
      q('Have you managed employee relations and disciplinary cases?', 'yesno', 'A core part of most HR roles.', [], { preferred: 'Yes', followUp: { label: 'Briefly describe a case you handled and the outcome.', type: 'long', options: [], equals: 'Yes' } }),
      q('Are you a registered member of IHRM?', 'dropdown', 'Professional membership is often required.', ['Yes, practising certificate', 'Yes, member', 'In progress', 'No']),
      q('Which HR systems (HRIS) have you used?', 'text', 'Shows their tool experience.', [], { required: false }),
      q('How many employees did your largest HR role support?', 'choice', 'Indicates the scale they are used to.', ['Fewer than 50', '50–200', '200–1,000', 'More than 1,000']),
      q('How would you handle an employee complaint against their manager?', 'long', 'Tests judgement and fairness.'),
    ],
  },
  {
    key: 'software', match: /software|developer|programmer|engineer.*(software|web|backend|frontend|full.?stack)|web dev|devops|mobile dev/i, field: 'Engineering', department: 'Technology', employmentType: 'Permanent',
    summary: 'Build and maintain reliable software that our clients and teams depend on.',
    skills: ['Programming (e.g. JavaScript/TypeScript, Python, Java)', 'Web frameworks', 'Databases and SQL', 'Version control (Git)', 'Testing', 'APIs and integration'],
    responsibilities: ['Design, build and test new features', 'Maintain and improve existing systems', 'Review code and share knowledge with the team', 'Integrate with third-party services through APIs', 'Fix bugs and keep systems secure', 'Write clear technical documentation'],
    qualifications: ['Degree in Computer Science, Software Engineering or a related field, or equivalent experience', 'A portfolio or code samples (GitHub or similar)'],
    experience: '2 or more years building production software.',
    competencies: ['Problem solving', 'Teamwork', 'Ownership', 'Continuous learning'],
    questions: [
      q('Which programming languages and frameworks have you worked with professionally?', 'multi', 'Matches their stack to yours.', ['JavaScript/TypeScript', 'React', 'Node.js', 'Python', 'Django/Flask', 'Java', 'PHP/Laravel', 'C#/.NET', 'Kotlin/Swift', 'Other']),
      q('Share a link to your GitHub profile or a project you built.', 'text', 'Lets you see real work.', [], { required: false }),
      q('Describe a difficult technical problem you solved and how.', 'long', 'Shows problem solving and depth.'),
      q('Have you deployed and maintained software in production?', 'yesno', 'Production experience is essential.', [], { preferred: 'Yes' }),
      q('How comfortable are you writing automated tests?', 'rating', 'Quality practices.', ['Not comfortable', 'Very comfortable']),
    ],
  },
  {
    key: 'ict', match: /\bict\b|\bit (support|officer|technician|assistant)|helpdesk|help desk|network|systems admin/i, field: 'Engineering', department: 'ICT', employmentType: 'Permanent',
    summary: 'Keep computers, networks and systems running smoothly and securely for every team.',
    skills: ['Hardware and software troubleshooting', 'Networking (LAN, Wi-Fi, firewalls)', 'Microsoft 365 / Google Workspace administration', 'User support', 'Backups and security', 'Asset management'],
    responsibilities: ['Resolve user support requests quickly', 'Set up and maintain computers, printers and network equipment', 'Manage user accounts and access', 'Run backups and apply security updates', 'Keep an inventory of ICT assets', 'Train staff on systems and safe use'],
    qualifications: ['Diploma or degree in IT, Computer Science or a related field', 'Certifications such as CompTIA A+, Network+ or CCNA are an advantage'],
    experience: 'At least 1 to 2 years in ICT support.',
    competencies: ['Patience', 'Service orientation', 'Troubleshooting', 'Reliability'],
    questions: [
      q('Which of these have you supported?', 'multi', 'Matches their experience to your setup.', ['Windows', 'macOS', 'Linux', 'Microsoft 365', 'Google Workspace', 'Active Directory', 'Firewalls/routers', 'CCTV/access control']),
      q('Which IT certifications do you hold?', 'text', 'Formal training.', [], { required: false }),
      q('Describe how you would troubleshoot a user who cannot connect to the network.', 'long', 'Tests a structured approach.'),
      q('Are you able to work occasional evenings or weekends for maintenance?', 'yesno', 'Some maintenance happens out of hours.', [], { preferred: 'Yes' }),
    ],
  },
  {
    key: 'sales', match: /sales|business develop|account (manager|executive)|relationship (officer|manager)/i, field: 'General', department: 'Sales', employmentType: 'Permanent',
    summary: 'Win new customers and grow existing accounts against clear targets.',
    skills: ['Prospecting and lead generation', 'Consultative selling', 'Negotiation', 'CRM use', 'Account management', 'Presentation'],
    responsibilities: ['Find and qualify new business opportunities', 'Meet or exceed monthly and quarterly sales targets', 'Build long-term relationships with customers', 'Prepare proposals and negotiate terms', 'Keep the CRM accurate and up to date', 'Report on pipeline and market feedback'],
    qualifications: ['Degree or diploma in Sales, Marketing, Business or a related field', 'A valid driving licence is an advantage'],
    experience: '2 or more years in a sales role with targets.',
    competencies: ['Resilience', 'Persuasion', 'Results focus', 'Self-motivation'],
    questions: [
      q('Describe your experience achieving sales targets.', 'long', 'Shows track record against targets.'),
      q('In your last role, how often did you meet your sales target?', 'choice', 'A simple, comparable measure.', ['Every period', 'Most periods', 'About half', 'Rarely']),
      q('Which sectors have you sold into?', 'text', 'Relevance to your market.'),
      q('Have you used a CRM to manage your pipeline?', 'yesno', 'Most sales teams rely on one.', [], { preferred: 'Yes', followUp: { label: 'Which CRM?', type: 'text', options: [], equals: 'Yes' } }),
      q('Do you hold a valid driving licence?', 'yesno', 'Field sales may involve driving.', [], { required: false }),
    ],
  },
  {
    key: 'procurement', match: /procure|purchas|supply chain|buyer|sourcing/i, field: 'Administration', department: 'Procurement', employmentType: 'Permanent',
    summary: 'Buy the right goods and services at the right value, fairly and in line with policy.',
    skills: ['Tendering and quotations', 'Supplier evaluation', 'Negotiation', 'Contract management', 'Inventory control', 'Procurement regulations (PPADA)'],
    responsibilities: ['Run tenders and requests for quotation', 'Evaluate and select suppliers fairly', 'Negotiate prices and contract terms', 'Raise and track purchase orders', 'Monitor supplier performance', 'Keep procurement records for audit'],
    qualifications: ['Degree or diploma in Procurement, Supply Chain or a related field', 'CIPS or KISM membership is an advantage'],
    experience: 'At least 2 years in procurement or purchasing.',
    competencies: ['Integrity', 'Negotiation', 'Attention to detail', 'Planning'],
    questions: [
      q('Have you managed tendering and supplier evaluations?', 'yesno', 'Core procurement tasks.', [], { preferred: 'Yes', followUp: { label: 'What was the largest tender you managed (value or scope)?', type: 'text', options: [], equals: 'Yes' } }),
      q('Are you a member of KISM or CIPS?', 'dropdown', 'Professional standing.', ['KISM', 'CIPS', 'Both', 'In progress', 'No']),
      q('Which ERP or procurement systems have you used?', 'text', 'Tool experience.', [], { required: false }),
      q('How do you make sure a procurement process is fair and transparent?', 'long', 'Tests integrity and process knowledge.'),
    ],
  },
  {
    key: 'marketing', match: /marketing|digital|social media|content|brand|communications/i, field: 'General', department: 'Marketing', employmentType: 'Permanent',
    summary: 'Grow our brand and bring in leads through campaigns that people notice and act on.',
    skills: ['Digital marketing', 'Social media management', 'Content writing', 'SEO and analytics', 'Campaign planning', 'Design tools (e.g. Canva)'],
    responsibilities: ['Plan and run marketing campaigns', 'Manage social media channels and content calendars', 'Write clear, engaging content', 'Track results and report on performance', 'Manage the marketing budget', 'Work with sales on lead generation'],
    qualifications: ['Degree or diploma in Marketing, Communications or a related field', 'Digital marketing certification is an advantage'],
    experience: '2 or more years in a marketing role.',
    competencies: ['Creativity', 'Data-driven thinking', 'Writing', 'Organisation'],
    questions: [
      q('Which digital marketing platforms have you managed?', 'multi', 'Matches their experience to your channels.', ['Facebook/Instagram', 'LinkedIn', 'TikTok', 'X (Twitter)', 'Google Ads', 'Email marketing', 'Website/CMS']),
      q('Share a link to a campaign or content you created.', 'text', 'Lets you see real work.', [], { required: false }),
      q('Describe a campaign you ran and the results it achieved.', 'long', 'Shows they measure results.'),
      q('How confident are you with marketing analytics?', 'rating', 'Data skills.', ['Not confident', 'Very confident']),
    ],
  },
  {
    key: 'driver', match: /driver|chauffeur|rider/i, field: 'General', department: 'Operations', employmentType: 'Permanent',
    summary: 'Drive safely and reliably, and take care of the vehicle and everyone in it.',
    skills: ['Safe and defensive driving', 'Route knowledge', 'Basic vehicle maintenance', 'Time management', 'Record keeping'],
    responsibilities: ['Drive staff, clients or goods safely and on time', 'Carry out daily vehicle checks', 'Keep the vehicle clean and serviced', 'Keep accurate trip and fuel records', 'Follow traffic laws and company policies'],
    qualifications: ['A valid Kenyan driving licence for the vehicle class', 'Certificate of Good Conduct', 'KCSE certificate'],
    experience: 'At least 3 years of professional driving with a clean record.',
    competencies: ['Reliability', 'Safety awareness', 'Courtesy', 'Punctuality'],
    questions: [
      q('Which driving licence classes do you hold?', 'multi', 'Legal requirement for the vehicle.', ['B (light vehicles)', 'C (light/medium trucks)', 'CE (heavy trucks)', 'D (PSV)', 'A (motorcycles)']),
      q('How many years of professional driving experience do you have?', 'choice', 'Experience matters for safety.', []),
      q('Have you had any traffic offences in the last 3 years?', 'yesno', 'Safety record.', [], { preferred: 'No' }),
      q('Do you have a valid Certificate of Good Conduct?', 'yesno', 'Often required for drivers.', [], { preferred: 'Yes' }),
    ],
  },
  {
    key: 'customer', match: /customer (service|care|experience|support)|call cent|contact cent|front desk|reception/i, field: 'Administration', department: 'Customer Service', employmentType: 'Permanent',
    summary: 'Give every customer a quick, friendly answer and solve their problem the first time.',
    skills: ['Customer communication', 'Complaint handling', 'CRM and ticketing systems', 'Phone and email etiquette', 'Problem solving'],
    responsibilities: ['Answer customer calls, emails and chats', 'Resolve questions and complaints, or escalate them', 'Record every interaction accurately', 'Follow up until issues are closed', 'Share customer feedback with the team'],
    qualifications: ['Diploma or degree in a relevant field', 'Fluent English and Kiswahili'],
    experience: 'At least 1 year in a customer-facing role.',
    competencies: ['Empathy', 'Patience', 'Clear communication', 'Composure under pressure'],
    questions: [
      q('How would you handle an escalated customer complaint?', 'long', 'Tests empathy and judgement.'),
      q('Which languages can you serve customers in?', 'multi', 'Coverage for your customers.', ['English', 'Kiswahili', 'French', 'Other']),
      q('Are you able to work shifts, including weekends?', 'yesno', 'Contact centres often run shifts.', [], { preferred: 'Yes' }),
      q('Have you used a CRM or ticketing system?', 'yesno', 'Tool familiarity.', [], { followUp: { label: 'Which one?', type: 'text', options: [], equals: 'Yes' } }),
    ],
  },
  {
    key: 'admin', match: /admin|office (assistant|manager|administrator)|secretar|personal assistant|\bpa\b|clerk|data entry/i, field: 'Administration', department: 'Administration', employmentType: 'Permanent',
    summary: 'Keep the office organised and running smoothly so the team can focus on their work.',
    skills: ['Office administration', 'Microsoft Office / Google Workspace', 'Records management', 'Scheduling', 'Written communication'],
    responsibilities: ['Manage calendars, meetings and travel', 'Keep files and records organised', 'Handle correspondence and phone calls', 'Order office supplies and manage petty cash', 'Support the team with administrative tasks'],
    qualifications: ['Diploma or degree in Business Administration or a related field', 'Good computer skills'],
    experience: 'At least 1 to 2 years in an administrative role.',
    competencies: ['Organisation', 'Discretion', 'Initiative', 'Reliability'],
    questions: [
      q('How confident are you with Excel?', 'rating', 'Most admin roles rely on it.', ['Basic', 'Advanced']),
      q('Describe how you organise your day when several people need things from you.', 'long', 'Tests prioritisation.'),
      q('Have you managed petty cash or office budgets?', 'yesno', 'Common responsibility.', [], { required: false }),
    ],
  },
  {
    key: 'health', match: /nurse|clinical|clinician|medical|health|pharmac|lab tech|caregiver/i, field: 'Healthcare', department: 'Health Services', employmentType: 'Permanent',
    summary: 'Provide safe, compassionate care to patients in line with professional standards.',
    skills: ['Patient care', 'Clinical procedures', 'Infection prevention', 'Patient records', 'Emergency response'],
    responsibilities: ['Assess, plan and deliver patient care', 'Give medication and treatments safely', 'Keep accurate patient records', 'Follow infection prevention protocols', 'Educate patients and families'],
    qualifications: ['Diploma or degree in the relevant health discipline', 'Registered with the relevant council (e.g. NCK, KMPDC, PPB)', 'Valid practising licence'],
    experience: 'At least 1 to 2 years of clinical experience after registration.',
    competencies: ['Compassion', 'Attention to detail', 'Teamwork', 'Calm under pressure'],
    questions: [
      q('Are you registered with the relevant professional council and do you hold a current practising licence?', 'yesno', 'Legal requirement to practise.', [], { preferred: 'Yes', followUp: { label: 'Registration number and council', type: 'text', options: [], equals: 'Yes' } }),
      q('Upload your practising licence.', 'file', 'Lets you verify it early.', [], { required: false }),
      q('Which clinical areas have you worked in?', 'multi', 'Relevant experience.', ['Outpatient', 'Inpatient/wards', 'Theatre', 'ICU/HDU', 'Maternity', 'Paediatrics', 'Community health']),
      q('Are you available for night shifts?', 'yesno', 'Many roles include nights.', []),
    ],
  },
  {
    key: 'hospitality', match: /chef|cook|waiter|waitress|housekeep|hotel|barista|bartender|steward|hospitality/i, field: 'Hospitality', department: 'Hospitality', employmentType: 'Permanent',
    summary: 'Give guests a great experience through excellent service and high standards.',
    skills: ['Guest service', 'Food safety and hygiene', 'Teamwork', 'Cash handling', 'Time management'],
    responsibilities: ['Serve guests to a high standard', 'Follow food safety and hygiene rules', 'Keep work areas clean and organised', 'Handle guest requests and complaints', 'Work as part of a busy team'],
    qualifications: ['Certificate or diploma in Hospitality or Food Production', 'Valid food handler’s medical certificate'],
    experience: 'At least 1 year in a similar role.',
    competencies: ['Friendliness', 'Hygiene standards', 'Stamina', 'Teamwork'],
    questions: [
      q('Do you have a valid food handler’s medical certificate?', 'yesno', 'Legal requirement for food service.', [], { preferred: 'Yes' }),
      q('Which kind of establishments have you worked in?', 'multi', 'Relevant experience.', ['Hotel', 'Restaurant', 'Café', 'Catering', 'Lodge/resort', 'Institution']),
      q('Are you available for shifts, weekends and public holidays?', 'yesno', 'Hospitality runs every day.', [], { preferred: 'Yes' }),
      q('Describe a time you turned an unhappy guest into a happy one.', 'long', 'Service attitude.', [], { required: false }),
    ],
  },
  {
    key: 'engineering', match: /engineer|technician|electrical|mechanical|civil|maintenance|plumb|electrician|fundi/i, field: 'Engineering', department: 'Engineering', employmentType: 'Permanent',
    summary: 'Keep equipment and facilities safe, reliable and running well.',
    skills: ['Technical troubleshooting', 'Preventive maintenance', 'Health and safety', 'Technical drawings', 'Reporting'],
    responsibilities: ['Carry out planned and corrective maintenance', 'Find and fix faults quickly', 'Follow health and safety procedures', 'Keep maintenance records', 'Recommend improvements to equipment and processes'],
    qualifications: ['Diploma or degree in the relevant engineering discipline', 'Registration with EBK or the relevant body is an advantage'],
    experience: 'At least 2 years in a similar technical role.',
    competencies: ['Safety mindset', 'Problem solving', 'Reliability', 'Attention to detail'],
    questions: [
      q('Which engineering discipline is your main area?', 'dropdown', 'Matches them to the role.', ['Electrical', 'Mechanical', 'Civil/structural', 'Electronics', 'Building services', 'Other']),
      q('Are you registered with the Engineers Board of Kenya (EBK) or another professional body?', 'yesno', 'Professional standing.', [], { required: false, followUp: { label: 'Which body and grade?', type: 'text', options: [], equals: 'Yes' } }),
      q('Describe a fault you diagnosed and fixed, and how.', 'long', 'Shows practical problem solving.'),
      q('Do you hold a current health and safety certificate?', 'yesno', 'Safety-critical work.', []),
    ],
  },
]

const GENERIC: Omit<Family, 'key' | 'match'> = {
  field: 'General', department: '', employmentType: 'Permanent',
  summary: 'Join our team and help us deliver excellent results for our clients.',
  skills: ['Communication', 'Teamwork', 'Computer literacy', 'Problem solving', 'Time management'],
  responsibilities: ['Deliver the day-to-day work of the role to a high standard', 'Work closely with colleagues and other teams', 'Keep accurate records and report on progress', 'Suggest improvements to how we work'],
  qualifications: ['A relevant diploma or degree', 'Good computer skills'],
  experience: 'Relevant experience in a similar role.',
  competencies: ['Reliability', 'Communication', 'Initiative', 'Teamwork'],
  questions: [
    q('Why are you interested in this role?', 'long', 'Motivation and fit.'),
    q('Describe a recent achievement you are proud of.', 'long', 'Evidence of results.'),
    q('When could you start?', 'date', 'Availability.', [], { required: false }),
  ],
}

/**
 * The family a job belongs to, or null. The title decides. The text decides only when one family is
 * clearly named in it at least twice, and more than any other: a single word such as "recruitment"
 * in an email address must not turn a graduate programme into an HR job.
 */
export function familyOf(title: string, text = ''): Family | null {
  const trainee = FAMILIES.find((f) => f.key === 'trainee')!
  const profession = FAMILIES.find((f) => f.key !== 'trainee' && f.match.test(title))
  if (profession && trainee.match.test(title)) {
    // "HR Graduate Trainee": the profession's work, at a trainee's level.
    return { ...profession, experience: trainee.experience, questions: [...trainee.questions.slice(0, 2), ...profession.questions] }
  }
  const byTitle = profession ?? (trainee.match.test(title) ? trainee : undefined)
  if (byTitle || !text) return byTitle ?? null
  const plain = text.replace(/\S+@\S+|https?:\/\/\S+|www\.\S+/gi, ' ')
  const scored = FAMILIES.map((f) => ({ f, n: (plain.match(new RegExp(f.match.source, 'gi')) || []).length })).sort((a, b) => b.n - a.n)
  return scored[0].n >= 2 && scored[0].n > (scored[1]?.n ?? 0) ? scored[0].f : null
}

/** Years of experience answers that fit the level. */
export function yearsOptions(level: Level) {
  if (level === 'entry') return ['None yet', 'Less than 1 year', '1–2 years', 'More than 2 years']
  if (level === 'senior') return ['Less than 3 years', '3–5 years', '6–10 years', 'More than 10 years']
  return ['Less than 1 year', '1–2 years', '3–5 years', 'More than 5 years']
}

/** Picks the closest name in a list (the portal's career fields, departments…), or ''. */
export function closest(value: string, list: string[]) {
  if (!value) return ''
  const v = value.toLowerCase()
  return list.find((x) => x.toLowerCase() === v) ?? list.find((x) => x.toLowerCase().includes(v.split(/\W+/)[0]) || v.includes(x.toLowerCase().split(/\W+/)[0])) ?? ''
}

export function librarySuggest(title: string) {
  const f = familyOf(title) ?? GENERIC
  return { field: f.field, department: f.department, employmentType: f.employmentType, skills: f.skills, matched: 'key' in f ? f.key : null }
}

const lines = (v: string | undefined) => (v || '').split('\n').map((x) => x.trim()).filter(Boolean)
const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1)

/**
 * A description for the vacancy as drafted. Whatever the draft already has is kept and tidied: lists
 * written into "About the role" ("Trainees will:", "To qualify, you must:") become the
 * responsibilities and qualifications, and its own opening stays the description. The library fills
 * only what is missing, from the matching kind of job, or general wording when none matches.
 */
export function libraryDescribe(job: Record<string, string>, notes = '') {
  const title = job.title || ''
  const draft = parseJobText(`Job title: ${title}\n${job.description || ''}`)
  const text = [job.description, job.responsibilities, job.qualifications, job.skills, notes].join('\n')
  const f = familyOf(title, text) ?? GENERIC
  // What the vacancy already lists, then what its text adds (once each); the library only when neither has any.
  const pick = (own: string | undefined, found: string, fallback: string[]) => {
    const seen = new Set<string>()
    const mine = [...lines(own), ...lines(found)].filter((x) => { const k = x.toLowerCase().replace(/[.;,\s]+$/, ''); if (seen.has(k)) return false; seen.add(k); return true })
    return mine.length ? mine : fallback
  }
  const responsibilities = pick(job.responsibilities, draft.responsibilities, f.responsibilities)
  const own = draft.description.trim()
  const description = own || `In this role you will ${lower(responsibilities[0])}${responsibilities[1] ? ` and ${lower(responsibilities[1])}` : ''}. ${f.summary}`
  return {
    summary: job.summary || (own ? draft.summary : '') || f.summary,
    description,
    responsibilities,
    qualifications: pick(job.qualifications, [draft.qualifications, draft.education].filter(Boolean).join('\n'), f.qualifications),
    experience: job.experience || draft.experience || f.experience,
    skills: pick(job.skills, draft.skills, f.skills),
    competencies: pick(job.competencies, draft.competencies, f.competencies),
    matched: 'key' in f ? f.key : null,
  }
}

export function libraryQuestions(title: string, text: string, count: number, level: Level): { questions: SuggestedQuestion[]; matched: string | null } {
  const f = familyOf(title, text)
  const list = (f ? f.questions : []).concat(GENERIC.questions).map((x) => ({ ...x, options: x.type === 'choice' && !x.options.length ? yearsOptions(level) : x.options }))
  // Senior roles: add a leadership question with a follow-up.
  if (level === 'senior') list.splice(2, 0, q('Have you previously managed a team?', 'yesno', 'Leadership is part of senior roles.', [], { preferred: 'Yes', followUp: { label: 'How many people have you directly supervised?', type: 'number', options: [], equals: 'Yes' } }))
  return { questions: list.slice(0, count), matched: f?.key ?? null }
}
