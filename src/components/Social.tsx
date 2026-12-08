import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import b from '../styles/blocks.module.css'
import { settings, socialLinks, whatsappHref } from '../content/settings'

const NAMES: Record<string, string> = { linkedin: 'LinkedIn', facebook: 'Facebook', x: 'X', instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok' }

// Simple outline marks, drawn at 18px.
const PATHS: Record<string, string> = {
  linkedin: 'M6.5 9.5v8M6.5 6.5v.01M10.5 17.5v-4.5a2.5 2.5 0 0 1 5 0v4.5M10.5 9.5v8',
  facebook: 'M14.5 7.5H13a2 2 0 0 0-2 2V20M8.5 12.5h6',
  x: 'M5 5l14 14M19 5 5 19',
  instagram: 'M7.5 4h9A3.5 3.5 0 0 1 20 7.5v9a3.5 3.5 0 0 1-3.5 3.5h-9A3.5 3.5 0 0 1 4 16.5v-9A3.5 3.5 0 0 1 7.5 4ZM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM16.8 7.2v.01',
  youtube: 'M4 8.5c0-1.7 1.2-3 2.8-3.1C8.5 5.2 10.2 5 12 5s3.5.2 5.2.4C18.8 5.5 20 6.8 20 8.5v7c0 1.7-1.2 3-2.8 3.1-1.7.2-3.4.4-5.2.4s-3.5-.2-5.2-.4C5.2 18.5 4 17.2 4 15.5v-7ZM10.5 9.5v5l4-2.5-4-2.5Z',
  tiktok: 'M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5M14 4c.4 2.3 2 4 4.5 4.3',
}

const Icon = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)

/** Links to the social profiles set in the portal. Nothing when none are set. */
export function SocialLinks() {
  if (!socialLinks.length) return null
  return (
    <ul className={b.social} aria-label="Follow us">
      {socialLinks.map(({ network, url }) => (
        <li key={network}><a href={url} target="_blank" rel="noopener noreferrer me" aria-label={NAMES[network]} title={NAMES[network]}><Icon d={PATHS[network]} /></a></li>
      ))}
    </ul>
  )
}

/**
 * The social links floating at the side of the page, as set in the portal (Site settings → Social
 * links): which side, the home page or every page, and phones or not. Visitors can fold it away;
 * it stays folded for the rest of their visit.
 */
export function SocialRail() {
  const { pathname } = useLocation()
  const bar = settings.socialBar
  const [folded, setFolded] = useState(false)
  useEffect(() => { try { setFolded(sessionStorage.getItem('avg-social-folded') === '1') } catch { /* private mode */ } }, [])
  if (!bar?.enabled || !socialLinks.length) return null
  if (bar.pages !== 'all' && pathname !== '/') return null
  const fold = (v: boolean) => { setFolded(v); try { sessionStorage.setItem('avg-social-folded', v ? '1' : '0') } catch { /* private mode */ } }
  const side = bar.side === 'left' ? b.railLeft : b.railRight
  return (
    <aside className={`${b.rail} ${side} ${bar.phones ? b.railPhones : ''} ${folded ? b.railFolded : ''}`} aria-label={bar.label || 'Follow us'}>
      {folded ? (
        <button type="button" className={b.railOpen} onClick={() => fold(false)} aria-label={`Show: ${bar.label || 'Follow us'}`} title={bar.label || 'Follow us'}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="M8.3 10.8l7.4-4.4M8.3 13.2l7.4 4.4" /></svg>
        </button>
      ) : (
        <>
          <ul>
            {socialLinks.map(({ network, url }) => (
              <li key={network}><a href={url} target="_blank" rel="noopener noreferrer me" aria-label={NAMES[network]} title={NAMES[network]}><Icon d={PATHS[network]} /></a></li>
            ))}
          </ul>
          <button type="button" className={b.railFold} onClick={() => fold(true)} aria-label="Hide the social links" title="Hide">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 12h12" /></svg>
          </button>
        </>
      )}
    </aside>
  )
}

/** A floating WhatsApp button when a WhatsApp number is set. */
export function WhatsAppButton() {
  const n = settings.contact.whatsapp
  if (!n || !/\d{8,}/.test(n.replace(/\D/g, ''))) return null
  return (
    <a href={whatsappHref(n)} className={b.whatsapp} target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp" title="Chat on WhatsApp">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20Z" /><path d="M9 9.5c.3 2.3 2.2 4.3 4.6 4.8l1-1.1 1.9.9c-.2 1-1 1.7-2 1.7A6.5 6.5 0 0 1 8 9.3c0-1 .7-1.8 1.7-2l.9 1.9L9 9.5Z" />
      </svg>
    </a>
  )
}
