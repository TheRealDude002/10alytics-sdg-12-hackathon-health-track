#!/usr/bin/env python3
"""Build ui/src/data/app-data.json from the repo's CSV outputs.

Read-only with respect to every CSV and Python file in the repo; the only
thing it writes is ui/src/data/app-data.json (plus verification output to
stdout). Re-run with:  cd ui && python3 scripts/build_ui_data.py  (or npm run data)

What it pre-processes and why:
  1. solution2_workforce_strain/data/country.csv
       -> the 32 lit countries (iso3, name, WHO region, income group).
  2. ui/src/assets/world-110m.json (vendored Natural Earth 110m TopoJSON,
     copied from the npm package world-atlas@2.0.2)
       -> per-country centroid (for the camera flight), bounding box and
          hit-test polygons for ONLY the 32 lit countries (so hover testing
          stays cheap), decoded from the TopoJSON arcs here in Python so the
          browser only needs what the UI actually uses.
  3. solution2_workforce_strain/outputs/06_fragility_ranking_full_1272.csv
       -> one record per health-system region using its MOST RECENT year per
          system_code (2024 for all 212), with each of the four factors as
          {value, z, peer} where peer = the MEDIAN raw value within the same
          income group AND year, computed across all 1,272 region-year rows.
          No scores are recomputed: z-values are taken from the CSV's own
          z_..._within_income_group_year columns, the fragility score from
          its own column.
  4. solution2_workforce_strain/outputs/16_ols_all_runs_summary.csv
       -> the three full-sample R-squared values, read as-is.
  5. solution1_pharma_inventory/outputs/feature3_reorder_recommendations.csv
     and feature2_forecast_evaluation_by_combo.csv
       -> per location-medicine combo: stock, forecast daily demand, reorder
          recommendation, and the held-out predicted vs actual totals,
          joined on (location_id, medicine_id). Nothing is recalculated.

Also verifies (fails loudly on any mismatch):
  - all 32 ISO-numeric ids resolve in the world TopoJSON,
  - every 06 region's country_name matches a country.csv name,
  - all 81 pharma combos join cleanly between the two files,
  - no ring among the 32 countries spans the antimeridian in one ring.
"""
import csv
import csv
import json
import math
import statistics
from collections import defaultdict
from pathlib import Path

UI_DIR = Path(__file__).resolve().parent.parent
REPO = UI_DIR.parent
S2 = REPO / "solution2_workforce_strain"
S1 = REPO / "solution1_pharma_inventory"
OUT = UI_DIR / "src" / "data" / "app-data.json"

# ISO 3166-1 numeric codes for the 32 countries in country.csv.
ISO3_TO_NUMERIC = {
    "GBR": 826, "IRL": 372, "FRA": 250, "DEU": 276, "NLD": 528, "AUT": 40,
    "CHE": 756, "SWE": 752, "NOR": 578, "DNK": 208, "FIN": 246, "ESP": 724,
    "ITA": 380, "USA": 840, "CAN": 124, "AUS": 36, "NZL": 554, "JPN": 392,
    "KOR": 410, "BRA": 76, "MEX": 484, "TUR": 792, "CHN": 156, "ZAF": 710,
    "IND": 356, "NGA": 566, "KEN": 404, "EGY": 818, "ETH": 231, "UGA": 800,
    "MWI": 454, "RWA": 646,
}

FACTORS = [
    # (json key, raw column, z column)
    ("burnout", "burnout_index_prior_year_q4_survey",
     "z_burnout_index_prior_year_q4_survey_within_income_group_year"),
    ("vacancy", "vacancy_rate_pct_prior_year_q4_survey",
     "z_vacancy_rate_pct_prior_year_q4_survey_within_income_group_year"),
    ("readmission", "readmission_30d_pct_annual_avg",
     "z_readmission_30d_pct_annual_avg_within_income_group_year"),
    ("stay", "avg_length_of_stay_days_annual_avg",
     "z_avg_length_of_stay_days_annual_avg_within_income_group_year"),
]


