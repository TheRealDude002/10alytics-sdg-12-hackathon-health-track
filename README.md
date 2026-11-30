# SDG 12 Health Track — Code Repository

This repo contains the runnable source code, input data, and final outputs for both solutions, plus a single showcase UI covering both.

## solution2_workforce_strain/
Analyzes the official hackathon dataset (`data/`: 5 CSVs, 212 simulated health-system regions, 32 countries, 2018-2024) to identify workforce-strain-driven resource waste.

- `src/pipeline.py` — main analysis pipeline (joins, derived metrics, OLS regression, fragility scoring)
- `src/config.py` — constants (file paths, pandemic phase date ranges, formula weights)
- `src/suite.py` — validation suite (full-dataset checks, not spot-samples)
- `src/figures.py`, `src/report_data.py` — chart and report data generation
- `src/run_analysis.py` — entry point; run this to execute the full pipeline end to end
- `src/requirements.txt` — Python dependencies
- `outputs/` — the 17 result CSVs

**Validation:** independently confirmed — golden-record hand-checks against raw data, a full-dataset validation suite (all 1,272 region-years), and byte-identical output across 3 independent pipeline runs.

## solution1_pharma_inventory/
A synthetic, clearly-labeled hospital pharmacy inventory dataset with 7 built features (expiry alerts, demand forecasting, reorder recommendations, FEFO ranking, overstock detection, waste-value rollup, cross-location transfer suggestions).

- `src/generate_pharmacy_inventory.py`, `src/validate_pharmacy_inventory.py` — dataset generation and validation
- `src/pharma_lib.py` — core feature logic (all 7 features)
- `src/forecast_sarima.py`, `src/forecast_ets.py`, `src/forecast_mixed.py` — Feature 2 forecasting methods; `forecast_mixed.py` is the production dispatcher (category-level rule: SARIMA default, ETS for Antibiotics, with a pre-registered "near-peak" guard — see module docstring for the guard's derivation and known limits)
- `src/run_pipeline.py` — entry point; run this to execute the full feature pipeline
- `src/profile_dataset.py`, `src/build_xlsx.py`, `src/report_data.py` — supporting/reporting utilities
- `data/` — the synthetic dataset (CSV) + its validation report
- `outputs/` — all 7 feature-output CSVs + combined workbook

**Important:** this dataset is synthetic, generated for demonstration purposes. It does not represent any real hospital, pharmacy, or patient data.

**Validation:** stock arithmetic, expired-batch waste values, seasonality, and cross-location transfer logic independently verified against known, deliberately-built test cases (5/5 matched). Forecasting method separately re-verified against raw data at each iteration (method swap, then guard), including a 24-window historical sweep — see `src/forecast_mixed.py` for the honest performance caveats (the rule is regime-dependent, not uniformly better).

## ui/
A single-page React showcase presenting the whole system as one continuous loop: a rotating 3D globe where workforce strain shows up (the 32 countries with data are lit), the region panels with the four strain factors, and the medicine supply planning that answers it. Vite + React + three.js, no backend; all figures are pre-processed at build time from each solution's `outputs/` CSVs into `ui/src/data/app-data.json` (see `ui/scripts/build_ui_data.py`).

```bash
cd ui
npm install
npm run dev      # or: npm run build && npm run preview
```

See `ui/README.md` for the full data provenance per screen, the known gaps (stated plainly), and the 60fps notes and test hooks.

## How the two solutions connect
Solution 2 identifies which regions show the strongest signs of system-level resource strain. Solution 1 is the operational tool that would be deployed in exactly those regions to reduce medicine/supply waste specifically. This is a narrative link, not a data link — the two solutions use entirely separate datasets and share no joins, keys, or pipeline code.
