import { Fragment, type ReactNode } from 'react'
import styles from '../styles/site.module.css'
import { CheckIcon } from './icons'
import { linkLive } from '../content/live'

// A vacancy's free text ("About the role"), as employers type or paste it: paragraphs, short
// headings ending in a colon ("Who can apply:"), and lists with one item per line, with or
// without bullet marks. Shown as subheadings, paragraphs and the same ticked lists as the
// vacancy's other lists, instead of one run-on paragraph.

type Part = { kind: 'head'; text: string } | { kind: 'para'; text: string } | { kind: 'list'; items: string[] }

const BULLET = /^\s*(?:[-*•·–—▪●◦]|\d{1,2}[.)]|[a-z][.)])\s+/i
/** "Who can apply:", "Trainees will:" — a short line ending in a colon. */
const isHeading = (line: string) => line.length <= 60 && /:\s*$/.test(line) && !/https?:\/\//.test(line)
/** A sentence that leads into the list after it: "Send the following to …", or a long line ending in a colon. */
const isLeadIn = (line: string) => /:\s*$/.test(line) || /\bthe following\b/i.test(line)

export function parseJobText(text: string): Part[] {
  const parts: Part[] = []
  for (const block of text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    // A line starting in lower case carries on a long line before it that has no end mark: a sentence
    // wrapped by a PDF or an email. Short lines, and lines ending in . : ; ! ?, are list items or
    // headings, so a list whose items start in lower case keeps its items.
    let lines = block.split('\n').map((l) => l.trim()).filter(Boolean)
      .reduce<string[]>((out, l) => {
        const prev = out[out.length - 1]
        if (prev && prev.length >= 45 && !/[.:;!?]$/.test(prev) && /^[a-z(]/.test(l) && !BULLET.test(l)) out[out.length - 1] = `${prev} ${l}`
        else out.push(l)
        return out
      }, [])
    if (!lines.length) continue
    // A heading: "Who can apply:", or a short title with no end mark over bullet points ("Requirements").
    const titleOverBullets = lines.length > 1 && lines[0].length <= 40 && !/[.,;:!?]$/.test(lines[0]) && BULLET.test(lines[1])
    if ((isHeading(lines[0]) || titleOverBullets) && !BULLET.test(lines[0])) {
      parts.push({ kind: 'head', text: lines[0].replace(/:\s*$/, '') })
      lines = lines.slice(1)
    }
    if (lines.length > 1 && !BULLET.test(lines[0]) && isLeadIn(lines[0])) {
      parts.push({ kind: 'para', text: lines[0] })
      lines = lines.slice(1)
    }
    if (!lines.length) continue
    // One line is a paragraph, unless it is a bullet; several lines are a list.
    if (lines.length === 1 && !BULLET.test(lines[0])) parts.push({ kind: 'para', text: lines[0] })
    else parts.push({ kind: 'list', items: lines.map((l) => l.replace(BULLET, '')) })
  }
  // A list that runs on after a blank line ("Trainees will:" / blank / items) stays one list.
  return parts.reduce<Part[]>((out, p) => {
    const last = out[out.length - 1]
    if (p.kind === 'list' && last?.kind === 'list') last.items.push(...p.items)
    else out.push(p)
    return out
  }, [])
}

/** Email addresses and web addresses (with http(s):// or www.) in the text, as links. A link to a page
 *  of this site that is archived or hidden stays plain text, as links do everywhere on the site. */
function linked(text: string): ReactNode {
  const re = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|((?:https?:\/\/|www\.)[^\s<>()]+[^\s<>().,;:!?'"])/g
  const out: ReactNode[] = []
  let at = 0
  for (const m of text.matchAll(re)) {
    out.push(text.slice(at, m.index))
    const url = m[2] && (/^www\./i.test(m[2]) ? `https://${m[2]}` : m[2])
    out.push(m[1] ? <a key={m.index} href={`mailto:${m[1]}`}>{m[1]}</a>
      : url && linkLive(url) ? <a key={m.index} href={url} target="_blank" rel="noopener noreferrer">{m[2]}</a>
        : m[2])
    at = m.index + m[0].length
  }
  out.push(text.slice(at))
  return out.map((x, i) => <Fragment key={i}>{x}</Fragment>)
}

export default function JobText({ text }: { text: string }) {
  return parseJobText(text).map((p, i) =>
    p.kind === 'head' ? <h3 key={i} className={styles.jobTextHead}>{p.text}</h3>
      : p.kind === 'para' ? <p key={i}>{linked(p.text)}</p>
        : <ul key={i} className={`${styles.jobViewList} ${styles.jobTextList}`}>{p.items.map((x, j) => <li key={j}><CheckIcon size={14} /> <span>{linked(x)}</span></li>)}</ul>)
}
