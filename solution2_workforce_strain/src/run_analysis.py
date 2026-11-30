#!/usr/bin/env python3
"""Entry point for the Solution 2 analysis (GitHub-ready package).

Runs the complete pipeline end to end on any dataset with the same 5-file
column structure (see README.md for the exact columns expected):

    1. core pipeline (s2analysis.pipeline.run_pipeline)
       - load + validate the 5 CSVs (row counts, nulls, join cardinality)
       - structural joins (country joined DIRECTLY on country_id, never via health_system)
       - single-source-of-truth annual averages
       - forward-lagged + same-year workforce joins
       - derived metrics (Excess Bed-Days, Preventable Readmission Gap with
         peer-cell fallback, Clinical Staffing Ratio)
       - Fragility & Waste Risk Score (global 0-100 rescale + income-group
         percentile ranks / deciles)
       - Spending Efficiency Frontier (global-median AND income-median quadrants)
       - locked OLS (full sample, segment re-runs, phase comparison)
       - golden-record manual-trace self-check (aborts on any mismatch)
       - validation suite Sections 1-5 (fail-loud) + 19 CSV exports + summary JSON
    2. figures (s2analysis.figures) - 3 PNG charts from the exported CSVs
    3. report data (s2analysis.report_data) - report_data.json for the docx builder

Usage:
    python run_analysis.py --input-dir ./data --output-dir ./output [options]

The pipeline is deterministic: fixed seed, sorted outputs, no timestamps.
Run it twice and every output file is byte-identical (see tools/determinism_check.sh).
"""
import argparse
import os
import sys

from s2analysis.figures import render_figures
from s2analysis.pipeline import run_pipeline
from s2analysis.report_data import build_report_data


def main(argv=None):
    p = argparse.ArgumentParser(
        description="Solution 2 - Workforce Strain & Avoidable Resource Waste analysis")
    p.add_argument("--input-dir", default="./data",
                   help="directory holding the 5 input CSVs (default: ./data)")
    p.add_argument("--output-dir", default="./output",
                   help="directory for all outputs (default: ./output)")
    p.add_argument("--label", default="run",
                   help="run label; printed to the console (stderr) only, never written "
                        "into any output file, so outputs stay byte-identical across runs")
    p.add_argument("--skip-figures", action="store_true",
                   help="skip the 3 chart PNGs")
    p.add_argument("--skip-report-data", action="store_true",
                   help="skip report_data.json consolidation")
    args = p.parse_args(argv)

    input_dir = os.path.abspath(args.input_dir)
    output_dir = os.path.abspath(args.output_dir)
    if not os.path.isdir(input_dir):
        sys.exit(f"input directory not found: {input_dir} (put the 5 CSVs there, "
                 f"or pass --input-dir)")

    run_pipeline(input_dir, output_dir, label=args.label)

    if not args.skip_figures:
        print("\n--- figures ---")
        render_figures(os.path.join(output_dir, "tables"),
                       os.path.join(output_dir, "charts"))
    if not args.skip_report_data:
        print("\n--- report data ---")
        build_report_data(input_dir, output_dir)

    print("\nAll outputs are in:", output_dir)


if __name__ == "__main__":
    main()
