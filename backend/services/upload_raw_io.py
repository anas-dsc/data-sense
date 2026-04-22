"""
Load tabular uploads without automatic numeric/datetime inference.

All cell values are kept as strings for alignment / RAW comparison paths.
"""

from __future__ import annotations

import io

import pandas as pd


def read_upload_bytes_as_raw_strings(raw: bytes, filename: str) -> pd.DataFrame:
    """
    Parse CSV / Excel / Parquet bytes so column dtypes do not auto-infer numbers or dates.

    - CSV: dtype=str, keep_default_na=False (no silent NA parsing).
    - Excel: dtype=str for all columns.
    - Parquet: binary format carries types; cast all columns to str for a uniform RAW surface.
    """
    name = (filename or "").lower()
    if name.endswith(".csv"):
        return pd.read_csv(io.BytesIO(raw), dtype=str, keep_default_na=False)
    if name.endswith((".xlsx", ".xls")):
        return pd.read_excel(io.BytesIO(raw), dtype=str)
    if name.endswith(".parquet"):
        df = pd.read_parquet(io.BytesIO(raw))
        return df.astype(str)
    raise ValueError("Unsupported format. Use CSV, Excel (.xlsx), or Parquet.")
