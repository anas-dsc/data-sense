"""
Compare two datasets: schema overlap, drift on common columns, quality snapshots per side.
"""

from __future__ import annotations

from typing import Any

import pandas as pd

from .adaptive_quality import run_adaptive_assessment, sample_dataframe
from .drift_engine import compare_distributions

MAX_ANALYSIS_ROWS = 15_000


def _schema_block(df_a: pd.DataFrame, df_b: pd.DataFrame) -> dict[str, Any]:
    cols_a = {str(c) for c in df_a.columns}
    cols_b = {str(c) for c in df_b.columns}
    only_a = sorted(cols_a - cols_b)
    only_b = sorted(cols_b - cols_a)
    common = sorted(cols_a & cols_b)
    return {
        "only_in_a": only_a,
        "only_in_b": only_b,
        "common_columns": common,
        "counts": {
            "columns_a": len(cols_a),
            "columns_b": len(cols_b),
            "common": len(common),
        },
    }


def build_compare_report(df_a: pd.DataFrame, df_b: pd.DataFrame) -> dict[str, Any]:
    df_a = df_a.copy()
    df_b = df_b.copy()
    df_a.columns = [str(c) for c in df_a.columns]
    df_b.columns = [str(c) for c in df_b.columns]

    df_a, note_a = sample_dataframe(df_a, MAX_ANALYSIS_ROWS)
    df_b, note_b = sample_dataframe(df_b, MAX_ANALYSIS_ROWS)

    schema = _schema_block(df_a, df_b)
    common = schema["common_columns"]

    if common:
        drift = compare_distributions(df_a[common], df_b[common])
    else:
        drift = {
            "columns": {},
            "summary": {"common_columns": 0, "mean_drift_signal": 0.0},
        }

    quality_a = run_adaptive_assessment(df_a, sample_note=note_a)
    quality_b = run_adaptive_assessment(df_b, sample_note=note_b)

    qa = float(quality_a.get("score", {}).get("quality_score", 0) or 0)
    qb = float(quality_b.get("score", {}).get("quality_score", 0) or 0)
    gap = round(abs(qa - qb), 2)

    insights: list[str] = []
    if schema["only_in_a"] or schema["only_in_b"]:
        insights.append(
            f"Schema mismatch: {len(schema['only_in_a'])} column(s) only in source A, "
            f"{len(schema['only_in_b'])} only in source B."
        )
    if common:
        drift_mean = float(drift.get("summary", {}).get("mean_drift_signal", 0) or 0)
        if drift_mean > 0.25:
            insights.append(
                f"Strong distribution drift: mean drift signal {drift_mean:.2f} across {len(common)} shared column(s)."
            )
        elif drift_mean > 0.1:
            insights.append(
                f"Moderate drift: mean drift signal {drift_mean:.2f} — review top drifting columns."
            )
        else:
            insights.append(
                f"Aligned samples show relatively low drift (mean signal {drift_mean:.2f} on shared columns)."
            )
    else:
        insights.append("No overlapping column names — drift cannot be computed until schemas align.")

    if gap >= 8:
        insights.append(f"Quality score gap between sources: {gap} points (A ~{round(qa)}, B ~{round(qb)}).")

    return {
        "schema": schema,
        "drift": drift,
        "quality_a": quality_a,
        "quality_b": quality_b,
        "summary": {
            "quality_score_a": qa,
            "quality_score_b": qb,
            "quality_gap": gap,
            "mean_drift_signal": float(drift.get("summary", {}).get("mean_drift_signal", 0) or 0),
        },
        "insights": insights,
    }
