import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from './SiteLink'
import styles from '../styles/site.module.css'
import { CONTACT, enquiryTypes, employmentTypes, experienceBands, jobCategories, qualifications } from '../content/company'
import { settings } from '../content/settings'
import { headcountBands, pillars } from '../content/pillars'
import { trackEvent } from '../lib/analytics'
import { CRM_API, trackForm, type ApplyForm, type ApplyQuestion, type FieldRule, type LiveJob } from '../lib/portal'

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
      { label: 'Career field', name: 'category', options: jobCategories },
      { label: 'Preferred employment type', name: 'employmentType', options: employmentTypes },
      { label: 'Highest qualification', name: 'qualification', options: qualifications },
      { label: 'Years of experience', name: 'experience', options: experienceBands },
      { label: 'A short note about the work you are looking for', name: 'message', wide: true, rows: 4 },
    ],
  },
}

// Enquiry and CV forms. When VITE_CRM_API is set, both post to the Avenyra
// Portal (crm/): the submission is saved (with the CV file), the team is emailed
// and the sender gets a confirmation with a reference. Otherwise the form opens
// a pre-filled email draft addressed to Avenyra Global.
const TURNSTILE_SITEKEY = import.meta.env.VITE_TURNSTILE_SITEKEY ?? ''

type Sent = { state: 'idle' } | { state: 'sending' } | { state: 'sent'; ref: string; name?: string; email?: string } | { state: 'error'; message: string; mailto: string }
/** CV form questions the portal can switch on or off, by form field name. */
const RULE_FOR: Record<string, keyof ApplyForm['fields']> = { phone: 'phone', location: 'location', qualification: 'qualification', experience: 'experience', message: 'coverLetter' }
/** Autofill hints, so phones offer the person's saved details (WCAG 1.3.5). */
const AUTOFILL: Record<string, string> = { fullName: 'name', email: 'email', phone: 'tel', organisation: 'organization', company: 'organization', jobTitle: 'organization-title', linkedin: 'url' }

const EXTRA_FIELDS: Field[] = [
  { label: 'LinkedIn or portfolio link', name: 'linkedin', type: 'url' },
  { label: 'Salary expectation', name: 'salary' },
  { label: 'Notice period', name: 'notice' },
]

