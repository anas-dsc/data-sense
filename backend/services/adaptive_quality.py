"""
Orchestrates profiling, metrics, anomalies, insights into one structured report.
"""

from __future__ import annotations

import json
from typing import Any

import numpy as np
import pandas as pd

from .anomaly_engine import detect_anomalies, detect_anomalies_dbscan
from .data_profiler import profile_dataframe
from .insight_engine import generate_insights
from .quality_engine import compute_adaptive_quality_score, compute_quality_metrics


def _json_safe(obj: Any) -> Any:
    if obj is None:
        return None
    if isinstance(obj, bool):
        return obj
    if isinstance(obj, dict):
        return {str(k): _json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_json_safe(v) for v in obj]
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating,)):
        x = float(obj)
        return x if np.isfinite(x) else None
    if isinstance(obj, float):
        return obj if np.isfinite(obj) else None
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    if isinstance(obj, np.ndarray):
        return _json_safe(obj.tolist())
    if isinstance(obj, str):
        return obj
    if isinstance(obj, int):
        return obj
    if pd.isna(obj) and not isinstance(obj, (dict, list)):
        return None
    return obj


def run_adaptive_assessment(
    df: pd.DataFrame,
    *,
    sample_note: str | None = None,
) -> dict[str, Any]:
    """Full pipeline on a DataFrame (already sampled if needed)."""
    df = df.copy()
    # Normalize column names to strings
    df.columns = [str(c) for c in df.columns]

    profile = profile_dataframe(df)
    metrics = compute_quality_metrics(df)
    anomaly = detect_anomalies(df)
    dbscan_extra = detect_anomalies_dbscan(df)

    ar = float(anomaly.get("anomaly_ratio", 0))
    score_block = compute_adaptive_quality_score(metrics, ar)

    insights = generate_insights(profile, metrics, anomaly, score_block)

    columns_summary: dict[str, Any] = {}
    for col in df.columns:
        p = profile["columns"].get(str(col), {})
        mc = metrics["completeness"]["per_column"].get(str(col), {})
        vc = metrics["validity"]["per_column"].get(str(col), {})
        columns_summary[str(col)] = {
            "type": p.get("inferred_type", "unknown"),
            "missing": mc.get("missing_count", 0),
            "missing_pct": mc.get("missing_pct", 0),
            "outliers": vc.get("outliers_iqr_zscore_union", 0),
        }

    anomalies_list: list[dict[str, Any]] = []
    for idx in anomaly.get("anomaly_indices", [])[:100]:
        if idx < len(df):
            row = df.iloc[int(idx)]
            anomalies_list.append(
                {"row_index": int(idx), "preview": json.loads(row.to_json(date_format="iso"))}
            )

    sample_rows_raw = df.head(25)
    sample_rows = json.loads(sample_rows_raw.to_json(orient="records", date_format="iso"))
    sample_columns = [str(c) for c in df.columns.tolist()]

    report = {
        "summary": {
            "rows": profile["row_count"],
            "columns": profile["column_count"],
            "quality_score": score_block["quality_score"],
            "sample_note": sample_note,
        },
        "sample_preview": {
            "columns": sample_columns,
            "rows": sample_rows,
        },
        "profile": profile,
        "metrics": metrics,
        "score": score_block,
        "anomaly_detection": anomaly,
        "anomaly_detection_secondary": dbscan_extra,
        "columns": columns_summary,
        "anomalies": anomalies_list,
        "insights": insights,
    }
    return _json_safe(report)


def sample_dataframe(df: pd.DataFrame, max_rows: int) -> tuple[pd.DataFrame, str | None]:
    """Random sample for large tables — reproducible with fixed seed optional."""
    n = len(df)
    if n <= max_rows:
        return df, None
    rs = np.random.RandomState(42)
    idx = rs.choice(n, size=max_rows, replace=False)
    return df.iloc[sorted(idx)].reset_index(drop=True), f"Random sample of {max_rows} rows from {n} total."
