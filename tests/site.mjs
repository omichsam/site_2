// Serves the built website (dist/) the way cPanel does, for the tests: folders by their index.html,
// anything unknown gets 404.html with status 404. Nothing leaves this computer: the tests block
// every other address.
import { createServer } from 'node:http'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, normalize, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const dist = resolve(fileURLToPath(new URL('../dist', import.meta.url)))
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.xml': 'application/xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json',
}

/** The file in dist/ for an address, or null. */
export function fileFor(pathname) {
  const file = normalize(join(dist, decodeURIComponent(pathname)))
  if (file !== dist && !file.startsWith(dist + sep)) return null
  if (!existsSync(file)) return null
  if (!statSync(file).isDirectory()) return file
  const index = join(file, 'index.html')
  return existsSync(index) ? index : null
}

export async function serve() {
  if (!existsSync(join(dist, 'index.html'))) throw new Error('No website build in dist/: run npm run build first.')
  const server = createServer((req, res) => {
    const file = fileFor(new URL(req.url, 'http://localhost').pathname)
    const send = file ?? join(dist, '404.html')
    res.writeHead(file ? 200 : 404, { 'content-type': TYPES[extname(send)] ?? 'application/octet-stream' })
    res.end(readFileSync(send))
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close() } }
}

/** Every page in the build, as addresses: /, /about/, /services/payroll-management/… */
export function builtPages() {
  return readdirSync(dist, { recursive: true })
    .filter((f) => /(^|[\\/])index\.html$/.test(f))
    .map((f) => `/${relative(dist, dirname(join(dist, f))).split(sep).join('/')}/`.replace('//', '/'))
    .sort()
}
