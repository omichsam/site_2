# Changelog

All notable changes to this site are recorded here, following [Semantic Versioning](https://semver.org/) and the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

Each release is also named after a place in Kenya, in alphabetical order (see [docs/VERSIONING.md](docs/VERSIONING.md)). The name is shown in the footer and on the What's New page.

## [Unreleased]

### Added
- **Follow-up agent, with your approval** (*AI approvals* in the team portal): each morning it finds applicants whose email has had no answer and prepares a reply to each, or says that a person should answer. Nothing is sent until someone approves it; drafts can be changed first. Off until it is switched on.
- **Draft replies to candidates with AI:** *Draft with AI* in the email box of a job application, and for employers in a candidate's Messages. Say what the reply should do, choose a tone, then check the draft and send it yourself; nothing goes out on its own. The draft is told not to make up facts or hint at a decision, and leaves a [gap] where something is missing. It is off until someone chooses a service for it in Settings → AI services, and only services allowed to read candidates' CVs and emails are used. Our team sets the tone and a daily limit for employers, or switches it off for one company.
- **Daily or weekly summary, and quiet hours, for employers** (employer portal: Settings → Notifications): each person can get their alerts as they happen, or in one email a day or a week, with the interviews coming up. In quiet hours, and at weekends if they like, alerts wait and then arrive together. An interview that starts before then is still emailed straight away, and so is everything to the company's hiring inbox. Our team sets where everyone starts, for all employers or for one company, and the control centre shows when each person's alerts arrive and how many are waiting. Nobody's emails change until they, or our team, choose it.
- **Employer control centre** (Settings → Employer & job seeker portals): choose a company and see the same menu its people see in their own Settings, with its details, people, reports, sign-in and pages in one place. Any rule, such as messaging candidates, reading adverts with AI or a preview, can now be set for one company alone; each shows the standard, the company's own value, and who set it and when. It replaces *Employer settings* and *Employer people*.
- **AI services: Claude, OpenAI and Gemini** (Settings → AI services): connect one or more with a key each, test them, choose the model, and pick which one writes vacancies, reads job adverts and reads CVs. A backup takes over when the first one fails, and the portal's built-in tools after that. A daily limit covers the whole portal, and the page shows requests, failures and the approximate cost of the last 30 days. Each service needs its own permission to read candidates' CVs: OpenAI and Gemini don't have it until someone gives it. The portal records which service did what, never what was sent or answered. The page used to say that applicants' details are never sent; with a key saved, CVs were, and it now says so. "Admins only" for these settings now covers the keys too.
- **The website rebuilds when vacancies change:** a few minutes after a vacancy is published, edited or closed, or its closing date passes, the portal has the website rebuilt, so the sitemap and Google's job search have the right vacancies without anyone pressing Publish. Changes close together make one rebuild, at least 15 minutes after the last one started from the portal. Drafts of the website are not published by it. If a rebuild can't be started, whoever may publish is told and it is tried again. Switch it off in Website → Publishing.
- **Clearer questions before archiving or deleting:** instead of the browser's plain pop-up, the portal asks in its own window: what the part is and where, what will happen (what leaves the website, that it waits for publishing, where it is kept and how to bring it back), any content that links to it, and a button that says what it does (*Archive section*, *Delete page*), red for deleting. Cancel, the ✕, Escape or a click outside changes nothing.
- **Delete, and parts of sections, in Website → Archive:** a part of the website can now be deleted as well as archived. A deleted part leaves the website like an archived one, but goes to *Recently deleted* instead of the archive; from there a website developer can restore it, or move it to the archive. Nothing is erased. Parts of sections can now be taken off on their own: 21 of them, such as each sign-in card on the home page (candidate, client), the photos beside a section, a list of principles or a *more* link, and the rest of the section stays. When a section's photo is off, its text takes the full width; with one or two sign-in cards left, they share the row. Single cards in the lists of the page wording can go too: a value, a principle, a step of *How we work*, a reason in *Why Kenya*, a career field, a talent-pool benefit or a photo of a collage. Only website developers archive, delete and restore, and each change reaches the website when it is published.
- **Hide, and the buttons in each page's editor:** besides Archive and Delete there is now **Hide**, a quick on/off that every website editor can use, not only developers: the part leaves the website, stays where it is in the editor with a *Hidden* tag, and **Show** brings it back. Articles, services and custom pages use their own *hidden* switch for it. Each page's editor (Website → Pages and content → a page) opens with *Hide, archive or delete parts of this page*: its sections, the parts of them and its cards, each with its buttons and what is waiting to be published, so nothing needs a trip to the Archive page. Website → Archive lists hidden parts too.
- **An archive for the website** (Website → Archive): take a page, a section of a page, or an item (an article, service, industry, service pillar, custom page or extra section) off the website without deleting it, and restore it later. 11 pages can be archived (archiving Our Services or Insights takes their service pages or articles with them) and 23 sections across the Home, About, Services, Industries and Careers pages. The home page and each page's opening always stay. Archived pages leave the menus, the sitemap and search results, and their address shows *Page not found*. Every link to something archived goes with it, whether built into a page or in the content: buttons and *more* links disappear, cards stay without their link, and links in a sentence become plain words. Jumps to a part of a page go too (an archived industry, the service pillars, an extra section), as do full addresses of this website written in the content. On the Careers page, with the CV form archived *Apply* opens the Jobs page, and with that archived too it starts an email. Before you archive a page, the portal lists the parts of the content that link to it, so you can check they still read well. Only website developers archive and restore; everyone else with website access can see what is archived. Like any change, archiving is a draft until it is published, and the Archive page shows what is waiting, with *Publish now*. Lists in the editors mark archived items. Archiving a service that gives a service pillar its photos no longer stops the website from building.
- **The savings calculator is set up in the portal** (Website → Savings calculator): the countries to compare with (currency, exchange rate, salary level against the US, employer costs, office and recruiting), the roles (US and Kenya salaries), Kenya's employer costs and equipment, Avenyra's service fee, the team size it starts with, and whether it shows on the home page. Countries and roles can be added, removed and reordered, and a preview shows what a visitor would see as you type. Anyone who edits the website can change the figures, not only website developers; the wording keeps the usual word limits. Every figure is checked when it is saved (for example a real three-letter currency code, a fee between 0 and 200%), and the website leaves out anything it can't use instead of breaking. Changes reach the site when published, like the rest of its content.
- **The website loads less code up front:** each page is its own file, fetched when it is first opened (the page you land on is linked in its HTML, so it still shows styled at once). React and the router sit in a file of their own that browsers keep between publishes, so after a content change returning visitors download about 45 KB instead of 145 KB.
- **Two-step sign-in for the team:** after the password, a 6-digit code from an authenticator app on the phone (Google Authenticator, Microsoft Authenticator, 1Password and the like), with ten single-use recovery codes for a lost phone. Set it up in My account → Two-step sign-in by scanning a QR code. Settings → Security chooses who must use it: each person's choice, admins (the default) or everyone. People it is required for set it up at their next sign-in. Admins can reset it for someone who lost their phone (Users → the person).
- **Content view for website editors:** people without the new *Website developer* permission change only the words and photos on the website. Links, web addresses, layout, site settings and the list of sections stay as they are, so a page can't be broken by accident. Every text box shows its word limit as you type (*4 / 8 words*), turns red when it is over, and the draft can't be saved until it fits. The server checks the same rules. Admins have the permission, and can switch between *Content view* and *Developer view* to see what editors see.
- **Upload rules for photos** (Website → Images): JPEG, PNG or WebP only, at least 600 pixels wide and up to 1,500 KB by default, with a short description of each photo. Website developers can change the limits, or allow only developers to upload. The file type and size are read from the photo itself.
- **A confirmation email for job applications** (Settings → Emails & templates → *Job application*): someone who applies for a vacancy now gets an email naming it (*We've received your application for Finance Officer*), instead of the talent-pool CV wording. The new `{job}` fill-in gives the vacancy's title, and *Test application email* sends a sample.
- **Super admin:** an admin who may also give **Website developer** to one person at a time (admins included), make other super admins, and change a super admin's account. Admins no longer have Website developer by themselves, and no role can carry it. The person who set up the portal is the first super admin; the portal always keeps at least one. Users → the person → Role and access → *Given by a super admin*.
- **Word limits a developer can set:** in Developer view each text box shows the limit editors have, with *Set limit* to fix it for that box (for example 100 words for a section). Without one, the limit comes from the website's built-in wording, so it no longer creeps up each time someone fills a box to the limit.
- **Safer editing for everyone without Website developer:** a box that has words can't be emptied, a photo can be replaced but not removed, and a run-together word over 40 letters (such as a pasted web address) is refused, since each of these can break a page's layout. A bar under every box shows how much room is left, and a short *How to edit this page* guide opens the first time.
- **A management dashboard on the Overview:** *The company at a glance* shows website visitors, enquiries, job applications, interviews, people placed, clients won, vacancies published and payments received, each with its trend line and the change against the period before. A *Management summary* follows the path from visitor to hire with the rate at each step, rings for replies within target, interview conversion, offers accepted and enquiry win rate, and a few plain-language notes on what changed. *Money* (for people with Billing) shows what came in, what was invoiced, what is owed by age, how employers pay, who pays most and the typical time to pay. *How the portal is used* counts active people, actions, sign-ins (and failed ones) and emails sent.
- **Choose your Overview:** pick a ready-made version (Everything, Management, Recruitment, Money, My day), or *Customise* which sections show and in what order. The choice is kept with your account.
- **Recruitment analytics for one vacancy:** choose a vacancy (or a row in *By vacancy*, or *Analytics* on the vacancy itself, or a busiest vacancy on the Overview) to see its own figures: positions filled, days open, applications over time, the hiring funnel, stage times and sources.
- **Rules for deleting job applications** (Settings → Privacy & data → Keeping candidate data): delete not-successful and withdrawn applications automatically after 3 to 24 months; keep everything until its vacancy closes (on by default); and allow deleting one finished application by hand, typing its reference and giving a reason, for people with the new *Delete applications* permission. Open applications, hires and anything an invoice points at are never deleted. Each deletion is in the activity log with its reason, without the person's name, and *Data requests* lists the applications due in the next 30 days. The automatic periods are off until you choose them.

### Changed
- **Employer settings say what works and what doesn't:** rules that are saved but not in use yet (phone alerts, the AI assistant's limits) are marked *Not working yet* for our team. In the employer portal, what our team switched off leaves the Settings menu instead of opening a page that says so; the page says plainly that choices in the previews aren't saved; and the AI preview no longer promises that data is never used to train AI, which depends on the service used.
- **The team, employers and job seekers see the same thing:**
  - A reply by email no longer puts a turned-down, hired or withdrawn candidate back at Shortlisted. The application stays as decided and the team is told.
  - Withdrawing an application also withdraws its open offer, so it can't be accepted afterwards.
  - A candidate our team moves to Withdrawn leaves the employer's portal, as when they withdraw themselves; moved back, they show again on every side. Someone brought back after *Not successful* isn't shown a later rejection before being told.
  - Employers are emailed when a candidate cancels an interview, answers an offer or withdraws, when we close a vacancy they posted, and when we apply or decline wording changes they asked for (a note written when declining is included). *Offer answers* and *Withdrawals* can be switched off in Settings → Email.
  - Someone turned down but not told yet can still withdraw, instead of being told the application is closed.
  - The team is told when an employer turns down several candidates at once.
  - A vacancy closed by the employer, or from the editor, records its closing date, which the data deletion rules count from. A vacancy past its closing date says so in the employer portal instead of *Live*.
  - Plan end dates and interview times in the employer portal follow Nairobi time.
  - **Offer and Hired are requests from employers:** choosing either in the employer portal asks our team, and the candidate sees nothing new until then. The request shows on the application, on the pipeline card and under *Employer requests to answer* on the Overview; the team moves the candidate, prepares an offer or declines with a note. The employer is emailed the answer and can take the request back.
  - Moving someone to *Not successful* withdraws their open offer, so it can no longer be accepted. An accepted offer stays. After a withdrawn or declined offer, the candidate can be selected again.
- **Google's tags:** the site verification tag no longer repeats its own name, and part-time jobs are marked as part-time for Google's job search.
- **Easier to read:** small orange labels on cream, the numbers on service and industry cards, the *Featured* tag, form step numbers and the phone menu's headings now have enough contrast (at least 4.5:1), and the Jobs page's headings follow in order when no role is listed.
- **Pages load less code:** the first page needs about 139 KB of scripts instead of 149 KB. Built-in services, pillars and industries are left out when the portal has published its own, and the articles' text loads only with the Insights pages.
- **Pictures are kept by the browser for a week** instead of being checked on every visit. To replace a photo at once, give the new one a new file name.
- **The website is tested before each change goes live:** every page is opened in a browser at desktop and phone size, checking links, titles, headings, contrast, labels and script errors, and the code of the website and portal is checked for mistakes.
- **Open jobs are built into the website:** the Jobs page arrives with its roles listed instead of *Loading roles…*, each open role is in the sitemap (`/jobs/?role=…`), and the Careers page gives Google's job search the full description of each role (no end date for roles open until filled). The pages still ask the portal when they open, for roles published or closed since the last build; a role published in between appears there at once and joins the sitemap at the next publish.
- **Visit counting works again:** the website's security policy allowed only the GoatCounter address in the code, while the portal's site settings named another, so every count was blocked. The build now writes the address from the settings into the policy, and the portal accepts only a valid GoatCounter code (letters, numbers and dashes).
- **The savings calculator's headings, buttons and field labels can't be emptied:** an empty one left a button with no name (the quality heading was empty on the live site). The portal refuses to save them empty, for website developers too, and the website falls back to its own wording.
- **Problems are noticed:** the portal keeps its logs in Cloudflare (Workers → avenyra-crm → Logs), and script errors on the website, including a page whose HTML and script disagree, are sent there too: the page path, the error message and the script it came from, with email addresses and long numbers taken out, and nothing about the visitor.
- **Every pull request is checked before it can reach the live site:** both apps are type-checked, the website is built and its page weight checked, and the portal's tests run against a local copy with its own empty database, sending no email (`.github/workflows/ci.yml`).
- **No staff sign-in on the home page:** the *Your portal with Avenyra* section now shows only the job seeker and employer cards, and says *One place for job seekers and employers*. Staff sign in at the portal's own address. An archive saved earlier that hid the staff card still saves. If the old wording was saved in the Website editor, change it there too.
- **A plainer message when a portal page can't load:** the employer portal, the job seeker account and the application page now say why in plain words (a dropped connection, or the server's own message) instead of the browser's raw error, with *Try again*, and *Sign out* in the portals as a way out.
- **Profile strength counts only the profile:** job alerts no longer count towards the job seeker's profile percentage. When they are off, the profile card suggests them on a line of its own.
- **Apply without an account:** every *Apply* on the website now opens the same short application form, for that job and with its own questions, so nobody has to create an account and confirm an email first. The Jobs page used to send people to the portal sign-in. After sending, the form offers *Save your details for next time: create an account*, with the name and email filled in. People with an account can still apply with their saved profile from the job page.
- **A code before the steps that can't be undone:** on the private application page, withdrawing, answering an offer and asking for data deletion now need a 6-digit code emailed to the applicant, since anyone with the link can open the page.
- **Honest suggestions for job seekers:** the dashboard shows open vacancies in the career fields chosen under Job alerts, newest first (*In your career fields*), or else the newest ones, instead of a ranking by matching words.
- **New employers can write their first vacancy while they wait** for approval. It goes to the team for review as soon as the account is approved, and the team sees its title under Employer sign-ups.
- **Employers hear about their vacancies:** an email when a vacancy they posted goes live, or comes back for changes (with the reason). They can switch it off under Settings → Email → *Vacancy updates*. Their vacancy cards show a short progress line (Sent, Our review, Live) until it is live.
- **The conversation with a candidate in the employer portal:** for plans with messaging, the candidate panel shows what the company sent from the portal and the candidate's replies since then.
- **A reason before *Open as them*:** opening an employer's or job seeker's portal as them now asks why (a short list, or your own words) and keeps the reason in the security log with the visit, since staff see personal data there.
- **A shorter Recruitment menu:** four items instead of seven. *Screening*, *Interviews* and *Offers* fold under *Pipeline* as its steps; *Vacancies*, *Candidates* and *Talent pool* stay as they were.
- **Offers to approve on the Overview:** people who approve hiring decisions now see selections waiting for them in *Needs you now*, alongside their tasks and interviews, replies and follow-ups, and vacancies to approve.
- **Settings changed from the default** (Settings, for admins): a list of every setting that differs from how the portal came, with who saved it last and when, and the ones nobody has changed. It is a first step towards turning settings nobody changes into fixed defaults.
- **One stage per application, for everyone:** the employer portal's columns are now a view of the team's recruitment stages instead of a separate list. When an employer moves a candidate, the real stage changes and the history shows who moved it; the team no longer sees a separate "In their pipeline" line. The employer's *Declined* column is now *Not successful*, the same words the team uses, and the old Inbox status names for applications now match the stages (New, Screening, In progress, Hired, Not successful, Closed). Employer moves made before this change are not carried over.
- **Job applications are out of the Inbox by default:** the Inbox shows enquiries and email; applications live under Recruitment. *Applications* and *All* above the list bring them back, and a mail folder or label still shows everything in it. Opening an application (from an email, the Overview or a recruitment list) shows it among applications and lights up *Candidates* in the menu. The Inbox count and *Follow-ups due* now count enquiries only; the Overview's *Waiting for a reply* still opens everything. Saved views that used the plain Inbox now show enquiries only.
- **Where everyone is now:** the Recruitment overview shows how many applications are at each stage, and each line opens the applications list filtered to that stage. The stage filter now also finds older applications that follow their status rather than a saved stage. In Screening, a candidate's name opens the application (scores, CV, conversation and stage) instead of their profile, and Candidates links to *Applications by stage*.
- **A warning before hiding the last part:** in Website → Archive and each page's editor, hiding a section when every other section of that page is already off, or a part when every other part of its section is off, now asks first and says what will be left. The archive and delete questions say the same.
- **Recruitment analytics:** *Applications by month* is now a line chart, *Applications over time* (a point per week for periods up to four months), with how many reached an interview; its month labels no longer run into each other.
- **Deleting a candidate's data** also removes their offers and reference checks, and keeps any invoice while unlinking it (before, a candidate with a declined offer could not be deleted).
- **Billing → Payment settings lines up:** the cards have room around their fields, the fields sit in even columns, and the till number shows only for Till (Buy Goods) accounts. Browsers no longer fill your email address and password into the M-Pesa and Paystack key fields.
- **Users list:** names and photos sit at the left of the Person column again (they were pushed to the right), and the count on the selected filter is readable.
- **The collapsed side menu shows one icon per section** (Overview, Work, Recruitment, Website, Reports, Admin), with the current one marked. Clicking an icon opens that section's pages in a panel beside the menu. Mid-size screens use the same icon menu, and no longer show the name spilling out of the menu footer.
- **Pages you can't open say who can help:** instead of a bare "You don't have access", they name the admins to ask (with an email link), explain where access is changed, and offer *Go back* and *Go to Overview*.
- **Security headers:** the portal and the website tell browsers to always use HTTPS (HSTS), and the website now enforces a Content Security Policy that lists everything it may load. A crawl of the live site found nothing outside the list.
- **Bigger tap targets in the inbox** on touch screens (checkboxes and stars).
- **Job alerts reach everyone:** they go out in small batches each morning until every job seeker with alerts on has had theirs (before, only the first 2,000 accounts were ever served).
- **The candidates list and talent pool count everyone** and page through them 100 at a time (before, only the latest 1,000 applications were read, and the count stopped there).
- **Passwords found in data breaches are refused** when someone sets a new password, in every portal. Only the first five characters of the password's fingerprint are sent to the Have I Been Pwned service, never the password; if that service is down, the other rules still apply.
- **The account menu no longer has *Export CSV*.** Submissions can still be downloaded from the dashboard and from Settings.
- **Easier-to-read buttons everywhere:** orange buttons, count badges and step numbers on the website and in every portal use a deeper orange, so their white text is easy to read. Secondary buttons such as *Email me a sign-in link* no longer show dark text on dark indigo when the pointer is over them, and grey tab labels are a little darker. Checked by measuring every button on 100 pages, at rest and on hover.
- **Faster pages in every portal:** opening a page no longer asks the server who is signed in two or three times over, and the team's settings and vacancy pages no longer load the same data twice right after sign-in.
- **The portal runs next to its database** (Cloudflare Smart Placement), so the several database steps behind each page don't each travel from Kenya to Europe.
- **Bulk changes are quicker:** moving many candidates at once saves their history in one step, and the team's bulk update handles several submissions at a time.
- **No more "Too many requests" for busy offices:** checking who is signed in no longer counts toward the per-connection limit (every page in every portal makes that check), the limit is higher for teams sharing one connection, and each limit check is one database step instead of two.
- **Payments never hang:** M-Pesa and Paystack are given at most 15 seconds to answer; if they don't, the payment stays pending and is checked again. The team's *Check* button asks about all waiting payments at once.

