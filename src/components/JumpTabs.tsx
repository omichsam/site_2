import { useEffect, useRef, useState } from 'react'
import styles from '../styles/site.module.css'

// "On this page" tabs that stay just under the sticky header while the page
// scrolls, and underline the section currently in view.
export default function JumpTabs({ items }: { items: { href: string; label: string }[] }) {
  const navRef = useRef<HTMLElement>(null)
  const [active, setActive] = useState(items[0]?.href)
  const [top, setTop] = useState(0)

  // Sit directly below the site header, whatever its height at this width.
  useEffect(() => {
    const header = document.querySelector('header')
    if (!header) return
    const update = () => setTop(header.getBoundingClientRect().height)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(header)
    return () => observer.disconnect()
  }, [])

  // The active tab is the last section whose top has passed below the tabs.
  useEffect(() => {
    const sections = items.map((item) => document.getElementById(item.href.slice(1))).filter(Boolean) as HTMLElement[]
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const line = (navRef.current?.getBoundingClientRect().bottom ?? 0) + 24
        let current = items[0].href
        for (const section of sections) if (section.getBoundingClientRect().top <= line) current = `#${section.id}`
        setActive(current)
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [items])

  // Keep the active tab visible when the row scrolls sideways on phones.
  useEffect(() => {
    const row = navRef.current?.querySelector('div')
    const tab = row?.querySelector<HTMLElement>(`a[href="${active}"]`)
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return
    row.scrollTo({ left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' })
  }, [active])

  return (
    <nav ref={navRef} className={styles.jumpNav} style={{ top }} aria-label="On this page">
      <div className={styles.wrap}>
        {items.map((item) => (
          <a key={item.href} href={item.href} aria-current={item.href === active ? 'true' : undefined}>
            {item.label}
          </a>
        ))}
      </div>
    </nav>
  )
}