export default function EnquiryForm({ kind = 'enquiry', defaultType, defaultSolution, jobs = [], jobSlug = '', onJobChange, applyForm = null, stepped = false, poolDefault = false }: {
  kind?: 'enquiry' | 'cv'; defaultType?: string; defaultSolution?: string
  /** Show the form one short step at a time (details → experience → CV and send), with a progress bar. */
  stepped?: boolean
  /** CV form: tick "keep my CV for future vacancies" from the start (the talent pool page). */
  poolDefault?: boolean
  /** CV form: open jobs from the portal, the one chosen, and a callback when it changes. */
  jobs?: LiveJob[]; jobSlug?: string; onJobChange?: (slug: string) => void
  /** CV form: what the portal asks for a general CV (a chosen job brings its own). */
  applyForm?: ApplyForm | null
}) {
  const defaults: Record<string, string | undefined> = { enquiryType: defaultType, solution: defaultSolution }
  const base = FORMS[kind]
  // With the portal, the CV form follows its settings: which questions to ask, which are required, and the job's screening questions.
  const live = kind === 'cv' && CRM_API ? (jobs.find((j) => j.slug === jobSlug)?.form ?? applyForm) : null
  const rule = (name: string): FieldRule | undefined => (live && RULE_FOR[name] ? live.fields[RULE_FOR[name]] : undefined)
  const config = !live ? base : {
    ...base,
    fields: [
      ...base.fields.filter((f) => rule(f.name) !== 'hidden').map((f) => (rule(f.name) ? { ...f, required: rule(f.name) === 'required', label: f.name === 'message' ? 'Cover letter: why you are a good fit' : f.label } : f)),
      ...EXTRA_FIELDS.filter((f) => (live.fields[f.name as keyof ApplyForm['fields']] ?? 'hidden') !== 'hidden').map((f) => ({ ...f, required: live.fields[f.name as keyof ApplyForm['fields']] === 'required' })),
    ],
  }
  const questions: ApplyQuestion[] = live?.questions ?? []
  // Answers to pick-one questions, so follow-up questions appear only for the right answer.
  const [picked, setPicked] = useState<Record<string, string>>({})
  useEffect(() => setPicked({}), [jobSlug])
  const shownQuestions: ApplyQuestion[] = []
  for (const q of questions) if (!q.showIf || (shownQuestions.some((p) => p.id === q.showIf!.q) && picked[q.showIf.q] === q.showIf.equals)) shownQuestions.push(q)
  const cvRequired = !live || live.fields.cv !== 'optional'
  const detailNames = new Set(['fullName', 'email', 'phone', 'organisation', 'location'])
  const groupedFields = () => {
    const groups: { title: string; fields: Field[] }[] = [
      { title: 'Your details', fields: [] },
      { title: kind === 'cv' ? 'Your experience' : 'The requirement', fields: [] },
      { title: '', fields: [] },
    ]
    for (const field of config.fields) {
      const bucket = field.rows || field.name === 'message' ? 2 : detailNames.has(field.name) ? 0 : 1
      groups[bucket].fields.push(field)
    }
    return groups
  }
  const renderField = (field: Field) => (
    <label key={field.name} className={`${styles.formField} ${field.wide ? styles.formFieldWide : ''}`}>
      <span>{field.label}{field.required ? ' *' : ''}</span>
      {field.options ? (
        <select name={field.name} defaultValue={defaults[field.name] ?? ''}>
          <option value="">Select</option>
          {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      ) : field.rows ? (
        <textarea name={field.name} rows={field.rows} required={field.required} key={`${field.name}-${jobSlug}`} />
      ) : (
        <input name={field.name} type={field.type ?? 'text'} required={field.required} autoComplete={AUTOFILL[field.name]} />
      )}
    </label>
  )
  const [mailto, setMailto] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent>({ state: 'idle' })
  const useCrm = !!CRM_API
  const isCv = kind === 'cv'
  const formRef = useRef<HTMLFormElement>(null)
  const started = useRef(false)

  // Stepped mode: every field stays in the one form (so it all sends together);
  // only the current step shows, and Next checks that step's fields first.
  const STEPS = ['Your details', kind === 'cv' ? 'Your experience' : 'The requirement', kind === 'cv' ? 'CV and send' : 'Send']
  const [step, setStep] = useState(0)
  const stepRefs = useRef<(HTMLDivElement | null)[]>([])
  const shown = (i: number) => !stepped || step === i
  const goTo = (next: number) => {
    if (next > step) {
      const controls = stepRefs.current[step]?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea') ?? []
      for (const control of controls) if (!control.reportValidity()) return
    }
    setStep(next)
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      stepRefs.current[next]?.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true })
    })
  }

  // Funnel counts (portal only): the form came into view, and someone started filling it in.
  useEffect(() => {
    const el = formRef.current
    if (!useCrm || !el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { trackForm(kind, 'view'); io.disconnect() }
    }, { threshold: 0.35 })
    io.observe(el)
    return () => io.disconnect()
  }, [useCrm, kind])
  const onFirstInput = () => {
    if (started.current || !useCrm) return
    started.current = true
    trackForm(kind, 'start')
  }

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
      const asked = shownQuestions.filter((q) => q.type !== 'file' && q.type !== 'multi')
      const fields = Object.fromEntries([...config.fields.map((f) => f.name), ...asked.map((q) => `q_${q.id}`)].map((n) => [n, String(data.get(n) ?? '')]))
      const extra = {
        website: String(data.get('website') ?? ''),
        turnstile: String(data.get('cf-turnstile-response') ?? ''),
        page: window.location.pathname + window.location.search,
      }
      let res: Response
      if (isCv) {
        // Multipart, so the CV file travels with the details.
        const body = new FormData()
        for (const [k, v] of Object.entries({ ...fields, ...extra, consent: 'true', job: jobSlug, source: visitSource(), talentPool: data.get('talentPool') ? 'true' : '' })) body.append(k, v)
        const file = data.get('cv')
        if (file instanceof File && file.size) body.append('cv', file, file.name)
        for (const q of shownQuestions) {
          const name = `q_${q.id}`
          if (q.type === 'multi') for (const v of data.getAll(name)) body.append(name, String(v))
          if (q.type === 'file') { const f = data.get(name); if (f instanceof File && f.size) body.append(name, f, f.name) }
        }
        res = await fetch(`${CRM_API}/api/cv`, { method: 'POST', body })
      } else {
        res = await fetch(`${CRM_API}/api/enquiries`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...fields, ...extra, consent: true }) })
      }
      const result = (await res.json().catch(() => ({}))) as { ok?: boolean; ref?: string; error?: string }
      if (!res.ok || !result.ok || !result.ref) throw new Error(result.error || (isCv ? 'Your CV could not be sent.' : 'The enquiry could not be sent.'))
      setSent({ state: 'sent', ref: result.ref, name: fields.fullName, email: fields.email })
      trackEvent(isCv ? 'form-cv-submitted' : 'form-enquiry-submitted', detail)
      trackForm(kind, 'submit')
      form.reset()
      setPicked({})
      setStep(0)
    } catch (err) {
      setSent({ state: 'error', message: err instanceof Error ? err.message : 'Your details could not be sent.', mailto: link })
    }
  }

  return (
    <form ref={formRef} className={styles.form} onSubmit={onSubmit} onFocusCapture={onFirstInput}>
      {sent.state === 'sent' && (
        <div className={styles.formNotice} role="status">
          <strong>{isCv ? settings.forms.cvThanks : settings.forms.enquiryThanks}</strong>
          <span>
            Your reference is <b>{sent.ref}</b>. We have emailed you a confirmation
            {isCv ? ' and will contact you when a suitable role opens.' : ' and will reply within one working day.'}
          </span>
          {/* Applying needs no account; one is offered afterwards, with what they typed filled in.
              Applications from the same address show in it, so they can follow this one there. */}
          {isCv && CRM_API && (
            <span>
              <a href={`${CRM_API}/account#signup=applicant&${new URLSearchParams({ email: sent.email ?? '', name: sent.name ?? '' })}`} rel="noopener">
                Save your details for next time: create an account
              </a>{' '}to follow this application and apply in a few clicks.
            </span>
          )}
        </div>
      )}
      {sent.state === 'error' && (
        <div className={`${styles.formNotice} ${styles.formNoticeError}`} role="alert">
          <strong>{sent.message}</strong>
          <span>You can try again, or <a href={sent.mailto}>send it by email instead</a>{isCv ? ' and attach your CV' : ''}.</span>
        </div>
      )}
      {mailto && (
        <div className={styles.formNotice} role="status">
          <strong>Almost done. Please send the email draft.</strong>
          <span>Your email app should have opened with your details filled in{kind === 'cv' ? '. Remember to attach your CV' : ''}.</span>
          <a href={mailto}>Open the email draft again</a>
        </div>
      )}
      {stepped && (
        <div className={styles.formSteps}>
          <div className={styles.formStepsBar} aria-hidden="true"><span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
          <ol>
            {STEPS.map((label, i) => (
              <li key={label} aria-current={i === step ? 'step' : undefined} data-done={i < step || undefined}>
                <span>{i < step ? '✓' : i + 1}</span>{label}
              </li>
            ))}
          </ol>
        </div>
      )}
      {/* Step 1: who they are (and the job, when there is a choice). */}
      <div ref={(el) => { stepRefs.current[0] = el }} className={styles.formGrid} hidden={!shown(0)}>
        {useCrm && isCv && jobs.length > 0 && (
          <label className={`${styles.formField} ${styles.formFieldWide}`}>
            <span>Applying for</span>
            <select name="job" value={jobSlug} onChange={(e) => onJobChange?.(e.target.value)}>
              <option value="">No specific job: register my CV for future roles</option>
              {jobs.map((j) => <option key={j.slug} value={j.slug}>{j.title}{j.location ? ` · ${j.location}` : ''}</option>)}
            </select>
          </label>
        )}
        {groupedFields().slice(0, stepped ? 1 : 3).map((group) => group.fields.length > 0 && (
          <div key={group.title || 'note'} className={styles.formGroup} role="group" aria-label={group.title || undefined}>
            {group.title && !stepped && <p className={styles.formLegend}>{group.title}</p>}
            {group.fields.map(renderField)}
          </div>
        ))}
      </div>
      {/* Step 2 (stepped only): experience and the note. */}
      {stepped && (
        <div ref={(el) => { stepRefs.current[1] = el }} className={styles.formGrid} hidden={!shown(1)}>
          {groupedFields().slice(1).map((group) => group.fields.length > 0 && (
            <div key={group.title || 'note'} className={styles.formGroup} role="group" aria-label={group.title || undefined}>
              {group.fields.map(renderField)}
            </div>
          ))}
        </div>
      )}
      {/* Last step: screening questions, the CV, consent and send. */}
      <div ref={(el) => { stepRefs.current[2] = el }} className={styles.formStepLast} hidden={!shown(2)}>
        <div className={styles.formGrid}>
          {shownQuestions.map((q) => <Question key={`${jobSlug}-${q.id}`} q={q} onPick={(v) => setPicked((p) => ({ ...p, [q.id]: v }))} />)}
          {useCrm && isCv && (
            <label className={`${styles.formField} ${styles.formFieldWide}`}>
              <span>Your CV (PDF or Word, up to 5 MB){cvRequired ? ' *' : ' (optional)'}</span>
              <input name="cv" type="file" required={cvRequired} accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
            </label>
          )}
        </div>
        {useCrm && (
          // Left empty by people; bots that fill every field are ignored.
          <label className={styles.visuallyHidden} aria-hidden="true">
            Leave this empty <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        )}
        {useCrm && TURNSTILE_SITEKEY && <div className="cf-turnstile" data-sitekey={TURNSTILE_SITEKEY} />}
        {useCrm && isCv && (
          <label className={styles.consentField}>
            <input type="checkbox" name="talentPool" value="true" defaultChecked={poolDefault} />
            <span>Keep my CV and details for future vacancies too (optional). You can change this at any time from your application link.</span>
          </label>
        )}
        <label className={styles.consentField}>
          <input type="checkbox" required />
          <span>
            I agree to Avenyra Global using these details to respond, as described in the{' '}
            <Link keep to="/privacy">Privacy Policy</Link>.
          </span>
        </label>
      </div>
      {stepped && step < STEPS.length - 1 ? (
        <div className={styles.formStepNav}>
          {step > 0 && <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => goTo(step - 1)}>Back</button>}
          <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => goTo(step + 1)}>Next: {STEPS[step + 1]}</button>
        </div>
      ) : (
        <div className={styles.formStepNav}>
          {stepped && <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => goTo(step - 1)}>Back</button>}
          <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={sent.state === 'sending'}>
            {useCrm ? (sent.state === 'sending' ? 'Sending…' : isCv ? 'Send CV' : 'Send enquiry') : config.button}
          </button>
        </div>
      )}
      <p className={styles.formFootnote}>
        {useCrm
          ? `Your ${isCv ? 'CV' : 'enquiry'} goes straight to our ${isCv ? 'recruitment ' : ''}team. You will receive a confirmation email with your reference.`
          : config.note}
      </p>
    </form>
  )
}

