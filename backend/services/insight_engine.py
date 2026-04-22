"""
Human-readable insights from computed metrics — interpretation, not hand-written domain rules.
"""

from __future__ import annotations

from typing import Any


def _rank_columns_by_missing(metrics: dict[str, Any], k: int = 5) -> list[tuple[str, float]]:
    pc = metrics["completeness"]["per_column"]
    ranked = sorted(
        ((c, v["missing_pct"]) for c, v in pc.items()),
        key=lambda x: -x[1],
    )
    return ranked[:k]


def _rank_columns_by_outliers(metrics: dict[str, Any], k: int = 5) -> list[tuple[str, float]]:
    pc = metrics["validity"]["per_column"]
    ranked = sorted(
        ((c, v.get("outlier_ratio", 0) or 0) for c, v in pc.items()),
        key=lambda x: -x[1],
    )
    return ranked[:k]


def generate_insights(
    profile: dict[str, Any],
    metrics: dict[str, Any],
    anomaly: dict[str, Any],
    score_block: dict[str, Any],
) -> list[str]:
    insights: list[str] = []
    n = profile.get("row_count", 0)
    ncol = profile.get("column_count", 0)
    if n == 0:
        insights.append("Dataset is empty — no quality assessment possible.")
        return insights

    insights.append(
        f"Analyzed {n} rows and {ncol} columns with adaptive statistical profiling (no preset rules)."
    )

    comp = metrics["completeness"]["overall"]
    rel_comp = "strong" if comp >= 0.95 else "moderate" if comp >= 0.85 else "weak"
    insights.append(
        f"Overall completeness is {rel_comp} for this sample (non-missing cell ratio ≈ {comp:.1%})."
    )

    dup_r = metrics["uniqueness"]["duplicate_row_ratio"]
    if dup_r > 0.01:
        insights.append(
            f"Duplicate rows account for about {dup_r:.1%} of the dataset — uniqueness may affect downstream joins."
        )

    top_miss = _rank_columns_by_missing(metrics, 3)
    for col, pct in top_miss:
        if pct > 1.0:
            insights.append(f"Column '{col}' shows relatively high missing values ({pct:.2f}%) in this sample.")

    top_out = _rank_columns_by_outliers(metrics, 3)
    for col, ratio in top_out:
        if ratio > 0.02:
            insights.append(
                f"Column '{col}' has a notable share of statistical outliers (≈ {ratio:.1%} of rows) under robust IQR/MAD checks."
            )

    ar = anomaly.get("anomaly_ratio", 0)
    if anomaly.get("method") == "isolation_forest" and ar > 0.02:
        insights.append(
            f"Unsupervised anomaly detection flags about {ar:.1%} of rows as multivariate anomalies (Isolation Forest, contamination adapted to data)."
        )

    skew_cols = []
    for col, dist in metrics["distribution"]["per_column"].items():
        if isinstance(dist, dict) and dist.get("skewness") is not None:
            sk = dist["skewness"]
            if abs(sk) > 1.0:
                skew_cols.append((col, sk))
    skew_cols.sort(key=lambda x: -abs(x[1]))
    for col, sk in skew_cols[:2]:
        direction = "right" if sk > 0 else "left"
        insights.append(f"Column '{col}' shows strong {direction} skew (skewness ≈ {sk:.2f}).")

    qs = score_block.get("quality_score")
    if qs is not None:
        insights.append(
            f"Adaptive quality score (0–100) is {qs}, weighting dimensions by how stressed each appears in THIS dataset."
        )

    return insights
