// The vacancy writing assistant: suggests job details, writes descriptions and proposes
// application questions. Uses Claude when an AI key is set up (Settings → Hiring process),
// otherwise the built-in role library. Suggestions are never saved or published by themselves:
// the person writing the vacancy reviews each one and chooses what to use.
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import * as z from 'zod/v4'
import { logActivity } from './activity'
import type { User } from './auth'
import { decrypt, encrypt } from './mailconn'
import { can, denied } from './permissions'
import { type Level, closest, libraryDescribe, libraryQuestions, librarySuggest, yearsOptions } from './role-library'
import { parseJobText } from './job-parse'
import { QUESTION_TYPES, settings } from './settings'
import { type Env, clean, fail, json, nowIso, overLimit } from './util'

const MODEL = 'claude-opus-5-5'
type Source = 'portal' | 'wrangler'
interface AiConnection { secret: string; by: string; at: string }

export async function getAi(env: Env): Promise<{ key: string; source: Source } | null> {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'aiConnection'`).first<{ value: string }>().catch(() => null)
  if (row) {
    try {
      const c = JSON.parse(row.value) as AiConnection
      const key = c.secret ? await decrypt(env, c.secret).catch(() => '') : ''
      if (key) return { key, source: 'portal' }
    } catch { /* fall through */ }
  }
  return env.ANTHROPIC_API_KEY ? { key: env.ANTHROPIC_API_KEY, source: 'wrangler' } : null
}

// ---------- what Claude returns ----------

const QType = z.enum(QUESTION_TYPES)
const SuggestSchema = z.object({
  field: z.string().describe('One of the career fields given, or empty'),
  department: z.string(),
  employmentType: z.string().describe('One of the employment types given'),
  workMode: z.string().describe('One of the work arrangements given, or empty'),
  skills: z.array(z.string()).describe('5 to 8 relevant skills, short phrases'),
})
const DescribeSchema = z.object({
  summary: z.string().describe('One or two sentences for the job card, at most 300 characters'),
  description: z.string().describe('About the role: two short paragraphs, plain text'),
  responsibilities: z.array(z.string()).describe('5 to 8 key responsibilities, each one line'),
  qualifications: z.array(z.string()).describe('3 to 5 minimum qualifications'),
  experience: z.string().describe('Required experience, one or two lines'),
  skills: z.array(z.string()).describe('5 to 8 technical skills'),
  competencies: z.array(z.string()).describe('3 to 5 behavioural competencies'),
})
const QuestionSchema = z.object({
  label: z.string(),
  type: QType,
  options: z.array(z.string()).describe('Answers for choice, multi and dropdown (2 to 8); for rating, the low and high labels; otherwise empty'),
  required: z.boolean(),
  preferred: z.string().describe('For yesno, choice or dropdown: the answer the role needs, if one clearly does; otherwise empty'),
  why: z.string().describe('One short sentence: what this question tells the recruiter'),
  followUp: z.object({
    label: z.string(), type: QType, options: z.array(z.string()),
    equals: z.string().describe('The answer to the parent question that shows this follow-up'),
  }).nullable().describe('An optional follow-up shown only for one answer of a yesno, choice or dropdown question'),
})
const QuestionsSchema = z.object({ questions: z.array(QuestionSchema) })

const SYSTEM = `You help a recruitment team in Nairobi, Kenya write job adverts and application forms.
Write in plain, friendly British English. Use Kenyan context where it matters (for example KES salaries, PAYE, NSSF, SHIF, the Housing Levy, professional bodies such as ICPAK, IHRM, KISM, EBK, NCK).
Everything you write is a draft that a recruiter reviews before anything is published.
Application questions must be job-related, fair and lawful. Never ask about age, date of birth, gender, marital or family status, pregnancy, religion, tribe or ethnicity, nationality beyond the legal right to work, health or disability (except whether they can perform essential duties with or without adjustments), or political views.
Follow the vacancy as drafted: the job, its field and its level come from the title and what is already written. Never turn it into a different kind of job (for example an HR role because the text mentions recruitment or an HR email address), and keep the employer's own requirements and wording where they are given.
Do not repeat what the standard form already asks: name, email, phone, CV, location, highest qualification, total years of experience, LinkedIn, salary expectation, notice period and cover letter.`

type Job = Record<string, string>
const jobText = (job: Job) => Object.entries(job).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n')

export async function askClaude<T extends z.ZodType>(key: string, schema: T, prompt: string | Anthropic.Beta.BetaContentBlockParam[], effort: 'low' | 'medium', system = SYSTEM): Promise<z.infer<T>> {
  const client = new Anthropic({ apiKey: key, timeout: 90_000, maxRetries: 1 })
  const msg = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    // If the model declines, the API retries the same request on a suitable fallback model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort, format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: 'user', content: prompt }],
  })
  if (msg.stop_reason === 'refusal') throw new Error('The assistant could not help with this vacancy. Try rewording it.')
  if (!msg.parsed_output) throw new Error('The assistant’s answer was incomplete. Please try again.')
  return msg.parsed_output as z.infer<T>
}

/** A message a person can act on, from an API error. */
export function aiError(err: unknown) {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return 'The AI key was not accepted. Check it in Settings → Hiring process.'
  if (err instanceof Anthropic.RateLimitError) return 'The AI service is busy or the account has reached its limit. Try again in a minute.'
  if (err instanceof Anthropic.APIConnectionError) return 'Could not reach the AI service.'
  if (err instanceof Anthropic.APIError) return `The AI service returned an error (${err.status ?? 'unknown'}).`
  return err instanceof Error ? err.message : 'The assistant failed.'
}

const cleanList = (v: unknown, max: number, len = 200) => (Array.isArray(v) ? v : []).map((x) => clean(x, len)).filter(Boolean).slice(0, max)

/** Questions from either engine, made safe for the question editor. */
function tidyQuestions(list: z.infer<typeof QuestionSchema>[] | ReturnType<typeof libraryQuestions>['questions'], count: number) {
  return list.slice(0, count).map((x) => {
    const options = cleanList(x.options, 12, 80)
    const type = (x.type === 'choice' || x.type === 'multi' || x.type === 'dropdown') && options.length < 2 ? 'long' : x.type
    const answers = type === 'yesno' ? ['Yes', 'No'] : options
    const f = x.followUp
    const followUp = f && ['yesno', 'choice', 'dropdown'].includes(type) && answers.includes(clean(f.equals, 80)) && clean(f.label, 200)
      ? { label: clean(f.label, 200), type: f.type, options: cleanList(f.options, 12, 80), equals: clean(f.equals, 80) } : null
    return {
      label: clean(x.label, 200), type, options: type === 'yesno' ? [] : options, required: !!x.required,
      preferred: answers.includes(clean(x.preferred, 80)) ? clean(x.preferred, 80) : '', why: clean(x.why, 200), followUp,
    }
  }).filter((x) => x.label)
}

/**
 * POST /api/portal/jobs/assist { task: suggest|describe|questions, job, lists, count, level, focus }
 * GET  /api/portal/jobs/assist  → whether the AI is available.
 */
export async function assistRoute(req: Request, env: Env, me: User) {
  if (!can(me, 'jobs.manage')) return denied('the vacancy assistant')
  const s = await settings(env)
  const ai = s.recruitment.aiAssist ? await getAi(env) : null
  if (req.method === 'GET') return json({ ok: true, ai: !!ai, enabled: s.recruitment.aiAssist, model: ai ? 'Claude' : null })
  if (req.method !== 'POST') return fail('Not found', 404)
  if (await overLimit(env, `assist:${me.id}`, 40, 3600)) return fail('That’s a lot of suggestions in one hour. Please wait a little.', 429)

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const task = String(b.task)
  const raw = (b.job ?? {}) as Record<string, unknown>
  const job: Job = {}
  for (const k of ['title', 'field', 'department', 'location', 'workMode', 'employmentType', 'seniority', 'summary', 'description', 'responsibilities', 'qualifications', 'experience', 'skills', 'competencies'])
    job[k] = clean(raw[k], k === 'description' ? 8000 : 1500, true)
  if (!job.title) return fail('Enter the job title first.')
  const lists = (b.lists ?? {}) as Record<string, unknown>
  const fields = cleanList(lists.fields, 30, 80), employmentTypes = cleanList(lists.employmentTypes, 20, 80), workModes = cleanList(lists.workModes, 10, 80)
  const level = (['entry', 'intermediate', 'senior'] as const).find((x) => x === b.level) ?? 'intermediate'
  const count = Math.min(10, Math.max(3, Number(b.count) || 5))
  const focus = clean(b.focus, 1500, true)
  const text = [job.description, job.responsibilities, job.qualifications, job.skills, focus].join('\n')
  let source: 'ai' | 'library' = ai ? 'ai' : 'library'
  let notice = ''

  const run = async <T>(withAi: () => Promise<T>, withLibrary: () => T): Promise<T> => {
    if (!ai) return withLibrary()
    try { return await withAi() } catch (err) {
      // The library keeps the builder working when the AI isn't reachable.
      source = 'library'; notice = `${aiError(err)} Showing suggestions from the built-in role library instead.`
      console.error('assist', err)
      return withLibrary()
    }
  }

  let result: Record<string, unknown>
  if (task === 'suggest') {
    const r = await run(
      () => askClaude(ai!.key, SuggestSchema, `Suggest details for this vacancy.\nCareer fields: ${fields.join(', ') || 'any'}\nEmployment types: ${employmentTypes.join(', ') || 'any'}\nWork arrangements: ${workModes.join(', ') || 'any'}\n\n${jobText(job)}`, 'low'),
      () => ({ ...librarySuggest(job.title), workMode: '' }))
    result = {
      field: closest(r.field, fields), department: clean(r.department, 80), employmentType: closest(r.employmentType, employmentTypes) || (employmentTypes.length ? '' : clean(r.employmentType, 60)),
      workMode: closest(r.workMode, workModes), skills: cleanList(r.skills, 8, 120),
    }
  } else if (task === 'describe') {
    const r = await run(
      () => askClaude(ai!.key, DescribeSchema, `Write the job description for this vacancy. Keep what is already written in mind and improve on it; do not invent a salary, benefits or a company name.\n\n${jobText(job)}${focus ? `\n\nNotes from the recruiter: ${focus}` : ''}`, 'medium'),
      () => libraryDescribe(job, focus))
    result = {
      summary: clean(r.summary, 400), description: clean(r.description, 8000, true), responsibilities: cleanList(r.responsibilities, 15), qualifications: cleanList(r.qualifications, 15),
      experience: clean(r.experience, 400), skills: cleanList(r.skills, 10, 120), competencies: cleanList(r.competencies, 8, 120),
    }
  } else if (task === 'questions') {
    const r = await run(
      async () => (await askClaude(ai!.key, QuestionsSchema, `Propose exactly ${count} application questions for this vacancy, at ${level} level. Mix technical and competency questions and pick the best answer type for each. Mark as required only what every applicant must answer. For a years-of-experience question in this specific skill, use these answers: ${yearsOptions(level).join(' | ')}.${focus ? `\n\nWhat the recruiter wants to assess: ${focus}` : ''}\n\n${jobText(job)}`, 'medium')).questions,
      () => libraryQuestions(job.title, text, count, level as Level).questions)
    result = { questions: tidyQuestions(r, count) }
  } else return fail('Unknown task')
  return json({ ok: true, source, notice, ...result })
}

// ---------- importing a job advert ----------

const ExtractSchema = z.object({
  title: z.string(), ref: z.string().describe('Reference number, if the advert gives one'),
  department: z.string(), location: z.string(),
  employmentType: z.string().describe('One of the employment types given, or empty'),
  workMode: z.string().describe('One of the work arrangements given, or empty'),
  field: z.string().describe('One of the career fields given, or empty'),
  reportingLine: z.string(), closingDate: z.string().describe('YYYY-MM-DD, or empty'),
  salary: z.string().describe('The salary as written, or empty'), openings: z.number().int().describe('Number of positions, 0 if not stated'),
  summary: z.string().describe('One or two sentences for the job card, at most 300 characters. Use the advert’s own summary if it has one'),
  description: z.string().describe('About the role, plain text paragraphs, as written in the advert'),
  responsibilities: z.array(z.string()), qualifications: z.array(z.string()), education: z.array(z.string()),
  experience: z.string(), skills: z.array(z.string()), competencies: z.array(z.string()),
  certifications: z.array(z.string()), benefits: z.array(z.string()),
})
const EXTRACT_PDF_MB = 8

/**
 * POST /api/portal/jobs/extract { text } or { pdf: base64, name, lists }
 * Reads a job advert into vacancy fields. Nothing is saved: the vacancy builder opens with them filled in.
 */
export async function extractRoute(req: Request, env: Env, me: User) {
  if (!can(me, 'jobs.manage')) return denied('import vacancies')
  if (req.method !== 'POST') return fail('Not found', 404)
  if (await overLimit(env, `extract:${me.id}`, 30, 3600)) return fail('That’s a lot of imports in one hour. Please wait a little.', 429)
  return extractJob(env, (await req.json().catch(() => ({}))) as Record<string, unknown>)
}

/**
 * Reads a job advert (text, or a PDF as base64) into vacancy fields. Used by the team's vacancy
 * builder and by the employer portal's "Post a vacancy", so both read adverts the same way.
 */
export async function extractJob(env: Env, b: Record<string, unknown>) {
  const text = clean(b.text, 40000, true)
  const pdf = typeof b.pdf === 'string' ? b.pdf.replace(/^data:[^,]*,/, '') : ''
  if (!text && !pdf) return fail('Paste the job advert, or choose a file.')
  if (pdf && pdf.length > EXTRACT_PDF_MB * 1.37 * 1024 * 1024) return fail(`The PDF is too large (the limit is ${EXTRACT_PDF_MB} MB).`)
  if (pdf && !/^[A-Za-z0-9+/=\s]+$/.test(pdf.slice(0, 2000))) return fail('That file could not be read.')
  const s = await settings(env)
  const ai = s.recruitment.aiAssist ? await getAi(env) : null
  const lists = (b.lists ?? {}) as Record<string, unknown>
  const fields = cleanList(lists.fields, 30, 80), employmentTypes = cleanList(lists.employmentTypes, 20, 80), workModes = cleanList(lists.workModes, 10, 80)
  const library = () => { const job = parseJobText(text); return { source: 'reader' as const, notice: '', job: { ...job, employmentType: closest(job.employmentType, employmentTypes) || job.employmentType, workMode: closest(job.workMode, workModes) || job.workMode } } }

  if (!ai) {
    if (!text) return fail('Reading PDF files needs the AI assistant (Settings → AI assistant). Instead, open the PDF, copy the text and paste it here, or upload a Word document.')
    return json({ ok: true, ...library() })
  }
  const instructions = `Read this job advert and fill in the vacancy fields. Copy the advert's own wording; do not invent anything (no salary, dates or benefits that are not there). Leave a field empty when the advert doesn't say. Put each bullet point as one list item. Skip "how to apply" instructions and contact details.
Today is ${nowIso().slice(0, 10)}. Career fields: ${fields.join(', ') || 'any'}. Employment types: ${employmentTypes.join(', ') || 'any'}. Work arrangements: ${workModes.join(', ') || 'any'}.`
  try {
    const content: Anthropic.Beta.BetaContentBlockParam[] = pdf
      ? [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf.replace(/\s/g, '') } }, { type: 'text', text: instructions }]
      : [{ type: 'text', text: `${instructions}\n\n<advert>\n${text}\n</advert>` }]
    const r = await askClaude(ai.key, ExtractSchema, content, 'low')
    const lines = (v: string[]) => cleanList(v, 30, 400).join('\n')
    return json({ ok: true, source: 'ai', notice: '', job: {
      title: clean(r.title, 120), ref: clean(r.ref, 30), department: clean(r.department, 80), location: clean(r.location, 120),
      employmentType: closest(r.employmentType, employmentTypes) || clean(r.employmentType, 60), workMode: closest(r.workMode, workModes), field: closest(r.field, fields),
      reportingLine: clean(r.reportingLine, 120), closingDate: /^\d{4}-\d{2}-\d{2}$/.test(r.closingDate) ? r.closingDate : '', salary: clean(r.salary, 120),
      openings: r.openings > 0 && r.openings < 1000 ? String(r.openings) : '', summary: clean(r.summary, 400), description: clean(r.description, 8000, true),
      responsibilities: lines(r.responsibilities), qualifications: lines(r.qualifications), education: lines(r.education), experience: clean(r.experience, 1000, true),
      skills: lines(r.skills), competencies: lines(r.competencies), certifications: lines(r.certifications), benefits: lines(r.benefits),
    } })
  } catch (err) {
    console.error('extract', err)
    if (!text) return fail(`${aiError(err)} You can also paste the advert's text instead.`, 502)
    return json({ ok: true, ...library(), notice: `${aiError(err)} Read with the built-in reader instead: check each field.` })
  }
}

