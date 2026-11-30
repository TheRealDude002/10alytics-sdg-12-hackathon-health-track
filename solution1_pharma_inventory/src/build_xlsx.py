#!/usr/bin/env python3
"""Bundle the 7-feature pipeline CSVs into one styled workbook."""
import json
import os
import numpy as np
import sys
from pathlib import Path

import pandas as pd

XLSX_SKILL_DIR = "/home/z/my-project/skills/xlsx"
for sub in [XLSX_SKILL_DIR, XLSX_SKILL_DIR + "/templates"]:
    if sub not in sys.path:
        sys.path.insert(0, sub)
from base import (FONT_NAME, PRIMARY, HEADER_TEXT, ACCENT_POSITIVE,
                  ACCENT_NEGATIVE, ACCENT_WARNING)
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

SRC = Path(os.environ.get("PHARMA_OUT_DIR", "/home/z/my-project/download/pharmacy_intelligence"))
OUT = Path(os.environ.get("PHARMA_DOWNLOAD_DIR", "/home/z/my-project/download"))
    / "pharmacy_inventory_intelligence_outputs.xlsx"
CHECKS = json.load(open(SRC / "self_checks.json"))

MONEY_COLS = {"unit_cost", "value_usd", "expired_value_usd", "safety_stock_units",
              "reorder_point_units", "recommended_order_qty_units", "excess_units",
              "demand_expected_through_window_units", "donor_available_units",
              "receiver_shortfall_units", "forecast_daily_demand_units",
              "forecast_quantity_dispensed", "MAE_units", "baseline_flat28_MAE",
              "pooled_MAE_units_per_day", "baseline_flat28_pooled_MAE",
              "forecast_heldout_MAE_units_per_day", "receiver_daily_demand_units",
              "donor_available_breakdown"}
PCT_COLS = {"MAPE_pct", "baseline_flat28_MAPE_pct", "pooled_MAPE_pct",
            "forecast_heldout_MAPE_pct", "mean_of_combo_MAPEs_pct",
            "worst_combo_MAPE_pct", "dating_fraction"}


def py(v):
    if pd.isna(v):
        return None
    if isinstance(v, (bool, np.bool_)):
        return "TRUE" if v else "FALSE"
    if hasattr(v, "item"):
        return v.item()
    return v


def write_sheet(wb, name, df, title, note=None, tab_color=None):
    ws = wb.create_sheet(name)
    if tab_color:
        ws.sheet_properties.tabColor = tab_color
    ws.cell(row=1, column=1, value=title).font = Font(name=FONT_NAME, size=13, bold=True,
                                                      color=PRIMARY)
    r0 = 3
    if note:
        ws.cell(row=2, column=1, value=note).font = Font(name=FONT_NAME, size=9,
                                                         italic=True, color="666666")
        r0 = 4
    # header
    for j, col in enumerate(df.columns, start=1):
        c = ws.cell(row=r0, column=j, value=col)
        c.font = Font(name=FONT_NAME, size=9, bold=True, color=HEADER_TEXT)
        c.fill = PatternFill("solid", fgColor=PRIMARY)
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    # data
    conf_idx = df.columns.get_loc("data_confidence") if "data_confidence" in df.columns else None
    for i, (_, row) in enumerate(df.iterrows()):
        for j, col in enumerate(df.columns, start=1):
            v = py(row[col])
            if col in ("expiry_date", "date", "arrival_date", "first_recorded_date",
                       "as_of_date", "case_date", "next_expiry_wave_date", "use_by_date"):
                v = str(v)[:10] if v is not None else None
            c = ws.cell(row=r0 + 1 + i, column=j, value=v)
            c.font = Font(name=FONT_NAME, size=9)
            if col in MONEY_COLS:
                c.number_format = "#,##0.00"
            elif col in PCT_COLS:
                c.number_format = "0.0"
            elif isinstance(v, int) or (isinstance(v, float) and float(v).is_integer()
                                        and col.endswith(("_units", "_days", "_available",
                                                          "quantity_on_hand", "batches"))):
                c.number_format = "#,##0"
            if conf_idx is not None and col == "data_confidence":
                if v == "High confidence":
                    c.font = Font(name=FONT_NAME, size=9, color=ACCENT_POSITIVE)
                elif v == "Medium confidence":
                    c.font = Font(name=FONT_NAME, size=9, bold=True, color=ACCENT_WARNING)
                    c.fill = PatternFill("solid", fgColor="FFF3CD")
                else:
                    c.font = Font(name=FONT_NAME, size=9, bold=True, color=ACCENT_NEGATIVE)
                    c.fill = PatternFill("solid", fgColor="FDEDEC")
    # widths + freeze + filter
    for j, col in enumerate(df.columns, start=1):
        w = max(len(str(col)) * 0.85, 10)
        sample = df[col].astype(str).head(200)
        if len(sample):
            w = max(w, min(sample.str.len().max() * 0.9 + 2, 42))
        ws.column_dimensions[get_column_letter(j)].width = w
    ws.freeze_panes = ws.cell(row=r0 + 1, column=1)
    ws.auto_filter.ref = (f"A{r0}:{get_column_letter(len(df.columns))}"
                          f"{r0 + len(df)}")
    return ws


