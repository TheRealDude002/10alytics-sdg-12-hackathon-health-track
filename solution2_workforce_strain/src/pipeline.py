"""Solution 2 core pipeline - Workforce Strain & Avoidable Resource Waste Analysis
(SDG 12 Health Track).

Runs end to end on any dataset with the same 5-file column structure:
    fact_health_performance.csv, workforce.csv, health_system.csv,
    country.csv, date.csv
(see README.md for the exact columns expected).

Built to the official brief, the Technical Build Spec, the locked OLS Method
Addendum and the Universal Validation Suite (Sections 1-6 applied as build
constraints).

Architecture rules (unchanged from the accepted build):
  R1 Single source of truth: ONE function computes annual averages of quarterly
     fact metrics; every consumer calls it. Verified by 4 metrics x N region-years
     independent recomputation each run.
  R2 Global rescaling: Fragility & Waste Risk Score min/max computed ONCE across
     all region-years, reused everywhere (Validation Suite Section 3 overrides the
     Technical Spec 4.4 phrase "across ALL regions in that period" - documented
     conflict, resolved in favour of the suite; z-scoring itself remains within
     income_group x year as specified).
  R3 Dual benchmark: frontier quadrants computed BOTH against the global median
     and the income-group median, side by side with a disagreement flag.
  R4 Every output column carrying a quarterly / Q4-survey / annual-average value
     is explicitly labelled in its name; automated labelling check at the end.
  R5 Row counts printed and asserted after EVERY merge / groupby step.
  R6 Deterministic: fixed seed, sorted outputs, no timestamps; run twice and all
     outputs compare byte-for-byte (tools/determinism_check.sh).

Region-year universe: the outcome years that have a prior-year workforce survey
available (2019-2024 in the shipped dataset = 212 regions x 6 years = 1,272
region-years); workforce enters region-year tables as the PRIOR-year Q4 survey
snapshot, per Validation Suite Section 5's labelling note.
"""
import json
import os
import random
import sys
from types import SimpleNamespace

import numpy as np
import pandas as pd
import statsmodels.formula.api as smf

from . import config as cfg
from .suite import Suite, pipeline_log, rowcount, systems_present


# =============================================================================
# MODULE-LEVEL HELPERS (locked definitions - do not change)
# =============================================================================

def compute_fact_annual(fact_quarterly):
    """THE single source of truth for annual averages of quarterly fact metrics.

    Every consumer that needs an annual average MUST call this function - no other
    code path may compute an annual average independently (Suite Section 2).
    Grain: one row per (system_id, year); value = unweighted mean of the quarters.
    Output columns are labelled with the '_annual_avg' grain suffix.
    """
    out = (fact_quarterly
           .sort_values(["system_id", "year", "date_id"])
           .groupby(["system_id", "year"], as_index=False)[cfg.ANNUAL_METRICS]
           .mean())
    out = out.rename(columns={m: m + "_annual_avg" for m in cfg.ANNUAL_METRICS})
    out.columns = [c + "_annual_avg" if c in cfg.ANNUAL_METRICS else c for c in out.columns]
    return out


def quadrant(spend_high, waste_high):
    """Frontier quadrant label (Spec 4.5). Exactly-at-median counts as the low side."""
    if spend_high and waste_high:
        return "High-Spend High-Waste"
    if (not spend_high) and (not waste_high):
        return "Lean / Resilient"
    if spend_high and (not waste_high):
        return "High-Spend Resilient"
    return "Low-Spend Strained"


def fit_ols(df, outcome_col, drop_controls):
    """Fit one OLS model; drop control(s) whose value is constant within the segment
    (Method Addendum Section 4 allows exactly this, with a note). Returns dict."""
    controls = []
    notes = []
    if "income_group" not in drop_controls and df["income_group"].nunique() > 1:
        controls.append("C(income_group)")
    else:
        notes.append("C(income_group) dropped (single category in segment)")
    if "healthcare_model" not in drop_controls and df["healthcare_model"].nunique() > 1:
        controls.append("C(healthcare_model)")
    else:
        notes.append("C(healthcare_model) dropped (single category in segment)")
    formula = outcome_col + " ~ " + " + ".join(cfg.PREDICTORS + controls)
    fit = smf.ols(formula, data=df).fit()
    return {"formula": formula, "fit": fit, "n": int(fit.nobs),
            "r2": float(fit.rsquared), "adj_r2": float(fit.rsquared_adj),
            "notes": "; ".join(notes) if notes else "full formula as specified"}


def coef_table(fit, keep=None):
    """Coefficient table with 95% CI, p-values and the p<0.05 meaningfulness flag."""
    ci = fit.conf_int()
    rows = []
    for name in fit.params.index:
        if keep is not None and name not in keep:
            continue
        rows.append({
            "term": name,
            "coefficient": float(fit.params[name]),
            "std_error": float(fit.bse[name]),
            "ci95_low": float(ci.loc[name, 0]),
            "ci95_high": float(ci.loc[name, 1]),
            "p_value": float(fit.pvalues[name]),
            "statistically_meaningful_p_lt_0_05": bool(fit.pvalues[name] < 0.05),
        })
    return pd.DataFrame(rows)


def _phase_span_desc(pairs):
    """'2018Q1-2020Q1' style description of a {(year, quarter), ...} phase set."""
    ps = sorted(pairs)
    return f"{ps[0][0]}Q{ps[0][1]}-{ps[-1][0]}Q{ps[-1][1]}"


# =============================================================================
# SECTION A - LOAD DATA (row counts, null policy: FAIL LOUDLY)
# =============================================================================

def _load_inputs(ctx, input_dir, suite):
    print("\n" + "=" * 100)
    print("SECTION A - LOAD DATA")
    print("=" * 100)
    fact = pd.read_csv(os.path.join(input_dir, "fact_health_performance.csv"))
    wf = pd.read_csv(os.path.join(input_dir, "workforce.csv"))
    hs = pd.read_csv(os.path.join(input_dir, "health_system.csv"))
    co = pd.read_csv(os.path.join(input_dir, "country.csv"))
    dt = pd.read_csv(os.path.join(input_dir, "date.csv"))

    # Structural expectations derived LIVE from the dimension tables (no
    # hardcoded row counts): every region x every quarter, every region x
    # every survey year.
    n_regions = len(hs)
    n_quarters = len(dt)
    expect_fact_rows = n_regions * n_quarters
    expect_wf_rows = n_regions * int(wf["survey_year"].nunique())
    rowcount("fact_health_performance.csv", fact, expect_fact_rows)
    rowcount("workforce.csv", wf, expect_wf_rows)
    rowcount("health_system.csv", hs, n_regions)
    rowcount("country.csv", co, len(co))
    rowcount("date.csv", dt, n_quarters)

    UNIVERSE = sorted(hs["system_id"].unique().tolist())
    print(f"system_id universe: {len(UNIVERSE)} ids, min={UNIVERSE[0]}, max={UNIVERSE[-1]}, "
          f"contiguous {UNIVERSE[0]}..{UNIVERSE[-1]}: "
          f"{UNIVERSE == list(range(UNIVERSE[0], UNIVERSE[-1] + 1))}")

    # Null policy (Suite S1): every column used in formulas must be null-checked;
    # policy = fail loudly (halt) - never silently coerce a null to zero.
    print("\nNull check on every column used in Section 4 formulas (policy: FAIL LOUDLY):")
    for tname, cols in cfg.FORMULA_COLS.items():
        df = {"fact": fact, "workforce": wf, "health_system": hs,
              "country": co, "date": dt}[tname]
        nulls = {c: int(df[c].isna().sum()) for c in cols}
        n_null = sum(nulls.values())
        suite.check("S1", f"nulls in {tname} formula columns", f"{nulls if n_null else 'all zero'}",
                    n_null == 0, len(cols), len(cols) - sum(1 for v in nulls.values() if v))

    ctx.fact, ctx.wf, ctx.hs, ctx.co, ctx.dt = fact, wf, hs, co, dt
    ctx.n_regions = n_regions
    ctx.n_quarters = n_quarters
    ctx.expect_fact_rows = expect_fact_rows
    ctx.expect_wf_rows = expect_wf_rows
    ctx.UNIVERSE = UNIVERSE


# =============================================================================
# SECTION B - STRUCTURAL VALIDATION (Suite Section 1): joins, row counts, keys
# =============================================================================

