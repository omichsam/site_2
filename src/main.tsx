import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App, { preloadPage } from './App.tsx'
import { ROUTER_BASENAME } from './lib/asset.ts'
// Fonts are bundled with the site rather than loaded from Google Fonts.
// Variable fonts: every weight from one file each. Plus Jakarta Sans for
// headings, the wordmark and labels; Inter for reading text.
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/plus-jakarta-sans/wght.css'
// Playfair Display: page and section headings, matching the serif of the Avenyra wordmark.
import '@fontsource-variable/playfair-display/wght.css'
import './index.css'
import { niceSelects } from './lib/niceSelect'
import { reportErrors } from './lib/portal'

// Drop-down lists styled the same in Firefox and Safari as in Chrome and Edge (lib/niceSelect.ts).
niceSelects()

// Script errors reach the portal's log (lib/portal.ts); a page whose HTML and script disagree is one too.
const report = reportErrors()

const app = (
  <StrictMode>
    <BrowserRouter basename={ROUTER_BASENAME}>
      <App />
    </BrowserRouter>
  </StrictMode>
)

// Pages arrive as prerendered HTML (scripts/prerender.mjs), so hydrate them, once this page's own
// file has loaded (lib/lazyPage.ts): then the tree matches the HTML at once. In development the
// root is empty, so render from scratch.
const container = document.getElementById('root')!
const base = ROUTER_BASENAME ?? ''
const here = base && location.pathname.startsWith(base) ? location.pathname.slice(base.length) || '/' : location.pathname
if (container.hasChildNodes()) preloadPage(here).catch(() => {}).finally(() => hydrateRoot(container, app, {
  onRecoverableError: (e) => { console.error(e); report?.(`hydration: ${e instanceof Error ? e.message : String(e)}`) },
}))
else createRoot(container).render(app)
