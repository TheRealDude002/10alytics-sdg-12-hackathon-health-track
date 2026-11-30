import React from 'react';
import { factors, score, zField } from './data.js';

export default function Details({ region, annual }) {
  const years = annual
    .filter((row) => row.system_id === region.system_id)
    .sort((a, b) => a.year - b.year);
  if (!years.length)
    return <p>Annual results are unavailable for this region.</p>;
  const latest = years.at(-1);
  const factorLimit = Math.max(
    1,
    ...factors.map(([, field]) => Math.abs(latest[zField(field)])),
  );
  const points = years.map((row, i) => [
    28 + (344 * i) / Math.max(1, years.length - 1),
    112 - row[score],
  ]);
  return (
    <section className="panel">
      <div className="eyebrow">REGION PROFILE</div>
      <h2>{region.system_name}</h2>
      <p>
        {region.country_name} · {region.income_group}
      </p>
      <h3>Annual strain score</h3>
      <svg
        viewBox="0 0 400 143"
        role="img"
        aria-label="Annual strain trend. Exact scores in the table below."
      >
        {[0, 50, 100].map((n) => (
          <g key={n}>
            <line x1="26" x2="375" y1={112 - n} y2={112 - n} stroke="#e0e6ee" />
            <text x="0" y={116 - n}>
              {n}
            </text>
          </g>
        ))}
        <polygon
          points={[[28, 112], ...points, [points.at(-1)[0], 112]].join(' ')}
          fill="#ffe3ce"
        />
        <polyline
          points={points.join(' ')}
          fill="none"
          stroke="#c94a11"
          strokeWidth="3"
        />
        {points.map(([x, y], i) => (
          <g key={years[i].year}>
            <circle cx={x} cy={y} r="4" fill="#c94a11" />
            <text x={x} y="134" textAnchor="middle">
              {years[i].year}
            </text>
          </g>
        ))}
      </svg>
      <details>
        <summary>View annual values</summary>
        <table>
          <thead>
            <tr>
              <th>Year</th>
              <th>Score</th>
              <th>Risk flag</th>
            </tr>
          </thead>
          <tbody>
            {years.map((row) => (
              <tr key={row.year}>
                <td>{row.year}</td>
                <td>{row[score].toFixed(2)}</td>
                <td>
                  {row.decile_flag_top_worst ||
                    row.decile_flag_bottom_best ||
                    '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <h3>{latest.year} score factors</h3>
      <p>
        Zero is the average for regions in the same income group that year.
        Positive values indicate higher strain.
      </p>
      {factors.map(([label, field]) => (
        <div className="factor" key={field}>
          <span>{label}</span>
          <span className="axis" aria-hidden="true">
            <i
              style={{
                width:
                  (Math.abs(latest[zField(field)]) / factorLimit) * 50 + '%',
                [latest[zField(field)] < 0 ? 'right' : 'left']: '50%',
              }}
            />
          </span>
          <strong>{latest[zField(field)]}</strong>
        </div>
      ))}
      <small>
        Staffing uses the prior year’s Q4 survey. Care outcomes use the selected
        year’s annual average.
      </small>
    </section>
  );
}
