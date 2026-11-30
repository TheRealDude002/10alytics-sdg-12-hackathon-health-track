# Health Atlas
From this directory, use Node 22.13+ and run npm install, npm test, and npm run dev. Run npm run build for a static deployment. The production site is generated in dist.

The landing page links to Pharmaceutical Inventory Intelligence and Healthcare Workforce Intelligence. Both use simulated data. The inventory dashboard is static and does not run Python in the browser or place orders or transfers.

## Data
The four approved exports are shipped in public/data. Replace the files with exports using the same names and columns to refresh the viewer. Region rankings use the multi-year average. Region detail shows annual scores and latest-year factors; staffing comes from the previous Q4 survey. The spending view reads precomputed global and income-peer labels directly. Global median lines require numeric thresholds from the analysis team.

The inventory CSVs in `public/data/inventory` are copies of the existing Solution 1 Python exports. `demand_daily.csv` is the source for observed dispensing. The app loads that larger file when Demand and Stock Planning opens. The original scripts, reports, data and exports are in `../../solution1_pharma_inventory`. Inventory history covers 2024–2025; recommendations use the 31 December 2025 snapshot and forecasts cover 1–30 January 2026.
## Checks
The tests cover CSV handling, expected source records, classifications, and rendered views against the official dataset. Data is synthetic.

## Country atlas
Geographic dots and country anchors are sampled from Natural Earth geography distributed by world-atlas (https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json). Markers represent countries. Their colors show the unweighted mean annual score of matching simulated regions. Globe and flat projections run offline. The timeline changes annual scores while the ranking table retains the exported six-year averages.
