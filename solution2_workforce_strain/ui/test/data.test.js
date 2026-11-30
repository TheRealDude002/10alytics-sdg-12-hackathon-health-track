import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  files,
  readExport,
  meanScore,
  score,
  quadrant,
  parseRows,
  zField,
} from '../src/data.js';
const exports = Object.fromEntries(
  Object.entries(files).map(([kind, file]) => [
    kind,
    readExport(
      kind,
      readFileSync(new URL('../public/data/' + file, import.meta.url), 'utf8'),
    ),
  ]),
);
test('CSV quoting, missing headers and broken fields', () => {
  assert.deepEqual(parseRows('a,b\n1,"x,y"'), [
    ['a', 'b'],
    ['1', 'x,y'],
  ]);
  assert.throws(() => parseRows('a,"broken'));
  assert.throws(() => readExport('regions', 'wrong\n1'));
});
test('actual outputs connect by year and region', () => {
  const { regions, annual, frontier, models } = exports;
  assert.equal(regions.length, 212);
  assert.equal(annual.length, 1272);
  assert.equal(frontier.length, 1272);
  const sorted = regions.toSorted(
    (a, b) => a.region_rank_1_is_worst - b.region_rank_1_is_worst,
  );
  assert.equal(sorted[0].system_name, 'China Region 04');
  assert.equal(sorted[0][meanScore], 91.150855);
  assert.equal(sorted.at(-1).region_rank_1_is_worst, 212);
  assert.equal(sorted.at(-1).system_name, 'Egypt Region 03');
  assert.equal(sorted.at(-1)[meanScore], 9.369941);
  assert.deepEqual(models.filter(row => row.view === 'full sample').map(row => (row.r_squared * 100).toFixed(1)), ['6.3', '51.5', '53.4']);
  const row = annual.find(
    (item) => item.system_id === sorted[0].system_id && item.year === 2023,
  );
  assert.equal(row[score], 100);
  assert.equal(row[zField('burnout_index_prior_year_q4_survey')], 3.156496);
  assert.ok(
    frontier.some(
      (item) =>
        quadrant(item, 'readmission_30d_pct', 'global') !==
        quadrant(item, 'readmission_30d_pct', 'income'),
    ),
  );
  assert.equal(models.filter((item) => item.view === 'full sample').length, 3);
});
