import { useState } from 'react'
import Link from '../components/SiteLink'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import Reveal from '../components/Reveal'
import { ArrowRightIcon } from '../components/icons'
import { articles, insightCategories, type Article } from '../content/insights'
import { articleText } from '../content/insightText'
import { longDate } from '../lib/format'
import Photo from '../components/Photo'
import Extra from '../components/Extra'
import { copy } from '../content/copy'

const c = copy.insights

/** About 200 words a minute, never less than one. */
const readingTime = (a: Article) => `${Math.max(1, Math.round(articleText(a).join(' ').split(/\s+/).length / 200))} min read`

// Insights: the newest article as a featured split card, then the rest as
// horizontal cards under a topic filter (topics with no articles are hidden,
// and each shows its count). Picking a topic filters everything, the featured
// article included.
export default function InsightsPage() {
  const [category, setCategory] = useState<string>('')
  const inTopic = category === '' ? articles : articles.filter((a) => a.category === category)
  const [featured, ...list] = inTopic
  const topics = insightCategories
    .map((name) => ({ name, count: articles.filter((a) => a.category === name).length }))
    .filter((t) => t.count > 0)

  return (
    <Layout>
      <section className={`${styles.pageHero} ${styles.insightsHero}`}>
        <div className={styles.wrap}>
          <nav aria-label="Breadcrumb" className={styles.crumbs}>
            <Link to="/">Home</Link><span><span aria-hidden="true">/</span><span aria-current="page">{c.eyebrow}</span></span>
          </nav>
          <div className={styles.insightsHead}>
            <div>
              <div className={styles.eyebrow}>{c.eyebrow}</div>
              <h1>{c.title}</h1>
            </div>
            <p>{c.intro}</p>
          </div>
        </div>
      </section>
      <Extra at="start" />

      <section className={`${styles.section} ${styles.insightsBody}`}>
        <div className={styles.wrap}>
          {/* Topics: one sideways-scrolling row on phones. */}
          <div className={styles.insightsBar}>
            <h2>{category || c.latest}</h2>
            <div className={styles.filterRow} role="group" aria-label="Filter by topic">
              {[{ name: '', count: articles.length }, ...topics].map((t) => (
                <button
                  key={t.name || 'all'}
                  type="button"
                  aria-pressed={category === t.name}
                  className={`${styles.filterChip} ${category === t.name ? styles.filterChipActive : ''}`}
                  onClick={() => setCategory(t.name)}
                >
                  {t.name || c.all}<span className={styles.filterCount}>{t.count}</span>
                </button>
              ))}
            </div>
          </div>

          {!featured ? (
            <p className={styles.emptyNote}>{c.empty}</p>
          ) : (
            <>
              <Reveal key={featured.slug}>
                <Link keep to={`/insights/${featured.slug}`} className={styles.featured}>
                  <span className={styles.featuredMedia}>
                    <Photo src={featured.image} alt={featured.imageAlt} priority sizes="(max-width: 980px) 100vw, 600px" />
                  </span>
                  <span className={styles.featuredBody}>
                    <span className={styles.featuredTag}>{category ? featured.category : `${c.featured} · ${featured.category}`}</span>
                    <b>{featured.title}</b>
                    <small>{featured.description}</small>
                    <span className={styles.featuredMeta}>{longDate(featured.date)} · {readingTime(featured)}</span>
                    <span className={styles.featuredCta}>{c.readFeatured} <ArrowRightIcon size={15} /></span>
                  </span>
                </Link>
              </Reveal>

              {list.length > 0 && (
                <div className={styles.articleList}>
                  {list.map((article, i) => (
                    <Reveal key={article.slug} delay={(i % 2) * 90} className={styles.articleItem}>
                      <Link keep to={`/insights/${article.slug}`}>
                        <span className={styles.articleThumb}>
                          <Photo src={article.image} alt={article.imageAlt} sizes="(max-width: 720px) 96px, 220px" />
                        </span>
                        <span className={styles.articleText}>
                          <span className={styles.articleTopic}>{article.category}</span>
                          <b>{article.title}</b>
                          <small>{article.description}</small>
                          <span className={styles.articleMeta}>{longDate(article.date)} · {readingTime(article)}</span>
                        </span>
                      </Link>
                    </Reveal>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </Layout>
  )
}
