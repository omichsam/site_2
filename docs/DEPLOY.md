# Deploying

Every push to `main` runs the **Deploy** workflow (`.github/workflows/deploy.yml`):

| Part | Where it goes | How |
|---|---|---|
| Website | cPanel on Host Pinnacle, folder `public_html` | Built on GitHub, then uploaded over SFTP (rsync over SSH) when the `CPANEL_SSH_*` secrets are set, otherwise over FTPS. Only changed files are sent. |
| Portal (`crm/`) | Cloudflare Workers, at `avenyra-crm.avenyra-crm.workers.dev` | Database updates, then deploy. Skipped until a Cloudflare token is added. |

You can also run it by hand: **Actions → Deploy → Run workflow**.

The day-to-day routine:

1. Work on a branch.
2. Open a pull request.
3. Merge it into `main`.

The live site updates about two minutes after the merge.

## One-time setup

### 1. Create an FTP account in cPanel

1. Sign in to cPanel at Host Pinnacle (`https://avenyraglobal.com:2083`, or from the Host Pinnacle client area).
2. Open **Files → FTP Accounts**.
3. Create an account, for example `deploy@avenyraglobal.com`.
4. Give it a strong password.
5. Set **Directory** to your home folder (`/home/<cpanel-user>`), so it can reach `public_html`.
6. Note the **FTP server**, usually `ftp.avenyraglobal.com`. If the domain doesn't point at the server yet, use the server hostname from your Host Pinnacle welcome email instead.

Port 21 with explicit TLS (FTPS) is used. Host Pinnacle's cPanel supports it, so passwords never travel in plain text.

### 1b. Optional, recommended: upload over SFTP instead

FTPS sometimes times out from GitHub's servers, mostly when two deploys follow each other. SFTP (over SSH) avoids that. The deploy uses SFTP as soon as the `CPANEL_SSH_*` secrets below are set, and FTPS until then.

1. **SSH access.** In cPanel, open **Security → SSH Access**. If it isn't there, ask Host Pinnacle support to turn on SSH for the account, and ask which **port** it uses (often 22, sometimes 2222 or 21098). SFTP uses the main cPanel account; FTP accounts such as `deploy@…` can't use it.
2. **A key for the deploy.** On your computer, run `ssh-keygen -t ed25519 -f avenyra_deploy -N ""`. That makes two files: `avenyra_deploy` (private) and `avenyra_deploy.pub` (public).
3. **Allow the key.** In cPanel, go to **SSH Access → Manage SSH Keys → Import Key**. Paste the contents of `avenyra_deploy.pub`, then **Manage → Authorize**.
4. **Try it:** `ssh -i avenyra_deploy -p <port> <cpanel-user>@<server> "rsync --version"`. It should print a version. If `rsync` isn't found, tell your developer: the upload uses it.
5. **The server's key:** `ssh-keyscan -p <port> <server>`. Copy the lines it prints, for `CPANEL_SSH_KNOWN_HOSTS`.
6. Add the secrets below. Then delete `avenyra_deploy` from your computer, or keep it in a password manager.

### 2. Add the secrets and variables in GitHub

In the repository on GitHub, open **Settings → Secrets and variables → Actions**.

**Secrets:**

| Name | Value |
|---|---|
| `CPANEL_FTP_SERVER` | `ftp.avenyraglobal.com`, or the server hostname |
| `CPANEL_FTP_USERNAME` | `deploy@avenyraglobal.com` |
| `CPANEL_FTP_PASSWORD` | the FTP account password |
| `CPANEL_SSH_HOST` | optional, for SFTP. The server name, for example `avenyraglobal.com` or the server hostname. |
| `CPANEL_SSH_USER` | optional, for SFTP. The main cPanel username (not `deploy@…`). |
| `CPANEL_SSH_PORT` | optional, for SFTP. The SSH port. The default is 22. |
| `CPANEL_SSH_KEY` | optional, for SFTP. The whole contents of the private key file `avenyra_deploy`. |
| `CPANEL_SSH_KNOWN_HOSTS` | needed for SFTP. The lines from `ssh-keyscan`, so the deploy talks only to your server; without it the SFTP upload stops. |
| `CLOUDFLARE_API_TOKEN` | optional, for the portal. Create it in Cloudflare under **My Profile → API Tokens**, using the "Edit Cloudflare Workers" template plus **D1: Edit**. |
| `CLOUDFLARE_ACCOUNT_ID` | optional, for the portal. Shown on the Cloudflare dashboard's Workers page. |

**Variables:**

| Name | Value |
|---|---|
| `SITE_URL` | `https://avenyraglobal.com`, used for links, the sitemap and search results. This is also the default. |
| `CRM_API` | `https://avenyra-crm.avenyra-crm.workers.dev`, the portal's address. `crm.avenyraglobal.com` is not set up (it has no DNS record); if it is added later, change this and the address in the Content-Security-Policy in `public/.htaccess` together. |
| `TURNSTILE_SITEKEY` | optional, the Cloudflare Turnstile site key |
| `CPANEL_DIR` | optional. The default is `public_html/`. Use, for example, `public_html/staging/` to test in a subfolder. |

**Optional extra safety:** under **Settings → Environments → production**, require a reviewer. Every deploy then waits for approval.

### 3. Point the domain

**If the domain uses Host Pinnacle's nameservers,** nothing changes. The site is served by cPanel.

**If you also run the portal on Cloudflare,** do this instead:
1. Move the nameservers to Cloudflare (`crm/README.md`, step 1).
2. Keep an **A record** for `avenyraglobal.com` and `www` pointing at your Host Pinnacle server's IP address, which is shown in cPanel under **Server Information**.
3. Keep the mail (MX) records for your cPanel mailboxes as they are.

### 4. HTTPS

In cPanel, open **Security → SSL/TLS Status** and run **AutoSSL** for the domain. `.htaccess` then sends every visitor to `https://avenyraglobal.com`.

## Publishing from the portal

Content edited in the portal (**Website**) reaches the site through this same workflow:

1. Pressing **Publish** in the portal starts **Deploy** on GitHub. It needs a GitHub token saved under **Website → Publishing** (see `crm/README.md`).
2. Before building, `scripts/pull-content.mjs` downloads the published content into `src/content/cms.json`, and uploaded images into `public/media/`. Neither is committed.
3. The site is built and uploaded as usual.

Set the repository variable `CRM_API` (or `CMS_API`) to the portal's address. If that address is set but can't be reached, the build stops, so the live site never loses its edited content.

## What the website build contains

`npm run build` downloads the content published in the portal, type-checks the site, bundles it, and prerenders every page to `dist/<page>/index.html`, plus:
- `404.html`, `sitemap.xml`, `robots.txt` and `llms.txt`
- `.htaccess`, from `public/.htaccess`, which sets:
  - HTTPS and the address without www
  - the 404 page
  - a one-year cache for hashed assets
  - security headers
  - compression

Nothing has to run on the server: no Node.js, no database.

## If a deploy fails

Open **Actions → the failed run**, and read the red step.
- **Install or Build:** the same error appears when you run `npm run build` on your computer. Fix it and push again.
- **Upload to cPanel:**
  - `530 Login incorrect`: check the FTP username, which is the full `name@domain`, and the password.
  - A timeout: check `CPANEL_FTP_SERVER`. Some hosts need the server hostname rather than `ftp.<domain>`.
- **Portal:** check `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and that `crm/wrangler.toml` has the real `database_id`.

To undo a bad release, revert the commit on GitHub (or `git revert`) and push. The previous version is deployed again.