def read_csv(path):
    with open(path, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


# ---------------------------------------------------------------- countries
country_rows = read_csv(S2 / "data" / "country.csv")
assert len(country_rows) == 32, f"expected 32 countries, got {len(country_rows)}"
countries = {}
for r in country_rows:
    iso3 = r["iso3"]
    assert iso3 in ISO3_TO_NUMERIC, f"no ISO numeric code for {iso3}"
    countries[iso3] = {
        "iso3": iso3,
        "name": r["country_name"],
        "whoRegion": r["who_region"],
        "incomeGroup": r["income_group"],
        "numericId": ISO3_TO_NUMERIC[iso3],
    }

# ---------------------------------------------------- world TopoJSON decode
topo = json.loads((UI_DIR / "src" / "assets" / "world-110m.json").read_text())
sx, sy = topo["transform"]["scale"]
tx, ty = topo["transform"]["translate"]
arcs = []
for arc in topo["arcs"]:
    pts, x, y = [], 0, 0
    for dx, dy in arc:
        x += dx
        y += dy
        pts.append((x * sx + tx, y * sy + ty))
    arcs.append(pts)


def ring_from_arc_indices(arc_idx):
    """A TopoJSON ring is a list of arc indices; negative i means reversed arc ~i."""
    ring = []
    for i in arc_idx:
        a = arcs[i] if i >= 0 else list(reversed(arcs[~i]))
        ring.extend(a if not ring else a[1:])
    return ring


features = {}
for g in topo["objects"]["countries"]["geometries"]:
    fid = g.get("id")
    if fid is None:
        continue
    features[int(fid)] = g


def feature_rings(g):
    """All rings of a feature as [([exterior], [hole], ...), ...] per polygon."""
    polys = []
    t = g["type"]
    if t == "Polygon":
        polys = [g["arcs"]]
    elif t == "MultiPolygon":
        polys = g["arcs"]
    return [[ring_from_arc_indices(ring) for ring in poly] for poly in polys]


def ring_area_centroid(ring):
    """Shoelace area and centroid in lon/lat space (fine for picking the main ring)."""
    a = cx = cy = 0.0
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        cross = x1 * y2 - x2 * y1
        a += cross
        cx += (x1 + x2) * cross
        cy += (y1 + y2) * cross
    if abs(a) < 1e-12:
        xs = [p[0] for p in ring]
        ys = [p[1] for p in ring]
        return 0.0, (sum(xs) / len(xs), sum(ys) / len(ys))
    a *= 0.5
    return abs(a), (cx / (6 * a), cy / (6 * a))


for iso3, c in countries.items():
    g = features.get(c["numericId"])
    assert g is not None, f"numeric id {c['numericId']} ({iso3}) not in world-110m.json"
    polys = feature_rings(g)
    flat = []  # every ring, for hit testing
    for poly in polys:
        for ring in poly:
            flat.append([(round(x, 2), round(y, 2)) for x, y in ring])
    # main ring = largest exterior ring by |area|
    main = max((ring_area_centroid(p[0]) for p in polys), key=lambda t: t[0])
    (clon, clat) = main[1]
    # sanity: antimeridian-crossing single rings would break triangulation
    for ring in flat:
        lons = [p[0] for p in ring]
        if max(lons) - min(lons) > 300:
            raise SystemExit(f"{iso3}: a single ring spans the antimeridian; split needed")
    xs = [p[0] for ring in flat for p in ring]
    ys = [p[1] for ring in flat for p in ring]
    c["centroid"] = {"lat": round(clat, 2), "lon": round(clon, 2)}
    c["bbox"] = [round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)]
    c["polygons"] = flat
    c["mapName"] = g.get("properties", {}).get("name", "")

