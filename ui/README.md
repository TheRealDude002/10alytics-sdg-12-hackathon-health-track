# ui - one continuous system for finding and reducing health-system waste

A single-page React showcase that presents the whole system as one continuous
loop: a rotating globe that shows where workforce strain shows up, and the
medicine supply planning that answers it. Built for a 2-minute live demo and
a recorded video. No backend; all data is static and pre-processed at build
time.

## Run it

```bash
cd ui
npm install
npm run dev        # local dev server
npm run build      # production bundle in dist/
npm run preview    # serve the built bundle
```

Everything is local: fonts are bundled, the world map is vendored, and the
data JSON is generated from the repo's own CSV outputs. No network calls.

## Where every number comes from

All figures are read straight from the repo's result files. Nothing is
recomputed, rescored, or forecast in the UI. `scripts/build_ui_data.py`
(aliased as `npm run data`) pre-processes the CSVs into
`src/data/app-data.json`; re-run it whenever the source CSVs change. It fails
loudly if any of its checks do not hold (all 32 countries resolve in the world
map, all 212 regions match a country, all 81 pharmacy combos join cleanly).

| Screen | Source file | What is used |
| --- | --- | --- |
| Lit countries on the globe | `solution2_workforce_strain/data/country.csv` | the 32 countries (names, ISO codes, WHO regions, income groups). Only these are lit and clickable; every other country renders dimmed and non-interactive |
| Globe geometry | `ui/src/assets/world-110m.json` (vendored Natural Earth 110m, from npm `world-atlas@2.0.2`) | country shapes for the whole world; camera-focus centroids and hover hit-test polygons for the 32 lit countries are derived at pre-process time |
| Region list (per country) | `solution2_workforce_strain/outputs/06_fragility_ranking_full_1272.csv` | most recent year per region code (2024 for all 212 regions): region names, codes, strain (fragility) score |
| Region panel: four factors | same file | each factor's value and its own z-score columns (within income group and year); the worst-offending factor (furthest above its peer typical) is listed first, in the warm alert color |
| Region panel: peer typical | same file, aggregated | the median raw value within the same income group and year, computed across all 1,272 rows at pre-process time (a display aggregate, not a rescore) |
| Region panel: what the scoring explains | `solution2_workforce_strain/outputs/16_ols_all_runs_summary.csv` | full-sample R-squared values: length of stay 0.515, ED 4-hour wait 0.534, 30-day readmission 0.063 (read directly, stated plainly) |
| Medicine picker and card: stock, forecast daily demand, reorder point, recommended order, safety stock, lead time | `solution1_pharma_inventory/outputs/feature3_reorder_recommendations.csv` | all fields per location-medicine combo, including the rounded-to-pack order quantity |
| Medicine card: predicted vs actual | `solution1_pharma_inventory/outputs/feature2_forecast_evaluation_by_combo.csv` | `forecast_units_test_window` and `actual_units_test_window` for the combo (30-day held-out window), plus the MAPE as the average daily miss |

Known gaps, stated plainly:

- The SARIMA / ETS method label asked for in the brief could not be sourced
  from the shipped outputs. The shipped `feature2_*` and `feature3_*` CSVs
  were produced by the weekday-profile seasonal-naive method (see
  `run_pipeline.py` and the report's method section). The SARIMA, ETS and
  mixed-rule scripts exist in `src/` but their per-combo output files are not
  in `outputs/`, so the card labels the method that actually produced the
  numbers and explains the rest on expand.
- No daily forecast chart is shown. Only the held-out window totals are
  verified and available, so the card states the totals as plain numbers.
- The two halves are a narrative connection, not a data link: the datasets do
  not join, and no region is ever linked to a pharmacy location. The medicine
  planning view always starts from the location picker.

## The globe and 60fps

The globe is a real three.js 3D Earth: one ocean sphere plus two merged land
meshes (dim world + 32 lit countries), so the whole scene renders in a
handful of draw calls. After subdivision for spherical correctness the world
is about 26,000 triangles, and the render loop does no per-frame allocation.

Press **F** at any time to show the live fps badge (bottom right). The badge
reads the app's own requestAnimationFrame loop.

Measured in this build (1440x860 viewport):

- Scene cost: ~0.16 ms of JavaScript-side render work per frame; the scene is
  3 draw calls and ~26k triangles, far under a 16.6 ms frame budget on any
  real GPU, including ordinary integrated laptop graphics.
- This particular build environment has no GPU: headless Chrome falls back
  to SwiftShader software rendering, where the loop measures about 20 fps.
  With the GL draw disabled in the same environment the identical loop runs
  at exactly 60 fps, which isolates the cost entirely to the software GL
  present, not the scene. So the 60 fps claim for ordinary laptops rests on
  the scene budget above rather than a measurement on real hardware from
  this container. Press F during the demo to check it live.
- If a machine cannot keep up, an adaptive quality step lowers the renderer
  pixel ratio (never below 1) after sustained frame times above ~17.5 ms.

Geometry correctness was verified with a pixel ground-truth harness: a
frozen-globe screenshot is sampled on a grid, each screen point is mapped
back to lat/lon, classified against the world map (lit / dim / ocean), and
compared with the actual pixel hue. Land interiors verify at 97% (the
remainder are 110m-resolution coastline and classifier artifacts), oceans at
97%. See `scripts/diag-*.mjs` for the triangulation, winding and
point-in-polygon checks used along the way.

## Test hooks (safe to ship, read-only)

- `#freeze` in the URL (e.g. `http://localhost:5173/#freeze`) holds the
  initial globe orientation so screenshots can be compared between builds.
- `window.__globe.latLonAt(x, y)` maps a screen point to lat/lon on the globe.
- `window.__globe.perf()` returns running render and frame timings.
- `window.__globe.freeze()` / `unfreeze()` pause and resume auto-rotation.

## Structure

```
ui/
  index.html            entry page
  package.json          react, three, earcut, topojson-client, fonts
  vite.config.js
  scripts/
    build_ui_data.py    CSV -> src/data/app-data.json (re-run with npm run data)
    diag-*.mjs          geometry diagnostics used during verification
  src/
    main.jsx            bootstrap (fonts, styles)
    App.jsx             the view state machine and the persistent header
    styles.css          the whole design system
    data/app-data.json  pre-processed from the repo's CSVs (generated)
    assets/world-110m.json   vendored Natural Earth 110m TopoJSON
    globe/
      world.js          TopoJSON decode, triangulation, subdivision, hit tests
      Globe.jsx         the three.js scene, camera flights, drag, hover, fps
    lib/regionText.js   number formatting and the plain-language sentences
    components/
      SearchBar.jsx     fuzzy country / region-code search
      RegionList.jsx    a country's regions, most recent year
      RegionPanel.jsx   the four-factor panel + the fixed transition button
      InventoryView.jsx guided picker and the medicine card
```

The region panel's transition button ("See the tool that gets deployed to fix
this") keeps the same position and the same words for every region, and the
medicine planning view is reachable only through it, plus a persistent
"Back to the globe" link so the whole loop can be repeated fluidly.
