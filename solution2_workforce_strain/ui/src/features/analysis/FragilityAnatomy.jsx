import React, { useState } from 'react';
import { factors, zField } from '../../data.js';
import { AnalysisPanel, RegionPicker, YearPicker } from './Controls.jsx';
import { median } from './benchmarks.js';
import { factorScale, factorUnits, formatValue, signedValue } from './data.js';

function correlation(pairs) {
  if (pairs.length < 3) return null;
  const mean = (index) => pairs.reduce((sum, pair) => sum + pair[index], 0) / pairs.length;
  const xMean = mean(0);
  const yMean = mean(1);
  let products = 0, xSquared = 0, ySquared = 0;
  for (const [x, y] of pairs) {
    products += (x - xMean) * (y - yMean);
    xSquared += (x - xMean) ** 2;
    ySquared += (y - yMean) ** 2;
  }
  return xSquared && ySquared ? Math.max(-1, Math.min(1, products / Math.sqrt(xSquared * ySquared))) : null;
}

function DivergingBar({ value, limit }) {
  return <div className="analysisFactorTrack" aria-hidden="true">
    <i className={value < 0 ? 'negative' : 'positive'} style={{ width: Math.abs(value) / limit * 50 + '%' }} />
  </div>;
}

function Distribution({ values, limit, label }) {
  const binWidth = limit / 6;
  const counts = Array(12).fill(0);
  for (const value of values) {
    counts[Math.max(0, Math.min(11, Math.floor((value + limit) / binWidth)))]++;
  }
  const max = Math.max(1, ...counts);
  const plot = { left: 43, width: 510, top: 18, bottom: 150 };
  const width = plot.width / counts.length;
  return <>
    <svg className="labHistogram" viewBox="0 0 570 183" role="img" aria-label={label + ' distribution. Bin counts follow in the details.'}>
      <text x="3" y="12">Regions</text>
      {[0, ...new Set([Math.ceil(max / 2), max])].map((count) => {
        const y = plot.bottom - count / max * (plot.bottom - plot.top);
        return <g key={count}><line x1={plot.left} x2="553" y1={y} y2={y} stroke="var(--border)" />
          <text x="35" y={y + 4} textAnchor="end">{count}</text></g>;
      })}
      {counts.map((count, index) => {
        const height = count / max * (plot.bottom - plot.top);
        const start = (index - 6) * binWidth;
        return <rect key={index} x={plot.left + index * width + 1} y={plot.bottom - height}
          width={width - 2} height={height} fill={index < 6 ? '#53637b' : 'var(--orange)'}>
          <title>{`${formatValue(start)} to ${formatValue(start + binWidth)} σ: ${count} regions`}</title>
        </rect>;
      })}
      <line className="labReference" x1="298" x2="298" y1="18" y2="150" strokeWidth="2" />
      {[[-limit, 43], [0, 298], [limit, 553]].map(([value, x]) =>
        <text key={value} x={x} y="173" textAnchor="middle">{value} σ</text>,
      )}
    </svg>
    <details><summary>Distribution counts</summary>
      <ul>{counts.map((count, index) => <li key={index}>{formatValue((index - 6) * binWidth)} to {formatValue((index - 5) * binWidth)} σ · {count}</li>)}</ul>
    </details>
  </>;
}

