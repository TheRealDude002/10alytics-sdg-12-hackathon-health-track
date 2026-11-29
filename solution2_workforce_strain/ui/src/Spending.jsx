import React, { useState } from 'react';
import { outcomes, quadrant } from './data.js';
const palette = ['#264fc5', '#127464', '#9a5211', '#8052a2', '#44505e'];
export default function Spending({ rows }) {
  const [outcome, setOutcome] = useState('readmission_30d_pct');
  const [peer, setPeer] = useState('global');
  const [changed, setChanged] = useState(false);
  const [year, setYear] = useState(Math.max(...rows.map((r) => r.year)));
  const visible = rows.filter(
    (r) =>
      r.year === year &&
      (!changed || r.any_axis_disagrees.toLowerCase() === 'true'),
  );
  const field = outcome + '_annual_avg';
  const spend = 'health_spend_per_capita_usd_annual_avg';
  const groups = [
    ...new Set(rows.map((r) => quadrant(r, outcome, peer))),
  ].sort();
  const maxX = Math.max(1, ...visible.map((r) => r[spend]));
  const low = Math.min(0, ...visible.map((r) => r[field]));
  const high = Math.max(low + 1, ...visible.map((r) => r[field]));
  return (
    <>
      <header>
        <div className="eyebrow">RESOURCE USE</div>
        <h1>Spending comparison</h1>
        <p>Explore spending per person alongside patient outcomes.</p>
      </header>
      <section className="panel">
        <div className="filters">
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
          <label>
            Year
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              {[...new Set(rows.map((r) => r.year))].sort().map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={changed}
            onChange={(e) => setChanged(e.target.checked)}
          />
          Only regions whose classification changes on any outcome
        </label>
        <h3>{outcomes[outcome]}</h3>
        <svg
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
          {visible.map((r) => (
            <circle
              key={r.system_id}
              cx={42 + (570 * r[spend]) / maxX}
              cy={230 - (208 * (r[field] - low)) / (high - low)}
              r="3.8"
              opacity=".78"
              fill={
                palette[
                  groups.indexOf(quadrant(r, outcome, peer)) % palette.length
                ]
              }
            >
              <title>
                {[r.system_name, quadrant(r, outcome, peer)].join(' - ')}
              </title>
            </circle>
          ))}
          <text x="325" y="278" textAnchor="middle">
            Spending per person (USD)
          </text>
        </svg>
        <div className="legend">
          {groups.map((g, i) => (
            <span key={g}>
              <i style={{ background: palette[i % palette.length] }} />
              {g}
            </span>
          ))}
        </div>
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
    </>
  );
}
