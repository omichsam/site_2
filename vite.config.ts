import react from '@vitejs/plugin-react'
import { existsSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

// The content pulled from the portal just before the build (scripts/pull-content.mjs). A list published
// there replaces the built-in one whole, so the built-in one needn't be sent to visitors as well.
const pulled = new URL('./src/content/cms.json', import.meta.url)
const docs = (existsSync(pulled) ? JSON.parse(readFileSync(pulled, 'utf8')).docs : null) ?? {}
const published = Object.fromEntries(['services', 'pillars', 'industries'].map((k) => [`__PUBLISHED__.${k}`, String(Array.isArray(docs[k]))]))

// Served from the domain root by default. scripts/build-pages.mjs sets
// BASE_PATH (for example /site_2/) for a GitHub Pages project build.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    ...published,
  },
  plugins: [react()],
  build: {
    // dist/.vite/manifest.json: which files each page needs, for the prerender to link them.
    manifest: true,
    rolldownOptions: {
      output: {
        // React and the router in a file of their own. They change only when they are updated, so
        // browsers keep them across publishes; the site's own code and text are a much smaller file.
        // Each page is a file of its own too (src/lib/lazyPage.ts).
        codeSplitting: { groups: [{ name: 'react', test: /node_modules[\\/].*\.[cm]?js$/ }] },
      },
    },
  },
})