# ------------------------------- annual strain series (all 6 years, per region)
# The region panel's "strain over time" chart and the comparative explorer
# both need the full 2019-2024 history from 06: the global-index score, the
# within-year rank across all 212 regions, the four factors (raw and z),
# and the decile flags. Nothing is recomputed here.
f6_all = read_csv(S2 / "outputs" / "06_fragility_ranking_full_1272.csv")
f6_years = sorted({int(r["year"]) for r in f6_all})
f6_index = {y: i for i, y in enumerate(f6_years)}
annual_by_code = {}
for r in f6_all:
    rec = annual_by_code.setdefault(r["system_code"], {
        "incomeGroup": r["income_group"],
        "scores": [None] * len(f6_years),
        "ranks": [None] * len(f6_years),
        "flags": [None] * len(f6_years),
        "raws": [[None] * len(f6_years) for _ in FACTORS],
        "zs": [[None] * len(f6_years) for _ in FACTORS],
    })
    i = f6_index[int(r["year"])]
    rec["scores"][i] = round(float(r["fragility_waste_score_0_100_global_minmax_rescale"]), 2)
    rec["ranks"][i] = int(r["fragility_rank_within_year_1_is_worst"])
    flag = r.get("decile_flag_top_worst") or r.get("decile_flag_bottom_best") or None
    rec["flags"][i] = flag
    for f, (_key, raw, z) in enumerate(FACTORS):
        rec["raws"][f][i] = round(float(r[raw]), 2)
        rec["zs"][f][i] = round(float(r[z]), 3)

# Income-group mean of the global-index score, per year (the peer-mean line).
peer_score_mean = {}
for r in f6_all:
    k = (r["income_group"], int(r["year"]))
    peer_score_mean.setdefault(k, []).append(
        float(r["fragility_waste_score_0_100_global_minmax_rescale"]))
peer_score_mean = {
    f"{inc}|{yr}": round(sum(v) / len(v), 2)
    for (inc, yr), v in peer_score_mean.items()
}

# 07 region summaries: the six-year mean score and the all-sample rank.
f7_rows = read_csv(S2 / "outputs" / "07_fragility_region_summary_212.csv")
MEAN_FIELD = "mean_fragility_waste_score_0_100_across_years_2019_2024_annual_avg_inputs"
region_summaries = {
    r["system_code"]: {
        "meanScore": round(float(r[MEAN_FIELD]), 2),
        "histRank": int(r["region_rank_1_is_worst"]),
    }
    for r in f7_rows
}

# ------------------------------- frontier benchmark (spend vs outcomes, per year)
# Benchmark intelligence: each region-year from 11 carries the published
# spend and outcome values, the income-group medians to compare against, the
# quadrant classification against both global and income medians, and the
# flags for where the two classifications disagree. Values ship as published.
f11_all = read_csv(S2 / "outputs" / "11_frontier_dual_benchmark_1272.csv")
QUAD_CODES = {
    "Lean / Resilient": "R",
    "High-Spend Resilient": "H",
    "Low-Spend Strained": "L",
    "High-Spend High-Waste": "W",
}
FRONTIER_METRICS = [
    ("spend", "health_spend_per_capita_usd_annual_avg", "spend_income_median", 0),
    ("readm", "readmission_30d_pct_annual_avg", "readm_income_median", 2),
    ("exmort", "excess_mortality_per_100k_annual_avg", "exmort_income_median", 2),
    ("ed4hr", "ed_4hr_pct_annual_avg", "ed4hr_income_median", 2),
]
frontier_by_code = {}
for r in f11_all:
    i = f6_index[int(r["year"])]
    rec = frontier_by_code.setdefault(r["system_code"], {
        "metrics": {key: [None] * len(f6_years) for key, _, _, _ in FRONTIER_METRICS},
        "quads": [None] * len(f6_years),
        "disagrees": [None] * len(f6_years),
    })
    for key, raw, med, nd in FRONTIER_METRICS:
        rec["metrics"][key][i] = [round(float(r[raw]), nd), round(float(r[med]), nd)]
    rec["quads"][i] = [
        QUAD_CODES[r["quadrant_readmission_30d_pct_annual_avg_global_median"]],
        QUAD_CODES[r["quadrant_readmission_30d_pct_annual_avg_income_median"]],
        QUAD_CODES[r["quadrant_excess_mortality_per_100k_annual_avg_global_median"]],
        QUAD_CODES[r["quadrant_excess_mortality_per_100k_annual_avg_income_median"]],
        QUAD_CODES[r["quadrant_ed_4hr_pct_annual_avg_global_median"]],
        QUAD_CODES[r["quadrant_ed_4hr_pct_annual_avg_income_median"]],
    ]
    rec["disagrees"][i] = [
        r["classification_disagrees_readmission"] == "True",
        r["classification_disagrees_excess_mortality"] == "True",
        r["classification_disagrees_ed_4hr"] == "True",
        r["any_axis_disagrees"] == "True",
    ]

