import React from 'react';
import { optionsFor } from './data.js';
import { WorkspaceIcon } from '../../WorkspaceNavigation.jsx';

export function Filter({ label, options, value, change, all }) {
  return <label>{label}<select value={value} onChange={(event) => change(event.target.value)}>
    {all && <option value="">{all}</option>}
    {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select></label>;
}

export function StockFilters({ rows, selection, change, allowAll }) {
  const hospitals = optionsFor(rows, 'location_id', 'location_name');
  const medicinesFor = (hospital) => optionsFor(rows.filter((row) => !hospital || row.location_id === hospital), 'medicine_id', 'medicine_name');
  const medicines = medicinesFor(selection.hospital);
  return <div className="analysisControls inventoryFilters">
    <Filter label="Hospital" options={hospitals} value={selection.hospital} all={allowAll && 'All hospitals'}
      change={(hospital) => {
        const options = medicinesFor(hospital);
        const medicine = options.some(([id]) => id === selection.medicine) ? selection.medicine : allowAll ? '' : options[0]?.[0] ?? '';
        change({ hospital, medicine });
      }} />
    <Filter label="Medicine" options={medicines} value={selection.medicine} all={allowAll && 'All medicines'}
      change={(medicine) => change({ ...selection, medicine })} />
  </div>;
}

export function Metrics({ items }) {
  return <dl className="inventoryMetrics">
    {items.map(([label, value, note, icon = 'chart', context]) => <div key={label}>
      <dt><span className="inventoryMetricIcon"><WorkspaceIcon name={icon} /></span>{label}</dt>
      <dd>{value}</dd>
      {note && <small>{note}</small>}
      {context && <span className="inventoryMetricContext">{context}</span>}
    </div>)}
  </dl>;
}
