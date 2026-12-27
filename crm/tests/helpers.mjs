// Shared by the API tests: they talk to the local dev server (npm run dev) and its local database.
// Test sessions are marked user_agent 'test' and removed by cleanup().
import { execSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BASE = process.env.CRM_URL || 'http://localhost:8787'
const cwd = fileURLToPath(new URL('..', import.meta.url))

/** Runs SQL on the local D1 database and returns the rows of the last statement. */
export function db(sql) {
  // Through a file: quotes in values would not survive the command line.
  const dir = mkdtempSync(join(tmpdir(), 'crm-test-')), file = join(dir, 'q.sql')
  writeFileSync(file, sql)
  try {
    const out = execSync(`npx wrangler d1 execute avenyra-crm --local --json --file "${file}"`, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString()
    const res = JSON.parse(out)
    return res[res.length - 1]?.results ?? []
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
export const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`)

/** Why the API tests can't run here, or '' when they can: the dev server must answer, and must only
 *  log emails (MAIL_PROVIDER=log in .dev.vars), since the tests send invoices and refunds. */
export async function cannotRun() {
  try {
    const r = await fetch(`${BASE}/api/session`, { signal: AbortSignal.timeout(3000) })
    const d = await r.json()
    return d.provider === 'log' ? '' : `the server at ${BASE} sends real email (provider ${d.provider}); set MAIL_PROVIDER=log`
  } catch { return `the dev server is not running at ${BASE} (npm run dev)` }
}

const token = () => randomBytes(32).toString('hex')
const sha = (t) => createHash('sha256').update(t).digest('hex')
const later = () => new Date(Date.now() + 86400e3).toISOString()

/** A signed-in admin (team portal) and an employer manager (employer portal). */
export function sessions() {
  // A test admin of its own, with two-step sign-in marked as on: admins must have it, and the tests
  // sign in by session, not with a code. (tests/two-step.test.mjs covers the codes themselves.)
  // A super admin, so it may also give Website developer (tests/super-admin.test.mjs).
  db(`INSERT OR IGNORE INTO users (id, email, name, role) VALUES (9100, 'test-admin@example.invalid', 'Test Admin', 'admin');
      UPDATE users SET totp_at = COALESCE(totp_at, '2026-01-01T00:00:00Z'), active = 1, super_admin = 1 WHERE id = 9100`)
  const admin = { id: 9100 }
  const employer = () => db(`SELECT id, company_id FROM portal_accounts WHERE kind = 'client' AND status = 'active' AND company_id IS NOT NULL AND client_role != 'viewer' ORDER BY id LIMIT 1`)[0]
  let client = employer()
  if (!client) {
    // An empty database (as in the pull request checks): a test employer of its own.
    db(`INSERT OR IGNORE INTO companies (id, name) VALUES (9100, 'Test Employer Ltd');
        INSERT OR IGNORE INTO portal_accounts (id, kind, email, name, company_id, status) VALUES (9100, 'client', 'test-employer@example.invalid', 'Test Employer', 9100, 'active')`)
    client = employer()
  }
  if (!client) throw new Error('The local database needs an active employer account.')
  const st = token(), ct = token()
  db(`INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip, last_seen_at) VALUES ('${sha(st)}', ${admin.id}, '${later()}', 'test', '127.0.0.1', '${new Date().toISOString()}');
      INSERT INTO portal_sessions (token_hash, account_id, expires_at, user_agent) VALUES ('${sha(ct)}', ${client.id}, '${later()}', 'test')`)
  return {
    companyId: client.company_id,
    staff: { cookie: `crm_session=${st}`, 'x-crm': '1', 'content-type': 'application/json' },
    client: { cookie: `avg_portal=${ct}`, 'x-portal': '1', 'content-type': 'application/json' },
  }
}

/** fetch → [status, json body, response]. */
export const call = (path, headers = {}, method = 'GET', body) => callAt(BASE, path, headers, method, body)
/** The same, at another address of the dev server. */
export async function callAt(base, path, headers = {}, method = 'GET', body) {
  const go = () => fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' })
  // A kept-alive connection the dev server dropped while a slow database step ran: try once more.
  // (On Windows the same drop shows as ECONNABORTED while the request is being written.)
  const r = await go().catch((e) => (['ECONNRESET', 'ECONNABORTED'].includes(e?.cause?.code) ? go() : Promise.reject(e)))
  const type = r.headers.get('content-type') || ''
  const data = type.includes('json') ? await r.json().catch(() => ({})) : {}
  return [r.status, data, r]
}

/** Keeps a settings row as it was, to put back after the test. */
export function keepSettings(...keys) {
  const rows = db(`SELECT key, value FROM settings WHERE key IN (${keys.map(q).join(', ')})`)
  return () => {
    db(`DELETE FROM settings WHERE key IN (${keys.map(q).join(', ')})`)
    for (const r of rows) db(`INSERT INTO settings (key, value) VALUES (${q(r.key)}, ${q(r.value)})`)
  }
}

export function cleanup() {
  db(`DELETE FROM sessions WHERE user_agent = 'test'; DELETE FROM portal_sessions WHERE user_agent = 'test'`)
}