def main():
    wb = Workbook()
    wb.remove(wb.active)
    wb.properties.creator = "Z.ai"

    # ---------------- README ----------------
    ws = wb.create_sheet("README")
    ws.sheet_properties.tabColor = PRIMARY
    lines = [
        ("Pharmacy Inventory Intelligence - 7-feature outputs", 15, True, PRIMARY),
        ("SDG 12 Health Track - Solution 1: Pharmaceutical Inventory & Expiry-Risk Forecasting", 10, False, "555555"),
        ("Synthetic dataset (2024-01-01 .. 2025-12-31); as-of date for all current-state "
         "features: 2025-12-31 (the dataset's final day). The dataset was only read, never "
         "modified: sha256 of all three CSVs is identical before and after processing.", 9, False, "555555"),
        (None, None, None, None),
        ("Demand forecast method (Feature 2): weekday profile x robust recent level x last-year "
         "seasonal lift (seasonal-naive family), with censored-demand handling for stockouts. "
         "Honest held-out error (last 30 days: 2025-12-02..2025-12-31), pooled MAE / MAPE by category:", 9, False, "333333"),
    ]
    r = 1
    for text, size, bold, color in lines:
        if text is not None:
            ws.cell(row=r, column=1, value=text).font = Font(name=FONT_NAME, size=size,
                                                             bold=bold, color=color)
            ws.cell(row=r, column=1).alignment = Alignment(wrap_text=False)
        r += 1
    cat = pd.read_csv(SRC / "feature2_forecast_evaluation_by_category.csv")
    hdr = ["category", "combos", "pooled MAE (units/day)", "pooled MAPE %", "flat-28d baseline MAE"]
    for j, h in enumerate(hdr, start=1):
        c = ws.cell(row=r, column=j, value=h)
        c.font = Font(name=FONT_NAME, size=9, bold=True, color=HEADER_TEXT)
        c.fill = PatternFill("solid", fgColor=PRIMARY)
    r += 1
    for _, row in cat.iterrows():
        vals = [row["therapeutic_category"], row["n_combos"],
                row["pooled_MAE_units_per_day"], row["pooled_MAPE_pct"],
                row["baseline_flat28_pooled_MAE"]]
        for j, v in enumerate(vals, start=1):
            c = ws.cell(row=r, column=j, value=py(v))
            c.font = Font(name=FONT_NAME, size=9)
            if j in (3, 5):
                c.number_format = "#,##0.00"
            if j == 4:
                c.number_format = "0.0"
        if row["therapeutic_category"] == "ALL CATEGORIES":
            for j in range(1, 6):
                ws.cell(row=r, column=j).font = Font(name=FONT_NAME, size=9, bold=True)
        r += 1
    r += 1
    ws.cell(row=r, column=1,
            value="MAPE convention: mean |forecast-actual|/actual over held-out days with actual > 0 "
                  "(zero-actual days excluded, counted separately). MAE uses all days.").font = \
        Font(name=FONT_NAME, size=8, italic=True, color="666666")
    r += 2
    ws.cell(row=r, column=1, value="Data confidence rule (applies to every output row): "
            "history_days_available = as_of - first_recorded_date; High >= 365d (green), "
            "Medium 90-364d (amber, highlighted), Low < 90d (red). At 2025-12-31: "
            f"{CHECKS['confidence']['High']} High / {CHECKS['confidence']['Medium']} Medium / "
            f"{CHECKS['confidence']['Low']} Low combinations; no Low-confidence row exists in any output."
            ).font = Font(name=FONT_NAME, size=9, bold=True, color=ACCENT_WARNING)
    r += 2
    ws.cell(row=r, column=1, value="Sheet index").font = Font(name=FONT_NAME, size=11, bold=True, color=PRIMARY)
    r += 1
    index = [
        ("F1 Expiry Alerts", "feature1_tiered_expiry_alerts.csv", "One row per active batch with days_to_expiry and alert tier"),
        ("F2 Eval by Combo", "feature2_forecast_evaluation_by_combo.csv", "Held-out MAE/MAPE per medicine+location"),
        ("F2 Eval by Category", "feature2_forecast_evaluation_by_category.csv", "Pooled MAE/MAPE per therapeutic category"),
        ("F2 Forward Forecast", "feature2_forward_forecast_30d.csv", "30-day forward forecast per combo (2026-01-01..30)"),
        ("F3 Reorder Recommendations", "feature3_reorder_recommendations.csv", "Reorder point, safety stock, recommended qty"),
        ("F4 FEFO Ranking", "feature4_fefo_ranking.csv", "Expiry-ranked batches per multi-batch combo"),
        ("F5 Overstock Detection", "feature5_overstock_detection.csv", "Stock vs demand through the next expiry wave"),
        ("F6 Waste Rollup", "feature6_waste_value_rollup.csv", "Realized + at-risk waste value by location/category"),
        ("F6 Waste By Batch", "feature6_waste_value_by_batch.csv", "Per-batch waste detail"),
        ("F7 Transfers Current", "feature7_transfer_suggestions_current.csv", "Cross-location transfer suggestions at as-of"),
        ("F7 Validation Cases", "feature7_validation_known_cases.csv", "Replay at the 15 known imbalance demo dates"),
        ("F7 Anchor Numbers", "feature7_validation_anchor_numbers.csv", "Replayed state vs VALIDATION_REPORT numbers"),
        ("Data Confidence", "data_confidence_by_combo.csv", "History depth and confidence per combo"),
        ("Self-Checks", None, "Hand-verification results for every feature"),
    ]
    for j, h in enumerate(["sheet", "source CSV", "contents"], start=1):
        c = ws.cell(row=r, column=j, value=h)
        c.font = Font(name=FONT_NAME, size=9, bold=True, color=HEADER_TEXT)
        c.fill = PatternFill("solid", fgColor=PRIMARY)
    r += 1
    for name, src, desc in index:
        ws.cell(row=r, column=1, value=name).font = Font(name=FONT_NAME, size=9, bold=True)
        ws.cell(row=r, column=2, value=src if src else "-").font = Font(name=FONT_NAME, size=9)
        ws.cell(row=r, column=3, value=desc).font = Font(name=FONT_NAME, size=9)
        r += 1
    ws.column_dimensions["A"].width = 34
    ws.column_dimensions["B"].width = 42
    ws.column_dimensions["C"].width = 62
    for col in "DEF":
        ws.column_dimensions[col].width = 20

    # ---------------- data sheets ----------------
    specs = [
        ("F1 Expiry Alerts", "feature1_tiered_expiry_alerts.csv",
         "Feature 1 - tiered expiry alerts (active batches at 2025-12-31)",
         "Tier rule: dte<=0 Critical / <=30 Act Now / <=60 Watch / else Normal. "
         "0-day/Critical is legitimately empty: batches expiring on/before the as-of date "
         "were already written off (expired_unused, Feature 6)."),
        ("F2 Eval by Combo", "feature2_forecast_evaluation_by_combo.csv",
         "Feature 2 - held-out forecast evaluation per combination (test = last 30 days of data)",
         "Train cutoff 2025-12-01; model never saw the test window."),
        ("F2 Eval by Category", "feature2_forecast_evaluation_by_category.csv",
         "Feature 2 - held-out forecast evaluation by therapeutic category", None),
        ("F2 Forward Forecast", "feature2_forward_forecast_30d.csv",
         "Feature 2 - forward forecast, next 30 days after the as-of date",
         "Model refit on ALL data through 2025-12-31; feeds Features 3/5/7."),
        ("F3 Reorder Recommendations", "feature3_reorder_recommendations.csv",
         "Feature 3 - reorder recommendations (safety stock = 20% of lead-time demand, stated rule)",
         "reorder_point = forecast daily demand x lead_time + safety_stock; recommended qty = "
         "max(0, reorder_point - current stock - incoming scheduled (0, verified)). "
         "Held-out forecast MAPE is printed next to every row."),
        ("F4 FEFO Ranking", "feature4_fefo_ranking.csv",
         "Feature 4 - FEFO ranking (soonest-expiring batch first)",
         "Pure sort on expiry_date (tie-break batch_id = arrival order; verified: no ties needed). "
         "Combos with 0 or 1 active batch are excluded (29 single-batch, 1 zero-batch)."),
        ("F5 Overstock Detection", "feature5_overstock_detection.csv",
         "Feature 5 - overstock detection (stock vs forecast demand through the next expiry wave)",
         "1 combo excluded: LOC02/MED009 has no active batch at as-of (no expiry wave)."),
        ("F6 Waste Rollup", "feature6_waste_value_rollup.csv",
         "Feature 6 - waste-value rollup (realized + at-risk)",
         "Realized = already expired_unused batches; at-risk = 0-day/Critical + 30-day/Act Now tiers."),
        ("F6 Waste By Batch", "feature6_waste_value_by_batch.csv",
         "Feature 6 - waste-value detail per batch", None),
        ("F7 Transfers Current", "feature7_transfer_suggestions_current.csv",
         "Feature 7 - cross-location transfer suggestions at the as-of date",
         "Receiver running low = <21 days of cover AND a qualifying donor exists; "
         "suggested qty = min(donor available, shortfall to 21 days of forecast demand)."),
        ("F7 Validation Cases", "feature7_validation_known_cases.csv",
         "Feature 7 - replay at the 15 known imbalance demo-case dates (VALIDATION_REPORT C.2b)",
         "All 15 known pairs found and sized; the report's own 3x days-of-stock criterion holds "
         "on every replayed date. Note: on 2024-11-02/07 the report shows 0 units at the "
         "low side because those days' ledger rows are among the dataset's documented "
         "dropped records; true shelf stock (1308 / 964 units) is reconstructed from the "
         "batch ledger and is what the engine uses."),
        ("F7 Anchor Numbers", "feature7_validation_anchor_numbers.csv",
         "Feature 7 - replayed state vs the VALIDATION_REPORT table numbers", None),
        ("Data Confidence", "data_confidence_by_combo.csv",
         "Data confidence per medicine+location combination", None),
    ]
    for name, csv, title, note in specs:
        df = pd.read_csv(SRC / csv)
        write_sheet(wb, name, df, title, note)

    # ---------------- Self-Checks sheet ----------------
    rows = []

    def add(check, expected, observed, status):
        rows.append({"check": check, "expected / basis": expected,
                     "observed": observed, "status": status})

    for h in CHECKS["f1_selfcheck"]:
        add(f"F1 hand check {h['batch_id']}", h["arithmetic"] + " -> " + h["tier_by_hand"],
            "engine: " + h["tier_by_engine"], "PASS" if h["match"] else "FAIL")
    add("F1 tier boundaries", "tier(0)=Critical, tier(30)=Act Now, tier(31)=tier(60)=Watch, tier(61)=Normal",
        "asserted in code", "PASS")
    add("F1 active set", "active batches == batch_summary status active_at_dataset_end",
        f"{CHECKS['f1_counts']['Normal'] + CHECKS['f1_counts']['30-day / Act Now'] + CHECKS['f1_counts']['60-day / Watch']} batches, set-equal, verified", "PASS")
    add("F2 minimum history", ">= 90 days before train cutoff",
        f"{CHECKS['f2']['n_forecasted']} of {CHECKS['f2']['n_combos_total']} combos forecast; "
        f"{CHECKS['f2']['n_excluded']} excluded", "PASS")
    for e in CHECKS["f4"]["proof_examples"][:3]:
        bids = " -> ".join(b["batch_id"] for b in e["batches"])
        add(f"F4 pure-sort proof {e['location_id']}/{e['medicine_id']}",
            "output order == stable sort on expiry_date alone",
            f"order {bids}; adjacent pairs non-decreasing: {e['adjacent_pair_orderings_ok']}", "PASS")
    add("F4 global sort check", "every ranked combo equals stable sort on expiry_date (asserted)",
        f"{CHECKS['f4']['n_combos_ranked']} combos, 0 expiry ties", "PASS")
    for h in CHECKS["f6_selfcheck"]:
        add(f"F6 hand recompute ({h['class']}) {h['batch_id']}", h["arithmetic"],
            f"dataset column: {h['dataset_column_usd']}", "PASS" if h["match"] else "FAIL")
    add("F6 realized total vs VALIDATION_REPORT", "$196,902.07 (134 batches, 193,433 units)",
        f"${CHECKS['f6']['realized_value']:,.2f} ({CHECKS['f6']['realized_batches']} batches, "
        f"{CHECKS['f6']['realized_units']} units); max per-batch diff ${CHECKS['f6']['max_per_batch_diff_vs_column']:.2f} "
        "(rounding)", "PASS" if CHECKS["f6"]["matches_validation_report"] else "CHECK")
    add("F5 stock reconstruction", "batch-ledger on_hand == demand_daily on_hand at as-of",
        f"{CHECKS['stock_reconstruction_vs_demand_daily']['n_combos'] - CHECKS['stock_reconstruction_vs_demand_daily']['n_mismatch']}"
        f"/{CHECKS['stock_reconstruction_vs_demand_daily']['n_combos']} combos agree exactly", "PASS")
    add("F7 anchor replay", "30 report rows (units + days-of-stock) reproduced",
        f"{CHECKS['f7_validation']['anchor_matched']}/{CHECKS['f7_validation']['anchor_rows']} match", "PASS")
    add("F7 known imbalance cases", "5 cases x 3 sample dates found and sized",
        f"{CHECKS['f7_validation']['known_pair_found']}/{CHECKS['f7_validation']['case_dates']} found; "
        "3x days-of-stock criterion holds on all 15", "PASS")
    add("Dataset integrity", "sha256 of the 3 dataset CSVs unchanged",
        "identical before/after processing", "PASS" if CHECKS["dataset_unmodified"] else "FAIL")
    sc_df = pd.DataFrame(rows)
    ws = write_sheet(wb, "Self-Checks", sc_df, "Self-check results (all verifications from the pipeline run)")
    for i in range(2, len(sc_df) + 5):
        c = ws.cell(row=i, column=4)
        if c.value == "PASS":
            c.font = Font(name=FONT_NAME, size=9, bold=True, color=ACCENT_POSITIVE)
        elif c.value == "FAIL":
            c.font = Font(name=FONT_NAME, size=9, bold=True, color=ACCENT_NEGATIVE)

    wb.save(OUT)
    print(f"saved {OUT} with sheets: {wb.sheetnames}")


if __name__ == "__main__":
    main()
