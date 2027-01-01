import { calendarFeed } from './scheduling'
import { sendHeld } from './employer-mail'
import { declineStageRequest, sendEmployerReports, stageRequest } from './employer'
import { accountRoute, publicAccountRoute } from './accounts'
import { activityRoute, logActivity, pruneActivity, setActor, settingsDiff, withContext } from './activity'
import { fireWebhooks, integrationsRoute, publicApi, pruneDeliveries } from './api'
import { cmsRoute, jobsRebuild, publicContent, serveMedia, siteImage } from './cms'
import { peopleRoute } from './people'
import { home, search, setupStatus, tasksRoute } from './work'
import { hiringRoute } from './hiring'
import { can, canSee, denied, inboxScope, loadAccess, rolesRoute } from './permissions'
import { prefsOf } from './accounts'
import { currentUser, type User } from './auth'
import { createEnquiry, getEnquiry, logEvent, PRIORITIES, replyToContact, stageOf, stageWhere, updateEnquiry, type EnquiryRow, type NewEnquiry } from './enquiries'
import { notify } from './notify'
import { funnel, publicEvent } from './features'
import { evaluationRoute, jobsRoute, liveForm, openJobBySlug, publicJobs, readAnswers, talentPool, templatesRoute } from './recruitment'
import { aiError, aiFor, aiSettingsRoute, pruneAiUsage } from './ai'
import { draftReply, teamConversation } from './reply-draft'
import { followUpCount, followUpDue, followUpRoute, pruneFollowUp } from './followup'
import { isTone } from './reply-rules'
import { assistRoute, extractRoute } from './assist'
import { notificationsRoute, pruneNotifications } from './notify'
import { handleEmail } from './inbound'
import { connectionForPage, inboundStatus, resetConnection, saveConnection } from './mailconn'
import { sendMail } from './mail'
import { ACCESS_GROUPS, accessOf, allowedOrigins, changedPaths, defaults, groupOfSetting, mayChange, PLACEHOLDERS, save, settings, validate, verifiedDomain } from './settings'
import { confirmation, digest, type DigestRow } from './templates'
import { type Env, clean, clientIp, DONE, fail, FORMS, isEmail, json, list, nowIso, overLimit, STATUSES, type Status } from './util'
import { analyticsRoute, sendScheduledReports } from './analytics'
import { publicHit } from './site-stats'
import { deliverApplication } from './apply-delivery'
import { deleteBlob, fileLimit, openBlob, putBlob, readBlob } from './blobs'
import { confirmNeeded, downResponse, isDown, moduleOf, statusRoute, systemRoute } from './system'
import { billingReminders, billingRoute, cardWebhook, mpesaCallback } from './payments'
import { clientsStaffRoute, demoStaffRoute, jobAlerts, portalRoute, prunePortal } from './portals'
import { applicantRoute, applicationRetention, atsRoute, candidateRetention, jobsFeed, readCv } from './ats'
import { BOXES, boxWhere, conversationExtras, deleteMailData, mailRoute, searchWhere, sendDue, sweepSoon, trackOpen } from './mailbox'
import { mustSetUp, SET_UP_PATHS, skipTwoStep, twoStepLoginRoute, twoStepRoute } from './twostep'

const REF = '(?:AVG|CV)-[A-Z0-9]+'

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url)
    const source = url.pathname.startsWith('/api/v1') ? 'api' as const : url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/p/') && !['/api/enquiries', '/api/cv', '/api/events', '/api/hit'].includes(url.pathname) ? 'portal' as const : 'website' as const
    return withContext({ source, ip: clientIp(req) }, () => handle(req, env, ctx, url))
  },
  async email(message: ForwardableEmailMessage, env: Env) {
    await withContext({ source: 'system', ip: '' }, () => handleEmail(message, env))
  },
  async scheduled(event: ScheduledController, env: Env) {
    // Every minute: scheduled emails, employers' summaries, the end of snoozes and, in the morning, the follow-up agent. Once a day: the digest and clean-ups.
    if (event.cron === '* * * * *') await withContext({ source: 'system', ip: '' }, async () => {
      await sendDue(env)
      // Job alerts go out in small batches each minute from 05:00 UTC, until everyone has had theirs today.
      await jobAlerts(env).catch((err) => console.error('job alerts', err))
      await sendHeld(env).catch((err) => console.error('employer summaries', err))
      await jobsRebuild(env).catch((err) => console.error('jobs rebuild', err))
      // Last: it waits for the AI service.
      await followUpDue(env).catch((err) => console.error('follow-up agent', err))
    })
    else await withContext({ source: 'system', ip: '' }, () => daily(env))
  },
} satisfies ExportedHandler<Env>

async function handle(req: Request, env: Env, ctx: ExecutionContext, url: URL) {
    try {
      // Maintenance (System → Maintenance): what is down, for the website and the portal pages.
      if (url.pathname === '/api/status' && req.method === 'GET') return statusRoute(env, { 'access-control-allow-origin': '*' })
      const mod = moduleOf(url.pathname, req.method)
      if (mod) {
        const down = await isDown(env, mod)
        // Admins still get in, to test the update and switch it back on.
        if (down && (await currentUser(env, req))?.role !== 'admin') {
          const res = downResponse(down)
          const cors = await corsHeaders(req, env)
          if (cors) for (const [k, v] of Object.entries(cors)) res.headers.set(k, v)
          return res
        }
      }
      const isPublic = req.method === 'POST' || req.method === 'OPTIONS'
      if (url.pathname === '/api/enquiries' && isPublic) return publicSubmit(req, env, ctx)
      if (url.pathname === '/api/cv' && isPublic) return publicCv(req, env, ctx)
      if (url.pathname === '/api/jobs' && (req.method === 'GET' || req.method === 'OPTIONS')) return publicJobs(req, env)
      if (url.pathname === '/api/events' && isPublic) return publicEvent(req, env)
      if (url.pathname === '/api/hit' && isPublic) return publicHit(req, env)
      if (url.pathname.startsWith('/api/applicant/')) return (await confirmNeeded(env, 'applicant', req, url.pathname)) ?? applicantRoute(req, env, url, ctx)
      // Applicant accounts and the client portal (public/account.html, public/client.html).
      if (url.pathname.startsWith('/api/p/')) return (await confirmNeeded(env, url.pathname.startsWith('/api/p/client') ? 'employer' : 'applicant', req, url.pathname)) ?? portalRoute(req, env, url, ctx, submitApplication)
      if (url.pathname === '/api/jobs.rss' && req.method === 'GET') return jobsFeed(env)
      // Calendar sync: a private, read-only feed of interviews for Google, Outlook or Apple Calendar.
      if (url.pathname.startsWith('/api/cal/') && req.method === 'GET') return calendarFeed(env, url.pathname.slice(9))
      // Open tracking for emails sent from the portal (Settings → Emails & templates): public, no sign-in.
      // Payment providers telling us a payment went through (M-Pesa's callback, Paystack's signed webhook).
      if (url.pathname.startsWith('/api/pay/mpesa/') && req.method === 'POST') return mpesaCallback(req, env, url.pathname.slice(15))
      if (url.pathname === '/api/pay/card/webhook' && req.method === 'POST') return cardWebhook(req, env)
      if (url.pathname.startsWith('/api/t/') && req.method === 'GET') return trackOpen(env, url.pathname.slice(7))
      if (url.pathname === '/api/site/content' && req.method === 'GET') return publicContent(env)
      if (url.pathname.startsWith('/media/') && req.method === 'GET') return serveMedia(env, url.pathname.slice(7))
      if (url.pathname.startsWith('/site-image/') && req.method === 'GET') return siteImage(env, url.pathname.slice(12))
      if (url.pathname === '/api/v1' || url.pathname.startsWith('/api/v1/')) {
        return publicApi(req, env, url, {
          update: async (ref, change, author) => {
            const e = await getEnquiry(env, ref)
            return e ? updateEnquiry(env, e, change, author, ctx) : fail('Not found', 404)
          },
        })
      }
      if (url.pathname.startsWith('/api/')) return api(req, env, url, ctx)
      return env.ASSETS.fetch(req)
    } catch (err) {
      console.error(err)
      return fail('Something went wrong. Please try again.', 500)
    }
}

/** Every morning (wrangler.toml): the digest, scheduled reports and clean-ups. */
async function daily(env: Env) {
    await sendDigest(env)
    await inboxAlerts(env).catch((err) => console.error('inbox alerts', err))
    await billingReminders(env).catch((err) => console.error('billing reminders', err))
    await applyRetention(env)
    await pruneDeliveries(env)
    await pruneNotifications(env)
    await env.DB.batch([
      env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(Math.floor(Date.now() / 1000) - 86400),
      env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(nowIso()),
      env.DB.prepare('DELETE FROM password_tokens WHERE expires_at < ?').bind(new Date(Date.now() - 7 * 86400e3).toISOString()),
      env.DB.prepare('DELETE FROM site_visitors WHERE day < ?').bind(new Date(Date.now() - 2 * 86400e3).toISOString().slice(0, 10)),
    ])
    await pruneActivity(env, (await settings(env)).auditMonths)
    await candidateRetention(env).catch((err) => console.error('candidate retention', err))
    await applicationRetention(env).catch((err) => console.error('application retention', err))
    await pruneAiUsage(env).catch((err) => console.error('ai usage', err))
    await pruneFollowUp(env).catch((err) => console.error('follow-up agent', err))
    await prunePortal(env).catch((err) => console.error('portal sessions', err))
    await sendScheduledReports(env)
    await sendEmployerReports(env).catch((err) => console.error('employer reports', err))
}

// ---------- Public: the website's forms ----------

async function corsHeaders(req: Request, env: Env): Promise<Record<string, string> | null> {
  const origin = req.headers.get('origin')
  if (!origin || !(await allowedOrigins(env)).includes(origin)) return null
  return { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' }
}

/** Origin, rate limit and preflight checks shared by both forms. Returns a response to send, or the CORS headers to use. */
async function gate(req: Request, env: Env, key: string): Promise<Response | Record<string, string>> {
  const cors = await corsHeaders(req, env)
  if (!cors) return fail('Not allowed', 403)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  // Settings → Inbox & forms → Website forms: a form can be switched off, and the hourly limit changed.
  const intake = (await settings(env)).intake
  if ((key === 'form' && !intake.contactOpen) || (key === 'cv' && !intake.cvOpen)) return fail(intake.closedMessage, 503, cors)
  if (await overLimit(env, `${key}:${clientIp(req)}`, intake.perHour, 3600)) return fail('Too many submissions from this connection. Please try again later.', 429, cors)
  return cors
}

async function turnstileOk(env: Env, req: Request, token: string) {
  if (!env.TURNSTILE_SECRET) return true
  const form = new FormData()
  form.append('secret', env.TURNSTILE_SECRET)
  form.append('response', token)
  form.append('remoteip', clientIp(req))
  const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form }).then((r) => r.json<{ success: boolean }>())
  return check.success
}

const EMPTY = { phone: '', organisation: '', enquiry_type: '', solution: '', roles: '', headcount: '', team_location: '', start_date: '', message: '', source_page: '' }