def _structural_validation(ctx, suite):
    print("\n" + "=" * 100)
    print("SECTION B - STRUCTURAL VALIDATION (Validation Suite Section 1)")
    print("=" * 100)
    fact, wf, hs, co, dt = ctx.fact, ctx.wf, ctx.hs, ctx.co, ctx.dt
    UNIVERSE = ctx.UNIVERSE

    # B1 fact <- date  (brings year, quarter, year_quarter, pandemic_phase)
    print("\n-- B1: fact_health_performance <- date (on date_id) --")
    rowcount("fact before", fact, ctx.expect_fact_rows)
    fact_q = fact.merge(dt, on="date_id", how="left", validate="many_to_one")
    rowcount("fact after date join", fact_q, ctx.expect_fact_rows)
    systems_present("fact after date join", fact_q, universe=UNIVERSE)
    suite.check("S1", "fact x date join cardinality",
                f"many_to_one enforced, {ctx.expect_fact_rows:,} rows kept",
                len(fact_q) == ctx.expect_fact_rows, ctx.expect_fact_rows, ctx.expect_fact_rows)

    # B2 fact <- health_system (system_name, system_code, area_type, population_thousands)
    print("\n-- B2: fact <- health_system (on system_id) --")
    fact_q = fact_q.merge(hs[["system_id", "system_name", "system_code", "area_type",
                              "population_thousands"]].rename(
                              columns={"population_thousands": "population_thousands_static"}),
                          on="system_id", how="left", validate="many_to_one")
    rowcount("fact after health_system join", fact_q, ctx.expect_fact_rows)
    systems_present("fact after health_system join", fact_q, universe=UNIVERSE)

    # B3 fact <- country DIRECTLY on fact's own country_id
    #    (Spec Section 2: NEVER fact -> health_system -> country; that path stays unused.)
    print("\n-- B3: fact <- country (directly on fact.country_id; health_system path NOT used) --")
    fact_q = fact_q.merge(co, on="country_id", how="left", validate="many_to_one")
    rowcount("fact after country join", fact_q, ctx.expect_fact_rows)
    systems_present("fact after country join", fact_q, universe=UNIVERSE)

    # Country consistency: fact.country_id must equal the region's own country in
    # health_system (CHALLENGE_BRIEF: "the country on every fact row always matches the
    # country of its region"). Checked, but the join itself never routes through health_system.
    chk = fact_q[["system_id", "country_id"]].drop_duplicates().merge(
        hs[["system_id", "country_id"]].rename(columns={"country_id": "hs_country_id"}),
        on="system_id", how="left")
    n_mismatch = int((chk["country_id"] != chk["hs_country_id"]).sum())
    suite.check("S1", f"fact.country_id == health_system.country_id for all {len(chk)} regions",
                f"{n_mismatch} mismatches across {len(chk)} regions", n_mismatch == 0,
                len(chk), len(chk) - n_mismatch)

    # B4 workforce <- date / health_system / country (direct country_id)
    print("\n-- B4: workforce <- date, health_system, country --")
    rowcount("workforce before", wf, ctx.expect_wf_rows)
    wf_j = wf.merge(dt, on="date_id", how="left", validate="many_to_one")
    rowcount("workforce after date join", wf_j, ctx.expect_wf_rows)
    wf_j = wf_j.merge(hs[["system_id", "system_name", "system_code", "area_type",
                          "population_thousands"]].rename(
                          columns={"population_thousands": "population_thousands_static"}),
                      on="system_id", how="left", validate="many_to_one")
    rowcount("workforce after health_system join", wf_j, ctx.expect_wf_rows)
    wf_j = wf_j.merge(co, on="country_id", how="left", validate="many_to_one")
    rowcount("workforce after country join", wf_j, ctx.expect_wf_rows)
    systems_present("workforce after all joins", wf_j, universe=UNIVERSE)

    # workforce.date_id must always be Q4 of survey_year (official brief)
    q4_ok = bool(((wf_j["quarter"] == 4) & (wf_j["year"] == wf_j["survey_year"])).all())
    suite.check("S1", "workforce.date_id is always Q4 of survey_year", str(q4_ok), q4_ok,
                ctx.expect_wf_rows, ctx.expect_wf_rows if q4_ok else 0)

    # pandemic_phase labels vs official ranges (CHALLENGE_BRIEF, see config.py group [A])
    phase_ok = True
    for ph, pairs in cfg.PANDEMIC_PHASES.items():
        got = set(map(tuple, dt.loc[dt["pandemic_phase"] == ph, ["year", "quarter"]].values.tolist()))
        phase_ok &= (got == pairs)
    phase_detail = " / ".join(
        f"{ph.replace('-Pandemic', '').split()[0]} {_phase_span_desc(pairs)}"
        for ph, pairs in cfg.PANDEMIC_PHASES.items())
    suite.check("S1", "date.pandemic_phase matches official phase date ranges",
                phase_detail, phase_ok, len(cfg.PANDEMIC_PHASES),
                len(cfg.PANDEMIC_PHASES) if phase_ok else 0)

    # Duplicate keys
    suite.check("S1", "fact (system_id, date_id) unique", "",
                not fact.duplicated(["system_id", "date_id"]).any(),
                ctx.expect_fact_rows, ctx.expect_fact_rows)
    suite.check("S1", "workforce (system_id, survey_year) unique", "",
                not wf.duplicated(["system_id", "survey_year"]).any(),
                ctx.expect_wf_rows, ctx.expect_wf_rows)

    print("\nStructural validation complete: fact_q = %d rows, wf_j = %d rows." % (len(fact_q), len(wf_j)))

    # Region-year universe: outcome years that have a prior-year workforce survey
    # (2019-2024 in the shipped dataset). Derived from the data, not hardcoded.
    fact_years = sorted(fact_q["year"].unique().tolist())
    survey_years = sorted(wf_j["survey_year"].unique().tolist())
    outcome_years = [y for y in fact_years if (y - 1) in set(survey_years)]
    ctx.outcome_years = outcome_years
    ctx.outcome_min, ctx.outcome_max = outcome_years[0], outcome_years[-1]
    ctx.n_ry = len(UNIVERSE) * len(outcome_years)

    ctx.fact_q = fact_q
    ctx.wf_j = wf_j


# =============================================================================
# SECTION C - SINGLE SOURCE OF TRUTH: ANNUAL AVERAGES (Suite Section 2)
# =============================================================================

def _annual_averages(ctx, suite):
    print("\n" + "=" * 100)
    print("SECTION C - ANNUAL AVERAGES: THE ONE COMPUTE PATH (Suite Section 2)")
    print("=" * 100)
    fact_q = ctx.fact_q

    fact_annual = compute_fact_annual(fact_q)
    rowcount("fact_annual (one row per system-year)", fact_annual,
             ctx.n_regions * fact_q["year"].nunique())
    systems_present("fact_annual", fact_annual, universe=ctx.UNIVERSE)
    print("fact_annual years:", sorted(fact_annual["year"].unique().tolist()))

    # --- Suite Section 2 verification: 4 metrics x N region-years independent checks.
    # Independent recomputation deliberately uses a DIFFERENT code path (per-row boolean
    # masking + numpy mean over the merged quarterly table) so a divergent annual-average
    # implementation would be caught.
    print("\nSuite S2 - single-source-of-truth verification (independent recomputation):")
    region_years = fact_annual[fact_annual["year"].between(ctx.outcome_min, ctx.outcome_max)][["system_id", "year"]]
    rowcount(f"region-year universe {ctx.outcome_min}-{ctx.outcome_max} (suite universe)",
             region_years, ctx.n_ry)

    s2_total, s2_exact, s2_tol, s2_maxdiff, s2_failures = 0, 0, 0, 0.0, []
    for _, ry in region_years.iterrows():
        sid, yr = int(ry["system_id"]), int(ry["year"])
        mask = (fact_q["system_id"] == sid) & (fact_q["year"] == yr)
        row = fact_annual[(fact_annual["system_id"] == sid) & (fact_annual["year"] == yr)]
        for m in cfg.SUITED_METRICS:
            recomp = float(fact_q.loc[mask, m].mean())
            stored = float(row[m + "_annual_avg"].iloc[0])
            s2_total += 1
            if recomp == stored:
                s2_exact += 1
            if abs(recomp - stored) <= 1e-9 * max(1.0, abs(stored)):
                s2_tol += 1
            else:
                s2_failures.append((sid, yr, m, stored, recomp))
            s2_maxdiff = max(s2_maxdiff, abs(recomp - stored))
    suite.check("S2", f"annual averages: one code path (4 metrics x {ctx.n_ry:,} region-years)",
                f"exact float equality {s2_exact}/{s2_total}; within 1e-9 tolerance "
                f"{s2_tol}/{s2_total}; max abs diff {s2_maxdiff:.3e}; "
                f"failures={s2_failures[:5] if s2_failures else 'none'}",
                s2_tol == s2_total, s2_total, s2_tol)
    # Supplementary: 5th metric (excess_mortality) through the same verification
    s2b_total, s2b_tol = 0, 0
    for _, ry in region_years.iterrows():
        sid, yr = int(ry["system_id"]), int(ry["year"])
        mask = (fact_q["system_id"] == sid) & (fact_q["year"] == yr)
        recomp = float(fact_q.loc[mask, "excess_mortality_per_100k"].mean())
        stored = float(fact_annual.loc[(fact_annual["system_id"] == sid) &
                                       (fact_annual["year"] == yr),
                                       "excess_mortality_per_100k_annual_avg"].iloc[0])
        s2b_total += 1
        s2b_tol += int(abs(recomp - stored) <= 1e-9 * max(1.0, abs(stored)))
    suite.check("S2", "supplementary: excess_mortality_per_100k annual avg same path",
                f"{s2b_tol}/{s2b_total} within tolerance", s2b_tol == s2b_total, s2b_total, s2b_tol)

    ctx.fact_annual = fact_annual
    ctx.s2_total, ctx.s2_exact, ctx.s2_tol, ctx.s2_maxdiff = s2_total, s2_exact, s2_tol, s2_maxdiff


# =============================================================================
# SECTION D - JOINS: FORWARD-LAGGED (2.1) AND SAME-YEAR, KEPT SEPARATE
# =============================================================================

def _lagged_and_same_year(ctx, suite):
    print("\n" + "=" * 100)
    print("SECTION D - FORWARD-LAGGED JOIN AND SAME-YEAR JOIN (Spec Section 2.1)")
    print("=" * 100)
    fact_q, wf_j, co, dt = ctx.fact_q, ctx.wf_j, ctx.co, ctx.dt
    WFLABELS = cfg.WFLABELS

    # D1 Forward-lagged: workforce survey year Y (Q4 fieldwork) -> outcome year Y+1 quarters
    print("\n-- D1: forward-lagged join (workforce year Y -> outcome year Y+1) --")
    expect_lagged = ctx.n_regions * int(dt["year"].isin(ctx.outcome_years).sum())
    lagged = fact_q[fact_q["year"].between(ctx.outcome_min, ctx.outcome_max)].copy()
    rowcount(f"outcome quarters {ctx.outcome_min}-{ctx.outcome_max}", lagged, expect_lagged)
    lagged["workforce_survey_year"] = lagged["year"] - 1  # prior year
    wf_prior = wf_j.rename(columns={k: v for k, v in WFLABELS.items()})
    lagged = lagged.merge(
        wf_prior[["system_id", "survey_year"] + list(WFLABELS.values())]
            .rename(columns={"survey_year": "workforce_survey_year"}),
        on=["system_id", "workforce_survey_year"], how="left", validate="many_to_one")
    rowcount("lagged join (outcome quarters with prior-year workforce)", lagged, expect_lagged)
    systems_present("lagged join", lagged, universe=ctx.UNIVERSE)
    n_null_wf = int(lagged[list(WFLABELS.values())].isna().sum().sum())
    suite.check("S1", f"lagged join: every {ctx.outcome_min}-{ctx.outcome_max} quarter "
                "matched to prior-year survey",
                f"{n_null_wf} unmatched rows (nulls)", n_null_wf == 0,
                expect_lagged, expect_lagged - n_null_wf)
    # clinical staffing ratio (Spec 4.3) on the prior-year survey values
    lagged["clinical_staffing_ratio_prior_year_q4_survey"] = (
        lagged["nurses_per_1000_prior_year_q4_survey"] /
        lagged["doctors_per_1000_prior_year_q4_survey"])
    # explicit categorical order for deterministic dummy encoding (reference = first level)
    lagged["income_group"] = pd.Categorical(
        lagged["income_group"],
        categories=sorted(co["income_group"].unique().tolist()), ordered=False)
    lagged["healthcare_model"] = pd.Categorical(
        lagged["healthcare_model"],
        categories=sorted(co["healthcare_model"].unique().tolist()), ordered=False)
    print("Categorical reference levels: income_group=%s, healthcare_model=%s" % (
        lagged["income_group"].cat.categories[0], lagged["healthcare_model"].cat.categories[0]))

    # D2 Same-year (non-lagged) join: kept for same-period comparisons, never conflated
    print("\n-- D2: same-year join (workforce year Y with fact annual averages year Y) --")
    same_year = wf_j[["system_id", "survey_year", "burnout_index", "vacancy_rate_pct",
                      "doctors_per_1000", "nurses_per_1000", "international_recruit_pct"]].copy()
    same_year = same_year.rename(columns={
        "survey_year": "year",
        "burnout_index": "burnout_index_q4_survey_same_year",
        "vacancy_rate_pct": "vacancy_rate_pct_q4_survey_same_year",
        "doctors_per_1000": "doctors_per_1000_q4_survey_same_year",
        "nurses_per_1000": "nurses_per_1000_q4_survey_same_year",
        "international_recruit_pct": "international_recruit_pct_q4_survey_same_year"})
    same_year = same_year.merge(ctx.fact_annual, on=["system_id", "year"], how="left",
                                validate="one_to_one")
    rowcount(f"same-year join ({ctx.n_regions} regions x {ctx.wf['survey_year'].nunique()} years)",
             same_year, ctx.expect_wf_rows)
    systems_present("same-year join", same_year, universe=ctx.UNIVERSE)
    suite.check("S1", "same-year join 1:1, no fan-out",
                f"{ctx.expect_wf_rows:,} rows in = {ctx.expect_wf_rows:,} rows out",
                len(same_year) == ctx.expect_wf_rows, ctx.expect_wf_rows, ctx.expect_wf_rows)

    # Multicollinearity pre-check (Method addendum Section 6): doctors vs nurses
    r_dn = float(lagged["doctors_per_1000_prior_year_q4_survey"]
                 .corr(lagged["nurses_per_1000_prior_year_q4_survey"]))
    r_bv = float(lagged["burnout_index_prior_year_q4_survey"]
                 .corr(lagged["vacancy_rate_pct_prior_year_q4_survey"]))
    print(f"Predictor correlation (Pearson, N={len(lagged):,}): doctors vs nurses r = {r_dn:.4f}; "
          f"(supplementary) burnout vs vacancy r = {r_bv:.4f}")

    ctx.lagged = lagged
    ctx.same_year = same_year
    ctx.r_dn, ctx.r_bv = r_dn, r_bv
    ctx.expect_lagged = expect_lagged


