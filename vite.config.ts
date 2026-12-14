import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

// Served from the domain root by default. scripts/build-pages.mjs sets
// BASE_PATH (for example /site_2/) for a GitHub Pages project build.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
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
