import { useId, useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import site from '../styles/site.module.css'
import s from '../styles/savings.module.css'
import Reveal from './Reveal'
import { ArrowRightIcon, CheckIcon } from './icons'
import { savings, type Market, type Role } from '../content/savings'

const { markets, roles, kenya, text: c } = savings
/** Regions in the order they first appear in the list of countries. */
const regions = [...new Set(markets.map((m) => m.region))]

/** Yearly cost per person at home and in Kenya, in US dollars. */
function costs(m: Market, r: Role, homeSalaryUsd: number, withOverhead: boolean) {
  const home = homeSalaryUsd * (1 + m.onCostPercent / 100) + (withOverhead ? m.overheadUsd : 0)
  const kenyaSalary = r.kenyaMonthlyUsd * 12
  const away = kenyaSalary * (1 + (kenya.onCostPercent + kenya.serviceFeePercent) / 100) + (withOverhead ? kenya.overheadUsd : 0)
  return { home, away, kenyaSalary }
}

export default function SavingsCalculator() {
  const id = useId()
  const [marketIdx, setMarket] = useState(0)
  const [roleIdx, setRole] = useState(0)
  const [team, setTeam] = useState(savings.team.start)
  const [withOverhead, setWithOverhead] = useState(true)
  // The salary at home starts from our typical figure; once someone types their own, it is kept until they change the role or market.
  const [ownSalary, setOwnSalary] = useState<string | null>(null)
  // Phones only: the inputs and the quality list fold away (CSS ignores these on wider screens).
  const [inputsOpen, setInputsOpen] = useState(false)
  const [qualityOpen, setQualityOpen] = useState(false)

  const m = markets[marketIdx] ?? markets[0]
  const r = roles[roleIdx] ?? roles[0]
  const rate = m.perUsd
  const sliderMax = savings.team.sliderMax
  const typicalLocal = Math.round((r.usSalaryUsd * (m.salaryVsUsPercent / 100) * rate) / 1000) * 1000
  const salaryLocal = ownSalary == null ? typicalLocal : Math.max(0, Number(ownSalary.replace(/[^\d.]/g, '')) || 0)

  const money = useMemo(() => new Intl.NumberFormat('en-GB', { style: 'currency', currency: m.currency, maximumFractionDigits: 0 }), [m.currency])
  const per = costs(m, r, salaryLocal / rate, withOverhead)
  const home = per.home * team * rate
  const away = per.away * team * rate
  const saved = Math.max(0, home - away)
  const pct = home > 0 ? Math.round((saved / home) * 100) : 0
  const awayShare = home > 0 ? Math.min(100, (away / home) * 100) : 0

  const pickMarket = (v: string) => { setMarket(Number(v)); setOwnSalary(null) }
  const pickRole = (v: string) => { setRole(Number(v)); setOwnSalary(null) }

  if (!savings.show) return null

  return (
    <section id="savings" className={`${site.section} ${s.band}`} aria-labelledby={`${id}-title`}>
      <div className={site.wrap}>
        <Reveal className={`${site.secHead} ${site.secHeadRow}`}>
          <div>
            <div className={site.eyebrow}>{c.eyebrow}</div>
            <h2 id={`${id}-title`}>{c.title}</h2>
          </div>
          <p>{c.text}</p>
        </Reveal>

        <Reveal className={s.calc}>
          {/* ---- inputs ---- */}
          <button type="button" className={s.inputsToggle} aria-expanded={inputsOpen} aria-controls={`${id}-inputs`} onClick={() => setInputsOpen((v) => !v)}>
            <span className={s.inputsToggleText}>
              <b>{inputsOpen ? 'Your figures' : 'Adjust your figures'}</b>
              <small>{m.label} · {r.label} · {team} {team === 1 ? 'person' : 'people'}</small>
            </span>
            <span className={s.chev} aria-hidden="true" />
          </button>
          <form id={`${id}-inputs`} className={`${s.inputs} ${inputsOpen ? s.open : ''}`} onSubmit={(e) => e.preventDefault()} aria-label="Your team">
            <label className={s.field}>
              <span>Where would you otherwise hire?</span>
              <select value={marketIdx} onChange={(e) => pickMarket(e.target.value)}>
                {regions.map((region) => (
                  <optgroup key={region} label={region}>
                    {markets.map((x, i) => (x.region === region ? <option key={i} value={i}>{x.label}</option> : null))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className={s.field}>
              <span>Role</span>
              <select value={roleIdx} onChange={(e) => pickRole(e.target.value)}>
                {roles.map((x, i) => <option key={i} value={i}>{x.label}</option>)}
              </select>
            </label>
            <div className={s.field}>
              <label htmlFor={`${id}-team`}>Team size</label>
              <div className={s.rangeRow}>
                <input id={`${id}-team`} type="range" min={1} max={sliderMax} value={Math.min(team, sliderMax)}
                  style={{ '--fill': `${Math.min(100, ((team - 1) / (sliderMax - 1)) * 100)}%` } as CSSProperties} onChange={(e) => setTeam(Number(e.target.value))} aria-valuetext={`${team} ${team === 1 ? 'person' : 'people'}`} />
                <input className={s.teamNum} type="number" min={1} max={500} value={team} aria-label="Team size, in people"
                  onChange={(e) => setTeam(Math.max(1, Math.min(500, Math.round(Number(e.target.value) || 1))))} />
              </div>
            </div>
            <label className={s.field}>
              <span>Salary per person at home, a year ({m.currency})</span>
              <input type="text" inputMode="numeric" autoComplete="off" value={ownSalary ?? String(typicalLocal)}
                onFocus={(e) => e.target.select()} onChange={(e) => setOwnSalary(e.target.value.replace(/[^\d.,]/g, '').slice(0, 12))} />
              <small>{ownSalary == null ? `Typical for this role in ${m.label}. Change it to your own figure.` : <>Your figure. <button type="button" className={s.linkBtn} onClick={() => setOwnSalary(null)}>Use the typical {money.format(typicalLocal)}</button></>}</small>
            </label>
            <label className={s.check}>
              <input type="checkbox" checked={withOverhead} onChange={(e) => setWithOverhead(e.target.checked)} />
              <span>Include office, equipment and recruiting costs</span>
            </label>
          </form>

          {/* ---- results ---- */}
          <div className={s.results} aria-live="polite">
            <p className={s.saveLabel}>Estimated saving a year</p>
            <p className={s.saveFigure}>{money.format(saved)}</p>
            <p className={s.savePct}>{pct > 0 ? <><b>{pct}% less</b> for a team of {team} {team === 1 ? 'person' : 'people'}</> : 'No saving on these figures'}</p>

            <div className={s.bars} role="img" aria-label={`Yearly cost: ${m.label} ${money.format(home)}; Kenya with Avenyra Global ${money.format(away)}.`}>
              <div className={s.barRow}>
                <div className={s.barHead}><span>Hiring in {m.label}</span><b>{money.format(home)}</b></div>
                <div className={s.track}><div className={`${s.bar} ${s.barHome}`} style={{ width: '100%' }} /></div>
              </div>
              <div className={s.barRow}>
                <div className={s.barHead}><span>Your team in Kenya, with Avenyra Global</span><b>{money.format(away)}</b></div>
                <div className={s.track}><div className={`${s.bar} ${s.barKenya}`} style={{ width: `${Math.max(2, awayShare)}%` }} /></div>
              </div>
            </div>

            <dl className={s.perPerson}>
              <div><dt>Per person a month, {m.label}</dt><dd>{money.format((per.home * rate) / 12)}</dd></div>
              <div><dt>Per person a month, Kenya</dt><dd>{money.format((per.away * rate) / 12)}</dd></div>
            </dl>

            <details className={s.how}>
              <summary>How we estimate this</summary>
              <ul>
                <li>{m.label}: the salary above, plus about {Math.round(m.onCostPercent)}% in employer costs (social security, pension, insurance, benefits){withOverhead ? `, plus about ${money.format(m.overheadUsd * rate)} per person for office, equipment and recruiting` : ''}.</li>
                <li>Kenya: a typical salary of about {money.format(per.kenyaSalary * rate)} a year for this role, plus statutory employer costs (about {Math.round(kenya.onCostPercent)}%), Avenyra Global’s recruitment, HR, payroll and management support{withOverhead ? `, and about ${money.format(kenya.overheadUsd * rate)} for equipment, internet and workspace` : ''}.</li>
                <li>Currencies are converted at approximate rates.</li>
              </ul>
            </details>

            <Link to={c.ctaLink} className={`${site.btn} ${site.btnPrimary} ${s.cta}`}>{c.cta} <ArrowRightIcon /></Link>
            <p className={s.disclaimer}>{c.disclaimer}</p>
          </div>
        </Reveal>

        {/* ---- quality ---- */}
        <Reveal className={s.quality}>
          <h3>
            <button type="button" className={s.qToggle} aria-expanded={qualityOpen} aria-controls={`${id}-quality`} onClick={() => setQualityOpen((v) => !v)}>
              {c.qualityTitle}
              <span className={s.chev} aria-hidden="true" />
            </button>
          </h3>
          <ul id={`${id}-quality`} className={qualityOpen ? s.open : undefined}>
            {c.quality.map((q) => (
              <li key={q.title}>
                <span className={s.qIcon} aria-hidden="true"><CheckIcon size={16} /></span>
                <span><b>{q.title}</b><span>{q.text}</span></span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  )
}