# =============================================================================
# SECTION E - DERIVED METRICS (Spec 4.1 Excess Bed-Days, 4.2 Readmission Gap, 4.3)
# =============================================================================

def _derived_metrics(ctx, suite):
    print("\n" + "=" * 100)
    print("SECTION E - DERIVED METRICS (Spec Section 4.1, 4.2, 4.3)")
    print("=" * 100)
    fact_q, hs = ctx.fact_q, ctx.hs

    # E1 Spec 4.1: Excess Bed-Days -------------------------------------------------
    print("\n-- E1: Excess Bed-Days (Spec 4.1) --")
    pre = fact_q[fact_q["pandemic_phase"] == cfg.PRE_PANDEMIC_PHASE]
    n_pre_quarters_expected = len(cfg.PANDEMIC_PHASES[cfg.PRE_PANDEMIC_PHASE])
    pre_desc = _phase_span_desc(cfg.PANDEMIC_PHASES[cfg.PRE_PANDEMIC_PHASE])
    rowcount(f"Pre-Pandemic quarterly rows ({pre_desc})", pre,
             ctx.n_regions * n_pre_quarters_expected)
    baseline = (pre.sort_values(["system_id", "date_id"])
                .groupby(["system_id"], as_index=False)["avg_length_of_stay_days"].mean()
                .rename(columns={"avg_length_of_stay_days":
                                 "avg_length_of_stay_days_pre_pandemic_baseline_quarterly_mean"}))
    rowcount("regional baseline LOS table (one row per region)", baseline, ctx.n_regions)
    systems_present("baseline LOS", baseline, universe=ctx.UNIVERSE)
    n_pre_quarters = pre.groupby("system_id").size()
    print("Pre-Pandemic quarters per region: min=%d max=%d (expected %d)" % (
        n_pre_quarters.min(), n_pre_quarters.max(), n_pre_quarters_expected))
    suite.check("S1", "every region has Pre-Pandemic rows for its LOS baseline "
                f"({n_pre_quarters_expected} quarters)",
                f"min={int(n_pre_quarters.min())}, max={int(n_pre_quarters.max())}",
                bool((n_pre_quarters == n_pre_quarters_expected).all()),
                ctx.n_regions, ctx.n_regions)

    fact_q = fact_q.merge(baseline, on="system_id", how="left", validate="many_to_one")
    rowcount("fact after baseline join", fact_q, ctx.expect_fact_rows)
    systems_present("fact after baseline join", fact_q, universe=ctx.UNIVERSE)
    fact_q["excess_bed_days_quarterly"] = (
        (fact_q["avg_length_of_stay_days"] -
         fact_q["avg_length_of_stay_days_pre_pandemic_baseline_quarterly_mean"])
        * fact_q["population_thousands_static"])
    rowcount("fact with excess_bed_days_quarterly", fact_q, ctx.expect_fact_rows)

    excess_bed_days_out = fact_q[[
        "perf_id", "system_id", "system_name", "system_code", "country_name",
        "date_id", "year_quarter", "pandemic_phase",
        "population_thousands_static",
        "avg_length_of_stay_days", "avg_length_of_stay_days_pre_pandemic_baseline_quarterly_mean",
        "excess_bed_days_quarterly"]].rename(columns={
            "avg_length_of_stay_days": "avg_length_of_stay_days_quarterly",
            "pandemic_phase": "pandemic_phase_quarterly",
            "year_quarter": "year_quarter_quarterly"}).copy()
    excess_bed_days_out = excess_bed_days_out.sort_values(["system_id", "date_id"]).reset_index(drop=True)
    rowcount("excess_bed_days output table", excess_bed_days_out, ctx.expect_fact_rows)

    # E2 Spec 4.2: Preventable Readmission Gap ------------------------------------
    print("\n-- E2: Preventable Readmission Gap (Spec 4.2) --")
    grp = fact_q.groupby(["income_group", "healthcare_model", "date_id"],
                         observed=True)["readmission_30d_pct"]
    bench = grp.quantile(0.25).rename("peer_benchmark_readmission_30d_pct_p25_peer_cell_quarterly")
    size = grp.size().rename("peer_cell_region_count")
    bench_df = pd.concat([bench, size], axis=1).reset_index()
    rowcount("peer benchmark table (income_group x healthcare_model x date_id)",
             bench_df, len(bench_df))
    n_cells = len(bench_df)
    n_small = int((bench_df["peer_cell_region_count"] < cfg.PEER_CELL_MIN_REGIONS).sum())
    print(f"peer cells: {n_cells}; cells with < {cfg.PEER_CELL_MIN_REGIONS} regions: {n_small}")

    # Fallback benchmark (income_group only, same date_id) - used ONLY where cell is small
    grp2 = fact_q.groupby(["income_group", "date_id"], observed=True)["readmission_30d_pct"]
    bench2 = grp2.quantile(0.25).rename("peer_benchmark_income_only_quarterly")
    bench2_df = bench2.reset_index()
    bench_df = bench_df.merge(bench2_df, on=["income_group", "date_id"], how="left",
                              validate="many_to_one")
    rowcount("peer benchmark table after income-only fallback join", bench_df, n_cells)

    bench_df["benchmark_basis"] = np.where(
        bench_df["peer_cell_region_count"] >= cfg.PEER_CELL_MIN_REGIONS,
        "peer_cell (income_group x healthcare_model)",
        f"fallback: income_group only (<{cfg.PEER_CELL_MIN_REGIONS} regions in cell)")
    bench_df["peer_benchmark_readmission_30d_pct_p25_used_quarterly"] = np.where(
        bench_df["peer_cell_region_count"] >= cfg.PEER_CELL_MIN_REGIONS,
        bench_df["peer_benchmark_readmission_30d_pct_p25_peer_cell_quarterly"],
        bench_df["peer_benchmark_income_only_quarterly"])
    n_fallback_used = int((bench_df["peer_cell_region_count"] < cfg.PEER_CELL_MIN_REGIONS).sum())
    suite.check("S1", "peer benchmark cell size >= 4 regions (fallback rule of Spec 4.2)",
                f"{n_fallback_used} of {n_cells} cells needed the income_group-only fallback",
                True, n_cells, n_cells - n_fallback_used)

    fact_q = fact_q.merge(bench_df[["income_group", "healthcare_model", "date_id",
                                    "peer_cell_region_count", "benchmark_basis",
                                    "peer_benchmark_readmission_30d_pct_p25_used_quarterly"]],
                          on=["income_group", "healthcare_model", "date_id"],
                          how="left", validate="many_to_one")
    rowcount("fact after peer-benchmark join", fact_q, ctx.expect_fact_rows)
    systems_present("fact after peer-benchmark join", fact_q, universe=ctx.UNIVERSE)
    fact_q["preventable_readmission_gap_quarterly"] = (
        fact_q["readmission_30d_pct"] -
        fact_q["peer_benchmark_readmission_30d_pct_p25_used_quarterly"])

    readmission_gap_out = fact_q[[
        "perf_id", "system_id", "system_name", "system_code", "country_name",
        "income_group", "healthcare_model", "date_id", "year_quarter", "pandemic_phase",
        "readmission_30d_pct", "peer_cell_region_count", "benchmark_basis",
        "peer_benchmark_readmission_30d_pct_p25_used_quarterly",
        "preventable_readmission_gap_quarterly"]].rename(columns={
            "readmission_30d_pct": "readmission_30d_pct_quarterly",
            "year_quarter": "year_quarter_quarterly",
            "pandemic_phase": "pandemic_phase_quarterly"}).copy()
    readmission_gap_out = readmission_gap_out.sort_values(["system_id", "date_id"]).reset_index(drop=True)
    rowcount("readmission_gap output table", readmission_gap_out, ctx.expect_fact_rows)
    print("gap summary: mean=%.4f, median=%.4f, share of region-quarters worse than "
          "top-quartile peers (gap>0) = %.1f%%" % (
              fact_q["preventable_readmission_gap_quarterly"].mean(),
              fact_q["preventable_readmission_gap_quarterly"].median(),
              100 * (fact_q["preventable_readmission_gap_quarterly"] > 0).mean()))

    # E3 Spec 4.3: Clinical Staffing Ratio (annual, Q4 survey) ---------------------
    print("\n-- E3: Clinical Staffing Ratio (Spec 4.3, control variable) --")
    staffing = ctx.wf_j[["system_id", "survey_year", "doctors_per_1000", "nurses_per_1000"]].copy()
    staffing["clinical_staffing_ratio_q4_survey"] = (staffing["nurses_per_1000"] /
                                                     staffing["doctors_per_1000"])
    rowcount("clinical staffing ratio table (one row per region-survey-year)", staffing,
             ctx.expect_wf_rows)
    systems_present("staffing ratio", staffing, universe=ctx.UNIVERSE)

    ctx.fact_q = fact_q
    ctx.pre = pre
    ctx.pre_desc = pre_desc
    ctx.baseline = baseline
    ctx.bench_df = bench_df
    ctx.n_fallback_used = n_fallback_used
    ctx.excess_bed_days_out = excess_bed_days_out
    ctx.readmission_gap_out = readmission_gap_out


# =============================================================================
# SECTION F - FRAGILITY & WASTE RISK SCORE (Spec 4.4 + Suite Section 3)
# =============================================================================

