"""
Data quality metrics derived from statistics — adaptive to each dataset.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from .data_profiler import _infer_column_kind


def _safe_skew(s: pd.Series) -> float | None:
    s_num = pd.to_numeric(s, errors="coerce").dropna()
    if len(s_num) < 3:
        return None
    try:
        return float(s_num.skew())
    except Exception:
        return None


def _iqr_outlier_mask(s: pd.Series) -> np.ndarray:
    """IQR-based flags; thresholds are data-defined (Tukey), not domain rules."""
    x = pd.to_numeric(s, errors="coerce")
    valid = x.dropna()
    if len(valid) < 4:
        return np.zeros(len(s), dtype=bool)
    q1 = valid.quantile(0.25)
    q3 = valid.quantile(0.75)
    iqr = q3 - q1
    if iqr == 0 or pd.isna(iqr):
        return np.zeros(len(s), dtype=bool)
    lo = q1 - 1.5 * iqr
    hi = q3 + 1.5 * iqr
    m = (x < lo) | (x > hi)
    return m.fillna(False).to_numpy(dtype=bool)


def _z_outlier_mask(s: pd.Series) -> np.ndarray:
    """Robust scores vs median/MAD; flag extreme tail of THIS column (quantile-based, no fixed threshold)."""
    x = pd.to_numeric(s, errors="coerce")
    med = x.median()
    mad = (x - med).abs().median()
    if mad == 0 or pd.isna(mad) or len(x.dropna()) < 5:
        return np.zeros(len(s), dtype=bool)
    rz = 0.6745 * (x - med) / mad
    abs_rz = rz.dropna().abs()
    if len(abs_rz) < 5:
        return np.zeros(len(s), dtype=bool)
    # Flag points in the extreme tail of |score| for this column only
    cutoff = float(np.quantile(abs_rz, 0.99))
    med_abs = float(np.median(abs_rz))
    cutoff = max(cutoff, med_abs * 1.001)
    return (rz.abs() > cutoff).fillna(False).to_numpy(dtype=bool)


def _string_pattern_consistency(s: pd.Series) -> dict[str, Any]:
    """Measure intra-column format consistency without regex rules: length & char-class entropy."""
    str_s = s.dropna().astype(str)
    if str_s.empty:
        return {"consistency_score": 1.0, "length_cv": 0.0}
    lengths = str_s.str.len().astype(float)
    cv = float(lengths.std() / lengths.mean()) if lengths.mean() > 0 else 0.0
    # Normalize CV to 0–1 stress (higher CV = lower consistency)
    consistency = float(1.0 / (1.0 + cv))
    return {"consistency_score": max(0.0, min(1.0, consistency)), "length_cv": cv}


def compute_quality_metrics(df: pd.DataFrame) -> dict[str, Any]:
    n = len(df)
    if n == 0:
        return {
            "completeness": {"overall": 0.0, "per_column": {}},
            "uniqueness": {"duplicate_row_ratio": 0.0, "duplicate_rows": 0, "per_column": {}},
            "consistency": {"per_column": {}},
            "validity": {"per_column": {}},
            "distribution": {"per_column": {}},
        }

    dup_count = int(df.duplicated().sum())
    dup_ratio = dup_count / n

    completeness_pc: dict[str, Any] = {}
    uniqueness_pc: dict[str, Any] = {}
    consistency_pc: dict[str, Any] = {}
    validity_pc: dict[str, Any] = {}
    distribution_pc: dict[str, Any] = {}

    overall_missing_weights = []

    for col in df.columns:
        s = df[col]
        kind = _infer_column_kind(s)
        miss = int(s.isnull().sum())
        miss_pct = miss / n
        completeness_pc[str(col)] = {
            "missing_count": miss,
            "missing_pct": round(miss_pct * 100, 4),
        }
        overall_missing_weights.append(miss_pct)

        nn = s.notna().sum()
        if nn > 0:
            u = s.nunique(dropna=True)
            uniq_ratio = float(u / nn)
        else:
            uniq_ratio = 0.0
        uniqueness_pc[str(col)] = {
            "unique_count": int(s.nunique(dropna=True)) if nn else 0,
            "unique_ratio": round(uniq_ratio, 6),
        }

        if kind in ("text", "categorical") or s.dtype == object:
            consistency_pc[str(col)] = _string_pattern_consistency(s)
        else:
            consistency_pc[str(col)] = {"consistency_score": 1.0, "length_cv": 0.0}

        if kind == "numeric" or pd.api.types.is_numeric_dtype(s):
            s_num = pd.to_numeric(s, errors="coerce")
            iqr_mask = _iqr_outlier_mask(s)
            z_mask = _z_outlier_mask(s)
            combined = iqr_mask | z_mask
            outlier_count = int(combined.sum())
            validity_pc[str(col)] = {
                "outliers_iqr_zscore_union": outlier_count,
                "outlier_ratio": round(outlier_count / n, 6),
            }
            dist: dict[str, Any] = {}
            sn = s_num.dropna()
            if len(sn) > 0:
                dist["mean"] = float(sn.mean()) if pd.notna(sn.mean()) else None
                dist["median"] = float(sn.median()) if pd.notna(sn.median()) else None
                dist["std"] = float(sn.std()) if pd.notna(sn.std()) else None
                dist["skewness"] = _safe_skew(s_num)
            else:
                dist = {"mean": None, "median": None, "std": None, "skewness": None}
            distribution_pc[str(col)] = dist
        elif kind == "datetime":
            validity_pc[str(col)] = {"outliers_iqr_zscore_union": 0, "outlier_ratio": 0.0}
            distribution_pc[str(col)] = {"note": "datetime — distribution stats omitted"}
        else:
            validity_pc[str(col)] = {"outliers_iqr_zscore_union": 0, "outlier_ratio": 0.0}
            distribution_pc[str(col)] = {}

    overall_completeness = 1.0 - (float(np.mean(overall_missing_weights)) if overall_missing_weights else 0.0)

    return {
        "completeness": {
            "overall": round(overall_completeness, 6),
            "per_column": completeness_pc,
        },
        "uniqueness": {
            "duplicate_row_ratio": round(dup_ratio, 6),
            "duplicate_rows": dup_count,
            "per_column": uniqueness_pc,
        },
        "consistency": {"per_column": consistency_pc},
        "validity": {"per_column": validity_pc},
        "distribution": {"per_column": distribution_pc},
    }


def compute_adaptive_quality_score(metrics: dict[str, Any], anomaly_ratio: float) -> dict[str, Any]:
    """
    Combine completeness, uniqueness, anomaly signal, consistency — weights from dataset stress.
    """
    comp = metrics["completeness"]["overall"]
    dup_r = metrics["uniqueness"]["duplicate_row_ratio"]
    uniq_score = 1.0 - min(1.0, dup_r * 2)  # heavy duplicates pull score

    cons_scores = []
    for _c, v in metrics["consistency"]["per_column"].items():
        if isinstance(v, dict) and "consistency_score" in v:
            cons_scores.append(v["consistency_score"])
    consistency_mean = float(np.mean(cons_scores)) if cons_scores else 1.0

    anomaly_stress = min(1.0, max(0.0, anomaly_ratio * 2))
    anomaly_component = 1.0 - anomaly_stress

    # Stress vector drives adaptive weights (higher stress dimension gets more weight in the penalty)
    stress_missing = 1.0 - comp
    stress_dup = dup_r
    stress_anom = anomaly_stress
    stress_cons = 1.0 - consistency_mean

    eps = 1e-9
    raw = np.array([stress_missing, stress_dup, stress_anom, stress_cons], dtype=float) + eps
    w = raw / raw.sum()

    components = np.array([comp, uniq_score, anomaly_component, consistency_mean], dtype=float)
    score = float(np.clip(np.dot(w, components) * 100, 0, 100))

    return {
        "quality_score": round(score, 2),
        "weights": {
            "completeness": round(float(w[0]), 4),
            "uniqueness": round(float(w[1]), 4),
            "anomaly_integrity": round(float(w[2]), 4),
            "consistency": round(float(w[3]), 4),
        },
        "components": {
            "completeness": round(comp, 4),
            "uniqueness": round(uniq_score, 4),
            "anomaly_component": round(anomaly_component, 4),
            "consistency": round(consistency_mean, 4),
        },
    }
