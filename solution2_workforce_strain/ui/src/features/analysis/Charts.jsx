import React from 'react';
import { factors, zField } from '../../data.js';
import { signedValue, formatValue } from './data.js';

export function SeriesLegend({ series }) {
  return (
    <ul className="analysisLegend" aria-label="Chart legend">
      {series.map(({ name, color, pattern }) => (
        <li key={name}>
          <svg viewBox="0 0 24 8" aria-hidden="true">
            <line x1="0" x2="24" y1="4" y2="4" stroke={color} strokeWidth="2.5" strokeDasharray={pattern} />
          </svg>
          {name}
        </li>
      ))}
    </ul>
  );
}

export function SignedRadar({ series, limit }) {
  const point = (index, value) => {
    const angle = index * Math.PI / 2;
    const radius = 72 * (value + limit) / (2 * limit);
    return [170 + Math.sin(angle) * radius, 98 - Math.cos(angle) * radius];
  };
  const ring = (value) => factors.map((_, index) => point(index, value).join(',')).join(' ');
  return (
    <>
      <svg className="analysisRadar" viewBox="0 0 340 196" role="img"
        aria-label={`Four standardized factors, scale −${limit} to +${limit} standard deviations. Exact values follow below.`}>
        <polygon points={ring(limit)} fill="#faf9f8" stroke="var(--border)" />
        {factors.map(([label], index) => {
          const [x, y] = point(index, limit);
          const [tx, ty] = [ [170, 14], [253, 102], [170, 188], [87, 102] ][index];
          return (
            <g key={label}>
              <line x1="170" y1="98" x2={x} y2={y} stroke="var(--border)" />
              <text x={tx} y={ty} textAnchor={index === 1 ? 'start' : index === 3 ? 'end' : 'middle'}>{label}</text>
            </g>
          );
        })}
        <polygon points={ring(0)} fill="none" stroke="#777" strokeDasharray="3 3" />
        {series.filter(({ row }) => row).map(({ name, row, color, pattern }) => {
          const values = factors.map(([, field]) => row[zField(field)]);
          return (
            <g key={name}>
              <polygon points={values.map((value, index) => point(index, value).join(',')).join(' ')}
                fill={color} fillOpacity=".035" stroke={color} strokeWidth="2" strokeDasharray={pattern} />
              {values.map((value, index) => {
                const [cx, cy] = point(index, value);
                return (
                  <circle key={index} cx={cx} cy={cy} r="3" fill={color}>
                    <title>{`${name} · ${factors[index][0]} · ${signedValue(value)} σ`}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}
      </svg>
      <small>Center −{limit} σ · dashed ring 0 σ · outer edge +{limit} σ</small>
    </>
  );
}

export function ScoreHistory({ years, year, series, onYear }) {
  const x = (index) => 32 + index * 418 / Math.max(1, years.length - 1);
  const y = (value) => 124 - value * 1.08;
  return (
    <>
      <svg className="analysisHistory" viewBox="0 0 480 150" role="img"
        aria-label="Annual strain score history on a 0 to 100 scale. Exact values are available in the tables.">
        {[0, 25, 50, 75, 100].map((value) => (
          <g key={value}>
            <line x1="32" x2="450" y1={y(value)} y2={y(value)} stroke="var(--border)" />
            <text x="25" y={y(value) + 3} textAnchor="end">{value}</text>
          </g>
        ))}
        <line x1={x(years.indexOf(year))} x2={x(years.indexOf(year))}
          y1="16" y2="124" stroke="#ffb78e" strokeDasharray="4 3" />
        {series.map(({ name, color, pattern, scores }) => (
          <g key={name}>
            <path d={years.map((entry, index) => scores.get(entry) == null ? '' :
              `${scores.get(years[index - 1]) == null ? 'M' : 'L'}${x(index)},${y(scores.get(entry))}`).join(' ')}
              fill="none" stroke={color} strokeWidth="2" strokeDasharray={pattern} />
            {years.map((entry, index) => {
              const value = scores.get(entry);
              return value == null ? null : (
                <circle key={entry} cx={x(index)} cy={y(value)} r={year === entry ? 4 : 3}
                  stroke={color} strokeWidth="1.6" fill={year === entry ? color : 'white'}
                  onClick={onYear ? () => onYear(entry) : undefined}>
                  <title>{`${name} · ${entry} · ${formatValue(value)} / 100`}</title>
                </circle>
              );
            })}
          </g>
        ))}
        {years.map((entry, index) => <text key={entry} x={x(index)} y="143" textAnchor="middle">{entry}</text>)}
      </svg>
      <SeriesLegend series={series} />
    </>
  );
}
