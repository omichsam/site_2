// Everything the portal can edit, with the values the site uses when nothing
// has been published. `npm run cms:defaults` writes it to
// crm/src/site-defaults.json so the portal's editors start from the real site.
import { defaultSettings } from './content/settings'
import { defaultCompany } from './content/company'
import { defaultCopy } from './content/copy'
import { defaultServices } from './content/services'
import { defaultPillars, defaultEntryPoints } from './content/pillars'
import { defaultIndustries } from './content/industries'
import { defaultInsightCategories } from './content/insights'
import { defaultArticles } from './content/insightText'
import { defaultSavings } from './content/savings'
import { archivable, defaultArchive } from './content/archive'

/** What can be archived in Website → Archive (pages and sections of them). */
export { archivable }

export const siteDefaults: Record<string, unknown> = {
  settings: defaultSettings,
  company: defaultCompany,
  ...Object.fromEntries(Object.entries(defaultCopy).map(([page, value]) => [`copy.${page}`, value])),
  pillars: defaultPillars,
  entryPoints: defaultEntryPoints,
  services: defaultServices,
  industries: defaultIndustries,
  articles: defaultArticles,
  insightCategories: defaultInsightCategories,
  savings: defaultSavings,
  archive: defaultArchive,
  pages: [],
  sections: [],
}
