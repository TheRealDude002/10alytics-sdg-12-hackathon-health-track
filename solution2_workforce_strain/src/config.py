"""Central constants for the Solution 2 analysis pipeline.

Every constant falls into one of two clearly separated groups:

[A] FIXED DEFINITIONS from the official brief / locked method documents. These
    are NOT derived from the data and are the only places where calendar
    periods and label schemes are hardcoded. If your own dataset covers a
    different period or uses different phase labels, change group [A] only.

[B] PIPELINE SETTINGS: seeds, rounding, thresholds and the locked formula
    definitions. Safe defaults for any dataset with the same column structure.

Nothing in this file is computed from the data: every median, min/max, row
count, decile threshold and the region-year universe itself is computed live
by the pipeline from the 5 input CSVs and printed to the run log.
"""

# =============================================================================
# [A] FIXED DEFINITIONS FROM THE OFFICIAL BRIEF (not derived from data)
# =============================================================================

# Pandemic phases, as quarter ranges defined by the official CHALLENGE_BRIEF.
# Used for: the S1 check of date.pandemic_phase labels, the Pre-Pandemic
# baseline window of Excess Bed-Days (Spec 4.1) and the phase-wise OLS (5.4).
PANDEMIC_PHASES = {
    "Pre-Pandemic":   {(2018, q) for q in range(1, 5)} | {(2019, q) for q in range(1, 5)} | {(2020, 1)},
    "Acute Pandemic": {(2020, q) for q in (2, 3, 4)} | {(2021, q) for q in (1, 2, 3)},
    "Recovery":       {(2021, 4)} | {(2022, q) for q in range(1, 5)},
    "Post-Pandemic":  {(2023, q) for q in range(1, 5)} | {(2024, q) for q in range(1, 5)},
}
PHASE_ORDER = list(PANDEMIC_PHASES)   # brief order: Pre -> Acute -> Recovery -> Post
PRE_PANDEMIC_PHASE = "Pre-Pandemic"   # baseline window for Excess Bed-Days (Spec 4.1)

# WHO income-group labels of the shipped dataset, in display order (charts and
# one descriptive print). Missing labels degrade gracefully on other datasets.
INCOME_GROUP_DISPLAY_ORDER = ["High income", "Low income",
                              "Lower middle income", "Upper middle income"]

# =============================================================================
# [B] PIPELINE SETTINGS
# =============================================================================

SEED = 42                # golden-record draw + chart-label jitter (determinism)
ROUND_DIGITS = 6         # CSV rounding for readability (deterministic)
MIN_SEGMENT_N = 30       # Method Addendum S4: segments below ~30 rows are reported as a limitation, not fitted
N_GOLDEN_RECORDS = 3     # region-years drawn for the manual-trace self-check
PEER_CELL_MIN_REGIONS = 4          # Spec 4.2: peer cell needs >= 4 regions, else income-group-only fallback
FRONTIER_DISAGREE_THRESHOLD = 0.10 # Suite S4: >= 10% disagreement on any axis -> income median must be the headline benchmark
N_FRONTIER_POINT_LABELS = 8        # fig 3: label the N most extreme High-Spend High-Waste points

# Columns that feed formulas - ALL are null-checked before use (Suite S1:
# fail loudly; never silently coerce a null to zero).
FORMULA_COLS = {
    "fact": ["system_id", "country_id", "date_id", "avg_length_of_stay_days",
             "readmission_30d_pct", "ed_4hr_pct", "health_spend_per_capita_usd",
             "excess_mortality_per_100k"],
    "workforce": ["system_id", "country_id", "date_id", "survey_year",
                  "doctors_per_1000", "nurses_per_1000", "vacancy_rate_pct",
                  "burnout_index"],
    "health_system": ["system_id", "country_id", "system_name", "system_code",
                      "population_thousands"],
    "country": ["country_id", "country_name", "who_region", "income_group",
                "healthcare_model"],
    "date": ["date_id", "year", "quarter", "pandemic_phase"],
}