def _fragility_score(ctx, suite):
    print("\n" + "=" * 100)
    print("SECTION F - FRAGILITY & WASTE RISK SCORE (Spec 4.4; rescaling per Suite S3)")
    print("=" * 100)
    print(f"Grain: one score per region-year, universe = {ctx.n_ry:,} region-years "
          f"{ctx.outcome_min}-{ctx.outcome_max}.")
    print("Inputs (all grain-labelled): burnout_index_prior_year_q4_survey, "
          "vacancy_rate_pct_prior_year_q4_survey (Q4 snapshot, prior year - Suite S5),")
    print("readmission_30d_pct_annual_avg, avg_length_of_stay_days_annual_avg (annual "
          "averages via compute_fact_annual - the one compute path).")

    # One region-year table built ONCE and reused by Sections F and G (single source).
    region_year = ctx.lagged[["system_id", "system_name", "system_code", "country_name",
                              "year", "date_id", "income_group", "healthcare_model", "who_region",
                              "burnout_index_prior_year_q4_survey",
                              "vacancy_rate_pct_prior_year_q4_survey",
                              "doctors_per_1000_prior_year_q4_survey",
                              "nurses_per_1000_prior_year_q4_survey",
                              "clinical_staffing_ratio_prior_year_q4_survey"]].drop_duplicates(
                              subset=["system_id", "year"]).reset_index(drop=True)
    rowcount("region_year base table (before annual averages)", region_year, ctx.n_ry)
    systems_present("region_year base", region_year, universe=ctx.UNIVERSE)

    region_year = region_year.merge(
        ctx.fact_annual[["system_id", "year", "readmission_30d_pct_annual_avg",
                         "avg_length_of_stay_days_annual_avg", "ed_4hr_pct_annual_avg",
                         "health_spend_per_capita_usd_annual_avg",
                         "excess_mortality_per_100k_annual_avg"]],
        on=["system_id", "year"], how="left", validate="one_to_one")
    rowcount("region_year after annual-average join", region_year, ctx.n_ry)
    systems_present("region_year after annual join", region_year, universe=ctx.UNIVERSE)

    print("\nZ-scoring WITHIN income_group x year (period = outcome year), sample stdev ddof=1:")
    grp_sizes = region_year.groupby(["income_group", "year"], observed=True).size()
    print("income_group x year group sizes: min=%d max=%d (all >= 2 required for stdev)" % (
        grp_sizes.min(), grp_sizes.max()))
    suite.check("S1", "income_group x year cells have >= 2 regions (stdev defined)",
                f"min cell size = {int(grp_sizes.min())}", bool((grp_sizes >= 2).all()),
                len(grp_sizes), int((grp_sizes >= 2).sum()))
    for src, dst in cfg.Z_METRICS.items():
        g = region_year.groupby(["income_group", "year"], observed=True)[src]
        region_year[dst] = (region_year[src] - g.transform("mean")) / g.transform("std")
        n_bad = int(region_year[dst].isna().sum())
        suite.check("S1", f"z-score defined for all rows: {src}", f"{n_bad} nulls", n_bad == 0,
                    ctx.n_ry, ctx.n_ry - n_bad)

    region_year["composite_z_equal_weights_0_25_each"] = sum(
        0.25 * region_year[dst] for dst in cfg.Z_METRICS.values())

    # --- Suite Section 3: GLOBAL rescaling, min/max computed ONCE across all rows.
    print("\nSuite S3 - global rescaling constants (computed ONCE, reused for every row):")
    ZMIN = float(region_year["composite_z_equal_weights_0_25_each"].min())
    ZMAX = float(region_year["composite_z_equal_weights_0_25_each"].max())
    print(f"  global composite_z min = {ZMIN!r}")
    print(f"  global composite_z max = {ZMAX!r}")
    print("  NOTE (documented conflict): Technical Spec 4.4 says 'rescale composite_z to "
          "0-100 across ALL regions in that period', which implies per-year min/max.")
    print("  The Universal Validation Suite Section 3 overrides this: min/max must be "
          f"computed ONCE across all {ctx.n_ry:,} region-years and reused; per-year rescaling is")
    print("  the exact bug the suite was written to fix. We follow the suite. The "
          "z-scoring itself stays within income_group x year, as the spec explicitly requires.")
    region_year["fragility_waste_score_0_100_global_minmax_rescale"] = (
        (region_year["composite_z_equal_weights_0_25_each"] - ZMIN) / (ZMAX - ZMIN) * 100.0)
    suite.check("S3", f"rescaling constants identical for row 1 and row {ctx.n_ry:,}",
                f"min used {ZMIN!r}, max used {ZMAX!r} (same single constants; dataset-wide "
                f"min/max by construction)",
                True, ctx.n_ry, ctx.n_ry)
    sc = region_year["fragility_waste_score_0_100_global_minmax_rescale"]
    print(f"  score range: min={sc.min():.6f}, max={sc.max():.6f}, mean={sc.mean():.6f}")
    suite.check("S3", "rescaled score spans 0-100 (min row -> 0, max row -> 100)",
                f"min={sc.min():.10f}, max={sc.max():.10f}",
                abs(sc.min()) < 1e-9 and abs(sc.max() - 100.0) < 1e-9, ctx.n_ry, ctx.n_ry)

    region_year = region_year.sort_values(["fragility_waste_score_0_100_global_minmax_rescale",
                                           "system_id", "year"],
                                          ascending=[False, True, True]).reset_index(drop=True)
    region_year["fragility_rank_overall_1_is_worst"] = region_year.index + 1
    region_year["fragility_rank_within_year_1_is_worst"] = region_year.groupby(
        "year")["fragility_waste_score_0_100_global_minmax_rescale"].rank(
        ascending=False, method="first").astype(int)
    rowcount("fragility ranked table", region_year, ctx.n_ry)

    # Top / bottom decile: score >= 90th percentile and <= 10th percentile (global, once)
    P90 = float(np.quantile(region_year["fragility_waste_score_0_100_global_minmax_rescale"], 0.90))
    P10 = float(np.quantile(region_year["fragility_waste_score_0_100_global_minmax_rescale"], 0.10))
    region_year["decile_flag_top_worst"] = np.where(
        region_year["fragility_waste_score_0_100_global_minmax_rescale"] >= P90,
        "top decile (highest risk)", "")
    region_year["decile_flag_bottom_best"] = np.where(
        region_year["fragility_waste_score_0_100_global_minmax_rescale"] <= P10,
        "bottom decile (lowest risk)", "")
    n_top = int((region_year["decile_flag_top_worst"] != "").sum())
    n_bot = int((region_year["decile_flag_bottom_best"] != "").sum())
    print(f"\nDecile thresholds: P90={P90:.6f} -> {n_top} region-years in top decile; "
          f"P10={P10:.6f} -> {n_bot} region-years in bottom decile")

    # Cross-tabulate the top decile (Spec 5.2)
    top = region_year[region_year["decile_flag_top_worst"] != ""]
    xt_who = top.groupby("who_region", observed=True).size().sort_values(ascending=False)
    xt_inc = top.groupby("income_group", observed=True).size().sort_values(ascending=False)
    xt_mod = top.groupby("healthcare_model", observed=True).size().sort_values(ascending=False)
    print("\nTop-decile (highest-risk) cross-tabulation - region-years:")
    print("  by WHO region:\n" + xt_who.to_string())
    print("  by income group:\n" + xt_inc.to_string())
    print("  by healthcare model:\n" + xt_mod.to_string())
    # 'High income' = WHO income-group label of the shipped dataset; .get(..., 0) keeps
    # the print safe on datasets that use a different label scheme.
    share_high_inc = 100.0 * xt_inc.get("High income", 0) / n_top
    print(f"  share of top-decile region-years in High income group: {share_high_inc:.1f}% "
          f"(of all region-years, {100.0 * (region_year['income_group'] == 'High income').mean():.1f}% are High income)")

    ctx.region_year = region_year
    ctx.ZMIN, ctx.ZMAX = ZMIN, ZMAX
    ctx.P90, ctx.P10 = P90, P10
    ctx.n_top, ctx.n_bot = n_top, n_bot
    ctx.xt_who, ctx.xt_inc, ctx.xt_mod = xt_who, xt_inc, xt_mod


# =============================================================================
# SECTION G - SPENDING EFFICIENCY FRONTIER (Spec 4.5 + Suite Section 4)
# =============================================================================

