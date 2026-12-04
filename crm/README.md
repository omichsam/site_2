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
   - CV stages: New → Screening → Shortlisted → Placed / Not suitable / Closed.
   - Reply templates, one-click stages and follow-up dates, and Call / WhatsApp / Email buttons.
   - Every morning at 08:00 (Nairobi time), the team gets a digest of enquiries that need a reply or whose follow-up date has arrived.
   - *Export CSV* downloads everything.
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
| Cloudflare D1 | 5 GB storage | submissions and threads |
| Cloudflare R2 | 10 GB storage | CV files (about 30,000 CVs) |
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
npm run deploy
```

In the Cloudflare dashboard, open **Workers & Pages** and choose **avenyra-crm**. Under **Settings → Domains & Routes**, add the custom domain `crm.avenyraglobal.com`.

Then open `https://crm.avenyraglobal.com`. The first visit shows **Set up the portal**:
1. Enter the setup key, your name, work email and a password. This creates the first admin account. Setup only works while there are no accounts.
2. Under **Users**, invite the rest of the team. Each person gets an email with a link to choose their own password (valid for 7 days, works once). The link is also shown to you, to share another way if the email doesn't arrive.

## Settings (admins)

Open **Settings** in the portal. Changes apply straight away, with no redeploy:

- **Email → Sending:** choose how emails go out. The key or password is stored encrypted with `SETTINGS_KEY`, is never shown again, and overrides `MAIL_PROVIDER` in `wrangler.toml`. *Send test email* checks it straight away. The options:
  - **Your mailbox (SMTP)**, for example a cPanel mailbox at Host Pinnacle: server `mail.avenyraglobal.com`, port 465 (SSL), the full email address as the username, and the mailbox password. Cloudflare blocks port 25; 465 and 587 work.
  - **Resend**
  - **Brevo**
  - **Test mode**
- **Email → Receiving:** checks the reply domain's mail (MX) records, shows when the last reply arrived, and explains how to turn on Cloudflare Email Routing if it isn't set up. You can also choose where mail to an unknown reply address is forwarded.
- **Website:** the address to set as `CRM_API` when building the site, the allowed website addresses, and when the last submission and funnel count arrived.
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

## Accounts

- **Roles:** *Staff* handle the forms. *Admins* can also invite people, change roles and deactivate accounts. There must always be at least one admin, and admins can't remove their own admin access.
- **Forgot password:** *Forgot password?* on the sign-in screen emails a reset link that works once, for 30 minutes. The screen gives the same answer whether or not the email has an account.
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
  - The name on replies, notes and history comes from the signed-in account, not from the browser.
  - Every change must come from the dashboard's own scripts.
- **Safe display:** anything a visitor types is shown as text, never run as code. The CSV export escapes cells that start with `=`, `+`, `-` or `@`, so spreadsheets don't run them as formulas.
- **CV files:**
  - Only PDF and Word files are accepted, checked by their content as well as their name, up to 5 MB.
  - They are stored in a private bucket and only downloaded by signed-in staff, always as a download, never opened inside the dashboard. Each download is recorded in the history.
- **Reply addresses:** each one contains a random token unique to the enquiry, and the token is never shown in the dashboard.
- **Keep secrets out of git:** `.dev.vars` and the Wrangler secrets are not committed.
