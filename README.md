# SDG 12 Health Track — Code Repository

This repo contains the runnable source code, input data, and final outputs for both solutions. For figures, validation artifacts, and presentation-ready material, see the companion assets repository (linked in the final submission).

## solution2_workforce_strain/
Analyzes the official hackathon dataset (`data/`: 5 CSVs, 212 simulated health-system regions, 32 countries, 2018-2024) to identify workforce-strain-driven resource waste.

- `src/pipeline.py` — main analysis pipeline (joins, derived metrics, OLS regression, fragility scoring)
- `src/config.py` — constants (file paths, pandemic phase date ranges, formula weights)
- `src/suite.py` — validation suite (full-dataset checks, not spot-samples)
- `src/figures.py`, `src/report_data.py` — chart and report generation
- `src/run_analysis.py` — entry point; run this to execute the full pipeline end to end
- `src/requirements.txt` — Python dependencies
- `outputs/` — the 17 result CSVs, final report (PDF/DOCX)

**Validation:** independently confirmed — golden-record hand-checks against raw data, a full-dataset validation suite (all 1,272 region-years), and byte-identical output across 3 independent pipeline runs.

## solution1_pharma_inventory/
A synthetic, clearly-labeled hospital pharmacy inventory dataset with 7 built features (expiry alerts, demand forecasting, reorder recommendations, FEFO ranking, overstock detection, waste-value rollup, cross-location transfer suggestions).

- `src/generate_pharmacy_inventory.py`, `src/validate_pharmacy_inventory.py` — dataset generation and validation
- `src/pharma_lib.py` — core feature logic (all 7 features)
- `src/run_pipeline.py` — entry point; run this to execute the full feature pipeline
- `src/profile_dataset.py`, `src/build_xlsx.py`, `src/report_data.py`, `src/patch_report_footers.py` — supporting/reporting utilities
- `data/` — the synthetic dataset (CSV) + its validation report
- `outputs/` — all 7 feature-output CSVs, combined workbook, final report (PDF/DOCX)

**Important:** this dataset is synthetic, generated for demonstration purposes. It does not represent any real hospital, pharmacy, or patient data.

**Validation:** stock arithmetic, expired-batch waste values, seasonality, and cross-location transfer logic independently verified against known, deliberately-built test cases (5/5 matched).

## ui/ (both solutions)
Placeholder — React dashboards planned, not yet built.

## How the two solutions connect
Solution 2 identifies which regions show the strongest signs of system-level resource strain. Solution 1 is the operational tool that would be deployed in exactly those regions to reduce medicine/supply waste specifically. This is a narrative link, not a data link — the two solutions use entirely separate datasets and share no joins, keys, or pipeline code.
