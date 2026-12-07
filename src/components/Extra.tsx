import { useLocation } from 'react-router-dom'
import Blocks from './Blocks'
import { sectionsFor } from '../content/blocks'

/**
 * Sections added to a built-in page in the portal (Website → Extra sections).
 * Layout draws the "end" sections; pages place <Extra at="start" /> after their opening.
 */
export default function Extra({ at }: { at: 'start' | 'end' }) {
  const { pathname } = useLocation()
  const blocks = sectionsFor(pathname, at)
  return blocks.length ? <Blocks blocks={blocks} /> : null
}
