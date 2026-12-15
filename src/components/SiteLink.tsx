import { Link as RouterLink, type LinkProps } from 'react-router-dom'
import { linkLive } from '../content/live'

/**
 * A link inside the website that goes away with what it leads to (archived or switched off: see
 * content/live.ts). A button or "more" link disappears. With `keep`, the content stays without the
 * link: for cards that wrap a whole item, and for words in a sentence or a breadcrumb.
 */
export default function Link({ keep, ...props }: LinkProps & { keep?: boolean }) {
  if (typeof props.to === 'string' && !linkLive(props.to)) {
    return keep ? <span className={typeof props.className === 'string' ? props.className : undefined} style={props.style}>{props.children}</span> : null
  }
  return <RouterLink {...props} />
}