frontier = {"byCode": frontier_by_code}

annual = {
    "years": f6_years,
    "byCode": annual_by_code,
    "peerScoreMean": peer_score_mean,
    "summaries": region_summaries,
}

# ------------------------------------------------------------ peer medians
frag_rows = read_csv(S2 / "outputs" / "06_fragility_ranking_full_1272.csv")
assert len(frag_rows) == 1272
peer_groups = defaultdict(lambda: defaultdict(list))
for r in frag_rows:
    for key, raw, _ in FACTORS:
        peer_groups[(r["income_group"], int(r["year"]))][key].append(float(r[raw]))
peer_median = {k: {key: statistics.median(v) for key, v in d.items()} for k, d in peer_groups.items()}

# --------------------------------------------- latest year per system_code
by_code = {}
for r in frag_rows:
    prev = by_code.get(r["system_code"])
    if prev is None or int(r["year"]) > int(prev["year"]):
        by_code[r["system_code"]] = r

name_to_iso3 = {c["name"]: iso3 for iso3, c in countries.items()}
regions_by_country = defaultdict(list)
for code, r in sorted(by_code.items()):
    iso3 = name_to_iso3.get(r["country_name"])
    assert iso3, f"06 region {code} has country {r['country_name']!r}, not in country.csv"
    year = int(r["year"])
    peer = peer_median[(r["income_group"], year)]
    rec = {
        "code": code,
        "name": r["system_name"],
        "year": year,
        "incomeGroup": r["income_group"],
        "healthcareModel": r["healthcare_model"],
        "factors": {},
    }
    for key, raw, zcol in FACTORS:
        rec["factors"][key] = {
            "value": float(r[raw]),
            "z": float(r[zcol]),
            "peer": round(peer[key], 2),
        }
    rec["fragilityScore"] = float(r["fragility_waste_score_0_100_global_minmax_rescale"])
    regions_by_country[iso3].append(rec)

total_regions = sum(len(v) for v in regions_by_country.values())
assert total_regions == 212, f"expected 212 regions, got {total_regions}"

# ------------------------------------------------------------ OLS honesty
ols_rows = read_csv(S2 / "outputs" / "16_ols_all_runs_summary.csv")
r2 = {}
for r in ols_rows:
    if r["view"] == "full sample":
        r2[r["outcome"]] = float(r["r_squared"])
assert set(r2) >= {"readmission_30d_pct", "avg_length_of_stay_days", "ed_4hr_pct"}, r2
honesty = {
    "r2Stay": r2["avg_length_of_stay_days"],
    "r2EdWait": r2["ed_4hr_pct"],
    "r2Readmission": r2["readmission_30d_pct"],
    "nObservations": int(
        next(r["n_observations"] for r in ols_rows
             if r["view"] == "full sample" and r["outcome"] == "avg_length_of_stay_days")),
}

# ------------------------------------------------------------------ pharma
f3 = read_csv(S1 / "outputs" / "feature3_reorder_recommendations.csv")
ev = read_csv(S1 / "outputs" / "feature2_forecast_evaluation_by_combo.csv")
assert len(f3) == 81 and len(ev) == 81
ev_by_key = {(r["location_id"], r["medicine_id"]): r for r in ev}
locations = {}
medicines_by_location = defaultdict(list)
for r in f3:
    key = (r["location_id"], r["medicine_id"])
    e = ev_by_key.get(key)
    assert e is not None, f"no held-out eval row for {key}"
    locations[r["location_id"]] = r["location_name"]
    medicines_by_location[r["location_id"]].append({
        "id": r["medicine_id"],
        "name": r["medicine_name"],
        "category": r["therapeutic_category"],
        "currentStock": int(r["current_stock_units"]),
        "dailyDemand": float(r["forecast_daily_demand_units"]),
        "reorderQty": float(r["recommended_order_qty_units"]),
        "reorderQtyPacked": int(r["recommended_order_qty_rounded_to_pack"]),
        "packMultiple": int(r["observed_pack_multiple"]),
        "reorderPoint": float(r["reorder_point_units"]),
        "safetyStock": float(r["safety_stock_units"]),
        "leadTimeDays": int(r["lead_time_days"]),
        "mape": float(r["forecast_heldout_MAPE_pct"]),
        "confidence": r["data_confidence"],
        "reliabilityNote": r["forecast_reliability_note"],
        "safetyStockRule": r["safety_stock_rule"],
        "incomingScheduled": int(r["incoming_already_scheduled_units"]),
        "testDays": int(e["test_days"]),
        "predictedUnits": float(e["forecast_units_test_window"]),
        "actualUnits": int(e["actual_units_test_window"]),
    })
