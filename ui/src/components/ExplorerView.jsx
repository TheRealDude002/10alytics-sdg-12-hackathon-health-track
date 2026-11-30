import { useMemo, useState } from 'react'
import { ChevronDown, Plus, X } from 'lucide-react'
import { fmt1, fmt2 } from '../lib/regionText.js'
import buildCatalog from '../lib/catalog.js'
import RegionPicker from './RegionPicker.jsx'

// The four comparison line styles: distinct on the warm theme and in the
// dashed patterns, so the radar and the history chart stay readable even in
// grayscale printouts.
const SERIES_STYLES = [
  { color: '#c05b2b', pattern: '' },
  { color: '#144f47', pattern: '7 3' },
  { color: '#906514', pattern: '2 3' },
  { color: '#53637b', pattern: '9 3 2 3' },
]
const RADAR_LABELS = ['Burnout', 'Vacancies', 'Readmissions', 'Length of stay']
const FACTOR_SLOTS = [0, 1, 2, 3]
const signed = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${fmt2(v)}`)

// Radar of the four standardized factors. Each axis runs from -limit to
// +limit standard deviations against the region's own income group in its
// selected year; the dashed ring is the peer mean (zero). Standardization is
// what makes a 2019 region comparable with a 2024 one on the same axes.
function SignedRadar({ series, limit }) {
  const point = (index, value) => {
    const angle = (index * Math.PI) / 2
    const radius = (68 * (value + limit)) / (2 * limit)
    return [170 + Math.sin(angle) * radius, 98 - Math.cos(angle) * radius]
  }
  const ring = (value) =>
    RADAR_LABELS.map((_, index) => point(index, value).join(',')).join(' ')
  const labelPos = [
    [170, 12],
    [256, 102],
    [170, 192],
    [84, 102],
  ]
  return (
    <>
      <svg
        className="explorer-radar"
        viewBox="0 0 340 196"
        role="img"
        aria-label={`Four standardized factors, scale -${limit} to +${limit} standard deviations. Exact values follow in the table.`}
      >
        <polygon points={ring(limit)} fill="var(--teal-soft)" stroke="var(--line)" />
        {RADAR_LABELS.map((label, index) => {
          const [x, y] = point(index, limit)
          const [tx, ty] = labelPos[index]
          return (
            <g key={label}>
              <line x1="170" y1="98" x2={x} y2={y} stroke="var(--line)" />
              <text
                x={tx}
                y={ty}
                textAnchor={index === 1 ? 'start' : index === 3 ? 'end' : 'middle'}
              >
                {label}
              </text>
            </g>
          )
        })}
        <polygon points={ring(0)} fill="none" stroke="var(--ink-soft)" strokeDasharray="3 3" />
        {series.map(({ name, zs, color, pattern }) => (
          <g key={name}>
            <polygon
              points={zs.map((value, index) => point(index, value).join(',')).join(' ')}
              fill={color}
              fillOpacity=".045"
              stroke={color}
              strokeWidth="2"
              strokeDasharray={pattern}
            />
            {zs.map((value, index) => {
              const [cx, cy] = point(index, value)
              return (
                <circle key={index} cx={cx} cy={cy} r="3" fill={color}>
                  <title>{`${name} · ${RADAR_LABELS[index]} · ${signed(value)} σ`}</title>
                </circle>
              )
            })}
          </g>
        ))}
      </svg>
      <small className="explorer-note">
        Center -{limit} σ · dashed ring 0 σ (income-group peer mean) · outer edge +{limit} σ
      </small>
    </>
  )
}

// Annual history lines on the 0-100 global index, one per selected region.
// Each region's dot is filled in its own selected year; the vertical marker
// appears when every region shares the same year (the general timeline).
function ScoreHistory({ years, series, syncedYearIdx, onPick }) {
  const x = (i) => 32 + (i * 418) / Math.max(1, years.length - 1)
  const y = (v) => 124 - v * 1.08
  return (
    <svg
      className="explorer-history"
      viewBox="0 0 480 150"
      role="img"
      aria-label="Annual global index score by year, 0 to 100. Exact values are in the tables."
    >
      {[0, 25, 50, 75, 100].map((tick) => (
        <g key={tick}>
          <line x1="32" x2="450" y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
          <text x="25" y={y(tick) + 3} textAnchor="end" fontSize="10" fill="var(--ink-soft)">
            {tick}
          </text>
        </g>
      ))}
      {syncedYearIdx != null && (
        <line
          x1={x(syncedYearIdx)}
          x2={x(syncedYearIdx)}
          y1="16"
          y2="124"
          stroke="var(--rust)"
          strokeDasharray="4 3"
        />
      )}
      {series.map(({ name, scores, yearIdx, color, pattern, slotIndex }) => (
        <g key={name}>
          <path
            d={scores
              .map((v, i) => (v == null ? '' : `${scores[i - 1] == null ? 'M' : 'L'}${x(i)},${y(v)}`))
              .join(' ')}
            fill="none"
            stroke={color}
            strokeWidth="2.25"
            strokeDasharray={pattern}
          />
          {scores.map((v, i) =>
            v == null ? null : (
              <circle
                key={i}
                cx={x(i)}
                cy={y(v)}
                r={i === yearIdx ? 4.5 : 3}
                fill={i === yearIdx ? color : 'var(--card)'}
                stroke={color}
                strokeWidth="1.6"
                style={{ cursor: 'pointer' }}
                onClick={() => onPick(slotIndex, i)}
              >
                <title>{`${name} · ${years[i]} · ${fmt1(v)} / 100`}</title>
              </circle>
            ),
          )}
        </g>
      ))}
      {years.map((yr, i) => (
        <text key={yr} x={x(i)} y="143" textAnchor="middle" fontSize="10" fill="var(--ink-soft)">
          {yr}
        </text>
      ))}
    </svg>
  )
}

function Legend({ series, mixed }) {
  return (
    <ul className="explorer-legend" aria-label="Chart legend">
      {series.map(({ name, year, color, pattern }) => (
        <li key={name}>
          <svg viewBox="0 0 24 8" aria-hidden="true">
            <line x1="0" x2="24" y1="4" y2="4" stroke={color} strokeWidth="2.5" strokeDasharray={pattern} />
          </svg>
          {mixed ? `${name} · ${year}` : name}
        </li>
      ))}
    </ul>
  )
}

// The per-region year timeline shown under each selected region.
function YearTimeline({ years, yearIdx, onPick }) {
  return (
    <div className="year-chips slot-years" role="group" aria-label="Year for this region">
      {years.map((yr, i) => (
        <button
          key={yr}
          className={`year-chip ${i === yearIdx ? 'is-active' : ''}`}
          onClick={() => onPick(i)}
          aria-pressed={i === yearIdx}
        >
          {yr}
        </button>
      ))}
    </div>
  )
}

// The comparative explorer: two to four regions side by side on the global
// index. Each slot keeps its own year, so a 2019 region can stand against a
// 2020 one; the general timeline above sets every slot to the same year.
// Scores, ranks and gaps all use the same global-index numbers as the globe
// side of the app; the radar adds the income-group standardization so the
// factor shapes can be compared fairly.
export default function ExplorerView({ appData }) {
  const { annual, regionsByCountry, countries } = appData
  const years = annual.years

  const catalog = useMemo(
    () => buildCatalog(countries, regionsByCountry),
    [countries, regionsByCountry],
  )

  // A sensible opening comparison: the most strained region of the latest
  // year against the least strained one, on the global index.
  const [slots, setSlots] = useState(() => {
    const latest = years.length - 1
    let worst = null
    let best = null
    for (const [code, rec] of Object.entries(annual.byCode)) {
      const v = rec.scores[latest]
      if (v == null) continue
      if (!worst || v > worst[1]) worst = [code, v]
      if (!best || v < best[1]) best = [code, v]
    }
    return [
      { code: worst?.[0] ?? catalog.list[0].code, yearIdx: latest },
      { code: best?.[0] ?? catalog.list[1].code, yearIdx: latest },
    ]
  })

  const setSlot = (index, patch) =>
    setSlots((current) => current.map((s, p) => (p === index ? { ...s, ...patch } : s)))
  const setAllYears = (yearIdx) =>
    setSlots((current) => current.map((s) => ({ ...s, yearIdx })))

  const series = slots
    .map((slot, index) => ({ slot, slotIndex: index, ...SERIES_STYLES[index] }))
    .filter(({ slot }) => slot.code)
    .map(({ slot, slotIndex, ...style }) => {
      const entry = catalog.byCode[slot.code]
      const rec = annual.byCode[slot.code]
      return {
        slotIndex,
        code: slot.code,
        name: entry ? entry.name : slot.code,
        country: entry?.country ?? '',
        yearIdx: slot.yearIdx,
        year: years[slot.yearIdx],
        incomeGroup: rec?.incomeGroup ?? '',
        scores: rec ? rec.scores : [],
        score: rec ? rec.scores[slot.yearIdx] : null,
        rank: rec ? rec.ranks[slot.yearIdx] : null,
        zs: rec ? FACTOR_SLOTS.map((f) => rec.zs[f][slot.yearIdx]) : [],
        raws: rec ? FACTOR_SLOTS.map((f) => rec.raws[f][slot.yearIdx]) : [],
        summary: annual.summaries[slot.code],
        ...style,
      }
    })

  const mixed = series.length > 1 && series.some((s) => s.yearIdx !== series[0].yearIdx)
  const syncedYearIdx =
    series.length && series.every((s) => s.yearIdx === series[0].yearIdx) ? series[0].yearIdx : null
  const limit = Math.max(
    1,
    ...series.flatMap((s) => s.zs.filter((z) => z != null).map((z) => Math.abs(z))),
  )
  const baseline = series[0]?.score

  return (
    <section className="explorer" aria-label="Compare regions">
      <div className="explorer-inner">
        <h2 className="inventory-title">Compare regions</h2>
        <p className="panel-sub">
          Two to four regions side by side on the global strain index. Search for any place by
          name; each region keeps its own year, so a 2019 region can stand against a 2020 one.
        </p>

        <div className="explorer-controls">
          {slots.map((slot, index) => (
            <div key={index} className="explorer-slot">
              <RegionPicker
                label={`Region ${index + 1}`}
                value={slot.code}
                catalog={catalog}
                onChange={(code) => setSlot(index, { code })}
              />
              {index >= 2 && (
                <button
                  type="button"
                  className="explorer-remove"
                  aria-label={`Remove region ${index + 1}`}
                  onClick={() => setSlots((current) => current.filter((_, p) => p !== index))}
                >
                  <X size={14} strokeWidth={2.4} aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
          {slots.length < 4 && (
            <button
              type="button"
              className="explorer-add"
              onClick={() =>
                setSlots((current) => [...current, { code: null, yearIdx: years.length - 1 }])
              }
            >
              <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
              Add region
            </button>
          )}
        </div>

        <div className="general-timeline">
          <span className="general-timeline-label">All regions · same year</span>
          <div className="year-chips" role="group" aria-label="Set every region to the same year">
            {years.map((yr, i) => (
              <button
                key={yr}
                className={`year-chip ${syncedYearIdx === i ? 'is-active' : ''}`}
                onClick={() => setAllYears(i)}
                aria-pressed={syncedYearIdx === i}
              >
                {yr}
              </button>
            ))}
          </div>
          {mixed && (
            <span className="general-timeline-note">
              Years differ between regions; pick a year here to line them all up.
            </span>
          )}
        </div>

        <div className="metric-grid explorer-metrics">
          {series.map(({ code, name, country, incomeGroup, score, rank, year, yearIdx, slotIndex, color }) => (
            <div className="metric-card" key={code} style={{ borderTop: `3px solid ${color}` }}>
              <div className="metric-top">
                <span className="metric-label">{name}</span>
              </div>
              <div className="metric-value">
                {score == null ? '—' : fmt1(score)} <small>/ 100</small>
              </div>
              <div className="metric-sub">
                {country} · {incomeGroup} · {year}
              </div>
              <span className="chip chip-rust metric-chip">
                rank #{rank ?? '—'} of 212 in {year}
              </span>
              <YearTimeline
                years={years}
                yearIdx={yearIdx}
                onPick={(i) => setSlot(slotIndex, { yearIdx: i })}
              />
            </div>
          ))}
        </div>

        <div className="explorer-grid">
          <div className="card inv-panel">
            <h3 className="inv-panel-title">Strain factors</h3>
            <SignedRadar series={series} limit={limit} />
            <Legend series={series} mixed={mixed} />
            {mixed && (
              <small className="explorer-note">
                Each polygon uses its region's own selected year; the standardization is what makes
                the shapes comparable.
              </small>
            )}
          </div>
          <div className="card inv-panel">
            <h3 className="inv-panel-title">Historical strain</h3>
            <ScoreHistory
              years={years}
              series={series}
              syncedYearIdx={syncedYearIdx}
              onPick={(slotIndex, i) => setSlot(slotIndex, { yearIdx: i })}
            />
            <Legend series={series} mixed={mixed} />
            <small className="explorer-note">
              {syncedYearIdx != null
                ? `Annual global index score out of 100. The vertical line marks ${years[syncedYearIdx]}.`
                : "Annual global index score out of 100. Each filled dot marks its own region's selected year."}
            </small>
          </div>
        </div>

        <div className="card inv-panel">
          <h3 className="inv-panel-title">Factor comparison</h3>
          <small className="explorer-note">
            Raw values with the income-group standardization (σ) for each region's selected year.
            Zero is the peer mean; positive runs above it.
          </small>
          <div className="table-scroll">
            <table className="inv-table">
              <thead>
                <tr>
                  <th>Factor</th>
                  {series.map(({ code, name, year, color }) => (
                    <th key={code} style={{ color }}>
                      {name} {mixed ? `· ${year}` : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {RADAR_LABELS.map((label, f) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    {series.map(({ code, raws, zs }) => (
                      <td key={code} className="table-number">
                        {raws[f] == null ? '—' : fmt1(raws[f])}
                        <small className="z-note">{signed(zs[f])} σ</small>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card inv-panel">
          <h3 className="inv-panel-title">Comparison details</h3>
          <small className="explorer-note">
            Rank 1 is highest strain on the global index. On a small screen, swipe the table
            sideways to see every column. Gaps are measured against{' '}
            {series[0]?.name ?? 'the first region'}
            {mixed
              ? ' in its selected year; the 0-100 index is the same in every year, so cross-year gaps stay readable.'
              : ` for ${series[0]?.year}.`}
          </small>
          <div className="table-scroll">
            <table className="inv-table">
              <thead>
                <tr>
                  <th>Region</th>
                  <th>Country</th>
                  <th>Income group</th>
                  <th>Year</th>
                  <th>Score</th>
                  <th>Gap (points)</th>
                  <th>Rank</th>
                  <th>6-year average</th>
                  <th>All-time rank</th>
                </tr>
              </thead>
              <tbody>
                {series.map(({ code, name, country, incomeGroup, score, rank, year, summary }) => (
                  <tr key={code}>
                    <th scope="row">{name}</th>
                    <td>{country}</td>
                    <td>{incomeGroup}</td>
                    <td className="table-number">{year}</td>
                    <td className="table-number">{score == null ? '—' : fmt1(score)}</td>
                    <td className="table-number">
                      {score != null && baseline != null ? signed(score - baseline) : '—'}
                    </td>
                    <td className="table-number">#{rank ?? '—'}</td>
                    <td className="table-number">{summary ? fmt2(summary.meanScore) : '—'}</td>
                    <td className="table-number">#{summary?.histRank ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ExactScores years={years} series={series} />
        </div>
      </div>
    </section>
  )
}

function ExactScores({ years, series }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`inv-expansion ${open ? 'is-open' : ''}`}>
      <button className="inv-expansion-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <ChevronDown size={15} strokeWidth={2.4} aria-hidden="true" />
        Exact historical scores
      </button>
      {open && (
        <div className="table-scroll">
          <table className="inv-table">
            <thead>
              <tr>
                <th>Region</th>
                {years.map((yr) => (
                  <th key={yr}>{yr}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {series.map(({ code, name, scores }) => (
                <tr key={code}>
                  <th scope="row">{name}</th>
                  {scores.map((v, i) => (
                    <td key={i} className="table-number">
                      {v == null ? '—' : fmt1(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