async function publicSubmit(req: Request, env: Env, ctx: ExecutionContext) {
  const g = await gate(req, env, 'form')
  if (g instanceof Response) return g
  const cors = g

  const data = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!data) return fail('Invalid request', 400, cors)
  // Hidden field that people never fill in; bots often do. Pretend success.
  if (clean(data.website, 200)) return json({ ok: true, ref: 'AVG-0000' }, 200, cors)
  if (!(await turnstileOk(env, req, clean(data.turnstile, 2048)))) return fail('The spam check did not pass. Please reload the page and try again.', 400, cors)

  const input: NewEnquiry = {
    form: 'enquiry',
    name: clean(data.fullName, 120),
    email: clean(data.email, 254).toLowerCase(),
    phone: clean(data.phone, 40),
    organisation: clean(data.organisation, 160),
    enquiry_type: clean(data.enquiryType, 80),
    solution: clean(data.solution, 120),
    roles: clean(data.roles, 300),
    headcount: clean(data.headcount, 60),
    team_location: clean(data.teamLocation, 160),
    start_date: /^\d{4}-\d{2}-\d{2}$/.test(clean(data.startDate, 10)) ? clean(data.startDate, 10) : '',
    message: clean(data.message, 5000, true),
    source_page: clean(data.page, 300),
  }
  if (!input.name) return fail('Please enter your full name.', 400, cors)
  if (!isEmail(input.email)) return fail('Please enter a valid email address.', 400, cors)
  if (!input.message) return fail('Please tell us how we can help.', 400, cors)
  if (data.consent !== true) return fail('Please agree to the privacy notice.', 400, cors)

  const ref = await createEnquiry(env, input, ctx)
  return json({ ok: true, ref }, 201, cors)
}

