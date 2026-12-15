import { Link as RouterLink, useLocation, type LinkProps } from 'react-router-dom'
import { linkLive } from '../content/live'
import { sitePath } from '../content/archive'

/**
 * A link inside the website that goes away with what it leads to (archived or switched off: see
 * content/live.ts). A button or "more" link disappears. With `keep`, the content stays without the
 * link: for cards that wrap a whole item, and for words in a sentence or a breadcrumb.
 *
 * `to` may also be a jump on this page ('#team') or a full address (this website or another):
 * those are checked the same way and drawn as ordinary links, other websites in a new tab.
 */
export default function Link({ keep, ...props }: LinkProps & { keep?: boolean }) {
  const { pathname } = useLocation()
  const to = typeof props.to === 'string' ? props.to : null
  const target = to?.startsWith('#') ? `${pathname}${to}` : to
  const className = typeof props.className === 'string' ? props.className : undefined
  if (target !== null && !linkLive(target)) {
    return keep ? <span className={className} style={props.style}>{props.children}</span> : null
  }
  if (to !== null && !(to.startsWith('/') && !to.startsWith('//'))) {
    const otherSite = /^https?:/i.test(to) && !sitePath(to).startsWith('/')
    return (
      <a href={to} className={className} style={props.style} onClick={props.onClick}
        {...(otherSite ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{props.children}</a>
    )
  }
  return <RouterLink {...props} />
}
