import { Navigate, useParams } from 'react-router-dom'
import Link from '../components/SiteLink'
import styles from '../styles/site.module.css'
import Layout from '../components/Layout'
import { ArrowRightIcon } from '../components/icons'
import { articles, getArticle } from '../content/insights'
import { articleText } from '../content/insightText'
import { longDate } from '../lib/format'
import Photo from '../components/Photo'
import Rich from '../components/Rich'
import Extra from '../components/Extra'
import { copy } from '../content/copy'

const c = copy.insights

export default function InsightDetailPage() {
  const { slug = '' } = useParams()
  const article = getArticle(slug)
  if (!article) return <Navigate to="/insights" replace />

  const more = articles.filter((a) => a.slug !== article.slug).slice(0, 3)

  return (
    <Layout>
      <article>
        <header className={styles.articleHero}>
          <Photo src={article.image} alt={article.imageAlt} priority sizes="100vw" />
          <div className={styles.wrap}>
            <nav aria-label="Breadcrumb" className={`${styles.crumbs} ${styles.crumbsLight}`}>
              <Link to="/">Home</Link>
              <span><span aria-hidden="true">/</span><Link keep to="/insights">{c.eyebrow}</Link></span>
            </nav>
            <span className={styles.solutionEyebrow}>{article.category} · {longDate(article.date)}</span>
            <h1>{article.title}</h1>
            <p>{article.description}</p>
            {article.author && <p><small>By {article.author}</small></p>}
          </div>
        </header>
        <div className={`${styles.wrap} ${styles.articleBody}`}>
          <Rich text={articleText(article).join('\n\n')} />
          {c.ctaTitle && (
            <div className={styles.articleCta}>
              <b>{c.ctaTitle}</b>
              <Link to={c.ctaHref} className={`${styles.btn} ${styles.btnPrimary}`}>{c.ctaButton}</Link>
            </div>
          )}
        </div>
      </article>
      <Extra at="start" />

      {more.length > 0 && <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.secHead}>
            <div className={styles.eyebrow}>{c.moreEyebrow}</div>
            <h2>{c.moreTitle}</h2>
          </div>
          <div className={styles.miniCards}>
            {more.map((item) => (
              <Link keep key={item.slug} to={`/insights/${item.slug}`} className={styles.miniCard}>
                <Photo src={item.image} alt="" sizes="80px" />
                <span>
                  <b>{item.title}</b>
                  <small>{c.readMore} <ArrowRightIcon size={13} /></small>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>}
    </Layout>
  )
}
