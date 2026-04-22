"""Adaptive data quality assessment API — zero manual configuration."""

from __future__ import annotations

import json
import logging
import os
from typing import Any

import pandas as pd
from flask import Blueprint, request

from http_helpers import err, ok
from services.adaptive_quality import run_adaptive_assessment, sample_dataframe
from services.compare_engine import build_compare_report
from services.drift_engine import compare_distributions
from services.external_db_service import ExternalDbError, fetch_table_sample
from services.upload_raw_io import read_upload_bytes_as_raw_strings

quality_bp = Blueprint("quality", __name__)
logger = logging.getLogger(__name__)

MAX_BODY_ROWS = 12_000
MAX_ANALYSIS_ROWS = 15_000
MAX_PREVIEW_ROWS = 50
MAX_UPLOAD_BYTES = int(os.environ.get("DATASENSE_MAX_UPLOAD_MB", "20")) * 1024 * 1024


def _records_to_dataframe(body: dict[str, Any]) -> pd.DataFrame | None:
    rows = body.get("rows")
    columns = body.get("columns")
    if not isinstance(rows, list) or not rows:
        return None
    if columns is not None and isinstance(columns, list):
        df = pd.DataFrame(rows, columns=[str(c) for c in columns])
    else:
        df = pd.DataFrame(rows)
    return df


@quality_bp.post("/analyze-quality/table")
def analyze_quality_table():
    """
    Run assessment on a database table (server-side sample).

    Body: { "connection": {...}, "table": "name" }
    """
    body = request.get_json(silent=True) or {}
    conn = body.get("connection")
    table = body.get("table")
    if not isinstance(conn, dict):
        return err("Missing or invalid 'connection' object.", 400)
    if not table or not isinstance(table, str):
        return err("Missing or invalid 'table'.", 400)
    try:
        df = fetch_table_sample(conn, table.strip())
        df, note = sample_dataframe(df, MAX_ANALYSIS_ROWS)
        report = run_adaptive_assessment(df, sample_note=note)
        return ok("Quality assessment complete", report, 200)
    except ExternalDbError as e:
        status = 400 if e.code in ("validation", "not_found") else 502
        return err(str(e), status)
    except Exception as e:
        logger.exception("analyze-quality/table failed: %s", e)
        return err(f"Quality analysis failed: {e}", 500)


@quality_bp.post("/analyze-quality/upload")
def analyze_quality_upload():
    """
    Multipart file: field name `file` — CSV, Excel, Parquet.
    """
    if "file" not in request.files:
        return err("Missing file field 'file'.", 400)
    f = request.files["file"]
    if not f or not f.filename:
        return err("Empty upload.", 400)
    raw = f.read()
    if len(raw) > MAX_UPLOAD_BYTES:
        return err("File too large.", 413)
    name = (f.filename or "").lower()
    try:
        if name.endswith((".csv", ".xlsx", ".xls", ".parquet")):
            df = read_upload_bytes_as_raw_strings(raw, f.filename or "")
        else:
            return err("Unsupported format. Use CSV, Excel (.xlsx), or Parquet.", 400)
    except Exception as e:
        return err(f"Could not parse file: {e}", 400)

    try:
        df, note = sample_dataframe(df, MAX_ANALYSIS_ROWS)
        report = run_adaptive_assessment(df, sample_note=note)
        return ok("Quality assessment complete", report, 200)
    except Exception as e:
        logger.exception("analyze-quality/upload failed: %s", e)
        return err(f"Quality analysis failed: {e}", 500)


@quality_bp.post("/analyze-quality/records")
def analyze_quality_records():
    """
    JSON rows (e.g. from client-side preview).

    Body: { "rows": [ {...}, ... ], "columns": ["a","b"] optional }
    """
    body = request.get_json(silent=True) or {}
    df = _records_to_dataframe(body)
    if df is None:
        return err("Provide non-empty 'rows' (array of objects).", 400)
    if len(df) > MAX_BODY_ROWS:
        df = df.iloc[:MAX_BODY_ROWS].reset_index(drop=True)
        note = f"Truncated to first {MAX_BODY_ROWS} rows."
    else:
        note = None
    try:
        df, snote = sample_dataframe(df, MAX_ANALYSIS_ROWS)
        if note:
            snote = (snote + " " if snote else "") + note
        report = run_adaptive_assessment(df, sample_note=snote)
        return ok("Quality assessment complete", report, 200)
    except Exception as e:
        logger.exception("analyze-quality/records failed: %s", e)
        return err(f"Quality analysis failed: {e}", 500)


