import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { fmt1, fmtInt } from '../lib/regionText.js'
import buildCatalog from '../lib/catalog.js'
import RegionPicker from './RegionPicker.jsx'

// The published frontier classifications, shipped as one-letter codes.
const QUAD_LABELS = {
  R: 'Lean / Resilient',
  H: 'High-Spend Resilient',
  L: 'Low-Spend Strained',
  W: 'High-Spend High-Waste',
}
const QUAD_SHORT = {
  R: 'lean / resilient',
  H: 'high-spend resilient',
  L: 'low-spend strained',
  W: 'high-spend high-waste',
}

// The four benchmark metrics. The first element of each pair is the region's
// value, the second the published income-group median. Outcome metrics carry
// a better-direction and a published quadrant classification; spending only
// gets a median comparison, because high or low spend is not good or bad on
// its own.
const METRICS = [
  {
    key: 'spend',
    label: 'Spending per person',
    unit: 'USD',
    gapUnit: 'USD',
    fmt: (v) => `$${fmtInt(v)}`,
    quadSlot: null,
    lowerIsBetter: null,
  },
  {
    key: 'readm',
    label: '30-day readmissions',
    unit: '%',
    gapUnit: 'percentage points',
    fmt: (v) => `${fmt1(v)}%`,
    quadSlots: { income: 1, global: 0 },
    lowerIsBetter: true,
  },
  {
    key: 'exmort',
    label: 'Excess deaths',
    unit: 'per 100,000',
    gapUnit: 'per 100,000',
    fmt: (v) => fmt1(v),
    quadSlots: { income: 3, global: 2 },
    lowerIsBetter: true,
  },
  {
    key: 'ed4hr',
    label: 'Emergency care within 4 hours',
    unit: '%',
    gapUnit: 'percentage points',
    fmt: (v) => `${fmt1(v)}%`,
    quadSlots: { income: 5, global: 4 },
    lowerIsBetter: false,
  },
]

const median = (values) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2
}

