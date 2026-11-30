import React, { useId, useState } from 'react';
import { score, factors, zField } from '../../data.js';

export function ScoreDial({ value, year, average }) {
  const gradientId = useId();
  const polar = (radius, degrees) => [
    110 + radius * Math.sin((degrees * Math.PI) / 180),
    104 - radius * Math.cos((degrees * Math.PI) / 180),
  ];
  const arc = (radius) =>
    'M' +
    polar(radius, -135) +
    ' A' +
    radius +
    ' ' +
    radius +
    ' 0 1 1 ' +
    polar(radius, 135);
  return (
    <svg
      className="dial"
      viewBox="0 0 220 194"
      role="img"
      aria-label={year + ' annual score ' + value}
    >
      <defs>
        <linearGradient id={gradientId}>
          <stop stopColor="#ffc9a4" />
          <stop offset=".6" stopColor="#ff8c4a" />
          <stop offset="1" stopColor="#ed5719" />
        </linearGradient>
      </defs>
      {Array.from({ length: 51 }, (_, i) => (
        <line
          key={i}
          x1={polar(92, i * 5.4 - 135)[0]}
          y1={polar(92, i * 5.4 - 135)[1]}
          x2={polar(i % 5 ? 88 : 84, i * 5.4 - 135)[0]}
          y2={polar(i % 5 ? 88 : 84, i * 5.4 - 135)[1]}
          stroke={i * 2 <= value ? '#ff914d' : '#e4dfdb'}
        />
      ))}
      <path d={arc(79)} fill="none" stroke="#f6eee8" strokeWidth="7" />
      <path
        className="scoreArc"
        d={arc(79)}
        pathLength="100"
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth="7"
        strokeDasharray={value + ' 101'}
      />
      <path d={arc(65)} fill="none" stroke="#b4a99f" strokeDasharray="1 3" />
      <path d={arc(68)} pathLength="100" stroke="#302924" strokeWidth="3" fill="none" strokeDasharray={average+' 101'}/>
      <text x="110" y="108" textAnchor="middle" className="readout">
        {value.toFixed(2)}
      </text>
      <text x="110" y="128" textAnchor="middle">
        {year} ANNUAL SCORE
      </text>
      <text x="41" y="178">
        0
      </text>
      <text x="177" y="178" textAnchor="end">
        100
      </text>
    </svg>
  );
}
export default function AnnualProfile({ row, average, profileLink }) {
  const [factor, setFactor] = useState(0);
  if (!row)
    return <section className="annual">Select a matching region.</section>;
  const [label, field] = factors[factor];
  return (
    <section className="annual">
      <div className="eyebrow">REGION INTELLIGENCE</div>
      <h2>{row.system_name}</h2>
      <small>
        {row.country_name} · {row.income_group}
      </small>
      <ScoreDial average={average} value={row[score]} year={row.year} />
      <div className="ringKey"><span>Annual score</span><span>Six-year average · {average.toFixed(2)}</span></div><div className="rankline">
        <span>Annual strain rank</span>
        <strong>#{row.fragility_rank_within_year_1_is_worst}</strong>
      </div>
      <div className="factorGrid">
        {factors.map(([name, key], i) => (
          <button
            key={key}
            aria-pressed={factor === i}
            onClick={() => setFactor(i)}
          >
            <small>{name}</small>
            <b>{row[zField(key)].toFixed(2)} σ</b>
          </button>
        ))}
      </div>
      <small className="factorHint">
        {label} is {Math.abs(row[zField(field)]).toFixed(2)} standard deviations{' '}
        {row[zField(field)] < 0 ? 'below' : 'above'} the income-peer mean.{' '}
        {factor < 2 ? 'Previous Q4 survey.' : 'Annual care outcome.'}
      </small>
      {profileLink && <a className="link" href={profileLink}>Open regional deep dive</a>}
    </section>
  );
}
