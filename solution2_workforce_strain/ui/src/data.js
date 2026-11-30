export const files = {
  regions: '07_fragility_region_summary_212.csv',
  annual: '06_fragility_ranking_full_1272.csv',
  frontier: '11_frontier_dual_benchmark_1272.csv',
  models: '16_ols_all_runs_summary.csv',
};
export const meanScore =
  'mean_fragility_waste_score_0_100_across_years_2019_2024_annual_avg_inputs';
export const score = 'fragility_waste_score_0_100_global_minmax_rescale';
export const factors = [
  ['Burnout', 'burnout_index_prior_year_q4_survey'],
  ['Vacancies', 'vacancy_rate_pct_prior_year_q4_survey'],
  ['Readmissions', 'readmission_30d_pct_annual_avg'],
  ['Length of stay', 'avg_length_of_stay_days_annual_avg'],
];
export const outcomes = {
  readmission_30d_pct: 'Readmissions (%)',
  excess_mortality_per_100k: 'Excess deaths per 100,000',
  ed_4hr_pct: 'Emergency care within 4 hours (%)',
};
export const zField = (field) => 'z_' + field + '_within_income_group_year';
export const quadrant = (row, outcome, peer) =>
  row['quadrant_' + outcome + '_annual_avg_' + peer + '_median'];
const numeric = {
  regions: ['region_rank_1_is_worst', meanScore],
  annual: [
    'year',
    'fragility_rank_within_year_1_is_worst',
    score,
    ...factors.flatMap(([, field]) => [field, zField(field)]),
  ],
  frontier: [
    'year',
    'health_spend_per_capita_usd_annual_avg',
    'spend_income_median',
    'readm_income_median',
    'exmort_income_median',
    'ed4hr_income_median',
    ...Object.keys(outcomes).map((key) => key + '_annual_avg'),
  ],
  models: ['r_squared', 'adj_r_squared', 'n_observations'],
};
const required = {
  regions: [
    'system_id',
    'system_name',
    'country_name',
    'who_region',
    'income_group',
    'healthcare_model',
  ],
  annual: ['system_id', 'country_name', 'system_name', 'income_group', 'decile_flag_top_worst', 'decile_flag_bottom_best'],
  frontier: [
    'system_id',
    'system_name',
    'country_name',
    'income_group',
    'any_axis_disagrees',
    'classification_disagrees_readmission',
    'classification_disagrees_excess_mortality',
    'classification_disagrees_ed_4hr',
    ...Object.keys(outcomes).flatMap((key) =>
      ['global', 'income'].map(
        (peer) => 'quadrant_' + key + '_annual_avg_' + peer + '_median',
      ),
    ),
  ],
  models: ['view', 'outcome'],
};
export function parseRows(text) {
  const rows = [];
  let row = [],
    value = '',
    quoted = false;
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && char === ',') {
      row.push(value);
      value = '';
    } else if (!quoted && char === '\n') {
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else value += char;
  }
  if (quoted) throw Error('Unclosed quoted CSV field');
  if (value || row.length) rows.push([...row, value]);
  return rows;
}
export function readExport(kind, text) {
  const [headers = [], ...records] = parseRows(text);
  const missing = [...required[kind], ...numeric[kind]].filter(
    (key) => !headers.includes(key),
  );
  if (missing.length || new Set(headers).size !== headers.length)
    throw Error('Invalid columns in ' + files[kind]);
  const seen = new Set();
  return records
    .filter((cells) => cells.length > 1 || cells[0])
    .map((cells, index) => {
      if (cells.length !== headers.length)
        throw Error('Invalid CSV row ' + (index + 2));
      const row = Object.fromEntries(
        headers.map((key, i) => [key, cells[i].trim()]),
      );
      for (const field of numeric[kind]) {
        if (!row[field] || !Number.isFinite(Number(row[field])))
          throw Error('Invalid ' + field + ' in ' + files[kind]);
        row[field] = Number(row[field]);
      }
      const id =
        kind === 'models' ? [row.view, row.outcome] : [row.system_id, row.year];
      const key = JSON.stringify(id);
      if (!id[0] || seen.has(key))
        throw Error('Duplicate or missing record key in ' + files[kind]);
      seen.add(key);
      return row;
    });
}
export async function loadDashboard() {
  const entries = await Promise.all(
    Object.entries(files).map(async ([kind, file]) => {
      const response = await fetch(import.meta.env.BASE_URL + 'data/' + file);
      if (!response.ok) throw Error('Could not load ' + file);
      return [kind, readExport(kind, await response.text())];
    }),
  );
  return Object.fromEntries(entries);
}
