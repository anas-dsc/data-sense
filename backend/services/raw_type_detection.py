"""
Read-only semantic type detection for tabular columns (typically all-string / RAW loads).

Does not modify the source Series or DataFrame. Used for alignment type_comparison UX
and for choosing apply-time cast targets when storage dtypes are identical (e.g. str vs str).
"""

from __future__ import annotations

import re
from typing import Any, Literal

import numpy as np
import pandas as pd

SemanticKind = Literal["empty", "string", "integer", "float", "datetime"]

_INT_RE = re.compile(r"^-?\d+$")


def _cell_as_probe_str(v: Any) -> str | None:
    """String form for detection probes only; does not mutate stored values."""
    if v is None:
        return None
    if isinstance(v, float) and np.isnan(v):
        return None
    if pd.isna(v):
        return None
    if isinstance(v, str):
        return None if v == "" else v
    return str(v)


def _collect_samples(series: pd.Series, cap: int = 5000) -> list[str]:
    out: list[str] = []
    for v in series.values:
        if len(out) >= cap:
            break
        s = _cell_as_probe_str(v)
        if s is not None:
            out.append(s)
    return out


def _all_parse_as_float(samples: list[str]) -> bool:
    for s in samples:
        try:
            float(s)
        except ValueError:
            return False
    return True


def _all_whole_number_floats(samples: list[str]) -> bool:
    for s in samples:
        try:
            x = float(s)
        except ValueError:
            return False
        if not np.isfinite(x):
            return False
        if abs(x) >= 2**53:
            return False
        if abs(x - round(x)) > 1e-9:
            return False
    return True


def _all_integer_tokens(samples: list[str]) -> bool:
    for s in samples:
        if not _INT_RE.match(s.strip()):
            return False
        try:
            int(s.strip())
        except ValueError:
            return False
    return True


def _looks_like_datetime(samples: list[str]) -> bool:
    if len(samples) < 2:
        # Single-sample columns happen after coercion or sparse data.
        # Treat as datetime only if the lone value parses cleanly and is not just a year/id token.
        if len(samples) != 1:
            return False
        s0 = samples[0].strip()
        if _INT_RE.match(s0) and len(s0) <= 4:
            return False
        ser0 = pd.to_datetime(pd.Series([s0], dtype=object), errors="coerce")
        if ser0.isna().iloc[0]:
            return False
        y = int(ser0.dt.year.iloc[0])
        if y < 1800 or y > 2200:
            return False
        return True
    # Skip if every sample is a plain small integer (likely IDs / years confusion).
    if all(_INT_RE.match(s.strip()) and len(s.strip()) <= 4 for s in samples):
        return False
    ser = pd.to_datetime(pd.Series(samples, dtype=object), errors="coerce")
    ok = int(ser.notna().sum())
    if ok < max(2, int(0.85 * len(samples))):
        return False
    # Reject if parsed values collapse to a trivial constant epoch noise.
    years = ser.dt.year.dropna()
    if years.empty:
        return False
    if int(years.min()) < 1800 or int(years.max()) > 2200:
        return False
    return True


def detect_column_semantic_type(series: pd.Series, *, max_samples: int = 5000) -> tuple[SemanticKind, str]:
    """
    Infer logical type from observed cell values without changing the Series.

    Returns (semantic_kind, ux_hint).
    """
    samples = _collect_samples(series, cap=max_samples)
    if not samples:
        return "empty", "No non-empty values — detected as empty."

    stripped = [s.strip() for s in samples]

    if _all_integer_tokens(stripped):
        return "integer", "Detected as whole numbers (integer)."

    if _all_parse_as_float(stripped):
        has_decimal_mark = any(("." in s) or ("e" in s.lower()) for s in stripped)
        if not has_decimal_mark and _all_whole_number_floats(stripped):
            return "integer", "Detected as whole numbers (integer)."
        return "float", "Detected as numeric (decimal or scientific notation)."

    if _looks_like_datetime(stripped):
        return "datetime", "Detected as date/time-like values."

    return "string", "Detected as text."


def target_numpy_dtype_for_semantic(kind: SemanticKind) -> np.dtype | None:
    """Target storage dtype on A when aligning toward B's semantic kind (None = no cast)."""
    if kind == "integer":
        return np.dtype("int64")
    if kind == "float":
        return np.dtype("float64")
    if kind == "datetime":
        return np.dtype("datetime64[ns]")
    if kind == "string":
        return np.dtype(object)
    return None