### Fixed
- **Settings → Employer & job seeker portals opens again:** admins couldn't see this group, and *Portals → Portal settings* in the menu led to General settings instead.

## [1.6.0] "Gede" - 2026-12-12

### Added
- **Payments (Admin → Billing):** invoices to employers for plan subscriptions and placement fees, paid by M-Pesa (a prompt on the payer's phone, through Safaricom Daraja) or by card (Paystack's secure page). The team can also record a bank transfer or cheque.
  - Overview: collected this month and year, waiting to be paid, overdue, and a month-by-month chart.
  - *Hired, not invoiced* lists hired candidates on an employer's vacancy with no placement invoice, with the fee suggested from the offer.
  - *Payment settings* (admins): connect M-Pesa and Paystack (keys are tested, stored encrypted and never shown again), plan prices, the months employers can pay for, the placement fee, days to pay, VAT and a note for every invoice.
  - Employers see their invoices on *Plan & subscription*, pay them, and can renew or change their plan; a paid plan invoice updates the plan and its end date. Receipts are emailed, and the team is told.
  - Nothing counts as paid on the page's word: only when M-Pesa or Paystack confirm it to the server.
- **System (Admin → System, admins only):**
  - *Maintenance* takes down one part (the website, applications, the enquiry form, the employer portal, the job seeker portal, payments or the team portal) or everything while it is updated, with a message and an optional time it comes back by itself. People see the message; admins can still get in. Payments already sent are always recorded.
  - *Check before changes*: for each portal (team, employer, job seeker), an admin chooses whether the confirmation box is up to each person, always shown before important actions, or shown before every change. When required, nobody can switch it off, and the box says so. The box now also names what is being changed (for example *Changes: General, Templates*). Changing this rule is recorded as a security event.
  - *In progress*: a board of changes being worked on (planned, in progress, testing, done).
  - *Recent changes* made in the portal, and *Released*: every version from this changelog.