/**
 * Where the visit came from, for the recruitment team's reports: ?source= on job links shared to job
 * boards and social media, or utm_source. Remembered for the rest of the visit.
 */
function visitSource() {
  try {
    const p = new URLSearchParams(window.location.search)
    const now = (p.get('source') || p.get('utm_source') || '').replace(/[^\w .-]/g, '').slice(0, 40)
    if (now) sessionStorage.setItem('avg-source', now)
    return now || sessionStorage.getItem('avg-source') || ''
  } catch { return '' }
}

/** One application question from the portal. Choices are radio buttons or checkboxes (a fieldset); the rest are labelled fields. */
function Question({ q, onPick }: { q: ApplyQuestion; onPick: (value: string) => void }) {
  const name = `q_${q.id}`
  const title = <>{q.label}{q.required ? ' *' : ''}</>
  const help = q.help ? <small className={styles.formHelp}>{q.help}</small> : null
  const wide = ['long', 'choice', 'multi', 'yesno', 'rating', 'file'].includes(q.type)
  const cls = `${styles.formField} ${wide ? styles.formFieldWide : ''} ${q.showIf ? styles.formFollowUp : ''}`
  if (q.type === 'yesno' || q.type === 'choice' || q.type === 'multi' || q.type === 'rating') {
    const answers = q.type === 'yesno' ? ['Yes', 'No'] : q.type === 'rating' ? ['1', '2', '3', '4', '5'] : q.options
    return (
      <fieldset className={`${cls} ${styles.formChoices}`}>
        <legend>{title}</legend>
        {q.type === 'rating' && (q.options[0] || q.options[1]) && <small className={styles.formHelp}>1 = {q.options[0] || 'low'}, 5 = {q.options[1] || 'high'}</small>}
        <div className={q.type === 'rating' ? styles.formScale : styles.formOptions}>
          {answers.map((o, i) => (
            <label key={o}>
              <input type={q.type === 'multi' ? 'checkbox' : 'radio'} name={name} value={o} required={q.required && q.type !== 'multi' && i === 0 ? true : undefined}
                onChange={(e) => { if (q.type !== 'multi' && e.target.checked) onPick(o) }} />
              <span>{o}</span>
            </label>
          ))}
        </div>
        {help}
      </fieldset>
    )
  }
  return (
    <label className={cls}>
      <span>{title}</span>
      {q.type === 'dropdown' ? (
        <select name={name} required={q.required} defaultValue="" onChange={(e) => onPick(e.target.value)}>
          <option value="">Select</option>
          {q.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : q.type === 'long' ? (
        <textarea name={name} rows={3} required={q.required} />
      ) : q.type === 'file' ? (
        <input name={name} type="file" required={q.required} accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" />
      ) : (
        <input name={name} type={q.type === 'number' ? 'number' : q.type === 'date' ? 'date' : 'text'} required={q.required} />
      )}
      {help}
    </label>
  )
}
