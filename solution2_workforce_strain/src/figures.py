"""Required charts (Technical Build Spec Section 6), built ONLY from the
pipeline-exported CSVs - never recomputing any metric.

  Fig 1: elasticity scatter, burnout (prior-year Q4 survey) vs readmission
         (following-year quarters), faceted by healthcare_model.
  Fig 2: same scatter faceted by income_group.
  Fig 3: spending efficiency frontier, 3 bad-outcome axes, quadrant lines at
         medians, high-spend/high-waste points labelled (headline benchmark =
         income-group median, per Validation Suite S4 disagreement finding).

Every chart carries the synthetic-data footer. Deterministic: fixed inputs and
a seeded label-jitter RNG -> run twice and compare hashes.
"""
import os

import numpy as np
import pandas as pd
import matplotlib
import matplotlib.pyplot as plt
import matplotlib.ticker as mticker

from adjustText import adjust_text

from . import config as cfg

# ── global style (English text; explicit fonts) ───────────────────────────────
_DJVU = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
if os.path.exists(_DJVU):
    matplotlib.font_manager.fontManager.addfont(_DJVU)
plt.rcParams.update({
    "font.sans-serif": ["DejaVu Sans"],
    "axes.unicode_minus": False,
    "figure.facecolor": "#FFFFFF", "axes.facecolor": "#FFFFFF",
    "axes.edgecolor": "#E5E7EB", "axes.linewidth": 0.8,
    "axes.spines.top": False, "axes.spines.right": False,
    "axes.grid": False,
    "xtick.major.size": 0, "ytick.major.size": 0,
    "xtick.labelsize": 10, "ytick.labelsize": 10,
    "axes.labelsize": 11, "axes.titlesize": 14, "axes.titleweight": "bold",
    "axes.titlepad": 12,
    "legend.frameon": False, "legend.fontsize": 10,
    "figure.dpi": 200, "savefig.dpi": 200, "savefig.facecolor": "#FFFFFF",
})

G900, G700, G500, G400, G300, G200 = ("#111827", "#374151", "#6B7280",
                                      "#9CA3AF", "#D1D5DB", "#E5E7EB")
ACCENT = "#0077BB"      # colorblind-safe blue (points)
ACCENT2 = "#EE7733"     # colorblind-safe orange (fit line / highlight)
TEAL = "#009988"        # lean/resilient
PURPLE = "#EE3377"      # 4th class
QUAD_COLORS = {
    "High-Spend High-Waste": ACCENT2,
    "Lean / Resilient": TEAL,
    "High-Spend Resilient": G400,
    "Low-Spend Strained": PURPLE,
}
INC_COLORS = {ig: c for ig, c in zip(cfg.INCOME_GROUP_DISPLAY_ORDER,
                                     ["#0077BB", "#EE7733", "#009988", "#EE3377"])}
FOOTER = ("Synthetic data - simulated for this scenario; not real-world evidence. "
          "Workforce = prior-year Q4 survey snapshot; outcomes = following-year quarters "
          "(forward-lagged join, Spec 2.1). Correlational, not causal.")


def _save(fig, charts_dir, name):
    path = os.path.join(charts_dir, name)
    fig.savefig(path, dpi=200, facecolor="#FFFFFF")
    plt.close(fig)
    print(f"saved {name} ({os.path.getsize(path)/1024:.0f} KB)")


def _footer(fig, extra=""):
    fig.text(0.01, 0.005, FOOTER + (" " + extra if extra else ""),
             fontsize=8.5, color=G500, ha="left", va="bottom")


