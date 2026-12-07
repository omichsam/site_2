import { useParams } from 'react-router-dom'
import styles from '../styles/site.module.css'
import b from '../styles/blocks.module.css'
import Layout from '../components/Layout'
import PageHero from '../components/PageHero'
import Blocks from '../components/Blocks'
import { CheckIcon } from '../components/icons'
import { getCustomPage } from '../content/blocks'
import { NotFound } from '../App'

// A page built in the portal (Website → Custom pages), at /<slug>.
export default function CustomPage() {
  const { slug = '' } = useParams()
  const page = getCustomPage(slug)
  if (!page) return <NotFound />
  const heading = page.heading || page.title
  return (
    <Layout>
      {page.image ? (
        <PageHero
          crumbs={[{ label: page.title }]}
          eyebrow={page.eyebrow ?? ''}
          title={heading}
          lede={page.lede ?? ''}
          image={page.image}
          imageAlt={page.imageAlt ?? ''}
          badge={undefined}
        />
      ) : (
        <section className={`${styles.pageHero} ${b.plainHero}`}>
          <div className={styles.wrap}>
            {page.eyebrow && <div className={styles.eyebrow}>{page.eyebrow}</div>}
            <h1>{heading}</h1>
            {page.lede && <p>{page.lede}</p>}
          </div>
        </section>
      )}
      {page.blocks.length ? <Blocks blocks={page.blocks} /> : (
        <section className={styles.section}><div className={styles.wrap}><p><CheckIcon /> This page has no sections yet.</p></div></section>
      )}
    </Layout>
  )
}
