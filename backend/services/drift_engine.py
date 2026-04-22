"""
Optional distribution drift between two aligned samples (same column names).
Uses non-parametric two-sample tests — no domain thresholds.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from scipy.stats import ks_2samp

from .data_profiler import _infer_column_kind


def compare_distributions(df_a: pd.DataFrame, df_b: pd.DataFrame) -> dict[str, Any]:
    """Per-column drift signal for numeric columns; categorical overlap for discrete."""
    cols_a = set(df_a.columns)
    cols_b = set(df_b.columns)
    common = sorted(cols_a & cols_b)
    out: dict[str, Any] = {"columns": {}, "summary": {"common_columns": len(common)}}

    for col in common:
        s1, s2 = df_a[col], df_b[col]
        kind = _infer_column_kind(s1)
        if kind == "numeric" or pd.api.types.is_numeric_dtype(s1):
            a = pd.to_numeric(s1, errors="coerce").dropna()
            b = pd.to_numeric(s2, errors="coerce").dropna()
            if len(a) < 10 or len(b) < 10:
                out["columns"][col] = {"type": "numeric", "note": "insufficient_points"}
                continue
            stat, p = ks_2samp(a, b)
            # Effect size proxy: KS statistic in [0,1]
            out["columns"][col] = {
                "type": "numeric",
                "ks_statistic": float(stat),
                "p_value": float(p) if not np.isnan(p) else None,
                "drift_signal": float(stat),
            }
        else:
            vc1 = s1.astype(str).value_counts(normalize=True)
            vc2 = s2.astype(str).value_counts(normalize=True)
            keys = set(vc1.index) | set(vc2.index)
            tv = 0.0
            for k in keys:
                tv += abs(vc1.get(k, 0) - vc2.get(k, 0))
            out["columns"][col] = {
                "type": "categorical",
                "total_variation_distance": round(float(tv) / 2.0, 6),
                "drift_signal": round(float(tv) / 2.0, 6),
            }

    signals = [v.get("drift_signal", 0) for v in out["columns"].values() if isinstance(v.get("drift_signal"), (int, float))]
    out["summary"]["mean_drift_signal"] = float(np.mean(signals)) if signals else 0.0
    return out
