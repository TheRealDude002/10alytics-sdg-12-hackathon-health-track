"""Consolidate pipeline outputs into report_data.json for the docx report builder
(reporting_docx/build_report.js). Reads ONLY pipeline-exported files - no metric
is recomputed here, so the report can never drift from the validated pipeline.
"""
import json
import os

import pandas as pd

# OLS full-sample coefficient tables (3 outcomes); the grain-label columns stay in the
# CSVs (for the Suite S5 check) but are dropped here - the report builds its own labels,
# and pandas would otherwise parse the literal "n/a" cell as NaN (invalid JSON).
_OLS_OUTCOMES = ["readmission_30d_pct", "avg_length_of_stay_days", "ed_4hr_pct"]


def build_report_data(input_dir, output_dir):
    tables_dir = os.path.join(output_dir, "tables")
    data = {"summary": json.load(open(os.path.join(output_dir, "results_summary.json")))}

    def load(name):
        return pd.read_csv(os.path.join(tables_dir, name))

    for out in _OLS_OUTCOMES:
        df = load(f"13_ols_full_sample_coefficients_{out}.csv")
        df = df.drop(columns=[c for c in ["workforce_predictor_grain_label", "outcome_grain_label",
                                          "model", "outcome_variable"] if c in df.columns])
        data[f"ols_full_{out}"] = df.to_dict(orient="records")

    # Segment re-runs: compact pivot rows (view, segment, outcome, N, betas, p, adj R2)
    seg = load("14_ols_segment_re_runs_income_group_and_model.csv")
    seg_rows = []
    for (view, sname, outcome), g in seg.groupby(["segment_type", "segment", "outcome_variable"]):
        b = g[g["term"] == "burnout_index_prior_year_q4_survey"].iloc[0]
        v = g[g["term"] == "vacancy_rate_pct_prior_year_q4_survey"].iloc[0]
        seg_rows.append({
            "view": view, "segment": sname, "outcome": outcome,
            "n": int(g["n_observations"].iloc[0]),
            "burnout_beta": round(float(b["coefficient"]), 4),
            "burnout_p": float(b["p_value"]),
            "vacancy_beta": round(float(v["coefficient"]), 4),
            "vacancy_p": float(v["p_value"]),
            "adj_r2": round(float(g["adj_r_squared"].iloc[0]), 4),
            "notes": g["formula_notes"].iloc[0],
        })
    data["ols_segments"] = seg_rows

    # Phase comparison
    ph = load("15_phase_comparison_ols_4_phases.csv")
    ph["burnout_p"] = ph["burnout_index_prior_year_q4_survey_p_value"]
    ph["vacancy_p"] = ph["vacancy_rate_pct_prior_year_q4_survey_p_value"]
    ph["burnout_beta"] = ph["burnout_index_prior_year_q4_survey_beta"].round(4)
    ph["vacancy_beta"] = ph["vacancy_rate_pct_prior_year_q4_survey_beta"].round(4)
    data["phase_table"] = ph[["pandemic_phase_of_outcome_quarter", "outcome", "n",
                              "burnout_beta", "burnout_p", "vacancy_beta", "vacancy_p",
                              "adj_r_squared"]].to_dict(orient="records")

    # Fragility: top / bottom decile (first 15 each), crosstab, region summary
    top = load("08_fragility_top_decile_highest_risk.csv")
    bot = load("09_fragility_bottom_decile_lowest_risk.csv")
    top["score"] = top["fragility_waste_score_0_100_global_minmax_rescale"].round(2)
    bot["score"] = bot["fragility_waste_score_0_100_global_minmax_rescale"].round(2)
    data["top_decile_head"] = top.head(15)[["fragility_rank_overall_1_is_worst", "system_name",
                                            "country_name", "income_group", "year", "score"]].to_dict(orient="records")
    data["bottom_decile_head"] = bot.sort_values("score").head(15)[
        ["system_name", "country_name", "income_group", "year", "score"]].to_dict(orient="records")
    data["top_decile_n"] = len(top)
    data["bottom_decile_n"] = len(bot)
    data["top_decile_unique_regions"] = int(top["system_id"].nunique())

    xt = load("10_top_decile_crosstab_who_income_model.csv")
    data["crosstab"] = xt.to_dict(orient="records")

    rs = load("07_fragility_region_summary_212.csv")
    # the mean-score column name encodes the outcome-year range (e.g. ..._2019_2024_...);
    # find it by prefix/suffix instead of hardcoding the years
    mean_col = next(c for c in rs.columns
                    if c.startswith("mean_fragility_waste_score_0_100_across_years_")
                    and c.endswith("_annual_avg_inputs"))
    rs = rs.rename(columns={mean_col: "mean_score"})
    rs["mean_score"] = rs["mean_score"].round(2)
    data["region_summary"] = rs[["region_rank_1_is_worst", "system_name", "country_name",
                                 "who_region", "income_group", "healthcare_model",
                                 "mean_score"]].to_dict(orient="records")

    # Frontier: quadrant counts per axis/benchmark, medians, named high-waste list
    fr = load("11_frontier_dual_benchmark_1272.csv")
    quad_counts = {}
    for axis in ["readmission", "excess_mortality", "ed_4hr"]:
        for bench, colsuffix in [("income", "_income_median"), ("global", "_global_median")]:
            col = f"quadrant_readmission_30d_pct_annual_avg{colsuffix}" if axis == "readmission" else (
                f"quadrant_excess_mortality_per_100k_annual_avg{colsuffix}" if axis == "excess_mortality" else
                f"quadrant_ed_4hr_pct_annual_avg{colsuffix}")
            vc = fr[col].value_counts().to_dict()
            quad_counts[f"{axis}_{bench}"] = {k: int(v) for k, v in vc.items()}
            quad_counts[f"{axis}_{bench}_disagree_n"] = int(fr[f"classification_disagrees_{axis}"].sum())
    data["frontier_quadrant_counts"] = quad_counts

    hw = load("12_high_spend_high_waste_named_list.csv")
    hwr = hw[hw["waste_axis"] == "readmission"]
    freq = (hwr.groupby(["system_name", "country_name", "income_group"]).size()
            .sort_values(ascending=False).reset_index(name="region_years"))
    data["high_waste_readmission_top15"] = freq.head(15).to_dict(orient="records")
    data["high_waste_counts"] = {a: int((hw["waste_axis"] == a).sum())
                                 for a in ["readmission", "excess_mortality", "ed_4hr"]}
    data["high_waste_readmission_unique_regions"] = int(hwr["system_name"].nunique())

    # Validation suite results
    sr = load("17_validation_suite_results.csv")
    sr["detail"] = sr["detail"].astype(str).str.slice(0, 110)
    data["suite_results"] = sr[["suite_section", "check", "detail", "passed"]].to_dict(orient="records")

    # Golden records condensed (values re-read from pipeline tables for the sampled pairs)
    gr_pairs = data["summary"]["golden_records"]["region_years"]
    frag = load("06_fragility_ranking_full_1272.csv")
    same_year = load("05_same_year_join_1484.csv")
    lag = load("04_lagged_join_5088.csv")
    hs = pd.read_csv(os.path.join(input_dir, "health_system.csv"))
    code_of = dict(zip(hs["system_id"], hs["system_code"]))
    golden_rows = []
    for sid, yr in gr_pairs:
        f = frag[(frag["system_id"] == sid) & (frag["year"] == yr)].iloc[0]
        sy = same_year[(same_year["system_id"] == sid) & (same_year["year"] == yr)].iloc[0]
        golden_rows.append({
            "region": f["system_name"], "year": int(yr), "code": code_of[int(sid)],
            "income_group": f["income_group"],
            "burnout_prior": round(float(sy["burnout_index_q4_survey_same_year"]), 2),
            "vacancy_prior": round(float(sy["vacancy_rate_pct_q4_survey_same_year"]), 2),
            "readm_avg": round(float(f["readmission_30d_pct_annual_avg"]), 3),
            "los_avg": round(float(f["avg_length_of_stay_days_annual_avg"]), 3),
            "staffing_ratio": round(float(lag[(lag["system_id"] == sid) & (lag["year"] == yr)]
                                          ["clinical_staffing_ratio_prior_year_q4_survey"].iloc[0]), 4),
            "composite_z": round(float(f["composite_z_equal_weights_0_25_each"]), 4),
            "score": round(float(f["fragility_waste_score_0_100_global_minmax_rescale"]), 2),
            "rank_overall": int(f["fragility_rank_overall_1_is_worst"]),
            "quadrant_income_readm": fr[(fr["system_id"] == sid) & (fr["year"] == yr)][
                "quadrant_readmission_30d_pct_annual_avg_income_median"].iloc[0],
        })
    data["golden_records"] = golden_rows

    # Chart dimensions
    from PIL import Image
    charts = {}
    for f in ["fig1_elasticity_by_healthcare_model.png", "fig2_elasticity_by_income_group.png",
              "fig3_spending_efficiency_frontier.png"]:
        p = os.path.join(output_dir, "charts", f)
        if os.path.exists(p):
            im = Image.open(p)
            charts[f] = {"w": im.size[0], "h": im.size[1]}
    data["charts"] = charts

    # Peer archetypes (Spec 5.5, optional): rule-based, thresholds stated
    # inputs: headline (income-median) readmission-axis quadrant + global fragility score
    P90 = data["summary"]["fragility"]["p90_threshold"]
    P10 = data["summary"]["fragility"]["p10_threshold"]
    fm = fr.merge(frag[["system_id", "year", "fragility_waste_score_0_100_global_minmax_rescale"]]
                  .rename(columns={"fragility_waste_score_0_100_global_minmax_rescale": "score"}),
                  on=["system_id", "year"], how="left")
    qcol = "quadrant_readmission_30d_pct_annual_avg_income_median"

    def archetype(r):
        q, s = r[qcol], r["score"]
        if q == "Lean / Resilient" and s <= P10:
            return "Resilient & Efficient"
        if q == "High-Spend High-Waste" and s >= P90:
            return "High-Spend High-Waste"
        if q == "Low-Spend Strained" and s >= P90:
            return "Under-Resourced & Strained"
        return "Mixed / Recovering"

    fm["archetype"] = fm.apply(archetype, axis=1)
    arch_counts = fm["archetype"].value_counts().to_dict()
    data["archetypes"] = {
        "thresholds": {"p10_score": P10, "p90_score": P90,
                       "quadrant_basis": "income-median benchmark, readmission axis (headline)"},
        "counts": {k: int(v) for k, v in arch_counts.items()},
        "examples": {a: fm[fm["archetype"] == a]
                     .sort_values("score", ascending=(a == "Resilient & Efficient"))
                     .head(5)[["system_name", "country_name", "year", "score"]]
                     .assign(score=lambda x: x["score"].round(2))
                     .to_dict(orient="records")
                     for a in arch_counts.keys()},
    }

    out_path = os.path.join(output_dir, "report_data.json")
    with open(out_path, "w", encoding="utf-8") as fp:
        json.dump(data, fp, indent=1, sort_keys=True)
    print("report_data.json written:", os.path.getsize(out_path), "bytes")
    print("keys:", sorted(data.keys()))
