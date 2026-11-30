import React, { useState } from 'react';
import { quadrant } from '../../data.js';
import { AnalysisPanel, RegionPicker, YearPicker } from './Controls.jsx';
import { benchmarkFields, median, outcomeRank } from './benchmarks.js';
import { formatValue, signedValue } from './data.js';

export default function BenchmarkIntelligence({ rows }) {
  const years = [...new Set(rows.map((row) => row.year))].sort((a, b) => a - b);
  const [year, setYear] = useState(years.at(-1));
  const [regionId, setRegionId] = useState(null);
  const [benchmark, setBenchmark] = useState('income');
  const annual = rows.filter((row) => row.year === year);
  const selected = annual.find((row) => row.system_id === regionId) ?? annual[0];
  const income = benchmark === 'income';
  const cohort = income ? annual.filter((row) => row.income_group === selected?.income_group) : annual;

  return (
    <div className="analysisPage">
      <header><h1>Benchmark Intelligence</h1><p>How does a region compare with its peers?</p></header>
      <div className="analysisControls">
        <RegionPicker label="Region" regions={annual} value={selected?.system_id} onChange={setRegionId} />
        <YearPicker years={years} value={year} onChange={setYear} />
        <label>Benchmark
          <select value={benchmark} onChange={(event) => setBenchmark(event.target.value)}>
            <option value="income">Income peers</option><option value="global">Worldwide</option>
          </select>
        </label>
      </div>
      {selected ? <>
        <p>{selected.system_name} · {selected.income_group} · {cohort.length} regions in the {year} comparison group</p>
        <small>{income
          ? 'Reference markers use the published income-group medians.'
          : 'Reference markers use medians calculated from the selected year. Official worldwide classification thresholds are not exported, so the labels below come directly from the published results.'}</small>
        <div className="analysisGrid">
          {benchmarkFields.map((metric) => {
            const { label, field, incomeField, unit, lowerIsBetter } = metric;
            const value = selected[field];
            const reference = income ? selected[incomeField] : median(cohort.map((row) => row[field]));
            const gap = value - reference;
            const gapUnit = unit === '%' ? 'percentage points' : unit;
            const max = Math.max(1, reference, ...cohort.map((row) => row[field]));
            return (
              <AnalysisPanel key={field} title={label}>
                <strong>{formatValue(value)} {unit}</strong>
                <div className="labBullet" role="img" aria-label={`${formatValue(value)} ${unit} versus median ${formatValue(reference)} ${unit}`}>
                  <i style={{ width: value / max * 100 + '%' }} />
                  <b style={{ left: reference / max * 100 + '%' }} title={`Median: ${formatValue(reference)} ${unit}`} />
                </div>
                <small>Orange bar: region · dark marker: median</small>
                <p>{gap === 0 ? 'Matches the median.' : `${formatValue(Math.abs(gap))} ${gapUnit} ${gap < 0 ? 'below' : 'above'} the median.`}{lowerIsBetter != null && ` ${lowerIsBetter ? 'Lower' : 'Higher'} is better for this outcome.`}</p>
                {lowerIsBetter != null && <small>Outcome rank {outcomeRank(cohort, metric, value)} of {cohort.length} (1 is best) · {quadrant(selected, field.replace(/_annual_avg$/, ''), benchmark)}</small>}
                <details><summary>Exact comparison</summary>
                  <small>Median {formatValue(reference)} {unit} · gap {signedValue(gap)} {gapUnit} · chart range 0–{formatValue(max)} {unit}</small>
                </details>
              </AnalysisPanel>
            );
          })}
        </div>
      </> : <p>No benchmark data for the selected year.</p>}
    </div>
  );
}
