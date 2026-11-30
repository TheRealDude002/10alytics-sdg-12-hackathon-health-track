export const spendField = 'health_spend_per_capita_usd_annual_avg';
export const benchmarkFields = [
  { label: 'Spending per person', field: spendField, incomeField: 'spend_income_median', unit: 'USD' },
  { label: '30-day readmissions', field: 'readmission_30d_pct_annual_avg', incomeField: 'readm_income_median', unit: '%', lowerIsBetter: true },
  { label: 'Excess deaths', field: 'excess_mortality_per_100k_annual_avg', incomeField: 'exmort_income_median', unit: 'per 100,000', lowerIsBetter: true },
  { label: 'Emergency care within 4 hours', field: 'ed_4hr_pct_annual_avg', incomeField: 'ed4hr_income_median', unit: '%', lowerIsBetter: false },
];

export const classificationColors = {
  'Lean / Resilient': '#53637b',
  'High-Spend Resilient': '#906514',
  'Low-Spend Strained': '#ff641f',
  'High-Spend High-Waste': '#292524',
};

export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

export function outcomeRank(rows, metric, value) {
  return 1 + rows.filter((row) => metric.lowerIsBetter ?
    row[metric.field] < value : row[metric.field] > value).length;
}
