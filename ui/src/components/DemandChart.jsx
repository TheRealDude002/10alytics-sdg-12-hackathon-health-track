import { useMemo, useState } from 'react'
import { fmt1, fmtInt } from '../lib/regionText.js'

const INK = '#1f3a34'
const RUST = '#c05b2b'
const shortDate = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' })

// Daily demand timeline for one medicine at one pharmacy: the last 60 days of
// recorded dispensing (solid) against the next 30 days of forecast (dashed),
// with a slider to read off any exact day. Gaps are missing records, shown
// as such rather than smoothed over.
export default function DemandChart({ pharma, locationId, medicineId }) {
  const key = `${locationId}|${medicineId}`
  const hist = pharma.historyDaily.series[key] || []
  const histDates = pharma.historyDaily.dates
  const fcst = pharma.forecastDaily.series[key] || []
  const fcstDates = pharma.forecastDaily.dates

  const points = useMemo(
    () => [
      ...histDates.map((date, i) => ({ date, value: hist[i] ?? null })),
      ...fcstDates.map((date, i) => ({ date, value: fcst[i] ?? null })),
    ],
    [histDates, hist, fcstDates, fcst],
  )

  const [active, setActive] = useState(histDates.length - 1)
  const idx = Math.min(active, points.length - 1)
  const current = points[idx]
  const isForecast = idx >= histDates.length

  if (!points.some((p) => p.value != null)) {
    return <p>No recorded or forecast timeline is available for this medicine.</p>
  }

  const top = Math.max(1, ...points.flatMap(({ value }) => (value == null ? [] : [value])))
  const max = Math.ceil(top / 10) * 10
  const x = (i) => 48 + (i * 652) / (points.length - 1)
  const y = (v) => 166 - (142 * v) / max
  const path = (start, end) =>
    points
      .slice(start, end)
      .map(({ value }, i) =>
        value == null
          ? ''
          : `${i === 0 || points[start + i - 1].value == null ? 'M' : 'L'}${x(start + i)},${y(value)}`,
      )
      .join(' ')
  const cutover = (x(histDates.length - 1) + x(histDates.length)) / 2
  const labelIdx = [0, Math.floor(points.length / 3), histDates.length - 1, points.length - 1]

  return (
    <>
      <div className="demand-legend">
        <span>
          <i className="demand-swatch demand-swatch-solid" aria-hidden="true" /> Solid: dispensed
        </span>
        <span>
          <i className="demand-swatch demand-swatch-dash" aria-hidden="true" /> Dashed: forecast
        </span>
      </div>
      <svg
        className="demand-chart"
        viewBox="0 0 728 197"
        role="img"
        aria-label="Daily units dispensed and forecast. Use the date control for exact values."
      >
        <rect x={cutover} y="24" width={700 - cutover} height="142" fill="var(--rust-soft)" opacity="0.55" />
        <text x="5" y="16" fontSize="12" fill="var(--ink-soft)">Units/day</text>
        {[0, max / 2, max].map((tick) => (
          <g key={tick}>
            <line x1="48" x2="700" y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
            <text x="41" y={y(tick) + 4} textAnchor="end" fontSize="11" fill="var(--ink-soft)">
              {fmtInt(tick)}
            </text>
          </g>
        ))}
        <path d={path(0, histDates.length)} fill="none" stroke={INK} strokeWidth="2.5" />
        <path
          d={path(histDates.length, points.length)}
          fill="none"
          stroke={RUST}
          strokeWidth="2.5"
          strokeDasharray="6 4"
        />
        <line x1={x(idx)} x2={x(idx)} y1="24" y2="166" stroke="var(--ink-soft)" strokeDasharray="3 3" />
        {current.value != null && (
          <circle cx={x(idx)} cy={y(current.value)} r="4.5" fill={isForecast ? RUST : INK} />
        )}
        {labelIdx.map((i) => (
          <text key={i} x={x(i)} y="187" textAnchor="middle" fontSize="11" fill="var(--ink-soft)">
            {shortDate.format(new Date(points[i].date))}
          </text>
        ))}
        {points.map(({ date }, i) => (
          <rect
            key={date}
            x={x(i) - 3.7}
            y="24"
            width="7.4"
            height="142"
            fill="transparent"
            onPointerEnter={() => setActive(i)}
            onClick={() => setActive(i)}
          />
        ))}
      </svg>
      <label className="demand-slider">
        Inspect date
        <input
          type="range"
          min="0"
          max={points.length - 1}
          value={idx}
          onChange={(e) => setActive(Number(e.target.value))}
          aria-valuetext={`${current.date}: ${current.value == null ? 'no record' : fmt1(current.value) + ' units'}`}
        />
      </label>
      <small className="demand-readout">
        {current.date} · {isForecast ? 'Forecast' : 'Recorded dispensing'} ·{' '}
        {current.value == null ? 'No record (missing data point)' : `${fmt1(current.value)} units`}
      </small>
    </>
  )
}
