import React, { useState } from 'react';
import { outcomes, quadrant } from './data.js';
import { benchmarkFields, classificationColors, spendField } from './features/analysis/benchmarks.js';
import { formatValue } from './features/analysis/data.js';
import { YearPicker } from './features/analysis/Controls.jsx';

export default function Spending({ rows }) {
  const [outcome, setOutcome] = useState('readmission_30d_pct');
  const [peer, setPeer] = useState('global');
  const [changed, setChanged] = useState(false);
  const years = [...new Set(rows.map((row) => row.year))].sort((a, b) => a - b);
  const [year, setYear] = useState(years.at(-1));
  const [selectedId, setSelectedId] = useState(null);
  const disagreementField = {
    readmission_30d_pct: 'classification_disagrees_readmission',
    excess_mortality_per_100k: 'classification_disagrees_excess_mortality',
    ed_4hr_pct: 'classification_disagrees_ed_4hr',
  }[outcome];
  const visible = rows.filter(
    (r) =>
      r.year === year &&
      (!changed || r[disagreementField].toLowerCase() === 'true'),
  );
  const selected =
    visible.find((r) => r.system_id === selectedId) || visible[0];
  const field = outcome + '_annual_avg';
  const spend = spendField;
  const annual = rows.filter((row) => row.year === year);
  const groups = [...new Set(visible.map((row) => quadrant(row, outcome, peer)))].sort();
  const metric = benchmarkFields.find((entry) => entry.field === field);
  const maxX = Math.max(1, ...annual.map((r) => r[spend]));
  const low = Math.min(0, ...annual.map((r) => r[field]));
  const high = Math.max(low + 1, ...annual.map((r) => r[field]));
  const x = (value) => 42 + 570 * value / maxX;
  const y = (value) => 230 - 208 * (value - low) / (high - low);
  const shifted = annual.filter((row) => quadrant(row, outcome, 'income') !== quadrant(row, outcome, 'global')).length;
  return (
    <div className="analysisPage labPage">
      <header>
        <h1>Resource Efficiency Lab</h1>
        <p>How does spending per person line up with care outcomes?</p>
      </header>
      <section className="panel analysisPanel">
        <div className="analysisControls">
          <label>
            Outcome
            <select
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
            >
              {Object.entries(outcomes).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Benchmark
            <select value={peer} onChange={(e) => setPeer(e.target.value)}>
              <option value="global">Worldwide</option>
              <option value="income">Income peers</option>
            </select>
          </label>
          <YearPicker years={years} value={year} onChange={setYear} />
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={changed}
            onChange={(e) => setChanged(e.target.checked)}
          />
          Only regions whose classification changes for this outcome
        </label>
        <p>{shifted} of {annual.length} regions change classification when the benchmark changes for {outcomes[outcome].toLowerCase()} in {year}. The chart shows an association between spending and outcomes, without establishing cause and effect.</p>
        {selected && (
          <div className="labSelection">
            <label>
              Inspect region
              <select
                value={selected.system_id}
                onChange={(event) => setSelectedId(event.target.value)}
              >
                {visible.map((row) => (
                  <option key={row.system_id} value={row.system_id}>
                    {row.system_name}
                  </option>
                ))}
              </select>
            </label>
            {['global', 'income'].map((b) => (
              <div key={b} className={b === peer ? 'chosen' : ''}>
                <small>{b === 'global' ? 'Worldwide' : 'Income peers'}</small>
                <strong>{quadrant(selected, outcome, b)}</strong>
              </div>
            ))}
            <div><small>Selected region values</small><strong>${formatValue(selected[spend])} per person · {formatValue(selected[field])} {metric.unit}</strong></div>
          </div>
        )}
        {selected && <small>
          {selected.system_name}: spending {describeGap(selected[spend] - selected.spend_income_median, 'USD')}.
          {' '}The outcome {describeGap(selected[field] - selected[metric.incomeField], metric.unit === '%' ? 'percentage points' : metric.unit)}.
          {' '}{metric.lowerIsBetter ? 'Lower' : 'Higher'} is better for this outcome.
        </small>}
        {!visible.length && <p>No regions match the selected filters.</p>}
        <h2>{outcomes[outcome]}</h2>
        {visible.length > 0 && <svg className="labScatter"
          viewBox="0 0 640 285"
          role="img"
          aria-label="Spending and outcomes scatter plot. Values and classifications are listed below."
        >
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <line
                x1="42"
                x2="612"
                y1={230 - 208 * t}
                y2={230 - 208 * t}
                stroke="#dde4ed"
              />
              <text x="35" y={234 - 208 * t} textAnchor="end">
                {(low + (high - low) * t).toFixed(1)}
              </text>
              <text x={42 + 570 * t} y="250" textAnchor="middle">
                {Math.round(maxX * t).toLocaleString()}
              </text>
            </g>
          ))}
          {peer === 'income' && selected && <>
            <line className="labReference" x1={x(selected.spend_income_median)} x2={x(selected.spend_income_median)} y1="22" y2="230" strokeDasharray="4 3" />
            <line className="labReference" x1="42" x2="612" y1={y(selected[metric.incomeField])} y2={y(selected[metric.incomeField])} strokeDasharray="4 3" />
          </>}
          {[...visible.filter((row) => row !== selected), selected].map((r) => (
            <circle
              key={r.system_id}
              cx={x(r[spend])}
              cy={y(r[field])}
              onClick={() => setSelectedId(r.system_id)}
              r={r === selected ? 6 : 3.8}
              stroke={r === selected ? '#132338' : 'none'}
              strokeWidth="2"
              opacity=".78"
              fill={
                classificationColors[quadrant(r, outcome, peer)] ?? '#686766'
              }
            >
              <title>
                {`${r.system_name} · USD ${formatValue(r[spend])} · ${formatValue(r[field])} ${metric.unit} · ${quadrant(r, outcome, peer)}`}
              </title>
            </circle>
          ))}
          <text x="325" y="278" textAnchor="middle">
            Spending per person (USD)
          </text>
        </svg>}
        <div className="legend">
          {groups.map((g) => (
            <span key={g}>
              <i style={{ background: classificationColors[g] ?? '#686766' }} />
              {g}
            </span>
          ))}
        </div>
        <small>{peer === 'income' ? 'Colors use each region’s own income group. Dashed lines mark the selected region’s income-peer medians.' : 'Colors show the published worldwide classifications. The numeric worldwide classification thresholds are not in the export.'} Frontier labels compare spending and outcomes with medians.</small>
        <details>
          <summary>View {visible.length} plotted records</summary>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    'Region',
                    'Spend (USD)',
                    outcomes[outcome],
                    'Worldwide',
                    'Income peers',
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.system_id}>
                    <td>{r.system_name}</td>
                    <td>{r[spend].toFixed(2)}</td>
                    <td>{r[field].toFixed(2)}</td>
                    <td>{quadrant(r, outcome, 'global')}</td>
                    <td>{quadrant(r, outcome, 'income')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </div>
  );
}

function describeGap(gap, unit) {
  if (gap === 0) return 'matches the income-peer median';
  return `is ${formatValue(Math.abs(gap))} ${unit} ${gap < 0 ? 'below' : 'above'} the income-peer median`;
}