export default function FragilityAnatomy({ data }) {
  const years = [...new Set(data.annual.map((row) => row.year))].sort((a, b) => a - b);
  const [year, setYear] = useState(years.at(-1));
  const [factorIndex, setFactor] = useState(0);
  const [income, setIncome] = useState('');
  const [regionId, setRegionId] = useState(null);
  const [label, field] = factors[factorIndex];
  const standardized = zField(field);
  const annual = data.annual.filter((row) => row.year === year);
  const groupNames = [...new Set(annual.map((row) => row.income_group))].sort();
  const cohort = annual.filter((row) => !income || row.income_group === income);
  const selected = cohort.find((row) => row.system_id === regionId) ?? cohort[0];
  const values = cohort.map((row) => row[standardized]);
  const above = values.filter((value) => value > 0).length;
  const limit = factorScale(annual);
  const links = factors.filter(([, other]) => other !== field).map(([name, other]) => ({
    name, value: correlation(cohort.map((row) => [row[standardized], row[zField(other)]])),
  }));
  const largest = links.filter(({ value }) => value != null).sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];

  return <div className="analysisPage labPage">
    <header><h1>Fragility Anatomy</h1><p>Where are the pressures behind healthcare strain?</p></header>
    <div className="analysisControls">
      <label>Strain factor<select value={factorIndex} onChange={(event) => setFactor(Number(event.target.value))}>
        {factors.map(([name], index) => <option value={index} key={name}>{name}</option>)}
      </select></label>
      <YearPicker years={years} value={year} onChange={setYear} />
      <label>Income group<select value={income} onChange={(event) => setIncome(event.target.value)}>
        <option value="">All income groups</option>{groupNames.map((name) => <option key={name}>{name}</option>)}
      </select></label>
      <RegionPicker label="Region" regions={cohort} value={selected?.system_id} onChange={setRegionId} />
    </div>
    <small>Zero is the same-year income-peer average. Negative values mean less pressure than that average. Staffing uses the previous Q4 survey. Care outcomes use annual averages.</small>
    <div className="analysisGrid">
      <AnalysisPanel title={`How widely does ${label.toLowerCase()} vary?`}>
        {values.length ? <>
          <p>{above} of {values.length} regions are above their own income-group average for {label.toLowerCase()}.</p>
          <Distribution values={values} limit={limit} label={label} />
        </> : <p>No regions match the selected year and income group.</p>}
      </AnalysisPanel>
      <AnalysisPanel title="Where does the selected region stand?">
        {selected ? <>
          <p>{selected.system_name} is at <strong>{signedValue(selected[standardized])} σ</strong> for {label.toLowerCase()}, equivalent to {formatValue(selected[field])}{factorUnits[factorIndex]} in the original data.</p>
          <div className="labAxis"><span>−{limit} σ</span><span>0 · peer average</span><span>+{limit} σ</span></div>
          {factors.map(([name, key]) => <div className="labBarRow" key={key}>
            <span>{name}</span><DivergingBar value={selected[zField(key)]} limit={limit} /><strong>{signedValue(selected[zField(key)])} σ</strong>
          </div>)}
        </> : <p>Choose a year and group with available regions.</p>}
      </AnalysisPanel>
      <AnalysisPanel title="How do typical values differ by income group?">
        <p>These bars compare group medians in original units. Each median is the middle value among regions in that group.</p>
        {(() => {
          const groups = groupNames.map((name) => {
            const rows = annual.filter((row) => row.income_group === name);
            return { name, value: median(rows.map((row) => row[field])), count: rows.length };
          }).sort((a, b) => b.value - a.value);
          const max = Math.max(1, ...groups.map(({ value }) => value));
          return <>
            {groups.length > 1 && <small>{groups[0].name} has the highest group median. {groups.at(-1).name} has the lowest.</small>}
            {groups.map(({ name, value, count }) => <div className="labBarRow" key={name}>
              <span>{name} ({count})</span><div className="labBullet" aria-hidden="true"><i style={{ width: value / max * 100 + '%' }} /></div>
              <strong>{formatValue(value)}{factorUnits[factorIndex]}</strong>
            </div>)}
          </>;
        })()}
      </AnalysisPanel>
      <AnalysisPanel title={`Which factors move with ${label.toLowerCase()}?`}>
        <p>{largest ? `${largest.name} has the strongest measured association in this selection (${signedValue(largest.value)}). ${largest.value > 0 ? 'The two factors tend to be higher together.' : largest.value < 0 ? 'Where one is higher, the other tends to be lower.' : 'There is no measured linear association.'}` : 'There are too few regions or too little variation to measure an association.'}</p>
        <div className="labAxis"><span>−1</span><span>0 · no linear link</span><span>+1</span></div>
        {links.map(({ name, value }) => <div className="labBarRow" key={name}>
          <span>{name}</span>{value == null ? <span>Unavailable</span> : <DivergingBar value={value} limit={1} />}<strong>{signedValue(value)}</strong>
        </div>)}
        <small>Pearson correlations use the selected regions’ standardized factors. An association does not show cause and effect.</small>
        <small><a href="#key-findings">See the published regression findings</a></small>
      </AnalysisPanel>
    </div>
  </div>;
}
