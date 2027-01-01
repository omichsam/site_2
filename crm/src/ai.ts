// Settings → AI services: the connections to Claude, OpenAI and Gemini, which one does what, and every
// request to them. The rules (who does a task, how answers are read) are in ai-rules.ts.
// Keys are stored encrypted (mailconn.ts) and never sent back. What is sent and answered is not recorded.
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import * as z from 'zod/v4'
import { logActivity } from './activity'
import {
  type AiConfig, AiError, type Answer, type Ask, type Choice, DAILY_LIMITS, geminiAnswer, geminiBody, INFO, isOn, isService, modelOf, modelOk, openAiAnswer, openAiBody,
  type Part, problem, problemOf, readConfig, readsCandidates, type Saved, SERVICES, type ServiceId, servicesFor, type Task, TASK_KEYS, TASKS, costOf,
} from './ai-rules'
import type { User } from './auth'
import { decrypt, encrypt } from './mailconn'
import { can, denied } from './permissions'
import { accessOf, mayChange, type Settings, settings } from './settings'
import { type Env, clean, fail, json, nowIso, overLimit } from './util'

const CONFIG = 'aiServices'
/** Where the Claude key was kept before there were several services. Still read until the settings are next saved. */
const OLD_KEY = 'aiConnection'
const TIMEOUT = 90_000

async function config(env: Env): Promise<AiConfig> {
  const rows = (await env.DB.prepare('SELECT key, value FROM settings WHERE key IN (?, ?)').bind(CONFIG, OLD_KEY).all<{ key: string; value: string }>()).results
  const read = (key: string) => { try { return JSON.parse(rows.find((r) => r.key === key)?.value ?? 'null') } catch { return null } }
  const c = readConfig(read(CONFIG))
  const old = read(OLD_KEY) as Saved | null
  if (old?.secret && !c.services.claude?.secret) c.services.claude = { ...c.services.claude, secret: old.secret, by: old.by, at: old.at }
  return c
}
/** Saves the settings; an old Claude key has moved into them, so its row goes. */
const save = (env: Env, c: AiConfig) => env.DB.batch([
  env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(CONFIG, JSON.stringify(c)),
  env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(OLD_KEY),
])

const serverKey = (env: Env, id: ServiceId) => (id === 'claude' ? env.ANTHROPIC_API_KEY : undefined)
async function keyOf(env: Env, c: AiConfig, id: ServiceId) {
  const secret = c.services[id]?.secret
  return (secret ? await decrypt(env, secret).catch(() => '') : '') || serverKey(env, id) || ''
}

interface Ready { id: ServiceId; key: string; model: string }
/** The services that will do a task, in the order they are tried. */
export interface AiRoute { task: Task | 'test'; name: string; /** Everyone it may be sent to, for the notice beside the button. */ sentTo?: string; services: Ready[]; dailyLimit: number }

/** Who does this task, or null when it is left to the portal's built-in tools. */
export async function aiFor(env: Env, s: Settings, task: Task): Promise<AiRoute | null> {
  if (!s.recruitment.aiAssist) return null
  const c = await config(env).catch(() => null)
  if (!c) return null
  const keys = new Map<ServiceId, string>()
  for (const id of SERVICES) { const key = await keyOf(env, c, id); if (key) keys.set(id, key) }
  const services = servicesFor(c, task, [...keys.keys()]).map((id) => ({ id, key: keys.get(id)!, model: modelOf(c, id) }))
  return services.length ? { task, name: INFO[services[0].id].name, sentTo: services.map((x, i) => (i ? ` (or ${INFO[x.id].name} if that fails)` : INFO[x.id].name)).join(''), services, dailyLimit: c.dailyLimit } : null
}

// ---------- asking ----------

/** Tests only (.dev.vars): a stand-in for all three services, on this computer. Any other address is ignored. */
const testUrl = (env: Env) => (/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(env.AI_TEST_URL ?? '') ? env.AI_TEST_URL! : '')

