import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import styles from '../styles/site.module.css'
import { CONTACT, enquiryTypes } from '../content/company'
import { headcountBands, pillars } from '../content/pillars'
import { trackEvent } from '../lib/analytics'

type Field = { label: string; name: string; type?: string; required?: boolean; options?: readonly string[]; wide?: boolean; rows?: number }

const FORMS: Record<'enquiry' | 'cv', { subject: (data: FormData) => string; fields: Field[]; button: string; note: string }> = {
  enquiry: {
    subject: (data) => `${data.get('enquiryType') || 'Enquiry'} from ${data.get('organisation') || data.get('fullName')}`,
    button: 'Prepare email enquiry',
    note: 'This form prepares an email on your device. Nothing is sent until you choose to send it.',
    fields: [
      { label: 'Full name', name: 'fullName', required: true },
      { label: 'Email address', name: 'email', type: 'email', required: true },
      { label: 'Telephone', name: 'phone', type: 'tel' },
      { label: 'Organisation', name: 'organisation' },
      { label: 'Enquiry type', name: 'enquiryType', options: enquiryTypes },
      { label: 'Solution of interest', name: 'solution', options: [...pillars.map((p) => p.title), 'Help me choose'] },
      { label: 'Roles you need', name: 'roles' },
      { label: 'Number of people', name: 'headcount', options: headcountBands },
      { label: 'Where the team will be based', name: 'teamLocation' },
      { label: 'Intended start date', name: 'startDate', type: 'date' },
      { label: 'How can we help?', name: 'message', wide: true, rows: 5, required: true },
    ],
  },
  cv: {
    subject: (data) => `CV registration: ${data.get('fullName')} (${data.get('category') || 'General'})`,
    button: 'Prepare CV email',
    note: 'Your email app opens with these details filled in. Attach your CV (PDF or DOCX) before sending.',
    fields: [
      { label: 'Full name', name: 'fullName', required: true },
      { label: 'Email address', name: 'email', type: 'email', required: true },
      { label: 'Telephone', name: 'phone', type: 'tel' },
      { label: 'Location', name: 'location' },
      { label: 'Career field', name: 'category', options: ['Human Resources', 'Finance & Payroll', 'Administration', 'Healthcare', 'Engineering', 'Hospitality', 'General'] },
      { label: 'Preferred employment type', name: 'employmentType', options: ['Permanent', 'Contract', 'Temporary', 'Internship'] },
      { label: 'Highest qualification', name: 'qualification', options: ['Secondary education', 'Certificate', 'Diploma', 'Bachelor’s degree', 'Postgraduate degree', 'Other'] },
      { label: 'Years of experience', name: 'experience', options: ['Less than 1 year', '1 to 3 years', '4 to 7 years', '8 to 12 years', 'More than 12 years'] },
      { label: 'A short note about the work you are looking for', name: 'message', wide: true, rows: 4 },
    ],
  },
}

// Enquiry and CV forms. The Contact form posts to the Avenyra CRM (crm/) when
// VITE_CRM_API is set: the enquiry is saved, the team is emailed and the visitor
// gets a confirmation with a reference. Otherwise, and for the CV form, the
// form opens a pre-filled email draft addressed to Avenyra Global.
const CRM_API = (import.meta.env.VITE_CRM_API ?? '').replace(/\/$/, '')
const TURNSTILE_SITEKEY = import.meta.env.VITE_TURNSTILE_SITEKEY ?? ''

