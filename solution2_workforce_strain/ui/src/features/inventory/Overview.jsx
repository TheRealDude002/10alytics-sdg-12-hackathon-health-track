import React, { useState } from 'react';
import { AnalysisPanel } from '../analysis/Controls.jsx';
import { count, dollars, isRealized, matches, sum } from './data.js';
import { Metrics, StockFilters } from './Shared.jsx';

function WasteRanking({ rows, groupBy }) {
  const totals = new Map();
  for (const row of rows) totals.set(row[groupBy], (totals.get(row[groupBy]) || 0) + row.value_usd);
  const ranking = [...totals].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return <ol className="inventoryRanking">
    {ranking.map(([name, value]) => <li key={name}>
      <span>{name}</span><strong>{dollars(value)}</strong>
      <div aria-hidden="true"><i style={{ width: value / ranking[0][1] * 100 + '%' }} /></div>
    </li>)}
  </ol>;
}

function BatchTable({ rows, mode }) {
  const isAlert = mode === 'alert';
  const [sort, setSort] = useState('priority');
  const ordered = [...rows];
  if (sort === 'stock') ordered.sort((a, b) => b.quantity_on_hand - a.quantity_on_hand);
  if (sort === 'expiry') ordered.sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
  return <>
    <label className="batchSort">Sort batches <select value={sort} onChange={(event) => setSort(event.target.value)}>
      <option value="priority">Priority order</option><option value="stock">Most units on hand</option><option value="expiry">Earliest expiry</option>
    </select></label>
    <div className="analysisTable batchTable" role="region" tabIndex={0} aria-label={isAlert ? 'Expiry alerts table' : 'Dispensing priorities table'}><table>
    <thead><tr>{['Hospital and medicine', 'Batch', 'Expiry', 'Units on hand', isAlert ? 'Alert' : 'Dispense order'].map((label) =>
      <th scope="col" key={label}>{label}</th>)}</tr></thead>
    <tbody>{ordered.map((row) => <tr key={row.batch_id}>
      <th scope="row">{row.medicine_name}<small>{row.location_name}</small></th><td><code>{row.batch_id}</code></td>
      <td>{dateLabel(row.expiry_date)}</td><td className="tableNumber">{count(row.quantity_on_hand)}</td>
      <td><span className={'batchPill ' + (isAlert ? urgency(row) : 'priority')}>{isAlert ? row.alert_tier : '#' + row.fefo_rank}</span></td>
    </tr>)}</tbody>
    </table></div>
  </>;
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dateLabel = (date) => dateFormat.format(new Date(date));
const urgency = (row) => row.days_to_expiry <= 30 ? 'act' : 'watch';

function BatchPreview({ row, alert }) {
  const label = alert ? (row.days_to_expiry <= 0 ? 'Due at snapshot' : `${row.days_to_expiry} days left`) : 'First to dispense';
  return <li>
    <details className="batchPreview">
      <summary>
        <span><strong>{row.medicine_name}</strong><small>{row.location_name}</small></span>
        <span className={'batchPill ' + (alert ? urgency(row) : 'priority')}>{label}</span>
      </summary>
      <dl><div><dt>Batch</dt><dd>{row.batch_id}</dd></div><div><dt>Expires</dt><dd>{dateLabel(row.expiry_date)}</dd></div>
        <div><dt>On hand</dt><dd>{count(row.quantity_on_hand)} units</dd></div></dl>
    </details>
  </li>;
}

export default function Overview({ data }) {
  const [selection, setSelection] = useState({ hospital: '', medicine: '' });
  const [rankBy, setRankBy] = useState('location_name');
  const catalog = [...data.alerts, ...data.waste, ...data.fefo];
  const filter = (rows) => rows.filter((row) => matches(row, selection));
  const expired = filter(data.waste).filter(isRealized);
  const risk = filter(data.waste).filter((row) => !isRealized(row));
  const expiry = filter(data.alerts).filter((row) => row.alert_tier !== 'Normal')
    .sort((a, b) => a.days_to_expiry - b.days_to_expiry);
  const fefo = filter(data.fefo).sort((a, b) => a.fefo_rank - b.fefo_rank || a.expiry_date.localeCompare(b.expiry_date));
  const first = fefo.filter((row) => row.fefo_rank === 1);
  const urgent = expiry.filter((row) => row.days_to_expiry <= 30).length;
  const totals = data.rollup.filter((row) => row.dimension === 'total');
  const total = (scope, field, rows) => selection.hospital || selection.medicine
    ? sum(rows, field)
    : totals.find((row) => row.scope.startsWith(scope))?.[field === 'quantity' ? 'units' : field] ?? sum(rows, field);

  return <>
    <StockFilters rows={catalog} selection={selection} change={setSelection} allowAll />
    <Metrics items={[
      ['Value lost to expiry', dollars(total('realized', 'value_usd', expired)), `${expired.length} expired batches · 2024–2025`, 'cost'],
      ['Stock at risk', count(total('at_risk', 'quantity', risk)) + ' units', `${dollars(total('at_risk', 'value_usd', risk))} · critical or due within 30 days`, 'inventory'],
      ['Expiry alerts', count(expiry.length), 'Batches flagged to act on or watch', 'alert', expiry.length ? `${urgent} due within 30 days` : null],
    ]} />
    <div className="analysisGrid inventoryGrid overviewBento">
      <AnalysisPanel title="Where was the most money lost to expiry?">
        <div className="inventorySwitch" aria-label="Group waste by">
          {[[ 'location_name', 'Hospital' ], [ 'medicine_name', 'Medicine' ]].map(([key, label]) =>
            <button key={key} type="button" aria-pressed={rankBy === key} onClick={() => setRankBy(key)}>{label}</button>)}
        </div>
        {expired.length ? <WasteRanking rows={expired} groupBy={rankBy} /> : <p>No recorded expiry losses for this selection.</p>}
        <small>Value of unused stock that already expired. Up to five highest totals are shown.</small>
        {!!expired.length && <details><summary>Historical waste by batch ({expired.length})</summary>
          <div className="analysisTable batchTable" role="region" tabIndex={0} aria-label="Historical waste table"><table>
            <thead><tr>{['Batch', 'Medicine and hospital', 'Expiry', 'Units lost', 'Value lost'].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{expired.map((row) => <tr key={row.batch_id}>
              <th scope="row"><code>{row.batch_id}</code></th><td>{row.medicine_name}<small>{row.location_name}</small></td><td>{dateLabel(row.expiry_date)}</td>
              <td className="tableNumber">{count(row.quantity)}</td><td className="tableNumber">{dollars(row.value_usd)}</td>
            </tr>)}</tbody>
          </table></div>
        </details>}
      </AnalysisPanel>
      <AnalysisPanel title="Which medicines need attention first?">
        {expiry.length ? <>
          <ol className="batchPreviews">{expiry.slice(0, 4).map((row) => <BatchPreview key={row.batch_id} row={row} alert />)}</ol>
          <small>Days remaining are measured from the stock snapshot, 31 December 2025.</small>
          <details><summary>All expiry alerts ({expiry.length})</summary><BatchTable rows={expiry} mode="alert" /></details>
        </> : <p>No expiry alerts for this selection at the snapshot.</p>}
      </AnalysisPanel>
    </div>
    <AnalysisPanel title="Which batches should be used first?">
      <p>First expiry, first out (FEFO) puts the earliest usable expiry first for each medicine at each hospital.</p>
      {first.length ? <>
        <ol className="batchPreviews dispensingPreviews">{first.slice(0, 3).map((row) => <BatchPreview key={row.batch_id} row={row} />)}</ol>
        <details><summary>Full dispensing order ({fefo.length} batches)</summary><BatchTable rows={fefo} mode="fefo" /></details>
      </> : <p>No dispensing priorities were exported for this selection.</p>}
    </AnalysisPanel>
  </>;
}