assert len(medicines_by_location) == 3
for loc, meds in medicines_by_location.items():
    assert len(meds) == 27, f"{loc}: expected 27 medicines, got {len(meds)}"
    meds.sort(key=lambda m: (m["category"], m["name"]))

# ----------------------------- all 7 feature outputs, shown exactly as shipped
# Feature 2 forward 30-day totals per combo (a plain sum of the shipped rows).
S1_DATA = S1 / "data"
fwd = read_csv(S1 / "outputs" / "feature2_forward_forecast_30d.csv")
fwd_total = defaultdict(float)
for r in fwd:
    fwd_total[(r["location_id"], r["medicine_id"])] += float(r["forecast_quantity_dispensed"])
for loc, meds in medicines_by_location.items():
    for m in meds:
        m["forward30Units"] = round(fwd_total[(loc, m["id"])], 1)

# Feature 1: tiered expiry alerts (per location, urgent rows + tier counts).
f1 = read_csv(S1 / "outputs" / "feature1_tiered_expiry_alerts.csv")
expiry_by_location = {}
for loc in sorted(medicines_by_location):
    rows = [r for r in f1 if r["location_id"] == loc]
    tiers = defaultdict(int)
    for r in rows:
        tiers[r["alert_tier"]] += 1
    urgent = sorted(
        (r for r in rows if r["alert_tier"] != "Normal"),
        key=lambda r: int(r["days_to_expiry"]))
    expiry_by_location[loc] = {
        "batchesWatched": len(rows),
        "tiers": dict(tiers),
        "urgent": [{
            "batch": r["batch_id"],
            "medicine": r["medicine_name"],
            "expiry": r["expiry_date"],
            "days": int(r["days_to_expiry"]),
            "tier": r["alert_tier"],
            "units": int(r["quantity_on_hand"]),
        } for r in urgent[:5]],
    }

# Feature 4: FEFO dispensing order (per location per medicine).
f4 = read_csv(S1 / "outputs" / "feature4_fefo_ranking.csv")
fefo_by_location = defaultdict(lambda: defaultdict(list))
for r in f4:
    fefo_by_location[r["location_id"]][r["medicine_id"]].append({
        "rank": int(r["fefo_rank"]),
        "batch": r["batch_id"],
        "expiry": r["expiry_date"],
        "units": int(r["quantity_on_hand"]),
        "instruction": r["instruction"],
    })
fefo_by_location = {loc: dict(meds) for loc, meds in fefo_by_location.items()}

# Feature 5: overstock detection (per location: flagged rows + how many checked).
f5 = read_csv(S1 / "outputs" / "feature5_overstock_detection.csv")
overstock_all = {}
for r in f5:
    overstock_all[f'{r["location_id"]}|{r["medicine_id"]}'] = {
        "overstocked": r["overstocked"].strip().lower() == "true",
        "excess": float(r["excess_units"]),
        "waveDate": r["next_expiry_wave_date"],
        "note": r["comparison"],
    }
