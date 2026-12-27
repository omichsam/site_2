// Links between the website and the Avenyra Portal (crm/). Everything here
// does nothing unless VITE_CRM_API is set, so the site works on its own.
import { useEffect, useState } from 'react'
import type { Job } from '../content/jobs'

export const CRM_API = (import.meta.env.VITE_CRM_API ?? '').replace(/\/$/, '')

/** What the application form asks, set in the portal (Settings → Recruitment, or per vacancy). */
export type FieldRule = 'required' | 'optional' | 'hidden'
export type ApplyQuestion = {
  id: string; label: string; type: 'text' | 'long' | 'choice' | 'multi' | 'dropdown' | 'yesno' | 'number' | 'date' | 'file' | 'rating'
  options: string[]; required: boolean; help?: string
  /** Only asked when an earlier question has this answer. */
  showIf?: { q: string; equals: string } | null
}
export type ApplyForm = {
  fields: Partial<Record<'phone' | 'location' | 'qualification' | 'experience' | 'linkedin' | 'salary' | 'notice' | 'coverLetter', FieldRule>> & { cv?: 'required' | 'optional' }
  questions: ApplyQuestion[]
}
export type LiveJob = Omit<Job, 'closingDate'> & {
  closingDate: string | null; description?: string | null; department?: string | null; workMode?: string | null; salary?: string | null; openings?: number | null
  responsibilities?: string[]; qualifications?: string[]; skills?: string[]; competencies?: string[]; benefits?: string[]
  experience?: string | null; reportingLine?: string | null; form?: ApplyForm
  /** How people apply: through the portal, on the employer's own page, or by email. */
  apply?: { method: 'portal'; cv?: 'upload' | 'link' | 'either' } | { method: 'link'; url: string } | { method: 'email'; email: string }
}

/** Where Apply goes when the employer takes applications themselves (their page or email), else null. */
export const externalApply = (job: LiveJob): string | null =>
  job.apply?.method === 'link' ? job.apply.url
    : job.apply?.method === 'email' ? `mailto:${job.apply.email}?subject=${encodeURIComponent(`Application: ${job.title}`)}&body=${encodeURIComponent('Please attach your CV (PDF or Word) before sending.')}`
      : null

/**
 * Open jobs published in the portal, and the form for a general CV. Null until
 * loaded (and always null without the portal), so the prerendered page keeps the
 * jobs from content/jobs.ts.
 */
export function useLiveCareers() {
  const [data, setData] = useState<{ jobs: LiveJob[]; form: ApplyForm | null } | null>(null)
  useEffect(() => {
    if (!CRM_API) return
    let alive = true
    fetch(`${CRM_API}/api/jobs`)
      .then((r) => (r.ok ? r.json() : null))
      .then((res: { jobs?: LiveJob[]; form?: ApplyForm } | null) => { if (alive && res?.jobs) setData({ jobs: res.jobs, form: res.form ?? null }) })
      .catch(() => { /* keep the built-in list */ })
    return () => { alive = false }
  }, [])
  return data
}

/** Open jobs only. */
export function useLiveJobs() {
  return useLiveCareers()?.jobs ?? null
}

/**
 * A count for the form funnel: the form was seen, someone started typing, or it
 * was sent. Only the form, the step and the page path are sent: nothing about the visitor.
 */
export function trackForm(form: 'enquiry' | 'cv', type: 'view' | 'start' | 'submit') {
  if (!CRM_API || typeof navigator === 'undefined') return
  const body = JSON.stringify({ form, type, page: window.location.pathname })
  try {
    // text/plain keeps it a simple request, so no preflight is needed.
    if (navigator.sendBeacon?.(`${CRM_API}/api/events`, new Blob([body], { type: 'text/plain' }))) return
    fetch(`${CRM_API}/api/events`, { method: 'POST', body, keepalive: true, headers: { 'content-type': 'text/plain' } }).catch(() => {})
  } catch { /* counting must never break the form */ }
}

/**
 * Script errors on the website, sent to the portal's log (Cloudflare → Workers → Logs), so a page that
 * breaks for visitors is noticed. At most 5 a page, the path without its query, and nothing about the
 * visitor. Off in development and without the portal.
 */
export function reportErrors() {
  if (!CRM_API || import.meta.env.DEV || typeof window === 'undefined') return
  let left = 5
  const send = (message: string, source = '', line = 0) => {
    if (left-- <= 0 || !message) return
    const body = JSON.stringify({ kind: 'error', message: message.slice(0, 300), source, line, page: location.pathname })
    try { navigator.sendBeacon?.(`${CRM_API}/api/events`, new Blob([body], { type: 'text/plain' })) } catch { /* never break the page */ }
  }
  window.addEventListener('error', (e) => {
    // Only this site's own scripts: extensions and other sites' scripts only say "Script error."
    if (e.filename && !e.filename.startsWith(location.origin)) return
    send(String(e.message), e.filename, e.lineno)
  })
  window.addEventListener('unhandledrejection', (e) => send(e.reason instanceof Error ? e.reason.message : String(e.reason ?? '')))
  return send
}
