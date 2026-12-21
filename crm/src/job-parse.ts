// Reads a job advert written as plain text (pasted, or taken from a Word document) into vacancy
// fields, without AI: it looks for the usual headings ("Key responsibilities", "Requirements", …)
// and "Label: value" lines ("Location: Nairobi"). Anything it can't place goes into the description.

export interface ParsedJob {
  title: string; ref: string; department: string; location: string; employmentType: string; workMode: string
  reportingLine: string; closingDate: string; salary: string; openings: string
  summary: string; description: string; responsibilities: string; qualifications: string; education: string
  experience: string; skills: string; competencies: string; certifications: string; benefits: string
}
type Key = keyof ParsedJob

/** Section headings, matched against a whole line (lower case, without numbering or a colon). */
const SECTIONS: [Key | 'skip', RegExp][] = [
  ['summary', /^(job summary|summary|job purpose|purpose of the (role|job|position)|overall purpose|role (overview|summary|purpose)|position summary|overview)$/],
  ['description', /^(about (the|this) (role|job|position|opportunity|vacancy)|job description|the (role|position|opportunity)|role description|description|background|introduction)$/],
  ['responsibilities', /^((key|main|core|major|principal|specific)\s+)?(roles? and )?(responsibilities|duties|accountabilities|tasks)( and (responsibilities|duties))?$|^((as an? [\w\s’'-]{2,40},? )?(the )?(trainees?|interns?|graduates?|apprentices?|successful candidates?|candidates?|you) will( be (expected|required) to)?|in this role,? you will)$|^(what you('|’)?ll do|what you will do|your (role|responsibilities)|key result areas|job responsibilities|role responsibilities|duties and responsibilities)$/],
  ['qualifications', /^((minimum|academic|professional|job|key|essential)\s+)?(qualifications|requirements)( and (experience|skills|competencies))?$|^(to qualify,? you (must|should|will need to)( have| be)?|you (must|should) have|who (can|may|should) apply|eligibility( criteria| requirements)?|entry requirements)$|^(who you are|what we('|’)?re looking for|what we are looking for|person specification|the ideal candidate|requirements for (the|this) (role|job|position)|requirements for appointment)$/],
  ['education', /^(education|academic background|educational (background|requirements|qualifications))$/],
  ['experience', /^((work|relevant|professional|required)\s+)?experience( required)?$/],
  ['skills', /^((key|technical|required|core|essential)\s+)?skills( and (competencies|abilities|knowledge|attributes))?$|^(knowledge(,)? (and )?skills( and abilities)?|skills required)$/],
  ['competencies', /^((key|behavioural|behavioral|core|leadership)\s+)?competenc(ies|e)$|^(personal (attributes|qualities)|attributes)$/],
  ['certifications', /^((professional\s+)?certifications?|licen[cs]es?( and certifications?)?|professional (membership|registration)s?)$/],
  ['benefits', /^(benefits|what we offer|we offer|perks|(remuneration|compensation|salary) and benefits|why (join|work with) us)$/],
  ['skip', /^(how to apply|application (process|procedure|instructions)|to apply|equal opportunit(y|ies)|disclaimer|note)$/],
]

/** "Label: value" lines. */
const FIELDS: [Key, RegExp][] = [
  ['title', /^(job title|position( title)?|role|title|vacancy|post)$/],
  ['ref', /^(ref(erence)?( (no|number|code))?\.?|job (ref|reference|code|id)( no\.?)?|vacancy (ref|reference|no|number))$/],
  ['department', /^(department|division|unit|function|section|directorate)$/],
  ['location', /^(location|duty station|work (location|station)|based (in|at)|job location|station)$/],
  ['employmentType', /^(employment type|job type|contract( type)?|type of (contract|employment)|terms( of (service|employment))?|engagement)$/],
  ['workMode', /^(work (arrangement|mode|model)|workplace( type)?|remote|on-?site)$/],
  ['reportingLine', /^(reports? to|reporting (to|line))$/],
  ['closingDate', /^(closing date|deadline|application deadline|apply by|closes( on)?|closing|last date( to apply)?)$/],
  ['salary', /^(salary|remuneration|pay|compensation|salary range|gross salary)$/],
  ['openings', /^(openings|vacancies|number of (positions|posts|vacancies|openings)|no\.? of (positions|posts|vacancies)|positions)$/],
  ['experience', /^(experience( required)?|years of experience)$/],
  ['education', /^(education|qualification|minimum qualification)$/],
]

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const pad = (n: number) => String(n).padStart(2, '0')
const valid = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y < 2100 ? `${y}-${pad(m)}-${pad(d)}` : '')

/** A date written the usual ways (2027-01-15, 15/01/2027, 15th January 2027, January 15, 2027) as YYYY-MM-DD, or ''. */
export function parseDate(text: string): string {
  const t = text.toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/,/g, ' ')
  let m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return valid(+m[1], +m[2], +m[3])
  m = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/)
  if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return valid(y, +m[2], +m[1]) } // day first, as in Kenya
  m = t.match(/\b(\d{1,2})\s+([a-z]{3,9})\.?\s+(\d{4})\b/)
  if (m && MONTHS.includes(m[2].slice(0, 3))) return valid(+m[3], MONTHS.indexOf(m[2].slice(0, 3)) + 1, +m[1])
  m = t.match(/\b([a-z]{3,9})\.?\s+(\d{1,2})\s+(\d{4})\b/)
  if (m && MONTHS.includes(m[1].slice(0, 3))) return valid(+m[3], MONTHS.indexOf(m[1].slice(0, 3)) + 1, +m[2])
  return ''
}

