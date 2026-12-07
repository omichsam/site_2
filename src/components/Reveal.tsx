import { useEffect, useRef, useState, type CSSProperties, type FormEventHandler, type ReactNode } from 'react'
import styles from '../styles/site.module.css'

interface RevealProps {
  as?: 'div' | 'form' | 'section'
  id?: string
  className?: string
  style?: CSSProperties
  role?: string
  children: ReactNode
  onSubmit?: FormEventHandler<HTMLFormElement>
  /** Milliseconds to wait before fading in, for staggering a row of items. */
  delay?: number
}

// 'static': visible with no animation. Every element starts here, both in the
//   prerendered HTML and on first client render, so hydration matches and the
//   content is readable without JavaScript.
// 'hidden' → 'shown': once an element is fully off screen it is hidden, then
//   fades in when it comes back into view, from below when scrolling down and
//   from above when scrolling up. It only resets while off screen, so nothing
//   ever visibly disappears.
type Phase = 'static' | 'hidden' | 'shown'

export default function Reveal({
  as = 'div',
  id,
  className,
  style,
  role,
  children,
  onSubmit,
  delay,
}: RevealProps) {
  const elementRef = useRef<HTMLElement | null>(null)
  const [phase, setPhase] = useState<Phase>('static')
  // 1 = enters from below (scrolling down), -1 = enters from above (scrolling up).
  const [from, setFrom] = useState<1 | -1>(1)

  useEffect(() => {
    const element = elementRef.current
    if (!element || !('IntersectionObserver' in window)) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (motion.matches) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          // Fully off screen: get ready to fade in from the side it left by.
          setFrom(entry.boundingClientRect.top < 0 ? -1 : 1)
          setPhase('hidden')
          return
        }
        // Show once a little of it is on screen (tall sections count by pixels).
        const seen = entry.intersectionRect.height
        if (seen >= Math.min(48, entry.boundingClientRect.height * 0.12)) {
          setPhase((p) => (p === 'hidden' ? 'shown' : p))
        }
      },
      { threshold: [0, 0.02, 0.06, 0.12, 0.25] },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const combinedClassName = [
    phase !== 'static' ? styles.reveal : '',
    phase === 'shown' ? styles.revealIn : '',
    phase !== 'static' && from === -1 ? styles.revealFromTop : '',
    className ?? '',
  ].filter(Boolean).join(' ')
  const sharedProps = {
    id,
    className: combinedClassName || undefined,
    // A per-item delay lets a row of cards fade in one after another.
    style: delay ? ({ ...style, '--reveal-delay': `${delay}ms` } as CSSProperties) : style,
    role,
  }

  if (as === 'form') {
    return <form {...sharedProps} ref={(element) => { elementRef.current = element }} onSubmit={onSubmit}>{children}</form>
  }
  if (as === 'section') {
    return <section {...sharedProps} ref={(element) => { elementRef.current = element }}>{children}</section>
  }
  return <div {...sharedProps} ref={(element) => { elementRef.current = element }}>{children}</div>
}
