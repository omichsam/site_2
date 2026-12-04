// Links between the website and the Avenyra Portal (crm/). Everything here
// does nothing unless VITE_CRM_API is set, so the site works on its own.
import { useEffect, useState } from 'react'
import type { Job } from '../content/jobs'

export const CRM_API = (import.meta.env.VITE_CRM_API ?? '').replace(/\/$/, '')

export type LiveJob = Omit<Job, 'closingDate'> & { closingDate: string | null; description?: string | null }

/**
 * Open jobs published in the portal. Null until loaded (and always null without
 * the portal), so the prerendered page keeps the jobs from content/jobs.ts.
 */
export function useLiveJobs() {
  const [jobs, setJobs] = useState<LiveJob[] | null>(null)
  useEffect(() => {
    if (!CRM_API) return
    let alive = true
    fetch(`${CRM_API}/api/jobs`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { jobs?: LiveJob[] } | null) => { if (alive && data?.jobs) setJobs(data.jobs) })
      .catch(() => { /* keep the built-in list */ })
    return () => { alive = false }
  }, [])
  return jobs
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
