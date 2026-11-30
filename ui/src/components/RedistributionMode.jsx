import { useId, useMemo, useState } from 'react'
import { fmt1, fmtInt } from '../lib/regionText.js'

const routeKey = (r) => `${r.fromLocationId}:${r.toLocationId}`
const transferKey = (r) => `${routeKey(r)}:${r.medicineId}`

// Transfer route diagram: one node per hospital, one curved arrow per
// directional route, arrowhead pointing from the giver to the receiver.
// Clicking a route selects its first recommendation.
function TransferNetwork({ hospitals, routes, selected, choose }) {
  const id = useId()
  const nodes = new Map(
    hospitals.map(([key, name], index) => {
      const angle = (index * 2 * Math.PI) / hospitals.length
      return [key, { name, x: 290 + Math.sin(angle) * 210, y: 158 - Math.cos(angle) * 103 }]
    }),
  )
  return (
    <svg
      className="inv-network"
      viewBox="0 0 580 310"
      role="group"
      aria-label="Recommended hospital transfer routes"
    >
      <defs>
        {[false, true].map((act) => (
          <marker
            key={String(act)}
            id={id + act}
            markerWidth="9"
            markerHeight="9"
            refX="8"
            refY="4"
            orient="auto"
            markerUnits="userSpaceOnUse"
          >
            <path d="M0 0 L8 4 L0 8 Z" fill={act ? 'var(--rust)' : 'var(--ink-soft)'} />
          </marker>
        ))}
      </defs>
      {[...routes].map(([key, rows]) => {
        const [from, to] = key.split(':').map((n) => nodes.get(n))
        const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
        const dx = (to.x - from.x) / length
        const dy = (to.y - from.y) / length
        const bend = 64
        const cx = (from.x + to.x) / 2 - dy * bend
        const cy = (from.y + to.y) / 2 + dx * bend
        const path = `M${from.x + dx * 28},${from.y + dy * 28} Q${cx},${cy} ${to.x - dx * 32},${to.y - dy * 32}`
        const act = selected && routeKey(selected) === key
        const pick = () => choose(rows[0])
        return (
          <g
            key={key}
            className="inv-route"
            role="button"
            tabIndex={0}
            aria-pressed={!!act}
            aria-label={`${from.name} to ${to.name}, ${rows.length} recommendations`}
            onClick={pick}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                pick()
              }
            }}
          >
            <path d={path} fill="none" stroke="transparent" strokeWidth="18" />
            <path
              d={path}
              fill="none"
              stroke={act ? 'var(--rust)' : 'var(--ink-soft)'}
              strokeWidth={act ? 3.5 : 2.5}
              markerEnd={`url(#${id + !!act})`}
            />
            <text x={cx} y={cy} textAnchor="middle">
              {rows.length === 1 ? `${fmtInt(rows[0].units)} units` : `${rows.length} medicines`}
            </text>
          </g>
        )
      })}
      {[...nodes].map(([key, { name, x, y }]) => (
        <g key={key} pointerEvents="none">
          <circle cx={x} cy={y} r="23" fill="var(--card)" stroke="var(--rust)" strokeWidth="1.6" />
          <path d={`M${x - 6} ${y}h12m-6-6v12`} fill="none" stroke="var(--rust)" strokeWidth="2" />
          <text x={x} y={y + 40} textAnchor="middle">{name}</text>
        </g>
      ))}
    </svg>
  )
}