def render_figures(tables_dir, charts_dir):
    os.makedirs(charts_dir, exist_ok=True)

    # ══════════════════════════════════════════════════════════════════════════
    # Figs 1-2: elasticity scatter, burnout (prior-year Q4) vs readmission, faceted
    # ══════════════════════════════════════════════════════════════════════════
    lag = pd.read_csv(os.path.join(tables_dir, "04_lagged_join_5088.csv"))
    seg = pd.read_csv(os.path.join(tables_dir, "14_ols_segment_re_runs_income_group_and_model.csv"))
    seg_readm = seg[(seg["outcome_variable"] == "readmission_30d_pct") &
                    (seg["term"] == "burnout_index_prior_year_q4_survey")]
    ymin, ymax = int(lag["year"].min()), int(lag["year"].max())

    def elasticity_figure(facet_col, panels, ncols, nrows, figsize, fname, title):
        fig, axes = plt.subplots(nrows, ncols, figsize=figsize, constrained_layout=True)
        axes = np.atleast_1d(axes).ravel()
        for ax, key in zip(axes, panels):
            sub = lag[lag[facet_col] == key]
            ax.scatter(sub["burnout_index_prior_year_q4_survey"],
                       sub["readmission_30d_pct_outcome_quarter"],
                       s=14, alpha=0.30, color=ACCENT, edgecolors="none", zorder=3)
            # bivariate fit line per facet (visual aid only - headline model is multivariate)
            if len(sub) > 2:
                z = np.polyfit(sub["burnout_index_prior_year_q4_survey"],
                               sub["readmission_30d_pct_outcome_quarter"], 1)
                xs = np.linspace(sub["burnout_index_prior_year_q4_survey"].min(),
                                 sub["burnout_index_prior_year_q4_survey"].max(), 50)
                ax.plot(xs, np.polyval(z, xs), color=ACCENT2, lw=2, zorder=4)
            row = seg_readm[(seg_readm["segment_type"] ==
                             ("healthcare_model" if facet_col == "healthcare_model" else "income_group")) &
                            (seg_readm["segment"] == key)]
            if len(row):
                beta = float(row["coefficient"].iloc[0])
                p = float(row["p_value"].iloc[0])
                ptxt = "p < 0.001" if p < 0.001 else f"p = {p:.3f}"
                sig = "meaningful" if p < 0.05 else "not meaningful (p>=0.05)"
                ax.set_title(f"{key}\nN={len(sub):,} region-quarters | multivariate OLS "
                             f"burnout beta={beta:+.3f} ({ptxt}, {sig})",
                             fontsize=11.5, loc="left")
            else:
                ax.set_title(f"{key}\nN={len(sub):,} region-quarters", fontsize=11.5, loc="left")
            ax.set_ylabel("readmission_30d_pct (following-year quarter)", fontsize=10)
            ax.set_xlabel("burnout_index (prior-year Q4 survey)", fontsize=10)
            ax.yaxis.grid(True, alpha=0.08, color=G300)
            ax.xaxis.grid(True, alpha=0.08, color=G300)
            ax.set_axisbelow(True)
        for ax in axes[len(panels):]:
            ax.set_visible(False)
        fig.suptitle(title, fontsize=17, fontweight="bold")
        _footer(fig, "Facet fit line = bivariate OLS (visual aid); beta quoted per facet = "
                     "multivariate OLS from the same spec (controls: vacancy, staffing, spend, "
                     "income_group/healthcare_model as applicable).")
        _save(fig, charts_dir, fname)

    elasticity_figure(
        "healthcare_model",
        sorted(lag["healthcare_model"].unique().tolist()),
        3, 2, (20, 12),
        "fig1_elasticity_by_healthcare_model.png",
        "Prior-year staff burnout vs following-year 30-day readmissions, by healthcare model "
        f"(N={len(lag):,} region-quarters, {ymin}-{ymax})")

    elasticity_figure(
        "income_group",
        sorted(lag["income_group"].unique().tolist()),
        2, 2, (16, 11),
        "fig2_elasticity_by_income_group.png",
        "Prior-year staff burnout vs following-year 30-day readmissions, by income group "
        f"(N={len(lag):,} region-quarters, {ymin}-{ymax})")

    # ══════════════════════════════════════════════════════════════════════════
    # Fig 3: spending efficiency frontier (3 bad-outcome axes, dual medians shown)
    # ══════════════════════════════════════════════════════════════════════════
    fr = pd.read_csv(os.path.join(tables_dir, "11_frontier_dual_benchmark_1272.csv"))

    AX = [
        ("readmission_30d_pct_annual_avg", "readmission_30d_pct",
         "quadrant_readmission_30d_pct_annual_avg_income_median",
         "30-day readmissions (%), annual average", "higher = worse", True),
        ("excess_mortality_per_100k_annual_avg", "excess_mortality_per_100k",
         "quadrant_excess_mortality_per_100k_annual_avg_income_median",
         "excess mortality (per 100k), annual average", "higher = worse", True),
        ("ed_4hr_pct_annual_avg", "ed_4hr",
         "quadrant_ed_4hr_pct_annual_avg_income_median",
         "ED patients seen within 4h (%), annual average", "LOWER = worse", False),
    ]
    inc_order = cfg.INCOME_GROUP_DISPLAY_ORDER

    fig, axes = plt.subplots(1, 3, figsize=(20, 7.2), constrained_layout=True)
    quad_handles = [plt.Line2D([], [], marker="o", ls="", markersize=7, markerfacecolor=c,
                               markeredgecolor="white", label=f"{q}")
                    for q, c in QUAD_COLORS.items()]
    for ax, (col, tag, quadcol, ylab, ydir, higher_worse) in zip(axes, AX):
        g_med_spend = float(fr["health_spend_per_capita_usd_annual_avg"].median())
        g_med_y = float(fr[col].median())
        # points coloured by headline (income-median) quadrant of THIS axis
        for q, ccol in QUAD_COLORS.items():
            subq = fr[fr[quadcol] == q]
            ax.scatter(subq["health_spend_per_capita_usd_annual_avg"], subq[col],
                       s=26, alpha=0.55, color=ccol, edgecolors="white",
                       linewidths=0.4, zorder=3)
        # global median quadrant lines (solid)
        ax.axvline(g_med_spend, color=G700, lw=1.4, zorder=2)
        ax.axhline(g_med_y, color=G700, lw=1.4, zorder=2)
        # income-group medians (dashed, muted)
        for ig in inc_order:
            subi = fr[fr["income_group"] == ig]
            if subi.empty:
                continue  # income group absent from this dataset
            ax.axvline(float(subi["health_spend_per_capita_usd_annual_avg"].median()),
                       color=INC_COLORS[ig], lw=1.0, ls=(0, (4, 3)), alpha=0.65, zorder=1)
            ax.axhline(float(subi[col].median()),
                       color=INC_COLORS[ig], lw=1.0, ls=(0, (4, 3)), alpha=0.65, zorder=1)
        ax.set_xscale("log")
        ax.xaxis.set_major_formatter(mticker.FuncFormatter(lambda v, _: f"{v:,.0f}"))
        ax.set_xlabel("health spend per capita, USD/year (annual average, log scale)", fontsize=10)
        ax.set_ylabel(f"{ylab}\n({ydir})", fontsize=10)
        hw = fr[fr[quadcol] == "High-Spend High-Waste"]
        ax.set_title(f"{tag.replace('_', ' ')}: {len(hw):,} of {len(fr):,} region-years in "
                     f"High-Spend High-Waste\n(headline benchmark = income-group median; "
                     f"solid lines = global median)", fontsize=11.5, loc="left")
        ax.yaxis.grid(True, alpha=0.08, color=G300)
        ax.set_axisbelow(True)
        # label the N most extreme high-spend/high-waste points on this axis
        if len(hw):
            hws = hw.assign(bad=hw[col] * (1 if higher_worse else -1)).sort_values(
                "bad", ascending=False).head(cfg.N_FRONTIER_POINT_LABELS)
            texts = [ax.text(r["health_spend_per_capita_usd_annual_avg"], r[col],
                             f"{r['system_code']} '{str(r['year'])[2:]}", fontsize=8.5,
                             color=G900, zorder=5)
                     for _, r in hws.iterrows()]
            np.random.seed(123)  # adjustText jitters labels randomly -> seed for determinism
            adjust_text(texts, ax=ax, arrowprops=dict(arrowstyle="-", color=G500, lw=0.7),
                        force_text=(0.4, 0.6), expand=(1.15, 1.25),
                        iter_lim=200)  # fixed iteration bound (default 1s wall-clock is NOT deterministic)

    line_handles = ([plt.Line2D([], [], color=G700, lw=1.4,
                                label=f"global median (all {len(fr):,} region-years)")] +
                    [plt.Line2D([], [], color=INC_COLORS[ig], lw=1.2, ls=(0, (4, 3)),
                                label=f"{ig} medians")
                     for ig in inc_order if ig in INC_COLORS and
                     (fr["income_group"] == ig).any()])
    fig.legend(handles=quad_handles + line_handles, loc="outside lower center", ncol=5,
               fontsize=9.5)
    fig.suptitle("Spending efficiency frontier: who pays more without getting better outcomes?",
                 fontsize=17, fontweight="bold")
    _footer(fig, "Quadrant rule: high = strictly above that benchmark's median; a value exactly "
                 "at the median counts as the low side. ED 4-hr axis inverted (low = bad). "
                 "Point colours = income-median quadrant of the panel's own outcome axis.")
    _save(fig, charts_dir, "fig3_spending_efficiency_frontier.png")

    print("ALL CHARTS DONE")
