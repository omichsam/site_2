import { fromCms, listFromCms } from './cms'

export const defaultInsightCategories = [
  "HR Management",
  "Recruitment",
  "Employment Practices",
  "Payroll",
  "Career Development",
  "Leadership",
];

/** Topics for the filter on the Insights page (Website → Insights → Categories). */
export const insightCategories: string[] = fromCms('insightCategories', defaultInsightCategories);

export type InsightCategory = string;

export type Article = {
  slug: string;
  title: string;
  description: string;
  date: string;
  category: InsightCategory;
  image: string;
  imageAlt: string;
  /** Each paragraph may use **bold**, [links](/path), "## " headings and "- " lists.
   *  Empty on the built-in articles: read an article's text with articleText (insightText.ts). */
  paragraphs: string[];
  /** Optional: the author's name, shown under the title. */
  author?: string;
};

/** The built-in articles without their text, which is in insightText.ts. */
export const articleCards: Omit<Article, "paragraphs">[] = [
  {
    slug: "what-to-agree-before-hr-outsourcing",
    title: "What to agree before you outsource any HR work",
    description:
      "A useful HR outsourcing arrangement starts with a written scope: the tasks, the records, the approvals and the point of contact.",
    date: "2026-09-16",
    category: "HR Management",
    image: "/images/woman-laptop-office.jpg",
    imageAlt: "A professional working at a laptop in a bright office",
  },
  {
    slug: "a-clearer-recruitment-brief",
    title: "A clearer recruitment brief produces a fairer shortlist",
    description:
      "Selection improves when the role, the workplace and the criteria are agreed before candidates are invited to apply.",
    date: "2026-08-04",
    category: "Recruitment",
    image: "/images/portrait.jpg",
    imageAlt: "Portrait of a smiling African professional",
  },
  {
    slug: "records-that-make-employment-procedures-work",
    title: "Employment procedures only work when the record is complete",
    description:
      "Policies help managers when the file shows what was communicated, what was decided and what happens next.",
    date: "2026-07-21",
    category: "Employment Practices",
    image: "/images/nairobi-office.jpg",
    imageAlt: "A professional typing at a laptop in a Nairobi office",
  },
  {
    slug: "a-payroll-calendar-people-can-trust",
    title: "A payroll calendar people can trust",
    description:
      "Accurate pay depends less on heroics at month end and more on a cut-off, approved inputs and a named approver.",
    date: "2026-06-11",
    category: "Payroll",
    image: "/images/laptop-focus.jpg",
    imageAlt: "A professional concentrating on her laptop",
  },
  {
    slug: "how-to-read-an-opportunity",
    title: "How to read an opportunity before you apply",
    description:
      "A careful application starts with the role itself: the duties, the location, the employment type and the closing date.",
    date: "2026-05-19",
    category: "Career Development",
    image: "/images/graduate.jpg",
    imageAlt: "A graduate in cap and gown in Nairobi",
  },
  {
    slug: "what-managers-owe-a-team",
    title: "What managers owe a team, in ordinary weeks",
    description:
      "Leadership in a workforce setting is mostly clarity: priorities, feedback, and a predictable way to raise a concern.",
    date: "2026-04-08",
    category: "Leadership",
    image: "/images/hr-meeting.jpg",
    imageAlt: "A manager talking with two team members",
  },
];

const blankArticle: Article = {
  slug: "", title: "", description: "", date: "2026-01-01", category: "HR Management",
  image: "/images/woman-laptop-office.jpg", imageAlt: "", paragraphs: [], author: "",
};

/** Articles from the portal (Website → Insights), newest first, or the list above. Hidden articles are left out. */
export const articles: Article[] = listFromCms("articles", articleCards.map((a) => ({ ...a, paragraphs: [] })), blankArticle)
  .filter((a) => a.slug && a.title)
  .sort((a, b) => b.date.localeCompare(a.date));

export function getArticle(slug: string) {
  return articles.find((article) => article.slug === slug);
}

export function formatDate(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${iso}T00:00:00`));
}