overstock_by_location = {}
for loc in sorted(medicines_by_location):
    rows = [r for r in f5 if r["location_id"] == loc]
    overstock_by_location[loc] = {
        "checked": len(rows),
        "flaggedCount": sum(1 for r in rows if r["overstocked"].strip().lower() == "true"),
        "flagged": [{
            "medicine": r["medicine_name"],
            "stock": int(r["current_stock_units"]),
            "excess": float(r["excess_units"]),
            "windowDays": int(r["window_days_to_next_expiry_wave"]),
            "waveDate": r["next_expiry_wave_date"],
            "note": r["comparison"],
        } for r in rows if r["overstocked"].strip().lower() == "true"],
    }

# Feature 6: waste value rollup (realized + at-risk) and the biggest batches.
f6r = read_csv(S1 / "outputs" / "feature6_waste_value_rollup.csv")
waste_rollup = {"realized": {"total": None, "byLocation": [], "byCategory": []},
                "atRisk": {"total": None, "byLocation": []}}
for r in f6r:
    scope = "realized" if r["scope"].startswith("realized") else "atRisk"
    rec = {"batches": int(r["batches"]), "units": int(r["units"]),
           "value": float(r["value_usd"]), "label": r["dimension_value"]}
    if r["dimension"] == "total":
        waste_rollup[scope]["total"] = rec
    elif r["dimension"] == "location":
        rec["id"] = r["dimension_value"]
        rec["name"] = locations.get(r["dimension_value"], r["dimension_value"])
        waste_rollup[scope]["byLocation"].append(rec)
    elif r["dimension"] == "therapeutic_category":
        waste_rollup[scope].setdefault("byCategory", []).append(rec)
f6b = read_csv(S1 / "outputs" / "feature6_waste_value_by_batch.csv")
waste_top = [{
    "batch": r["batch_id"], "medicine": r["medicine_name"], "location": r["location_name"],
    "expiry": r["expiry_date"], "units": int(r["quantity"]), "value": float(r["expired_value_usd"]),
} for r in sorted((x for x in f6b if x["expired_value_usd"]),
                  key=lambda r: -float(r["expired_value_usd"]))[:5]]

# Daily dispensing history (last 60 days) and forward forecast, per combo.
# Shipped as shared date arrays plus one number array per combo; gaps stay null.
hist_rows = list(csv.DictReader(open(S1_DATA / "demand_daily.csv")))
hist_dates = sorted({r["date"] for r in hist_rows})[-60:]
hist_map = defaultdict(dict)
for r in hist_rows:
    if r["date"] in hist_dates:
        hist_map[(r["location_id"], r["medicine_id"])][r["date"]] = float(r["quantity_dispensed"])
history_daily = {
    "dates": hist_dates,
    "series": {f"{loc}|{med}": [hist_map[(loc, med)].get(d) for d in hist_dates]
               for loc, med in hist_map},
}
fwd_rows = read_csv(S1 / "outputs" / "feature2_forward_forecast_30d.csv")
fwd_dates = sorted({r["date"] for r in fwd_rows})
fwd_map = defaultdict(dict)
for r in fwd_rows:
    fwd_map[(r["location_id"], r["medicine_id"])][r["date"]] = float(r["forecast_quantity_dispensed"])
forecast_daily = {
    "dates": fwd_dates,
    "series": {f"{loc}|{med}": [fwd_map[(loc, med)].get(d) for d in fwd_dates]
               for loc, med in fwd_map},
}

# Waste value by batch: realized losses and at-risk stock, all rows.
f6b_all = read_csv(S1 / "outputs" / "feature6_waste_value_by_batch.csv")
waste_batches = [{
    "batch": r["batch_id"], "medicine": r["medicine_name"], "medicineId": r["medicine_id"],
    "locationId": r["location_id"], "location": r["location_name"],
    "expiry": r["expiry_date"], "units": int(r["quantity"]), "value": float(r["value_usd"]),
} for r in f6b_all if r["waste_class"].startswith("realized")]
risk_batches = [{
    "batch": r["batch_id"], "medicine": r["medicine_name"], "medicineId": r["medicine_id"],
    "locationId": r["location_id"], "location": r["location_name"],
    "expiry": r["expiry_date"], "units": int(r["quantity"]), "value": float(r["value_usd"]),
} for r in f6b_all if not r["waste_class"].startswith("realized")]

