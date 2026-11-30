import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { FACTOR_META, FACTOR_ORDER, factorRows, regionSentence, fmt1, fmt2 } from '../lib/regionText.js'

// Strain over time: the global-index score for this region across all six
// years, with the income-group peer mean as a dashed line. Clicking a point
// (or a year chip) switches the whole panel to that year.
function StrainTimeChart({ years, scores, peerScores, yearIdx, onPick }) {
  const x = (i) => 34 + (i * 300) / Math.max(1, years.length - 1)
  const y = (v) => 118 - (v * 96) / 100
  const line = (arr) =>
    arr
      .map((v, i) => (v == null ? '' : `${arr[i - 1] == null ? 'M' : 'L'}${x(i)},${y(v)}`))
      .join(' ')
  return (
    <svg
      className="strain-chart"
      viewBox="0 0 340 138"
      role="img"
      aria-label="Global index score by year, 0 to 100. Higher is more strain."
    >
      {[0, 25, 50, 75, 100].map((tick) => (
        <g key={tick}>
          <line x1="34" x2="334" y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
          <text x="27" y={y(tick) + 3} textAnchor="end" fontSize="10" fill="var(--ink-soft)">
            {tick}
          </text>
        </g>
      ))}
      <line x1={x(yearIdx)} x2={x(yearIdx)} y1="14" y2="118" stroke="var(--rust)" strokeDasharray="4 3" />
      <path d={line(peerScores)} fill="none" stroke="var(--ink-soft)" strokeWidth="2" strokeDasharray="6 4" />
      <path d={line(scores)} fill="none" stroke="var(--teal)" strokeWidth="2.5" />
      {scores.map((v, i) =>
        v == null ? null : (
          <circle
            key={years[i]}
            cx={x(i)}
            cy={y(v)}
            r={i === yearIdx ? 4.5 : 3}
            fill={i === yearIdx ? 'var(--teal)' : 'var(--card)'}
            stroke="var(--teal)"
            strokeWidth="1.6"
            style={{ cursor: 'pointer' }}
            onClick={() => onPick(i)}
          >
            <title>{`${years[i]}: ${fmt1(v)} of 100`}</title>
          </circle>
        ),
      )}
      {years.map((yr, i) => (
        <text key={yr} x={x(i)} y="132" textAnchor="middle" fontSize="10" fill="var(--ink-soft)">
          {String(yr).slice(2)}
        </text>
      ))}
      {scores.map((v, i) => (
        <rect
          key={`h${years[i]}`}
          x={x(i) - 12}
          y="14"
          width="24"
          height="104"
          fill="transparent"
          onClick={() => onPick(i)}
        />
      ))}
    </svg>
  )
}

// The four-factor comparison bars: this region's value against the median of
// its income group and year. The worst-offending factor (furthest above its
// peer typical, from the CSV's own z-score columns) comes first, in a warm
// alert color; the other three stay quiet.
function FactorBars({ region }) {
  const rows = factorRows(region)
  return (
    <div className="factors">
      <div className="factors-legend">
        <span className="dot dot-region" aria-hidden="true" /> this region
        <span className="dot dot-peer" aria-hidden="true" /> peer typical (median)
      </div>
      {rows.map((row) => {
        const max = Math.max(row.value, row.peer) || 1
        return (
          <div className={`factor ${row.worst ? 'is-worst' : ''}`} key={row.key}>
            <div className="factor-head">
              <span className="factor-label">{FACTOR_META[row.key].label}</span>
              {row.worst && <span className="factor-chip">stands out most</span>}
              <span className="factor-value">
                {fmt1(row.value)}
                <span className="factor-vs"> vs {fmt1(row.peer)} typical</span>
              </span>
            </div>
            <div className="factor-track">
              <div
                className="fbar fbar-region"
                style={{ '--w': row.value / max }}
                role="img"
                aria-label={`${fmt1(row.value)} at this region`}
              />
            </div>
            <div className="factor-track">
              <div
                className="fbar fbar-peer"
                style={{ '--w': row.peer / max }}
                role="img"
                aria-label={`${fmt1(row.peer)} at peer systems`}
              />
            </div>
          </div>
        )
      })}
      <p className="factor-note">
        {FACTOR_META[rows[0].key].label.toLowerCase()} sits first because it runs furthest above
        its peer typical. Peer typical is the median across systems in the same income group
        and year.
      </p>
    </div>
  )
}

