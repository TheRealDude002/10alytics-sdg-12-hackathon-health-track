import { useMemo, useState } from 'react'
import { ArrowLeft, Building2, ChevronDown, ChevronLeft, Pill } from 'lucide-react'
import { fmt1, fmtInt } from '../lib/regionText.js'
import OverviewMode from './OverviewMode.jsx'
import RedistributionMode from './RedistributionMode.jsx'
import DemandChart from './DemandChart.jsx'

const dollar = (n) => '$' + Math.round(n).toLocaleString('en-US')

const PHARMA_TABS = [
  ['overview', 'Inventory overview'],
  ['plan', 'Plan a medicine'],
  ['redistribute', 'Stock redistribution'],
]

// The medicine supply planning section: three ways into the same shipped
// outputs. Inventory overview scans every hospital and medicine with the
// waste and alert numbers; Plan a medicine walks one medicine end to end;
// Stock redistribution moves surplus between pharmacies. Each mode stands
// on its own; none of them touches the strain globe data.
export default function InventoryView({ pharma }) {
  const [mode, setMode] = useState('overview')

  return (
    <section className="inventory" aria-label="Medicine supply planning">
      <div className="inventory-step">
        <div className="pharma-tabs" role="tablist" aria-label="Pharmacy tool modes">
          {PHARMA_TABS.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={mode === key}
              className={`pharma-tab ${mode === key ? 'is-active' : ''}`}
              onClick={() => setMode(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'overview' && (
          <div role="tabpanel" aria-label="Inventory overview">
            <OverviewMode pharma={pharma} />
          </div>
        )}
        {mode === 'plan' && <PlanMode pharma={pharma} />}
        {mode === 'redistribute' && (
          <div role="tabpanel" aria-label="Stock redistribution">
            <RedistributionMode pharma={pharma} />
          </div>
        )}
      </div>
    </section>
  )
}

// The guided flow: pick a pharmacy, pick a medicine, read the card, then see
// the demand timeline, the order advice, and where else stock is above use.
function PlanMode({ pharma }) {
  const [locationId, setLocationId] = useState(null)
  const [medicineId, setMedicineId] = useState(null)

  const locations = pharma.locations
  const medicines = useMemo(
    () => (locationId ? pharma.medicinesByLocation[locationId] : []),
    [pharma, locationId],
  )
  const medicine = medicines.find((m) => m.id === medicineId) || null

  const categories = useMemo(() => {
    if (!medicines.length) return []
    const order = []
    const groups = {}
    for (const m of medicines) {
      if (!groups[m.category]) {
        groups[m.category] = []
        order.push(m.category)
      }
      groups[m.category].push(m)
    }
    return order.map((c) => ({ category: c, items: groups[c] }))
  }, [medicines])

  const extra = locationId && medicine
    ? pharma.overstockAll[`${locationId}|${medicine.id}`]
    : null
  const otherExcess = useMemo(
    () =>
      locationId && medicine
        ? (pharma.overstockByLocation[locationId]?.flagged || []).filter((f) => f.medicine !== medicine.name)
        : [],
    [pharma, locationId, medicine],
  )

  return (
    <div role="tabpanel" aria-label="Plan a medicine">
      {!locationId && (
        <div className="inventory-locations">
          <h2 className="inventory-title">Medicine supply planning</h2>
          <p className="panel-sub">
            What a strained system does next: see the demand coming and order before stock runs
            short. Synthetic demonstration dataset, three hospital pharmacies.
          </p>
          <h3 className="step-heading">Choose a hospital pharmacy</h3>
          <div className="location-cards">
            {locations.map((loc) => (
              <button
                key={loc.id}
                className="location-card"
                onClick={() => {
                  setLocationId(loc.id)
                  setMedicineId(null)
                }}
              >
                <Building2 size={19} strokeWidth={1.9} aria-hidden="true" />
                <span className="location-card-name">{loc.name}</span>
                <span className="location-card-sub">{loc.id} · 27 medicines</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {locationId && !medicine && (
        <>
          <FeatureShowcase pharma={pharma} locationId={locationId} medicine={null} />
          <div className="inventory-medicines">
            <button className="back-link" onClick={() => setLocationId(null)}>
              <ChevronLeft size={15} strokeWidth={2.4} aria-hidden="true" />
              Change pharmacy
            </button>
            <h3 className="step-heading">
              Choose a medicine at {locations.find((l) => l.id === locationId).name}
            </h3>
            <div className="medicine-groups">
              {categories.map((g) => (
                <div key={g.category} className="medicine-group">
                  <div className="medicine-group-label">{g.category}</div>
                  {g.items.map((m) => (
                    <button
                      key={m.id}
                      className="medicine-row"
                      onClick={() => setMedicineId(m.id)}
                    >
                      <Pill size={14} strokeWidth={2} aria-hidden="true" />
                      <span className="medicine-row-name">{m.name}</span>
                      <span className="medicine-row-demand">{fmt1(m.dailyDemand)} a day</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {medicine && (
        <div className="inventory-card">
          <div className="inventory-card-top">
            <button
              className="back-link"
              onClick={() => {
                setMedicineId(null)
                setLocationId(null)
              }}
            >
              <ArrowLeft size={15} strokeWidth={2.2} aria-hidden="true" />
              Start over
            </button>
            <button className="back-link" onClick={() => setMedicineId(null)}>
              <ChevronLeft size={15} strokeWidth={2.4} aria-hidden="true" />
              Change medicine
            </button>
          </div>
          <h2 className="inventory-title">{medicine.name}</h2>
          <p className="panel-sub">
            {locations.find((l) => l.id === locationId).name} · {medicine.category} ·{' '}
            {medicine.confidence}
          </p>

          <div className="stat-tiles">
            <StatTile label="Current stock" value={fmtInt(medicine.currentStock)} sub="units on hand" />
            <StatTile
              label="Forecast demand"
              value={fmt1(medicine.dailyDemand)}
              sub="units per day, next 30 days"
            />
            <StatTile label="Reorder point" value={fmt1(medicine.reorderPoint)} sub="units; order at or below this" />
            {medicine.reorderQtyPacked > 0 ? (
              <StatTile
                label="Recommended order"
                value={fmtInt(medicine.reorderQtyPacked)}
                sub={`units, next full pack above ${fmt1(medicine.reorderQty)}`}
              />
            ) : (
              <StatTile label="Recommended order" value="None" sub="no order needed this cycle" />
            )}
          </div>

          {medicine.reorderQtyPacked > 0 ? (
            <p className="order-note">
              Reorder when on-hand stock drops to {fmt1(medicine.reorderPoint)} units. That is{' '}
              {medicine.leadTimeDays} days of forecast demand at {fmt1(medicine.dailyDemand)} units a
              day, plus a {fmt1(medicine.safetyStock)}-unit safety cushion. The recommended order is{' '}
              {fmtInt(medicine.reorderQtyPacked)} units, rounded up from {fmt1(medicine.reorderQty)}{' '}
              to the next full pack (packs of {fmtInt(medicine.packMultiple)}).
            </p>
          ) : (
            <p className="order-note">
              No order is recommended this cycle: current stock already covers the 30-day forecast.
              The reorder point still stands at {fmt1(medicine.reorderPoint)} units, which is{' '}
              {medicine.leadTimeDays} days of forecast demand at {fmt1(medicine.dailyDemand)} units
              a day plus a {fmt1(medicine.safetyStock)}-unit safety cushion.
            </p>
          )}

          <div className="check-note">
            <div className="check-note-title">The held-out check</div>
            <p>
              Over the last {medicine.testDays} days of the data, the model predicted about{' '}
              {fmt1(medicine.predictedUnits)} units would be used; {fmtInt(medicine.actualUnits)}{' '}
              were actually used. Its average daily miss over that window was {fmt1(medicine.mape)}{' '}
              percent.
            </p>
          </div>

          <div className="card inv-panel demand-panel">
            <h3 className="inv-panel-title">How much medicine is likely to be needed?</h3>
            <p>
              The chart compares the last 60 days of recorded dispensing with the next 30 days of
              estimated demand. Gaps are missing records, shown as gaps.
            </p>
            <DemandChart pharma={pharma} locationId={locationId} medicineId={medicine.id} />
          </div>

          <div className="card inv-panel">
            <h3 className="inv-panel-title">Should this hospital order more?</h3>
            <p>
              {medicine.reorderQtyPacked > 0
                ? `The model recommends ordering ${fmtInt(medicine.reorderQtyPacked)} units. This is a suggestion, not an order placed.`
                : 'The model does not recommend a new order at this snapshot.'}
            </p>
            <p>
              The reorder point is <strong>{fmt1(medicine.reorderPoint)} units</strong>. Delivery is
              estimated to take {medicine.leadTimeDays} days.
            </p>
            <h4 className="inv-extra-title">Is there extra stock?</h4>
            {extra ? (
              extra.overstocked ? (
                <p>
                  An estimated {fmt1(extra.excess)} units exceed expected use through{' '}
                  {extra.waveDate}.
                </p>
              ) : (
                <p>No excess stock was flagged before the next expiry wave on {extra.waveDate}.</p>
              )
            ) : (
              <p>No expiry window was available for this medicine.</p>
            )}
            <div className="method">
              <p className="method-reason">
                {medicine.reliabilityNote} {medicine.confidence}. Scheduled incoming stock:{' '}
                {fmtInt(medicine.incomingScheduled)} units. {medicine.safetyStockRule}
                {extra?.note ? ` ${extra.note}` : ''}
              </p>
            </div>
          </div>

          {otherExcess.length > 0 && (
            <div className="card inv-panel">
              <h3 className="inv-panel-title">Where else is stock above expected use?</h3>
              <p>
                {otherExcess.length} other medicines are flagged at{' '}
                {locations.find((l) => l.id === locationId).name}. Choose one to inspect its forecast
                and reorder suggestion.
              </p>
              <ol className="excess-list">
                {otherExcess.map((f) => (
                  <li key={f.medicine}>
                    <button className="link-button" onClick={() => setMedicineId(medicineIdFor(pharma, locationId, f.medicine))}>
                      {f.medicine}
                    </button>
                    <strong>{fmt1(f.excess)} excess units</strong>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <MethodLabel />
        </div>
      )}
    </div>
  )
}

const medicineIdFor = (pharma, locationId, name) =>
  pharma.medicinesByLocation[locationId].find((m) => m.name === name)?.id ?? null

function StatTile({ label, value, sub }) {
  return (
    <div className="stat-tile">
      <div className="stat-tile-label">{label}</div>
      <div className="stat-tile-value">{value}</div>
      {sub && <div className="stat-tile-sub">{sub}</div>}
    </div>
  )
}

// The forecasting method, named honestly. The shipped forecast files come
// from the weekday-profile seasonal-naive method; SARIMA and ETS variants
// exist in the codebase but their per-medicine output files are not part of
// the shipped results, so they are not claimed here.
function MethodLabel() {
  const [open, setOpen] = useState(false)
  return (
    <div className={`method ${open ? 'is-open' : ''}`}>
      <button className="method-label" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="method-text">Method: weekday-profile forecast (seasonal-naive family)</span>
        <ChevronDown size={15} strokeWidth={2.4} aria-hidden="true" />
      </button>
      {open && (
        <p className="method-reason">
          How it works: each medicine's forecast combines its weekday pattern, a robust level from
          its last 28 days, and a seasonal lift from the same week last year. SARIMA and ETS
          models were tested on the same window in the codebase, but their per-medicine output
          files are not part of the shipped results, so this label names the method that actually
          produced these numbers.
        </p>
      )}
    </div>
  )
}


// Every feature the pharmacy tool ships, shown with its own real output
// numbers. This section is what makes the medicine planning half complete:
// it works on its own dataset and never references the strain globe.
function FeatureShowcase({ pharma, locationId, medicine }) {
  const expiry = pharma.expiryByLocation[locationId]
  const overstock = pharma.overstockByLocation[locationId]
  const waste = pharma.wasteRollup
  const locWaste = waste.realized.byLocation.find((l) => l.id === locationId)
  const locName = pharma.locations.find((l) => l.id === locationId)?.name
  const fefo = medicine ? (pharma.fefoByLocation[locationId] || {})[medicine.id] : null

  return (
    <div className="feature-showcase">
      <h3 className="step-heading">Everything this tool checks</h3>
      <div className="feature-grid">

        <div className="feature-card">
          <div className="feature-title">Expiry alerts</div>
          <p>Watches all {expiry.batchesWatched} batches here and flags what expires first.</p>
          {expiry.urgent.length > 0 ? (
            <ul className="feature-list">
              {expiry.urgent.map((u) => (
                <li key={u.batch}>
                  <span className="feature-strong">{u.medicine}</span>
                  <span>{u.tier}, {u.days} days left, {fmtInt(u.units)} units on hand</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>Nothing in the act-now or watch tiers right now.</p>
          )}
        </div>

        <div className="feature-card">
          <div className="feature-title">Demand forecast</div>
          {medicine ? (
            <p>
              {medicine.name} should need about <span className="feature-strong">{fmt1(medicine.forward30Units)}</span>{' '}
              units over the next 30 days ({fmt1(medicine.dailyDemand)} a day). The held-out check
              above shows how the last forecast did.
            </p>
          ) : (
            <p>Choose a medicine above to see its 30-day forecast and its held-out accuracy.</p>
          )}
        </div>

        <div className="feature-card">
          <div className="feature-title">Reorder recommendations</div>
          {medicine ? (
            <p>
              Order at or below {fmt1(medicine.reorderPoint)} units; the recommendation is{' '}
              {medicine.reorderQtyPacked > 0
                ? <span className="feature-strong">{fmtInt(medicine.reorderQtyPacked)} units</span>
                : 'no order this cycle'}, sized for a {medicine.leadTimeDays}-day lead time.
            </p>
          ) : (
            <p>Choose a medicine above to see its reorder point and order size.</p>
          )}
        </div>

        <div className="feature-card">
          <div className="feature-title">FEFO dispensing order</div>
          {fefo ? (
            <ul className="feature-list">
              {fefo.slice(0, 3).map((b) => (
                <li key={b.batch}>
                  <span className="feature-strong">Rank {b.rank}: {b.batch}</span>
                  <span>expires {b.expiry}, {fmtInt(b.units)} units. {b.instruction}.</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>Choose a medicine above to see which batch to dispense first.</p>
          )}
        </div>

        <div className="feature-card">
          <div className="feature-title">Overstock detection</div>
          <p>
            {overstock.checked} medicines checked, <span className="feature-strong">{overstock.flaggedCount} flagged</span>{' '}
            as holding more than the forecast needs.
          </p>
          {overstock.flagged.length > 0 && (
            <ul className="feature-list">
              {overstock.flagged.map((f) => (
                <li key={f.medicine}>
                  <span className="feature-strong">{f.medicine}</span>
                  <span>{fmtInt(f.excess)} units above need over the next {f.windowDays} days</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="feature-card">
          <div className="feature-title">Waste value rollup</div>
          <p>
            Already expired and unused: <span className="feature-strong">{dollar(waste.realized.total.value)}</span>{' '}
            across {waste.realized.total.batches} batches dataset-wide. {locName}'s share:{' '}
            {dollar(locWaste.value)} ({locWaste.batches} batches).
          </p>
          <p>
            At risk right now (critical or 30-day tiers): {dollar(waste.atRisk.total.value)}.
          </p>
        </div>

        <div className="feature-card">
          <div className="feature-title">Cross-location transfers</div>
          <p>{pharma.transfers.length} suggested moves between pharmacies:</p>
          <ul className="feature-list">
            {pharma.transfers.slice(0, 3).map((t, i) => (
              <li key={i}>
                <span className="feature-strong">{t.medicine}: {t.from} to {t.to}</span>
                <span>
                  send {fmtInt(t.units)} units ({fmtInt(t.packs)} packs); donor has {fmt1(t.donorDays)} days
                  of stock, receiver {fmt1(t.receiverDays)}; use by {t.useBy}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="feature-card">
          <div className="feature-title">Biggest expired losses</div>
          <ul className="feature-list">
            {pharma.wasteTopBatches.map((b) => (
              <li key={b.batch}>
                <span className="feature-strong">{b.medicine} at {b.location}</span>
                <span>expired {b.expiry}: {dollar(b.value)} ({fmtInt(b.units)} units)</span>
              </li>
            ))}
          </ul>
        </div>

      </div>
    </div>
  )
}