# All non-Normal expiry alerts (the Overview attention list).
alerts_all = [{
    "batch": r["batch_id"], "medicine": r["medicine_name"], "medicineId": r["medicine_id"],
    "locationId": r["location_id"], "location": r["location_name"],
    "expiry": r["expiry_date"], "days": int(r["days_to_expiry"]),
    "tier": r["alert_tier"], "units": int(r["quantity_on_hand"]),
} for r in f1 if r["alert_tier"] != "Normal"]

# FEFO: rank-1 rows for previews plus every row for the full dispensing order.
fefo_first = [{
    "locationId": r["location_id"], "medicineId": r["medicine_id"],
    "medicine": r["medicine_name"], "location": r["location_name"],
    "batch": r["batch_id"], "expiry": r["expiry_date"], "units": int(r["quantity_on_hand"]),
} for r in f4 if r["fefo_rank"] == "1"]
fefo_all = [{
    "locationId": r["location_id"], "medicineId": r["medicine_id"],
    "medicine": r["medicine_name"], "location": r["location_name"],
    "batch": r["batch_id"], "expiry": r["expiry_date"],
    "units": int(r["quantity_on_hand"]), "rank": int(r["fefo_rank"]),
} for r in f4]

# Feature 7: cross-location transfer suggestions.
f7 = read_csv(S1 / "outputs" / "feature7_transfer_suggestions_current.csv")
transfers = [{
    "medicine": r["medicine_name"],
    "from": r["from_location_name"],
    "to": r["to_location_name"],
    "donorDays": float(r["donor_days_of_stock_forecast"]),
    "receiverDays": float(r["receiver_days_of_stock_forecast"]),
    "units": int(r["suggested_transfer_units"]),
    "packs": int(r["suggested_transfer_whole_packs"]),
    "useBy": r["use_by_date"],
    "useByNote": r["use_by_note"],
    "triggerText": r["trigger"],
    "shortfallMath": r["shortfall_arithmetic"],
    "packMultiple": int(r["pack_multiple"]),
    "asOf": r["as_of_date"],
    "overstock": "overstock" in r["trigger"],
    "nearExpiry": "near-expiry" in r["trigger"],
    "imbalance": "imbalance" in r["trigger"],
} for r in f7]

# ------------------------------------------------------------------- write
data = {
    "countries": [countries[iso3] for iso3 in sorted(countries)],
    "regionsByCountry": {iso3: regions_by_country[iso3] for iso3 in sorted(regions_by_country)},
    "annual": annual,
    "peerMedians": {f"{inc}|{yr}": v for (inc, yr), v in peer_median.items()},
    "frontier": frontier,
    "honesty": honesty,
    "pharma": {
        "locations": [{"id": loc, "name": nm} for loc, nm in sorted(locations.items())],
        "medicinesByLocation": {loc: medicines_by_location[loc] for loc in sorted(medicines_by_location)},
        "historyDaily": history_daily,
        "forecastDaily": forecast_daily,
        "wasteBatches": waste_batches,
        "riskBatches": risk_batches,
        "alertsAll": alerts_all,
        "fefoFirst": fefo_first,
        "fefoAll": fefo_all,
        "expiryByLocation": expiry_by_location,
        "fefoByLocation": fefo_by_location,
        "overstockByLocation": overstock_by_location,
        "overstockAll": overstock_all,
        "wasteRollup": waste_rollup,
        "wasteTopBatches": waste_top,
        "transfers": transfers,
        "datasetNote": "Synthetic hospital pharmacy dataset, generated for demonstration.",
    },
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(data, separators=(",", ":")))
print(f"wrote {OUT} ({OUT.stat().st_size / 1024:.0f} KB)")
print(f"countries: {len(data['countries'])}, regions: {total_regions}, "
      f"pharma combos: {sum(len(v) for v in medicines_by_location.values())}")
print("centroid sanity:",
      {c["iso3"]: (c["centroid"]["lat"], c["centroid"]["lon"]) for c in data["countries"]
       if c["iso3"] in ("USA", "BRA", "AUS", "KEN", "JPN", "NOR")})
print("peer-median groups:", len(peer_median))
print("honesty:", honesty)