async function askClaude(env: Env, w: Ready, a: Ask, schema: z.ZodType, retries: number): Promise<Answer> {
  const client = new Anthropic({ apiKey: w.key, timeout: TIMEOUT, maxRetries: retries, ...(testUrl(env) ? { baseURL: `${testUrl(env)}/claude` } : {}) })
  try {
    const msg = await client.beta.messages.create({
      model: w.model, max_tokens: a.maxTokens, system: a.system,
      // If the model declines, the API retries the same request on a suitable model. Haiku has no such fallback.
      ...(w.model.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
      output_config: { effort: a.effort, format: betaZodOutputFormat(schema) },
      messages: [{ role: 'user', content: a.parts.map((p) => ('pdf' in p
        ? { type: 'document' as const, source: { type: 'base64' as const, media_type: 'application/pdf' as const, data: p.pdf } }
        : { type: 'text' as const, text: p.text })) }],
    })
    const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
    const u = msg.usage
    const tokens = { input: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), output: u.output_tokens }
    if (msg.stop_reason === 'refusal') return { text, tokens, problem: 'refused' }
    return msg.stop_reason === 'end_turn' && text ? { text, tokens } : { text, tokens, problem: 'incomplete' }
  } catch (err) {
    if (err instanceof Anthropic.APIConnectionError) throw problem('unreachable', INFO.claude.name)
    if (err instanceof Anthropic.APIError) throw problem(problemOf(err.status ?? 0, null), INFO.claude.name, err.status)
    throw err
  }
}

/** OpenAI and Gemini: one JSON request, one JSON answer. */
async function post(id: ServiceId, url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  let res: Response
  let data: unknown
  try {
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT) })
    data = await res.json().catch(() => null)
  } catch { throw problem('unreachable', INFO[id].name) }
  if (!res.ok) throw problem(problemOf(res.status, data), INFO[id].name, res.status)
  return data
}
const askOpenAi = async (env: Env, w: Ready, a: Ask) =>
  openAiAnswer(await post('openai', `${testUrl(env) ? `${testUrl(env)}/openai` : 'https://api.openai.com'}/v1/responses`, { authorization: `Bearer ${w.key}` }, openAiBody(a)))
const askGemini = async (env: Env, w: Ready, a: Ask) =>
  geminiAnswer(await post('gemini', `${testUrl(env) ? `${testUrl(env)}/gemini` : 'https://generativelanguage.googleapis.com'}/v1beta/models/${encodeURIComponent(w.model)}:generateContent`, { 'x-goog-api-key': w.key }, geminiBody(a)))

