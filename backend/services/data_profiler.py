"""
Automatic structural profiling for arbitrary tabular data.
Uses dtype inference + heuristics — no domain rules.
"""

from __future__ import annotations

import math
from typing import Any

import pandas as pd


def _infer_column_kind(series: pd.Series) -> str:
    """Classify column as numeric | categorical | datetime | text."""
    s = series
    if s.dropna().empty:
        return "text"

    if pd.api.types.is_bool_dtype(s):
        return "categorical"

    if pd.api.types.is_numeric_dtype(s):
        return "numeric"

    # Try numeric coercion
    coerced = pd.to_numeric(s, errors="coerce")
    if coerced.notna().sum() / max(len(s), 1) >= 0.85:
        return "numeric"

    # Datetime: only for object/string-like columns (avoids noisy parsing on numbers)
    if s.dtype == object or pd.api.types.is_string_dtype(s):
        sample = s.dropna().head(min(200, len(s.dropna())))
        if len(sample) > 0:
            try:
                parsed = pd.to_datetime(sample, errors="coerce", utc=True)
                if parsed.notna().mean() >= 0.8:
                    return "datetime"
            except Exception:
                pass

    nunique = s.nunique(dropna=True)
    n = len(s.dropna())
    if n == 0:
        return "text"
    # High cardinality object columns → text; moderate unique ratio → categorical
    if nunique <= max(2, min(50, int(math.sqrt(max(n, 1))) * 2)) and (nunique / n) < 0.5:
        return "categorical"
    return "text"


def profile_dataframe(df: pd.DataFrame) -> dict[str, Any]:
    """
    Return row/column counts, column names, inferred logical types, and pandas dtypes.
    """
    rows = int(len(df))
    cols = [str(c) for c in df.columns.tolist()]
    columns: dict[str, Any] = {}
    for col in df.columns:
        s = df[col]
        kind = _infer_column_kind(s)
        columns[str(col)] = {
            "dtype": str(s.dtype),
            "inferred_type": kind,
            "name": str(col),
        }
    return {
        "row_count": rows,
        "column_count": len(cols),
        "column_names": cols,
        "columns": columns,
    }
