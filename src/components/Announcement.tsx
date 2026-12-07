import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import b from '../styles/blocks.module.css'
import { settings } from '../content/settings'

const TONE: Record<string, string> = { brand: b.announceBrand, dark: b.announceDark, warning: b.announceWarning }

// The bar above the header (Website → Site settings → Announcement). A visitor
// can close it; it stays closed for that message until the text changes.
export default function Announcement() {
  const a = settings.announcement
  const key = `announce:${a.text}`
  const [closed, setClosed] = useState(false)
  useEffect(() => {
    try { if (localStorage.getItem('announce-closed') === key) setClosed(true) } catch { /* private mode */ }
  }, [key])
  if (!a.enabled || !a.text || closed) return null
  const link = a.linkLabel && a.linkUrl
    ? (a.linkUrl.startsWith('/') ? <Link to={a.linkUrl}>{a.linkLabel}</Link> : <a href={a.linkUrl} target="_blank" rel="noopener noreferrer">{a.linkLabel}</a>)
    : null
  return (
    <div className={`${b.announce} ${TONE[a.tone] ?? b.announceBrand}`} role="region" aria-label="Announcement">
      <div className={b.inner}><span>{a.text}</span>{link}</div>
      <button
        type="button"
        className={b.announceClose}
        aria-label="Close announcement"
        onClick={() => { setClosed(true); try { localStorage.setItem('announce-closed', key) } catch { /* ignore */ } }}
      >×</button>
    </div>
  )
}
