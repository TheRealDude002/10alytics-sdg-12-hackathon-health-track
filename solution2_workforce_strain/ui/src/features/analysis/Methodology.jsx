import React from 'react';
import { files, outcomes } from '../../data.js';
import { AnalysisPanel } from './Controls.jsx';

const modelNames = { ...outcomes, avg_length_of_stay_days: 'Length of stay (days)' };
const percent = (value) => `${(value * 100).toFixed(1)}%`;

export default function Methodology({ data }) {
  const { annual, regions, frontier, models } = data;
  const years = annual.map((row) => row.year);
  const countries = new Set(regions.map((row) => row.country_name)).size;
  const fullSample = models.filter((row) => row.view === 'full sample')
    .sort((a, b) => b.r_squared - a.r_squared);
  const bestFit = fullSample[0];
  const weakestFit = fullSample.at(-1);
  const switched = frontier.filter((row) => row.any_axis_disagrees.toLowerCase() === 'true').length;
  const sampleSizes = [...new Set(fullSample.map((row) => row.n_observations.toLocaleString()))].join(', ');

  return <section id="key-findings" className="analysisPage labPage labReport regionalFindings"
    aria-labelledby="key-findings-title" tabIndex={-1}>
    <div><h2 id="key-findings-title">Key findings</h2><small>Based on the full simulated dataset.</small></div>
    <div className="analysisGrid">
      <AnalysisPanel title="Benchmark choice changes the picture">
        <p><strong>{switched.toLocaleString()} of {frontier.length.toLocaleString()}</strong> annual regional records change classification for at least one outcome.</p>
        <small>The same spending and outcomes can be classified differently when compared worldwide or with regions in the same income group.</small>
      </AnalysisPanel>
      <AnalysisPanel title="Readmissions are harder to explain">
        {bestFit ? <>
          <p>The full-sample model accounts for <strong>{percent(weakestFit.r_squared)}</strong> of the variation in {modelNames[weakestFit.outcome]?.split(' (')[0].toLowerCase() ?? weakestFit.outcome}, compared with <strong>{percent(bestFit.r_squared)}</strong> for {modelNames[bestFit.outcome]?.split(' (')[0].toLowerCase() ?? bestFit.outcome}.</p>
          <small>Most of the differences in readmissions remain unexplained by this model. These results do not show what caused them.</small>
        </> : <p>No full-sample models were exported.</p>}
      </AnalysisPanel>
    </div>
    <details className="panel analysisPanel regionalMethodology">
      <summary>Understanding the analysis</summary>
      <p><strong>Research objective:</strong> Compare workforce and care strain across regions and years, and examine how spending and care outcomes compare under different benchmarks.</p>
      <p><strong>Coverage:</strong> {regions.length} regions across {countries} countries and {annual.length.toLocaleString()} annual records{years.length ? ` from ${Math.min(...years)} to ${Math.max(...years)}` : ''}. These records are simulated and cannot support judgments about actual healthcare systems.</p>
      <div className="analysisGrid">
      <AnalysisPanel title="What goes into the strain score?">
        <p>The score combines four factors with equal weights. Each factor is first measured relative to regions in the same income group and year. The combined score is rescaled to 0–100 across the exported data. Higher scores mean higher relative strain, and rank 1 means highest strain.</p>
        <dl className="labDefinitions">
          <div><dt>Burnout</dt><dd>Staff survey index from the previous year’s fourth quarter.</dd></div>
          <div><dt>Vacancies</dt><dd>Percentage of posts vacant in the same survey period.</dd></div>
          <div><dt>Readmissions</dt><dd>Annual average percentage readmitted within 30 days.</dd></div>
          <div><dt>Length of stay</dt><dd>Annual average days spent in hospital.</dd></div>
        </dl>
        <small>A factor of +1 is one standard deviation above the same-year peer mean. A negative factor is below that mean. The 0–100 score has no clinical cutoff.</small>
      </AnalysisPanel>
      <AnalysisPanel title="How much do the models explain?">
        {fullSample.length > 0 && <small>Published full-sample regression fits · {sampleSizes} model observations</small>}
        {fullSample.map((row) => <div className="labBarRow" key={row.outcome}>
          <span>{modelNames[row.outcome] ?? row.outcome}</span><meter min="0" max="1" value={row.r_squared}
            aria-label={modelNames[row.outcome] + ' explained variation'} /><strong>{percent(row.r_squared)}</strong>
        </div>)}
        <p>These figures measure fit within the data used for the regression. Associations in the models do not establish cause and effect.</p>
        <details><summary>Exact full-sample regression values</summary>
          <ul>{fullSample.map((row) => <li key={row.outcome}>
            {modelNames[row.outcome] ?? row.outcome} · R² {row.r_squared} · adjusted R² {row.adj_r_squared}
          </li>)}</ul>
          <small>The regression export also contains results by income group, healthcare model and period.</small>
        </details>
      </AnalysisPanel>
    </div>
      <p><strong>Validation:</strong> The project README reports manual checks against source records, validation across all 1,272 region-years, and identical outputs across three pipeline runs. These checks address calculation and reproducibility. The dashboard exports do not contain held-out model accuracy, residual diagnostics, or coefficient estimates.</p>
      <details><summary>Source exports</summary><ul>{Object.values(files).map((file) => <li key={file}>{file}</li>)}</ul></details>
    </details>
  </section>;
}