function SelectFilter({ label, value, onChange, options }) {
  return (
    <label className="inv-filter">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{options.all}</option>
        {options.items.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  )
}

// Stock redistribution: the twelve suggested cross-pharmacy moves from the
// feature7 output, filterable by medicine and by hospital on either end, with
// the plain-language explanation of why each move was suggested.
export default function RedistributionMode({ pharma }) {
  const rows = useMemo(
    () =>
      pharma.transfers.map((t, i) => ({
        ...t,
        id: `${t.from}|${t.to}|${t.medicine}|${i}`,
        fromLocationId: pharma.locations.find((l) => l.name === t.from)?.id ?? t.from,
        toLocationId: pharma.locations.find((l) => l.name === t.to)?.id ?? t.to,
        medicineId:
          pharma.medicinesByLocation[pharma.locations[0].id].find((m) => m.name === t.medicine)?.id ?? t.medicine,
      })),
    [pharma],
  )

  const [medId, setMedId] = useState('')
  const [hospId, setHospId] = useState('')
  const [active, setActive] = useState('')

  const medicineOptions = useMemo(
    () => pharma.medicinesByLocation[pharma.locations[0].id].map((m) => ({ value: m.id, label: m.name })),
    [pharma],
  )
  const hospitalOptions = pharma.locations.map((l) => ({ value: l.id, label: l.name }))

  const visible = rows.filter(
    (r) => (!medId || r.medicineId === medId) && (!hospId || r.fromLocationId === hospId || r.toLocationId === hospId),
  )
  const selected = visible.find((r) => transferKey(r) === active) ?? visible[0]

  const routes = useMemo(() => {
    const map = new Map()
    for (const r of visible) {
      const k = routeKey(r)
      map.set(k, [...(map.get(k) ?? []), r])
    }
    return map
  }, [visible])

  const hospitals = useMemo(() => {
    const set = new Map()
    for (const r of rows) {
      set.set(r.fromLocationId, r.from)
      set.set(r.toLocationId, r.to)
    }
    return [...set].sort((a, b) => String(a[1]).localeCompare(String(b[1])))
  }, [rows])

  if (!rows.length) {
    return <p>No transfer suggestions were exported for this snapshot.</p>
  }

  return (
    <div className="redistribution-mode">
      <div className="inv-filters">
        <SelectFilter
          label="Medicine"
          value={medId}
          onChange={(v) => {
            setMedId(v)
            setActive('')
          }}
          options={{ all: 'All medicines', items: medicineOptions }}
        />
        <SelectFilter
          label="Hospital on either end"
          value={hospId}
          onChange={(v) => {
            setHospId(v)
            setActive('')
          }}
          options={{ all: 'All hospitals', items: hospitalOptions }}
        />
      </div>

      {selected ? (
        <>
          <div className="redistribution-grid">
            <div className="card inv-panel">
              <h3 className="inv-panel-title">Where could stock be moved?</h3>
              <p>
                {visible.length} recommendations on {routes.size} directional routes. Select an arrow
                or choose a recommendation.
              </p>
              <TransferNetwork hospitals={hospitals} routes={routes} selected={selected} choose={setActive} />
              <small className="inv-note">Arrows point from the hospital giving stock to the hospital receiving it.</small>
            </div>

            <div className="card inv-panel">
              <h3 className="inv-panel-title">What does this recommendation say?</h3>
              <label className="inv-filter inv-filter-wide">
                Recommendation
                <select
                  value={transferKey(selected)}
                  onChange={(e) => setActive(e.target.value)}
                >
                  {visible.map((r) => (
                    <option key={r.id} value={transferKey(r)}>
                      {r.medicine} · {r.from} to {r.to}
                    </option>
                  ))}
                </select>
              </label>
              <h4 className="inv-rec-name">{selected.medicine}</h4>
              <p>
                <strong>
                  {selected.from} to {selected.to}
                </strong>
              </p>
              <p>
                <strong>{fmtInt(selected.units)} units</strong> suggested. The export gives{' '}
                {fmtInt(selected.packs)} units when restricted to whole packs of{' '}
                {fmtInt(selected.packMultiple)}.
              </p>
              <p>
                Estimated stock coverage: {fmt1(selected.donorDays)} days at the sending hospital and{' '}
                {fmt1(selected.receiverDays)} days at the receiving hospital.
              </p>
              {selected.useBy && (
                <p>
                  Use by <strong>{selected.useBy}</strong> for the near-expiry stock identified in the
                  suggestion.
                </p>
              )}
              <div className="rec-chips">
                {selected.overstock && <span className="chip">Overstock at the donor</span>}
                {selected.nearExpiry && <span className="chip chip-rust">Near-expiry batch</span>}
                {selected.imbalance && <span className="chip">Stock imbalance</span>}
              </div>
              <div className="inv-expansion is-open">
                <div className="inv-expansion-body">
                  <p>{selected.triggerText}</p>
                  <p>{selected.shortfallMath}</p>
                  {selected.useByNote && <p>{selected.useByNote}</p>}
                </div>
              </div>
            </div>
          </div>
          <small className="inv-note">
            Snapshot: {selected.asOf}. These are simulated recommendations to review, not completed
            transfers.
          </small>
        </>
      ) : (
        <p>No transfers match these filters.</p>
      )}
    </div>
  )
}
