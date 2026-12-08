import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import styles from '../styles/site.module.css'
import { ArrowRightIcon, BrandLogo, EnvelopeIcon, PhoneIcon, UserIcon } from './icons'
import { CONTACT, nav } from '../content/company'
import { settings, telHref } from '../content/settings'
import { CRM_API } from '../lib/portal'

// One sign-in for job seekers and employers (they choose on the page); staff have a link there too.
const SIGN_IN = CRM_API ? `${CRM_API}/account` : ''

// Home is reached through the logo, so the desktop menu lists the other pages,
// Contact Us included. The one button is Request a Consultation.
const LINKS = nav.filter((link) => link.href !== '/')
// The drawer lists every page, Home included.
const DRAWER_LINKS = nav

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { pathname } = useLocation()
  const drawerRef = useRef<HTMLElement>(null)
  const burgerRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const close = () => setMenuOpen(false)

  // While the drawer is open: Escape closes it, Tab stays inside it, and the
  // page behind doesn't scroll. Focus moves in on open and back on close.
  useEffect(() => {
    if (!menuOpen) {
      if (wasOpen.current) burgerRef.current?.focus()
      wasOpen.current = false
      return
    }
    wasOpen.current = true
    const drawer = drawerRef.current
    drawer?.querySelector<HTMLElement>('a, button')?.focus()
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') { setMenuOpen(false); return }
      if (event.key !== 'Tab' || !drawer) return
      const items = [...drawer.querySelectorAll<HTMLElement>('a, button')]
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = overflow
    }
  }, [menuOpen])

  // Once the page scrolls, the header gains a soft shadow to lift it off the content.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Close if the screen grows past the phone/tablet layout while open.
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 901px)')
    const onChange = () => { if (wide.matches) setMenuOpen(false) }
    wide.addEventListener('change', onChange)
    return () => wide.removeEventListener('change', onChange)
  }, [])

  return (
    <>
      <header className={`${styles.header} ${scrolled ? styles.headerScrolled : ''}`}>
        <div className={styles.wrap}>
          <nav className={styles.nav} aria-label="Primary">
            <Link to="/" className={styles.brand}>
              <BrandLogo alt={`${settings.identity.wordmarkLead} ${settings.identity.wordmarkAccent}`} className={styles.brandImg} />
            </Link>

            <ul className={styles.navlinks}>
              {LINKS.map((link) => (
                <li key={link.href}>
                  <NavLink to={link.href} className={({ isActive }) => (isActive ? styles.navActive : undefined)}>
                    {link.label}
                  </NavLink>
                </li>
              ))}
            </ul>

            <div className={styles.navcta}>
              {SIGN_IN && (
                <a href={SIGN_IN} className={styles.navSignIn}>
                  <UserIcon size={16} />
                  <span>Sign in</span>
                </a>
              )}
              {settings.navigation.ctaLabel && (
                <Link to={settings.navigation.ctaHref} className={styles.navBtnPrimary}>
                  {settings.navigation.ctaLabel}
                  <ArrowRightIcon size={14} />
                </Link>
              )}
            </div>

            <button
              ref={burgerRef}
              type="button"
              className={styles.burger}
              aria-label="Open menu"
              aria-expanded={menuOpen}
              aria-controls="mobile-navigation"
              onClick={() => setMenuOpen(true)}
            >
              <span /><span />
            </button>
          </nav>
        </div>
      </header>

      {/* Phone/tablet menu: a drawer that slides in from the left. It sits
          outside <header> because the header's backdrop-filter would otherwise
          trap this fixed-position panel inside the header bar. */}
      <div className={`${styles.drawerBackdrop} ${menuOpen ? styles.drawerOpen : ''}`} onClick={close} aria-hidden="true" />
      <aside
        id="mobile-navigation"
        ref={drawerRef}
        className={`${styles.drawer} ${menuOpen ? styles.drawerOpen : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        aria-hidden={!menuOpen}
      >
        <div className={styles.drawerHead}>
          <Link to="/" className={styles.brand} onClick={close}>
            <BrandLogo alt={`${settings.identity.wordmarkLead} ${settings.identity.wordmarkAccent}`} className={styles.brandImg} />
          </Link>
          <button type="button" className={styles.drawerClose} onClick={close} aria-label="Close menu">
            <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <p className={styles.drawerLabel}>Menu</p>
        <nav className={styles.drawerNav} aria-label="Main">
          {DRAWER_LINKS.map((link) => (
            <Link
              key={link.href}
              to={link.href}
              onClick={close}
              aria-current={(link.href === '/' ? pathname === '/' : pathname.startsWith(link.href)) ? 'page' : undefined}
            >
              {link.label}
              <ArrowRightIcon size={14} />
            </Link>
          ))}
        </nav>

        <div className={styles.drawerFoot}>
          {settings.navigation.ctaLabel && (
            <Link to={settings.navigation.ctaHref} onClick={close} className={`${styles.btn} ${styles.btnPrimary}`}>
              {settings.navigation.ctaLabel}
            </Link>
          )}
          {SIGN_IN && (
            <a href={SIGN_IN} onClick={close} className={`${styles.btn} ${styles.btnGhost}`}>
              <UserIcon size={16} /> Sign in or sign up
            </a>
          )}
          <p className={styles.drawerLabel}>Talk to us</p>
          <div className={styles.drawerContact}>
            <a href={telHref(CONTACT.phone)}><PhoneIcon /> {CONTACT.phone}</a>
            <a href={`mailto:${CONTACT.email}`}><EnvelopeIcon /> {CONTACT.email}</a>
          </div>
        </div>
      </aside>
    </>
  )
}
