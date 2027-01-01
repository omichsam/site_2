# Avenyra Portal

The private back office for the website's forms: the Contact form and the Careers CV form. It runs on Cloudflare's free plan.

## What it does

1. **A visitor sends a form.**
   - Contact form: saved with a reference such as `AVG-1042`.
   - CV form: saved with a reference such as `CV-1043`. The CV file (PDF or Word, up to 5 MB) is stored privately in R2, never sent by email.
   - The visitor sees the reference on the page and gets a confirmation email.
   - The team gets an alert email.
2. **The team replies.** There are two ways to do it:
   - **In the dashboard:** open the enquiry, write the reply and press *Send email*.
   - **From your mailbox:** reply to the alert email. The CRM sends your reply on to the visitor from Avenyra Global and saves it in the thread.
3. **The visitor answers.** They reply to any email from us. Their answer lands in the same thread, and the team gets an alert by email.
4. **Follow-up.**
   - Each submission has a stage, an owner, a follow-up date and internal notes. Notes are never emailed.
   - Enquiry stages: New → Contacted → In progress → Won / Lost / Closed.
   - Applications move through the recruitment stages (Settings → Hiring process): Applied → Screening → Shortlisted → Interview → Assessment → Offer → Hired / Not successful / Withdrawn. Lists and reports group them as New, Screening, In progress, Hired, Not successful and Closed.
   - Reply templates, one-click stages and follow-up dates, and Call / WhatsApp / Email buttons.
   - Every morning at 08:00 (Nairobi time), the team gets a digest of enquiries that need a reply or whose follow-up date has arrived.
   - The download button on the dashboard (and Settings → Data and privacy) saves every submission as a CSV file.
5. **Overview.** Who is waiting for a reply, follow-ups due, typical first-reply time, submissions per day, what people ask about, which pages the forms are sent from, and the pipeline for each form.

```
website forms ─► Worker ──► D1 database (submissions, contacts, thread)
                   │ ├──► R2 (CV files)
                   │ ├──► Resend ──► confirmation to visitor, alert to team
                   │ └──► dashboard (crm.avenyraglobal.com)
visitor/team reply ──► reply+<token>@reply.avenyraglobal.com ──► Email Routing ──► Worker
```

## Free-plan limits

| Service | Free allowance | What uses it |
|---|---|---|
| Cloudflare Workers | 100,000 requests a day | form posts, dashboard |
| Cloudflare D1 | 500 MB per database (5 GB per account); 10 GB per database on the paid plan | submissions, threads, and CVs while R2 is off |
| Cloudflare R2 | 10 GB storage (not switched on yet) | CV files, once enabled (about 30,000 CVs) |
| Cloudflare Email Routing | unlimited | replies coming in |
| Resend | 3,000 emails a month, 100 a day | confirmations, replies, alerts |

Each new submission sends two emails (the confirmation and the alert). That allows roughly 50 new submissions a day.

## Run it on your computer

```bash
cd crm
npm install
cp .dev.vars.example .dev.vars   # then choose a SETUP_KEY
npm run db:local                 # creates the local database
npm run dev                      # http://localhost:8787
```

The first time you open it, the portal asks for the setup key and creates your admin account.

- `MAIL_PROVIDER=log` (set in `.dev.vars`) is test mode. Emails are saved in the dashboard and the `outbox` table, but not sent.
- To send the website form to the local CRM, put `VITE_CRM_API=http://localhost:8787` in `../.env.development.local`, then run the site with `npm run dev`.

### Tests

```bash
npm run test:unit   # billing sums and the "check before changes" rules; no server needed
npm test            # also billing, System and sign-in through the API: needs `npm run dev` running
```

The API tests use the local database. They sign in as the first admin and the first active employer manager, then remove the invoices, payments and sessions they made and put back any settings they changed. They only run when the server only logs email (`MAIL_PROVIDER=log`).

## Go live (about an hour, once)

You need a free Cloudflare account, a free Resend account, and control of the avenyraglobal.com domain.

### 1. Put the domain on Cloudflare

1. In Cloudflare, choose **Add a domain** and enter `avenyraglobal.com`.
2. At your domain registrar, change the nameservers to the two that Cloudflare shows.
3. Cloudflare copies your existing DNS records. Check that the website's records and any existing email (MX) records are listed.

### 2. Create the database and deploy

```bash
cd crm
npm install
npx wrangler login
npx wrangler d1 create avenyra-crm        # copy the database_id into wrangler.toml
npm run db:remote
npx wrangler r2 bucket create avenyra-crm-files
npx wrangler secret put SETUP_KEY          # a one-time key for creating the first admin
npx wrangler secret put SETTINGS_KEY       # any long random text; encrypts email keys and passwords saved in Settings
npx wrangler secret put RESEND_API_KEY     # from step 3
# Optional: "Continue with Google / LinkedIn" on the portals (see Portals → Ways to sign in)
# npx wrangler secret put GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET
npm run deploy
```

In the Cloudflare dashboard, open **Workers & Pages** and choose **avenyra-crm**. Under **Settings → Domains & Routes**, add the custom domain `crm.avenyraglobal.com`.

Then open `https://crm.avenyraglobal.com`. The first visit shows **Set up the portal**:
1. Enter the setup key, your name, work email and a password. This creates the first admin account. Setup only works while there are no accounts.
2. Under **Users**, invite the rest of the team. Each person gets an email with a link to choose their own password (valid for 7 days, works once). The link is also shown to you, to share another way if the email doesn't arrive.

## Settings

Open **Settings** in the portal (people with the *Portal settings* permission). Settings are in groups (General, Email, Messages, Workflow, People, Integrations, Data), and each group has sub-tabs, so every screen stays short.

- **General:** the portal's name, the layout for everyone (compact by default; each person can choose their own), and whether menu groups start open.
- **Workflow → Website forms:**
  - switch the Contact form or the CV form off, with a message shown on the website
  - the most submissions per hour from one connection
  - the largest CV file allowed
  - extra website addresses (such as a staging site) that may send forms
- **People → User defaults:**
  - the role chosen first when inviting someone
  - a note added to invitation emails
  - whether people can change their own details
  - who appears in Owner lists
- **Integrations** (people with the *API keys and webhooks* permission):
  - **API keys** for other systems to use `/api/v1`. Each key has:
    - scopes: read submissions, change submissions, read contacts, jobs or activity
    - an end date
    - optional allowed IP addresses
    - its last use
  - The key is shown once. Revoking a key stops it straight away.
  - **Webhooks:** a signed POST to another system when a submission arrives, changes stage, gets an owner or is replied to. Each webhook has Test, a list of recent deliveries, a new signing secret, and on/off. It switches itself off after too many failures in a row.
  - **API settings:** API on/off, requests per minute per key, the longest a key can last, and the number of webhook failures before switching off.
  - **Reference:** the endpoints, examples, and how to check webhook signatures.

The rest of the Settings tabs: Changes apply straight away, with no redeploy:

- **Email → Sending:** choose how emails go out. The key or password is stored encrypted with `SETTINGS_KEY`, is never shown again, and overrides `MAIL_PROVIDER` in `wrangler.toml`. *Send test email* checks it straight away. The options:
  - **Your mailbox (SMTP)**, for example a cPanel mailbox at Host Pinnacle: server `mail.avenyraglobal.com`, port 465 (SSL), the full email address as the username, and the mailbox password. Cloudflare blocks port 25; 465 and 587 work.
  - **Resend**
  - **Brevo**
  - **Test mode**
