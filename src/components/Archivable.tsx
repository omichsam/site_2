import type { ReactNode } from 'react'
import { sectionShown } from '../content/archive'

/** A section of a built-in page that a website developer can archive (Website → Archive in the portal). */
export default function Archivable({ page, part, children }: { page: string; part: string; children: ReactNode }) {
  return sectionShown(page, part) ? <>{children}</> : null
}
