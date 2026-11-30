#!/usr/bin/env python3
"""Profile the pharmacy inventory dataset (read-only) to confirm structure
before building the 7 features. Also record sha256 of the source CSVs so we
can prove at the end that the dataset was never modified."""
import hashlib
import json
import os
from pathlib import Path

import pandas as pd

DATA = Path(os.environ.get("PHARMA_DATA_DIR", "/home/z/my-project/work"))

FILES = ["inventory_daily.csv", "batch_summary.csv", "demand_daily.csv"]

out = {}

# --- integrity hashes -------------------------------------------------------
hashes = {}
for f in FILES:
    h = hashlib.sha256((DATA / f).read_bytes()).hexdigest()
    hashes[f] = h
out["sha256_before"] = hashes
print("sha256 BEFORE processing:")
for f, h in hashes.items():
    print(f"  {f}: {h}")

# --- inventory_daily --------------------------------------------------------
inv = pd.read_csv(DATA / "inventory_daily.csv", parse_dates=["date", "expiry_date", "first_recorded_date"])
out["inv_shape"] = list(inv.shape)
out["inv_columns"] = list(inv.columns)
out["inv_date_min"] = str(inv["date"].min().date())
out["inv_date_max"] = str(inv["date"].max().date())
out["inv_flag_counts"] = inv["record_flag"].value_counts().to_dict()
out["inv_locations"] = sorted(inv["location_id"].unique().tolist())
out["inv_medicines_n"] = int(inv["medicine_id"].nunique())
out["inv_categories"] = sorted(inv["therapeutic_category"].unique().tolist())
print("\ninventory_daily:", out["inv_shape"], out["inv_date_min"], "->", out["inv_date_max"])
print("flags:", out["inv_flag_counts"])

# lead_time_days constant per combo?
lt = inv.groupby(["location_id", "medicine_id"])["lead_time_days"].nunique()
out["lead_time_nonconstant_combos"] = int((lt > 1).sum())
print("combos with non-constant lead_time_days:", out["lead_time_nonconstant_combos"])

# unit_cost constant per batch?
uc = inv.groupby("batch_id")["unit_cost"].nunique()
out["unit_cost_nonconstant_batches"] = int((uc > 1).sum())
print("batches with non-constant unit_cost:", out["unit_cost_nonconstant_batches"])

# --- batch_summary ----------------------------------------------------------
bs = pd.read_csv(DATA / "batch_summary.csv",
                 parse_dates=["arrival_date", "expiry_date", "first_row_date", "last_row_date"])
out["bs_shape"] = list(bs.shape)
out["bs_status_counts"] = bs["status"].value_counts().to_dict()
print("\nbatch_summary:", out["bs_shape"], out["bs_status_counts"])

# realized waste cross-check vs VALIDATION_REPORT ($196,902.07 / 193,433 units / 134 batches)
w = bs[bs["status"] == "expired_unused"]
out["realized_waste_batches"] = int(len(w))
out["realized_waste_units"] = int(w["expired_quantity"].sum())
out["realized_waste_value_recomputed"] = round(float((w["expired_quantity"] * w["unit_cost"]).sum()), 2)
out["realized_waste_value_column"] = round(float(w["expired_value_usd"].sum()), 2)
print("realized waste:", out["realized_waste_batches"], "batches,",
      out["realized_waste_units"], "units, recomputed $",
      out["realized_waste_value_recomputed"], "column $", out["realized_waste_value_column"])

# --- demand_daily -----------------------------------------------------------
dd = pd.read_csv(DATA / "demand_daily.csv", parse_dates=["date"])
out["dd_shape"] = list(dd.shape)
print("\ndemand_daily:", out["dd_shape"])

# --- combos -----------------------------------------------------------------
combo_first = inv.groupby(["location_id", "medicine_id"])["first_recorded_date"].min()
combo_first_dd = dd.groupby(["location_id", "medicine_id"])["date"].min()
n_combos = len(combo_first)
asof = pd.Timestamp("2025-12-31")
hist_days = (asof - combo_first).dt.days
out["n_combos"] = int(n_combos)
out["first_recorded_match_inv_vs_dd"] = bool((combo_first_dd.reindex(combo_first.index) == combo_first).all())
out["history_days_min"] = int(hist_days.min())
out["history_days_max"] = int(hist_days.max())
out["conf_counts"] = {
    "High(>=365)": int((hist_days >= 365).sum()),
    "Medium(90-364)": int(((hist_days >= 90) & (hist_days < 365)).sum()),
    "Low(<90)": int((hist_days < 90).sum()),
}
print("\ncombos:", n_combos, "| first_recorded matches between the two files:",
      out["first_recorded_match_inv_vs_dd"])
print("history days to 2025-12-31: min", out["history_days_min"], "max", out["history_days_max"])
print("confidence:", out["conf_counts"])
med_first = combo_first[combo_first.index.get_level_values(1).isin(
    [c for c, h in hist_days.items() if h < 365])]
print("Medium-confidence combos:")
for (loc, med), d in combo_first.items():
    hd = (asof - d).days
    if hd < 365:
        print(f"  {loc}/{med} first={d.date()} history={hd}d")

# --- active batches at as-of ------------------------------------------------
act = bs[bs["status"] == "active_at_dataset_end"]
out["active_batches"] = int(len(act))
out["active_batches_onhand_gt0"] = int((act["quantity_on_hand_final"] > 0).sum())
out["active_min_expiry"] = str(act["expiry_date"].min().date())
dte = (act["expiry_date"] - asof).dt.days
out["active_dte_le30"] = int((dte <= 30).sum())
out["active_dte_31_60"] = int(((dte > 30) & (dte <= 60)).sum())
print("\nactive batches at 2025-12-31:", len(act), "| all on_hand>0:",
      out["active_batches_onhand_gt0"] == len(act))
print("soonest active expiry:", out["active_min_expiry"],
      "| dte<=30:", out["active_dte_le30"], "| 31-60:", out["active_dte_31_60"])

# --- multi-batch combos for FEFO -------------------------------------------
nb = act.groupby(["location_id", "medicine_id"]).size()
out["combos_multi_active_batch"] = int((nb > 1).sum())
out["combos_single_active_batch"] = int((nb == 1).sum())
out["combos_zero_active_batch"] = int(n_combos - len(nb))
print("combos with >1 active batch:", out["combos_multi_active_batch"],
      "| exactly 1:", out["combos_single_active_batch"],
      "| 0:", out["combos_zero_active_batch"])

# --- observed pack multiple (GCD of receipts) --------------------------------
from math import gcd
packs = {}
for med, g in bs.groupby("medicine_id")["quantity_received"]:
    g = sorted(set(int(x) for x in g))
    p = g[0]
    for x in g[1:]:
        p = gcd(p, x)
    packs[med] = p
out["observed_pack_multiple"] = packs
print("\nobserved pack multiple (GCD of receipts):", packs)

with open(DATA / "profile.json", "w") as f:
    json.dump(out, f, indent=1, default=str)
print("\nprofile saved.")