- **Email → Receiving:** checks the reply domain's mail (MX) records, shows when the last reply arrived, and explains how to turn on Cloudflare Email Routing if it isn't set up. You can also choose where mail to an unknown reply address is forwarded.
- **Security:** how long a sign-in lasts, sign-out when idle, devices per person, the shortest password and whether it needs a number or symbol, failed sign-ins before a pause, how long invitation and reset links work, which email domains can be invited, and switching off accounts not used for a while (never admins).
- **Connection:** the address to set as `CRM_API` when building the site, the allowed website addresses, and when the last submission and funnel count arrived.
- **Data & privacy:** optionally delete finished submissions, or CV files, after a number of months. This runs every morning and can't be undone.
- **System:** counts, failed emails in the last 7 days, and whether `SETTINGS_KEY` is set.

- **Sending:** the sender name and address visitors see. The address must be on the domain verified with Resend (the domain of `MAIL_FROM`). Use *Test contact confirmation* or *Test CV confirmation* to email yourself a sample.
- **Alerts and follow-up:**
  - who gets team alerts and the daily digest
  - optional separate lists for Contact form and CV alerts
  - turning the digest on or off
  - the reply-time target shown on the Overview
  - the reply time promised to senders
- **Confirmation emails:** the subject and message sent to people who fill in each form, with a live preview, and the signature added to confirmations and replies.
- **Reply templates:** add, rename, reorder or remove the templates the team picks from when replying.

These fields are filled in automatically: `{first_name}`, `{name}`, `{ref}`, `{reply_time}`, `{company}` (the sender name) and `{my_name}` (the person replying). The values in `wrangler.toml` (`MAIL_FROM`, `TEAM_EMAIL`) are only the starting defaults. API keys stay as Wrangler secrets and are never shown in the portal.

## Inbox

The list of submissions is on the left and the open submission on the right.

- **Layout:**
  - The list takes 38% of the width by default. Drag the divider, or focus it and use the arrow keys, to change it; double-click resets it. Each device remembers its own width.
  - The list and the submission scroll separately.
  - On tablets and phones you see one pane at a time, with *List* to go back.
- **Summary and types:**
  - The tiles show *Open*, *Need a reply*, *Follow-ups* and *Unassigned*. Each one opens that list.
  - Under the tiles: the total, *Mine*, how many are past the reply-time target, and how many are urgent.
  - *All types / Enquiries / Applications* switches between the two forms.
- **The list:**
  - Each row shows the name, organisation, subject or vacancy, last activity, date received, owner and status.
  - Flags show *Needs reply*, *Overdue* (past the reply target), *Urgent* or *High* priority, and follow-ups due or late.
  - The filter button adds status, owner, priority, enquiry type or career field, vacancy, stage, received dates and sort order.
  - *Save this view* keeps the current filters under a name, for you only.
  - Keyboard: J and K move through the list, X selects, R replies, Esc closes.
  - Bulk actions: assign, move, set priority, follow up.
- **One submission:**
  - who they are, their status and the next actions
  - *Their enquiry* or *Their application*: the message and every form answer
  - the conversation, filterable by emails or internal notes
  - the reply box, with quick replies and templates
  - *Assignment and follow-up*: owner, priority (normal, high, urgent), follow-up date and reminders
  - *Related*: earlier submissions from the same person, possible duplicates (same name or phone number) and others at the same organisation
- **Applications** also show an *Application* card with:
  - the vacancy, stage, recruiter, experience, education, skills and CV
  - shortcuts to *Screen*, *Shortlist*, *Schedule interview*, *Select for offer* and *Not successful*
- **Automation:**
  - *Settings → Workflow → Follow-ups & alerts* can set a follow-up date automatically some days after a reply.
  - It can also tell owners every morning, under the bell, about submissions past the reply target and follow-ups that are due. Unassigned ones go to everyone who can assign them.
  - Quick replies are edited under *Messages → Reply templates*.
  - Acknowledgement emails (*Messages → Confirmations*) and automatic assignment (*Workflow → Assignment*) work as before.

## Email workspace

The Inbox also works like an email program. Every conversation is still one submission (enquiry or application), so website forms, emails and replies about the same person stay in one place.

- **Two ways to organise the same conversations.** The menu under *Inbox* has three parts:
  - **Mail:** Inbox, Starred, Snoozed, Sent, Drafts, Scheduled, Archive, Spam and Trash. These are email folders; they never change a submission's status or recruitment stage.
  - **Avenyra workflow:** Needs a reply, Follow-ups due, Assigned to me, Contact enquiries and Job applications. These show everything except Spam and Trash, wherever it is filed.
  - **Labels:** Finance, Partnerships, Recruitment and Urgent to start with. *Manage labels* adds, renames, recolours or removes them (removing needs *Portal settings*). A conversation can have several labels.
- **Folders and actions:**
  - Archive takes a conversation out of the Inbox; a new email from that person brings it back.
  - Snooze hides it until a chosen time, then it returns unread and its owner is told under the bell.
  - Spam and Trash are left out of the Overview figures. *Delete for good* only works in Trash and needs *Portal settings*; it removes the messages, files and notes.
  - Star (S), archive (E), read/unread, label, snooze, spam and trash work on one conversation (the buttons above it) or on many (select rows, then the bar at the top of the list).
- **Writing:**
  - *Compose* writes a new email. If the address belongs to someone already in the portal, it goes into their conversation instead of starting a new one.
  - Each email in a conversation has Reply, Reply all and Forward. Forwarding includes the original and its attachments (and the CV for an application), and you can choose not to.
  - To, Cc and Bcc (up to 30 addresses), bold, italic, underline, lists, quotes and links, templates and quick replies, *Important*, and full screen.
  - Attachments: PDF, Word, Excel, PowerPoint, text, CSV and images. Up to 10 files and 25 MB an email; the largest single file is set in Settings. Files are checked by their content, not just their name.
  - Drafts save themselves as you type and appear under *Drafts*.
  - *Send later* schedules an email; *Scheduled* lists them, with *Cancel*.
  - After *Send*, an *Undo* button shows for a few seconds (set in Settings, 0 to 30).
  - Your signature (name, position, phone, website and the logo) is under *Edit* next to *Signature* in the composer. Empty fields use your profile.
- **Reading a conversation:**
  - Emails show as cards; the newest are open, *Expand all* opens the rest. Each card shows From, To, Cc, Bcc, Subject, Date, whether it was sent, failed or is in test mode, and its attachments, with a preview for images and PDFs.
  - *Find in conversation* highlights matching words. The ⋯ menu has *Print* and *Download* (the conversation as a web page, with or without internal notes) and *Download all attachments* (a zip).
  - The *Attachments* card on the right lists every file in the conversation, including the CV.
  - Opening a conversation marks it read.
