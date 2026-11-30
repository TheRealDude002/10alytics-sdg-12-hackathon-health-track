import React from 'react';
import { factors, meanScore, score, zField } from '../../data.js';
import { ScoreDial } from '../regional-intelligence/AnnualProfile.jsx';
import { AnalysisPanel, RegionPicker, YearPicker } from './Controls.jsx';
import { ScoreHistory } from './Charts.jsx';
import { annualRank, averageRank, factorNote, factorScale, factorUnits, formatValue, profileHref, seriesStyles, signedValue } from './data.js';

function FactorBreakdown({ row }) {
  const limit = factorScale([row]);
  return (
    <>
      <small>{factorNote}</small>
      <div className="analysisFactorScale" aria-hidden="true">
        <span>−{limit} σ</span><span>0</span><span>+{limit} σ</span>
      </div>
      {factors.map(([label, field], index) => {
        const value = row[zField(field)];
        const description = `${label}: ${signedValue(value)} σ; ${formatValue(row[field])}${factorUnits[index]}`;
        return (
          <div className="analysisFactor" key={field} title={description}>
            <span>{label}<span className="analysisSrOnly">, {signedValue(value)} σ</span></span>
            <div className="analysisFactorTrack" aria-hidden="true">
              <i className={value < 0 ? 'negative' : 'positive'}
                style={{ width: Math.abs(value) / limit * 50 + '%' }} />
            </div>
          </div>
        );
      })}
    </>
  );
}

export default function RegionalDeepDive({ data, regionId, requestedYear }) {
  const { regions, annual } = data;
  const years = [...new Set(annual.map((row) => row.year))].sort((a, b) => a - b);
  const year = years.includes(requestedYear) ? requestedYear : years.at(-1);
  const region = regions.find(({ system_id }) => system_id === regionId) ?? regions[0];
  const history = annual.filter(({ system_id }) => system_id === region?.system_id);
  const current = history.find((row) => row.year === year);
  const peersByYear = new Map(history.map((row) => {
    const peers = annual.filter((peer) => peer.year === row.year &&
      peer.income_group === row.income_group && peer.system_id !== row.system_id);
    const mean = peers.length ? peers.reduce((sum, peer) => sum + peer[score], 0) / peers.length : null;
    return [row.year, { mean, count: peers.length }];
  }));
  const peer = peersByYear.get(year);
  const series = [
    { name: region?.system_name, ...seriesStyles[0], scores: new Map(history.map((row) => [row.year, row[score]])) },
    { name: 'Income-group peer mean', ...seriesStyles[1], scores: new Map([...peersByYear].map(([entry, value]) => [entry, value.mean])) },
  ];
  const setYear = (entry) => { location.hash = profileHref(region.system_id, entry); };

  return (
    <div className="analysisPage">
      <header>
        <h1>Regional Deep Dive</h1>
        {region && <p><strong>{region.system_name}</strong> · {region.country_name} · {current?.income_group ?? region.income_group} · Simulated data</p>}
      </header>
      <div className="analysisControls">
        <RegionPicker label="Region" regions={regions} value={region?.system_id}
          onChange={(id) => { location.hash = profileHref(id, year); }} />
        <YearPicker years={years} value={year} onChange={setYear} />
      </div>
      {!region ? <p>No regions are available.</p> : <>
        <div className="analysisGrid analysisProfileGrid">
          <AnalysisPanel title="Strain score">
            {current ? <ScoreDial value={current[score]} year={year} average={region[meanScore]} /> :
              <p>No annual result for {year}.</p>}
            <small>Historical average <strong>{formatValue(region[meanScore])}</strong> · historical rank <strong>#{region[averageRank]}</strong></small>
            <small>Scores run from 0 to 100. Higher values indicate greater combined strain.</small>
          </AnalysisPanel>
          <AnalysisPanel title={`Standardized factors · ${year}`}>
            {current ? <FactorBreakdown row={current} /> : <p>No factor results for {year}.</p>}
          </AnalysisPanel>
        </div>

        <div className="analysisGrid analysisProfileGrid">
          <AnalysisPanel title="Historical ranking">
            <small>Annual rank across all regions. Rank 1 has the highest strain.</small>
            <div className="analysisTable">
              <table>
                <thead><tr>{years.map((entry) => <th scope="col" key={entry}>{entry}</th>)}</tr></thead>
                <tbody><tr>{years.map((entry) => <td key={entry} className={entry === year ? 'analysisSelected' : undefined}>
                  {history.find((row) => row.year === entry)?.[annualRank] ?? '—'}
                </td>)}</tr></tbody>
              </table>
            </div>
          </AnalysisPanel>
          <AnalysisPanel title="Historical strain and income peers">
            {history.length ? <ScoreHistory series={series} years={years} year={year} onYear={setYear} /> :
              <p>No annual results are available for this region.</p>}
            <small>{peer?.count ? `${year} peer mean ${formatValue(peer.mean)} / 100 across ${peer.count} other regions. Selected region: ${signedValue(current[score] - peer.mean)} points vs peers.` : `No income-peer benchmark for ${year}.`}</small>
          </AnalysisPanel>
        </div>

        <details className="panel analysisPanel">
          <summary>Exact annual scores, ranks and factor values</summary>
          <div className="analysisTable">
            <table>
              <thead><tr>{['Year', 'Score', 'Annual rank', 'Income-peer mean', 'Risk flag', ...factors.map(([label]) => label)].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
              <tbody>{years.map((entry) => {
                const row = history.find((record) => record.year === entry);
                return row && <tr key={entry} className={entry === year ? 'analysisSelected' : undefined}>
                  <th scope="row">{entry}</th><td>{formatValue(row[score])}</td><td>{row[annualRank]}</td>
                  <td>{formatValue(peersByYear.get(entry)?.mean)}</td>
                  <td>{row.decile_flag_top_worst || row.decile_flag_bottom_best || '—'}</td>
                  {factors.map(([, field], index) => <td key={field}>{formatValue(row[field])}{factorUnits[index]}<small>{signedValue(row[zField(field)])} σ</small></td>)}
                </tr>;
              })}</tbody>
            </table>
          </div>
        </details>
      </>}
    </div>
  );
}