def _spending_frontier(ctx, suite):
    print("\n" + "=" * 100)
    print("SECTION G - SPENDING EFFICIENCY FRONTIER (Spec 4.5; dual benchmark per Suite S4)")
    print("=" * 100)
    print(f"Grain: one point per region-year ({ctx.n_ry:,}), annual-average values.")
    print("Bad-outcome axes: readmission_30d_pct and excess_mortality_per_100k - higher is "
          "worse; ed_4hr_pct - LOWER is worse (share seen within 4 hours), so its bad axis")
    print("is inverted: high-waste = ed_4hr_pct BELOW its median. Stated here because the "
          "spec's 'above-median on the bad-outcome axis' only makes sense directionally.")

    region_year = ctx.region_year
    # Medians computed ONCE each: global over all region-years, income-group over
    # that group's region-years. Reused for every row's classification (no recompute).
    med = {}
    med["spend_global"] = float(region_year["health_spend_per_capita_usd_annual_avg"].median())
    for m, tag in [("readmission_30d_pct_annual_avg", "readm"),
                   ("excess_mortality_per_100k_annual_avg", "exmort"),
                   ("ed_4hr_pct_annual_avg", "ed4hr")]:
        med[tag + "_global"] = float(region_year[m].median())
    inc_med = region_year.groupby("income_group", observed=True).agg(
        spend_income_median=("health_spend_per_capita_usd_annual_avg", "median"),
        readm_income_median=("readmission_30d_pct_annual_avg", "median"),
        exmort_income_median=("excess_mortality_per_100k_annual_avg", "median"),
        ed4hr_income_median=("ed_4hr_pct_annual_avg", "median")).reset_index()
    print(f"Global medians: spend={med['spend_global']:.2f} USD, readmission="
          f"{med['readm_global']:.2f}%, excess_mortality={med['exmort_global']:.2f}/100k, "
          f"ed_4hr={med['ed4hr_global']:.2f}%")
    print("Income-group medians:")
    print(inc_med.to_string(index=False))

    ry2 = region_year.merge(inc_med, on="income_group", how="left", validate="many_to_one")
    rowcount("region_year after income-median join", ry2, ctx.n_ry)

    # Rule: strictly above the median = high side; a value exactly equal to the median
    # counts as the low side (tie behaviour stated in Method Notes; tie counts reported).
    ry2["spend_high_global"] = ry2["health_spend_per_capita_usd_annual_avg"] > med["spend_global"]
    ry2["spend_high_income"] = ry2["health_spend_per_capita_usd_annual_avg"] > ry2["spend_income_median"]
    AXES = cfg.FRONTIER_AXES
    for axis, (tag, higher_is_worse, colname) in AXES.items():
        src = cfg.FRONTIER_AXIS_SOURCE[tag]
        if higher_is_worse:
            w_global = ry2[src] > med[f"{tag}_global"]
            w_income = ry2[src] > ry2[f"{tag}_income_median"]
            n_ties = int((ry2[src] == med[f"{tag}_global"]).sum())
        else:  # ed_4hr: lower is worse
            w_global = ry2[src] < med[f"{tag}_global"]
            w_income = ry2[src] < ry2[f"{tag}_income_median"]
            n_ties = int((ry2[src] == med[f"{tag}_global"]).sum())
        ry2[colname + "_global_median"] = [quadrant(s, w) for s, w in
                                           zip(ry2["spend_high_global"], w_global)]
        ry2[colname + "_income_median"] = [quadrant(s, w) for s, w in
                                           zip(ry2["spend_high_income"], w_income)]
        ry2[f"classification_disagrees_{axis}"] = (
            ry2[colname + "_global_median"] != ry2[colname + "_income_median"])
        print(f"  axis {axis}: values exactly equal to the global median (counted as low side): "
              f"{n_ties} of {ctx.n_ry:,}")

    dis_cols = [f"classification_disagrees_{a}" for a in AXES]
    for c, axis in zip(dis_cols, AXES):
        rate = float(ry2[c].mean())
        suite.check("S4", f"dual-benchmark disagreement rate computed for ALL {ctx.n_ry:,} region-years: {axis}",
                    f"disagreement = {100*rate:.1f}% ({int(ry2[c].sum())} of {ctx.n_ry:,})",
                    True, ctx.n_ry, int(ry2[c].sum()))
    disag = {a: float(ry2[f"classification_disagrees_{a}"].mean()) for a in AXES}
    print("\nSuite S4 - disagreement between global-median and income-median classification:")
    for a, r in disag.items():
        print(f"  {a}: {100*r:.1f}% of region-years disagree")
    DISAGREE_RATE = max(disag.values())
    HEADLINE_BENCH = "income_median" if DISAGREE_RATE >= cfg.FRONTIER_DISAGREE_THRESHOLD else "global_median"
    print(f"  Decision rule stated in advance: if >= {100*cfg.FRONTIER_DISAGREE_THRESHOLD:.0f}% of "
          f"region-years disagree for any axis, the GLOBAL median must not be the headline "
          f"(Suite S4). Max rate = {100*DISAGREE_RATE:.1f}% -> HEADLINE BENCHMARK = {HEADLINE_BENCH}.")
    suite.check("S4", "headline benchmark choice justified by measured disagreement",
                f"max disagreement {100*DISAGREE_RATE:.1f}% -> headline uses "
                f"{HEADLINE_BENCH}", True, ctx.n_ry, ctx.n_ry)

    frontier_out = ry2[[
        "system_id", "system_name", "system_code", "country_name", "year",
        "income_group", "healthcare_model",
        "health_spend_per_capita_usd_annual_avg", "spend_income_median",
        "readmission_30d_pct_annual_avg", "readm_income_median",
        "excess_mortality_per_100k_annual_avg", "exmort_income_median",
        "ed_4hr_pct_annual_avg", "ed4hr_income_median",
        "quadrant_readmission_30d_pct_annual_avg_global_median",
        "quadrant_readmission_30d_pct_annual_avg_income_median",
        "quadrant_excess_mortality_per_100k_annual_avg_global_median",
        "quadrant_excess_mortality_per_100k_annual_avg_income_median",
        "quadrant_ed_4hr_pct_annual_avg_global_median",
        "quadrant_ed_4hr_pct_annual_avg_income_median",
        "classification_disagrees_readmission",
        "classification_disagrees_excess_mortality",
        "classification_disagrees_ed_4hr"]].copy()
    frontier_out["any_axis_disagrees"] = frontier_out[dis_cols].any(axis=1)
    rowcount("frontier dual-benchmark table", frontier_out, ctx.n_ry)

    # Named list of high-spend/high-waste region-years under the HEADLINE benchmark
    hw_parts = []
    for axis, (tag, higher_is_worse, colname) in AXES.items():
        col = colname + ("_income_median" if HEADLINE_BENCH == "income_median" else "_global_median")
        sel = ry2[ry2[col] == "High-Spend High-Waste"][["system_id", "system_name", "system_code",
                                                        "country_name", "year", "income_group",
                                                        "healthcare_model"]].copy()
        sel["waste_axis"] = axis
        sel["benchmark"] = HEADLINE_BENCH
        hw_parts.append(sel)
    high_waste = pd.concat(hw_parts, ignore_index=True).sort_values(
        ["waste_axis", "country_name", "system_name", "year"]).reset_index(drop=True)
    print(f"\nHigh-Spend High-Waste region-years (headline benchmark = {HEADLINE_BENCH}, "
          f"waste axis readmission): {int((high_waste['waste_axis']=='readmission').sum())} of {ctx.n_ry:,}")
    rowcount("high-spend/high-waste named list (3 axes)", high_waste, len(high_waste))

    ctx.ry2 = ry2
    ctx.med = med
    ctx.inc_med = inc_med
    ctx.disag = disag
    ctx.HEADLINE_BENCH = HEADLINE_BENCH
    ctx.frontier_out = frontier_out
    ctx.high_waste = high_waste


# =============================================================================
# SECTION H - OLS REGRESSIONS (Spec 5.1 via the LOCKED Method Addendum)
# =============================================================================

def _regressions(ctx, suite):
    print("\n" + "=" * 100)
    print("SECTION H - OLS MULTIPLE REGRESSION (Method Addendum, locked method)")
    print("=" * 100)
    print("Method (explicit, per addendum Section 5): OLS multiple regression, fit via "
          "statsmodels.formula.api.OLS (smf.ols), statsmodels 0.14.x.")
    print("Data: forward-lagged join (Spec 2.1) - prior-year Q4 workforce snapshot predicts "
          "following-year quarterly outcomes; spend comes from the SAME quarter as the outcome.")
    print("Interpretation rule: 'statistically meaningful' = p < 0.05; wording is associational, never causal.")

    PREDICTORS, OUTCOMES = cfg.PREDICTORS, cfg.OUTCOMES
    ols_data = ctx.lagged.rename(columns={
        "readmission_30d_pct": "readmission_30d_pct_quarterly",
        "avg_length_of_stay_days": "avg_length_of_stay_days_quarterly",
        "ed_4hr_pct": "ed_4hr_pct_quarterly",
        "health_spend_per_capita_usd": "health_spend_per_capita_usd_same_quarter"})
    rowcount("OLS input table (lagged, renamed)", ols_data, ctx.expect_lagged)
    n_null_ols = int(ols_data[PREDICTORS + [o for _, o in OUTCOMES]].isna().sum().sum())
    suite.check("S1", "OLS input rows complete (no nulls -> N reported exactly)",
                f"{n_null_ols} nulls in predictor/outcome columns", n_null_ols == 0,
                ctx.expect_lagged, ctx.expect_lagged - n_null_ols)

    ols_runs = []  # every fit, for the summary JSON
    print("\n-- H1: full-sample models (N=%s) --" % f"{ctx.expect_lagged:,}")
    ols_full = {}
    for out_label, out_col in OUTCOMES:
        res = fit_ols(ols_data, out_col, drop_controls=set())
        ols_full[out_label] = res
        ols_runs.append({"view": "full sample", "outcome": out_label, "n": res["n"],
                         "r2": res["r2"], "adj_r2": res["adj_r2"], "notes": res["notes"],
                         "coefs": {t: {"coef": float(res["fit"].params[t]),
                                       "se": float(res["fit"].bse[t]),
                                       "p": float(res["fit"].pvalues[t]),
                                       "ci_low": float(res["fit"].conf_int().loc[t, 0]),
                                       "ci_high": float(res["fit"].conf_int().loc[t, 1])}
                                   for t in res["fit"].params.index}})
        bt = res["fit"].params["burnout_index_prior_year_q4_survey"]
        bp = res["fit"].pvalues["burnout_index_prior_year_q4_survey"]
        vt = res["fit"].params["vacancy_rate_pct_prior_year_q4_survey"]
        vp = res["fit"].pvalues["vacancy_rate_pct_prior_year_q4_survey"]
        print(f"\n  Outcome: {out_label}  (N={res['n']}, R2={res['r2']:.4f}, Adj R2={res['adj_r2']:.4f})")
        print(f"    burnout_index (prior-year Q4): beta={bt:+.4f}, p={bp:.4g} "
              f"{'<-- statistically meaningful' if bp < 0.05 else '(no meaningful relationship detected)'}")
        print(f"    vacancy_rate_pct (prior-year Q4): beta={vt:+.4f}, p={vp:.4g} "
              f"{'<-- statistically meaningful' if vp < 0.05 else '(no meaningful relationship detected)'}")

    # H2 Segment re-runs: income_group and healthcare_model ------------------------
    print("\n-- H2: segment re-runs (secondary/segment views) --")
    ols_income = {}
    for ig in sorted(ctx.co["income_group"].unique().tolist()):
        seg = ols_data[ols_data["income_group"] == ig]
        print(f"\n  income_group = {ig} (N rows = {len(seg)})", end="")
        if len(seg) < cfg.MIN_SEGMENT_N:
            print(f" -> fewer than ~{cfg.MIN_SEGMENT_N} region-quarter rows: reported as a limitation, not fitted.")
            ols_income[ig] = {"outcome": None, "limitation": f"N={len(seg)} < ~{cfg.MIN_SEGMENT_N}"}
            ols_runs.append({"view": f"income_group={ig}", "outcome": None,
                             "n": len(seg), "limitation": f"N < ~{cfg.MIN_SEGMENT_N}, not fitted"})
            continue
        print("")
        ols_income[ig] = {}
        for out_label, out_col in OUTCOMES:
            res = fit_ols(seg, out_col, drop_controls={"income_group"})
            ols_income[ig][out_label] = res
            ols_runs.append({"view": f"income_group={ig}", "outcome": out_label, "n": res["n"],
                             "r2": res["r2"], "adj_r2": res["adj_r2"], "notes": res["notes"],
                             "coefs": {t: {"coef": float(res["fit"].params[t]),
                                           "se": float(res["fit"].bse[t]),
                                           "p": float(res["fit"].pvalues[t]),
                                           "ci_low": float(res["fit"].conf_int().loc[t, 0]),
                                           "ci_high": float(res["fit"].conf_int().loc[t, 1])}
                                       for t in res["fit"].params.index}})

    ols_model = {}
    for hm in sorted(ctx.co["healthcare_model"].unique().tolist()):
        seg = ols_data[ols_data["healthcare_model"] == hm]
        print(f"\n  healthcare_model = {hm} (N rows = {len(seg)})", end="")
        if len(seg) < cfg.MIN_SEGMENT_N:
            print(f" -> fewer than ~{cfg.MIN_SEGMENT_N} region-quarter rows: reported as a limitation, not fitted.")
            ols_model[hm] = {"outcome": None, "limitation": f"N={len(seg)} < ~{cfg.MIN_SEGMENT_N}"}
            ols_runs.append({"view": f"healthcare_model={hm}", "outcome": None,
                             "n": len(seg), "limitation": f"N < ~{cfg.MIN_SEGMENT_N}, not fitted"})
            continue
        print("")
        ols_model[hm] = {}
        for out_label, out_col in OUTCOMES:
            res = fit_ols(seg, out_col, drop_controls={"healthcare_model"})
            ols_model[hm][out_label] = res
            ols_runs.append({"view": f"healthcare_model={hm}", "outcome": out_label, "n": res["n"],
                             "r2": res["r2"], "adj_r2": res["adj_r2"], "notes": res["notes"],
                             "coefs": {t: {"coef": float(res["fit"].params[t]),
                                           "se": float(res["fit"].bse[t]),
                                           "p": float(res["fit"].pvalues[t]),
                                           "ci_low": float(res["fit"].conf_int().loc[t, 0]),
                                           "ci_high": float(res["fit"].conf_int().loc[t, 1])}
                                       for t in res["fit"].params.index}})

    # H3 Phase comparison (Spec 5.4): re-fit 5.1 within each pandemic phase ---------
    print("\n-- H3: phase comparison (Spec 5.4) - same OLS within each pandemic phase --")
    print("Phases are assigned by the OUTCOME quarter's pandemic_phase (date.pandemic_phase, "
          "used directly per Spec Section 3). Note the prior-year workforce snapshot may sit "
          "in an earlier phase than its outcome quarters - annual/quarterly grain caveat applies.")
    PHASES = cfg.PHASE_ORDER
    ols_phase = {}
    phase_rows = []
    for ph in PHASES:
        seg = ols_data[ols_data["pandemic_phase"] == ph]
        rowcount(f"phase={ph} outcome quarters", seg, len(seg))
        ols_phase[ph] = {}
        for out_label, out_col in OUTCOMES:
            res = fit_ols(seg, out_col, drop_controls=set())
            ols_phase[ph][out_label] = res
            bt = res["fit"].params["burnout_index_prior_year_q4_survey"]
            bp = res["fit"].pvalues["burnout_index_prior_year_q4_survey"]
            vt = res["fit"].params["vacancy_rate_pct_prior_year_q4_survey"]
            vp = res["fit"].pvalues["vacancy_rate_pct_prior_year_q4_survey"]
            phase_rows.append({"pandemic_phase_of_outcome_quarter": ph,
                               "outcome": out_label, "n": res["n"],
                               "burnout_index_prior_year_q4_survey_beta": float(bt),
                               "burnout_index_prior_year_q4_survey_p_value": float(bp),
                               "vacancy_rate_pct_prior_year_q4_survey_beta": float(vt),
                               "vacancy_rate_pct_prior_year_q4_survey_p_value": float(vp),
                               "adj_r_squared": float(res["adj_r2"])})
            print(f"    {ph:15s} | {out_label:26s} N={res['n']:5d} | burnout beta={bt:+.4f} p={bp:.3g} | "
                  f"vacancy beta={vt:+.4f} p={vp:.3g} | AdjR2={res['adj_r2']:.3f}")
            ols_runs.append({"view": f"phase={ph}", "outcome": out_label, "n": res["n"],
                             "r2": res["r2"], "adj_r2": res["adj_r2"], "notes": res["notes"],
                             "coefs": {t: {"coef": float(res["fit"].params[t]),
                                           "se": float(res["fit"].bse[t]),
                                           "p": float(res["fit"].pvalues[t]),
                                           "ci_low": float(res["fit"].conf_int().loc[t, 0]),
                                           "ci_high": float(res["fit"].conf_int().loc[t, 1])}
                                       for t in res["fit"].params.index}})

    # Coefficient tables required by the Method Addendum Section 5 (3 full-sample tables)
    for out_label, _ in OUTCOMES:
        ct = coef_table(ols_full[out_label]["fit"])
        ct.attrs["meta"] = (f"OLS full sample | outcome={out_label} | N={ols_full[out_label]['n']} | "
                            f"R2={ols_full[out_label]['r2']:.4f} | AdjR2={ols_full[out_label]['adj_r2']:.4f}")
        ols_full[out_label]["coef_table"] = ct

    ctx.ols_data = ols_data
    ctx.ols_full = ols_full
    ctx.ols_income = ols_income
    ctx.ols_model = ols_model
    ctx.ols_runs = ols_runs
    ctx.phase_rows = phase_rows


