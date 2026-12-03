import { Children, useEffect, useRef, useState, type ReactNode } from 'react'
import styles from '../styles/site.module.css'
import { ArrowRightIcon } from './icons'

// The industry tiles: a grid on desktop, a swipeable slideshow on tablets and
// phones (CSS turns the grid into a scroll-snapping row at 980px and below).
// The controls only show in the slideshow layout. They scroll the row itself,
// never the page.
export default function IndustrySlides({ children }: { children: ReactNode }) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const count = Children.count(children)

  // Follow swipes: the current slide is the one whose left edge is nearest
  // the row's scroll position.
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const slides = [...track.children] as HTMLElement[]
        const start = track.scrollLeft + slides[0].offsetLeft
        let nearest = 0
        slides.forEach((slide, i) => {
          if (Math.abs(slide.offsetLeft - start) < Math.abs(slides[nearest].offsetLeft - start)) nearest = i
        })
        // At the very end the last slides can't reach the left edge.
        if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 2) nearest = slides.length - 1
        setActive(nearest)
      })
    }
    track.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      track.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [])

  const go = (step: number) => {
    const track = trackRef.current
    if (!track) return
    const next = (active + step + count) % count
    const slides = [...track.children] as HTMLElement[]
    track.scrollTo({ left: slides[next].offsetLeft - slides[0].offsetLeft, behavior: 'smooth' })
    setActive(next)
  }

  return (
    <div className={styles.industrySlides}>
      <div ref={trackRef} className={styles.industryTiles}>
        {children}
      </div>
      <div className={styles.slideControls}>
        <button type="button" onClick={() => go(-1)} aria-label="Previous industry">
          <ArrowRightIcon size={16} className={styles.slidePrev} />
        </button>
        <span className={styles.slideDots} aria-hidden="true">
          {Array.from({ length: count }, (_, i) => (
            <span key={i} className={i === active ? styles.slideDotActive : undefined} />
          ))}
        </span>
        <span className={styles.slideCount} aria-live="polite">{active + 1} / {count}</span>
        <button type="button" onClick={() => go(1)} aria-label="Next industry">
          <ArrowRightIcon size={16} />
        </button>
      </div>
    </div>
  )
}
