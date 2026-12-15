// Pages load on demand: each page is its own JavaScript file, fetched when it is first shown.
//
// Unlike React.lazy, a page can be loaded ahead (preload), and once loaded it renders at once,
// without suspending. That matters twice:
// - the browser loads the page it is on before hydrating the prerendered HTML (main.tsx), so
//   hydration finds the same tree the server rendered, with nothing to wait for;
// - the prerender loads every page first (entry-server.tsx), since renderToString can't wait.
// Pages not loaded yet suspend (React's use()), and <Suspense> in App.tsx keeps the current
// page on screen until the next one arrives.
import { createElement, use, type ComponentType } from 'react'

const RELOADED = 'avg-page-reload'
const session = typeof window !== 'undefined' ? window.sessionStorage : null

/** file: the page's source, as Vite's manifest names it, so the prerender can link its CSS and script. */
export type LazyPage<P> = ComponentType<P> & { preload: () => Promise<void>; file: string }

export function lazyPage<P extends object>(load: () => Promise<{ default: ComponentType<P> }>, file: string): LazyPage<P> {
  let Loaded: ComponentType<P> | undefined
  let loading: Promise<void> | undefined
  const preload = () => (loading ??= load().then(
    (m) => { Loaded = m.default; session?.removeItem(RELOADED) },
    (e) => {
      // Usually a tab opened before the site was rebuilt, asking for a file that has since been
      // replaced: load the page afresh, once. (The address already shows the new page.)
      loading = undefined
      if (session && !session.getItem(RELOADED)) { session.setItem(RELOADED, '1'); window.location.reload() }
      throw e
    },
  ))
  function Page(props: P) {
    if (!Loaded) use(preload())
    return createElement(Loaded!, props)
  }
  return Object.assign(Page, { preload, file })
}