// The region panel: the full six-year deep dive. The year chips and the
// over-time chart switch every number on the panel to the chosen year;
// ranks come from the within-year ranking on the global index, and the
// peer line is the mean global-index score of the region's income group.
export default function RegionPanel({
  region,
  country,
  honesty,
  annual,
  peerMedians,
}) {
  const years = annual.years
  const [yearIdx, setYearIdx] = useState(years.length - 1)
  const rec = annual.byCode[region.code]
  const year = years[yearIdx]
  const score = rec ? rec.scores[yearIdx] : region.fragilityScore
  const rank = rec ? rec.ranks[yearIdx] : null
  const flag = rec ? rec.flags[yearIdx] : null
  const peers = peerMedians[`${region.incomeGroup}|${year}`]
  const peerMean = annual.peerScoreMean[`${region.incomeGroup}|${year}`]
  const summary = annual.summaries[region.code]

  // The same region, re-typed to the selected year so every existing helper
  // (sentence, factor rows) reads the right numbers without duplication.
  const yearRegion = useMemo(() => {
    if (!rec) return region
    const factors = {}
    FACTOR_ORDER.forEach((key, i) => {
      factors[key] = {
        value: rec.raws[i][yearIdx],
        z: rec.zs[i][yearIdx],
        peer: peers ? peers[key] : region.factors[key].peer,
      }
    })
    return { ...region, year, fragilityScore: score ?? region.fragilityScore, factors }
  }, [region, rec, yearIdx, peers, score, year, yearIdx])

  const [openExact, setOpenExact] = useState(false)

  return (
    <section className="panel region-panel" aria-label={`${region.name} strain detail`}>
      <h2 className="panel-title">{region.name}</h2>
      <p className="panel-sub">
        {region.incomeGroup} · {region.healthcareModel} · {year} data
      </p>

      <p className="region-sentence">{regionSentence(yearRegion)}</p>

      <div className="strain-over-time">
        <div className="strain-score-row">
          <div className="strain-score">
            <span className="strain-score-value">{score == null ? '—' : fmt1(score)}</span>
            <span className="strain-score-unit">/ 100 global index</span>
          </div>
          <div className="strain-score-side">
            {rank != null && (
              <span className="chip chip-rust">rank #{rank} of 212 in {year}</span>
            )}
            {flag && (
              <span className={`chip ${flag.includes('top') ? 'chip-rust' : ''}`}>
                {flag.includes('top') ? 'top decile: highest strain' : 'least strained decile'}
              </span>
            )}
          </div>
        </div>
        <StrainTimeChart
          years={years}
          scores={rec ? rec.scores : []}
          peerScores={years.map((yr) => annual.peerScoreMean[`${region.incomeGroup}|${yr}`])}
          yearIdx={yearIdx}
          onPick={setYearIdx}
        />
        <div className="year-chips" role="group" aria-label="Choose a year">
          {years.map((yr, i) => (
            <button
              key={yr}
              className={`year-chip ${i === yearIdx ? 'is-active' : ''}`}
              onClick={() => setYearIdx(i)}
              aria-pressed={i === yearIdx}
            >
              {yr}
            </button>
          ))}
        </div>
        <p className="strain-note">
          {peerMean != null && score != null && (
            <>
              The {region.incomeGroup.toLowerCase()} peer mean is {fmt1(peerMean)} in {year}; this
              region runs{' '}
              <strong>{score - peerMean >= 0 ? '+' : ''}{fmt1(score - peerMean)}</strong> points
              against it.{' '}
            </>
          )}
          {summary && (
            <>
              Six-year average {fmt2(summary.meanScore)}, rank #{summary.histRank} of 212 across
              the full sample.
            </>
          )}
        </p>
      </div>

      <FactorBars region={yearRegion} />

      <div className="rank-journey" aria-label="Rank on the global index by year">
        <div className="rank-journey-label">Rank on the global index · #1 is most strain</div>
        <div className="rank-journey-row">
          {years.map((yr, i) => (
            <div key={yr} className={`rank-cell ${i === yearIdx ? 'is-active' : ''}`}>
              <span className="rank-cell-year">{yr}</span>
              <span className="rank-cell-value">
                {rec && rec.ranks[i] != null ? `#${rec.ranks[i]}` : '—'}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className={`inv-expansion ${openExact ? 'is-open' : ''}`}>
        <button
          className="inv-expansion-head"
          onClick={() => setOpenExact((o) => !o)}
          aria-expanded={openExact}
        >
          <ChevronDown size={15} strokeWidth={2.4} aria-hidden="true" />
          Exact annual numbers for {region.name}
        </button>
        {openExact && rec && (
          <div className="table-scroll">
            <table className="inv-table">
              <thead>
                <tr>
                  <th>Year</th>
                  <th>Score</th>
                  <th>Rank</th>
                  <th>Peer mean</th>
                  {FACTOR_ORDER.map((k) => (
                    <th key={k}>{FACTOR_META[k].label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {years.map((yr, i) => {
                  const pm = annual.peerScoreMean[`${region.incomeGroup}|${yr}`]
                  return (
                    <tr key={yr} className={i === yearIdx ? 'rank-active-row' : ''}>
                      <th scope="row">{yr}</th>
                      <td className="table-number">{rec.scores[i] == null ? '—' : fmt1(rec.scores[i])}</td>
                      <td className="table-number">{rec.ranks[i] != null ? `#${rec.ranks[i]}` : '—'}</td>
                      <td className="table-number">{pm == null ? '—' : fmt1(pm)}</td>
                      {FACTOR_ORDER.map((k, f) => (
                        <td key={k} className="table-number">
                          {rec.raws[f][i] == null ? '—' : fmt1(rec.raws[f][i])}
                          <small className="z-note">
                            {rec.zs[f][i] == null ? '' : `${rec.zs[f][i] > 0 ? '+' : ''}${fmt1(rec.zs[f][i])} σ`}
                          </small>
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="honesty-note">
        What this scoring explains well and weakly, across the full sample of{' '}
        {honesty.nObservations.toLocaleString('en-US')} observations: workforce strain tracks about
        half the variation in average length of stay (R² {honesty.r2Stay.toFixed(3)}) and in
        emergency-department waits (R² {honesty.r2EdWait.toFixed(3)}). It explains 30-day
        readmissions only weakly (R² {honesty.r2Readmission.toFixed(3)}), so a high readmission
        number is a reason to look closer, not a verdict.
      </p>
    </section>
  )
}