@quality_bp.post("/analyze-quality/drift")
def analyze_quality_drift():
    """
    Compare two aligned datasets (same column names).

    Body: { "dataset_a": { "rows": [...] }, "dataset_b": { "rows": [...] } }
    """
    body = request.get_json(silent=True) or {}
    a = body.get("dataset_a") or {}
    b = body.get("dataset_b") or {}
    df_a = _records_to_dataframe(a if isinstance(a, dict) else {})
    df_b = _records_to_dataframe(b if isinstance(b, dict) else {})
    if df_a is None or df_b is None:
        return err("Both dataset_a and dataset_b must have non-empty 'rows'.", 400)
    if len(df_a) > MAX_BODY_ROWS:
        df_a = df_a.iloc[:MAX_BODY_ROWS].reset_index(drop=True)
    if len(df_b) > MAX_BODY_ROWS:
        df_b = df_b.iloc[:MAX_BODY_ROWS].reset_index(drop=True)
    try:
        drift = compare_distributions(df_a, df_b)
    except Exception as e:
        return err(f"Drift analysis failed: {e}", 400)
    return ok("Drift analysis complete", drift, 200)


def _dataframe_from_upload_bytes(raw: bytes, filename: str) -> pd.DataFrame:
    return read_upload_bytes_as_raw_strings(raw, filename)


def _preview_payload(df: pd.DataFrame) -> dict[str, Any]:
    safe = df.where(pd.notnull(df), None)
    head = safe.head(MAX_PREVIEW_ROWS)
    return {
        "columns": [str(c) for c in head.columns.tolist()],
        "rows": head.to_dict(orient="records"),
        "row_count": int(len(safe)),
    }


@quality_bp.post("/analyze-quality/preview-upload")
def preview_upload():
    """
    Lightweight preview for uploaded files — used for Phase 1 column configuration.

    Multipart file: field name `file` — CSV, Excel, Parquet.
    Returns: { columns: [...], rows: [...], row_count: number }
    """
    if "file" not in request.files:
        return err("Missing file field 'file'.", 400)
    f = request.files["file"]
    if not f or not f.filename:
        return err("Empty upload.", 400)
    raw = f.read()
    if len(raw) > MAX_UPLOAD_BYTES:
        return err("File too large.", 413)
    try:
        df = _dataframe_from_upload_bytes(raw, f.filename or "")
    except Exception as e:
        return err(f"Could not parse file: {e}", 400)
    if df is None or len(df) == 0:
        return err("File has no rows.", 400)
    return ok("Preview loaded", _preview_payload(df), 200)


@quality_bp.post("/compare-quality")
def compare_quality_full():
    """
    Multipart form:
      a_mode, b_mode: "upload" | "database"
      a_file, b_file: optional file fields when mode is upload
      a_connection, b_connection: JSON string when mode is database
      a_table, b_table: table name when mode is database
    """
    a_mode = (request.form.get("a_mode") or "").strip().lower()
    b_mode = (request.form.get("b_mode") or "").strip().lower()
    if a_mode not in ("upload", "database") or b_mode not in ("upload", "database"):
        return err("a_mode and b_mode must be 'upload' or 'database'.", 400)

    def load_side(mode: str, prefix: str) -> pd.DataFrame:
        if mode == "upload":
            f = request.files.get(f"{prefix}_file")
            if not f or not f.filename:
                raise ValueError(f"Missing {prefix.upper()} file upload.")
            raw = f.read()
            if len(raw) > MAX_UPLOAD_BYTES:
                raise ValueError("File too large.")
            return _dataframe_from_upload_bytes(raw, f.filename or "")
        conn_raw = request.form.get(f"{prefix}_connection") or ""
        table = (request.form.get(f"{prefix}_table") or "").strip()
        try:
            conn = json.loads(conn_raw) if conn_raw else {}
        except json.JSONDecodeError:
            raise ValueError("Invalid connection JSON.")
        if not isinstance(conn, dict) or not table:
            raise ValueError("Missing database connection or table.")
        return fetch_table_sample(conn, table)

    try:
        df_a = load_side(a_mode, "a")
        df_b = load_side(b_mode, "b")
    except ExternalDbError as e:
        status = 400 if e.code in ("validation", "not_found") else 502
        return err(str(e), status)
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        logger.exception("compare-quality load failed: %s", e)
        return err(f"Could not load data: {e}", 400)

    if df_a is None or len(df_a) == 0:
        return err("Source A is empty or could not be read.", 400)
    if df_b is None or len(df_b) == 0:
        return err("Source B is empty or could not be read.", 400)

    try:
        report = build_compare_report(df_a, df_b)
        return ok("Comparison complete", report, 200)
    except Exception as e:
        logger.exception("compare-quality failed: %s", e)
        return err(f"Comparison failed: {e}", 500)
