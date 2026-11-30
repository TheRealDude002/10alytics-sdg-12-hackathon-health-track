import React, { useState } from 'react';
import { factors, meanScore, score, zField } from '../../data.js';
import { AnalysisPanel, RegionPicker, YearPicker } from './Controls.jsx';
import { ScoreHistory, SeriesLegend, SignedRadar } from './Charts.jsx';
import { annualRank, averageRank, factorNote, factorScale, formatValue, seriesStyles, signedValue } from './data.js';

export default function ComparativeExplorer({ data }) {
  const { regions, annual } = data;
  const years = [...new Set(annual.map((row) => row.year))].sort((a, b) => a - b);
  const [year, setYear] = useState(years.at(-1));
  const [ids, setIds] = useState(() => regions.slice(0, 2).map((region) => region.system_id));
  const colors = Object.fromEntries(ids.filter(Boolean).map((id) => [id, seriesStyles[ids.indexOf(id)]]));
  const selected = ids.filter(Boolean).map((id) => regions.find((region) => region.system_id === id));
  const series = selected.map((region) => {
    const history = annual.filter((row) => row.system_id === region.system_id);
    return {
      region,
      name: region.system_name,
      row: history.find((row) => row.year === year),
      scores: new Map(history.map((row) => [row.year, row[score]])),
      ...colors[region.system_id],
    };
  });
  const baseline = series[0]?.row?.[score];
  const limit = factorScale(series.flatMap(({ row }) => row ? [row] : []));

  return (
    <div className="analysisPage">
      <header>
        <h1>Comparative Explorer</h1>
        <p>Compare two to four regions using simulated annual results.</p>
      </header>
      <div className="analysisControls">
        {ids.map((id, index) => (
          <div key={index} className="analysisSlot">
            <RegionPicker label={'Region ' + (index + 1)} value={id}
              regions={regions.filter((region) => region.system_id === id || !ids.includes(region.system_id))}
              onChange={(next) => setIds((current) => current.map((entry, position) => position === index ? next : entry))} />
            {index >= 2 && <button type="button" className="analysisRemove" aria-label={'Remove region ' + (index + 1)}
              onClick={() => setIds((current) => current.filter((_, position) => position !== index))}>×</button>}
          </div>
        ))}
        <YearPicker years={years} value={year} onChange={setYear} />
        {ids.length < 4 && <button type="button" onClick={() => setIds((current) => [...current, null])}>Add region</button>}
      </div>

      <div className="analysisMetrics">
        {series.map(({ region, row, color }) => (
          <div className="panel analysisMetric" key={region.system_id} style={{ '--series-color': color }}>
            <strong>{region.system_name}</strong>
            <b>{formatValue(row?.[score])} <small>/ 100</small></b>
            <small>{year} annual strain · {row?.income_group ?? region.income_group}</small>
          </div>
        ))}
      </div>

      <div className="analysisGrid">
        <AnalysisPanel title="Strain factors">
          <SignedRadar series={series} limit={limit} />
          <SeriesLegend series={series} />
        </AnalysisPanel>
        <AnalysisPanel title="Historical strain">
          <ScoreHistory series={series} years={years} year={year} onYear={setYear} />
          <small>Annual score out of 100. The vertical line marks {year}.</small>
        </AnalysisPanel>
      </div>

      <AnalysisPanel title={`Factor comparison · ${year}`}>
        <small>{factorNote}</small>
        <div className="analysisTable">
          <table>
            <thead><tr><th scope="col">Factor</th>{series.map(({ name }) => <th scope="col" key={name}>{name}</th>)}</tr></thead>
            <tbody>{factors.map(([label, field]) => (
              <tr key={field}><th scope="row">{label}</th>{series.map(({ name, row }) =>
                <td key={name}>{signedValue(row?.[zField(field)])} {row && 'σ'}</td>,
              )}</tr>
            ))}</tbody>
          </table>
        </div>
      </AnalysisPanel>

      <AnalysisPanel title="Comparison details">
        <small>Rank 1 is highest strain. Score gaps are measured against {series[0]?.name ?? 'the first region'} for {year}.</small>
        <div className="analysisTable">
          <table>
            <thead><tr>{['Region', 'Country', 'Income group', 'Annual score', 'Gap (points)', 'Annual rank', 'Historical average', 'Historical rank'].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{series.map(({ region, row, name }) => (
              <tr key={name}><th scope="row">{name}</th><td>{region.country_name}</td><td>{row?.income_group ?? region.income_group}</td>
                <td>{formatValue(row?.[score])}</td><td>{row && baseline != null ? signedValue(row[score] - baseline) : '—'}</td>
                <td>{row?.[annualRank] ?? '—'}</td><td>{formatValue(region[meanScore])}</td><td>{region[averageRank]}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <details><summary>Exact historical scores</summary>
          <div className="analysisTable">
            <table>
              <thead><tr><th scope="col">Region</th>{years.map((entry) => <th scope="col" key={entry}>{entry}</th>)}</tr></thead>
              <tbody>{series.map(({ name, scores }) => <tr key={name}><th scope="row">{name}</th>{years.map((entry) => <td key={entry}>{formatValue(scores.get(entry))}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </details>
      </AnalysisPanel>
    </div>
  );
}
