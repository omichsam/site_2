import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

// Text written in the portal, drawn safely. Supports a small set of marks:
//   blank line        new paragraph
//   ## Heading        a heading (### for a smaller one)
//   - item            a bulleted list (1. item for a numbered one)
//   **bold**  *italic*  [link text](/path or https://…)
// Nothing else is interpreted, and HTML is shown as text, never run.

const SAFE_HREF = /^(\/|#|https?:\/\/|mailto:|tel:)/i

function linkTo(href: string, children: ReactNode, key: string) {
  if (!SAFE_HREF.test(href)) return <Fragment key={key}>{children}</Fragment>
  if (href.startsWith('/') && !href.startsWith('//')) return <Link key={key} to={href}>{children}</Link>
  const external = /^https?:/i.test(href)
  return <a key={key} href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{children}</a>
}

/** **bold**, *italic* and [links](href) inside one line. */
export function inline(text: string, keyBase = 'i'): ReactNode[] {
  const out: ReactNode[] = []
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)\s]+)\)/g
  let last = 0
  let m: RegExpExecArray | null
  let n = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const key = `${keyBase}-${n++}`
    if (m[1] !== undefined) out.push(<strong key={key}>{m[1]}</strong>)
    else if (m[2] !== undefined) out.push(<em key={key}>{m[2]}</em>)
    else out.push(linkTo(m[4], m[3], key))
    last = re.lastIndex
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** A block of portal text: paragraphs, headings and lists. */
export default function Rich({ text, className }: { text?: string; className?: string }) {
  if (!text) return null
  const chunks = text.replace(/\r\n/g, '\n').split(/\n\s*\n/).map((c) => c.trim()).filter(Boolean)
  const body = chunks.map((chunk, i) => {
    const lines = chunk.split('\n').map((l) => l.trim())
    const k = `c${i}`
    if (lines[0].startsWith('### ')) return <h4 key={k}>{inline(lines[0].slice(4), k)}</h4>
    if (lines[0].startsWith('## ')) return <h3 key={k}>{inline(lines[0].slice(3), k)}</h3>
    if (lines.every((l) => /^[-*] /.test(l))) {
      return <ul key={k}>{lines.map((l, j) => <li key={j}>{inline(l.slice(2), `${k}-${j}`)}</li>)}</ul>
    }
    if (lines.every((l) => /^\d+[.)] /.test(l))) {
      return <ol key={k}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\d+[.)] /, ''), `${k}-${j}`)}</li>)}</ol>
    }
    return <p key={k}>{inline(lines.join(' '), k)}</p>
  })
  return className ? <div className={className}>{body}</div> : <>{body}</>
}