// ---------- Settings → AI assistant ----------

/** GET/PUT/DELETE /api/settings/ai, POST /api/settings/ai/test. The key itself is never sent back. */
export async function aiSettingsRoute(req: Request, env: Env, path: string, me: User) {
  if (!can(me, 'settings.manage')) return denied('the AI settings')
  const status = async () => {
    const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'aiConnection'`).first<{ value: string }>().catch(() => null)
    const saved = row ? (JSON.parse(row.value) as AiConnection) : null
    return { saved: !!saved, by: saved?.by ?? null, at: saved?.at ?? null, fromWrangler: !!env.ANTHROPIC_API_KEY, model: MODEL }
  }
  if (path === '/api/settings/ai' && req.method === 'GET') return json({ ok: true, ...(await status()) })
  if (path === '/api/settings/ai' && req.method === 'PUT') {
    const key = clean(((await req.json().catch(() => ({}))) as { key?: unknown }).key, 300)
    if (!/^sk-ant-[\w-]{20,}$/.test(key)) return fail('That doesn’t look like an Anthropic API key (it starts with sk-ant-).')
    let secret: string
    try { secret = await encrypt(env, key) } catch (err) { return fail(err instanceof Error ? err.message : 'Could not save the key.') }
    await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('aiConnection', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
      .bind(JSON.stringify({ secret, by: me.name, at: nowIso() } satisfies AiConnection)).run()
    await logActivity(env, me.name, 'updated', 'settings', 'ai', 'Saved the AI key for the vacancy assistant')
    return json({ ok: true, ...(await status()) })
  }
  if (path === '/api/settings/ai' && req.method === 'DELETE') {
    await env.DB.prepare(`DELETE FROM settings WHERE key = 'aiConnection'`).run()
    await logActivity(env, me.name, 'updated', 'settings', 'ai', 'Removed the AI key for the vacancy assistant')
    return json({ ok: true, ...(await status()) })
  }
  if (path === '/api/settings/ai/test' && req.method === 'POST') {
    const ai = await getAi(env)
    if (!ai) return fail('No AI key is set up yet.')
    try {
      const r = await askClaude(ai.key, SuggestSchema, 'Suggest details for this vacancy.\ntitle: Payroll Officer', 'low')
      return json({ ok: true, message: `Connected. Claude suggested: ${[r.department, ...r.skills.slice(0, 3)].filter(Boolean).join(', ')}.` })
    } catch (err) { return fail(aiError(err), 502) }
  }
  return fail('Not found', 404)
}
