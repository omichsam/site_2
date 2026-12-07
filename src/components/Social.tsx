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
