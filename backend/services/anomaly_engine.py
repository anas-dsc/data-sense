"""
Unsupervised anomaly detection — Isolation Forest (optional DBSCAN for density context).
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler

from .data_profiler import _infer_column_kind


def _prepare_feature_matrix(df: pd.DataFrame, max_features: int = 64) -> tuple[np.ndarray, list[str]]:
    """Encode mixed types for ML; cap dummy columns for wide categoricals."""
    parts: list[np.ndarray] = []
    names: list[str] = []
    for col in df.columns:
        s = df[col]
        kind = _infer_column_kind(s)
        if kind == "numeric" or pd.api.types.is_numeric_dtype(s):
            x = pd.to_numeric(s, errors="coerce").values.reshape(-1, 1)
            parts.append(x)
            names.append(str(col))
        elif kind == "datetime":
            try:
                dt = pd.to_datetime(s, errors="coerce", utc=True)
                # ordinal seconds
                ordv = dt.astype("int64").astype(float) / 1e9
                parts.append(ordv.values.reshape(-1, 1))
                names.append(str(col))
            except Exception:
                pass
        else:
            # categorical / text: one-hot top categories by frequency
            vc = s.astype(str).fillna("__NA__").value_counts()
            top = vc.head(max(2, min(20, len(vc)))).index.tolist()
            for t in top:
                flag = (s.astype(str).fillna("__NA__") == t).astype(float).values.reshape(-1, 1)
                parts.append(flag)
                names.append(f"{col}={t}")

    if not parts:
        return np.zeros((len(df), 0)), []

    X = np.hstack(parts)
    # Limit width for very wide tables
    if X.shape[1] > max_features:
        # Keep first columns (already ordered by column order) — variance-based slice
        variances = np.nanvar(X, axis=0)
        idx = np.argsort(-variances)[:max_features]
        X = X[:, idx]
        names = [names[i] for i in idx]
    return X, names


def _adaptive_contamination(df: pd.DataFrame, X: np.ndarray) -> float:
    """Derive contamination from data structure (IQR rough outlier rate on first numeric column)."""
    if X.size == 0:
        return 0.05
    n = len(df)
    # crude univariate outlier rate from first numeric feature if available
    col0 = df.columns[0]
    s = pd.to_numeric(df[col0], errors="coerce")
    if s.dropna().shape[0] < 5:
        return min(0.15, max(0.02, 5 / max(n, 1)))
    q1, q3 = s.quantile(0.25), s.quantile(0.75)
    iqr = q3 - q1
    if iqr == 0:
        rate = 0.05
    else:
        mask = (s < (q1 - 1.5 * iqr)) | (s > (q3 + 1.5 * iqr))
        rate = float(mask.sum() / max(n, 1))
    return float(min(0.45, max(0.02, rate + 0.01)))


def detect_anomalies(df: pd.DataFrame, random_state: int = 42) -> dict[str, Any]:
    n = len(df)
    if n < 5:
        return {
            "method": "none",
            "reason": "insufficient_rows",
            "anomaly_ratio": 0.0,
            "anomaly_indices": [],
            "scores": [],
        }

    X, _feat_names = _prepare_feature_matrix(df)
    if X.shape[1] == 0:
        return {
            "method": "none",
            "reason": "no_features",
            "anomaly_ratio": 0.0,
            "anomaly_indices": [],
            "scores": [],
        }

    imp = SimpleImputer(strategy="median")
    X_i = imp.fit_transform(X)
    scaler = StandardScaler(with_mean=True, with_std=True)
    X_s = scaler.fit_transform(X_i)

    contamination = _adaptive_contamination(df, X_s)
    max_samples = min(256, max(32, n))

    clf = IsolationForest(
        n_estimators=min(200, max(50, n // 2)),
        contamination=contamination,
        max_samples=max_samples,
        random_state=random_state,
        n_jobs=1,
    )
    clf.fit(X_s)
    pred = clf.predict(X_s)
    scores = clf.decision_function(X_s)

    anomaly_mask = pred == -1
    anomaly_indices = np.where(anomaly_mask)[0].tolist()
    ratio = float(len(anomaly_indices) / n)

    return {
        "method": "isolation_forest",
        "contamination_used": round(contamination, 6),
        "anomaly_ratio": round(ratio, 6),
        "anomaly_count": int(len(anomaly_indices)),
        "anomaly_indices": anomaly_indices[:500],
        "scores": scores.tolist()[:5000] if n <= 5000 else scores[:: max(1, n // 5000)].tolist(),
    }


def detect_anomalies_dbscan(df: pd.DataFrame, random_state: int = 42) -> dict[str, Any] | None:
    """Optional DBSCAN — only if sample size moderate; may return None if skipped."""
    from sklearn.cluster import DBSCAN

    n = len(df)
    if n < 20 or n > 8000:
        return None
    X, _ = _prepare_feature_matrix(df, max_features=32)
    if X.shape[1] == 0:
        return None
    imp = SimpleImputer(strategy="median")
    X_i = imp.fit_transform(X)
    scaler = StandardScaler()
    X_s = scaler.fit_transform(X_i)

    # Adaptive eps from k-distance heuristic (median pairwise distance sample)
    sample_idx = np.random.RandomState(random_state).choice(n, size=min(200, n), replace=False)
    sub = X_s[sample_idx]
    d = np.linalg.norm(sub[:, None] - sub[None, :], axis=-1)
    np.fill_diagonal(d, np.inf)
    eps = float(np.median(np.min(d, axis=1))) * 1.2
    eps = max(eps, 1e-6)

    db = DBSCAN(eps=eps, min_samples=max(3, min(10, n // 20)))
    labels = db.fit_predict(X_s)
    noise = int((labels == -1).sum())
    ratio = noise / n
    return {
        "method": "dbscan",
        "noise_ratio": round(ratio, 6),
        "noise_count": noise,
        "note": "DBSCAN noise points as loose anomalies (exploratory).",
    }
