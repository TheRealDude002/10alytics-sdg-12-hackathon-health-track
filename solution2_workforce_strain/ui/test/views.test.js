import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { files, readExport } from '../src/data.js';
import { inventoryViews, readInventory } from '../src/features/inventory/data.js';

const inventoryFiles = {
  alerts: 'feature1_tiered_expiry_alerts.csv',
  fefo: 'feature4_fefo_ranking.csv',
  waste: 'feature6_waste_value_by_batch.csv',
  rollup: 'feature6_waste_value_rollup.csv',
  history: 'demand_daily.csv',
  forecast: 'feature2_forward_forecast_30d.csv',
  reorder: 'feature3_reorder_recommendations.csv',
  excess: 'feature5_overstock_detection.csv',
  transfers: 'feature7_transfer_suggestions_current.csv',
};

test('render rankings, region detail and spending from official exports', async () => {
  const data = Object.fromEntries(
    Object.entries(files).map(([kind, file]) => [
      kind,
      readExport(
        kind,
        readFileSync(
          new URL('../public/data/' + file, import.meta.url),
          'utf8',
        ),
      ),
    ]),
  );
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { preserveSymlinks: true },
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
  });
  try {
    const load = async (name) =>
      (await server.ssrLoadModule('/src/' + name + '.jsx')).default;
    const rankings = renderToStaticMarkup(
      createElement(await load('Rankings'), { data }),
    );
    assert.match(rankings, /91\.15/);
    assert.match(rankings, /China Region 04/);
    assert.match(rankings, /regional-deep-dive\?region=176&amp;year=2024/);
    assert.match(rankings, /id="key-findings"/);
    assert.match(rankings, /<details class="panel analysisPanel regionalMethodology"><summary>Understanding the analysis<\/summary>/);
    assert.match(rankings, /53\.4%/);
    assert.match(rankings, /0\.533129/);
    const lowest = data.regions.find(
      (row) => row.region_rank_1_is_worst === 212,
    );
    const profile = renderToStaticMarkup(
      createElement(await load('Details'), {
        region: lowest,
        annual: data.annual,
      }),
    );
    assert.ok(profile.includes(lowest.system_name));
    assert.match(profile, /2024 score factors/);
    const spending = renderToStaticMarkup(
      createElement(await load('Spending'), { rows: data.frontier }),
    );
    assert.match(spending, /Income peers/);
    assert.equal((spending.match(/<circle/g) || []).length, 212);
    const compare = renderToStaticMarkup(
      createElement(await load('features/analysis/ComparativeExplorer'), { data }),
    );
    assert.match(compare, /dashed ring 0 σ/);
    assert.match(compare, /89\.52/);
    assert.match(compare, /Annual rank/);
    const deepDive = renderToStaticMarkup(
      createElement(await load('features/analysis/RegionalDeepDive'), {
        data, regionId: '176', requestedYear: 2023,
      }),
    );
    assert.match(deepDive, /China Region 04/);
    assert.match(deepDive, /2023 annual score 100/);
    assert.match(deepDive, /2023 peer mean/);
    assert.match(deepDive, /Previous Q4 survey|previous Q4 survey/);
    const anatomy = renderToStaticMarkup(
      createElement(await load('features/analysis/FragilityAnatomy'), { data }),
    );
    assert.match(anatomy, /of 212 regions are above their own income-group average/);
    assert.match(anatomy, /strongest measured association/);
    const benchmarks = renderToStaticMarkup(
      createElement(await load('features/analysis/BenchmarkIntelligence'), { rows: data.frontier }),
    );
    assert.match(benchmarks, /published income-group medians/);
    assert.equal((benchmarks.match(/Exact comparison/g) || []).length, 4);
    const inventory = Object.fromEntries(Object.values(inventoryViews).flat().map((kind) => {
      const file = new URL('../public/data/inventory/' + inventoryFiles[kind], import.meta.url);
      return [kind, readInventory(kind, readFileSync(file, 'utf8'))];
    }));
    assert.equal(inventory.alerts.filter((row) => row.alert_tier !== 'Normal').length, 10);
    assert.equal(inventory.waste.filter((row) => row.waste_class.startsWith('realized')).length, 134);
    assert.ok(inventory.fefo.some((row) => row.fefo_rank === 1));
    const cityAmoxicillin = (row) => row.location_id === 'LOC01' && row.medicine_id === 'MED001';
    assert.equal(inventory.forecast.filter(cityAmoxicillin).length, 30);
    assert.equal(inventory.forecast.find(cityAmoxicillin).forecast_quantity_dispensed, 213.97);
    assert.equal(inventory.reorder.find(cityAmoxicillin).recommended_order_qty_rounded_to_pack, 1300);
    assert.ok(inventory.excess.some((row) => row.overstocked === 'True' && row.excess_units > 0));
    assert.equal(inventory.transfers[0].suggested_transfer_units, 3177);
    const overview = renderToStaticMarkup(createElement(await load('features/inventory/Overview'), { data: inventory }));
    assert.match(overview, /196,902\.05/);
    assert.match(overview, /Full dispensing order/);
    const planning = renderToStaticMarkup(createElement(await load('features/inventory/Planning'), { data: inventory }));
    assert.match(planning, /1,300 units/);
    assert.match(planning, /Solid charcoal: dispensed/);
    const redistribution = renderToStaticMarkup(createElement(await load('features/inventory/Redistribution'), { rows: inventory.transfers }));
    assert.match(redistribution, /3,177 units/);
    assert.match(redistribution, /Riverside District Hospital/);
  } finally {
    await server.close();
  }
});