- **Invoices and receipts as PDF:** download any invoice from Billing or from the employer's *Plan & subscription*; once paid it becomes a receipt.
- **Payment reminders:** employers are emailed 3 days before an invoice is due, on the day, then 7, 14 and 30 days after (and every 30 days from then). The team is told when an invoice is a week overdue. Can be switched off in Payment settings.
- **Refunds:** refund a payment from the invoice. Card payments are refunded through Paystack; M-Pesa and bank refunds are recorded once the money is sent back. The employer is emailed, and a fully refunded invoice shows as *Refunded*.
- **Changing plan keeps what was paid:** time left on the current plan carries over as days of the new plan (by the two monthly prices), on top of the months bought. The renew panel shows how many days carry over.
- **Placement fee without an offer salary:** the suggestion falls back to the vacancy's salary range, and a minimum placement fee can be set. Each suggestion says where it came from.
- **Check before changes is enforced by the server:** when an admin requires it, a change sent without the confirmation is refused, and the page asks and sends it again. Pages opened before the rule changed, and the application page, now follow it too.
- **Drop-downs in Firefox and Safari:** the open list now looks the same as in Chrome and Edge on computers (phones keep their own picker), in the portals and on the website.
- **Switch profile:** the team menu links to your employer or job seeker profile when you're signed in to one, and the employer and job seeker menus link back to the team portal.