# Quarterly fact metrics that also have an annual-average form. The first four
# are the metrics named by Validation Suite Section 2 (single-source-of-truth
# check); excess_mortality is added for the Spec 4.5 frontier.
ANNUAL_METRICS = ["readmission_30d_pct", "avg_length_of_stay_days", "ed_4hr_pct",
                  "health_spend_per_capita_usd", "excess_mortality_per_100k"]
SUITED_METRICS = ANNUAL_METRICS[:4]

# Workforce column -> grain-labelled name used everywhere downstream (Suite S5:
# every value-bearing column states its grain).
WFLABELS = {
    "burnout_index": "burnout_index_prior_year_q4_survey",
    "vacancy_rate_pct": "vacancy_rate_pct_prior_year_q4_survey",
    "doctors_per_1000": "doctors_per_1000_prior_year_q4_survey",
    "nurses_per_1000": "nurses_per_1000_prior_year_q4_survey",
    "international_recruit_pct": "international_recruit_pct_prior_year_q4_survey",
}

# LOCKED OLS specification (Method Addendum Section 5 - do not change).
# Workforce predictors enter as the PRIOR-year Q4 survey snapshot (forward-lagged
# join, Spec 2.1); spend comes from the SAME quarter as the outcome.
PREDICTORS = ["burnout_index_prior_year_q4_survey",
              "vacancy_rate_pct_prior_year_q4_survey",
              "doctors_per_1000_prior_year_q4_survey",
              "nurses_per_1000_prior_year_q4_survey",
              "health_spend_per_capita_usd_same_quarter"]
OUTCOMES = [("readmission_30d_pct", "readmission_30d_pct_quarterly"),
            ("avg_length_of_stay_days", "avg_length_of_stay_days_quarterly"),
            ("ed_4hr_pct", "ed_4hr_pct_quarterly")]

# Fragility & Waste Risk Score inputs (Spec 4.4, equal weights 0.25 each): score
# input column -> grain-labelled z-score column (z-scored WITHIN income_group x
# year, sample stdev ddof=1).
Z_METRICS = {
    "burnout_index_prior_year_q4_survey": "z_burnout_index_prior_year_q4_survey_within_income_group_year",
    "vacancy_rate_pct_prior_year_q4_survey": "z_vacancy_rate_pct_prior_year_q4_survey_within_income_group_year",
    "readmission_30d_pct_annual_avg": "z_readmission_30d_pct_annual_avg_within_income_group_year",
    "avg_length_of_stay_days_annual_avg": "z_avg_length_of_stay_days_annual_avg_within_income_group_year",
}

# Spending-efficiency-frontier bad-outcome axes (Spec 4.5): axis name ->
# (median key prefix, higher_is_worse, output column stem). ed_4hr_pct is
# inverted: a LOWER share seen within 4 hours is worse, so high-waste means
# BELOW the median on that axis.
FRONTIER_AXES = {
    "readmission": ("readm", True, "quadrant_readmission_30d_pct_annual_avg"),
    "excess_mortality": ("exmort", True, "quadrant_excess_mortality_per_100k_annual_avg"),
    "ed_4hr": ("ed4hr", False, "quadrant_ed_4hr_pct_annual_avg"),
}
FRONTIER_AXIS_SOURCE = {  # median key -> annual-average column it is computed from
    "readm": "readmission_30d_pct_annual_avg",
    "exmort": "excess_mortality_per_100k_annual_avg",
    "ed4hr": "ed_4hr_pct_annual_avg",
}

# Suite S5 labelling-completeness check (every metric-bearing output column
# must contain at least one grain token).
METRIC_KEYS = ["readmission_30d_pct", "avg_length_of_stay_days", "ed_4hr_pct",
               "health_spend_per_capita_usd", "burnout_index", "vacancy_rate_pct",
               "doctors_per_1000", "nurses_per_1000"]
GRAIN_TOKENS = ["annual_avg", "q4_survey", "same_quarter", "quarterly", "baseline",
                "benchmark", "grain_label", "outcome_quarter", "prior_year"]