const CV_MAX = 5 * 1024 * 1024
const CV_TYPES: Record<string, { mime: string; magic: number[] }> = {
  pdf: { mime: 'application/pdf', magic: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: [0x50, 0x4b, 0x03, 0x04] }, // zip
  doc: { mime: 'application/msword', magic: [0xd0, 0xcf, 0x11, 0xe0] }, // OLE
}
/** Documents for application questions: the CV types plus photos and scans. */
const DOC_TYPES: Record<string, { mime: string; magic: number[] }> = {
  ...CV_TYPES,
  jpg: { mime: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
  jpeg: { mime: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
  png: { mime: 'image/png', magic: [0x89, 0x50, 0x4e, 0x47] },
}

/** The Careers page CV form: multipart with the CV file. */
async function publicCv(req: Request, env: Env, ctx: ExecutionContext) {
  const g = await gate(req, env, 'cv')
  if (g instanceof Response) return g
  const cors = g
  const maxMb = (await settings(env)).intake.cvMaxMb
  if (Number(req.headers.get('content-length') ?? 0) > Math.min(maxMb * 1024 * 1024, CV_MAX * 4) + 64 * 1024) return fail(`The CV file is too large. The limit is ${maxMb} MB.`, 413, cors)

  const data = await req.formData().catch(() => null)
  if (!data) return fail('Invalid request', 400, cors)
  if (clean(data.get('website'), 200)) return json({ ok: true, ref: 'CV-0000' }, 200, cors)
  if (!(await turnstileOk(env, req, clean(data.get('turnstile'), 2048)))) return fail('The spam check did not pass. Please reload the page and try again.', 400, cors)
  const r = await submitApplication(env, ctx, data)
  return 'error' in r ? fail(r.error, r.status, cors) : json({ ok: true, ref: r.ref }, 201, cors)
}

type SavedFile = { key: string; name: string; size: number; type: string }

/**
 * An application, from the website's form or from an applicant's account (src/portals.ts).
 * savedCv: the CV kept in their account, used when no file is sent. It is copied, so the
 * application keeps its own CV even if they change the one in their account.
 */
export async function submitApplication(env: Env, ctx: ExecutionContext, data: FormData, opts: { savedCv?: SavedFile | null; source?: string } = {}): Promise<{ ref: string; contactId: number | null } | { error: string; status: number }> {
  const bad = (error: string, status = 400) => ({ error, status })
  const s = await settings(env)
  const maxMb = s.intake.cvMaxMb
  const CV_LIMIT = fileLimit(env, Math.min(maxMb * 1024 * 1024, CV_MAX * 4))
  const limitMb = Math.floor(CV_LIMIT / 1048576)
  const text = (name: string, max: number, multiline = false) => clean(data.get(name), max, multiline)

  const name = text('fullName', 120)
  const email = text('email', 254).toLowerCase()
  if (!name) return bad('Please enter your full name.')
  if (!isEmail(email)) return bad('Please enter a valid email address.')
  if (text('consent', 10) !== 'true') return bad('Please agree to the privacy notice.')

  // Applying for a specific open job (from its Apply button on the Careers page). Its form decides what is asked.
  const jobSlug = text('job', 80)
  const job = await openJobBySlug(env, jobSlug)
  if (jobSlug && !job) return bad('This vacancy is no longer open. You can still send your CV for future roles.', 410)
  // Vacancies that take applications elsewhere (How people apply): send people there.
  if (job?.apply_method === 'link' && job.apply_url) return bad(`Applications for this vacancy are made on the employer’s own page: ${job.apply_url}`, 409)
  if (job?.apply_method === 'email' && job.apply_email) return bad(`Applications for this vacancy are sent by email to ${job.apply_email}.`, 409)
  const { form, version } = job ? await liveForm(env, s, job) : { form: { fields: s.recruitment.formFields, questions: [] }, version: null }
  const F = form.fields
  const standard = [
    ['phone', 'phone', 40, 'your phone number'], ['location', 'location', 120, 'where you are based'], ['qualification', 'qualification', 80, 'your highest qualification'],
    ['experience', 'experience', 60, 'your years of experience'], ['linkedin', 'linkedin', 200, 'your LinkedIn or portfolio link'], ['salary', 'salary', 80, 'your salary expectation'],
    ['notice', 'notice', 80, 'your notice period'], ['coverLetter', 'message', 5000, 'a cover letter'],
  ] as const
  for (const [rule, field, max, what] of standard) if (F[rule] === 'required' && !text(field, max, field === 'message')) return bad(`Please add ${what}.`)
  const isFile = (v: ReturnType<FormData['get']>): v is File => !!v && typeof v !== 'string' && v.size > 0
  const answers = readAnswers(form.questions,
    (n, q) => (q.type === 'multi' ? data.getAll(n).map((x) => clean(x, 80)).filter(Boolean).join('; ') : text(n, 2000, true)),
    (n) => isFile(data.get(n)))
  if (typeof answers === 'string') return bad(answers)

  const file = data.get('cv')
  const hasFile = isFile(file)
  const saved = !hasFile && opts.savedCv ? opts.savedCv : null
  // The CV as a file, a link (LinkedIn, Google Drive…), or either, as the vacancy asks.
  const cvMode = job?.apply_cv === 'link' || job?.apply_cv === 'either' ? job.apply_cv : 'upload'
  const cvLink = text('cvLink', 500)
  if (cvLink && !/^https?:\/\/[^\s<>"]+\.[^\s<>"]+$/i.test(cvLink)) return bad('Enter the link to your CV as a full web address, starting with https://')
  if (cvMode === 'link' && !cvLink) return bad('Please add a link to your CV, for example your LinkedIn profile or a Google Drive file.')
  if (cvMode === 'either' && !hasFile && !saved && !cvLink) return bad('Please attach your CV or add a link to it.')
  if (cvMode === 'upload' && !hasFile && !saved && F.cv === 'required') return bad('Please attach your CV (PDF or Word).')
  let cv: SavedFile | undefined
  if (hasFile) {
    if (file.size > CV_LIMIT) return bad(`The CV file is too large. The limit is ${limitMb} MB.`, 413)
    const ext = (file.name.split('.').pop() ?? '').toLowerCase()
    const kind = CV_TYPES[ext]
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
    if (!kind || !kind.magic.every((b, i) => head[i] === b)) return bad('Please attach your CV as a PDF or Word file (.pdf, .docx or .doc).')
    const fileName = (file.name.replace(/[^\w.\- ()]+/g, '_').slice(-120)) || `cv.${ext}`
    const key = await putBlob(env, 'cv', file, { name: fileName, type: kind.mime, ext })
    cv = { key, name: fileName, size: file.size, type: kind.mime }
  } else if (saved) {
    const bytes = await readBlob(env, saved.key)
    if (!bytes) return bad('The CV saved in your account could not be found. Please upload it again.', 404)
    const ext = (saved.name.split('.').pop() ?? '').toLowerCase()
    cv = { key: await putBlob(env, 'cv', bytes, { name: saved.name, type: saved.type, ext }), name: saved.name, size: bytes.length, type: saved.type }
  }
  // Documents for "file" questions (certificates, licences…): PDF, Word or an image.
  const attachments: { key: string; name: string; size: number; type: string; label: string }[] = []
  for (const q of answers.files) {
    const f = data.get(`q_${q.id}`)
    if (!isFile(f)) continue
    if (f.size > CV_LIMIT) return bad(`“${q.label}”: the file is too large. The limit is ${limitMb} MB.`, 413)
    const ext = (f.name.split('.').pop() ?? '').toLowerCase()
    const kind = DOC_TYPES[ext]
    const head = new Uint8Array(await f.slice(0, 4).arrayBuffer())
    if (!kind || !kind.magic.every((b, i) => head[i] === b)) return bad(`“${q.label}”: please attach a PDF, Word document or image (.pdf, .docx, .doc, .jpg, .png).`)
    const fileName = (f.name.replace(/[^\w.\- ()]+/g, '_').slice(-120)) || `document.${ext}`
    const key = await putBlob(env, 'docs', f, { name: fileName, type: kind.mime, ext })
    attachments.push({ key, name: fileName, size: f.size, type: kind.mime, label: q.label })
    answers.answers[q.label] = `File: ${fileName}`
  }

  const keep = (rule: keyof typeof F, v: string) => (F[rule] === 'hidden' ? '' : v)
  const details: Record<string, string> = Object.fromEntries(([
    ['Location', keep('location', text('location', 120))],
    ['Career field', text('category', 80) || job?.field || ''],
    ['Preferred employment type', text('employmentType', 60)],
    ['Highest qualification', keep('qualification', text('qualification', 80))],
    ['Years of experience', keep('experience', text('experience', 60))],
    ['LinkedIn or portfolio', keep('linkedin', text('linkedin', 200))],
    ['Salary expectation', keep('salary', text('salary', 80))],
    ['Notice period', keep('notice', text('notice', 80))],
  ] as const).filter(([, v]) => v))
  if (cvLink) details['CV link'] = cvLink
  if (job) details['Applying for'] = job.title
  Object.assign(details, answers.answers)
  // Answers that differ from the preferred one are flagged for the recruiter (never shown to the candidate).
  if (answers.flags.length) details['Screening'] = `Check: ${answers.flags.join('; ')}`
  // Where they came from: ?source= on shared job links and job boards, matched to Settings → Hiring process → Job options.
  const said = opts.source || text('source', 40)
  const source = said ? (s.recruitment.sources.find((x) => x.toLowerCase() === said.toLowerCase() || x.toLowerCase().replace(/[^a-z]/g, '') === said.toLowerCase().replace(/[^a-z]/g, '')) ?? said) : ''

  const ref = await createEnquiry(env, {
    ...EMPTY, form: 'cv', job_id: job?.id ?? null, name, email, phone: keep('phone', text('phone', 40)), message: keep('coverLetter', text('message', 5000, true)), source_page: text('page', 300),
    details, cv, source,
  }, ctx)
  if (version || attachments.length || answers.knockouts.length) await env.DB.prepare('UPDATE enquiries SET form_version = ?, attachments = ?, knockouts = ? WHERE ref = ?').bind(version, attachments.length ? JSON.stringify(attachments) : null, answers.knockouts.length ? JSON.stringify(answers.knockouts) : null, ref).run()
  // Consent to stay in the talent pool for future vacancies (optional on the form), and reading the CV into the profile.
  const contactId = (await env.DB.prepare('SELECT contact_id FROM enquiries WHERE ref = ?').bind(ref).first<{ contact_id: number }>())?.contact_id ?? null
  if (contactId) {
    if (text('talentPool', 10) === 'true') {
      await env.DB.prepare('INSERT INTO candidates (contact_id) VALUES (?) ON CONFLICT(contact_id) DO NOTHING').bind(contactId).run()
      await env.DB.prepare('UPDATE candidates SET pool_consent = 1, consent_at = ?, renewal_sent_at = NULL, keep_until = NULL WHERE contact_id = ?').bind(nowIso(), contactId).run()
    }
    if (cv && s.recruitment.cvReading === 'auto') ctx.waitUntil(readCv(env, s, contactId).then(() => undefined).catch((err) => console.error('read cv', err)))
  }
  // A copy to the employer's email or own system, if the vacancy asks for one.
  if (job && (job.apply_forward || job.apply_hook)) {
    ctx.waitUntil(deliverApplication(env, s, job, { ref, name, email, phone: keep('phone', text('phone', 40)), message: keep('coverLetter', text('message', 5000, true)), cvLink, details, cv })
      .catch((err) => console.error('deliver application', err)))
  }
  return { ref, contactId }
}

// ---------- Dashboard API (signed in) ----------

async function api(req: Request, env: Env, url: URL, ctx: ExecutionContext): Promise<Response> {
  const path = url.pathname.replace(/\/$/, '')
  // Changes must come from the dashboard's own scripts: browsers won't send this
  // header cross-site without permission, and the session cookie is SameSite=Strict.
  if (req.method !== 'GET' && req.headers.get('x-crm') !== '1') return fail('Not allowed', 403)

  const open = (await publicAccountRoute(req, env, path)) ?? (await twoStepLoginRoute(req, env, path))
  if (open) return open

  const me = await currentUser(env, req)
  if (!me) return fail('Please sign in.', 401)
  await loadAccess(env, me)
  setActor(me)
  const author = me.name
  const get = req.method === 'GET'
  if (me.role !== 'admin' && path !== '/api/session') { const down = await isDown(env, 'team'); if (down) return downResponse(down) }
  // System → Check before changes, for the team portal (admins included). The rule itself can always be changed back.
  if (path !== '/api/system/confirm') { const need = await confirmNeeded(env, 'team', req, path); if (need) return need }
  // Two-step sign-in required (Settings → Security) and not set up yet: setting it up is all they can do.
  if (!SET_UP_PATHS.includes(path) && !skipTwoStep(env, req) && mustSetUp(me, (await settings(env)).security)) return json({ ok: false, error: 'Set up two-step sign-in first.', setUpTwoStep: true }, 403)
  const twoStep = await twoStepRoute(req, env, path, me)
  if (twoStep) return twoStep
  if (path === '/api/system' || path.startsWith('/api/system/')) return systemRoute(req, env, path, me)

  const account = await accountRoute(req, env, path, me)
  if (account) return account
  if (path.startsWith('/api/roles')) return rolesRoute(req, env, path, me)
  if (path.startsWith('/api/clients/')) return clientsStaffRoute(req, env, path, me)
  if (path === '/api/billing' || path.startsWith('/api/billing/')) return billingRoute(req, env, path, me)
  if (path === '/api/demo' || path.startsWith('/api/demo/')) return demoStaffRoute(req, env, path, me)
  if (path.startsWith('/api/integrations')) return integrationsRoute(req, env, path, me)
  if (path.startsWith('/api/settings/ai')) return aiSettingsRoute(req, env, path, me)
  if (path.startsWith('/api/settings')) return settingsRoute(req, env, path, me)
  if (path === '/api/followup' || path.startsWith('/api/followup/')) return followUpRoute(req, env, path, me)
  if (path === '/api/portal/jobs/assist') return assistRoute(req, env, me)
  if (path === '/api/portal/jobs/extract') return extractRoute(req, env, me)
  if (path.startsWith('/api/portal/job-templates')) return can(me, 'jobs.view') || can(me, 'jobs.manage') ? templatesRoute(req, env, path, me) : denied('templates')
  if (path.startsWith('/api/portal/jobs')) {
    if (get ? !(can(me, 'jobs.view') || can(me, 'jobs.manage') || can(me, 'jobs.publish') || can(me, 'inbox.cv')) : !(can(me, 'jobs.manage') || can(me, 'jobs.publish'))) return denied(get ? 'jobs' : 'change jobs')
    return jobsRoute(req, env, path, me)
  }
  if (path.startsWith('/api/notifications')) return notificationsRoute(req, env, path, me)
  if (path.startsWith('/api/tasks')) return tasksRoute(req, env, path, url, me, ctx)
  if (path === '/api/search') return json({ ok: true, ...(await search(env, url, me)) })
  if (path === '/api/home') return json({ ok: true, ...(await home(env, url, me)) })
  if (path === '/api/setup') return can(me, 'settings.manage') ? json({ ok: true, ...(await setupStatus(env)) }) : denied('the setup checklist')
  if (path.startsWith('/api/recruit/')) return (await atsRoute(req, env, path, url, me, ctx)) ?? hiringRoute(req, env, path, url, me, ctx)
  if (path === '/api/talent') return can(me, 'inbox.cv') ? json({ ok: true, ...(await talentPool(env, url, me)) }) : denied('the talent pool')
  if (path.startsWith('/api/cms')) return cmsRoute(req, env, path, url, me)
  if (path.startsWith('/api/contacts') || path.startsWith('/api/companies')) {
    const need = get ? 'contacts.view' : req.method === 'DELETE' ? 'contacts.delete' : 'contacts.edit'
    if (!can(me, need)) return denied(get ? 'contacts' : need === 'contacts.delete' ? 'delete companies' : 'edit contacts')
    return peopleRoute(req, env, path, url, me)
  }
  if (path === '/api/activity' || path.startsWith('/api/activity/') || path === '/api/activity.csv') return can(me, 'activity.view') ? activityRoute(req, env, url, me) : denied('the activity log')
  if (path.startsWith('/api/analytics') || path.startsWith('/api/reports')) return analyticsRoute(req, env, url, me)
  if (path === '/api/funnel') return can(me, 'analytics.view') ? json({ ok: true, ...(await funnel(env, Number(url.searchParams.get('days')) || 30)) }) : denied('analytics')
  if (path === '/api/team') {
    const rows = await env.DB.prepare('SELECT * FROM users WHERE active = 1 ORDER BY name COLLATE NOCASE').all<User>()
    // Settings → People: owner lists can be limited to people who can work on submissions.
    const onlyEditors = (await settings(env)).userDefaults.ownerList === 'editors'
    const team = []
    for (const u of rows.results) {
      if (onlyEditors && !can(await loadAccess(env, u), 'inbox.edit')) continue
      team.push({ id: u.id, name: u.name, email: u.email, role: u.role, job_title: u.job_title ?? '' })
    }
    return json({ ok: true, team })
  }
  if (path.startsWith('/api/mail/') || /^\/api\/enquiries\/[A-Z]+-\d+\/export$/.test(path)) {
    const r = await mailRoute(req, env, path, url, me, ctx)
    if (r) return r
  }
  if (path === '/api/enquiries/bulk' && req.method === 'POST') {
    if (!can(me, 'inbox.bulk') || !can(me, 'inbox.edit')) return denied('bulk actions')
    return bulkUpdate(env, (await req.json().catch(() => ({}))) as Record<string, unknown>, me, ctx)
  }
  if (path === '/api/stats') return json({ ok: true, ...(await stats(env, me)) })
  if (path === '/api/overview') {
    if (!can(me, 'analytics.view')) return denied('the Overview')
    const ov = await overview(env, Number(url.searchParams.get('days')) || 30)
    return json({ ok: true, ...ov, pulse: await pulse(env, ov.days, me) })
  }
  if (path === '/api/enquiries' && req.method === 'GET') { sweepSoon(env, ctx); return json({ ok: true, items: await listEnquiries(env, url, me) }) }
  if (path === '/api/export.csv') return can(me, 'inbox.export') ? exportCsv(env, me) : denied('export')

  const ev = path.match(new RegExp(`^/api/enquiries/(${REF})/evaluation$`))
  if (ev) return evaluationRoute(req, env, ev[1], me)
  if (new RegExp(`^/api/enquiries/(${REF})/(screening|references|documents)$`).test(path)) return hiringRoute(req, env, path, url, me, ctx)
  const m = path.match(new RegExp(`^/api/enquiries/(${REF})(/reply|/draft|/notes|/cv|/stage-request|/file/\\d+)?$`))
  if (!m) return fail('Not found', 404)
  const e = await getEnquiry(env, m[1])
  // Submissions someone can't see answer as if they didn't exist.
  if (!e || !canSee(me, e)) return fail('Not found', 404)

  if (!m[2] && req.method === 'GET') {
    const messages = await env.DB.prepare('SELECT * FROM messages WHERE enquiry_id = ? ORDER BY created_at, id').bind(e.id).all()
    const others = await env.DB.prepare('SELECT ref, form, status, created_at FROM enquiries WHERE contact_id = ? AND id != ? ORDER BY created_at DESC').bind(e.contact_id, e.id).all()
    const s = await settings(env)
    const job = e.job_id ? await env.DB.prepare('SELECT id, title, status, ref, approver, recruiter, hiring_manager FROM jobs WHERE id = ?').bind(e.job_id).first() : null
    const offer = e.form === 'cv' ? await env.DB.prepare('SELECT id, status FROM offers WHERE enquiry_id = ? ORDER BY id DESC LIMIT 1').bind(e.id).first() : null
    const candidate = e.form === 'cv' ? await env.DB.prepare('SELECT location, education, experience, skills, certifications, summary, pool FROM candidates WHERE contact_id = ?').bind(e.contact_id).first() : null
    // Opening a conversation marks it read (for everyone: the inbox is shared).
    if (e.unread && url.searchParams.get('peek') !== '1') await env.DB.prepare('UPDATE enquiries SET unread = 0 WHERE id = ?').bind(e.id).run()
    const msgs = messages.results.map((x) => { const { track_token: _t, ...rest } = x as Record<string, unknown>; return rest })
    return json({ ok: true, enquiry: { ...publicEnquiry(e), unread: 0, stage: stageOf(s, e), job, offer, request: stageRequest(s, e), draft_by: e.form === 'cv' && can(me, 'inbox.reply') ? (await aiFor(env, s, 'reply'))?.sentTo ?? null : null }, messages: msgs, others: others.results, stages: s.recruitment.stages, candidate, related: await relatedPeople(env, e, me), mail: await conversationExtras(env, e) })
  }
  if (m[2] === '/cv' && req.method === 'GET') return can(me, 'inbox.cv_download') ? downloadCv(env, e, author) : denied('CV files')
  if (m[2]?.startsWith('/file/') && req.method === 'GET') return can(me, 'inbox.cv_download') ? downloadAttachment(env, e, Number(m[2].slice(6)), author) : denied('documents')
  if (!m[2] && req.method === 'PATCH') return can(me, 'inbox.edit') ? updateEnquiry(env, e, (await req.json().catch(() => ({}))) as Record<string, unknown>, author, ctx) : denied('change submissions')
  if (m[2] === '/stage-request' && req.method === 'POST') return can(me, 'inbox.edit') ? declineStageRequest(env, e, (await req.json().catch(() => ({}))) as Record<string, unknown>, author, ctx) : denied('change submissions')
  // A draft for the reply box, written by AI. Nothing is sent or saved.
  if (m[2] === '/draft' && req.method === 'POST') {
    if (!can(me, 'inbox.reply')) return denied('reply by email')
    if (e.form !== 'cv') return fail('Drafts are only for job applications.')
    const b = (await req.json().catch(() => ({}))) as { tone?: unknown; hint?: unknown }
    const s = await settings(env)
    const ai = await aiFor(env, s, 'reply')
    if (!ai) return fail('No AI service drafts replies yet. Choose one in Settings → AI services.')
    if (await overLimit(env, `aidraft:${me.id}`, 60, 3600)) return fail('That’s a lot of drafts in one hour. Please wait a little.', 429)
    try {
      const d = await draftReply(env, ai, { enquiryId: e.id, jobId: e.job_id, name: e.name, conversation: await teamConversation(env, e.id),
        sender: s.senderName, who: me.name, tone: isTone(b.tone) ? b.tone : 'warm', hint: clean(b.hint, 600, true) })
      return d instanceof Response ? d : json({ ok: true, ...d })
    } catch (err) { return fail(aiError(err), 502) }
  }
  if (m[2] === '/reply' && req.method === 'POST') {
    if (!can(me, 'inbox.reply')) return denied('reply by email')
    const body = clean(((await req.json().catch(() => ({}))) as { body?: string }).body, 20000, true)
    if (!body) return fail('Write a reply first.')
    const sent = await replyToContact(env, e, body, author)
    await logActivity(env, author, 'replied', 'submission', e.ref, `Replied to ${e.name} on ${e.ref}${sent.status === 'failed' ? ' (email failed)' : ''}`)
    // Settings → Inbox & forms → Follow-ups & reminders: a follow-up a few days after replying, unless one is set.
    const followUpDays = (await settings(env)).inbox.followUpDays
    let followUp: string | null = null
    if (sent.status !== 'failed' && followUpDays > 0 && !e.follow_up_on && !DONE.includes(e.status)) {
      followUp = new Date(Date.now() + NAIROBI + followUpDays * 86400000).toISOString().slice(0, 10)
      await env.DB.prepare('UPDATE enquiries SET follow_up_on = ? WHERE id = ?').bind(followUp, e.id).run()
      await logEvent(env, e.id, `Follow-up set for ${followUp} (automatic, ${followUpDays} ${followUpDays === 1 ? 'day' : 'days'} after the reply)`, 'Portal')
    }
    ctx.waitUntil(fireWebhooks(env, 'submission.replied', { ref: e.ref, form: e.form, by: author, body, delivery: sent.status }))
    if (sent.status === 'failed') return fail(`Saved, but the email could not be sent: ${sent.error}`, 502)
    return json({ ok: true, delivery: sent.status, followUp })
  }
  if (m[2] === '/notes' && req.method === 'POST') {
    if (!can(me, 'inbox.note')) return denied('add notes')
    const body = clean(((await req.json().catch(() => ({}))) as { body?: string }).body, 20000, true)
    if (!body) return fail('Write a note first.')
    await env.DB.prepare(`INSERT INTO messages (enquiry_id, kind, author, body) VALUES (?, 'note', ?, ?)`).bind(e.id, author, body).run()
    await logActivity(env, author, 'noted', 'submission', e.ref, `Added a note to ${e.ref}`)
    await env.DB.prepare('UPDATE enquiries SET updated_at = ? WHERE id = ?').bind(nowIso(), e.id).run()
    return json({ ok: true })
  }
  return fail('Not found', 404)
}

const attachmentsOf = (e: EnquiryRow): { key: string; name: string; size: number; type: string; label: string }[] => {
  try { return e.attachments ? JSON.parse(e.attachments) : [] } catch { return [] }
}
/** A document sent with an application question. Always a download, like CVs. */
async function downloadAttachment(env: Env, e: EnquiryRow, n: number, author: string) {
  const a = attachmentsOf(e)[n]
  if (!a) return fail('Document not found', 404)
  const body = await openBlob(env, a.key)
  if (!body) return fail('The file could not be found.', 404)
  await logEvent(env, e.id, `Document downloaded: ${a.label}`, author)
  return new Response(body, { headers: { 'content-type': a.type, 'content-disposition': `attachment; filename="${a.name.replace(/["\\\r\n]/g, '_')}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } })
}

async function downloadCv(env: Env, e: EnquiryRow, author: string) {
  if (!e.cv_key) return fail('This submission has no CV file.', 404)
  const body = await openBlob(env, e.cv_key)
  if (!body) return fail('The CV file could not be found.', 404)
  await logEvent(env, e.id, 'CV downloaded', author)
  const name = (e.cv_name ?? 'cv').replace(/["\\\r\n]/g, '_')
  return new Response(body, {
    headers: {
      'content-type': e.cv_type ?? 'application/octet-stream',
      // Always a download, never shown inline, so a crafted file can't run in the dashboard.
      'content-disposition': `attachment; filename="${name}"`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    },
  })
}

/** The submission without its secret reply token or storage key. */
function publicEnquiry(e: EnquiryRow) {
  const { reply_token: _token, cv_key, details, attachments: _a, screening, documents: _d, knockouts, ...rest } = e as EnquiryRow & { applicant_token?: string | null }
  delete (rest as { applicant_token?: unknown }).applicant_token
  return { ...rest, knockouts: knockouts ? (JSON.parse(knockouts) as string[]) : [], has_cv: !!cv_key, details: parseDetails(details), screening: parseDetails(screening ?? null), needs_reply: needsReply(e), files: attachmentsOf(e).map(({ key: _k, ...f }) => f) }
}

const parseDetails = (s: string | null): Record<string, string> => {
  try { return s ? JSON.parse(s) : {} } catch { return {} }
}

const needsReply = (e: Pick<EnquiryRow, 'status' | 'last_inbound_at' | 'last_outbound_at'>) =>
  !DONE.includes(e.status) && !!e.last_inbound_at && (!e.last_outbound_at || e.last_inbound_at > e.last_outbound_at)

const NEEDS_REPLY_SQL = `e.status NOT IN ('won','lost','closed') AND e.last_inbound_at IS NOT NULL AND (e.last_outbound_at IS NULL OR e.last_inbound_at > e.last_outbound_at)`
const DUE_SQL = `e.status NOT IN ('won','lost','closed') AND e.follow_up_on IS NOT NULL AND e.follow_up_on <= ?`
const NAIROBI = 3 * 3600 * 1000
const today = () => new Date(Date.now() + NAIROBI).toISOString().slice(0, 10)
const daysAgoIso = (n: number) => new Date(Date.now() - n * 86400000).toISOString()

async function listEnquiries(env: Env, url: URL, me: User) {
  const box = (BOXES as readonly string[]).includes(url.searchParams.get('box') ?? '') ? url.searchParams.get('box')! : ''
  // A mail folder shows everything in it unless a workflow view is asked for too.
  const view = url.searchParams.get('view') ?? (box ? 'all' : 'open')
  const form = url.searchParams.get('form') ?? ''
  const type = clean(url.searchParams.get('type') ?? '', 80)
  const q = clean(url.searchParams.get('q') ?? '', 100)
  const where: string[] = []
  const binds: unknown[] = []
  if (view === 'needs_reply') where.push(NEEDS_REPLY_SQL)
  else if (view === 'due') { where.push(DUE_SQL); binds.push(today()) }
  else if (view === 'open') where.push(`e.status NOT IN ('won','lost','closed')`)
  else if (view === 'done') where.push(`e.status IN ('won','lost','closed')`)
  else if ((STATUSES as readonly string[]).includes(view)) { where.push('e.status = ?'); binds.push(view) }
  if ((FORMS as readonly string[]).includes(form)) { where.push('e.form = ?'); binds.push(form) }
  const job = Number(url.searchParams.get('job') ?? 0)
  if (job) { where.push('e.job_id = ?'); binds.push(job) }
  const owner = clean(url.searchParams.get('owner') ?? '', 60)
  if (owner === '-') where.push(`(e.owner IS NULL OR e.owner = '')`)
  else if (owner) { where.push('e.owner = ?'); binds.push(owner) }
  if (type) { where.push(`(e.enquiry_type = ? OR json_extract(e.details, '$."Career field"') = ?)`); binds.push(type, type) }
  // Priority: urgent, high, or "raised" for either.
  const priority = url.searchParams.get('priority') ?? ''
  if (priority === 'raised') where.push(`e.priority IN ('high', 'urgent')`)
  else if (PRIORITIES.includes(priority)) { where.push('e.priority = ?'); binds.push(priority) }
  // Received between two dates (Nairobi days), inclusive.
  const from = url.searchParams.get('from') ?? ''
  const to = url.searchParams.get('to') ?? ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { where.push(`date(e.created_at, '+3 hours') >= ?`); binds.push(from) }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { where.push(`date(e.created_at, '+3 hours') <= ?`); binds.push(to) }
  // Overdue: waiting for our reply for longer than the reply target.
  const s0 = await settings(env)
  if (url.searchParams.get('overdue') === '1') { where.push(`${NEEDS_REPLY_SQL} AND e.last_inbound_at < ?`); binds.push(new Date(Date.now() - s0.replyTargetHours * 3600000).toISOString()) }
  // A recruitment stage (applications only).
  const stage = clean(url.searchParams.get('stage') ?? '', 40)
  const sw = stage ? stageWhere(s0, stage) : null
  if (sw) { where.push(sw.sql); binds.push(...sw.binds) }
  if (q) {
    where.push(`(e.ref LIKE ? OR c.name LIKE ? OR c.email LIKE ? OR c.organisation LIKE ? OR e.message LIKE ? OR e.details LIKE ?
      OR EXISTS (SELECT 1 FROM messages m WHERE m.enquiry_id = e.id AND m.kind IN ('in', 'out', 'note') AND (m.body LIKE ? OR m.subject LIKE ?)))`)
    for (let i = 0; i < 8; i++) binds.push(`%${q}%`)
  }
  // Mail folder (Inbox, Starred, Archive…) and the advanced search (sender, recipient, subject, attachments, label).
  const folder = boxWhere(box)
  where.push(folder.sql); binds.push(...folder.binds)
  const adv = searchWhere(url)
  where.push(...adv.sql); binds.push(...adv.binds)
  const scope = inboxScope(me)
  if (scope.sql) { where.push(scope.sql); binds.push(...scope.binds) }
  const sql = `SELECT e.ref, e.form, e.status, e.stage, e.rating, e.priority, e.job_id, j.title AS job, e.enquiry_type, e.solution, e.owner, e.follow_up_on, e.created_at, e.updated_at, e.last_inbound_at, e.last_outbound_at,
      substr(e.message, 1, 160) AS snippet, json_extract(e.details, '$."Career field"') AS career_field, e.cv_key IS NOT NULL AS has_cv,
      c.name, c.email, c.organisation, e.starred, e.unread, e.snoozed_until, e.mail_folder,
      (SELECT group_concat(label_id) FROM enquiry_labels WHERE enquiry_id = e.id) AS labels,
      (SELECT COUNT(*) FROM mail_files f WHERE f.enquiry_id = e.id AND f.message_id IS NOT NULL) AS file_count,
      (SELECT substr(m.body, 1, 160) FROM messages m WHERE m.enquiry_id = e.id AND m.kind IN ('in', 'out') ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_mail,
      (SELECT m.kind FROM messages m WHERE m.enquiry_id = e.id AND m.kind IN ('in', 'out') ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_kind
    FROM enquiries e JOIN contacts c ON c.id = e.contact_id LEFT JOIN jobs j ON j.id = e.job_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY ${folder.order ?? 'COALESCE(e.last_inbound_at, e.created_at) DESC'} LIMIT 200`
  const rows = await env.DB.prepare(sql).bind(...binds).all<EnquiryRow & { snippet: string }>()
  const s = s0
  const late = new Date(Date.now() - s.replyTargetHours * 3600000).toISOString()
  return rows.results.map((r) => {
    const waiting = needsReply(r)
    const x = r as unknown as { has_cv: number; labels: string | null }
    return { ...r, stage: stageOf(s, r), has_cv: !!x.has_cv, labels: x.labels ? x.labels.split(',').map(Number) : [], needs_reply: waiting, overdue: waiting && !!r.last_inbound_at && r.last_inbound_at < late }
  })
}

async function stats(env: Env, me: User) {
  // Counts cover only what this person can see.
  const scope = inboxScope(me)
  const and = ` AND COALESCE(e.mail_folder, '') NOT IN ('spam', 'trash')${scope.sql ? ` AND ${scope.sql}` : ''}`
  const counts = await env.DB.prepare(`SELECT e.form, e.status, COUNT(*) AS n FROM enquiries e WHERE 1${and} GROUP BY e.form, e.status`).bind(...scope.binds).all<{ form: string; status: Status; n: number }>()
  const nr = await env.DB.prepare(`SELECT e.form, COUNT(*) AS n FROM enquiries e WHERE ${NEEDS_REPLY_SQL}${and} GROUP BY e.form`).bind(...scope.binds).all<{ form: string; n: number }>()
  const due = (await env.DB.prepare(`SELECT e.form, COUNT(*) AS n FROM enquiries e WHERE ${DUE_SQL}${and} GROUP BY e.form`).bind(today(), ...scope.binds).all<{ form: string; n: number }>()).results
  const late = new Date(Date.now() - (await settings(env)).replyTargetHours * 3600000).toISOString()
  const extra = await env.DB.prepare(`SELECT e.form,
      SUM(CASE WHEN e.owner IS NULL OR e.owner = '' THEN 1 ELSE 0 END) AS unassigned,
      SUM(CASE WHEN e.priority = 'urgent' THEN 1 ELSE 0 END) AS urgent,
      SUM(CASE WHEN ${NEEDS_REPLY_SQL} AND e.last_inbound_at < ? THEN 1 ELSE 0 END) AS overdue
    FROM enquiries e WHERE e.status NOT IN ('won','lost','closed')${and} GROUP BY e.form`).bind(late, ...scope.binds).all<{ form: string; unassigned: number; urgent: number; overdue: number }>()
  const total = (k: 'unassigned' | 'urgent' | 'overdue', f?: string) => extra.results.filter((r) => !f || r.form === f).reduce((a, r) => a + (r[k] ?? 0), 0)
  const sum = (rows: { n: number }[]) => rows.reduce((a, r) => a + r.n, 0)
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, sum(counts.results.filter((c) => c.status === s))]))
  const forms = Object.fromEntries(FORMS.map((f) => {
    const rows = counts.results.filter((c) => c.form === f)
    return [f, { total: sum(rows), open: sum(rows.filter((r) => !DONE.includes(r.status))), needs_reply: nr.results.find((r) => r.form === f)?.n ?? 0, due: due.find((r) => r.form === f)?.n ?? 0, unassigned: total('unassigned', f), urgent: total('urgent', f), overdue: total('overdue', f) }]
  }))
  return {
    byStatus, forms, approvals: await followUpCount(env, me),
    needs_reply: sum(nr.results), due: sum(due), unassigned: total('unassigned'), urgent: total('urgent'), overdue: total('overdue'),
    open: STATUSES.filter((s) => !DONE.includes(s)).reduce((a, s) => a + byStatus[s], 0),
    done: DONE.reduce((a, s) => a + byStatus[s], 0),
    total: sum(counts.results),
  }
}

/** Numbers for the Overview: a chosen period (7, 30 or 90 days) compared with the one before, and what needs action now. */
async function overview(env: Env, requestedDays: number) {
  const days = [7, 30, 90].includes(requestedDays) ? requestedDays : 30
  const since = daysAgoIso(days)
  const prevSince = daysAgoIso(days * 2)
  const db = env.DB
  const targetMs = (await settings(env)).replyTargetHours * 3600000
  const [daily, prev, types, pages, replies, pipeline, attention, sent, firsts, owned, users] = await Promise.all([
    db.prepare(`SELECT date(created_at, '+3 hours') AS d, form, COUNT(*) AS n FROM enquiries WHERE created_at >= ? GROUP BY d, form`).bind(since).all<{ d: string; form: string; n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM enquiries WHERE created_at >= ? AND created_at < ?`).bind(prevSince, since).first<{ n: number }>(),
    db.prepare(`SELECT form, COALESCE(CASE WHEN form = 'cv' THEN json_extract(details, '$."Career field"') ELSE enquiry_type END, 'Not stated') AS label, COUNT(*) AS n
      FROM enquiries WHERE created_at >= ? GROUP BY form, label ORDER BY n DESC`).bind(since).all<{ form: string; label: string; n: number }>(),
    db.prepare(`SELECT COALESCE(NULLIF(rtrim(substr(source_page, 1, instr(source_page || '?', '?') - 1), '/'), ''), '/') AS page, COUNT(*) AS n
      FROM enquiries WHERE created_at >= ? AND source_page IS NOT NULL GROUP BY page ORDER BY n DESC LIMIT 6`).bind(since).all<{ page: string; n: number }>(),
    db.prepare(`SELECT e.created_at, MIN(m.created_at) AS first_out FROM enquiries e LEFT JOIN messages m ON m.enquiry_id = e.id AND m.kind = 'out'
      WHERE e.created_at >= ? GROUP BY e.id`).bind(since).all<{ created_at: string; first_out: string | null }>(),
    db.prepare(`SELECT form, status, COUNT(*) AS n FROM enquiries GROUP BY form, status`).all<{ form: string; status: Status; n: number }>(),
    db.prepare(`SELECT e.ref, e.form, e.status, e.enquiry_type, e.follow_up_on, e.created_at, e.last_inbound_at, e.last_outbound_at, e.owner,
        json_extract(e.details, '$."Career field"') AS career_field, c.name, c.organisation
      FROM enquiries e JOIN contacts c ON c.id = e.contact_id
      WHERE (${NEEDS_REPLY_SQL}) OR (${DUE_SQL}) ORDER BY COALESCE(e.last_inbound_at, e.created_at) LIMIT 8`).bind(today()).all<EnquiryRow & { career_field: string | null }>(),
    // Team: replies sent in the period, who answered first and how fast, and what each person owns.
    db.prepare(`SELECT author, COUNT(*) AS n FROM messages WHERE kind = 'out' AND created_at >= ? AND author IS NOT NULL GROUP BY author`).bind(since).all<{ author: string; n: number }>(),
    db.prepare(`SELECT e.created_at, m.author, m.created_at AS t FROM enquiries e
      JOIN messages m ON m.id = (SELECT id FROM messages WHERE enquiry_id = e.id AND kind = 'out' ORDER BY created_at, id LIMIT 1)
      WHERE e.created_at >= ?`).bind(since).all<{ created_at: string; author: string; t: string }>(),
    db.prepare(`SELECT owner, COUNT(*) AS n, SUM(status = 'won') AS won, SUM(status = 'lost') AS lost, SUM(status NOT IN ('won','lost','closed')) AS open
      FROM enquiries WHERE owner IS NOT NULL AND owner != '' GROUP BY owner`).all<{ owner: string; n: number; won: number; lost: number; open: number }>(),
    db.prepare(`SELECT name FROM users WHERE active = 1`).all<{ name: string }>(),
  ])
  // The period before, day by day, for the comparison line; and where candidates are now.
  const [prevDaily, cvRows, hires] = await Promise.all([
    db.prepare(`SELECT date(created_at, '+3 hours') AS d, COUNT(*) AS n FROM enquiries WHERE created_at >= ? AND created_at < ? GROUP BY d`).bind(prevSince, since).all<{ d: string; n: number }>(),
    db.prepare(`SELECT stage, status, COUNT(*) AS n FROM enquiries WHERE form = 'cv' GROUP BY stage, status`).all<{ stage: string | null; status: Status; n: number }>(),
    db.prepare(`SELECT e.created_at, MIN(m.created_at) AS hired_at FROM enquiries e JOIN messages m ON m.enquiry_id = e.id AND m.kind = 'event' AND (m.body LIKE 'Moved to %' OR m.body LIKE 'Status changed to %')
      WHERE e.form = 'cv' AND e.status = 'won' AND e.updated_at >= ? GROUP BY e.id`).bind(prevSince).all<{ created_at: string; hired_at: string }>(),
  ])
  const st = await settings(env)
  const stageCounts = st.recruitment.stages.map((x) => ({ key: x.key, label: x.label, status: x.status, n: 0 }))
  for (const r of cvRows.results) { const k = stageOf(st, { form: 'cv', stage: r.stage, status: r.status }); const hit = stageCounts.find((x) => x.key === k); if (hit) hit.n += r.n }
  const hireDays = hires.results.map((h) => (Date.parse(h.hired_at) - Date.parse(h.created_at)) / 86400000).filter((d) => d >= 0).sort((a, b) => a - b)

  // The chart: one bar per day up to 30 days, one per week for 90 days. Oldest first.
  const dayList = Array.from({ length: days }, (_, i) => new Date(Date.now() + NAIROBI - (days - 1 - i) * 86400000).toISOString().slice(0, 10))
  const count = (d: string, form: string) => daily.results.find((r) => r.d === d && r.form === form)?.n ?? 0
  const perDay = dayList.map((d) => ({ date: d, enquiry: count(d, 'enquiry'), cv: count(d, 'cv') }))
  const series = days <= 30 ? perDay : Array.from({ length: Math.ceil(days / 7) }, (_, w) => {
    const chunk = perDay.slice(w * 7, w * 7 + 7)
    return { date: chunk[0].date, end: chunk[chunk.length - 1].date, enquiry: chunk.reduce((a, d) => a + d.enquiry, 0), cv: chunk.reduce((a, d) => a + d.cv, 0) }
  })

  const prevList = Array.from({ length: days }, (_, i) => new Date(Date.now() + NAIROBI - (2 * days - 1 - i) * 86400000).toISOString().slice(0, 10))
  const prevPerDay = prevList.map((d) => prevDaily.results.find((r) => r.d === d)?.n ?? 0)
  const prevSeries = days <= 30 ? prevPerDay : Array.from({ length: Math.ceil(days / 7) }, (_, w) => prevPerDay.slice(w * 7, w * 7 + 7).reduce((a, n) => a + n, 0))

  const hours = replies.results.filter((r) => r.first_out).map((r) => (Date.parse(r.first_out!) - Date.parse(r.created_at)) / 3600000).sort((a, b) => a - b)
  const median = hours.length ? hours[Math.floor((hours.length - 1) / 2)] : null
  const withinTarget = replies.results.filter((r) => r.first_out && Date.parse(r.first_out) - Date.parse(r.created_at) <= targetMs).length
  const waiting = replies.results.filter((r) => !r.first_out).length

  const pipe = (form: string) => Object.fromEntries(STATUSES.map((s) => [s, pipeline.results.find((r) => r.form === form && r.status === s)?.n ?? 0]))
  const enquiryPipe = pipe('enquiry')
  const decided = enquiryPipe.won + enquiryPipe.lost
  const today_ = perDay[perDay.length - 1]

  // One row per active user, plus anyone else who replied or owns something.
  const names = [...new Set([...users.results.map((u) => u.name), ...sent.results.map((r) => r.author), ...owned.results.map((r) => r.owner)])]
    .filter((n) => n && !n.includes('@'))
  const team = names.map((name) => {
    const mine = firsts.results.filter((f) => f.author === name).map((f) => (Date.parse(f.t) - Date.parse(f.created_at)) / 3600000).sort((a, b) => a - b)
    const o = owned.results.find((r) => r.owner === name)
    return {
      name,
      replies: sent.results.find((r) => r.author === name)?.n ?? 0,
      firstReplies: mine.length,
      medianFirstHours: mine.length ? mine[Math.floor((mine.length - 1) / 2)] : null,
      owned: o?.n ?? 0, open: o?.open ?? 0, won: o?.won ?? 0, lost: o?.lost ?? 0,
    }
  }).sort((a, b) => b.replies - a.replies || b.owned - a.owned || a.name.localeCompare(b.name))

  const total = replies.results.length
  return {
    days,
    series,
    total,
    previous: prev?.n ?? 0,
    change: prev?.n ? Math.round(((total - prev.n) / prev.n) * 100) : null,
    byForm: Object.fromEntries(FORMS.map((f) => [f, types.results.filter((t) => t.form === f).reduce((a, t) => a + t.n, 0)])),
    newToday: today_.enquiry + today_.cv,
    types: types.results,
    pages: pages.results,
    response: { medianHours: median, withinTarget, targetHours: targetMs / 3600000, answered: hours.length, waiting },
    winRate: decided ? Math.round((enquiryPipe.won / decided) * 100) : null,
    pipeline: { enquiry: enquiryPipe, cv: pipe('cv') },
    prevSeries,
    recruitment: { stages: stageCounts, medianDaysToHire: hireDays.length ? Math.round(hireDays[Math.floor((hireDays.length - 1) / 2)]) : null, hires: hireDays.length },
    team,
    attention: attention.results.map((r) => ({
      ref: r.ref, form: r.form, status: r.status, name: r.name, organisation: r.organisation, owner: r.owner,
      label: r.form === 'cv' ? r.career_field : r.enquiry_type,
      since: r.last_inbound_at ?? r.created_at,
      reason: needsReply(r) ? (r.status === 'new' ? 'Not answered yet' : 'Replied, waiting for us') : `Follow-up due ${r.follow_up_on}`,
    })),
    business: await business(env, st),
  }
}

/**
 * The company's pulse for the Overview: for each headline number, the period's total, the total of
 * the period before, and the trend in buckets (a day each for 7 and 30 days, a week each for 90).
 * Money only for people who handle billing.
 */
async function pulse(env: Env, days: number, me: User) {
  const db = env.DB
  const dayOf = (i: number) => new Date(Date.now() + NAIROBI - i * 86400000).toISOString().slice(0, 10)
  const cur = Array.from({ length: days }, (_, i) => dayOf(days - 1 - i))
  const first = dayOf(2 * days - 1), start = cur[0], last = cur[days - 1]
  const startIso = new Date(Date.parse(`${first}T00:00:00Z`) - NAIROBI).toISOString()
  const week = days > 30
  const buckets = week ? Math.ceil(days / 7) : days
  const bucketOf = (d: string) => { const i = cur.indexOf(d); return i < 0 ? -1 : week ? Math.floor(i / 7) : i }
  type Row = { d: string; k: string; n: number }
  const local = (col: string) => `date(${col}, '+3 hours')`
  const money = can(me, 'billing.manage')
  const [rows, unpaid] = await Promise.all([
    db.batch([
      db.prepare(`SELECT day AS d, 'visitors' AS k, visitors AS n FROM site_days WHERE day BETWEEN ? AND ?`).bind(first, last),
      db.prepare(`SELECT ${local('created_at')} AS d, CASE form WHEN 'cv' THEN 'applications' ELSE 'enquiries' END AS k, COUNT(*) AS n FROM enquiries WHERE created_at >= ? GROUP BY d, k`).bind(startIso),
      db.prepare(`SELECT ${local('updated_at')} AS d, CASE form WHEN 'cv' THEN 'hires' ELSE 'clients' END AS k, COUNT(*) AS n FROM enquiries WHERE status = 'won' AND updated_at >= ? GROUP BY d, k`).bind(startIso),
      db.prepare(`SELECT due_on AS d, 'interviews' AS k, COUNT(*) AS n FROM tasks WHERE kind IN ('interview','assessment') AND COALESCE(attendance, '') <> 'cancelled' AND due_on BETWEEN ? AND ? GROUP BY d`).bind(first, last),
      db.prepare(`SELECT ${local('published_at')} AS d, 'vacancies' AS k, COUNT(*) AS n FROM jobs WHERE published_at >= ? GROUP BY d`).bind(startIso),
      money ? db.prepare(`SELECT ${local('paid_at')} AS d, 'revenue' AS k, SUM(amount) AS n FROM payments WHERE status = 'paid' AND paid_at >= ? GROUP BY d`).bind(startIso)
        : db.prepare(`SELECT '' AS d, '' AS k, 0 AS n WHERE 0`),
    ]),
    money ? db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS total, SUM(due_on IS NOT NULL AND due_on < ?) AS overdue FROM invoices WHERE status = 'open'`).bind(dayOf(0)).first<{ n: number; total: number; overdue: number }>() : null,
  ])
  const keys = ['visitors', 'enquiries', 'applications', 'interviews', 'hires', 'clients', 'vacancies', ...(money ? ['revenue'] : [])]
  const out = Object.fromEntries(keys.map((k) => [k, { value: 0, previous: 0, series: Array(buckets).fill(0) as number[] }]))
  for (const r of rows.flatMap((x) => x.results as Row[])) {
    const m = out[r.k]
    if (!m || !r.d) continue
    if (r.d >= start && r.d <= last) { m.value += r.n; const b = bucketOf(r.d); if (b >= 0) m.series[b] += r.n }
    else if (r.d >= first && r.d < start) m.previous += r.n
  }
  const since = new Date(Date.parse(`${start}T00:00:00Z`) - NAIROBI).toISOString()
  // How the portal itself is used: who worked in it, what it did, and whether its emails went out.
  const usage = await db.prepare(`SELECT
      (SELECT COUNT(*) FROM users WHERE active = 1 AND name IN (SELECT actor FROM activity WHERE created_at >= ?1)) AS activeUsers,
      (SELECT COUNT(*) FROM users WHERE active = 1) AS users,
      (SELECT COUNT(*) FROM activity WHERE created_at >= ?1 AND actor <> 'System') AS actions,
      (SELECT COUNT(*) FROM activity WHERE created_at >= ?1 AND action = 'signed in') AS signIns,
      (SELECT COUNT(*) FROM activity WHERE created_at >= ?1 AND action = 'sign-in failed') AS failedSignIns,
      (SELECT COUNT(*) FROM outbox WHERE created_at >= ?1 AND status IN ('sent','logged')) AS emailsSent,
      (SELECT COUNT(*) FROM outbox WHERE created_at >= ?1 AND status = 'failed') AS emailsFailed,
      (SELECT COUNT(*) FROM offers WHERE created_at >= ?1 AND status = 'accepted') AS offersAccepted,
      (SELECT COUNT(*) FROM offers WHERE created_at >= ?1 AND status IN ('accepted','declined')) AS offersDecided,
      (SELECT COUNT(*) FROM jobs WHERE status = 'open') AS openJobs,
      (SELECT COUNT(*) FROM enquiries WHERE form = 'cv' AND status NOT IN ('won','lost','closed')) AS activeApplications`).bind(since).first<Record<string, number>>()
  return { days, unit: week ? 'week' : 'day', start: cur.filter((_, i) => !week || i % 7 === 0), metrics: out, currency: 'KES', unpaid, usage, finance: money ? await finance(env, since) : null }
}

/** Money for the Overview: twelve months of payments and invoices, how people pay, who pays most, and what is owed. */
async function finance(env: Env, since: string) {
  const db = env.DB
  const d = new Date(Date.now() + NAIROBI); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 11)
  const from12 = `${d.toISOString().slice(0, 7)}-01T00:00:00Z`
  const today_ = new Date(Date.now() + NAIROBI).toISOString().slice(0, 10)
  const [paid, invoiced, methods, top, speed, aging, issued] = await db.batch([
    db.prepare(`SELECT strftime('%Y-%m', paid_at, '+3 hours') AS month, SUM(amount) AS n FROM payments WHERE status = 'paid' AND paid_at >= ? GROUP BY month`).bind(from12),
    db.prepare(`SELECT strftime('%Y-%m', COALESCE(sent_at, created_at), '+3 hours') AS month, SUM(amount) AS n FROM invoices WHERE status IN ('open','paid') AND COALESCE(sent_at, created_at) >= ? GROUP BY month`).bind(from12),
    db.prepare(`SELECT method AS label, SUM(amount) AS n, COUNT(*) AS c FROM payments WHERE status = 'paid' AND amount > 0 AND paid_at >= ? GROUP BY method ORDER BY n DESC`).bind(since),
    db.prepare(`SELECT c.name AS label, SUM(p.amount) AS n FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN companies c ON c.id = i.company_id WHERE p.status = 'paid' AND p.paid_at >= ? GROUP BY c.id ORDER BY n DESC LIMIT 5`).bind(from12),
    db.prepare(`SELECT AVG(julianday(paid_at) - julianday(COALESCE(sent_at, created_at))) AS days, COUNT(*) AS n FROM invoices WHERE status = 'paid' AND paid_at >= ?`).bind(from12),
    db.prepare(`SELECT CASE WHEN due_on IS NULL OR due_on >= ?1 THEN 'current' WHEN julianday(?1) - julianday(due_on) <= 30 THEN 'late30' WHEN julianday(?1) - julianday(due_on) <= 60 THEN 'late60' ELSE 'late90' END AS bucket, COUNT(*) AS c, SUM(amount) AS n FROM invoices WHERE status = 'open' GROUP BY bucket`).bind(today_),
    db.prepare(`SELECT COUNT(*) AS c, COALESCE(SUM(amount), 0) AS n, SUM(kind = 'placement') AS placements, SUM(kind = 'plan') AS plans FROM invoices WHERE status IN ('open','paid') AND COALESCE(sent_at, created_at) >= ?`).bind(since),
  ])
  const months: { month: string; paid: number; invoiced: number }[] = []
  for (let i = 0; i < 12; i++) { const m = new Date(d); m.setUTCMonth(d.getUTCMonth() + i); const k = m.toISOString().slice(0, 7); months.push({ month: k, paid: 0, invoiced: 0 }) }
  for (const r of paid.results as { month: string; n: number }[]) { const x = months.find((m) => m.month === r.month); if (x) x.paid = r.n }
  for (const r of invoiced.results as { month: string; n: number }[]) { const x = months.find((m) => m.month === r.month); if (x) x.invoiced = r.n }
  const sp = speed.results[0] as { days: number | null; n: number }
  return {
    months,
    methods: methods.results,
    top: top.results,
    daysToPay: sp?.n ? Math.round(sp.days ?? 0) : null,
    aging: Object.fromEntries((aging.results as { bucket: string; c: number; n: number }[]).map((r) => [r.bucket, { count: r.c, amount: r.n }])),
    issued: issued.results[0],
  }
}

/**
 * How the company is doing so far: month by month (up to 12 months, from the first record),
 * totals to date, this year against the same part of last year, the hiring funnel, where
 * applications come from, the busiest vacancies and how closed vacancies ended.
 */
async function business(env: Env, st: Awaited<ReturnType<typeof settings>>) {
  const db = env.DB
  const nowMs = Date.now() + NAIROBI
  const ym = (iso: string) => new Date(Date.parse(iso) + NAIROBI).toISOString().slice(0, 7)
  const thisMonth = new Date(nowMs).toISOString().slice(0, 7)
  const monthBack = (n: number) => { const d = new Date(nowMs); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7) }
  const yearStart = `${thisMonth.slice(0, 4)}-01-01T00:00:00Z`
  const lastYearStart = `${Number(thisMonth.slice(0, 4)) - 1}-01-01T00:00:00Z`
  const lastYearSameDay = new Date(Date.now() - 365 * 86400000).toISOString()
  const since12 = `${monthBack(11)}-01T00:00:00Z`
  const [first, subs, wins, jobsPub, totals, apps, hist, sources, topJobs, outcomes, offers] = await Promise.all([
    db.prepare(`SELECT MIN(created_at) AS t FROM enquiries`).first<{ t: string | null }>(),
    db.prepare(`SELECT form, created_at FROM enquiries WHERE created_at >= ?`).bind(since12).all<{ form: string; created_at: string }>(),
    db.prepare(`SELECT form, updated_at FROM enquiries WHERE status = 'won' AND updated_at >= ?`).bind(lastYearStart < since12 ? lastYearStart : since12).all<{ form: string; updated_at: string }>(),
    db.prepare(`SELECT published_at FROM jobs WHERE published_at >= ?`).bind(since12).all<{ published_at: string }>(),
    db.prepare(`SELECT
        (SELECT COUNT(*) FROM enquiries WHERE form = 'enquiry') AS enquiries,
        (SELECT COUNT(*) FROM enquiries WHERE form = 'cv') AS applications,
        (SELECT COUNT(*) FROM enquiries WHERE form = 'enquiry' AND status = 'won') AS clients,
        (SELECT COUNT(*) FROM enquiries WHERE form = 'enquiry' AND status IN ('won', 'lost')) AS decided,
        (SELECT COUNT(*) FROM enquiries WHERE form = 'cv' AND status = 'won') AS hires,
        (SELECT COUNT(*) FROM companies) AS companies,
        (SELECT COUNT(*) FROM portal_accounts WHERE kind = 'client') AS employerAccounts,
        (SELECT COUNT(*) FROM jobs WHERE status = 'open') AS openJobs,
        (SELECT COUNT(*) FROM jobs WHERE published_at IS NOT NULL) AS publishedJobs,
        (SELECT COUNT(*) FROM candidates WHERE pool = 1) AS talentPool,
        (SELECT COUNT(*) FROM contacts) AS contacts`).first<Record<string, number>>(),
    db.prepare(`SELECT id, stage, status FROM enquiries WHERE form = 'cv' AND created_at >= ?`).bind(since12).all<{ id: number; stage: string | null; status: Status }>(),
    db.prepare(`SELECT h.enquiry_id, h.stage FROM stage_history h JOIN enquiries e ON e.id = h.enquiry_id WHERE e.form = 'cv' AND e.created_at >= ?`).bind(since12).all<{ enquiry_id: number; stage: string }>(),
    db.prepare(`SELECT COALESCE(NULLIF(source, ''), 'Company website') AS label, COUNT(*) AS n FROM enquiries WHERE form = 'cv' AND created_at >= ? GROUP BY label ORDER BY n DESC LIMIT 7`).bind(since12).all<{ label: string; n: number }>(),
    db.prepare(`SELECT j.id, j.title, COUNT(e.id) AS n, SUM(e.status = 'won') AS hired FROM jobs j JOIN enquiries e ON e.job_id = j.id WHERE e.created_at >= ? GROUP BY j.id ORDER BY n DESC LIMIT 6`).bind(since12).all<{ id: number; title: string; n: number; hired: number }>(),
    db.prepare(`SELECT COALESCE(outcome, 'not recorded') AS outcome, COUNT(*) AS n FROM jobs WHERE status = 'closed' AND COALESCE(closed_at, updated_at) >= ? GROUP BY outcome`).bind(since12).all<{ outcome: string; n: number }>(),
    db.prepare(`SELECT status, COUNT(*) AS n FROM offers WHERE created_at >= ? GROUP BY status`).bind(since12).all<{ status: string; n: number }>(),
  ])
  // Months shown: from the first record (at least 6, at most 12), oldest first.
  const firstMonth = first?.t ? ym(first.t) : thisMonth
  let span = 0
  while (span < 11 && monthBack(span) > firstMonth) span++
  span = Math.max(span, 5)
  const months = Array.from({ length: span + 1 }, (_, i) => monthBack(span - i))
  const byMonth = new Map(months.map((m) => [m, { month: m, enquiries: 0, applications: 0, clients: 0, hires: 0, vacancies: 0 }]))
  for (const x of subs.results) { const r = byMonth.get(ym(x.created_at)); if (r) r[x.form === 'cv' ? 'applications' : 'enquiries']++ }
  for (const x of wins.results) { const r = byMonth.get(ym(x.updated_at)); if (r) r[x.form === 'cv' ? 'hires' : 'clients']++ }
  for (const x of jobsPub.results) { const r = byMonth.get(ym(x.published_at)); if (r) r.vacancies++ }
  // This year so far, against the same part of last year.
  const nowIso = new Date().toISOString()
  const won = (form: string, a: string, b: string) => wins.results.filter((x) => x.form === form && x.updated_at >= a && x.updated_at < b).length
  const year = { hires: won('cv', yearStart, nowIso), hiresBefore: won('cv', lastYearStart, lastYearSameDay), clients: won('enquiry', yearStart, nowIso), clientsBefore: won('enquiry', lastYearStart, lastYearSameDay) }
  // The hiring funnel: how many applications (last 12 months) got at least this far.
  const path = st.recruitment.stages.filter((x) => !['lost', 'closed'].includes(x.status))
  const idx = new Map(path.map((x, i) => [x.key, i]))
  const furthest = new Map<number, number>()
  const bump = (id: number, key: string | null) => { const i = key ? idx.get(key) : undefined; if (i !== undefined && i > (furthest.get(id) ?? -1)) furthest.set(id, i) }
  for (const a of apps.results) { furthest.set(a.id, 0); bump(a.id, stageOf(st, { form: 'cv', stage: a.stage, status: a.status })); if (a.status === 'won') furthest.set(a.id, path.length - 1) }
  for (const h of hist.results) bump(h.enquiry_id, h.stage)
  const funnel = path.map((x, i) => ({ key: x.key, label: x.label, n: [...furthest.values()].filter((f) => f >= i).length }))
  const t = totals ?? {}
  return {
    months: months.map((m) => byMonth.get(m)!),
    totals: { ...t, winRate: t.decided ? Math.round((t.clients / t.decided) * 100) : null, hireRate: t.applications ? Math.round((t.hires / t.applications) * 1000) / 10 : null },
    year,
    funnel,
    sources: sources.results,
    topJobs: topJobs.results.map((j) => ({ id: j.id, title: j.title, n: j.n, hired: j.hired ?? 0 })),
    outcomes: outcomes.results,
    offers: Object.fromEntries(offers.results.map((o) => [o.status, o.n])),
  }
}

async function exportCsv(env: Env, me: User) {
  const scope = inboxScope(me)
  const rows = await env.DB.prepare(`SELECT e.ref, e.form, e.created_at, e.status, e.owner, e.follow_up_on, c.name, c.email, c.phone, c.organisation,
      e.enquiry_type, e.solution, e.roles, e.headcount, e.team_location, e.start_date, e.details, e.cv_name, e.message
    FROM enquiries e JOIN contacts c ON c.id = e.contact_id ${scope.sql ? `WHERE ${scope.sql}` : ''} ORDER BY e.created_at DESC`).bind(...scope.binds).all<Record<string, unknown>>()
  await logActivity(env, me.name, 'exported', 'submission', null, `Exported ${rows.results.length} submissions to CSV`)
  const cols = ['ref', 'form', 'created_at', 'status', 'owner', 'follow_up_on', 'name', 'email', 'phone', 'organisation', 'enquiry_type', 'solution', 'roles', 'headcount', 'team_location', 'start_date', 'details', 'cv_name', 'message']
  // Quote every cell; prefix formula-like values so spreadsheets don't run them.
  const cell = (v: unknown) => {
    let s = v == null ? '' : String(v)
    if (/^[=+\-@]/.test(s)) s = `'${s}`
    return `"${s.replace(/"/g, '""')}"`
  }
  const flat = (r: Record<string, unknown>) => ({
    ...r,
    form: r.form === 'cv' ? 'CV' : 'Contact',
    details: Object.entries(parseDetails(r.details as string | null)).map(([k, v]) => `${k}: ${v}`).join('; '),
  })
  const csv = [cols.join(','), ...rows.results.map(flat).map((r) => cols.map((c) => cell((r as Record<string, unknown>)[c])).join(','))].join('\r\n')
  return new Response(csv, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="avenyra-submissions-${today()}.csv"`, 'cache-control': 'no-store' },
  })
}

/**
 * Every morning (Settings → Inbox & forms → Follow-ups & reminders): each owner is told in the portal how many of their
 * submissions are past the reply target or have a follow-up due; unassigned ones go to people who can assign them.
 */
async function inboxAlerts(env: Env) {
  const s = await settings(env)
  if (!s.inbox.overdueAlerts) return
  const late = new Date(Date.now() - s.replyTargetHours * 3600000).toISOString()
  const rows = (await env.DB.prepare(`SELECT COALESCE(NULLIF(e.owner, ''), '') AS owner,
      SUM(CASE WHEN ${NEEDS_REPLY_SQL} AND e.last_inbound_at < ? THEN 1 ELSE 0 END) AS overdue,
      SUM(CASE WHEN ${DUE_SQL} THEN 1 ELSE 0 END) AS due
    FROM enquiries e WHERE e.status NOT IN ('won','lost','closed') GROUP BY 1`).bind(late, today()).all<{ owner: string; overdue: number; due: number }>()).results
  for (const r of rows) {
    if (!r.overdue && !r.due) continue
    const parts = [r.overdue ? `${r.overdue} past the ${s.replyTargetHours}-hour reply target` : '', r.due ? `${r.due} ${r.due === 1 ? 'follow-up' : 'follow-ups'} due` : ''].filter(Boolean).join(' · ')
    const n = r.overdue + r.due
    if (r.owner) await notify(env, { names: [r.owner] }, { kind: 'overdue', title: `${n} of your submissions ${n === 1 ? 'needs' : 'need'} attention`, body: parts, link: r.overdue ? '#/inbox?view=needs_reply&owner=me' : '#/inbox?view=due&owner=me' })
    else await notify(env, { perm: 'inbox.edit' }, { kind: 'overdue', title: `${n} unassigned ${n === 1 ? 'submission needs' : 'submissions need'} attention`, body: parts, link: '#/inbox?owner=-' })
  }
}

/** Other people linked to a submission: possible duplicates of this person, and others at the same organisation. */
async function relatedPeople(env: Env, e: EnquiryRow, me: User) {
  const c = await env.DB.prepare('SELECT id, name, email, phone, organisation, company_id FROM contacts WHERE id = ?').bind(e.contact_id).first<{ id: number; name: string; email: string; phone: string | null; organisation: string | null; company_id: number | null }>()
  if (!c) return { duplicates: [], colleagues: [] }
  const digits = (c.phone ?? '').replace(/\D/g, '').slice(-9)
  const sees = can(me, 'contacts.view')
  // Same name or the same phone number (last nine digits), under a different email address.
  const dup = await env.DB.prepare(`SELECT c.id, c.name, c.email, c.phone, (SELECT ref FROM enquiries x WHERE x.contact_id = c.id ORDER BY x.created_at DESC LIMIT 1) AS ref,
      (SELECT COUNT(*) FROM enquiries x WHERE x.contact_id = c.id) AS submissions
    FROM contacts c WHERE c.id != ? AND (lower(trim(c.name)) = lower(trim(?))${digits.length === 9 ? ` OR substr(replace(replace(replace(replace(c.phone, ' ', ''), '-', ''), '+', ''), '(', ''), -9) = ?` : ''}) LIMIT 5`)
    .bind(...(digits.length === 9 ? [c.id, c.name, digits] : [c.id, c.name])).all<{ id: number; name: string; email: string; phone: string | null; ref: string | null; submissions: number }>()
  const duplicates = dup.results.map((d) => ({ ...d, why: d.name.trim().toLowerCase() === c.name.trim().toLowerCase() ? 'Same name' : 'Same phone number', email: sees ? d.email : '' }))
  let colleagues: { id: number; name: string; job_title: string | null; ref: string | null; last: string | null }[] = []
  const org = (c.organisation ?? '').trim()
  if (e.form !== 'cv' && (c.company_id || org)) {
    colleagues = (await env.DB.prepare(`SELECT c.id, c.name, c.job_title, (SELECT ref FROM enquiries x WHERE x.contact_id = c.id ORDER BY x.created_at DESC LIMIT 1) AS ref,
        (SELECT MAX(created_at) FROM enquiries x WHERE x.contact_id = c.id) AS last
      FROM contacts c WHERE c.id != ? AND (${c.company_id ? 'c.company_id = ? OR ' : ''}lower(trim(c.organisation)) = lower(?)) ORDER BY last DESC LIMIT 6`)
      .bind(...(c.company_id ? [c.id, c.company_id, org] : [c.id, org])).all<{ id: number; name: string; job_title: string | null; ref: string | null; last: string | null }>()).results
  }
  return { duplicates, colleagues, companyId: c.company_id }
}

async function sendDigest(env: Env) {
  const s = await settings(env)
  if (!s.digest) return
  const d = today()
  const rows = await env.DB.prepare(`SELECT e.ref, e.form, e.status, e.follow_up_on, e.created_at, e.last_inbound_at, e.last_outbound_at, c.name, c.organisation
    FROM enquiries e JOIN contacts c ON c.id = e.contact_id
    WHERE (${NEEDS_REPLY_SQL}) OR (${DUE_SQL}) ORDER BY e.created_at`).bind(d).all<EnquiryRow>()
  if (!rows.results.length) return
  const items: DigestRow[] = rows.results.map((r) => ({
    ref: r.ref,
    form: r.form,
    name: r.name,
    organisation: r.organisation,
    status: r.status,
    reason: needsReply(r) ? (r.status === 'new' ? 'not answered yet' : 'replied, waiting for us') : `follow-up due ${r.follow_up_on}`,
  }))
  const mail = digest(env, items)
  // People who turned the digest off in My account → Preferences don't get it.
  const off = new Set((await env.DB.prepare('SELECT email, prefs FROM users WHERE prefs IS NOT NULL').all<{ email: string; prefs: string }>()).results
    .filter((u) => !prefsOf(u).emailDigest).map((u) => u.email.toLowerCase()))
  for (const to of s.teamEmails) if (!off.has(to.toLowerCase())) await sendMail(env, { to, subject: mail.subject, text: mail.text })
}

// ---------- Settings page ----------

async function settingsRoute(req: Request, env: Env, path: string, me: User) {
  if (path === '/api/settings' && req.method === 'GET') {
    const rows = await env.DB.prepare('SELECT key, updated_at, updated_by FROM settings').all<{ key: string; updated_at: string; updated_by: string }>()
    const keyFor = { resend: env.RESEND_API_KEY, brevo: env.BREVO_API_KEY, log: 'test' }
    return json({
      ok: true,
      settings: await settings(env),
      defaults: defaults(env),
      meta: {
        provider: env.MAIL_PROVIDER,
        providerReady: !!keyFor[env.MAIL_PROVIDER],
        verifiedDomain: verifiedDomain(env),
        replyDomain: env.REPLY_DOMAIN,
        placeholders: PLACEHOLDERS,
        updated: Object.fromEntries(rows.results.map((r) => [r.key, { at: r.updated_at, by: r.updated_by }])),
      },
    })
  }
  // Saving: each changed setting is checked against who may change its group (Settings → Users & security → Who changes settings).
  if (path === '/api/settings' && req.method === 'PUT') {
    const checked = validate(env, (await req.json().catch(() => ({}))) as Record<string, unknown>)
    if (!checked.ok) return fail(checked.error)
    const current = await settings(env)
    const isAdmin = me.role === 'admin', manages = can(me, 'settings.manage')
    const changed = changedPaths(current, checked.value)
    for (const p of changed) {
      if (p === 'settingsAccess') { if (!isAdmin) return fail('Only an admin can choose who changes settings.', 403); continue }
      const g = groupOfSetting(p)
      const level = g ? accessOf(current, g) : 'managers'
      if (!mayChange(level, isAdmin, manages)) {
        return fail(`${g ? ACCESS_GROUPS[g] : 'These settings'}: only ${level === 'admin' ? 'admins' : 'people who manage settings'} can change ${g ? 'them' : 'this'}.`, 403)
      }
    }
    const value = Object.fromEntries(Object.entries(checked.value).filter(([k]) => changed.some((p) => p === k || p.startsWith(`${k}.`)))) as typeof checked.value
    if (!Object.keys(value).length) return json({ ok: true, settings: current })
    const before = JSON.parse(JSON.stringify(current)) as Record<string, unknown>
    await save(env, value, me.name)
    await logActivity(env, me.name, 'updated', 'settings', Object.keys(value).join(','), `Changed portal settings: ${Object.keys(value).join(', ')}`, { changes: settingsDiff(before, value as Record<string, unknown>), category: 'security' in value || 'settingsAccess' in value ? 'security' : 'settings' })
    return json({ ok: true, settings: await settings(env) })
  }
  if (!can(me, 'settings.manage')) return denied('portal settings')

  if (path === '/api/settings/mail' && req.method === 'GET') return json({ ok: true, connection: await connectionForPage(env), replyDomain: env.REPLY_DOMAIN })
  if (path === '/api/settings/mail' && req.method === 'PUT') {
    const error = await saveConnection(env, (await req.json().catch(() => ({}))) as Record<string, unknown>, me.name).catch((e) => (e instanceof Error ? e.message : String(e)))
    if (error) return fail(error)
    await logActivity(env, me.name, 'updated', 'settings', 'mail', 'Changed the email connection')
    return json({ ok: true, connection: await connectionForPage(env) })
  }
  if (path === '/api/settings/mail' && req.method === 'DELETE') {
    await resetConnection(env)
    return json({ ok: true, connection: await connectionForPage(env) })
  }
  if (path === '/api/settings/inbound' && req.method === 'GET') return json({ ok: true, ...(await inboundStatus(env)) })
  if (path === '/api/settings/system' && req.method === 'GET') return json({ ok: true, ...(await systemInfo(env)) })

  if (path === '/api/settings/test' && req.method === 'POST') {
    if (await overLimit(env, `test-mail:${me.id}`, 5, 600)) return fail('Too many test emails. Try again in a few minutes.', 429)
    const asked = ((await req.json().catch(() => ({}))) as { form?: string }).form
    const apply = asked === 'apply'
    const form = asked === 'cv' || apply ? 'cv' : 'enquiry'
    const s = await settings(env)
    const sample = confirmation(s, {
      ref: form === 'cv' ? 'CV-1000' : 'AVG-1000', form, name: me.name, email: me.email,
      organisation: form === 'cv' ? null : 'Example Organisation', enquiry_type: form === 'cv' ? null : 'Request a consultation',
      details: apply ? { 'Career field': 'Finance & Payroll', 'Applying for': 'Finance Officer' } : form === 'cv' ? { 'Career field': 'Finance & Payroll' } : undefined,
      message: 'This is a test message from the Settings page.',
    })
    const sent = await sendMail(env, { to: me.email, subject: `[Test] ${sample.subject}`, text: sample.text })
    if (sent.status === 'failed') return fail(`The test email could not be sent: ${sent.error}`, 502)
    return json({ ok: true, delivery: sent.status, to: me.email })
  }
  return fail('Not found', 404)
}

// ---------- Bulk actions ----------

/** The same change for many submissions: stage, owner or follow-up date. Each change is logged on each one. */
async function bulkUpdate(env: Env, body: Record<string, unknown>, me: User, ctx: ExecutionContext) {
  const author = me.name
  const refs = (Array.isArray(body.refs) ? body.refs : []).map(String).filter((r) => new RegExp(`^${REF}$`).test(r)).slice(0, 200)
  if (!refs.length) return fail('Choose at least one submission.')
  const change: Record<string, unknown> = {}
  for (const k of ['status', 'stage', 'owner', 'follow_up_on', 'priority']) if (k in body) change[k] = body[k]
  if (!Object.keys(change).length) return fail('Nothing to change.')
  let done = 0
  const one = async (ref: string) => {
    const e = await getEnquiry(env, ref)
    if (!e || !canSee(me, e)) return null
    return updateEnquiry(env, e, change, author, ctx)
  }
  // The first one alone: a change that isn't allowed fails there, before any other is touched.
  // The rest five at a time, so 50 submissions take about 10 rounds of database trips, not 50.
  for (let i = 0; i < refs.length; i += i === 0 ? 1 : 5) {
    const results = await Promise.all(refs.slice(i, i === 0 ? 1 : i + 5).map(one))
    for (const res of results) {
      if (!res) continue
      if (res.ok) done++
      else return res
    }
  }
  if (done) await logActivity(env, author, 'bulk updated', 'submission', null, `Changed ${Object.keys(change).join(', ')} on ${done} submission${done === 1 ? '' : 's'}`)
  return json({ ok: true, updated: done })
}

// ---------- System info and data retention ----------

async function systemInfo(env: Env) {
  const one = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number | string | null }>())?.n ?? 0
  const [submissions, contacts, cvFiles, users, jobs, openJobs, outboxFailed, lastEvent, lastDigest, lastSubmission] = await Promise.all([
    one('SELECT COUNT(*) AS n FROM enquiries'), one('SELECT COUNT(*) AS n FROM contacts'), one('SELECT COUNT(*) AS n FROM enquiries WHERE cv_key IS NOT NULL'),
    one('SELECT COUNT(*) AS n FROM users WHERE active = 1'), one('SELECT COUNT(*) AS n FROM jobs'), one(`SELECT COUNT(*) AS n FROM jobs WHERE status = 'open'`),
    one(`SELECT COUNT(*) AS n FROM outbox WHERE status = 'failed' AND created_at >= datetime('now', '-7 days')`),
    one('SELECT MAX(day) AS n FROM form_events'), one(`SELECT MAX(created_at) AS n FROM outbox WHERE subject LIKE 'Portal:%'`), one('SELECT MAX(created_at) AS n FROM enquiries'),
  ])
  return {
    counts: { submissions, contacts, cvFiles, users, jobs, openJobs, outboxFailed },
    last: { event: lastEvent || null, digest: lastDigest || null, submission: lastSubmission || null },
    config: { siteOrigins: list(env.SITE_ORIGIN), crmUrl: env.CRM_URL, replyDomain: env.REPLY_DOMAIN, settingsKey: !!env.SETTINGS_KEY, turnstile: !!env.TURNSTILE_SECRET },
  }
}

/** Deletes what Settings → Data & privacy says not to keep. Runs with the daily digest. */
async function applyRetention(env: Env) {
  const s = await settings(env)
  const monthsAgo = (m: number) => new Date(Date.now() - m * 30.44 * 86400000).toISOString()
  if (s.cvMonths > 0) {
    const old = await env.DB.prepare('SELECT id, cv_key FROM enquiries WHERE cv_key IS NOT NULL AND created_at < ? LIMIT 200').bind(monthsAgo(s.cvMonths)).all<{ id: number; cv_key: string }>()
    for (const r of old.results) {
      await deleteBlob(env, r.cv_key)
      await env.DB.prepare('UPDATE enquiries SET cv_key = NULL WHERE id = ?').bind(r.id).run()
      await logEvent(env, r.id, `CV file deleted after ${s.cvMonths} months (Settings → Data & privacy)`)
    }
  }
  if (s.retentionMonths > 0) {
    const old = await env.DB.prepare(`SELECT id, cv_key, attachments FROM enquiries WHERE status IN ('won','lost','closed') AND updated_at < ? LIMIT 200`).bind(monthsAgo(s.retentionMonths)).all<{ id: number; cv_key: string | null; attachments: string | null }>()
    for (const r of old.results) {
      await deleteBlob(env, r.cv_key)
      for (const a of attachmentsOf(r as unknown as EnquiryRow)) await deleteBlob(env, a.key)
      await deleteMailData(env, [r.id])
      await env.DB.batch([
        env.DB.prepare('DELETE FROM messages WHERE enquiry_id = ?').bind(r.id),
        env.DB.prepare('DELETE FROM evaluations WHERE enquiry_id = ?').bind(r.id),
        env.DB.prepare('UPDATE tasks SET enquiry_id = NULL WHERE enquiry_id = ?').bind(r.id),
        env.DB.prepare('DELETE FROM enquiries WHERE id = ?').bind(r.id),
      ])
    }
    await env.DB.prepare('DELETE FROM contacts WHERE id NOT IN (SELECT contact_id FROM enquiries)').run()
  }
}
