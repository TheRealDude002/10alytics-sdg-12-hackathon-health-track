import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { files, readExport } from '../src/data.js';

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
  } finally {
    await server.close();
  }
});
