import { factors, zField } from '../../data.js';

export const annualRank = 'fragility_rank_within_year_1_is_worst';
export const averageRank = 'region_rank_1_is_worst';
export const factorUnits = [' index points', '%', '%', ' days'];
export const factorNote = 'Factors are in standard deviations (σ) from their income group mean for the selected year. Zero is the peer mean. Staffing uses the previous Q4 survey; readmissions and length of stay use annual averages.';
export const seriesStyles = [
  { color: '#c94a11', pattern: '' },
  { color: '#262626', pattern: '7 3' },
  { color: '#906514', pattern: '2 3' },
  { color: '#53637b', pattern: '9 3 2 3' },
];

export function factorScale(rows) {
  return Math.ceil(Math.max(1, ...rows.flatMap((row) =>
    factors.map(([, field]) => Math.abs(row[zField(field)])),
  )));
}

export const formatValue = (value) => value == null ? '—' : value.toFixed(2);
export const signedValue = (value) =>
  value == null ? '—' : (value > 0 ? '+' : '') + formatValue(value);
export const profileHref = (id, year) =>
  '#regional-deep-dive?' + new URLSearchParams({ region: id, year });