// Benchmark intelligence: how a region compares with its peers on spending
// and outcomes. The reference is either the published income-group medians
// or a median calculated across the selected year; the quadrant labels come
// from the published dual benchmark, never recomputed here.
export default function BenchmarkView({ appData }) {
  const { annual, frontier, regionsByCountry, countries } = appData
  const years = annual.years

  const catalog = useMemo(
    () => buildCatalog(countries, regionsByCountry),
    [countries, regionsByCountry],
  )

  // Open on the most strained region of the latest year, matching the
  // explorer's opening comparison.
  const [code, setCode] = useState(() => {
    const latest = years.length - 1
    let worst = null
    for (const [entry, rec] of Object.entries(annual.byCode)) {
      const v = rec.scores[latest]
      if (v != null && (!worst || v > worst[1])) worst = [entry, v]
    }
    return worst?.[0] ?? catalog.list[0].code
  })
  const [yearIdx, setYearIdx] = useState(years.length - 1)
  const [basis, setBasis] = useState('income') // income | global

  const rec = frontier.byCode[code]
  const aRec = annual.byCode[code]
  const year = years[yearIdx]
  const incomeGroup = aRec?.incomeGroup ?? ''
  const income = basis === 'income'

  // The comparison group: same income group, or every region in the year.
  const cohortCodes = useMemo(
    () =>
      Object.keys(frontier.byCode).filter(
        (c) => !income || annual.byCode[c].incomeGroup === incomeGroup,
      ),
    [frontier, annual, income, incomeGroup],
  )
  const cohortValue = (m, c) => frontier.byCode[c].metrics[m][yearIdx]?.[0]

  const disagrees = rec?.disagrees[yearIdx] ?? [false, false, false, false]
  const disagreeList = [
    disagrees[0] && '30-day readmissions',
    disagrees[1] && 'excess deaths',
    disagrees[2] && 'emergency care',
  ].filter(Boolean)
  const entry = catalog.byCode[code]

  return (
    <section className="explorer benchmark" aria-label="Benchmark intelligence">
      <div className="explorer-inner">
        <h2 className="inventory-title">Benchmark intelligence</h2>
        <p className="panel-sub">
          How does one region compare with its peers on spending and outcomes? The reference is
          either the published income-group medians or a worldwide median calculated across the
          selected year; the quadrant labels come from the published benchmark.
        </p>

        <div className="explorer-controls">
          <RegionPicker label="Region" value={code} catalog={catalog} onChange={setCode} />
          <div className="benchmark-basis" role="group" aria-label="Benchmark basis">
            <button
              type="button"
              className={income ? 'is-active' : ''}
              onClick={() => setBasis('income')}
              aria-pressed={income}
            >
              Income peers
            </button>
            <button
              type="button"
              className={!income ? 'is-active' : ''}
              onClick={() => setBasis('global')}
              aria-pressed={!income}
            >
              Worldwide
            </button>
          </div>
        </div>

        <div className="general-timeline">
          <span className="general-timeline-label">Year</span>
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
        </div>

        {rec ? (
          <>
            <p className="benchmark-cohort">
              <strong>{entry ? entry.name : code}</strong> · {entry?.country ?? ''} ·{' '}
              {incomeGroup} · {cohortCodes.length} regions in the {year} comparison group
            </p>
            <small className="explorer-note">
              {income
                ? 'Reference markers use the published income-group medians.'
                : 'Reference markers use medians calculated from the selected year. Official worldwide classification thresholds are not exported, so the quadrant labels come directly from the published results.'}
            </small>

            <div className="metric-grid benchmark-grid">
              {METRICS.map((metric) => {
                const pair = rec.metrics[metric.key][yearIdx]
                const [value, incomeMed] = pair ?? [null, null]
                const cohortValues = cohortCodes
                  .map((c) => cohortValue(metric.key, c))
                  .filter((v) => v != null)
                const reference = income
                  ? incomeMed
                  : median(cohortValues)
                const gap = value != null && reference != null ? value - reference : null
                const max = Math.max(1, reference ?? 1, ...cohortValues)
                const rank =
                  metric.lowerIsBetter == null || value == null
                    ? null
                    : 1 +
                      cohortValues.filter((v) =>
                        metric.lowerIsBetter ? v < value : v > value,
                      ).length
                const quadCode =
                  metric.quadSlots ? rec.quads[yearIdx][metric.quadSlots[basis]] : null
                const quadLabel = quadCode ? QUAD_LABELS[quadCode] : null
                return (
                  <div className="card inv-panel benchmark-card" key={metric.key}>
                    <h3 className="inv-panel-title">{metric.label}</h3>
                    <div className="benchmark-value">
                      {value == null ? '—' : metric.fmt(value)} <small>{metric.unit}</small>
                    </div>
                    <div
                      className="benchmark-bar"
                      role="img"
                      aria-label={
                        value == null
                          ? 'No value'
                          : `${metric.fmt(value)} ${metric.unit} versus median ${
                              reference == null ? 'unknown' : metric.fmt(reference)
                            } ${metric.unit}`
                      }
                    >
                      <i style={{ width: `${(value / max) * 100}%` }} />
                      <b style={{ left: `${(reference / max) * 100}%` }} />
                    </div>
                    <small className="benchmark-bar-note">Bar: region · marker: median</small>
                    <p className="benchmark-gap">
                      {gap == null
                        ? 'No comparison for this year.'
                        : gap === 0
                          ? 'Matches the median.'
                          : `${
                              metric.gapUnit === 'USD'
                                ? `$${fmtInt(Math.abs(gap))}`
                                : fmt1(Math.abs(gap))
                            } ${metric.gapUnit} ${gap < 0 ? 'below' : 'above'} the median.`}
                      {metric.lowerIsBetter != null
                        ? ` ${metric.lowerIsBetter ? 'Lower' : 'Higher'} is better for this outcome.`
                        : ' Spending is the axis of the comparison, not a scored outcome, so it carries no rank.'}
                    </p>
                    {rank != null && quadLabel && (
                      <small className="explorer-note">
                        Outcome rank {rank} of {cohortCodes.length} (1 is best) · published
                        classification:{' '}
                        <span className={`benchmark-quad q-${quadCode}`}>{quadLabel}</span> versus{' '}
                        {income ? 'income peers' : 'the world'}
                      </small>
                    )}
                    <details className="benchmark-exact">
                      <summary>
                        <ChevronDown size={13} strokeWidth={2.4} aria-hidden="true" />
                        Exact comparison
                      </summary>
                      <small>
                        Median {reference == null ? '—' : metric.fmt(reference)} {metric.unit} ·
                        gap {gap == null ? '—' : `${gap > 0 ? '+' : ''}${fmt1(gap)}`}{' '}
                        {metric.gapUnit} · chart range 0 to{' '}
                        {metric.gapUnit === 'USD' ? `$${fmtInt(max)}` : fmt1(max)} {metric.unit}
                      </small>
                    </details>
                  </div>
                )
              })}
            </div>

            {disagrees[3] && (
              <div className="benchmark-disagree">
                <strong>Classification disagrees between benchmarks.</strong> For this region in{' '}
                {year}, the worldwide and income-peer views put it in different quadrants on{' '}
                {disagreeList.join(', ')}. The cards above show the{' '}
                {income ? 'income-peer' : 'worldwide'} version, so switch the basis to see the
                other reading.
              </div>
            )}
          </>
        ) : (
          <p>No benchmark data for this region.</p>
        )}
      </div>
    </section>
  )
}
