import React, { useId, useState } from 'react';
import { AnalysisPanel } from '../analysis/Controls.jsx';
import { count, optionsFor } from './data.js';
import { Filter } from './Shared.jsx';

const routeKey = (row) => row.from_location_id + ':' + row.to_location_id;
const transferKey = (row) => routeKey(row) + ':' + row.medicine_id;

function TransferNetwork({ hospitals, routes, selected, choose }) {
  const id = useId();
  const nodes = new Map(hospitals.map(([key, name], index) => {
    const angle = index * 2 * Math.PI / hospitals.length;
    return [key, { name, x: 290 + Math.sin(angle) * 210, y: 158 - Math.cos(angle) * 103 }];
  }));
  return <svg className="inventoryNetwork" viewBox="0 0 580 310" role="group" aria-label="Recommended hospital transfer routes">
    <defs>{[false, true].map((active) => <marker key={String(active)} id={id + active}
      markerWidth="9" markerHeight="9" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse">
      <path d="M0 0 L8 4 L0 8 Z" fill={active ? '#c94a11' : '#6d665f'} />
    </marker>)}</defs>
    {[...routes].map(([key, rows]) => {
      const [from, to] = key.split(':').map((node) => nodes.get(node));
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const dx = (to.x - from.x) / length;
      const dy = (to.y - from.y) / length;
      const bend = 52;
      const cx = (from.x + to.x) / 2 - dy * bend;
      const cy = (from.y + to.y) / 2 + dx * bend;
      const path = `M${from.x + dx * 28},${from.y + dy * 28} Q${cx},${cy} ${to.x - dx * 32},${to.y - dy * 32}`;
      const active = selected && routeKey(selected) === key;
      const pick = () => choose(rows[0]);
      return <g key={key} className="inventoryRoute" role="button" tabIndex={0} aria-pressed={!!active}
        aria-label={`${from.name} to ${to.name}, ${rows.length} recommendations`}
        onClick={pick} onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick(); }
        }}>
        <path d={path} fill="none" stroke="transparent" strokeWidth="18" />
        <path d={path} fill="none" stroke={active ? '#c94a11' : '#6d665f'} strokeWidth={active ? 3.5 : 2.5}
          markerEnd={`url(#${id + !!active})`} />
        <text x={cx} y={cy} textAnchor="middle">{rows.length === 1 ? count(rows[0].suggested_transfer_units) + ' units' : rows.length + ' medicines'}</text>
      </g>;
    })}
    {[...nodes].map(([key, { name, x, y }]) => <g key={key} pointerEvents="none">
      <circle cx={x} cy={y} r="23" fill="var(--tint)" stroke="var(--accent)" />
      <path d={`M${x - 6} ${y}h12m-6-6v12`} fill="none" stroke="var(--accent)" strokeWidth="2" />
      <text x={x} y={y + 40} textAnchor="middle">{name}</text>
    </g>)}
  </svg>;
}

export default function Redistribution({ rows }) {
  const hospitals = [...new Map([
    ...rows.map((row) => [row.from_location_id, row.from_location_name]),
    ...rows.map((row) => [row.to_location_id, row.to_location_name]),
  ])].sort();
  const [medicine, setMedicine] = useState('');
  const [hospital, setHospital] = useState('');
  const [active, setActive] = useState('');
  const visible = rows.filter((row) => (!medicine || row.medicine_id === medicine) &&
    (!hospital || row.from_location_id === hospital || row.to_location_id === hospital));
  const selected = visible.find((row) => transferKey(row) === active) ?? visible[0];
  const routes = new Map();
  for (const row of visible) {
    const key = routeKey(row);
    routes.set(key, [...(routes.get(key) ?? []), row]);
  }
  const choose = (row) => setActive(transferKey(row));

  return <>
    <div className="analysisControls">
      <Filter label="Medicine" value={medicine} change={setMedicine} all="All medicines" options={optionsFor(rows, 'medicine_id', 'medicine_name')} />
      <Filter label="Hospital on either end" value={hospital} change={setHospital} all="All hospitals" options={hospitals} />
    </div>
    {selected ? <>
      <div className="analysisGrid inventoryGrid">
        <AnalysisPanel title="Where could stock be moved?">
          <p>{visible.length} recommendations on {routes.size} directional routes. Select an arrow or choose a recommendation below.</p>
          <TransferNetwork hospitals={hospitals} routes={routes} selected={selected} choose={choose} />
          <small>Arrows point from the hospital giving stock to the hospital receiving it.</small>
        </AnalysisPanel>
        <AnalysisPanel title="What does this recommendation say?">
          <label>Recommendation
            <select value={transferKey(selected)} onChange={(event) => setActive(event.target.value)}>
              {visible.map((row) => <option key={transferKey(row)} value={transferKey(row)}>
                {row.medicine_name} · {row.from_location_name} → {row.to_location_name}
              </option>)}
            </select>
          </label>
          <h3>{selected.medicine_name}</h3>
          <p><strong>{selected.from_location_name} → {selected.to_location_name}</strong></p>
          <p><strong>{count(selected.suggested_transfer_units)} units</strong> suggested. The export gives {count(selected.suggested_transfer_whole_packs)} units when restricted to whole packs of {count(selected.pack_multiple)}.</p>
          <p>Estimated stock coverage: {count(selected.donor_days_of_stock_forecast, 1)} days at the sending hospital and {count(selected.receiver_days_of_stock_forecast, 1)} days at the receiving hospital.</p>
          {selected.use_by_date && <p>Use by <strong>{selected.use_by_date}</strong> for the near-expiry stock identified in the suggestion.</p>}
          <details><summary>Why this transfer was suggested</summary>
            <p>{selected.trigger}</p><p>{selected.shortfall_arithmetic}</p>{selected.use_by_note && <p>{selected.use_by_note}</p>}
          </details>
        </AnalysisPanel>
      </div>
      <small>Snapshot: {selected.as_of_date}. These are simulated recommendations to review, not completed transfers.</small>
    </> : <p>No transfers match these filters.</p>}
  </>;
}