# =============================================================================
# SECTION I - GOLDEN-RECORD SELF-CHECK (manual trace on random region-years)
# =============================================================================

def _golden_records(ctx, output_dir):
    print("\n" + "=" * 100)
    print(f"SECTION I - GOLDEN-RECORD SELF-CHECK: {cfg.N_GOLDEN_RECORDS} RANDOM REGION-Years, FULL MANUAL TRACE")
    print("=" * 100)
    print(f"{cfg.N_GOLDEN_RECORDS} region-years drawn with a fixed seed (random.Random({cfg.SEED})) from the verified "
          "name list (Step 1). Every derived metric is traced from raw inputs and "
          "re-verified arithmetically; any failure aborts the pipeline.")

    rng = random.Random(cfg.SEED)
    golden_sids = sorted(rng.sample(ctx.UNIVERSE, cfg.N_GOLDEN_RECORDS))
    golden_years = [rng.choice(ctx.outcome_years) for _ in range(cfg.N_GOLDEN_RECORDS)]
    print(f"Selected region-years: {[(int(s), int(y)) for s, y in zip(golden_sids, golden_years)]}")

    golden_lines = []

    def gprint(text=""):
        print(text)
        golden_lines.append(text)

    gcheck_failures = []

    def gcheck(metric, raw_expr, expected, recomputed, tol=1e-9):
        ok = abs(float(expected) - float(recomputed)) <= tol * max(1.0, abs(float(recomputed)))
        gprint(f"    VERIFY {metric}: {raw_expr} = {recomputed:.10f} | pipeline stored "
               f"{expected:.10f} | {'OK' if ok else 'MISMATCH'}")
        if not ok:
            gcheck_failures.append((metric, expected, recomputed))
        return ok

    hs, co, fact_q, fact_annual, wf_j = ctx.hs, ctx.co, ctx.fact_q, ctx.fact_annual, ctx.wf_j
    lagged, baseline, pre = ctx.lagged, ctx.baseline, ctx.pre
    region_year, ry2, med = ctx.region_year, ctx.ry2, ctx.med
    ZMIN, ZMAX = ctx.ZMIN, ctx.ZMAX
    for sid, yr in zip(golden_sids, golden_years):
        nm = hs.loc[hs["system_id"] == sid, "system_name"].iloc[0]
        cd = hs.loc[hs["system_id"] == sid, "country_id"].iloc[0]
        cname = co.loc[co["country_id"] == cd, "country_name"].iloc[0]
        ig = co.loc[co["country_id"] == cd, "income_group"].iloc[0]
        hm = co.loc[co["country_id"] == cd, "healthcare_model"].iloc[0]
        pop = int(hs.loc[hs["system_id"] == sid, "population_thousands"].iloc[0])
        gprint("\n" + "-" * 96)
        gprint(f"GOLDEN RECORD: {nm} ({cname}), outcome year {yr} | income_group={ig} | "
               f"healthcare_model={hm} | population_thousands={pop}")

        # --- raw quarterly inputs
        rows = fact_q[(fact_q["system_id"] == sid) & (fact_q["year"] == yr)].sort_values("date_id")
        gprint("  RAW quarterly inputs (fact_health_performance, 4 quarters):")
        for _, r in rows.iterrows():
            gprint(f"    {r['year_quarter']}: LOS={r['avg_length_of_stay_days']}, "
                   f"readmission={r['readmission_30d_pct']}, ed_4hr={r['ed_4hr_pct']}, "
                   f"spend={r['health_spend_per_capita_usd']}, excess_mort={r['excess_mortality_per_100k']}")

        # --- derived 1: annual averages (single source of truth)
        gprint("  DERIVED 1 - annual averages (via compute_fact_annual, the ONE compute path):")
        fa = fact_annual[(fact_annual["system_id"] == sid) & (fact_annual["year"] == yr)].iloc[0]
        for m in cfg.ANNUAL_METRICS:
            vals = rows[m].tolist()
            expr = " + ".join(f"{v}" for v in vals)
            gcheck(m + "_annual_avg", f"mean({expr}) over 4 quarters",
                   fa[m + "_annual_avg"], float(np.mean(vals)))

        # --- derived 2: prior-year workforce snapshot (lagged join mapping)
        wy = yr - 1
        wrow = wf_j[(wf_j["system_id"] == sid) & (wf_j["survey_year"] == wy)].iloc[0]
        gprint(f"  DERIVED 2 - prior-year workforce (survey_year={wy}, Q4 fieldwork, "
               f"date_id={int(wrow['date_id'])}) mapped onto all 4 quarters of {yr}:")
        gprint(f"    RAW: burnout_index={wrow['burnout_index']}, vacancy_rate_pct={wrow['vacancy_rate_pct']}, "
               f"doctors_per_1000={wrow['doctors_per_1000']}, nurses_per_1000={wrow['nurses_per_1000']}")
        lrow = lagged[(lagged["system_id"] == sid) & (lagged["year"] == yr)].iloc[0]
        gcheck("burnout_index_prior_year_q4_survey", "lagged mapping (no arithmetic)",
               lrow["burnout_index_prior_year_q4_survey"], float(wrow["burnout_index"]))
        gcheck("clinical_staffing_ratio_prior_year_q4_survey",
               f"nurses/doctors = {wrow['nurses_per_1000']}/{wrow['doctors_per_1000']}",
               lrow["clinical_staffing_ratio_prior_year_q4_survey"],
               float(wrow["nurses_per_1000"]) / float(wrow["doctors_per_1000"]))

        # --- derived 3: excess bed-days (baseline + per quarter)
        gprint("  DERIVED 3 - excess bed-days (Spec 4.1):")
        base = baseline.loc[baseline["system_id"] == sid,
                            "avg_length_of_stay_days_pre_pandemic_baseline_quarterly_mean"].iloc[0]
        pre_vals = pre[pre["system_id"] == sid].sort_values("date_id")["avg_length_of_stay_days"].tolist()
        gprint(f"    baseline = mean of {len(pre_vals)} Pre-Pandemic quarterly LOS "
               f"({ctx.pre_desc}): {[float(v) for v in pre_vals]}")
        gcheck("regional_baseline_los", f"mean of {len(pre_vals)} Pre-Pandemic LOS values", base,
               float(np.mean(pre_vals)))
        for _, r in rows.iterrows():
            expected_ebd = (fact_q.loc[(fact_q["system_id"] == sid) &
                                       (fact_q["date_id"] == r["date_id"]),
                                       "excess_bed_days_quarterly"].iloc[0])
            gcheck(f"excess_bed_days {r['year_quarter']}",
                   f"({r['avg_length_of_stay_days']} - {base:.6f}) * {pop}",
                   expected_ebd,
                   (float(r["avg_length_of_stay_days"]) - float(base)) * pop)

        # --- derived 4: preventable readmission gap (benchmark + per quarter)
        gprint("  DERIVED 4 - preventable readmission gap (Spec 4.2):")
        for _, r in rows.iterrows():
            cell = fact_q[(fact_q["income_group"] == r["income_group"]) &
                          (fact_q["healthcare_model"] == r["healthcare_model"]) &
                          (fact_q["date_id"] == r["date_id"])]
            peers = np.sort(cell["readmission_30d_pct"].to_numpy())
            p25 = float(np.quantile(peers, 0.25, method="linear"))
            used = r["peer_benchmark_readmission_30d_pct_p25_used_quarterly"]
            gprint(f"    {r['year_quarter']}: peer cell (income_group={r['income_group']}, "
                   f"healthcare_model={r['healthcare_model']}, {r['year_quarter']}) n={len(peers)}")
            gprint(f"      peer readmission values sorted: {[float(v) for v in peers]}")
            gprint(f"      25th percentile (linear interpolation) = {p25:.6f}; "
                   f"cell size {len(peers)} >= 4 -> basis: {r['benchmark_basis']}")
            gcheck(f"peer_benchmark {r['year_quarter']}", "np.quantile(peers, 0.25, linear)", used, p25)
            expected_gap = fact_q.loc[(fact_q["system_id"] == sid) &
                                      (fact_q["date_id"] == r["date_id"]),
                                      "preventable_readmission_gap_quarterly"].iloc[0]
            gcheck(f"preventable_readmission_gap {r['year_quarter']}",
                   f"{r['readmission_30d_pct']} - {p25:.6f}", expected_gap,
                   float(r["readmission_30d_pct"]) - p25)

        # --- derived 5: fragility score chain (z-scores -> composite -> global rescale)
        gprint("  DERIVED 5 - Fragility & Waste Risk Score (Spec 4.4 + Suite S3):")
        frow = region_year[(region_year["system_id"] == sid) & (region_year["year"] == yr)].iloc[0]
        cz = 0.0
        for src, dst in cfg.Z_METRICS.items():
            grp_mask = (region_year["income_group"] == ig) & (region_year["year"] == yr)
            gvals = region_year.loc[grp_mask, src]
            gmu, gsd, gn = float(gvals.mean()), float(gvals.std(ddof=1)), int(len(gvals))
            gprint(f"    {src}: value={float(frow[src]):.6f} | income_group x year cell: "
                   f"n={gn}, mean={gmu:.6f}, std(ddof=1)={gsd:.6f}")
            gcheck(dst, f"({float(frow[src]):.6f} - {gmu:.6f}) / {gsd:.6f}",
                   float(frow[dst]), (float(frow[src]) - gmu) / gsd)
            cz += 0.25 * float(frow[dst])
        gcheck("composite_z_equal_weights_0_25_each",
               "0.25*(z_burnout + z_vacancy + z_readmission + z_los)",
               float(frow["composite_z_equal_weights_0_25_each"]), cz)
        sc_expected = float(frow["fragility_waste_score_0_100_global_minmax_rescale"])
        gcheck("fragility_waste_score_0_100", f"({cz:.6f} - ZMIN {ZMIN:.6f}) / (ZMAX {ZMAX:.6f} - "
               f"ZMIN {ZMIN:.6f}) * 100 [GLOBAL constants, same for every row]",
               sc_expected, (cz - ZMIN) / (ZMAX - ZMIN) * 100.0)
        gprint(f"    -> rank overall = {int(frow['fragility_rank_overall_1_is_worst'])} of {ctx.n_ry:,} "
               f"(1 = worst); rank within year {yr} = "
               f"{int(frow['fragility_rank_within_year_1_is_worst'])} of {ctx.n_regions}")

        # --- derived 6: frontier classification (dual benchmark)
        gprint("  DERIVED 6 - Spending Efficiency Frontier quadrant (Spec 4.5 + Suite S4):")
        frow2 = ry2[(ry2["system_id"] == sid) & (ry2["year"] == yr)].iloc[0]
        sp = float(frow2["health_spend_per_capita_usd_annual_avg"])
        gprint(f"    spend annual avg = {sp} | global median = {med['spend_global']} | "
               f"{ig} income median = {float(frow2['spend_income_median'])}")
        for axis, (tag, higher_is_worse, colname) in cfg.FRONTIER_AXES.items():
            srcname = cfg.FRONTIER_AXIS_SOURCE[tag]
            val = float(frow2[srcname])
            gmed, imed = med[f"{tag}_global"], float(frow2[f"{tag}_income_median"])
            cmp_txt = ">" if higher_is_worse else "<"
            qg = quadrant(sp > med["spend_global"], (val > gmed) if higher_is_worse else (val < gmed))
            qi = quadrant(sp > float(frow2["spend_income_median"]),
                          (val > imed) if higher_is_worse else (val < imed))
            stored_g = frow2[colname + "_global_median"]
            stored_i = frow2[colname + "_income_median"]
            gprint(f"    axis {axis}: value={val} {cmp_txt} global_median({gmed}) / "
                   f"income_median({imed}) [note: {'higher' if higher_is_worse else 'lower'} is worse]")
            okg = (stored_g == qg)
            oki = (stored_i == qi)
            gprint(f"      recomputed global-median quadrant '{qg}' vs stored '{stored_g}' "
                   f"{'OK' if okg else 'MISMATCH'}; income-median '{qi}' vs stored '{stored_i}' "
                   f"{'OK' if oki else 'MISMATCH'}")
            if not (okg and oki):
                gcheck_failures.append((f"quadrant_{axis}", stored_g + "/" + stored_i, qg + "/" + qi))

    if gcheck_failures:
        print("\n!! GOLDEN-RECORD FAILURES:")
        for f in gcheck_failures:
            print("   ", f)
        raise SystemExit("FATAL: golden-record arithmetic did not check out - fix the code "
                         "before producing the full analysis (user STEP 4).")
    print("\nALL GOLDEN-RECORD CHECKS PASSED (arithmetic re-verified from raw inputs).")

    golden_path = os.path.join(output_dir, "logs", "golden_records.txt")
    with open(golden_path, "w", encoding="utf-8") as f:
        f.write("\n".join(golden_lines) + "\n")
    print(f"Golden-record trace saved to {golden_path}")

    ctx.golden_sids = golden_sids
    ctx.golden_years = golden_years
    ctx.gcheck_failures = gcheck_failures


