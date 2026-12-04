# Changelog

All notable changes to this site are recorded here, following [Semantic Versioning](https://semver.org/) and the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

Each release is also named after a place in Kenya, in alphabetical order (see [docs/VERSIONING.md](docs/VERSIONING.md)). The name is shown in the footer and on the What's New page.

## [Unreleased]

### Changed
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