- **Search:** the filter button has *Advanced search*: sender (From), recipient (To), subject, label, received dates and *Has attachments*. The main search box also looks inside email text.
- **Settings → Workflow → Follow-ups & alerts → Writing emails:** the time to undo sending, the largest attachment, and *Show when emails are opened*. Open tracking adds an invisible image to emails written in the portal; it is off by default, some mail programs block it, so treat it as a guide. Mention it in your privacy notice if you switch it on.
- **Behind the scenes:**
  - Scheduled emails and snoozes are handled by a Cron Trigger every minute (`wrangler.toml`), and also checked whenever someone has the Inbox open.
  - Attachments are kept in R2 if the `FILES` bucket is bound, otherwise in the database (then the largest file is 5 MB). Incoming email attachments are saved the same way.
  - Data retention and *Erase candidate* also delete email drafts and files.

### Connecting personal mailboxes (not built yet)

The portal sends from the company address and receives replies through Cloudflare Email Routing. Reading and sending from each person's own Gmail, Google Workspace or Microsoft 365 mailbox is the next step. It needs:

- **Google:** an OAuth app in Google Cloud Console with the Gmail API, the `gmail.modify` and `gmail.send` scopes, and Google's verification (required for these scopes outside your own Workspace).
- **Microsoft 365:** an app registration in Microsoft Entra ID with the `Mail.ReadWrite`, `Mail.Send` and `offline_access` permissions, and admin consent for the organisation.
- **Other providers (Yahoo, cPanel and so on):** IMAP and SMTP with an app password made for the portal, stored encrypted with `SETTINGS_KEY`.

Each person signs in with their provider and the portal keeps only the access token it is given (encrypted), never their normal password, and they can disconnect at any time. Once you have the Google and Microsoft app registrations (client ID and secret), the connection can be added.

## Website (content management)

Under **Website → Content**, the team edits everything on the website. Nothing changes on the live site until someone publishes.

