import { Link } from 'react-router-dom'
import styles from '../styles/site.module.css'
import b from '../styles/blocks.module.css'
import Reveal from './Reveal'
import Photo from './Photo'
import Rich from './Rich'
import { ArrowRightIcon, CheckIcon } from './icons'
import type { Background, Block } from '../content/blocks'

// Draws the blocks built in the portal (custom pages and extra sections).
// Every field is optional: a block with nothing to show draws nothing.

const bg = (background?: Background) =>
  background === 'alt' ? styles.sectionAlt : background === 'dark' ? b.dark : ''

function Button({ label, link, ghost }: { label?: string; link?: string; ghost?: boolean }) {
  if (!label || !link) return null
  const cls = `${styles.btn} ${ghost ? styles.btnGhost : styles.btnPrimary}`
  if (link.startsWith('/') && !link.startsWith('//')) return <Link to={link} className={cls}>{label}{ghost && <ArrowRightIcon />}</Link>
  if (!/^(https?:|mailto:|tel:|#)/i.test(link)) return null
  return <a href={link} className={cls} {...(/^https?:/i.test(link) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{label}{ghost && <ArrowRightIcon />}</a>
}

function Head({ eyebrow, heading, intro, dark, center }: { eyebrow?: string; heading?: string; intro?: string; dark?: boolean; center?: boolean }) {
  if (!eyebrow && !heading && !intro) return null
  return (
    <Reveal className={`${styles.secHead} ${center ? b.center : ''}`}>
      {eyebrow && <div className={`${styles.eyebrow} ${dark ? styles.eyebrowLight : ''}`}>{eyebrow}</div>}
      {heading && <h2>{heading}</h2>}
      {intro && <p className={b.intro}>{intro}</p>}
    </Reveal>
  )
}

/** YouTube and Vimeo links become a privacy-friendly player address. */
export function videoEmbed(url = '') {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/)
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/)
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}?dnt=1`
  return ''
}

function BlockView({ block }: { block: Block }) {
  const dark = block.background === 'dark'
  switch (block.type) {
    case 'text':
      return (
        <div className={`${b.prose} ${block.align === 'center' ? b.center : ''}`}>
          {block.eyebrow && <div className={`${styles.eyebrow} ${dark ? styles.eyebrowLight : ''}`}>{block.eyebrow}</div>}
          {block.heading && <h2>{block.heading}</h2>}
          <Rich text={block.body} />
        </div>
      )
    case 'imageText':
      return (
        <Reveal className={`${styles.workforceSplit} ${block.imageSide === 'left' ? b.flip : ''}`}>
          <div className={`${styles.workforceText} ${b.prose}`}>
            {block.eyebrow && <div className={`${styles.eyebrow} ${dark ? styles.eyebrowLight : ''}`}>{block.eyebrow}</div>}
            {block.heading && <h2>{block.heading}</h2>}
            <Rich text={block.body} />
            <div className={styles.heroCtas}><Button label={block.buttonLabel} link={block.buttonLink} /></div>
          </div>
          {block.image && (
            <div className={styles.workforceMedia}>
              <div className={styles.workforcePhoto}><Photo src={block.image} alt={block.imageAlt ?? ''} /></div>
            </div>
          )}
        </Reveal>
      )
    case 'cards': {
      const items = (block.items ?? []).filter((i) => i.title || i.text)
      const cols = Math.min(Math.max(Number(block.columns) || 3, 2), 4)
      return (
        <>
          <Head eyebrow={block.eyebrow} heading={block.heading} intro={block.intro} dark={dark} />
          <div className={b.cards} style={{ ['--cols' as string]: cols }}>
            {items.map((item, i) => {
              const inner = (
                <>
                  {item.image && <Photo src={item.image} alt="" sizes="(max-width: 720px) 100vw, 380px" className={b.cardImg} />}
                  <span className={styles.whyItemNum}>{String(i + 1).padStart(2, '0')}</span>
                  {item.title && <h3>{item.title}</h3>}
                  {item.text && <p>{item.text}</p>}
                  {item.link && <span className={b.cardMore}>Learn more <ArrowRightIcon size={14} /></span>}
                </>
              )
              return (
                <Reveal key={i} delay={(i % 3) * 90} className={styles.valueCard}>
                  {item.link && item.link.startsWith('/') ? <Link to={item.link} className={b.cardLink}>{inner}</Link>
                    : item.link && /^https?:/.test(item.link) ? <a href={item.link} className={b.cardLink} target="_blank" rel="noopener noreferrer">{inner}</a>
                    : inner}
                </Reveal>
              )
            })}
          </div>
        </>
      )
    }
    case 'checklist':
      return (
        <>
          <Head eyebrow={block.eyebrow} heading={block.heading} intro={block.intro} dark={dark} />
          <ul className={`${styles.checkGrid} ${b.checks}`}>
            {(block.items ?? []).filter(Boolean).map((item, i) => <li key={i}><CheckIcon size={16} /> {item}</li>)}
          </ul>
        </>
      )
    case 'steps':
      return (
        <>
          <Reveal className={styles.processHead}>
            <div>
              {block.eyebrow && <div className={`${styles.eyebrow} ${dark ? styles.eyebrowLight : ''}`}>{block.eyebrow}</div>}
              {block.heading && <h2>{block.heading}</h2>}
            </div>
            {block.intro && <p>{block.intro}</p>}
          </Reveal>
          <Reveal className={styles.timeline}>
            <div className={styles.timelineTrack} aria-hidden="true" />
            <ol className={styles.timelineSteps}>
              {(block.items ?? []).map((step, i) => (
                <li key={i} className={styles.timelineStep}>
                  <span className={styles.timelineNode} aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </li>
              ))}
            </ol>
          </Reveal>
        </>
      )
    case 'faq':
      return (
        <>
          <Head eyebrow={block.eyebrow} heading={block.heading} dark={dark} />
          <div className={b.faq}>
            {(block.items ?? []).filter((q) => q.question).map((q, i) => (
              <details key={i} className={b.faqItem}>
                <summary>{q.question}</summary>
                <Rich text={q.answer} className={b.prose} />
              </details>
            ))}
          </div>
        </>
      )
    case 'cta':
      return (
        <div className={b.cta}>
          <div>
            {block.heading && <h2>{block.heading}</h2>}
            {block.text && <p>{block.text}</p>}
          </div>
          <div className={b.ctaActions}>
            <Button label={block.buttonLabel} link={block.buttonLink} />
            <Button label={block.secondaryLabel} link={block.secondaryLink} ghost />
          </div>
        </div>
      )
    case 'quote':
      return (
        <figure className={b.quote}>
          <blockquote>{block.quote}</blockquote>
          {(block.name || block.role) && (
            <figcaption>
              {block.image && <Photo src={block.image} alt="" sizes="56px" className={b.quoteImg} />}
              <span><b>{block.name}</b>{block.role && <small>{block.role}</small>}</span>
            </figcaption>
          )}
        </figure>
      )
    case 'stats':
      return (
        <>
          <Head eyebrow={block.eyebrow} heading={block.heading} dark={dark} center />
          <dl className={b.stats}>
            {(block.items ?? []).filter((s) => s.value).map((s, i) => (
              <div key={i}><dt>{s.label}</dt><dd>{s.value}</dd></div>
            ))}
          </dl>
        </>
      )
    case 'gallery':
      return (
        <>
          <Head eyebrow={block.eyebrow} heading={block.heading} dark={dark} />
          <div className={b.gallery}>
            {(block.images ?? []).filter((img) => img.src).map((img, i) => (
              <figure key={i}>
                <Photo src={img.src!} alt={img.alt ?? ''} sizes="(max-width: 720px) 100vw, 400px" />
                {img.caption && <figcaption>{img.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </>
      )
    case 'video': {
      const src = videoEmbed(block.url)
      if (!src) return null
      return (
        <>
          <Head eyebrow={block.eyebrow} heading={block.heading} dark={dark} />
          <div className={b.video}>
            <iframe src={src} title={block.heading || 'Video'} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          </div>
          {block.caption && <p className={b.caption}>{block.caption}</p>}
        </>
      )
    }
    case 'embed':
      if (!block.url || !/^https:\/\//.test(block.url)) return null
      return (
        <>
          <Head heading={block.heading} dark={dark} />
          <div className={b.embed} style={{ height: Math.min(Math.max(Number(block.height) || 450, 200), 1200) }}>
            <iframe src={block.url} title={block.heading || 'Embedded content'} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          </div>
        </>
      )
    default:
      return null
  }
}

export default function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((block, i) => (
        <section
          key={block.id ?? i}
          id={block.anchor || undefined}
          className={`${block.type === 'steps' ? styles.processBand : styles.section} ${block.type === 'steps' ? '' : bg(block.background)}`}
        >
          <div className={styles.wrap}><BlockView block={block} /></div>
        </section>
      ))}
    </>
  )
}
