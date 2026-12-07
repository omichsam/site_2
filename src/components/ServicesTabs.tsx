import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import styles from '../styles/site.module.css'
import { ArrowRightIcon } from './icons'
import type { ServiceIcon } from '../content/services'
import { pillars } from '../content/pillars'
import Photo from './Photo'
import { copy } from '../content/copy'

export const SERVICE_AREA: Record<ServiceIcon, string> = {
  briefcase: 'Outsourcing',
  search: 'Talent',
  wallet: 'Payroll',
  files: 'Workforce',
  graduation: 'Learning',
  scale: 'Advisory',
  clock: 'Staffing',
  heart: 'Benefits',
  globe: 'Global Workforce',
  monitor: 'Remote Teams',
  chip: 'Technology',
}

// The four service pillars as tabs beside one large photo that crossfades
// between them. Only the selected tab shows its summary.
export default function ServicesTabs() {
  const [active, setActive] = useState(0)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = pillars.length - 1
    const next =
      event.key === 'ArrowDown' || event.key === 'ArrowRight' ? (active === last ? 0 : active + 1)
      : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? (active === 0 ? last : active - 1)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : null
    if (next === null) return
    event.preventDefault()
    setActive(next)
    tabRefs.current[next]?.focus()
  }

  const count = pillars.length
  const go = (step: number) => setActive((current) => (current + step + count) % count)

  // On tablets and phones the tabs are one sideways-scrolling row: keep the
  // active tab centred in it (scrolling only the row, never the page).
  const stripRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const strip = stripRef.current
    const tab = tabRefs.current[active]
    if (!strip || !tab || strip.scrollWidth <= strip.clientWidth) return
    const left = tab.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft
    strip.scrollTo({ left: left - (strip.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' })
  }, [active])

  // Swipe the photo card left or right to change pillar. The card has
  // touch-action: pan-y (CSS), so vertical page scrolling is left to the browser.
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse') return
    swipeStart.current = { x: event.clientX, y: event.clientY }
  }
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipeStart.current
    swipeStart.current = null
    if (!start) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
  }

  const pillar = pillars[active]

  return (
    <div className={`${styles.solutions} ${styles.solutionsCompact}`}>
      <div ref={stripRef} className={styles.solutionTabs} role="tablist" aria-label="Our service pillars" aria-orientation="vertical">
        {pillars.map((item, i) => (
          <button
            key={item.slug}
            id={`tab-${item.slug}`}
            ref={(el) => { tabRefs.current[i] = el }}
            type="button"
            role="tab"
            aria-selected={i === active}
            aria-controls="service-panel"
            tabIndex={i === active ? 0 : -1}
            className={`${styles.solutionTab} ${i === active ? styles.solutionTabActive : ''}`}
            onClick={() => setActive(i)}
            onKeyDown={onKeyDown}
          >
            <span className={styles.solutionTabNum}>{String(i + 1).padStart(2, '0')}</span>
            <span className={styles.solutionTabText}>
              <b>{item.title}</b>
              <small>{item.summary}</small>
            </span>
            <ArrowRightIcon className={styles.solutionTabArrow} />
          </button>
        ))}
      </div>

      <div
        id="service-panel"
        role="tabpanel"
        aria-labelledby={`tab-${pillar.slug}`}
        className={styles.solutionPanel}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { swipeStart.current = null }}
      >
        {/* Tablet and phone only (CSS): shows the card can be swiped. */}
        <div className={styles.solutionPager}>
          <button type="button" onClick={() => go(-1)} aria-label="Previous">
            <ArrowRightIcon size={16} className={styles.solutionPagerPrev} />
          </button>
          <span aria-live="polite">{active + 1} / {count}</span>
          <button type="button" onClick={() => go(1)} aria-label="Next">
            <ArrowRightIcon size={16} />
          </button>
        </div>
        <div className={styles.solutionMedia}>
          {pillars.map((item, i) => (
            <Photo
              key={item.slug}
              src={item.image}
              alt={i === active ? item.imageAlt : ''}
              sizes="(max-width: 980px) 100vw, 640px"
              className={`${styles.solutionImg} ${i === active ? styles.solutionImgActive : ''}`}
            />
          ))}
        </div>
        {/* Keyed so the text replays its entrance whenever the tab changes. */}
        <div key={pillar.slug} className={styles.solutionBody}>
          <span className={styles.solutionEyebrow}>
            {String(active + 1).padStart(2, '0')} · {pillar.title}
          </span>
          <h3>{pillar.headline}</h3>
          <ul className={styles.solutionList}>
            {pillar.includes.slice(0, 3).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <Link to={`/services/${pillar.slug}`} className={styles.solutionLink}>
            {copy.services.explore} {pillar.title} <ArrowRightIcon />
          </Link>
        </div>
      </div>
    </div>
  )
}