type Sent = { state: 'idle' } | { state: 'sending' } | { state: 'sent'; ref: string } | { state: 'error'; message: string; mailto: string }
export default function EnquiryForm({ kind = 'enquiry', defaultType, defaultSolution }: { kind?: 'enquiry' | 'cv'; defaultType?: string; defaultSolution?: string }) {
  const defaults: Record<string, string | undefined> = { enquiryType: defaultType, solution: defaultSolution }
  const config = FORMS[kind]
  const [mailto, setMailto] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent>({ state: 'idle' })
  const useCrm = kind === 'enquiry' && !!CRM_API

  // Cloudflare Turnstile spam check, only when the CRM and a site key are configured.
  useEffect(() => {
    if (!useCrm || !TURNSTILE_SITEKEY || document.querySelector('script[data-turnstile]')) return
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
    script.async = true
    script.dataset.turnstile = ''
    document.head.append(script)
  }, [useCrm])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const body = config.fields.map((f) => `${f.label}: ${data.get(f.name) || 'Not provided'}`).join('\n')
    const link = `mailto:${CONTACT.email}?subject=${encodeURIComponent(config.subject(data))}&body=${encodeURIComponent(body)}`
    // Count the submission. Only the chosen category is recorded, never personal details.
    const detail = kind === 'cv'
      ? String(data.get('category') || 'No field chosen')
      : [data.get('enquiryType'), data.get('solution')].filter(Boolean).join(' · ') || 'No type chosen'

    if (!useCrm) {
      setMailto(link)
      trackEvent(kind === 'cv' ? 'form-cv-submitted' : 'form-enquiry-submitted', detail)
      window.location.href = link
      return
    }

    setSent({ state: 'sending' })
    try {
      const payload: Record<string, unknown> = Object.fromEntries(config.fields.map((f) => [f.name, String(data.get(f.name) ?? '')]))
      payload.consent = true
      payload.website = String(data.get('website') ?? '')
      payload.turnstile = String(data.get('cf-turnstile-response') ?? '')
      payload.page = window.location.pathname + window.location.search
      const res = await fetch(`${CRM_API}/api/enquiries`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
      const result = (await res.json().catch(() => ({}))) as { ok?: boolean; ref?: string; error?: string }
      if (!res.ok || !result.ok || !result.ref) throw new Error(result.error || 'The enquiry could not be sent.')
      setSent({ state: 'sent', ref: result.ref })
      trackEvent('form-enquiry-submitted', detail)
      form.reset()
    } catch (err) {
      setSent({ state: 'error', message: err instanceof Error ? err.message : 'The enquiry could not be sent.', mailto: link })
    }
  }

  return (
    <form className={styles.form} onSubmit={onSubmit}>
      {sent.state === 'sent' && (
        <div className={styles.formNotice} role="status">
          <strong>Thank you. Your enquiry has been sent.</strong>
          <span>Your reference is <b>{sent.ref}</b>. We have emailed you a confirmation and will reply within one working day.</span>
        </div>
      )}
      {sent.state === 'error' && (
        <div className={`${styles.formNotice} ${styles.formNoticeError}`} role="alert">
          <strong>{sent.message}</strong>
          <span>You can try again, or <a href={sent.mailto}>send it by email instead</a>.</span>
        </div>
      )}
      {mailto && (
        <div className={styles.formNotice} role="status">
          <strong>Almost done. Please send the email draft.</strong>
          <span>Your email app should have opened with your details filled in{kind === 'cv' ? '. Remember to attach your CV' : ''}.</span>
          <a href={mailto}>Open the email draft again</a>
        </div>
      )}
      <div className={styles.formGrid}>
        {config.fields.map((field) => (
          <label key={field.name} className={`${styles.formField} ${field.wide ? styles.formFieldWide : ''}`}>
            <span>{field.label}{field.required ? ' *' : ''}</span>
            {field.options ? (
              <select name={field.name} defaultValue={defaults[field.name] ?? ''}>
                <option value="">Select</option>
                {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            ) : field.rows ? (
              <textarea name={field.name} rows={field.rows} required={field.required} />
            ) : (
              <input name={field.name} type={field.type ?? 'text'} required={field.required} />
            )}
          </label>
        ))}
      </div>
      {useCrm && (
        // Left empty by people; bots that fill every field are ignored.
        <label className={styles.visuallyHidden} aria-hidden="true">
          Leave this empty <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      )}
      {useCrm && TURNSTILE_SITEKEY && <div className="cf-turnstile" data-sitekey={TURNSTILE_SITEKEY} />}
      <label className={styles.consentField}>
        <input type="checkbox" required />
        <span>
          I agree to Avenyra Global using these details to respond, as described in the{' '}
          <Link to="/privacy">Privacy Policy</Link>.
        </span>
      </label>
      <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={sent.state === 'sending'}>
        {useCrm ? (sent.state === 'sending' ? 'Sending…' : 'Send enquiry') : config.button}
      </button>
      <p className={styles.formFootnote}>
        {useCrm ? 'Your enquiry goes straight to our team. You will receive a confirmation email with your reference.' : config.note}
      </p>
    </form>
  )
}
