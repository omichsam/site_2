// Writes the site's built-in content to crm/src/site-defaults.json, plus the list
// of photos in public/images, so the portal's editors start from what the site
// shows today. Run with `npm run cms:defaults` after changing src/content/*.ts.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { siteDefaults, archivable } = await import(pathToFileURL(path.join(root, 'dist-server', 'defaults', 'cms-defaults.js')).href)
const sizes = JSON.parse(await fs.readFile(path.join(root, 'src', 'content', 'imageSizes.json'), 'utf8'))
const images = (await fs.readdir(path.join(root, 'public', 'images')))
  .filter((f) => /\.jpe?g$/i.test(f))
  .sort()
  .map((f) => ({ path: `/images/${f}`, thumb: `/images/opt/${f.replace(/\.jpe?g$/i, '')}-480.webp`, size: sizes[f.replace(/\.jpe?g$/i, '')] ?? null }))
const out = path.join(root, 'crm', 'src', 'site-defaults.json')
await fs.writeFile(out, `${JSON.stringify({ docs: siteDefaults, images, archivable }, null, 1)}\n`)
console.log(`site defaults: ${Object.keys(siteDefaults).length} parts, ${images.length} library photos → ${path.relative(root, out)}`)
