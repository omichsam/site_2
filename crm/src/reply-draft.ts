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

/** A draft, or the answer to give when there is nothing to reply to. Throws an AiError when no service could. */
export async function draftReply(env: Env, ai: AiRoute, x: For) {
  if (!x.hint && !x.conversation.some((m) => m.from === 'them')) return fail('The candidate hasn’t written yet. Say in a few words what the message should be about.')
  const job = x.jobId ? await env.DB.prepare(`SELECT title, location, work_mode, employment_type, closing_date, summary, description, responsibilities, qualifications, benefits,
      salary, currency, salary_min, salary_max, salary_period, show_salary, published_at FROM jobs WHERE id = ?`).bind(x.jobId).first<Record<string, string | null> & Parameters<typeof salaryText>[0]>() : null
  // Only what the candidate can already see: the advert, and an interview they have booked.
  const advert: [string, string | null][] = !job ? [] : !job.published_at ? [['Job', job.title]] : [
    ['Job', job.title], ['Location', job.location], ['Work arrangement', job.work_mode], ['Employment type', job.employment_type], ['Salary', salaryText(job)], ['Closing date', job.closing_date],
    ['Summary', job.summary], ['About the role', job.description], ['Responsibilities', job.responsibilities], ['Qualifications', job.qualifications], ['Benefits', job.benefits]]
  const now = new Date(Date.now() + 3 * 3600e3).toISOString()
  const slot = await env.DB.prepare(`SELECT starts_on, starts_at, minutes, format, location, meeting_link FROM interview_slots WHERE enquiry_id = ? AND starts_on || ' ' || starts_at > ? ORDER BY starts_on, starts_at LIMIT 1`)
    .bind(x.enquiryId, now.slice(0, 16).replace('T', ' ')).first<{ starts_on: string; starts_at: string; minutes: number; format: string | null; location: string | null; meeting_link: string | null }>()
  const interview = slot ? [`${slot.starts_on} at ${slot.starts_at} Nairobi time, ${slot.minutes} minutes`, slot.format, slot.location, slot.meeting_link].filter(Boolean).join(', ') : ''
  const { data, by } = await askAi(env, ai, DraftSchema, draftPrompt({ ...x, advert, interview, today: now.slice(0, 10) }), { effort: 'low', system: draftSystem(x.sender, x.tone), who: x.who })
  const draft = tidyDraft(data)
  return draft.reply ? { ...draft, by } : fail('The draft came back empty. Please try again.', 502)
}
