// Drafts a reply to a candidate with the AI service chosen for it (Settings → AI services → Draft replies
// to candidates, off until someone chooses one). For our team in the conversation, and for employers in a
// candidate's Messages. The draft goes into the box of the person who asked: nothing here sends, saves
// or records what was written.
import * as z from 'zod/v4'
import { type AiRoute, askAi } from './ai'
import { type Line, type Tone, draftPrompt, draftSystem, tidyDraft } from './reply-rules'
import { salaryText } from './recruitment'
import { type Env, fail } from './util'

const DraftSchema = z.object({
  reply: z.string().describe('The email, plain text, paragraphs separated by an empty line'),
  check: z.array(z.string()).describe('At most 4 short notes for the sender: gaps to fill in or facts to confirm before sending. Empty when there are none.'),
})

interface For { enquiryId: number; jobId: number | null; name: string; conversation: Line[]; sender: string; who: string; tone: Tone; hint: string }

/** Our team's conversation with a candidate: the newest emails that arrived. Notes and the log stay here. */
export async function teamConversation(env: Env, enquiryId: number): Promise<Line[]> {
  const mails = (await env.DB.prepare(`SELECT kind, body, created_at FROM messages WHERE enquiry_id = ? AND kind IN ('in', 'out') AND COALESCE(delivery, '') != 'failed' ORDER BY created_at DESC, id DESC LIMIT 12`).bind(enquiryId)
    .all<{ kind: string; body: string; created_at: string }>()).results.reverse()
  return mails.map((m) => ({ from: m.kind === 'in' ? 'them' : 'us', body: m.body ?? '', at: m.created_at }))
}

/** What the AI is given: the conversation, the published advert and a booked interview. */
export async function replyPrompt(env: Env, x: Pick<For, 'enquiryId' | 'jobId' | 'name' | 'conversation' | 'hint'>) {
  const job = x.jobId ? await env.DB.prepare(`SELECT title, location, work_mode, employment_type, closing_date, summary, description, responsibilities, qualifications, benefits,
      salary, currency, salary_min, salary_max, salary_period, show_salary, published_at FROM jobs WHERE id = ?`).bind(x.jobId).first<Record<string, string | null> & Parameters<typeof salaryText>[0]>() : null
  // Only what the candidate can already see: the advert, and an interview they have booked.
  const advert: [string, string | null][] = !job ? [] : !job.published_at ? [] : [
    ['Job', job.title], ['Location', job.location], ['Work arrangement', job.work_mode], ['Employment type', job.employment_type], ['Salary', salaryText(job)], ['Closing date', job.closing_date],
    ['Summary', job.summary], ['About the role', job.description], ['Responsibilities', job.responsibilities], ['Qualifications', job.qualifications], ['Benefits', job.benefits]]
  const now = new Date(Date.now() + 3 * 3600e3).toISOString()
  const slot = await env.DB.prepare(`SELECT starts_on, starts_at, minutes, format, location, meeting_link FROM interview_slots WHERE enquiry_id = ? AND starts_on || ' ' || starts_at > ? ORDER BY starts_on, starts_at LIMIT 1`)
    .bind(x.enquiryId, now.slice(0, 16).replace('T', ' ')).first<{ starts_on: string; starts_at: string; minutes: number; format: string | null; location: string | null; meeting_link: string | null }>()
  const interview = slot ? [`${slot.starts_on} at ${slot.starts_at} Nairobi time, ${slot.minutes} minutes`, slot.format, slot.location, slot.meeting_link].filter(Boolean).join(', ') : ''
  return draftPrompt({ ...x, advert, interview, today: now.slice(0, 10) })
}

/** A draft, or the answer to give when there is nothing to reply to. Throws an AiError when no service could. */
export async function draftReply(env: Env, ai: AiRoute, x: For) {
  if (!x.hint && !x.conversation.some((m) => m.from === 'them')) return fail('The candidate hasn’t written yet. Say in a few words what the message should be about.')
  const { data, by } = await askAi(env, ai, DraftSchema, await replyPrompt(env, x), { effort: 'low', system: draftSystem(x.sender, x.tone), who: x.who })
  const draft = tidyDraft(data)
  return draft.reply ? { ...draft, by } : fail('The draft came back empty. Please try again.', 502)
}
