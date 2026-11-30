#!/usr/bin/env python3
"""Collect every number the docx report needs into one JSON (single source of
truth = self_checks.json + the pipeline CSVs; no hand transcription)."""
import json
import os
from pathlib import Path

import pandas as pd

SRC = Path(os.environ.get("PHARMA_OUT_DIR", "/home/z/my-project/download/pharmacy_intelligence"))
C = json.load(open(SRC / "self_checks.json"))
out = {"dataset": C["dataset"], "sha256_before": C["sha256_before"],
       "dataset_unmodified": C["dataset_unmodified"]}

out["confidence"] = C["confidence"]
out["f1"] = dict(counts=C["f1_counts"], critical_note=C["f1_critical_empty_note"],
                 selfcheck=C["f1_selfcheck"], boundaries=C["f1_boundaries"])

ev = pd.read_csv(SRC / "feature2_forecast_evaluation_by_combo.csv")
cat = pd.read_csv(SRC / "feature2_forecast_evaluation_by_category.csv")
out["f2"] = dict(
    method=C["f2_method"], threshold=C["f2"]["threshold_days"],
    test_window=C["f2"]["test_window"], forward_window=C["f2"]["forward_window"],
    train_cutoff=C["f2"]["train_cutoff"], n_forecasted=C["f2"]["n_forecasted"],
    n_combos_total=C["f2"]["n_combos_total"], n_excluded=C["f2"]["n_excluded"],
    zero_days=C["f2"]["zero_actual_days_total"],
    mape_convention=C["f2"]["mape_convention"],
    categories=[
        {**row, "baseline_pooled_MAPE_pct": round(
            (ev[ev["therapeutic_category"] == row["therapeutic_category"]]["baseline_flat28_MAPE_pct"]
             / 100 * (ev[ev["therapeutic_category"] == row["therapeutic_category"]]["test_days"]
                      - ev[ev["therapeutic_category"] == row["therapeutic_category"]]["zero_actual_days_excluded_from_mape"])).sum()
            / (ev[ev["therapeutic_category"] == row["therapeutic_category"]]["test_days"]
               - ev[ev["therapeutic_category"] == row["therapeutic_category"]]["zero_actual_days_excluded_from_mape"]).sum()
            * 100, 1) if row["therapeutic_category"] != "ALL CATEGORIES" else round(
            (ev["baseline_flat28_MAPE_pct"] / 100 * (ev["test_days"] - ev["zero_actual_days_excluded_from_mape"])).sum()
            / (ev["test_days"] - ev["zero_actual_days_excluded_from_mape"]).sum() * 100, 1)}
        for row in C["f2"]["categories"]],
    worst_combos=ev.nlargest(4, "MAPE_pct")[
        ["location_id", "medicine_id", "medicine_name", "therapeutic_category",
         "MAE_units", "MAPE_pct", "baseline_flat28_MAPE_pct",
         "actual_units_test_window", "forecast_units_test_window",
         "zero_actual_days_excluded_from_mape",
         "stockout_in_28d_before_train_cutoff"]].to_dict("records"),
    best_combos=ev.nsmallest(3, "MAPE_pct")[
        ["location_id", "medicine_id", "medicine_name", "MAPE_pct", "MAE_units"]].to_dict("records"),
    n_stockout_flagged=int(ev["stockout_in_28d_before_train_cutoff"].sum()))

f3 = pd.read_csv(SRC / "feature3_reorder_recommendations.csv")
out["f3"] = dict(rule=C["f3"]["rule"], formula=C["f3"]["formula"],
                 incoming_note=C["f3"]["incoming_note"], n=len(f3),
                 n_positive=int((f3["recommended_order_qty_units"] > 0).sum()),
                 n_high_mape=int((f3["forecast_heldout_MAPE_pct"] > 40).sum()),
                 pack_rounding=C["f3"]["pack_rounding"],
                 top=f3.nlargest(5, "recommended_order_qty_units")[
                     ["location_id", "medicine_id", "medicine_name", "current_stock_units",
                      "lead_time_days", "forecast_daily_demand_units",
                      "forecast_heldout_MAPE_pct", "safety_stock_units",
                      "reorder_point_units", "recommended_order_qty_units",
                      "data_confidence"]].to_dict("records"))

out["f4"] = C["f4"]
out["f5"] = dict(**{k: v for k, v in C["f5"].items() if k != "excluded"})
f5 = pd.read_csv(SRC / "feature5_overstock_detection.csv")
out["f5"]["flagged"] = f5[f5["overstocked"]][
    ["location_id", "medicine_id", "medicine_name", "current_stock_units",
     "next_expiry_wave_date", "window_days_to_next_expiry_wave",
     "demand_expected_through_window_units", "excess_units",
     "forecast_heldout_MAPE_pct", "data_confidence"]].to_dict("records")
out["f5"]["excluded"] = C["f5"]["excluded"]

out["f6"] = dict(**C["f6"], selfcheck=C["f6_selfcheck"],
                 method_note="per-batch value = round(quantity x unit_cost, 2), "
                             "the dataset's own convention; unrounded total is $196,902.08, "
                             "a 1-cent difference from rounding each batch to cents")
f7c = pd.read_csv(SRC / "feature7_transfer_suggestions_current.csv")
out["f7_current"] = f7c[["medicine_id", "medicine_name", "from_location_id", "to_location_id",
                         "trigger", "donor_stock_units", "donor_days_of_stock_forecast",
                         "receiver_stock_units", "receiver_days_of_stock_forecast",
                         "receiver_shortfall_units", "suggested_transfer_units",
                         "use_by_date"]].to_dict("records")
val = pd.read_csv(SRC / "feature7_validation_known_cases.csv")
out["f7_validation"] = dict(C["f7_validation"],
                            receiver_rule=C["f7_receiver_rule"],
                            cases=val[["case", "medicine_id", "case_date", "known_donor",
                                       "known_receiver", "known_pair_found",
                                       "donor_on_hand", "donor_days_of_stock_prior14",
                                       "receiver_on_hand", "receiver_days_of_stock_prior14",
                                       "suggested_transfer_units",
                                       "report_criterion_3x_dos_holds",
                                       "trigger_that_fired"]].to_dict("records"))

def _clean(o):
    if isinstance(o, dict):
        return {k: _clean(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_clean(v) for v in o]
    if isinstance(o, float) and (pd.isna(o) or o in (float("inf"), float("-inf"))):
        return None
    return o


with open(SRC / "report_data.json", "w") as f:
    json.dump(_clean(out), f, indent=1, default=str)
print("report_data.json written;",
      f"sections: {list(out.keys())}")