- **Site settings:**
  - identity: name, tagline, logo words, theme colour
  - contact details, with an optional WhatsApp button and office hours
  - social links
  - an announcement bar above the header
  - the main menu, the footer, and the band above the footer
  - search engines: titles, verification codes, and an indexing switch for test copies of the site
  - visit statistics (the GoatCounter code)
  - switches to turn whole sections (Industries, Careers, Insights, What's New) on or off
  - the choices and messages in the Contact and CV forms
- **Company, Search & sharing, and Page text:** every headline, paragraph, button, label and photo on each page, plus the title and description that search engines show.
- **Collections:** Insights articles (with **bold**, links, headings and lists), insight categories, service pillars, starting points, services and industries. Items can be added, hidden, reordered and duplicated.
- **Custom pages:** new pages at their own address (for example `/team` or `/faq`), built from sections:
  - text
  - photo and text
  - cards
  - a checklist
  - steps
  - questions and answers
  - a call to action
  - a quote
  - numbers
  - a photo gallery
  - a video
  - an embed

  Pages can be added to the menu or the footer.
- **Extra sections:** add any of those sections to an existing page, at its top or bottom.
- **Images:** upload photos (they are made smaller in the browser first), describe them for screen readers, and pick from the website's own photos. Images are stored in R2 when it is bound, otherwise in the database (up to 1.5 MB each).

**Content view and developer view.** Only people with the **Website developer** permission (Users → Roles; admins have it) change links, web addresses, layout choices, the site settings and the list of sections and items, and bring back old versions. Everyone else who can edit the website works in **content view**:

- they change the words and the photos, nothing else; links inside text keep their address (the words in the square brackets can change);
- each text field has a word limit, set from its current wording with some room to spare, between a floor and a ceiling for its kind (a title 8 to 18 words, a button 4 to 8, a paragraph 40 to 220, an article 300 to 3,000). The box counts as they type, and saving is refused while a field is over;
- photos come from the uploaded or the website's own photos, not from outside links.

The server checks the same rules on every save (`src/content-rules.ts`), whatever the browser sends. Developers can switch to content view to see what editors see.

**Upload rules** (Website → Images, set by website developers): photos must be JPEG, PNG or WebP (read from the file itself, not its name; GIF and AVIF are no longer accepted, those already uploaded still show). Who may upload (everyone with *Manage images*, or developers only), the largest file (default 1,500 KB), the narrowest photo (default 600 pixels) and whether every photo needs a description. Developers are held only to the file type and the storage limit. The photo's width and height are read from the file on the server.

How a change goes live:

1. **Save draft.** It is kept in the portal only. Every save is in **History**, and any version can be restored.
2. **Publish:** from the page you are editing, or **Publish all** on Website → Content. Admins can publish by default; Website → Publishing can allow everyone.
3. The portal asks GitHub to run the **Deploy** workflow. The build downloads the published content from `GET /api/site/content` and the images from `/media/…`, then uploads the site. The change is usually live in 2 to 4 minutes. **Website → Publishing** shows the runs.

**Reset to built-in** returns a part of the site to the text in the code (`src/content/*.ts`).

To connect publishing (admins, once):

1. Create a fine-grained GitHub token for the website repository, with **Actions: Read and write** only.
2. Under **Website → Publishing**, enter the repository (`owner/name`), the workflow (`deploy.yml`), the branch, the website address and the token. The token is stored encrypted with `SETTINGS_KEY`.
3. In GitHub, set the repository variable `CRM_API` (or `CMS_API`) to the portal's address, so the build can download the content.

Without a token, Publish still saves the content as live; it reaches the website at the next deploy.

For developers: the portal's editors start from `crm/src/site-defaults.json`. Rebuild it with `npm run cms:defaults` (in the site folder) after changing `src/content/*.ts`. The Deploy workflow does this before each portal deploy. Locally, `npm run content` downloads the published content from the local portal, and `npm run dev` does it on start.

## Recruitment

- **Creating a vacancy** takes five steps. You can move between them at any time:
  1. Job information
  2. Job description
  3. Application questions
  4. Review & preview
  5. Publish
- **Saving:** a new vacancy saves itself as a draft as soon as it has a title. Changes to a published vacancy wait for *Save changes*.
- **Writing assistant:**
  - It suggests the career field, department and skills from the job title.
  - It drafts the summary, responsibilities, qualifications, experience, skills and competencies.
  - It proposes application questions for the vacancy.
  - Nothing is used or published until someone chooses it.
  - With an AI service connected (see [AI services](#ai-services)), it writes the suggestions for each vacancy. Only the job details are sent for this, never applicants' details.
  - Without one, it uses a built-in library of common roles in Kenya.
- **Application form:**
  - Core questions are asked on every application.
  - Optional standard questions come from Settings, and each vacancy can add its own questions.
  - Question types: short and long text, single and multiple choice, dropdown, yes/no, number, date, file upload and a 1–5 scale.
  - A follow-up question can be asked only for one answer, for example "How many people did you supervise?" only after "Yes".
- **Frozen forms:** when a vacancy is published, its form is saved as a version. Changing the company form later doesn't change what that vacancy's applicants see, and each application records the version it answered.
- **Templates:** you can save a whole vacancy, or just its questions, as a template.
- **Pipeline:**
  - Drag candidates between stages.
  - Each person can fill in a scorecard (1–5 on each assessment criterion, plus a recommendation).
  - *Compare candidates* shows the averages side by side.
  - Scores support the decision; nobody is rejected automatically.
- **Documents:** file questions (certificates, licences) need R2 file storage, like CVs.

### Posting a job

*+ Post a job* (on Vacancies, the Recruitment overview and the **+** menu) offers four ways in:

- **Quick post:** one page with the essentials, then *Publish now*, or *Send for approval* for people who can't publish. *✨ Write it for me* fills in the empty boxes. *More options* opens the full builder.
- **Guided builder:** the five steps above.
- **Import a job description:**
  - Accepts a Word document (.docx), a text file or pasted text. The fields are read from the advert's headings ("Key responsibilities", "Requirements"…) and lines such as "Location: Nairobi".
  - With an AI service connected, it reads the advert instead, and PDFs work too.
  - The result opens in Quick post or the full builder for checking. Nothing is published by itself.
- **Import several jobs:**
  - Accepts an Excel (.xlsx) or CSV file with one vacancy per row and at most 100 rows. *Download the template* shows the columns.
  - Column names are matched automatically, and you can change the matches. Each row is checked before anything is saved.
  - Rows are saved as drafts. You can choose to publish (or send for approval) the complete ones; complete means they have a summary and a description.

The Vacancies list has a search box and a department filter.

### The whole lifecycle

The Recruitment menu has four items: *Pipeline* (the recruitment overview, with *Screening*, *Interviews* and *Offers* folded under it as the steps of one pipeline), *Vacancies*, *Candidates* and *Talent pool*. Someone who can't see the overview but may use a step gets that step as an item of its own. Recruitment reports are a tab of *Reports & analytics*. The overview's *Where everyone is now* counts applications by their current stage, and each line opens the applications list filtered to that stage.

1. **Planning and approval:**
   - Each vacancy has a reference number (VAC-year-number).
   - It records who requested it and why, the budget, and the approver.
   - The vacancy moves Draft → Pending approval → Approved → Published → Closed. Approving needs the *Approve vacancies and hiring decisions* permission, and the chosen approver is notified.
   - Once approved, the recruitment team can publish it.
2. **The vacancy itself:**
   - Salary range, currency and benefits. The range shows on the website only if you choose.
   - Education, experience, skills and certifications.
   - Hiring manager and recruitment officer.
   - Opening, closing and interview dates.
   - Screening criteria and the documents applicants must provide.
3. **Applications:**
   - Website applications are recorded as *Company website*.
   - The team can add others with their source (referral, LinkedIn, walk-in…). Adding the same person twice to one vacancy is refused.
   - A candidate is one person, with every application linked to their profile. The profile flags possible duplicates (same name or phone) and offers to merge them.
4. **Screening:**
   - Each criterion is either *meets / does not meet* or rated 1–5.
   - Applications can be assigned to screening officers.
   - Rejecting needs a reason. The score never rejects anyone by itself.
   - Results export to CSV.
5. **Shortlisting:** *Compare* puts shortlisted candidates side by side, with their must-haves, screening scores and interview scores.
6. **Interviews and assessments:**
   - Rounds are set in Settings (initial screening, technical, panel, final, assessment).
   - Each interview has a format (in person, video or phone), a place or link, a panel and questions.
   - Each interviewer fills in their own scorecard and can't see the others' until they have submitted it. People who approve hiring can see them all.
   - The *Calendar* view shows interviews, closing dates and start dates.
7. **Selection and approval:** the preferred candidate is put forward with a written recommendation. If *offer approval* is on, someone with the approval permission must approve it.
8. **Offer and onboarding:**
   - The offer letter is built from the template in Settings and can be printed or emailed.
   - Offers move through Pending selection → Awaiting approval → Offer prepared → Offer sent → Accepted / Declined / Withdrawn.
   - Accepting marks the candidate hired and starts the onboarding checklist.
   - Salaries are visible only with the *Offers and salaries* permission.
9. **Closure:**
   - *Close the vacancy* records the outcome (filled, partly filled, not filled, cancelled).
   - It can send the "not successful" email to everyone still open, at most 100 per click (click again for more). Nobody is told twice.

Each application also has **document verification** and **reference checks**. Every step is written to the vacancy's **History** and the activity log.

### Applicant tracking: the candidate's side, privacy and insight

Most of these are set in **Settings → Emails & templates** (Stage emails) and **Candidates & privacy**.

- **The applicant's page (`/my-application`):**
  - Every application gets a private link, sent in the confirmation email and in stage emails. *Applicant link* on the application copies it.
  - On that page the applicant can:
    - see where their application is
    - send missing documents
    - choose an interview time
    - accept or decline an offer
    - withdraw
    - keep their details for future vacancies
    - ask for their data to be deleted
  - "Not successful" is shown only after the regret email has been sent. Anyone with the link can see the application, so it is in the part of the address that is never sent to servers or other sites.
  - Withdrawing, answering an offer and asking for the data to be deleted first need a 6-digit code emailed to the applicant (it works for 15 minutes), since anyone with the link can open the page.
- **Stage emails:** moving an application to a stage that has an email (by default *Shortlisted* and *Not successful*) shows the email first. You can change it, send it, or move without emailing. This works the same from the application, the pipeline and the bulk *Move…* menu. A stage email can have other versions (*+ Another version of this email*); if it does, the move shows *Which email* to choose from.
- **Knock-out questions:** a question with a preferred answer can be marked *Knock-out*. A wrong answer is flagged *Did not meet* on the application and has its own filter in Screening. It never rejects anyone automatically.
- **Reading CVs:** *Read CV* on a candidate fills in empty profile fields from their latest CV and makes its text searchable in Candidates. It can also run on each new application ("automatically").
  - Word files are read without AI.
  - PDFs need an AI service that may read candidates' CVs (Settings → AI services).
  - It needs CV file storage (R2).
- **Blind screening:** when it is on, the Screening page hides names, contact details and personal answers until an application has been screened. The CSV export and the application itself still show them, and the CV may contain personal details.
- **Interview self-booking:** *Interviews → Offer interview times* adds a set of times and invites candidates.
  - Each candidate picks one time on their page. A booked time becomes an interview with its panel, the panel is notified, and the candidate gets a confirmation.
  - Candidates can cancel up to 24 hours before.
  - *Times offered* shows who booked what and who hasn't chosen yet.
- **Sharing and sources:**
  - *Share* on a published vacancy gives links for LinkedIn, Facebook, X, WhatsApp, email and any job board. Each link records its source, so *Recruitment reports → Source* shows which channels bring applicants.
  - Job boards that read feeds can use `/api/jobs.rss`.
- **Time in each stage:** Recruitment reports show how long applications stay in each stage and how many leave from each stage. Stage times are recorded from when this feature went live.
- **Consent and retention:**
  - Applicants can tick *keep my details for future vacancies* on the form or on their page.
  - Candidates with no open application are deleted automatically after the set months (default 12), or 24 for the talent pool. Talent-pool candidates get a reminder email first, 30 days before.
  - Hired people are never deleted automatically.
- **Data requests** (Candidates → *Data requests*; needs the *Candidate data requests* permission): lists who asked to be deleted and who will be deleted in the next 30 days. On a candidate, *Their data* downloads everything held about them, or deletes it after you type their name.
  - Deleting removes their applications, CV and document files, emails, notes, scores, interviews, offers and profile. If they also used the contact form, those enquiries and their contact record are kept.
  - Activity-log entries are append-only, so older entries that mention the person keep their name. The deletion itself is logged without the name.

## AI services

Settings → AI services connects the portal to **Claude** (Anthropic), **OpenAI** and **Gemini** (Google). None is needed: without one, the portal uses its built-in role library and advert reader.

- **Connect:** paste a key from the company's own site and press *Test*. Keys are stored encrypted with `SETTINGS_KEY` and never shown again. A Claude key can also be set as the `ANTHROPIC_API_KEY` secret.
- **Which AI does what:** writing vacancies, reading job adverts, reading CVs and drafting replies each have their own choice. The *backup* is tried when the first one fails, then the built-in tools.
- **Draft replies to candidates** is off until someone chooses a service for it.
  - *Draft with AI* then shows in the email box of a job application, and for employers in a candidate's Messages (their plan must include messages; switch it off for all or one company under *AI for employers*).
  - The person says what the reply should do, picks a tone, checks the draft and sends it. Nothing is sent or saved by the draft itself.
  - Sent to the service: the emails, the candidate's first name, the published advert and a booked interview. For an employer, only their own conversation. Never notes, scores, the stage, a salary range that isn't shown, or the candidate's address. What a candidate wrote in an email is sent as they wrote it.
  - The AI is told not to guess facts (it leaves a [gap]) and not to hint at the outcome. The portal asks before an email with a gap is sent. The wording is in `src/reply-rules.ts`.
- **Follow-up agent** (*AI approvals* in the menu, `#/approvals`): off until someone who manages the settings switches it on. It uses the service for *Draft replies to candidates*.
  - From its starting hour (Nairobi time, weekdays unless weekends are on), the minute job looks at two emails at a time: applicants whose email has had no answer for the chosen time, oldest first, up to the daily limit. Emails older than 30 days are left alone.
  - Left out: an application with no email after it, finished, snoozed or filed applications, conversations the employer is having from their own portal, and ones a colleague is already writing to.
  - For each, AI drafts a reply, says that a person should answer (complaints, pay, feedback, sensitive details), or that no answer is needed. Nothing is sent until someone presses *Approve and send*; it then goes out as their own email, with a line in the conversation's log.
  - A draft leaves the list when the candidate writes again or someone answers. If the AI service fails (key, credit, daily limit), the agent stops for the day and people who manage the settings get a notification.
  - Code: `src/followup.ts`, its rules and instructions in `src/followup-rules.ts`, table `agent_drafts` (the text is emptied once decided).
- **Candidates' CVs and emails** go only to services with *May read candidates' CVs and emails* on. Claude has it from the start, OpenAI and Gemini do not. On Gemini's free tier, people at Google may read what is sent: use a key from a project with billing on. Name the services you use in the privacy notice.
- **Limits and cost:** a daily limit for the whole portal, and the use of the last 30 days with its approximate cost from list prices (`INFO` in `src/ai-rules.ts`; update them there). Set a spending limit with each company too.
- **What is kept:** which service did what, for whom, and how it went (`ai_usage`, 13 months). Never what was sent or answered. OpenAI is told not to store requests.
- **Tests:** `tests/ai.test.mjs` answers for all three services itself. Add `AI_TEST_URL=http://127.0.0.1:8799` to `.dev.vars` to run it. Never set that on the live portal.

## Portals: applicant accounts and the client portal

Two extra sign-in pages are served by the portal. The website home page links to both, plus the staff sign-in, in a "Your portal with Avenyra" section.

**One portal at one address.** The team, employers and job seekers all use the same app at `/`. `public/boot.js` checks who is signed in and opens their side. The old addresses `/client` and `/account` still work, for example in emails, and go straight to the right side. Which side opens:
1. the one asked for: `/?as=team`, `/?as=client`, `/?as=applicant`, or the old address someone came in on;
2. otherwise the side last used in this browser tab, if still signed in;
3. otherwise whichever side is signed in, the team first;
4. with nobody signed in, the sign-in for the side last used, or the team's.

Signed out, `/` shows one sign-in form for everyone: email or username, and password. `POST /api/login/which` checks the password against the team, employer and job seeker accounts, and answers which sides it opens (the same answer for a wrong password as for no account). With more than one, a *Continue as* popup asks which ([side-pick.js](public/side-pick.js)); the page then signs in through that side's own sign-in (`/api/login` or `/api/p/password`), so its lock-outs and records apply. To create an account, or sign in with an emailed link, Google or LinkedIn, employers and job seekers use their own sign-in card (`/?as=client`, `/?as=applicant`), linked from the form.

**What admins control** (Admin → *Portals*, admins only):
- **Accounts:** every job seeker and employer account in one list, with search and filters (active, signed in this month, waiting for approval, paused). From each row:
  - *Open as them*
  - *Send sign-in link*: emails the person a one-time code and link.
  - *Pause* / *Reactivate*: pausing signs them out straight away.
  - *Delete*: the sign-in goes. A job seeker's applications stay with the team, and an employer's company and vacancies stay.
- **Open as them:** opens the person's portal in your tab, so you see exactly what they see and can act for them.
  - It lasts 2 hours, or until *Back to the team portal*.
  - A banner says whose portal it is.
  - Before it opens you choose a reason (they asked for help, checking a problem they reported, setting up their account, checking what they see, or something else in your own words). The server refuses without one.
  - Opening it is logged under Security with that reason, and everything done while it is open is logged as "… by *your name* (team)".
  - You can't change their password, close their account or switch their profile.
  - It's also on the company page: *Open their portal* opens it as one of the company's managers, and each person in *Who has access* has *Open as them*.
- **Settings → Portals** (also *Portals → Portal settings* in the menu): the settings employers and job seekers have under Settings in their own portal, managed for any of them from one place.
  - *Employer control centre:* pick a company and see the same menu its people have under Settings. *Overview* shows its plan, what isn't in its menu, and which rules are only for this company. Company details, the hiring inbox, reports, each person's email choices, sign-in links, pausing and portal pages are all here, with who last changed them.
    - Each rule shows the standard, this company's own value if it has one, and who set it and when. Changing a rule here is for this company only; *Use the standard* takes it back.
    - *Notifications* also lists when each person's alert emails arrive, whether that is their own choice, and how many alerts are waiting.
    - A rule marked *Not working yet* is saved, but nothing in the portal acts on it (phone alerts, the AI assistant's limits).
  - *Job seekers:* find someone and change their job alerts.
  - *Standard for all employers:* messages to candidates, WhatsApp/SMS alerts, the daily summary, quiet hours and previews. AI has its own page (Settings → AI services → For employers), and the WhatsApp / SMS connection is under Email & phone. A company with its own value for a rule keeps it when the standard changes; the page names those companies.
  - What is switched off for an employer isn't in their Settings menu at all.
  - For developers: every rule is listed once in `src/employer-rules.ts` (`RULES`). When a feature starts working, set its `works` to true there, and remove `notYet()` from the standard's page in `public/app.js`.
  - *Portal pages:* the same editor as below.
  - Passwords, photos and display choices stay with each person; use *Open as them* to help with those. Every change is logged with your name.
- **Portal pages:** choose which pages employers and job seekers see in their menu, and rename them.
  - Pages people need to find their way or look after their account are always shown: Overview, Settings, My applications, and Privacy & account.
  - A page that is switched off leads back to the overview. Its features still follow the company's plan.
  - To give one company its own pages, open the company and go to *Client portal → Pages in their portal*.
  - This changes the menu only. The pages' own headings and the server's checks stay as they are.

| Way in | Job seekers | Employers |
|---|---|---|
| **Email or username + password**: the default. They choose both under *Create account*, and an emailed link confirms the address before the account exists. | yes | yes |
| **Email me a sign-in link** (a one-click link and a 6-digit code). This is also the way back in after a forgotten password. | yes | yes |
| **Continue with Google** / **Continue with LinkedIn** | yes | yes |

- Any first sign-in creates the account. The username and password can be changed later under *Profile & CV* (job seekers) or *Account* (employers).
- **Employers sign up themselves.** Their account starts *pending*. They send their company details (name, phone, website, size, hiring needs) and see "we're checking your details", but nothing else. Staff approve them under **Companies → Employer sign-ups**: link them to an existing company or create a new one, or decline. Either way the employer gets an email. Inviting someone from a company page still works, and it also approves a pending sign-up from that address.
- **While they wait,** a new employer can write their first vacancy on the same screen. It is kept with the sign-up (Companies → Employer sign-ups shows its title) and goes to Recruitment → Vacancies for review the moment they are approved. Their approval email says so.
- Google and LinkedIn accept only an email address the provider has verified. Their buttons appear only once the keys are set (see below).
- **Applying needs no account.** Every *Apply* button on the website opens the Careers page's application form for that job (`/careers?job=<role>`), which asks the job's own questions. After sending, the form offers to create an account with the name and email filled in (`/account#signup=applicant&email=…&name=…`); applications from that address then show in it. People who already have an account can use *Have an account? Apply with your saved profile* (`/account#apply=<role>`), and that target is kept through every way of signing in. If the CV form is hidden on the website, *Apply* opens the account instead.

**Job seeker and employer on one sign-in** (off by default). An admin allows it under **Settings → Demo accounts and portal access**. Then one email address can hold both profiles:
- After signing in, someone with both sees **Choose a profile**.
- At the top of either portal, a button switches to the other profile, or adds it: *Also hiring? Add an employer profile* / *Add a job seeker profile*. A new profile gets the same username and password.
- The address is already proven by the current session, so switching needs no second sign-in. A new employer profile still waits for approval under Companies.
- Turned off, each profile signs in on its own as before.

**Demo accounts (for testing on the live site).** Under **Settings → Demo accounts** (admins only) there is one job seeker (`demo.applicant`) and one employer (`demo.employer`). They are **off** until an admin switches them on. Switching one on creates a fresh password, which is shown once; *New password* replaces it, and *Switch off* ends any session. A demo account can't change anything: every save, upload, application, feedback or request is refused before it runs, no email is sent, and nothing is written to the activity log. The employer sees a made-up company with made-up candidates, never a real client's. The job seeker sees sample applications next to the real open vacancies.

**Setting up Google** (free):
1. In [Google Cloud console](https://console.cloud.google.com/) go to *APIs & Services*, then *OAuth consent screen*. Choose *External*, and set the app name, logo and the support email.
2. Go to *Credentials*, then *Create credentials*, then *OAuth client ID*. Choose *Web application*.
   - Authorised redirect URI: `https://<CRM_URL host>/api/p/oauth/google/callback`. Use the same host as `CRM_URL` in `wrangler.toml`.
3. Run `npx wrangler secret put GOOGLE_CLIENT_ID`, then `npx wrangler secret put GOOGLE_CLIENT_SECRET`.
4. Publish the consent screen. While it is in *Testing*, only the test users you add can sign in.

**Setting up LinkedIn** (free):
1. Create an app at [LinkedIn Developers](https://www.linkedin.com/developers/apps). It needs a LinkedIn company page to link to.
2. Under *Products*, add **Sign In with LinkedIn using OpenID Connect**.
3. Under *Auth*, add the redirect URL `https://<CRM_URL host>/api/p/oauth/linkedin/callback`.
4. Run `npx wrangler secret put LINKEDIN_CLIENT_ID`, then `npx wrangler secret put LINKEDIN_CLIENT_SECRET`.

To try either one locally, put the same four names in `.dev.vars` and add `http://localhost:8787/api/p/oauth/<google|linkedin>/callback` as an extra redirect URI.

- **Applicant accounts** (`/account`): anyone can open one with their email address. Any applications sent from that address appear in it. In the account they can:
  - follow all their applications and finish anything asked of them (documents, interview slots, offers)
  - keep a profile and a saved CV, then apply for open vacancies in a few clicks (the saved CV is copied into the application, and the source shows as *Applicant account*)
  - set job alerts (emailed each morning with new vacancies that match)
  - join or leave the talent pool, ask to be deleted, or close the account
  - The private link on each application still works, and its page links back to the account.
- **Client portal** (`/client`): for people at a client company, by invitation only. A code is sent only to an active invited address; anyone else sees the same message but gets no email. They see:
  - their company's vacancies, with counts only (applications, in progress, shared, hired)
  - the candidates you share: name, stage, location, experience, education, skills and summary. Never contact details, notes or scores. The CV is shown only if you share it.
  - They can give feedback on a candidate (*Interview*, *Maybe*, *Not for us*, plus a note). The feedback is logged on the application and notifies the owner, the recruiter and the hiring manager.
  - They can ask for a new vacancy, which arrives as a draft vacancy marked as requested by the client.
- **What the team does:**
  1. On a vacancy, choose the client in the Publish step under *Client company*.
  2. On the company page, use *Client portal* to invite people, pause them or remove them. This needs the *Manage vacancies* permission.
  3. On an application for that vacancy, use *Share with client* or *Share with the CV*. Sharing the CV also needs the *Download CVs* permission. *Stop sharing* hides the application again.
- **Sessions:** applicants stay signed in for 30 days and clients for 7, on at most 5 devices. *Sign out* ends the session. Every sign-in method is rate-limited per address and per IP, and each sign-in is logged in the activity with its method.
- **File storage without R2:** CVs and documents go to R2 when the `FILES` bucket is bound. Without it, they are kept in the database in 1 MB parts, up to 5 MB a file. CV uploads therefore work on the free plan without R2. Files already stored stay where they are if you add R2 later.
- **Messages:** applicants answer by email. Replies go to the Inbox, and for employers on a plan with messaging, the candidate panel in their portal shows the conversation: what the company sent from the portal and the candidate's replies since then. Applicants can't yet write from their account. (Employers on a plan with *Interviews* can propose interview times, and the candidate books one from their account: see the employer portal below.)
- **Website copy:** the home page section's text comes from `home.portals` in `src/content/copy.ts`. Those fields may not show in the Website (CMS) editor until they are added there.

### The employer portal (/client)

Approved employers get a recruiting workspace (`src/employer.ts`, `public/client.js`):
dashboard, vacancies (posted ones wait as *Waiting for approval* in Recruitment → Vacancies,
where the team approves and publishes them as usual), a candidate pipeline board, notes and star ratings, proposing interview times (the candidate books one from
their applicant account), messaging candidates (sent from the agency's address), reports,
CSV export and team members (managers change things, viewers only look).

**One stage for everyone:** the board's columns (New, Shortlisted, Interview, Offer, Hired,
Not successful) are a view of the team's recruitment stages (Settings → Hiring process), not a
second pipeline. Moving a card changes the real stage, recorded in the stage history as moved
by that employer person. A card dropped back into the column it is already in changes nothing,
so a more precise team stage (say Assessment under Interview) is kept. A move the team's
stages can't express is refused. The old `enquiries.client_stage` columns are
no longer read or written (moves made before this change are not copied over).

**What they see** (company page → Client portal): only the candidates the team shares
(default), or every applicant with contact details and CVs.

**When alert emails arrive** (their Settings → Notifications): each person gets their alerts as
they happen, or in one daily or weekly summary (weekly goes out on Mondays), and can set quiet
hours. Alerts that wait are kept in `employer_mail_queue`, and the every-minute job sends them
(`sendHeld` in `src/employer-mail.ts`; the time rules are in `src/mail-timing.ts`).
- The time is worked out from the person's settings as they are now, so a change applies to alerts already waiting.
- Before sending, it checks again that they still want the alert and may still see the candidate. With nothing left to say, no email goes out.
- The hiring inbox always hears straight away, and so does everyone about an interview that starts before their summary or the end of their quiet hours.
- An email that fails is tried again every 15 minutes, 5 times in all, and then logged on the company.

**Plans** (Settings → Employer plans, admins only): each plan lists its tools and how many
people it includes. On the company page an admin chooses the plan, the date it's paid until
and, if needed, switches single tools on or off for that company. When the paid-until date
passes, the company falls back to the first plan (the free one) until it is renewed.
Employers can pay online by M-Pesa or card on *Plan & subscription*, once a provider is connected (see Billing and payments below). A payment can also be recorded by hand (bank transfer, cheque or a payment note).

The job seeker account (`public/account.js`) has a dashboard, job search with saved jobs,
applications with a progress line, profile and CV, job alerts and privacy.

## Contacts, companies and activity

- **Contacts:** one per email address, with every submission and one timeline of emails, notes and updates. Add a job title, tags and notes, and file the person under a company.
- **Companies:** created automatically from the Organisation field of the forms, or added by hand. Each lists its people and submissions.

## Reports (analytics)

Under **Reports** in the menu. Every page has the same period picker (7, 30 or 90 days, 12 months or your own dates) and compares each figure with the period of the same length just before it.

- **Analytics overview:** website visitors, enquiries, job applications and vacancies published; charts of visitors and of enquiries and applications; short insights (shown only when the numbers are big enough); and what needs attention now.
- **Website analytics:** visitors, page views, popular pages, where visits came from (search, social media, other websites, direct, campaign links), the most viewed services, industries, careers pages and articles, and the contact and CV forms (seen, started, sent, abandoned).
- **Enquiry analytics:** enquiries by service, type, industry, organisation, status and owner; new against resolved; median and average time to the first reply and to resolution; the funnel Received → Contacted → In progress → Won.
- **Recruitment analytics:** vacancies, applications, shortlisted, interviews, offers, hires, time to hire, by vacancy, source, department and recruitment officer.
- **Team performance** (permission *Team performance*): work assigned, replies, first-reply time, overdue follow-ups, tasks, vacancies and interviews per person. It measures workload and service, never sign-in times or screen time.
- **Reports and exports** (permission *Reports and exports*): a report for a day, week, month or any dates, filtered by department and team member, downloaded as an Excel file or printed / saved as a PDF. Reports can also be emailed daily, weekly or monthly at about 08:00.

Small numbers are flagged: a rate based on fewer than 10 cases shows “only N”, and figures that aren't available (for example visits before counting started) say so rather than showing 0.

**How visits are counted:** the website sends each page view to the portal (`/api/hit`). Only daily totals are kept: the page path (no query string), where the visit came from, and a code made from the visitor's address and browser with a key that changes every day, so a visitor counts once a day and can't be followed across days. No cookies; IP addresses are not stored; the daily codes are deleted after two days. Counting starts when the website is published with this version, and stops if visit statistics are switched off in the website settings.

## Audit trail

Under **Audit** in the menu.

- **Activity log:** every action in the portal: submissions, emails, recruitment, contacts, website, users, security, settings and integrations. Filter by category, person, action, success or failure, source (portal, API, automatic, website) and dates, or search names, references and descriptions. Click an entry for the details: who (and their role), the exact time, the record, **what changed from what to what**, where it came from and related entries.
- **Security events** (permission *Security events and audit exports*): sign-ins, failed sign-ins, lock-outs, password changes, changes to roles, permissions and user access, API keys and webhooks, with the address they came from. The same permission is needed to see these entries in the log and to export the log as CSV.
- **Protection:** entries can't be edited or deleted by anyone, including admins: the database itself refuses. Settings → Data and privacy sets how long entries are kept (default 2 years, never less than 1 year, or for ever).
- Analytics figures and the audit trail are stored separately.

## Billing and payments

Under **Admin → Billing** (permission *Billing*; connecting providers and prices: admins).

- **Invoices** for plan subscriptions, placement fees or anything else, numbered `INV-2026-0001` (prefix in Payment settings). Draft, sent (emailed to the employer's managers with a link to pay), paid or cancelled. A part-paid invoice can't be cancelled.
- **M-Pesa (Daraja):** create an app on developer.safaricom.co.ke with *Lipa Na M-Pesa Online*, then paste the consumer key, consumer secret and passkey, and the paybill or till number. Start with **Sandbox** (shortcode `174379`). The payer gets a prompt on their phone; Safaricom calls `/api/pay/mpesa/<secret>` and the payment is confirmed with Daraja's status query before it counts.
- **Card (Paystack):** paste the public and secret keys, and set the webhook URL in Paystack to `https://<portal>/api/pay/card/webhook`. Webhooks are checked with Paystack's signature, and each payment is verified with Paystack before it counts.
- **Bank or cheque:** open an invoice and *Record a bank transfer or cheque*.
- **Employers** pay on *Plan & subscription* in their portal, and can renew or change plan (plans with a monthly price in Payment settings). A paid plan invoice sets the plan and adds the months, after the current end date when renewing the same plan.
- Tables: `invoices` and `payments` (migration `0028_payments.sql`).

## System (admins)

Under **Admin → System**.

- **Maintenance:** take down the website, applications, the enquiry form, the employer portal, the job seeker portal, payments, the team portal, or everything, with a message and an optional end time. Pages show the message (`boot.js`, and the website's `Maintenance` component reading `/api/status`); the server answers that part's requests with 503. Admins always get in. Payment callbacks are never blocked.
- **In progress**, **Recent changes** (from the activity log) and **Released** (from `CHANGELOG.md`, bundled as text: see `[[rules]]` in `wrangler.toml`).

## Accounts

- **Roles (Admin → Roles):** a role is a set of permissions, chosen from 23 in seven groups: Inbox, People, Jobs, Reports, Website and Administration. Built in: *Admin* (everything, can't be changed), *Manager*, *Staff*, *Recruiter*, *Website editor* and *Viewer*. You can change those, delete the ones you don't use, or create your own. *Compare all roles* shows every role side by side.
- **What a person sees:**
  - Without *Contact form submissions* or *CV submissions*, that form is hidden from them.
  - Without *Everyone's submissions*, they see only what is assigned to them or to no one.
  - Menus, buttons and counts follow their access, and the server checks every request too.
- **One person (Admin → Users → their name):**
  - Profile, job title, phone and private notes.
  - Role, and exceptions for that person only: *Always allow* or *Never allow* a single permission.
  - An optional end date for temporary staff; the account stops working after that day.
  - Their devices, *Sign out everywhere*, a new invitation or reset link, and their recent activity.
  - Invitations nobody accepted can be withdrawn. People who have signed in are deactivated instead, so their history stays.
- **Safeguards:**
  - Only admins can change admins or make someone an admin.
  - Someone with *Manage users* or *Manage roles* who isn't an admin can only give access they have themselves.
  - Nobody can change their own role, access or end date.
  - There must always be at least one active admin.
  - Every change is in the Activity log.
- **My account:**
  - Profile.
  - Preferences: start page, which inbox tab opens first, compact layout, the email when something is assigned to them, and the daily digest.
  - Password.
  - The devices they are signed in on, with *Sign out* for each.
  - A read-only list of what they can do.
- **Forgot password:** *Forgot password?* on the sign-in screen emails a reset link that works once, for 30 minutes (Settings → Security changes this). The screen gives the same answer whether or not the email has an account.
- **After a password change or reset,** every device signed in to that account is signed out, and the person gets a "your password was changed" email.
- **Deactivating** someone signs them out straight away. Their name stays on the replies and notes they wrote.
- **Replies from a mailbox:** a reply to an alert email from any active user's own address is sent on to the visitor, signed with their name.

### 3. Sending email (Resend)

1. In Resend, add the domain `avenyraglobal.com`.
2. Add the DNS records it shows (SPF and DKIM) in Cloudflare DNS, then press **Verify**.
3. Create an API key with sending access, and store it as the `RESEND_API_KEY` secret.
4. Add a DMARC record if you don't have one, for example a TXT record on `_dmarc` with the value `v=DMARC1; p=none; rua=mailto:info@avenyraglobal.com`.

**To use Brevo instead** (free, 300 emails a day): set `MAIL_PROVIDER = "brevo"` in `wrangler.toml`, then store the key with `npx wrangler secret put BREVO_API_KEY`.

### 4. Receiving replies (Cloudflare Email Routing)

1. In Cloudflare, open **Email → Email Routing** and enable it for the subdomain `reply.avenyraglobal.com`. Cloudflare adds the MX records for that subdomain only, so any mailbox on `avenyraglobal.com` is not affected.
2. Under **Destination addresses**, add the team inbox (the `TEAM_EMAIL` address) and confirm it. Mail sent to an unknown reply address is forwarded there.
3. Under **Routing rules → Catch-all**, choose the action **Send to a Worker** and pick `avenyra-crm`.

### 5. Settings in `wrangler.toml`

| Setting | Meaning |
|---|---|
| `TEAM_EMAIL` | Who gets alerts and the digest. Replies from these addresses are sent on to the visitor. If someone replies from another address, add it here, comma-separated. |
| `MAIL_FROM` | The sender visitors see. Its domain must be verified in Resend. |
| `SITE_ORIGIN` | Website addresses allowed to send the form. |
| `CRM_URL` | The dashboard address, used in email links. |

Run `npm run deploy` again after changing any of these.

### 6. Connect the website

Recommended: host the website itself on **Cloudflare Pages** (free) at `avenyraglobal.com`, in the same Cloudflare account:

1. **Workers & Pages → Create → Pages → Connect to Git**, and choose this repository.
2. Build command `npm run build`, output folder `dist`.
3. Environment variables: `VITE_CRM_API=https://crm.avenyraglobal.com` and `VITE_SITE_URL=https://avenyraglobal.com`.
4. Under **Custom domains**, add `avenyraglobal.com` and `www.avenyraglobal.com`.

Every push to `main` then rebuilds and publishes the site. If you stay on GitHub Pages instead, build the site with `VITE_CRM_API=https://crm.avenyraglobal.com`. See `../.env.example` for this and the other optional settings. Until it is set, the Contact form keeps opening an email draft, so nothing breaks before the CRM is live.

### 7. Recommended extra protection (free)

For a second check before the portal's own sign-in:

1. Open **Cloudflare Zero Trust → Access → Applications**.
2. Add `crm.avenyraglobal.com`, and allow only your team's email addresses. Each person then also confirms a one-time code sent to their email.

Access is free for up to 50 users.

To turn on Cloudflare Turnstile, a spam check without puzzles:

1. Create a widget in the Cloudflare dashboard.
2. Store its secret with `npx wrangler secret put TURNSTILE_SECRET`.
3. Build the site with `VITE_TURNSTILE_SITEKEY` set to the widget's site key.

## Security notes

- **Spam and abuse:**
  - The form accepts posts only from `SITE_ORIGIN`.
  - Each connection can send 5 enquiries every 10 minutes.
  - A hidden trap field catches simple bots, and Turnstile is optional.
- **Sign-in:**
  - Passwords are stored only as salted PBKDF2-SHA256 hashes (100,000 rounds) and must be at least 10 characters.
  - Sessions last 12 hours. The cookie is a random token (HttpOnly, Secure, SameSite=Strict), and only its hash is stored.
  - Sign-in is limited to 10 attempts every 15 minutes per connection and per account. A wrong email and a wrong password get the same message.
  - Reset and invitation links are random, stored hashed, work once and expire. They sit after the `#` in the address, so they never reach server logs.
  - New passwords that appear in known data breaches are refused (Have I Been Pwned, sending only the first 5 characters of the password's SHA-1).
  - **Two-step sign-in** (src/twostep.ts): after the password, a 6-digit code from an authenticator app, or one of ten single-use recovery codes. Settings → Security chooses who must use it: each person's choice, admins (the default) or everyone. Someone who must use it and hasn't set it up can only set it up. Between the password and the code there is a 5-minute ticket with 5 tries, never a session. The app key is stored encrypted with `SETTINGS_KEY`, each code works once, and with two-step on an emailed reset link never signs in by itself.
  - **Super admin** (`users.super_admin`): an admin who may also give *Website developer* (a personal permission: never part of a role, not even Admin) and make or change other super admins. Only a super admin changes a super admin's account, so an admin can't take one over with a reset link or a two-step reset. The person who set up the portal is the first; the portal always keeps at least one. If none is left, make one from a terminal: `npx wrangler d1 execute avenyra-crm --remote --command "UPDATE users SET super_admin = 1 WHERE role = 'admin' AND email = 'their@email'"`.
  - Working locally: with `LOCAL_SKIP_TWO_STEP=1` in `.dev.vars`, the portal opened at http://localhost:8787 signs in without the code (127.0.0.1 still asks, for the two-step tests). It needs both, so the live portal always asks; never set it as a Cloudflare secret.
  - Lost phone: an admin resets it on the person's page (Users → the person → Reset two-step sign-in), which also signs them out everywhere. If the only admin loses both their phone and their recovery codes, turn it off for them from a terminal: `npx wrangler d1 execute avenyra-crm --remote --command "UPDATE users SET totp_secret = NULL, totp_at = NULL, recovery_codes = NULL WHERE email = 'their@email'"`.
  - The name on replies, notes and history comes from the signed-in account, not from the browser.
  - Every change must come from the dashboard's own scripts.
- **Safe display:** anything a visitor types is shown as text, never run as code. The CSV export escapes cells that start with `=`, `+`, `-` or `@`, so spreadsheets don't run them as formulas.
- **CV files:**
  - Only PDF and Word files are accepted, checked by their content as well as their name, up to 5 MB.
  - They are stored in a private bucket and only downloaded by signed-in staff, always as a download, never opened inside the dashboard. Each download is recorded in the history.
- **Reply addresses:** each one contains a random token unique to the enquiry, and the token is never shown in the dashboard.
- **Keep secrets out of git:** `.dev.vars` and the Wrangler secrets are not committed.
