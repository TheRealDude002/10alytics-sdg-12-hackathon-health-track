#!/usr/bin/env python3
"""ETS forecasting method for Feature 2 (the second already-backtested method).

Ported VERBATIM from the reference implementation (zip5/f2_models.py) that
produced percombo_5yr_full_ets.csv on the same dataset and eval window:

    ets: Holt-Winters exponential smoothing (additive trend, damped,
         weekly seasonality), statsmodels ExponentialSmoothing,
         initialization_method="estimated", optimized=True, clipped at 0.
         Fallback on fit failure: trailing-28-day weekday profile (wp4),
         then flat 28-day mean.

No retuning per combination: one global config for all combos, exactly as
backtested. The zip5 wp4 fallback is reproduced line-for-line (including its
profile-alignment quirk) so a fallback produces the same numbers the
reference run would have; the primary ETS path is what the eval uses.
"""
import warnings

import numpy as np
import pandas as pd
from statsmodels.tsa.holtwinters import ExponentialSmoothing


def _wp4_fallback(h, horizon):
    """zip5 wp4, reproduced verbatim (fallback only)."""
    tail = h.values[-28:]
    prof = {wd: tail[i::7].mean() for i, wd in
            enumerate(range((len(h) - 28) % 7, (len(h) - 28) % 7 + 7))}
    order = list(prof.values())
    last_wd = h.index[-1].weekday()
    fc = []
    for k in range(1, len(horizon) + 1):
        wd = (last_wd + k) % 7
        fc.append(order[wd])
    return np.array(fc)


def ets_forecast(hist, train_end, horizon):
    """Already-backtested ETS forecast; returns (dict date->fc, config_used)."""
    h = hist[hist.index <= train_end]
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            fit = ExponentialSmoothing(
                np.maximum(h.to_numpy(), 0.0), trend="add", damped_trend=True,
                seasonal="add", seasonal_periods=7,
                initialization_method="estimated").fit(optimized=True)
        pred = np.maximum(np.asarray(fit.forecast(len(horizon))), 0.0)
        return dict(zip(horizon, pred)), "ets-hw"
    except Exception:
        pred = np.maximum(_wp4_fallback(h, horizon), 0.0)
        return dict(zip(horizon, pred)), "fallback-wp4"


def flat28(hist, train_end, horizon):
    h = hist[hist.index <= train_end]
    lvl = float(h.iloc[-28:].mean())
    return {d: max(0.0, lvl) for d in horizon}