/** A line reduced for heading matching: no numbering, bullets, markdown or trailing colon. */
const headingKey = (line: string) => line.toLowerCase().replace(/[*#_]/g, '').replace(/^\s*(\d+(\.\d+)*[.)]?|[ivx]+[.)]|[a-h][.)])\s+/, '').replace(/[:：?？\-–—]+\s*$/, '').replace(/\s+/g, ' ').trim()
const bullet = /^\s*([•●▪◦■□➢➤►\-*–·o]|\d+[.)]|[a-z][.)]|\(?[ivx]+\))\s+/i

function sectionOf(line: string): Key | 'skip' | null {
  const k = headingKey(line)
  if (!k || k.length > 70) return null
  for (const [key, re] of SECTIONS) if (re.test(k)) return key
  return null
}

const ADVERT = /^(job (advert(isement)?|vacancy|opening|opportunity)|vacancy( announcement)?|career opportunit(y|ies)|we('|’)?re hiring|we are hiring|employment opportunit(y|ies)|job description|position description)$/i

export function parseJobText(input: string): ParsedJob {
  const out: ParsedJob = { title: '', ref: '', department: '', location: '', employmentType: '', workMode: '', reportingLine: '', closingDate: '', salary: '', openings: '',
    summary: '', description: '', responsibilities: '', qualifications: '', education: '', experience: '', skills: '', competencies: '', certifications: '', benefits: '' }
  const lines = input.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/ /g, ' ').split('\n').map((l) => l.replace(/\s+$/, ''))
  const parts: Partial<Record<Key, string[]>> = {}
  const add = (k: Key, line: string) => { (parts[k] ||= []).push(line) }
  let current: Key | 'skip' = 'description'
  let firstText = ''
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) { if (current === 'description' || current === 'summary') add(current, ''); continue }
    const section = sectionOf(line)
    if (section) { current = section; continue }
    // "Label: value" on one line.
    const kv = line.replace(/[*_]/g, '').match(/^([^:：]{2,40})[:：]\s*(.+)$/)
    if (kv) {
      const label = headingKey(kv[1])
      const field = FIELDS.find(([, re]) => re.test(label))
      if (field) {
        const [key] = field
        if (key === 'closingDate') { const d = parseDate(kv[2]); if (d) { out.closingDate = d; continue } }
        else if (!out[key]) { out[key] = kv[2].trim().slice(0, key === 'title' ? 120 : 400); continue }
      }
      // "Responsibilities: …" with the text on the same line.
      const sec = sectionOf(kv[1])
      if (sec) { current = sec; if (sec !== 'skip') add(sec, kv[2]); continue }
    }
    // The title: the first line, or the line after a banner such as "JOB ADVERTISEMENT".
    const titleLike = line.length <= 100 && !/[.!?]$/.test(line)
    if (!firstText) {
      firstText = line
      if (ADVERT.test(headingKey(line))) continue
      if (!out.title && titleLike) { out.title = line.replace(/[*#_]/g, '').trim(); continue }
    } else if (!out.title && ADVERT.test(headingKey(firstText)) && titleLike) { out.title = line.replace(/[*#_]/g, '').trim(); continue }
    if (current !== 'skip') add(current, line)
  }
  const asList = (k: Key) => (parts[k] || []).map((l) => l.replace(bullet, '').trim()).filter(Boolean).join('\n')
  const asText = (k: Key) => (parts[k] || []).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  for (const k of ['responsibilities', 'qualifications', 'education', 'skills', 'competencies', 'certifications', 'benefits'] as Key[]) if (parts[k]) out[k] = asList(k)
  if (parts.experience) out.experience = [out.experience, asText('experience')].filter(Boolean).join('\n')
  out.description = asText('description')
  const purpose = asText('summary')
  // Only a "Job purpose" section: it is the description too.
  if (!out.description && purpose) out.description = purpose
  out.summary = purpose.replace(/\s*\n\s*/g, ' ')
  // The summary is short (job card): the first sentence or two.
  if ((!out.summary || out.summary.length > 300) && out.description) {
    const first = (out.summary || out.description.split(/\n{2,}/)[0]).replace(/\s*\n\s*/g, ' ')
    const sentences = first.match(/[^.!?]+[.!?]+/g) || [first]
    let s = ''
    for (const x of sentences) { if ((s + x).length > 300) break; s += x }
    out.summary = (s || first.slice(0, 297) + (first.length > 297 ? '…' : '')).trim()
  }
  if (out.summary.length > 400) out.summary = `${out.summary.slice(0, 397)}…`
  const n = out.openings.match(/\d+/)
  out.openings = n ? n[0] : ''
  if (!out.workMode) out.workMode = /\bhybrid\b/i.test(input) ? 'Hybrid' : /\b(fully remote|remote role|work from home)\b/i.test(input) ? 'Remote' : ''
  return out
}
