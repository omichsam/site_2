import { useEffect, useState } from 'react'
import { CRM_API } from '../lib/portal'

type Down = { message: string; until: string | null }

/**
 * The portal's System → Maintenance can take the website down while it is updated. The page asks the
 * portal once on load; when the website (or everything) is down, the message covers the page. Without
 * VITE_CRM_API, or if the portal can't be reached, the site shows as usual.
 */
export default function Maintenance() {
  const [down, setDown] = useState<Down | null>(null)
  useEffect(() => {
    if (!CRM_API) return
    const ctrl = new AbortController()
    fetch(`${CRM_API}/api/status`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { down?: Record<string, Down> } | null) => setDown(d?.down?.site ?? d?.down?.all ?? null))
      .catch(() => {})
    return () => ctrl.abort()
  }, [])
  useEffect(() => {
    if (!down) return
    document.documentElement.style.overflow = 'hidden'
    return () => { document.documentElement.style.overflow = '' }
  }, [down])
  if (!down) return null
  const until = down.until ? new Date(down.until).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
  return (
    <div className="mt-site" role="alertdialog" aria-modal="true" aria-labelledby="mt-site-h">
      <div className="mt-site-card">
        <img src={`${import.meta.env.BASE_URL}brand/avenyra-logo.png`} alt="Avenyra Global" width={150} height={50} onError={(e) => { e.currentTarget.style.display = 'none' }} />
        <h1 id="mt-site-h">We’ll be right back</h1>
        <p>{down.message || 'We’re making some improvements. Please come back shortly.'}</p>
        {until ? <p className="mt-site-until">Expected back by {until}.</p> : null}
        <button type="button" onClick={() => window.location.reload()}>Try again</button>
      </div>
    </div>
  )
}