/** The shape of the answer as JSON Schema, for the services that take it that way. */
function jsonSchema(schema: z.ZodType) {
  const { $schema: _, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>
  return rest
}

/** Midnight in Nairobi, when the daily limit starts again. */
function dayStart() {
  const nairobi = 3 * 3600e3
  return new Date(Math.floor((Date.now() + nairobi) / 86400e3) * 86400e3 - nairobi).toISOString()
}
/** Requests since midnight. Tests of a connection are recorded but don't count. */
const usedToday = async (env: Env) =>
  (await env.DB.prepare(`SELECT count(*) AS n FROM ai_usage WHERE created_at >= ? AND task != 'test'`).bind(dayStart()).first<{ n: number }>())?.n ?? 0

/**
 * Asks the route's services in turn until one gives an answer of the right shape, and records each try.
 * Throws an AiError with a message for people when none does.
 */
export async function askAi<T extends z.ZodType>(env: Env, route: AiRoute, schema: T, parts: string | Part[], opts: { effort: 'low' | 'medium'; system: string; who: string }): Promise<{ data: z.infer<T>; by: string }> {
  const errors: AiError[] = []
  for (const w of route.services) {
    const name = INFO[w.id].name
    if (route.task !== 'test' && await usedToday(env) >= route.dailyLimit) { errors.push(problem('limit', name)); break }
    const ask: Ask = { model: w.model, system: opts.system, parts: typeof parts === 'string' ? [{ text: parts }] : parts, schema: w.id === 'claude' ? null : jsonSchema(schema), effort: opts.effort, maxTokens: 16000 }
    let answer: Answer = { text: '', tokens: { input: 0, output: 0 } }
    let failed: AiError | null = null
    let data: z.infer<T> | undefined
    try {
      // With another service waiting there is no need to try the same one again.
      answer = w.id === 'claude' ? await askClaude(env, w, ask, schema, route.services.length > 1 ? 0 : 1) : w.id === 'openai' ? await askOpenAi(env, w, ask) : await askGemini(env, w, ask)
      if (answer.problem) throw problem(answer.problem, name)
      let raw: unknown
      try { raw = JSON.parse(answer.text) } catch { throw problem('incomplete', name) }
      const checked = schema.safeParse(raw)
      if (!checked.success) throw problem('incomplete', name)
      data = checked.data
    } catch (err) {
      failed = err instanceof AiError ? err : problem('other', name)
      console.error('ai', route.task, w.id, w.model, failed.problem, err instanceof AiError ? '' : err)
      errors.push(failed)
    }
    await env.DB.prepare('INSERT INTO ai_usage (task, service, model, ok, problem, input_tokens, output_tokens, cost_usd, who, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(route.task, w.id, w.model, failed ? 0 : 1, failed?.problem ?? null, answer.tokens.input, answer.tokens.output, costOf(w.id, w.model, answer.tokens), clean(opts.who, 120), nowIso())
      .run().catch((err) => console.error('ai usage', err))
    if (!failed) return { data: data as z.infer<T>, by: name }
  }
  throw new AiError(errors[0]?.problem ?? 'other', [...new Set(errors.map((e) => e.message))].join(' ') || 'No AI service is available.')
}

/** A message a person can act on. */
export const aiError = (err: unknown) => (err instanceof AiError ? err.message : 'The assistant failed.')

/** Kept 13 months, so a month can be compared with the same month last year. */
export const pruneAiUsage = (env: Env) => env.DB.prepare('DELETE FROM ai_usage WHERE created_at < ?').bind(new Date(Date.now() - 396 * 86400e3).toISOString()).run()

// ---------- Settings → AI services ----------

const TestSchema = z.object({ department: z.string(), skills: z.array(z.string()).describe('Three skills, short phrases') })

async function overview(env: Env) {
  const c = await config(env)
  const [month, recent, today] = await Promise.all([
    env.DB.prepare(`SELECT service, count(*) AS requests, sum(ok = 0) AS failed, sum(cost_usd) AS cost, sum(ok = 1 AND cost_usd IS NULL) AS unpriced FROM ai_usage WHERE created_at >= ? GROUP BY service`)
      .bind(new Date(Date.now() - 30 * 86400e3).toISOString()).all(),
    env.DB.prepare('SELECT task, service, model, ok, problem, cost_usd, who, created_at FROM ai_usage ORDER BY id DESC LIMIT 20').all(),
    usedToday(env),
  ])
  const services = []
  const connected: ServiceId[] = []
  for (const id of SERVICES) {
    const { name, company, keyUrl, keyHint, privacy, models, defaultModel } = INFO[id], x = c.services[id]
    const hasKey = !!(await keyOf(env, c, id))
    if (hasKey) connected.push(id)
    services.push({
      id, name, company, keyUrl, keyHint, privacy, defaultModel, models: models.map(([m, input, output]) => ({ id: m, input, output })),
      connected: hasKey, fromServer: hasKey && !x?.secret, by: x?.secret ? x.by ?? null : null, at: x?.secret ? x.at ?? null : null,
      /** Saved, but SETTINGS_KEY has changed since: it can't be read and must be pasted again. */
      unreadable: !!x?.secret && !hasKey,
      on: isOn(c, id), model: modelOf(c, id), candidates: readsCandidates(c, id),
    })
  }
  return {
    services, backup: c.backup, dailyLimit: c.dailyLimit, limits: DAILY_LIMITS, usedToday: today, month: month.results, recent: recent.results,
    tasks: TASK_KEYS.map((key) => ({ key, label: TASKS[key].label, hint: TASKS[key].hint, builtIn: TASKS[key].builtIn, choice: c.tasks[key], used: servicesFor(c, key, connected) })),
    ...(testUrl(env) ? { testing: true } : {}),
  }
}

/**
 * GET    /api/settings/ai                      everything on the page (never a key)
 * PUT    /api/settings/ai                      { tasks, backup, dailyLimit }
 * PUT    /api/settings/ai/services/:id         { key?, on?, model?, candidates? }
 * DELETE /api/settings/ai/services/:id         removes the key
 * POST   /api/settings/ai/services/:id/test    asks it one small question
 */
export async function aiSettingsRoute(req: Request, env: Env, path: string, me: User) {
  if (!can(me, 'settings.manage')) return denied('the AI settings')
  if (req.method !== 'GET' && !mayChange(accessOf(await settings(env), 'ai'), me.role === 'admin', true)) return fail('AI services: only admins can change these settings.', 403)
  const body = async () => ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const done = async (what?: string) => {
    if (what) await logActivity(env, me.name, 'updated', 'settings', 'ai', what)
    return json({ ok: true, ...(await overview(env)) })
  }
  if (path === '/api/settings/ai') {
    if (req.method === 'GET') return done()
    if (req.method !== 'PUT') return fail('Not found', 404)
    const b = await body()
    const c = await config(env)
    const tasks = (b.tasks ?? {}) as Record<string, Choice>
    const next = readConfig({ ...c, tasks: { ...c.tasks, ...tasks }, backup: b.backup === undefined ? c.backup : b.backup, dailyLimit: b.dailyLimit === undefined ? c.dailyLimit : b.dailyLimit })
    await save(env, next)
    const word = (v: Choice | '' | undefined, t?: Task) => (isService(v) ? INFO[v].name : v === 'none' ? (t && !TASKS[t].builtIn ? 'off' : 'built-in tools') : v === 'auto' ? 'automatic' : 'none')
    return done(`Changed which AI does what: ${TASK_KEYS.map((t) => `${TASKS[t].label.toLowerCase()}: ${word(next.tasks[t], t)}`).join(', ')}; backup: ${word(next.backup)}; ${next.dailyLimit} requests a day`)
  }

  const m = path.match(/^\/api\/settings\/ai\/services\/([a-z]+)(\/test)?$/)
  if (!m || !isService(m[1])) return fail('Not found', 404)
  const id = m[1], info = INFO[id]

  if (m[2]) {
    if (req.method !== 'POST') return fail('Not found', 404)
    if (await overLimit(env, `aitest:${me.id}`, 20, 3600)) return fail('That’s a lot of tests in one hour. Please wait a little.', 429)
    const c = await config(env)
    const key = await keyOf(env, c, id)
    if (!key) return fail(`${info.name} isn’t connected yet.`)
    try {
      const r = await askAi(env, { task: 'test', name: info.name, services: [{ id, key, model: modelOf(c, id) }], dailyLimit: 0 }, TestSchema,
        'Which department does a Payroll Officer usually work in, and which three skills matter most?', { effort: 'low', system: 'You help a recruitment team in Nairobi, Kenya. Answer briefly.', who: me.name })
      return json({ ok: true, message: `${info.name} works. It answered: ${[r.data.department, ...r.data.skills.slice(0, 3)].map((x) => clean(x, 60)).filter(Boolean).join(', ')}.` })
    } catch (err) { return fail(aiError(err), 502) }
  }

  if (req.method === 'DELETE') {
    const c = await config(env)
    const { secret: _s, by: _b, at: _a, ...rest } = c.services[id] ?? {}
    c.services[id] = rest
    await save(env, c)
    return done(`Removed the ${info.name} key`)
  }
  if (req.method !== 'PUT') return fail('Not found', 404)
  const b = await body()
  const changed: string[] = []
  const patch: Saved = {}
  if (b.key !== undefined) {
    const key = clean(b.key, 300)
    if (!info.keyLooks.test(key)) return fail(`That doesn’t look like a key for ${info.name} (it looks like ${info.keyHint}).`)
    try { patch.secret = await encrypt(env, key) } catch (err) { return fail(err instanceof Error ? err.message : 'Could not save the key.') }
    patch.by = me.name; patch.at = nowIso()
    changed.push('saved its key')
  }
  if (b.model !== undefined) {
    const model = clean(b.model, 80) || info.defaultModel
    if (!modelOk(model)) return fail('That doesn’t look like a model name.')
    patch.model = model
    changed.push(`model ${model}`)
  }
  if (typeof b.on === 'boolean') { patch.on = b.on; changed.push(b.on ? 'switched on' : 'switched off') }
  if (typeof b.candidates === 'boolean') { patch.candidates = b.candidates; changed.push(b.candidates ? 'may read candidates’ CVs and emails' : 'may not read candidates’ CVs and emails') }
  if (!changed.length) return fail('Nothing to change.')
  const c = await config(env)
  c.services[id] = { ...c.services[id], ...patch }
  await save(env, c)
  return done(`${info.name}: ${changed.join(', ')}`)
}
