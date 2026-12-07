import { useState } from 'react'
import { Link } from 'react-router-dom'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import Reveal from '../components/Reveal'
import { ArrowRightIcon } from '../components/icons'
import { articles, insightCategories } from '../content/insights'
import { longDate } from '../lib/format'
import Photo from '../components/Photo'
import Extra from '../components/Extra'
import { copy } from '../content/copy'

const c = copy.insights

export default function InsightsPage() {
  const [category, setCategory] = useState<string>('')
  const [featured, ...rest] = articles
  const list = category === '' ? rest : articles.filter((a) => a.category === category)

  return (
    <Layout>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <nav aria-label="Breadcrumb" className={styles.crumbs}>
            <Link to="/">Home</Link><span><span aria-hidden="true">/</span><span aria-current="page">{c.eyebrow}</span></span>
          </nav>
          <div className={styles.eyebrow}>{c.eyebrow}</div>
          <h1 className={styles.insightsTitle}>{c.title}</h1>

          {/* Featured article */}
          {featured && <Reveal>
            <Link to={`/insights/${featured.slug}`} className={styles.featured}>
              <Photo src={featured.image} alt={featured.imageAlt} priority sizes="(max-width: 980px) 100vw, 640px" />
              <span className={styles.featuredBody}>
                <span className={styles.solutionEyebrow}>{c.featured} · {featured.category}</span>
                <b>{featured.title}</b>
                <small>{featured.description}</small>
                <span className={styles.featuredMeta}>{longDate(featured.date)} <ArrowRightIcon /></span>
              </span>
            </Link>
          </Reveal>}
        </div>
      </section>
      <Extra at="start" />

      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.filterRow} role="group" aria-label="Filter by topic">
            {['', ...insightCategories].map((name) => (
              <button
                key={name || 'all'}
                type="button"
                aria-pressed={category === name}
                className={`${styles.filterChip} ${category === name ? styles.filterChipActive : ''}`}
                onClick={() => setCategory(name)}
              >
                {name || c.all}
              </button>
            ))}
          </div>
          {list.length === 0 ? (
            <p className={styles.emptyNote}>{c.empty}</p>
          ) : (
            <div className={styles.articleGrid}>
              {list.map((article, i) => (
                <Reveal key={article.slug} delay={(i % 3) * 100} className={styles.audienceCard}>
                  <Link to={`/insights/${article.slug}`} className={styles.audienceLink}>
                    <div className={styles.audienceMedia}>
                      <Photo src={article.image} alt={article.imageAlt} sizes="(max-width: 720px) 100vw, 380px" />
                      <span className={styles.audienceTag}>{article.category}</span>
                    </div>
                    <div className={styles.audienceBody}>
                      <small className={styles.articleDate}>{longDate(article.date)}</small>
                      <h3>{article.title}</h3>
                      <p>{article.description}</p>
                      <span className={styles.audienceCta}>{c.readMore} <ArrowRightIcon size={14} /></span>
                    </div>
                  </Link>
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </section>
    </Layout>
  )
}
