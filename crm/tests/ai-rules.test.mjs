// Which AI service does a task, what is sent to each, and how their answers are read.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { costOf, geminiAnswer, geminiBody, INFO, openAiAnswer, openAiBody, problemOf, readConfig, servicesFor, SERVICES } from '../src/ai-rules.ts'

const ALL = [...SERVICES]
const cfg = (x = {}) => readConfig(x)

test('nothing saved: automatic, no backup, and only Claude may read CVs', () => {
  assert.deepEqual(servicesFor(cfg(), 'vacancy', []), [])
  assert.deepEqual(servicesFor(cfg(), 'vacancy', ['gemini']), ['gemini'])
  assert.deepEqual(servicesFor(cfg(), 'cv', ALL), ['claude'])
  assert.deepEqual(servicesFor(cfg(), 'cv', ['openai', 'gemini']), [])
})

test('drafting replies waits until someone chooses it, and then needs permission to read candidates’ emails', () => {
  assert.deepEqual(servicesFor(cfg(), 'reply', ALL), [])
  assert.deepEqual(servicesFor(cfg({ tasks: { reply: 'auto' } }), 'reply', ALL), ['claude'])
  assert.deepEqual(servicesFor(cfg({ tasks: { reply: 'openai' }, backup: 'gemini' }), 'reply', ALL), [])
})

test('the chosen service goes first, then the backup, each once', () => {
  assert.deepEqual(servicesFor(cfg({ tasks: { advert: 'gemini' }, backup: 'openai' }), 'advert', ALL), ['gemini', 'openai'])
  assert.deepEqual(servicesFor(cfg({ tasks: { advert: 'openai' }, backup: 'openai' }), 'advert', ALL), ['openai'])
  assert.deepEqual(servicesFor(cfg({ backup: 'claude' }), 'advert', ['claude', 'openai']), ['openai', 'claude'])
  assert.deepEqual(servicesFor(cfg({ backup: 'claude' }), 'advert', ['claude']), ['claude'])
})

test('a service that is off or not connected is passed over', () => {
  assert.deepEqual(servicesFor(cfg({ tasks: { vacancy: 'openai' }, backup: 'claude' }), 'vacancy', ['claude']), ['claude'])
  assert.deepEqual(servicesFor(cfg({ tasks: { vacancy: 'openai' }, services: { openai: { on: false } } }), 'vacancy', ALL), [])
  assert.deepEqual(servicesFor(cfg({ tasks: { vacancy: 'none' }, backup: 'claude' }), 'vacancy', ALL), [])
})

test('a backup without permission never gets a CV', () => {
  const c = { tasks: { cv: 'claude' }, backup: 'gemini' }
  assert.deepEqual(servicesFor(cfg(c), 'cv', ALL), ['claude'])
  assert.deepEqual(servicesFor(cfg({ ...c, services: { gemini: { candidates: true } } }), 'cv', ALL), ['claude', 'gemini'])
  assert.deepEqual(servicesFor(cfg({ ...c, services: { claude: { candidates: false } } }), 'cv', ALL), [])
})

test('odd saved values fall back to the defaults', () => {
  const c = cfg({ tasks: { cv: 'skynet' }, backup: 'x', dailyLimit: -5, services: { other: {} } })
  assert.deepEqual([c.tasks.cv, c.backup, c.dailyLimit, c.services], ['auto', '', 200, {}])
  assert.equal(readConfig(null).dailyLimit, 200)
})

test('each default model has a price; an unknown one has none', () => {
  for (const id of ALL) assert.ok(costOf(id, INFO[id].defaultModel, { input: 1000, output: 1000 }) > 0, id)
  assert.equal(costOf('claude', 'claude-opus-5-5', { input: 1e6, output: 1e6 }), 24)
  assert.equal(costOf('openai', 'something-new', { input: 1, output: 1 }), null)
})

const ask = { model: 'm', system: 'S', parts: [{ pdf: 'QUJD' }, { text: 'T' }], schema: { type: 'object' }, effort: 'low', maxTokens: 100 }
test('requests: OpenAI is told not to store them; both take PDFs and the shape of the answer', () => {
  const o = openAiBody(ask)
  assert.equal(o.store, false)
  assert.equal(o.input[0].content[0].file_data, 'data:application/pdf;base64,QUJD')
  assert.deepEqual([o.text.format.strict, o.text.format.schema], [true, ask.schema])
  const g = geminiBody(ask)
  assert.deepEqual(g.contents[0].parts, [{ inlineData: { mimeType: 'application/pdf', data: 'QUJD' } }, { text: 'T' }])
  assert.deepEqual(g.generationConfig.responseJsonSchema, ask.schema)
})

test('OpenAI answers: text, refusal, cut short', () => {
  const msg = (content, extra) => ({ status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content }], usage: { input_tokens: 5, output_tokens: 7 }, ...extra })
  assert.deepEqual(openAiAnswer(msg([{ type: 'output_text', text: '{}' }])), { text: '{}', tokens: { input: 5, output: 7 } })
  assert.equal(openAiAnswer(msg([{ type: 'refusal', refusal: 'no' }])).problem, 'refused')
  assert.equal(openAiAnswer(msg([{ type: 'output_text', text: '{"a' }], { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } })).problem, 'incomplete')
  assert.equal(openAiAnswer(null).problem, 'incomplete')
})

test('Gemini answers: thoughts are left out but paid for; blocked and cut short are problems', () => {
  const c = (finishReason, parts) => ({ candidates: [{ finishReason, content: { parts } }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 7, thoughtsTokenCount: 3 } })
  assert.deepEqual(geminiAnswer(c('STOP', [{ text: 'hm', thought: true }, { text: '{}' }])), { text: '{}', tokens: { input: 5, output: 10 } })
  assert.equal(geminiAnswer(c('MAX_TOKENS', [{ text: '{' }])).problem, 'incomplete')
  assert.equal(geminiAnswer(c('SAFETY', [])).problem, 'refused')
  assert.equal(geminiAnswer({ promptFeedback: { blockReason: 'SAFETY' } }).problem, 'refused')
})

test('HTTP errors: a wrong key is recognised for each service (Gemini answers 400)', () => {
  assert.equal(problemOf(401, null), 'key')
  assert.equal(problemOf(400, { error: { details: [{ reason: 'API_KEY_INVALID' }] } }), 'key')
  assert.equal(problemOf(400, { error: { message: 'bad' } }), 'other')
  assert.deepEqual([429, 404, 500].map((s) => problemOf(s, null)), ['busy', 'model', 'other'])
})
