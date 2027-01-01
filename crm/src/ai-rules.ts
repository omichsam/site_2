// The AI services the portal can use: what each is, which one does a task, and how to read its answers.
// Kept apart from the database and the network, so it can be tested on its own (tests/ai-rules.test.mjs).

export const SERVICES = ['claude', 'openai', 'gemini'] as const
export type ServiceId = (typeof SERVICES)[number]

interface ServiceInfo {
  name: string
  company: string
  keyUrl: string
  keyLooks: RegExp
  keyHint: string
  defaultModel: string
  /** May it read candidates' CVs and emails before anyone has chosen? */
  candidates: boolean
  /** Shown before candidates' CVs and emails are switched on. */
  privacy: string
  /** [model, US$ per million tokens in, out]: list prices, December 2026. */
  models: [string, number, number][]
}

export const INFO: Record<ServiceId, ServiceInfo> = {
  claude: {
    name: 'Claude', company: 'Anthropic', keyUrl: 'https://platform.claude.com/settings/keys', keyLooks: /^sk-ant-[\w-]{20,}$/, keyHint: 'sk-ant-…',
    defaultModel: 'claude-opus-5-5', candidates: true,
    privacy: 'CVs, and candidates’ emails when AI drafts replies, are sent to Anthropic to be read. Say so in your privacy notice.',
    models: [['claude-opus-5-6', 4, 20], ['claude-opus-5-5', 4, 20], ['claude-sonnet-5-6', 2, 10], ['claude-haiku-5-5', 0.1, 0.5]],
  },
  openai: {
    name: 'OpenAI', company: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys', keyLooks: /^sk-(?!ant-)[\w-]{20,}$/, keyHint: 'sk-…',
    defaultModel: 'gpt-6.3-astra', candidates: false,
    privacy: 'CVs, and candidates’ emails when AI drafts replies, are sent to OpenAI to be read. Say so in your privacy notice.',
    models: [['gpt-6.3-astra', 8, 40], ['gpt-6.2-sol', 2, 10], ['gpt-6.1-terra', 1, 5], ['gpt-6-luna', 0.1, 0.5]],
  },
  gemini: {
    name: 'Gemini', company: 'Google', keyUrl: 'https://aistudio.google.com/apikey', keyLooks: /^(?!sk-)[\w.-]{20,200}$/, keyHint: 'AIza…',
    defaultModel: 'gemini-3.8-flash', candidates: false,
    privacy: 'Only switch this on if the key’s Google Cloud project has billing on. On the free tier, people at Google may read what is sent, and Google’s terms say not to send personal information.',
    models: [['gemini-4-carbon', 4, 20], ['gemini-4-neon', 3, 15], ['gemini-3.8-flash', 1.5, 7.5], ['gemini-3.5-flash-lite', 0.3, 2.5]],
  },
}

/**
 * What AI does in the portal. personal: it reads candidates' details, so only services allowed to may do it.
 * start: before anyone chooses. 'none' for a task that sends something new: it waits until someone switches it on.
 * builtIn: the portal has a tool of its own for when no service does it.
 */
export const TASKS = {
  vacancy: { label: 'Write vacancies', hint: 'Job details, descriptions and application questions.', personal: false, start: 'auto', builtIn: true },
  advert: { label: 'Read job adverts', hint: 'Fills in a vacancy from a pasted advert, a Word file or a PDF, for the team and for employers.', personal: false, start: 'auto', builtIn: true },
  cv: { label: 'Read CVs', hint: 'Fills in the candidate’s profile. Only services allowed to read candidates’ CVs are used.', personal: true, start: 'auto', builtIn: true },
  reply: { label: 'Draft replies to candidates', hint: 'For the team, and for employers who may message candidates. The candidate’s emails, first name, vacancy and booked interview are sent. A person always checks the draft and sends it.', personal: true, start: 'none', builtIn: false },
} as const
export type Task = keyof typeof TASKS
export const TASK_KEYS = Object.keys(TASKS) as Task[]

/** auto: the first connected service. none: the portal's built-in tools only. */
export type Choice = ServiceId | 'auto' | 'none'
export interface Saved { secret?: string; by?: string; at?: string; on?: boolean; model?: string; candidates?: boolean }
export interface AiConfig { services: Partial<Record<ServiceId, Saved>>; tasks: Partial<Record<Task, Choice>>; backup: ServiceId | ''; dailyLimit: number }

export const DAILY_LIMITS = [50, 100, 200, 500, 1000]
export const isService = (v: unknown): v is ServiceId => SERVICES.includes(v as ServiceId)
const isChoice = (v: unknown): v is Choice => v === 'auto' || v === 'none' || isService(v)
export const modelOk = (v: string) => /^[a-z0-9][\w.:-]{2,79}$/i.test(v)

/** Saved settings, whatever is stored, as a complete configuration. */
export function readConfig(raw: unknown): AiConfig {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<AiConfig>
  const services: AiConfig['services'] = {}
  for (const id of SERVICES) if (o.services?.[id]) services[id] = o.services[id]
  const tasks: AiConfig['tasks'] = {}
  for (const t of TASK_KEYS) tasks[t] = isChoice(o.tasks?.[t]) ? o.tasks[t] : TASKS[t].start
  return { services, tasks, backup: isService(o.backup) ? o.backup : '', dailyLimit: DAILY_LIMITS.includes(Number(o.dailyLimit)) ? Number(o.dailyLimit) : 200 }
}

export const isOn = (c: AiConfig, id: ServiceId) => c.services[id]?.on !== false
export const modelOf = (c: AiConfig, id: ServiceId) => c.services[id]?.model || INFO[id].defaultModel
export const readsCandidates = (c: AiConfig, id: ServiceId) => c.services[id]?.candidates ?? INFO[id].candidates

