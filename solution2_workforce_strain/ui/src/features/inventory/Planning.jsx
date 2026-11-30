import React, { useState } from 'react';
import { AnalysisPanel } from '../analysis/Controls.jsx';
import { count, matches, snapshot, sum } from './data.js';
import { Metrics, StockFilters } from './Shared.jsx';

const dayMs = 86_400_000;
const lastDay = Date.parse(snapshot);
const shortDate = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function DemandChart({ history, forecast }) {
  const [active, setActive] = useState(59);
  const historical = new Map(history.map((row) => [row.date, row.quantity_dispensed]));
  const forecasted = new Map(forecast.map((row) => [row.date, row.forecast_quantity_dispensed]));
  const points = Array.from({ length: 90 }, (_, index) => {
    const time = lastDay + (index - 59) * dayMs;
    const date = new Date(time).toISOString().slice(0, 10);
    return { time, date, value: (index < 60 ? historical : forecasted).get(date) };
  });
  const top = Math.max(1, ...points.flatMap(({ value }) => value == null ? [] : [value]));
  const max = Math.ceil(top / 10) * 10;
  const x = (index) => 48 + index * 652 / 89;
  const y = (value) => 166 - 142 * value / max;
  const path = (start, end) => points.slice(start, end).map(({ value }, index) =>
    value == null ? '' : `${index === 0 || points[start + index - 1].value == null ? 'M' : 'L'}${x(start + index)},${y(value)}`,
  ).join(' ');
  const current = points[active];
  const cutover = (x(59) + x(60)) / 2;

  return <>
    <div className="inventoryLegend"><span>Solid charcoal: dispensed</span><span>Dashed orange: forecast</span></div>
    <svg className="inventoryDemand" viewBox="0 0 728 197" role="img" aria-label="Daily units dispensed and forecast. Use the date control for exact values.">
      <rect x={cutover} y="24" width={700 - cutover} height="142" fill="var(--tint)" />
      <text x="5" y="16">Units/day</text>
      {[0, max / 2, max].map((tick) => <g key={tick}>
        <line x1="48" x2="700" y1={y(tick)} y2={y(tick)} stroke="var(--border)" />
        <text x="41" y={y(tick) + 4} textAnchor="end">{count(tick)}</text>
      </g>)}
      <path d={path(0, 60)} fill="none" stroke="#302924" strokeWidth="2.5" />
      <path d={path(60, 90)} fill="none" stroke="#c94a11" strokeWidth="2.5" strokeDasharray="6 4" />
      <line x1={x(active)} x2={x(active)} y1="24" y2="166" stroke="#777" strokeDasharray="3 3" />
      {current.value != null && <circle cx={x(active)} cy={y(current.value)} r="4.5" fill={active > 59 ? '#c94a11' : '#302924'} />}
      {[0, 29, 59, 89].map((index) => <text key={index} x={x(index)} y="187" textAnchor="middle">{shortDate.format(points[index].time)}</text>)}
      {points.map(({ date }, index) => <rect key={date} x={x(index) - 3.7} y="24" width="7.4" height="142" fill="transparent"
        onPointerEnter={() => setActive(index)} onClick={() => setActive(index)} />)}
    </svg>
    <label className="inventoryDate">
      Inspect date
      <input type="range" min="0" max="89" value={active} onChange={(event) => setActive(Number(event.target.value))}
        aria-valuetext={`${current.date}: ${current.value == null ? 'no record' : count(current.value, 2) + ' units'}`} />
    </label>
    <small>{current.date} · {active < 60 ? 'Recorded dispensing' : 'Forecast'} · {current.value == null ? 'No record' : count(current.value, 2) + ' units'}</small>
  </>;
}

export default function Planning({ data }) {
  const [selection, setSelection] = useState(() => ({
    hospital: data.reorder[0]?.location_id ?? '',
    medicine: data.reorder[0]?.medicine_id ?? '',
  }));
  const filter = (rows) => rows.filter((row) => matches(row, selection));
  const observed = filter(data.history);
  const forecast = filter(data.forecast);
  const reorder = filter(data.reorder)[0];
  const excess = filter(data.excess)[0];
  const overstocked = /^true$/i.test(excess?.overstocked ?? '');
  const otherExcess = data.excess.filter((row) => row.location_id === selection.hospital && /^true$/i.test(row.overstocked))
    .sort((a, b) => b.excess_units - a.excess_units);
  return <>
    <StockFilters rows={data.reorder} selection={selection} change={setSelection} />
    {reorder ? <>
      <Metrics items={[
        ['On hand', count(reorder.current_stock_units) + ' units', 'At the 31 December stock snapshot'],
        ['30-day demand forecast', forecast.length ? count(sum(forecast, 'forecast_quantity_dispensed'), 1) + ' units' : 'Unavailable', '1–30 January 2026'],
        ['Suggested order', count(reorder.recommended_order_qty_rounded_to_pack) + ' units', 'Rounded to the observed pack size'],
      ]} />
      <div className="analysisGrid inventoryGrid inventoryPlanning">
        <AnalysisPanel title="How much medicine is likely to be needed?">
          <p>The chart compares the last 60 days of recorded dispensing with the next 30 days of estimated demand. Gaps indicate missing records.</p>
          {observed.length || forecast.length ? <DemandChart key={selection.hospital + selection.medicine} history={observed} forecast={forecast} /> : <p>No timeline available.</p>}
        </AnalysisPanel>
        <AnalysisPanel title="Should this hospital order more?">
          <p>{reorder.recommended_order_qty_rounded_to_pack > 0
            ? `The model recommends ordering ${count(reorder.recommended_order_qty_rounded_to_pack)} units. This is a suggestion, not an order placed.`
            : 'The model does not recommend a new order at this snapshot.'}</p>
          <p>The reorder point is <strong>{count(reorder.reorder_point_units, 1)} units</strong>. Delivery is estimated to take {reorder.lead_time_days} days.</p>
          <h3>Is there extra stock?</h3>
          <p>{!excess?.next_expiry_wave_date ? 'No active expiry window was available for this medicine.' : overstocked
            ? `An estimated ${count(excess.excess_units, 1)} units exceed expected use through ${excess.next_expiry_wave_date}.`
            : `No excess stock was flagged before the next expiry wave on ${excess.next_expiry_wave_date}.`}</p>
          <details><summary>How the estimate was made</summary>
            <p>{reorder.forecast_reliability_note}. {reorder.data_confidence}. Scheduled incoming stock: {count(reorder.incoming_already_scheduled_units)} units.</p>
            <p>{reorder.safety_stock_rule}</p>
            {excess?.note && <p>{excess.note}</p>}
          </details>
        </AnalysisPanel>
      </div>
      <AnalysisPanel title="Where else is stock above expected use?">
        <p>{otherExcess.length} medicines are flagged at the selected hospital. Choose one to inspect its forecast and reorder suggestion.</p>
        {otherExcess.length > 0 && <ol className="inventoryList">
          {otherExcess.slice(0, 6).map((row) => <li key={row.medicine_id}>
            <button className="link" type="button" onClick={() => setSelection({ ...selection, medicine: row.medicine_id })}>{row.medicine_name}</button>
            <strong>{count(row.excess_units, 1)} excess units</strong>
          </li>)}
        </ol>}
      </AnalysisPanel>
    </> : <p>No stock planning output for this selection.</p>}
  </>;
}
