import { useMemo, useState } from 'react'
import { AlertTriangle, ChevronDown, DollarSign, Package } from 'lucide-react'
import { fmt1, fmtInt } from '../lib/regionText.js'

const money = (v) =>
  '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const day = (d) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(d),
  )

function MetricCard({ icon, label, value, sub, chip }) {
  return (
    <div className="metric-card">
      <div className="metric-top">
        <span className="metric-icon" aria-hidden="true">{icon}</span>
        <span className="metric-label">{label}</span>
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-sub">{sub}</div>
      {chip && <span className="chip chip-rust metric-chip">{chip}</span>}
    </div>
  )
}

function Expansion({ label, children }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`inv-expansion ${open ? 'is-open' : ''}`}>
      <button className="inv-expansion-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <ChevronDown size={15} strokeWidth={2.4} aria-hidden="true" />
        {label}
      </button>
      {open && children}
    </div>
  )
}

function BatchTable({ rows, mode }) {
  const isAlert = mode === 'alert'
  return (
    <div className="table-scroll">
      <table className="inv-table">
        <thead>
          <tr>
            <th>Hospital and medicine</th>
            <th>Batch</th>
            <th>Expiry</th>
            <th>Units on hand</th>
            <th>{isAlert ? 'Alert' : 'Dispense order'}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.batch}>
              <th scope="row">
                {r.medicine}
                <small>{r.location}</small>
              </th>
              <td><code>{r.batch}</code></td>
              <td>{day(r.expiry)}</td>
              <td className="table-number">{fmtInt(r.units)}</td>
              <td>
                <span className={`batch-pill ${isAlert ? (r.days <= 30 ? 'act' : 'watch') : 'priority'}`}>
                  {isAlert ? r.tier : `#${r.rank}`}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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

// Inventory overview: every hospital and medicine at a glance, with the two
// filters that used to live only in the heavier tool. All numbers come from
// the shipped feature files; filters narrow the same rows client-side.
export default function OverviewMode({ pharma }) {
  const [hospital, setHospital] = useState('')
  const [medicine, setMedicine] = useState('')
  const [rankBy, setRankBy] = useState('location')

  const medicineOptions = useMemo(
    () => pharma.medicinesByLocation[pharma.locations[0].id].map((m) => ({ value: m.id, label: m.name })),
    [pharma],
  )
  const hospitalOptions = pharma.locations.map((l) => ({ value: l.id, label: l.name }))

  const keep = (r) => (!hospital || r.locationId === hospital) && (!medicine || r.medicineId === medicine)
  const expired = pharma.wasteBatches.filter(keep)
  const risk = pharma.riskBatches.filter(keep)
  const alerts = pharma.alertsAll.filter(keep).sort((a, b) => a.days - b.days)
  const fefoFirst = pharma.fefoFirst.filter(keep)
  const fefoAll = pharma.fefoAll.filter((r) => keep(r)).sort((a, b) => a.rank - b.rank)

  const rollup = pharma.wasteRollup
  const unfiltered = !hospital && !medicine
  const lostValue = expired.reduce((t, r) => t + r.value, 0)
  const lostValueLabel = unfiltered ? money(rollup.realized.total.value) : money(lostValue)
  const lostBatches = unfiltered ? rollup.realized.total.batches : expired.length
  const riskUnits = risk.reduce((t, r) => t + r.units, 0)
  const riskValue = risk.reduce((t, r) => t + r.value, 0)
  const riskUnitsLabel = unfiltered && riskUnits === 0 ? fmtInt(rollup.atRisk.total.units) : fmtInt(riskUnits)
  const riskValueLabel = unfiltered && riskValue === 0 ? money(rollup.atRisk.total.value) : money(riskValue)
  const urgent = alerts.filter((r) => r.days <= 30).length

  const ranking = useMemo(() => {
    const totals = new Map()
    for (const r of expired) {
      const k = rankBy === 'location' ? r.location : r.medicine
      totals.set(k, (totals.get(k) || 0) + r.value)
    }
    return [...totals].sort((a, b) => b[1] - a[1]).slice(0, 5)
  }, [expired, rankBy])

  return (
    <div className="overview-mode">
      <div className="inv-filters">
        <SelectFilter
          label="Hospital"
          value={hospital}
          onChange={setHospital}
          options={{ all: 'All hospitals', items: hospitalOptions }}
        />
        <SelectFilter
          label="Medicine"
          value={medicine}
          onChange={setMedicine}
          options={{ all: 'All medicines', items: medicineOptions }}
        />
      </div>

      <div className="metric-grid">
        <MetricCard
          icon={<DollarSign size={16} strokeWidth={2} />}
          label="Value lost to expiry"
          value={lostValueLabel}
          sub={`${fmtInt(lostBatches)} expired batches · 2024 to 2025`}
        />
        <MetricCard
          icon={<Package size={16} strokeWidth={2} />}
          label="Stock at risk"
          value={`${riskUnitsLabel} units`}
          sub={`${riskValueLabel} · critical or due within 30 days`}
        />
        <MetricCard
          icon={<AlertTriangle size={16} strokeWidth={2} />}
          label="Expiry alerts"
          value={fmtInt(alerts.length)}
          sub="Batches flagged to act on or watch"
          chip={alerts.length ? `${urgent} due within 30 days` : null}
        />
      </div>

      <div className="overview-grid">
        <div className="card inv-panel">
          <h3 className="inv-panel-title">Where was the most money lost to expiry?</h3>
          <div className="inv-switch" role="group" aria-label="Group waste by">
            <button aria-pressed={rankBy === 'location'} onClick={() => setRankBy('location')}>Hospital</button>
            <button aria-pressed={rankBy === 'medicine'} onClick={() => setRankBy('medicine')}>Medicine</button>
          </div>
          {ranking.length ? (
            <ol className="rank-list">
              {ranking.map(([name, value]) => (
                <li key={name}>
                  <div className="rank-row">
                    <span>{name}</span>
                    <strong>{money(value)}</strong>
                  </div>
                  <div className="rank-bar" aria-hidden="true">
                    <i style={{ width: `${(value / ranking[0][1]) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p>No recorded expiry losses for this selection.</p>
          )}
          <small className="inv-note">Value of unused stock that already expired. Up to five highest totals are shown.</small>
          {expired.length > 0 && (
            <Expansion label={`Historical waste by batch (${expired.length})`}>
              <div className="table-scroll">
                <table className="inv-table">
                  <thead>
                    <tr>
                      <th>Batch</th>
                      <th>Medicine and hospital</th>
                      <th>Expiry</th>
                      <th>Units lost</th>
                      <th>Value lost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expired.map((r) => (
                      <tr key={r.batch}>
                        <th scope="row"><code>{r.batch}</code></th>
                        <td>{r.medicine}<small>{r.location}</small></td>
                        <td>{day(r.expiry)}</td>
                        <td className="table-number">{fmtInt(r.units)}</td>
                        <td className="table-number">{money(r.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Expansion>
          )}
        </div>

        <div className="card inv-panel">
          <h3 className="inv-panel-title">Which medicines need attention first?</h3>
          {alerts.length ? (
            <>
              <ol className="attention-list">
                {alerts.slice(0, 4).map((r) => (
                  <li key={r.batch}>
                    <div>
                      <strong>{r.medicine}</strong>
                      <small>{r.location}</small>
                    </div>
                    <span className={`batch-pill ${r.days <= 30 ? 'act' : 'watch'}`}>
                      {r.days <= 0 ? 'Due at snapshot' : `${r.days} days left`}
                    </span>
                  </li>
                ))}
              </ol>
              <small className="inv-note">Days remaining are measured from the stock snapshot, 31 December 2025.</small>
              <Expansion label={`All expiry alerts (${alerts.length})`}>
                <BatchTable rows={alerts} mode="alert" />
              </Expansion>
            </>
          ) : (
            <p>No expiry alerts for this selection at the snapshot.</p>
          )}
        </div>
      </div>

      <div className="card inv-panel">
        <h3 className="inv-panel-title">Which batches should be used first?</h3>
        <p>
          First expiry, first out (FEFO) puts the earliest usable expiry first for each medicine at
          each hospital.
        </p>
        {fefoFirst.length ? (
          <>
            <ol className="attention-list dispensing-list">
              {fefoFirst.slice(0, 3).map((r) => (
                <li key={r.batch}>
                  <div>
                    <strong>{r.medicine}</strong>
                    <small>{r.location}</small>
                  </div>
                  <span className="batch-pill priority">First to dispense</span>
                </li>
              ))}
            </ol>
            <Expansion label={`Full dispensing order (${fefoAll.length} batches)`}>
              <BatchTable rows={fefoAll} mode="fefo" />
            </Expansion>
          </>
        ) : (
          <p>No dispensing priorities were exported for this selection.</p>
        )}
      </div>
    </div>
  )
}