/** The services to try for a task, in order. hasKey: the services that are connected. */
export function servicesFor(c: AiConfig, task: Task, hasKey: readonly ServiceId[]): ServiceId[] {
  const choice = c.tasks[task] ?? TASKS[task].start
  if (choice === 'none') return []
  const usable = SERVICES.filter((id) => hasKey.includes(id) && isOn(c, id) && (!TASKS[task].personal || readsCandidates(c, id)))
  const first = choice === 'auto' ? usable.find((id) => id !== c.backup) ?? usable[0] : choice
  return [...new Set([first, c.backup])].filter((id): id is ServiceId => !!id && usable.includes(id as ServiceId))
}

export interface Tokens { input: number; output: number }
/** What a request cost in US$, from list prices, or null when the model isn't one we know. */
export function costOf(service: ServiceId, model: string, t: Tokens): number | null {
  const m = INFO[service].models.find(([id]) => id === model)
  return m ? (t.input * m[1] + t.output * m[2]) / 1e6 : null
}

// ---------- problems ----------

export type Problem = 'key' | 'busy' | 'model' | 'unreachable' | 'refused' | 'incomplete' | 'limit' | 'other'
export class AiError extends Error {
  problem: Problem
  constructor(problem: Problem, message: string) { super(message); this.problem = problem }
}
/** A problem as something a person can act on. */
export function problem(p: Problem, name: string, status = 0): AiError {
  const text: Record<Problem, string> = {
    key: `${name} did not accept the key. Check it in Settings → AI services.`,
    busy: `${name} is busy, or the account has reached its limit or run out of credit. Try again in a minute.`,
    model: `${name} doesn’t offer the chosen model to this account. Choose another in Settings → AI services.`,
    unreachable: `${name} could not be reached.`,
    refused: `${name} could not help with this one. Try rewording it.`,
    incomplete: `${name}’s answer was incomplete. Please try again.`,
    limit: 'Today’s limit for AI requests has been reached (Settings → AI services).',
    other: `${name} returned an error${status ? ` (${status})` : ''}.`,
  }
  return new AiError(p, text[p])
}
/** What an unsuccessful HTTP answer means. */
export function problemOf(status: number, body: unknown): Problem {
  const e = (body as { error?: { details?: { reason?: string }[] } } | null)?.error
  if (status === 401 || status === 403 || (Array.isArray(e?.details) && e.details.some((d) => d?.reason === 'API_KEY_INVALID'))) return 'key'
  if (status === 429 || status === 402 || status === 503 || status === 529) return 'busy'
  return status === 404 ? 'model' : 'other'
}

// ---------- OpenAI and Gemini: requests and answers ----------

/** What is sent: text, and PDFs as base64. */
export type Part = { text: string } | { pdf: string }
export interface Ask { model: string; system: string; parts: Part[]; schema: unknown; effort: 'low' | 'medium'; maxTokens: number }

export const openAiBody = (a: Ask) => ({
  model: a.model, instructions: a.system, max_output_tokens: a.maxTokens, reasoning: { effort: a.effort },
  store: false, // OpenAI otherwise keeps every request and answer for at least 30 days.
  input: [{ role: 'user', content: a.parts.map((p) => ('pdf' in p
    ? { type: 'input_file', filename: 'document.pdf', file_data: `data:application/pdf;base64,${p.pdf}` }
    : { type: 'input_text', text: p.text })) }],
  text: { format: { type: 'json_schema', name: 'answer', strict: true, schema: a.schema } },
})

export const geminiBody = (a: Ask) => ({
  systemInstruction: { parts: [{ text: a.system }] },
  contents: [{ role: 'user', parts: a.parts.map((p) => ('pdf' in p ? { inlineData: { mimeType: 'application/pdf', data: p.pdf } } : { text: p.text })) }],
  generationConfig: { maxOutputTokens: a.maxTokens, responseMimeType: 'application/json', responseJsonSchema: a.schema, thinkingConfig: { thinkingLevel: a.effort.toUpperCase() } },
})

export interface Answer { text: string; tokens: Tokens; problem?: Problem }
const n = (v: unknown) => (Number.isFinite(v) ? Number(v) : 0)

export function openAiAnswer(raw: unknown): Answer {
  const r = (raw ?? {}) as { status?: string; incomplete_details?: { reason?: string } | null; output?: { type?: string; content?: { type?: string; text?: string }[] }[]; usage?: { input_tokens?: number; output_tokens?: number } }
  const tokens = { input: n(r.usage?.input_tokens), output: n(r.usage?.output_tokens) }
  const parts = (r.output ?? []).filter((o) => o.type === 'message').flatMap((o) => o.content ?? [])
  const text = parts.filter((c) => c.type === 'output_text').map((c) => c.text ?? '').join('')
  if (parts.some((c) => c.type === 'refusal') || r.incomplete_details?.reason === 'content_filter') return { text, tokens, problem: 'refused' }
  return !text || (r.status && r.status !== 'completed') ? { text, tokens, problem: 'incomplete' } : { text, tokens }
}

export function geminiAnswer(raw: unknown): Answer {
  const r = (raw ?? {}) as { promptFeedback?: { blockReason?: string }; candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[]
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } }
  const u = r.usageMetadata, tokens = { input: n(u?.promptTokenCount), output: n(u?.candidatesTokenCount) + n(u?.thoughtsTokenCount) }
  const c = r.candidates?.[0]
  const text = (c?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('')
  if (r.promptFeedback?.blockReason || ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'].includes(c?.finishReason ?? '')) return { text, tokens, problem: 'refused' }
  return !text || c?.finishReason !== 'STOP' ? { text, tokens, problem: 'incomplete' } : { text, tokens }
}
