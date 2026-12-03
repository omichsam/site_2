import { useId, useState, type ReactNode } from 'react'

// Shortens long pages on phones without removing anything. Above the phone
// breakpoint (720px, see .m-collapse in index.css) the toggle is hidden and
// the content always shows, so desktop is unchanged. Everything is in the
// markup from the first render, so the prerendered page and the hydrated one
// match and nothing jumps on load.
//
//  - "section": the content folds under a tappable heading (closed at first).
//  - "peek": a list shows its first 3 items, with "Show all" underneath.
//  - "contents": like "section", but above the breakpoint the wrapper adds no
//    box of its own (display: contents), so its children stay items of the
//    parent grid or flex row (used for the job board filters).
type Props = {
  label: ReactNode
  children: ReactNode
  variant?: 'section' | 'peek' | 'contents'
  total?: number
  tone?: 'light' | 'dark'
  className?: string
}

export default function MobileCollapse({ label, children, variant = 'section', total, tone = 'light', className = '' }: Props) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const peek = variant === 'peek'

  const toggle = (
    <button
      type="button"
      className="m-collapse-toggle"
      aria-expanded={open}
      aria-controls={id}
      onClick={() => setOpen((value) => !value)}
    >
      <span>{peek ? (open ? 'Show less' : <>{label}{total ? ` (${total})` : ''}</>) : label}</span>
      <svg className="m-collapse-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )

  return (
    <div className={`m-collapse m-collapse--${variant} m-collapse--${tone} ${className}`} data-open={open}>
      {!peek && toggle}
      <div id={id} className="m-collapse-body">{children}</div>
      {peek && toggle}
    </div>
  )
}