### Fixed
- **The *Page not found* page** no longer tells search engines that the mistyped address is a real page.
- Inbox submissions whose reference has letters in it (such as `AVG-S0040`) open again instead of going back to the overview.

### Changed
- **The "Changes:" line in the confirmation box** uses plain names (for example *Employer*, *Stage emails*, *Lowest salary*) instead of field names.
- **Team links open the shared sign-in page** and come back to the page asked for after signing in. Google, LinkedIn and emailed links remember the account type used last time (with *Change*).
- **Board buttons on phones** are 44 points high.
- **One sign-in page for everyone:** no more Job seeker / Employer / Team tabs. Signing in finds every profile the sign-in opens and asks which to open when there are several. The account type is asked only when it matters: *Create account* (Find a job / Hire people) and the emailed sign-in link. Google and LinkedIn ask which account first. Signed-out visitors, and links such as *Create a job seeker account*, open this page.
- **Moving candidates on the boards:** the *Move to…* drop-down on each card (the team's vacancy pipeline and the employer's candidate board) is replaced by a **Next · Shortlisted →** button that moves the candidate one step along (from an offer, to Hired), and a **⋯** menu of every stage, coloured like the board, with the current one marked and Hired, Not suitable and Withdrawn set apart. Dragging cards still works.
- **Drop-downs:** every drop-down in the portals and on the website has the same look; in Chrome and Edge the open list is a rounded card with roomy rows and a tick on the chosen option.
- **Settings without overlaps:** each setting now has one home.
  - The reply-time target sits with *Follow-ups & reply times* (Inbox & forms), which uses it; *Team alerts* is only who gets alerts.
  - *Privacy & data → Keeping data* holds every retention period: submissions, CV files, the activity log, and candidates in and out of the talent pool.
  - *AI assistant* holds all AI: *Team assistant* (the Claude connection) and *For employers*.
  - *Email & phone* (was Email connection) holds every channel: sender, sending, receiving, and the WhatsApp & SMS connection.
  - *Portals → Messaging & alerts* (was AI & messaging) is what employers may use for messages, alerts and previews.
  - A company's portal pages are set only in *Portals → Employer settings*; the company page links there.
  - The confirmations signature is labelled *Company signature*, with where it is used next to each person's own signature.