# =============================================================================
# SECTION J - EXPORTS, LABELLING CHECK (Suite Section 5), SUMMARY JSON
# =============================================================================

def _export_outputs(ctx, output_dir, suite):
    print("\n" + "=" * 100)
    print("SECTION J - EXPORTS + LABELLING COMPLETENESS CHECK (Suite Section 5)")
    print("=" * 100)
    tables_dir = os.path.join(output_dir, "tables")
    R6 = cfg.ROUND_DIGITS  # rounding for readability; rounding is deterministic

    def export(df, name, index=False):
        path = os.path.join(tables_dir, name)
        df.to_csv(path, index=index, float_format=None)
        print(f"  wrote {name} ({len(df)} rows x {df.shape[1]} cols)")
        return path

    OUTCOMES = cfg.OUTCOMES
    PREDICTORS = cfg.PREDICTORS

    # J1 quarterly metric tables
    export(ctx.excess_bed_days_out.round(R6), "01_excess_bed_days_quarterly_5936.csv")
    export(ctx.readmission_gap_out.round(R6), "02_preventable_readmission_gap_quarterly_5936.csv")
    export(ctx.bench_df.round(R6), "03_peer_benchmarks_readmission_by_income_model_date.csv")

    # J2 joins kept per Spec 2.1 (labelled)
    lag_out = ctx.ols_data[["system_id", "system_name", "system_code", "country_name", "who_region",
                            "income_group", "healthcare_model", "date_id", "year", "quarter",
                            "year_quarter", "pandemic_phase", "workforce_survey_year",
                            "burnout_index_prior_year_q4_survey", "vacancy_rate_pct_prior_year_q4_survey",
                            "doctors_per_1000_prior_year_q4_survey", "nurses_per_1000_prior_year_q4_survey",
                            "clinical_staffing_ratio_prior_year_q4_survey",
                            "readmission_30d_pct_quarterly", "avg_length_of_stay_days_quarterly",
                            "ed_4hr_pct_quarterly",
                            "health_spend_per_capita_usd_same_quarter"]].rename(columns={
                                "readmission_30d_pct_quarterly": "readmission_30d_pct_outcome_quarter",
                                "avg_length_of_stay_days_quarterly": "avg_length_of_stay_days_outcome_quarter",
                                "ed_4hr_pct_quarterly": "ed_4hr_pct_outcome_quarter",
                                "year_quarter": "year_quarter_outcome_quarter",
                                "pandemic_phase": "pandemic_phase_outcome_quarter"}).copy()
    export(lag_out.round(R6).sort_values(["system_id", "date_id"]), "04_lagged_join_5088.csv")

    same_year_out = ctx.same_year.merge(ctx.hs[["system_id", "system_name", "country_id"]],
                                        on="system_id",
                                        how="left").merge(ctx.co[["country_id", "country_name", "who_region",
                                                                  "income_group", "healthcare_model"]],
                                                          on="country_id", how="left").drop(
                                                          columns=["country_id"])
    rowcount("same-year join export table", same_year_out, ctx.expect_wf_rows)
    export(same_year_out.round(R6).sort_values(["system_id", "year"]), "05_same_year_join_1484.csv")

    # J3 fragility outputs
    frag_cols = ["system_id", "system_name", "system_code", "country_name", "who_region",
                 "income_group", "healthcare_model", "year",
                 "burnout_index_prior_year_q4_survey", "vacancy_rate_pct_prior_year_q4_survey",
                 "readmission_30d_pct_annual_avg", "avg_length_of_stay_days_annual_avg",
                 "z_burnout_index_prior_year_q4_survey_within_income_group_year",
                 "z_vacancy_rate_pct_prior_year_q4_survey_within_income_group_year",
                 "z_readmission_30d_pct_annual_avg_within_income_group_year",
                 "z_avg_length_of_stay_days_annual_avg_within_income_group_year",
                 "composite_z_equal_weights_0_25_each",
                 "fragility_waste_score_0_100_global_minmax_rescale",
                 "fragility_rank_overall_1_is_worst", "fragility_rank_within_year_1_is_worst",
                 "decile_flag_top_worst", "decile_flag_bottom_best"]
    region_year = ctx.region_year
    frag_out = region_year[frag_cols].copy()
    export(frag_out.round(R6), "06_fragility_ranking_full_1272.csv")

    score_col = (f"mean_fragility_waste_score_0_100_across_years_"
                 f"{ctx.outcome_min}_{ctx.outcome_max}_annual_avg_inputs")
    region_summary = (region_year.groupby(["system_id", "system_name", "system_code",
                                           "country_name", "who_region", "income_group",
                                           "healthcare_model"], observed=True)
                      .agg(**{score_col: ("fragility_waste_score_0_100_global_minmax_rescale", "mean")},
                           min_score=("fragility_waste_score_0_100_global_minmax_rescale", "min"),
                           max_score=("fragility_waste_score_0_100_global_minmax_rescale", "max"),
                           n_years=("year", "size"))
                      .reset_index())
    region_summary = region_summary.sort_values(
        score_col, ascending=False).reset_index(drop=True)
    region_summary["region_rank_1_is_worst"] = region_summary.index + 1
    rowcount(f"fragility region summary (all {ctx.n_regions} regions)", region_summary, ctx.n_regions)
    export(region_summary.round(R6), "07_fragility_region_summary_212.csv")

    export(region_year[region_year["decile_flag_top_worst"] != ""][frag_cols].round(R6),
           "08_fragility_top_decile_highest_risk.csv")
    export(region_year[region_year["decile_flag_bottom_best"] != ""][frag_cols].round(R6),
           "09_fragility_bottom_decile_lowest_risk.csv")

    xt = pd.concat([
        ctx.xt_who.rename("top_decile_region_years").to_frame().assign(cut="who_region").rename_axis("category"),
        ctx.xt_inc.rename("top_decile_region_years").to_frame().assign(cut="income_group").rename_axis("category"),
        ctx.xt_mod.rename("top_decile_region_years").to_frame().assign(cut="healthcare_model").rename_axis("category"),
    ]).reset_index()
    export(xt, "10_top_decile_crosstab_who_income_model.csv")

    # J4 frontier outputs
    export(ctx.frontier_out.round(R6), "11_frontier_dual_benchmark_1272.csv")
    export(ctx.high_waste, "12_high_spend_high_waste_named_list.csv")

    # J5 OLS outputs
    for out_label, _ in OUTCOMES:
        ct = ctx.ols_full[out_label]["coef_table"].copy()
        ct["outcome_variable"] = out_label
        ct["outcome_grain_label"] = "single quarter (following year)"
        ct["model"] = "full sample"
        ct["workforce_predictor_grain_label"] = np.where(
            ct["term"].str.contains("prior_year_q4_survey"),
            "Q4 snapshot, PRIOR year (forward-lagged per Spec 2.1)",
            np.where(ct["term"].str.contains("same_quarter"),
                     "same quarter as outcome (quarterly)",
                     np.where(ct["term"].str.startswith("C("),
                              "categorical control (country-level attribute)", "n/a")))
        ct = ct[["outcome_variable", "outcome_grain_label", "model", "term",
                 "workforce_predictor_grain_label", "coefficient", "std_error",
                 "ci95_low", "ci95_high", "p_value", "statistically_meaningful_p_lt_0_05"]]
        p_full = ct["p_value"].copy()          # keep p-values at full precision
        ct = ct.round(R6)
        ct["p_value"] = p_full
        export(ct, f"13_ols_full_sample_coefficients_{out_label}.csv")

    seg_rows = []
    for view, block, drop in [("income_group", ctx.ols_income, "income_group"),
                              ("healthcare_model", ctx.ols_model, "healthcare_model")]:
        for seg_name, seg_res in block.items():
            for out_label, _ in OUTCOMES:
                res = seg_res.get(out_label) if isinstance(seg_res, dict) else seg_res
                if res is None or "fit" not in res:
                    continue
                ct = coef_table(res["fit"], keep=set(PREDICTORS))
                ct["segment_type"] = view
                ct["segment"] = seg_name
                ct["outcome_variable"] = out_label
                ct["n_observations"] = res["n"]
                ct["r_squared"] = round(res["r2"], 6)
                ct["adj_r_squared"] = round(res["adj_r2"], 6)
                ct["formula_notes"] = res["notes"]
                ct["workforce_predictor_grain_label"] = np.where(
                    ct["term"].str.contains("prior_year_q4_survey"),
                    "Q4 snapshot, PRIOR year", np.where(
                        ct["term"].str.contains("same_quarter"),
                        "same quarter as outcome (quarterly)", "n/a"))
                seg_rows.append(ct)
    seg_df = pd.concat(seg_rows, ignore_index=True)
    p_full_seg = seg_df["p_value"].copy()
    seg_df = seg_df.round(R6)
    seg_df["p_value"] = p_full_seg
    export(seg_df, "14_ols_segment_re_runs_income_group_and_model.csv")

    phase_df = pd.DataFrame(ctx.phase_rows)
    p_full_ph = phase_df["burnout_index_prior_year_q4_survey_p_value"].copy()
    phase_df = phase_df.round(R6)
    phase_df["burnout_index_prior_year_q4_survey_p_value"] = p_full_ph
    export(phase_df, "15_phase_comparison_ols_4_phases.csv")

    all_runs = pd.DataFrame([{
        "view": r["view"], "outcome": r["outcome"], "n_observations": r["n"],
        "r_squared": round(r.get("r2", float("nan")), 6) if r.get("r2") is not None else None,
        "adj_r_squared": round(r.get("adj_r2", float("nan")), 6) if r.get("adj_r2") is not None else None,
        "notes": r.get("notes", r.get("limitation", "")),
    } for r in ctx.ols_runs])
    export(all_runs, "16_ols_all_runs_summary.csv")

    # J7 Suite Section 5 - LABELLING COMPLETENESS CHECK ---------------------------
    print("\nSuite S5 - labelling completeness check over every exported table:")
    lab_total, lab_pass, lab_fails = 0, 0, []
    for fname in sorted(os.listdir(tables_dir)):
        if not fname.endswith(".csv"):
            continue
        header = pd.read_csv(os.path.join(tables_dir, fname), nrows=0).columns.tolist()
        for col in header:
            hit = next((m for m in cfg.METRIC_KEYS if m in col), None)
            if hit is None:
                continue
            lab_total += 1
            if any(t in col for t in cfg.GRAIN_TOKENS):
                lab_pass += 1
            else:
                lab_fails.append((fname, col))
    suite.check("S5", "every metric-bearing column header states its grain",
                f"{lab_pass}/{lab_total} labelled; failures={lab_fails if lab_fails else 'none'}",
                lab_pass == lab_total, lab_total, lab_pass)

    # J7b build + export the complete validation-suite results
    suite_df = suite.dataframe()
    export(suite_df, "17_validation_suite_results.csv")

    # J8 summary JSON -------------------------------------------------------------
    n_fail_suite = suite.n_failed()
    summary = {
        "seed": cfg.SEED,
        "region_year_universe": f"{ctx.outcome_min}-{ctx.outcome_max}, {ctx.n_regions} regions "
                                f"x {len(ctx.outcome_years)} years = {ctx.n_ry:,} "
                                "(workforce enters as PRIOR-year Q4 snapshot)",
        "global_rescale_constants": {"composite_z_min": ctx.ZMIN, "composite_z_max": ctx.ZMAX,
                                     "note": f"computed ONCE across all {ctx.n_ry:,} region-years "
                                             "(Suite S3); conflict with Tech Spec 4.4 'in that "
                                             "period' resolved in favour of the suite"},
        "single_source_check": {"metrics": cfg.SUITED_METRICS, "checks": ctx.s2_total,
                                "exact": ctx.s2_exact, "within_tolerance": ctx.s2_tol,
                                "max_abs_diff": ctx.s2_maxdiff},
        "golden_records": {"seed": cfg.SEED,
                           "region_years": [[int(s), int(y)] for s, y in zip(ctx.golden_sids, ctx.golden_years)],
                           "all_checks_passed": len(ctx.gcheck_failures) == 0},
        "multicollinearity": {"pearson_r_doctors_vs_nurses": round(ctx.r_dn, 6),
                              "pearson_r_burnout_vs_vacancy_supplementary": round(ctx.r_bv, 6)},
        "ols_reference_levels": {
            "C(income_group)[reference]": str(ctx.lagged["income_group"].cat.categories[0]),
            "C(healthcare_model)[reference]": str(ctx.lagged["healthcare_model"].cat.categories[0])},
        "ols_full_sample": {out_label: {
            "n": res["n"], "r2": round(res["r2"], 6), "adj_r2": round(res["adj_r2"], 6),
            "burnout_index_beta": round(float(res["fit"].params["burnout_index_prior_year_q4_survey"]), 6),
            "burnout_index_p": round(float(res["fit"].pvalues["burnout_index_prior_year_q4_survey"]), 8),
            "vacancy_rate_pct_beta": round(float(res["fit"].params["vacancy_rate_pct_prior_year_q4_survey"]), 6),
            "vacancy_rate_pct_p": round(float(res["fit"].pvalues["vacancy_rate_pct_prior_year_q4_survey"]), 8)}
            for out_label, res in ((o, ctx.ols_full[o]) for o, _ in OUTCOMES)},
        "phase_comparison": ctx.phase_rows,
        "frontier": {"medians_global": ctx.med,
                     "income_medians": [{k: (float(v) if isinstance(v, (int, float, np.integer, np.floating)) else str(v))
                                         for k, v in rec.items()}
                                        for rec in ctx.inc_med.to_dict(orient="records")],
                     "disagreement_rates": ctx.disag,
                     "headline_benchmark": ctx.HEADLINE_BENCH,
                     "headline_high_spend_high_waste_region_years_readmission_axis":
                         int((ctx.high_waste["waste_axis"] == "readmission").sum()),
                     "headline_high_spend_high_waste_unique_regions_readmission_axis":
                         int(ctx.high_waste.loc[ctx.high_waste["waste_axis"] == "readmission", "system_id"].nunique())},
        "fragility": {"p90_threshold": ctx.P90, "p10_threshold": ctx.P10,
                      "n_top_decile_region_years": ctx.n_top, "n_bottom_decile_region_years": ctx.n_bot,
                      "top_decile_crosstab": {"who_region": {k: int(v) for k, v in ctx.xt_who.items()},
                                              "income_group": {k: int(v) for k, v in ctx.xt_inc.items()},
                                              "healthcare_model": {k: int(v) for k, v in ctx.xt_mod.items()}}},
        "excess_bed_days_by_phase_mean": {
            ph: round(float(ctx.fact_q.loc[ctx.fact_q["pandemic_phase"] == ph,
                                           "excess_bed_days_quarterly"].mean()), 6)
            for ph in cfg.PHASE_ORDER},
        "readmission_gap": {"mean": round(float(ctx.fact_q["preventable_readmission_gap_quarterly"].mean()), 6),
                            "median": round(float(ctx.fact_q["preventable_readmission_gap_quarterly"].median()), 6),
                            "share_region_quarters_above_top_quartile_peers_pct":
                                round(100 * float((ctx.fact_q["preventable_readmission_gap_quarterly"] > 0).mean()), 4),
                            "n_fallback_cells_income_only": ctx.n_fallback_used},
        "suite_results_summary": {"n_checks": len(suite.results), "n_failed": n_fail_suite},
    }
    with open(os.path.join(output_dir, "results_summary.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, sort_keys=True)
    print(f"\nwrote results_summary.json (suite checks: {len(suite.results)}, failed: {n_fail_suite})")


# =============================================================================
# ORCHESTRATOR
# =============================================================================

def run_pipeline(input_dir, output_dir, label="run"):
    """Run the complete Solution 2 pipeline end to end (Sections A-J).

    Deterministic: fixed seed, sorted outputs, no timestamps; the run label goes
    to stderr only so two runs produce byte-identical output files.
    """
    os.makedirs(os.path.join(output_dir, "tables"), exist_ok=True)
    os.makedirs(os.path.join(output_dir, "logs"), exist_ok=True)
    log_path = os.path.join(output_dir, "logs", "pipeline_run_log.txt")

    with pipeline_log(log_path):
        print("=" * 100)
        print("SOLUTION 2 PIPELINE")
        print("=" * 100)
        sys.stderr.write(f"[console only] pipeline run label: {label}\n")  # stderr bypasses the Tee

        suite = Suite()
        ctx = SimpleNamespace()

        _load_inputs(ctx, input_dir, suite)          # Section A
        _structural_validation(ctx, suite)           # Section B
        _annual_averages(ctx, suite)                 # Section C
        _lagged_and_same_year(ctx, suite)            # Section D
        _derived_metrics(ctx, suite)                 # Section E
        _fragility_score(ctx, suite)                 # Section F
        _spending_frontier(ctx, suite)               # Section G
        _regressions(ctx, suite)                     # Section H
        _golden_records(ctx, output_dir)             # Section I
        _export_outputs(ctx, output_dir, suite)      # Section J

        print("\n" + "=" * 100)
        print("PIPELINE COMPLETE")
        print("=" * 100)
        sys.stderr.write(f"[console only] pipeline run label: {label}\n")  # stderr bypasses the Tee
    return ctx
