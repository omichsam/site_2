# Avenyra CRM

A small CRM for the website's Contact form. It runs on Cloudflare's free plan.

## What it does

1. **A visitor sends the Contact form.**
   - The enquiry is saved with a reference, for example `AVG-1042`.
   - The visitor sees the reference on the page and gets a confirmation email.
   - The team gets an alert email.
2. **The team replies.** There are two ways to do it:
   - **In the dashboard:** open the enquiry, write the reply and press *Send email*.
   - **From your mailbox:** reply to the alert email. The CRM sends your reply on to the visitor from Avenyra Global and saves it in the thread.
3. **The visitor answers.** They reply to any email from us. Their answer lands in the same thread, and the team gets an alert by email.
4. **Follow-up.**
   - Each enquiry has a status (New → Contacted → In progress → Won / Lost / Closed), an owner, a follow-up date and internal notes. Notes are never emailed.
   - Every morning at 08:00 (Nairobi time), the team gets a digest of enquiries that need a reply or whose follow-up date has arrived.
   - *Export CSV* downloads everything.

```
website form ──► Worker ──► D1 database (enquiries, contacts, thread)
                   │ ├──► Resend ──► confirmation to visitor, alert to team
                   │ └──► dashboard (crm.avenyraglobal.com)
visitor/team reply ──► reply+<token>@reply.avenyraglobal.com ──► Email Routing ──► Worker
```

The CV form on the Careers page is not part of this. It still opens an email draft.

## Free-plan limits

| Service | Free allowance | What uses it |
|---|---|---|
| Cloudflare Workers | 100,000 requests a day | form posts, dashboard |
| Cloudflare D1 | 5 GB storage | enquiries and threads |
| Cloudflare Email Routing | unlimited | replies coming in |
| Resend | 3,000 emails a month, 100 a day | confirmations, replies, alerts |

Each new enquiry sends two emails (the confirmation and the alert). That allows roughly 50 new enquiries a day.

## Run it on your computer

```bash
cd crm
npm install
cp .dev.vars.example .dev.vars   # then set ADMIN_PASSWORD and SESSION_SECRET
npm run db:local                 # creates the local database
npm run dev                      # http://localhost:8787
```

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
npx wrangler secret put ADMIN_PASSWORD     # the dashboard password
npx wrangler secret put SESSION_SECRET     # any long random text
npx wrangler secret put RESEND_API_KEY     # from step 3
npm run deploy
```

In the Cloudflare dashboard, open **Workers & Pages** and choose **avenyra-crm**. Under **Settings → Domains & Routes**, add the custom domain `crm.avenyraglobal.com`.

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

Build the site with `VITE_CRM_API=https://crm.avenyraglobal.com`. See `../.env.example` for this and the other optional settings. Until it is set, the Contact form keeps opening an email draft, so nothing breaks before the CRM is live.

### 7. Recommended extra protection (free)

The dashboard is protected by one shared password. To give each person their own sign-in:

1. Open **Cloudflare Zero Trust → Access → Applications**.
2. Add `crm.avenyraglobal.com`, and allow only your team's email addresses. Each person then signs in with a one-time code sent to their email, before they reach the password.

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
- **Dashboard sign-in:**
  - The session cookie is signed, HttpOnly and SameSite=Strict, and lasts 12 hours.
  - Sign-in is limited to 10 attempts every 15 minutes per connection.
  - Every change must come from the dashboard's own scripts.
- **Safe display:** anything a visitor types is shown as text, never run as code. The CSV export escapes cells that start with `=`, `+`, `-` or `@`, so spreadsheets don't run them as formulas.
- **Reply addresses:** each one contains a random token unique to the enquiry, and the token is never shown in the dashboard.
- **Keep secrets out of git:** `.dev.vars` and the Wrangler secrets are not committed.