- **How we're doing (Overview):** a new first section of the Overview with the company's results so far: clients won and people placed (this year against the same part of last year), enquiry win rate, applications to hire, employers and vacancies; a few plain-language notes; month-by-month charts of demand (applications and enquiries) and results (people placed and clients won), with hover details and a table view; the hiring funnel; where applications come from; and the busiest vacancies.
- **Check before you do it:** in the team portal, the employer portal, the job seeker portal and the applicant page, a short box now says what is about to happen (send, delete, publish, approve, move, withdraw and similar), with Continue and Cancel. Deleting is shown in red, with Cancel focused. Each person chooses in the box how often it asks: before important actions (the default), before every change, or never. Pages that already ask (their own confirmation, the website's "Check your changes", the move-stage email) don't ask twice.
- **Who changes settings:** Settings → Users & security → Who changes settings lets an admin set each group to Admins only, Settings managers (the default) or Whole team. Team members see the groups they can't change locked, with a note; the server refuses changes to them. Saving settings now sends only what was changed.
- **Inbox reading pane:** one card with a header bar; the stage sits at the top right beside the name; each person keeps the same avatar colour; list rows show a small CV mark and the stage instead of "Application:".
- **Website page editor made simple:** a page's text (Home page, About Us, Company, Search & sharing and the other page texts) opens with the parts of the page on the left, only the chosen part's fields in the middle, and a live preview on the right. Click anything in the preview to go straight to its field; the field you are typing in lights up in the preview. Search & sharing previews as a Google result, with a character count.
- **Harder to change the wrong thing:** changed fields are marked in orange with their own *Undo*, and parts with changes get a dot. Links, phone versions and photo descriptions sit under *More options*. *Save draft* and *Save and publish* first show **Check your changes**: every change as before → after, each with *Show me*. This applies to every website document, collections included.
- **Overview without the long scroll:** under the numbers and quick actions, the cards (Needs you now, Recruitment, Submissions, Pipeline, Topics, Team) are a short list on the left, each with its count, and the one you pick shows on the right. The Overview remembers your choice; on phones the list becomes a row of chips.
- **Emails & templates is one screen.** Confirmations, reply templates, candidate emails and stage emails share one editor. The list on the left folds by kind, so only one kind is open at a time; the email you pick opens on the right. Every email has **Edit / Preview**: the preview shows the finished email with sample details, the sender and the company signature. The offer letter (Hiring process → Offers & onboarding) uses the same editor.
- **Fill-ins in plain words:** under each email, buttons such as *+ First name*, *+ Vacancy* or *+ Their application page* put the right fill-in where the cursor is.
- **As many emails as you need:** up to 50 reply templates for each form (was 15), and up to 10 extra versions of each stage email (*+ Another version of this email*). When you move an application, you choose which version to send.
- **Settings are grouped by what you come to do**, and the home page, the list down the side of the Settings page and the menu search all use the same groups:
  - *Everyday:* General · Inbox & forms (website forms, assignment, follow-ups, team alerts) · Emails & templates (confirmations, reply templates, candidate and stage emails) · Hiring process (stages, job options, approval, application form, screening, interviews, scorecard, offers).
  - *AI and portals:* AI assistant · Employer & job seeker portals.
  - *Technical:* Email connection · Users & security · API & integrations · Privacy & data (candidates' privacy, data retention, system).
  - *Find a setting* searches every part by name and common words (for example "password", "WhatsApp", "rejection email") and opens it directly. Addresses can name a part: `#/settings/emails/stagemails`.
  - Old addresses (`#/settings/recruitment`, `/messages`, `/workflow`) still open the right group, and every "Settings → …" hint in the portal uses the new names.
- **One sign-in for everyone.** The sign-in page has one form: email or username, and password. If they open more than one side (team, employer, job seeker), a *Continue as* popup asks which. The employer and job seeker sign-in card works the same way. Each side still signs in through its own checks, lock-outs and records.
- **Settings → Portals → AI & messaging** (admins): what every employer may use, and how far.
  - AI: on or off; reading job adverts; how far each assistant task may go; always asking before emailing candidates; a daily limit; the tone, and whether employers may choose their own.
  - Messages to candidates, WhatsApp and SMS alerts (which channels and events), the daily summary, quiet hours (and whether employers set their own), and which preview sections employers see.
  - The WhatsApp (Business Cloud API) and SMS (Africa's Talking or Twilio) connection, with keys stored encrypted and a test message.
  - The employer portal follows these: switched-off parts say so or disappear, and choices stay inside the limits. Reading adverts with AI and messaging candidates are refused by the server when switched off.
- Menu groups open one at a time by default: opening one closes the others, and going to a page opens its group.
- The team's menu is simpler: 5 groups instead of 7, and no link repeated.
  - **Reports** has two links: *Reports & analytics* (website, enquiries, recruitment, team performance and exports are tabs at the top of that page) and *Activity log* (with a switch to *Security events*). The Audit group is gone.
  - **Settings** is one link. Its groups are the cards and tabs on the Settings page. Employer plans and demo accounts are under *Admin → Portals* only.
  - **Contacts** is one link; Companies opens from the Contacts page.
  - **Portal pages** is part of *Portal settings*; old links land there.
  - Shorter names in Recruitment: *Pipeline*, *Screening*, *Interviews*, *Offers*.
- One portal at one address for the team, employers and job seekers. Every sign-in screen offers the same three choices (Job seeker, Employer, Team), and the old `/client` and `/account` links still work.
- Admins have a new Portals section:
  - **Accounts:** every job seeker and employer account, with Open as them, Send sign-in link, Pause and Delete.
  - **Portal pages:** switch pages off or rename them, for everyone or for one company.
  - **Employer plans** and **Demo accounts**.
- **Settings → Portals** (admins) manages, from one place, the settings employers and job seekers have under Settings in their own portal: each company's logo, details, email signature, hiring inbox, report emails and pages; what each employer person is emailed about; job seekers' job alerts; and the portal pages.
- *Open as them* lets an admin see and use someone's portal as they do. A banner shows it, everything done is logged with the admin's name, and the person's password and account stay theirs.
- On phones, the team sign-in uses the full width.
- Portal Settings is split into tabs: Email, Alerts, Messages, Templates, Assignment, Website, Data & privacy, and System.
  - **Email:** choose how mail is sent, with a test email. The options are your own mailbox over SMTP (such as a cPanel mailbox), Resend, Brevo or test mode. Keys and passwords are stored encrypted.
  - **Receiving:** checks the reply domain's mail records, shows the last reply, and lets you set where unknown mail is forwarded.
  - **Data & privacy:** optional automatic deletion of finished submissions and CV files.
  - **Website and System:** connection and health details.
- The portal Overview is simpler: the headline, four tiles, Needs you now, the chart, what people ask about, the pipeline and the team table.
- Fonts: headings, the wordmark and labels use Plus Jakarta Sans, and body text uses Inter. Both are variable fonts bundled with the site, replacing the Lora serif headings.
- The Careers page shows open jobs published in the portal (when `VITE_CRM_API` is set). Apply opens the CV form with the job chosen, and the application is linked to the job.
- Both forms report anonymous view, start and send counts to the portal for the form funnel. No personal details are sent.
- Portal:
  - A minimal side menu (collapsible), a top bar with search (press `/`) and an account menu, and the same fonts as the site.
  - Jobs: create, open and close vacancies; see applications per job.
  - Analytics: a form funnel per form and page.
  - Automatic assignment rules and taking turns, with an email to the new owner.
  - Bulk assign, move and follow-up; an owner filter; owners are chosen from the team list.
  - A simpler Overview.
  - Names and other one-line fields are stripped of HTML tags when a form arrives.
- The CV form on the Careers page sends the CV file and details straight to the team when the portal is connected (`VITE_CRM_API`). The candidate gets a reference such as CV-1043 and a confirmation email. Only PDF and Word files up to 5 MB are accepted. Without the portal, the form still opens an email draft.
- The CRM is now the Avenyra Portal, redesigned around the website forms:
  - An Overview page shows who is waiting for a reply, follow-ups due, typical first-reply time, submissions per day, what people ask about, the pages forms are sent from, and the pipeline for each form.
  - Sections for all submissions, the Contact form and CV submissions, with filters by enquiry type or career field.
  - Each submission shows one-click stages (CVs use Screening, Shortlisted and Placed), reply templates, Call, WhatsApp and Email buttons, quick follow-up dates, CV download, and earlier submissions from the same person.
  - It works on phones, with a bottom tab bar.
- The portal has personal accounts instead of one shared password:
  - Each person signs in with their work email and own password.
  - "Forgot password?" emails a single-use reset link.
  - Admins invite people from a Users page; each new person chooses their own password from the invite link.
  - Roles are Admin and Staff, and admins can deactivate accounts.
  - Changing or resetting a password signs that account out everywhere.
  - Replies, notes and history are signed with the account's name.
  - The first admin is created on a one-time setup screen with the `SETUP_KEY` secret.
- Portal Settings page for admins:
  - Change the sender name and address, who gets alerts (per form) and the daily digest.
  - Set the reply-time target and the reply time promised to senders.
  - Edit the wording of the confirmation emails, with a live preview and a test email, and the signature.
  - Edit the reply templates.
  - No redeploy needed.
- The portal Overview has a new look:
  - A light canvas with a large headline figure, compared with the previous period (7, 30 or 90 days).
  - Highlight tiles: most replies, waiting longest, needs reply, first reply and win rate.
  - Where submissions came from, what people ask about, pipeline bars, submissions per day or week, and a team table with replies, first-reply time and wins.
- Planned features are shown in the portal: a "Coming next" card on the Overview, a Coming next page (Next / Planned / Exploring), and "Soon" entries in the menu for job postings, the insights editor and funnel analytics.
- The privacy policy says that CVs sent through the form are stored in the private portal.
- Phone and tablet menu: a drawer slides in from the left over a dimmed page, with the pages, Contact Us and Request a Consultation, and the phone number and email. The X, a tap outside, Escape or any link closes it. Keyboard focus moves into the drawer and stays there until it closes, and the page behind does not scroll.
- The two home page hero buttons stay side by side at every width. On phones and small laptops they read "Discuss Your Needs" and "Our Solutions".
- On tablets and phones the home page services card can be swiped left or right to change pillar. A "2 / 4" counter with previous and next buttons sits in its corner, and the tab row above scrolls to keep the selected pillar in the middle.
- On phones the footer's Services and Company lists fold under their headings. Get in Touch stays open.
- On tablets and phones the home page industries are a slideshow: swipe through them or use the arrows, with dots showing where you are. Each slide shows its full description. Desktop keeps the photo grid.
- On phones the home page shows the latest insight as a full card and the next two as compact rows.
- The careers buttons on the home page and the Careers page stay side by side. On phones they read "View Jobs" and "Submit CV", and "Submit CV" and "Opportunities". Paired buttons on phones are equal widths.
- On phones How We Work shows its four stages as a compact two-by-two grid, and the Why Avenyra Global list puts each number beside its title with the text full width below, so both sections take far less scrolling.
- On phones the home hero has a lighter look: soft orange and purple glows with a faint dot grid, "in Kenya." in an orange-to-purple gradient, and the "Serving businesses, institutions, NGOs and people seeking work" line in a frosted pill. Who We Are has a shorter photo, and its three principles sit in one grouped card.
- Buttons are a minimal pair: flat brand orange with white text for the main action, and a translucent button with a thin night-purple outline for the second. No shadows.
- The header has one button, Request a Consultation. Contact Us is a menu link, in the header and the phone menu.
- On the Careers page the jump links are quiet text tabs that stay under the header while you scroll, underlining the section in view.
- The Careers page puts jobs first. Jump links under the opening lead to Jobs, Register your CV, How it works and Career fields. Each vacancy is a card with its field, location, employment type, closing date and an Apply button; while none are published, a clear notice points to CV registration. Vacancies are added in `src/content/jobs.ts`. On phones the opening photo and the CV form photo are left out so the jobs come up sooner, and the career fields sit in two columns.
- On phones the home page drops photos that only repeat the text beside them: the small inset photo in Who We Are, the small photo and "One partner" card beside the team photo, and the careers photo collage. "More about Avenyra Global" is a full-width bar under the principles.
- On phones the "People. Potential. Progress." strip shows its four areas as a two-by-two set of chips instead of a dotted line that wrapped unevenly.
- Section labels are marked with a small orange dot instead of a short line, and the home page label reads "Human Capital · Workforce · Technology Advisory · Kenya".

### Added
- Avenyra CRM (`crm/`), a free Cloudflare Worker for the Contact form. Each enquiry is saved with a reference (AVG-1042), the visitor gets a confirmation email and the team an alert. The team answers from the dashboard or by replying to the alert in their own mailbox; the visitor's replies come back into the same thread. Statuses, owners, follow-up dates, internal notes, a daily digest and CSV export. Setup in `crm/README.md`.
- The Contact form sends to the CRM when the site is built with `VITE_CRM_API`, showing the reference on the page; until then it keeps opening an email draft. The privacy policy describes how enquiries are stored.
- Search and AI visibility: `llms.txt`, a plain summary of the services, industries, careers and insights for AI assistants; a robots file that names the main search and AI crawlers as welcome; and sitemap dates that follow each article's own date.
- Structured data for the About, Industries, Careers and Insights pages; vacancies are marked up as job postings for Google's job search; services, articles and the website point to one organisation record with its contact details and service catalogue.

### Fixed
- Long article titles no longer get cut off in search results (the site name is left off when a title would pass 60 characters), and the Terms and "page not found" descriptions are full sentences.
- The header stays at the top of the screen while scrolling, as intended. A page-wide overflow setting had been stopping it from sticking.
- Industry descriptions are no longer cut off when they appear on hover, and the "One partner" card beside the team photo grows to fit its text on small phones.
- The home page services section is shorter: the photo panel fits four pillars instead of eight services, the heading sits on two lines beside its introduction, and the label and link over the photo are easier to read.

## [1.5.0] "Fourteen Falls" - 2026-11-16

### Changed
- Section labels and small tags use Plus Jakarta Sans (the logo typeface) instead of a typewriter font. When a label wraps on a phone, its leading line stays level with the first line.
- Colours follow the brand hierarchy. Signal orange is kept for primary buttons and small accents such as section labels. Links, icons and secondary hovers are periwinkle. Button text and hover states are night purple. Dividers and borders are soft periwinkle. Magenta marks the newest release. Off-palette light oranges on dark panels are replaced with soft periwinkle.

## [1.4.0] "Elgon" - 2026-11-16

### Changed
- Services are organised as four pillars: Global Workforce Solutions (with partner-enabled EOR support), Remote Staffing & Managed Workforce, Human Capital & HR Solutions, and Workforce Technology & Transformation. The eight existing services stay, each with its own page, grouped beneath their pillar.
- Home page: the services tabs show the four pillars with three key services each, the hero panel offers the three entry points, and the heading reads "Four integrated workforce solutions. One Kenya-based partner."
- Our Services: new opening, three entry links (Recruit Talent in Kenya, Build a Remote Team, Establish Workforce Operations in Kenya) above the pillars.
- Enquiry form: choose a pillar or "Help me choose", plus roles, number of people, team location and intended start date. Pillar pages preselect their pillar.
- Footer: the call to action reads "Ready to build your team in Kenya?" and the Services column lists the pillars and Recruitment.

### Added
- A page for each pillar, including the new Workforce Technology & Transformation pillar with its own photos.
- Link-preview images and structured data for the four pillar pages.

## [1.3.0] "Diani" - 2026-11-16

### Added
- Release names: every version is named after a Kenyan place, A to Z. The footer shows the version and its name, linking to a new What's New page.

### Changed
- New home page hero: "Build and manage high-performing teams in Kenya.", with the Human Capital, Workforce and Technology Advisory label, a new introduction, and "Discuss Your Workforce Needs" and "Explore Our Solutions" buttons.
- Headings across the site use the Lora serif, and section labels use IBM Plex Mono with a short leading rule instead of a dot. The logo keeps its own typeface.
- Main buttons are the brand orange with dark text, brighter and still high contrast.
- Link-preview images use serif titles, and the home preview shows the new headline.
- Photography now mostly shows African professionals: new photos for payroll, HR advisory, temporary staffing, benefits, banking, healthcare, manufacturing and logistics, hospitality and SMEs, plus office and team photos for the page sections.
- Every photo is used for one purpose only (a service, industry or article photo appears only with that item). `node scripts/check-photos.mjs` checks this.
- Career fields on the Careers page are icon cards with typical roles, instead of reusing industry photos.
- People photos in tiles are framed a little higher so faces stay in view.

### Removed
- The "People at Work" photo gallery on About Us and the scrolling photo ribbon on the home page, which repeated photos used elsewhere.
- The small face avatars under the home page buttons.

### Fixed
- The vision and mission cards on About Us are about half as tall: the photos are now short banners.
- Service photos on Our Services and the industry shortcuts keep their intended shape instead of showing at full photo height.

## [1.2.0] "Chalbi" - 2026-11-08

### Added
- Visit statistics with GoatCounter (anonymous, no cookies, no consent banner). Counts every page view, including moves between pages, and these actions: consultation and contact buttons, "Discuss this service", CV links, phone, email and WhatsApp clicks, and enquiry and CV form submissions (only the chosen category is recorded).
- Privacy Policy explains the visit statistics.

## [1.1.0] "Baringo" - 2026-11-08

Faster pages, better search results and link previews, and accessibility fixes.

### Added
- Floating return-to-top button on every page, with a ring that fills as you scroll. On desktop it floats at the middle of the right edge with a "Back to top" label on hover; on phones it sits in the bottom corner.
- Every page is prerendered to real HTML, so content shows before scripts load and search engines read each page in full.
- Each page has its own title, description, canonical address and link-preview image for WhatsApp, LinkedIn and X.
- Structured data for search engines: the company, each service, each article and breadcrumbs.
- `sitemap.xml` and `robots.txt`.
- 21 branded link-preview images and a 512px logo for search results and home-screen icons.

### Changed
- Photos are served as responsive WebP in three sizes, so phones download much smaller files. Every photo has its size set, so the layout no longer jumps while images load.
- The main photo at the top of each page loads first; the rest load as you scroll.
- Sections below the first screen are laid out only as they come near the screen, which roughly halves the browser's work while a page first loads.
- Industry tiles on the home page now fill three complete rows.

### Fixed
- Pages such as `/services/payroll-management` opened directly no longer return a "not found" status.
- Small orange text (section labels, "Learn more" links) now meets contrast guidelines.
- The logo link's accessible name now matches its visible text.
- Links to a section (for example an industry from the home page) land just below the header instead of 90px lower.

## [1.0.0] "Amboseli" - 2026-11-08

First release.

### Added
- Home page: hero with the "How we support you" panel, the eight services as tabs beside a crossfading photo, a photo ribbon, why Avenyra Global, industry photo tiles, how we work, careers and insights.
- About, Services, eight service detail pages, Industries, Careers, Insights with topic filters, article pages, Contact, Privacy Policy and Terms.
- Enquiry and CV registration forms that prepare an email to Avenyra Global.
- 29 workforce photographs matched to each service, industry and article.
