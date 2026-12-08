// Where an application goes besides this portal (Post a job → How people apply → Through this portal):
//  - a copy by email, with the CV attached, to the address the employer gave (apply_forward);
//  - the application as JSON to the employer's own system (apply_hook, https only).
// Runs after the application is saved (ctx.waitUntil), so the applicant never waits for it; each
// outcome is noted on the application's history.
import { readBlob } from './blobs'
import { getEnquiry, logEvent } from './enquiries'
import { type MailFile, sendMail } from './mail'
import type { JobRow } from './recruitment'
import type { Settings } from './settings'
import type { Env } from './util'

export interface Delivered {
  ref: string; name: string; email: string; phone: string; message: string; cvLink: string
  details: Record<string, string>; cv?: { key: string; name: string; type: string; size: number }
}

export async function deliverApplication(env: Env, s: Settings, job: JobRow, a: Delivered) {
  if (!job.apply_forward && !job.apply_hook) return
  const e = await getEnquiry(env, a.ref)
  const note = (text: string) => (e ? logEvent(env, e.id, text, 'System') : Promise.resolve())
  const lines = Object.entries(a.details).filter(([k, v]) => v && k !== 'Screening').map(([k, v]) => `${k}: ${v}`)

  if (job.apply_forward) {
    try {
      const files: MailFile[] = []
      if (a.cv) {
        const bytes = await readBlob(env, a.cv.key)
        if (bytes) files.push({ name: a.cv.name, type: a.cv.type, content: bytes })
      }
      const text = [
        `New application for ${job.title}${job.ref ? ` (${job.ref})` : ''}, received through ${s.senderName}.`,
        [`Name: ${a.name}`, `Email: ${a.email}`, a.phone ? `Phone: ${a.phone}` : '', a.cvLink ? `CV link: ${a.cvLink}` : '', ...lines].filter(Boolean).join('\n'),
        a.message ? `Cover letter:\n\n${a.message}` : '',
        files.length ? 'The CV is attached.' : a.cvLink ? 'The applicant shared a link to their CV (above).' : 'No CV was sent.',
        `Reference: ${a.ref}. Reply to this email to write to the applicant.`,
      ].filter(Boolean).join('\n\n')
      const r = await sendMail(env, { to: job.apply_forward, subject: `Application: ${a.name} for ${job.title}`, text, replyTo: a.email, attachments: files })
      await note(r.status === 'failed' ? `Could not email a copy to ${job.apply_forward}: ${r.error ?? 'unknown error'}` : `A copy was emailed to ${job.apply_forward}`)
    } catch (err) { console.error('apply forward', err); await note(`Could not email a copy to ${job.apply_forward}`) }
  }

  if (job.apply_hook) {
    try {
      const res = await fetch(job.apply_hook, {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { 'content-type': 'application/json', 'user-agent': 'Avenyra-Hiring/1.0', 'x-avenyra-event': 'application.created' },
        body: JSON.stringify({
          event: 'application.created', ref: a.ref, receivedAt: new Date().toISOString(),
          job: { ref: job.ref, title: job.title, slug: job.slug },
          applicant: { name: a.name, email: a.email, phone: a.phone || null, cvLink: a.cvLink || null, coverLetter: a.message || null, answers: a.details },
          cv: a.cv ? { name: a.cv.name, type: a.cv.type, size: a.cv.size, note: 'The file is in the hiring portal and in the email copy, if one is set.' } : null,
        }),
      })
      await note(res.ok ? 'Sent to the employer’s own system' : `The employer’s system did not accept the application (HTTP ${res.status})`)
    } catch (err) { console.error('apply hook', err); await note('Could not reach the employer’s own system') }
  }
}
