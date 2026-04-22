"""
Alignment API: preview sources, compare via key mapping, and apply controlled sync to Dataset A.

Dataset B is always treated as read-only reference.
"""

from __future__ import annotations

import json
import logging
import os
from typing import Any

import pandas as pd
from flask import Blueprint, request

from http_helpers import err, ok
from services.alignment_engine import apply_alignment_sync, build_alignment_diff
from services.upload_raw_io import read_upload_bytes_as_raw_strings


def _merged_sync_rules(config: dict[str, Any]) -> dict[str, Any]:
    sr = dict(config.get("sync_rules") or {})
    scope = config.get("scope") or {}
    if isinstance(scope, dict) and "full_alignment" in scope:
        sr["full_alignment"] = bool(scope["full_alignment"])
    return sr
from services.external_db_service import ExternalDbError, fetch_table_sample

alignment_bp = Blueprint("alignment", __name__)
logger = logging.getLogger(__name__)

MAX_UPLOAD_BYTES = int(os.environ.get("DATASENSE_MAX_UPLOAD_MB", "20")) * 1024 * 1024


def ensure_valid_response(result: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(result, dict):
        return {
            "summary": {
                "rows_a": 0,
                "rows_b": 0,
                "matched_rows": 0,
                "missing_rows_in_a": 0,
                "extra_rows_in_a": 0,
                "modified_rows": 0,
            },
            "modified": [],
            "missing_keys_in_a": [],
            "extra_keys_in_a": [],
        }
    summary = result.get("summary")
    if not isinstance(summary, dict):
        summary = {}
    ap = result.get("alignment_plan")
    if not isinstance(ap, dict):
        ap = {
            "values_to_update": 0,
            "types_to_convert": 0,
            "columns_to_add_from_b": 0,
            "rows_to_add": 0,
        }
    return {
        **result,
        "summary": {
            "rows_a": summary.get("rows_a", 0),
            "rows_b": summary.get("rows_b", 0),
            "matched_rows": summary.get("matched_rows", 0),
            "missing_rows_in_a": summary.get("missing_rows_in_a", 0),
            "extra_rows_in_a": summary.get("extra_rows_in_a", 0),
            "modified_rows": summary.get("modified_rows", 0),
            "safe_value_fixes": summary.get("safe_value_fixes", 0),
            "type_mismatches": summary.get("type_mismatches", 0),
            "column_name_mismatches": summary.get("column_name_mismatches", 0),
        },
        "alignment_plan": ap,
        "modified": result.get("modified", []) if isinstance(result.get("modified"), list) else [],
        "missing_keys_in_a": result.get("missing_keys_in_a", []) if isinstance(result.get("missing_keys_in_a"), list) else [],
        "extra_keys_in_a": result.get("extra_keys_in_a", []) if isinstance(result.get("extra_keys_in_a"), list) else [],
    }


def _dataframe_from_upload_bytes(raw: bytes, filename: str) -> pd.DataFrame:
    return read_upload_bytes_as_raw_strings(raw, filename)


def _log_dataset_identity(where: str, df_a: pd.DataFrame, df_b: pd.DataFrame) -> None:
    """Debug: confirm each request uses freshly loaded frames (no server-side dataset cache)."""
    print(f"[align] {where} Dataset A rows: {len(df_a)}")
    print(f"[align] {where} Dataset A columns: {list(df_a.columns)}")
    print(f"[align] {where} Dataset B rows: {len(df_b)}")
    print(f"[align] {where} Dataset B columns: {list(df_b.columns)}")


def _validate_key_columns_present(df_a: pd.DataFrame, df_b: pd.DataFrame, config: dict[str, Any]) -> None:
    """Ensure key_mapping references columns that exist on the uploaded/loaded frames for this request."""
    km = config.get("key_mapping") or []
    if not isinstance(km, list):
        raise ValueError("key_mapping must be a list.")
    cols_a = {str(c) for c in df_a.columns}
    cols_b = {str(c) for c in df_b.columns}
    for i, part in enumerate(km):
        if not isinstance(part, dict):
            raise ValueError(f"key_mapping[{i}] must be an object.")
        for a_col in part.get("a_columns") or []:
            if str(a_col) not in cols_a:
                raise ValueError(f"Key column not found in Dataset A for this request: {a_col}")
        for b_col in part.get("b_columns") or []:
            if str(b_col) not in cols_b:
                raise ValueError(f"Key column not found in Dataset B for this request: {b_col}")


def _load_side(mode: str, prefix: str) -> pd.DataFrame:
    mode = (mode or "").strip().lower()
    if mode == "upload":
        f = request.files.get(f"{prefix}_file")
        if not f or not f.filename:
            raise ValueError(f"Missing {prefix.upper()} file upload.")
        raw = f.read()
        if len(raw) > MAX_UPLOAD_BYTES:
            raise ValueError("File too large.")
        return _dataframe_from_upload_bytes(raw, f.filename or "")

    if mode == "database":
        conn_raw = request.form.get(f"{prefix}_connection") or ""
        table = (request.form.get(f"{prefix}_table") or "").strip()
        try:
            conn = json.loads(conn_raw) if conn_raw else {}
        except json.JSONDecodeError:
            raise ValueError("Invalid connection JSON.")
        if not isinstance(conn, dict) or not table:
            raise ValueError("Missing database connection or table.")
        return fetch_table_sample(conn, table, stringify_cells=True)

    raise ValueError(f"{prefix}_mode must be 'upload' or 'database'.")


def _load_side_from_json(payload: dict[str, Any], prefix: str) -> pd.DataFrame:
    mode = (payload.get("mode") or "").strip().lower()
    if mode == "records":
        rows = payload.get("rows")
        cols = payload.get("columns")
        if not isinstance(rows, list) or not rows:
            raise ValueError(f"{prefix}: Provide non-empty rows.")
        if isinstance(cols, list) and cols:
            return pd.DataFrame(rows, columns=[str(c) for c in cols])
        return pd.DataFrame(rows)
    raise ValueError(f"{prefix}: Unsupported mode for JSON body.")


@alignment_bp.post("/align/compare")
def align_compare():
    """
    Compare two sources with mandatory key mapping.

    Multipart form:
      a_mode, b_mode: "upload" | "database"
      a_file/b_file or a_connection+a_table, b_connection+b_table
      config_json: JSON string with:
        - key_mapping: [{a_columns:[...], b_columns:[...]}] (required)
        - column_mapping: [{a_column, b_column}] (optional)
        - scope: {structure,row_existence,values}
        - sync_direction: "A_MATCH_B" | "B_MATCH_A"
        - sync_rules: {update_different_values, fill_missing_values, add_missing_rows, ignore_extra_rows}
    """
    a_mode = request.form.get("a_mode") or ""
    b_mode = request.form.get("b_mode") or ""
    config_raw = request.form.get("config_json") or ""
    try:
        config = json.loads(config_raw) if config_raw else {}
    except json.JSONDecodeError:
        return err("Invalid config_json.", 400)

    try:
        df_a = _load_side(a_mode, "a")
        df_b = _load_side(b_mode, "b")
    except ExternalDbError as e:
        status = 400 if e.code in ("validation", "not_found") else 502
        return err(str(e), status)
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        logger.exception("align/compare load failed: %s", e)
        return err(f"Could not load data: {e}", 400)

    if df_a is None or len(df_a) == 0:
        return err("Dataset A is empty or could not be read.", 400)
    if df_b is None or len(df_b) == 0:
        return err("Dataset B is empty or could not be read.", 400)

    _log_dataset_identity("compare", df_a, df_b)
    try:
        _validate_key_columns_present(df_a, df_b, config)
    except ValueError as e:
        return err(str(e), 400)

    try:
        report = build_alignment_diff(
            df_a,
            df_b,
            key_mapping=config.get("key_mapping"),
            column_mapping=config.get("column_mapping"),
            scope=config.get("scope"),
            sync_direction=config.get("sync_direction") or "A_MATCH_B",
            sync_rules=config.get("sync_rules"),
        )
        report = ensure_valid_response(report)
        return ok("Alignment comparison complete", report, 200)
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        logger.exception("align/compare failed: %s", e)
        print("ALIGNMENT ERROR:", str(e))
        safe = ensure_valid_response({})
        safe["error"] = str(e)
        return err(f"Alignment comparison failed: {e}", 500, safe)


@alignment_bp.post("/align/apply")
def align_apply():
    """
    Apply a controlled sync to Dataset A (only) using explicit user-selected actions.

    Multipart form:
      a_mode, b_mode + same inputs as /align/compare
      config_json: same as compare
      actions_json: JSON string:
        - apply_modified_keys: [key,...]
        - add_missing_keys: [key,...]
    """
    a_mode = request.form.get("a_mode") or ""
    b_mode = request.form.get("b_mode") or ""
    config_raw = request.form.get("config_json") or ""
    actions_raw = request.form.get("actions_json") or ""
    try:
        config = json.loads(config_raw) if config_raw else {}
    except json.JSONDecodeError:
        return err("Invalid config_json.", 400)
    try:
        actions = json.loads(actions_raw) if actions_raw else {}
    except json.JSONDecodeError:
        return err("Invalid actions_json.", 400)

    try:
        df_a = _load_side(a_mode, "a")
        df_b = _load_side(b_mode, "b")
    except ExternalDbError as e:
        status = 400 if e.code in ("validation", "not_found") else 502
        return err(str(e), status)
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        logger.exception("align/apply load failed: %s", e)
        return err(f"Could not load data: {e}", 400)

    if df_a is None or len(df_a) == 0:
        return err("Dataset A is empty or could not be read.", 400)
    if df_b is None or len(df_b) == 0:
        return err("Dataset B is empty or could not be read.", 400)

    _log_dataset_identity("apply", df_a, df_b)
    # Override mode: allow replacing A with B even if key columns are missing in A/B.
    # This bypasses key-based validation because apply_alignment_sync will short-circuit.
    if not bool(isinstance(actions, dict) and actions.get("replace_a_with_b")):
        try:
            _validate_key_columns_present(df_a, df_b, config)
        except ValueError as e:
            return err(str(e), 400)

    try:
        result = apply_alignment_sync(
            df_a,
            df_b,
            key_mapping=config.get("key_mapping"),
            column_mapping=config.get("column_mapping"),
            sync_rules=_merged_sync_rules(config),
            actions=actions,
        )
        return ok("Sync applied to Dataset A", result, 200)
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        logger.exception("align/apply failed: %s", e)
        print("ALIGNMENT ERROR:", str(e))
        return err(
            f"Sync failed: {e}",
            500,
            {
                "error": str(e),
                "result": {"updated_rows": 0, "changed_values": 0, "added_rows": 0},
                "dataset_a": {"columns": [], "rows": [], "row_count": 0},
                "change_log": [],
                "integrity": {"duplicate_keys_a": 0, "duplicate_keys_b": 0},
                "notes": {"a": None, "b": None},
            },
        )


@alignment_bp.post("/align/row-context")
def align_row_context():
    """
    Fetch the full row context for a matched key (A + B), using the same key mapping.

    Multipart form:
      a_mode, b_mode + same inputs as /align/compare
      config_json: must include key_mapping
      key_json: JSON value of the key (scalar or composite tuple/list representation)
    """
    a_mode = request.form.get("a_mode") or ""
    b_mode = request.form.get("b_mode") or ""
    config_raw = request.form.get("config_json") or ""
    key_raw = request.form.get("key_json") or ""
    try:
        config = json.loads(config_raw) if config_raw else {}
    except json.JSONDecodeError:
        return err("Invalid config_json.", 400)
    try:
        key_value = json.loads(key_raw) if key_raw else None
    except json.JSONDecodeError:
        return err("Invalid key_json.", 400)

    try:
        df_a = _load_side(a_mode, "a")
        df_b = _load_side(b_mode, "b")
    except ExternalDbError as e:
        status = 400 if e.code in ("validation", "not_found") else 502
        return err(str(e), status)
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        logger.exception("align/row-context load failed: %s", e)
        return err(f"Could not load data: {e}", 400)

    if df_a is None or len(df_a) == 0:
        return err("Dataset A is empty or could not be read.", 400)
    if df_b is None or len(df_b) == 0:
        return err("Dataset B is empty or could not be read.", 400)

    _log_dataset_identity("row-context", df_a, df_b)
    try:
        _validate_key_columns_present(df_a, df_b, config)
    except ValueError as e:
        return err(str(e), 400)

    # Reuse diff engine for key parsing + indexing by running minimal diff and then scanning.
    # For performance/clarity, we simply compute join keys here again via build_alignment_diff output rules.
    try:
        report = build_alignment_diff(
            df_a,
            df_b,
            key_mapping=config.get("key_mapping"),
            column_mapping=config.get("column_mapping"),
            scope={"structure": False, "row_existence": False, "values": False},
            sync_direction=config.get("sync_direction") or "A_MATCH_B",
            sync_rules=_merged_sync_rules(config),
        )
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        logger.exception("align/row-context diff failed: %s", e)
        return err(f"Could not compute row context: {e}", 500)

    # Build join keys again in the same manner as the engine does by calling compare with values disabled:
    # The report does not contain indexes; we must recompute. Keep it simple: use pandas merge on computed keys.
    try:
        # We can't import private helpers from the service cleanly here; compute by re-running compare with values on a tiny map:
        # Instead, do a small brute-force scan by reconstructing keys from the config mapping inside the service.
        # Pragmatic approach: rebuild full diff with values on and then locate the key in modified/missing/extra sets.
        # But we need actual row content, so we scan dataframe rows with the key mapping columns.
        key_mapping = config.get("key_mapping")
        if not isinstance(key_mapping, list) or not key_mapping:
            return err("Key mapping is required.", 400)

        df_a2 = df_a.copy()
        df_b2 = df_b.copy()
        df_a2.columns = [str(c) for c in df_a2.columns]
        df_b2.columns = [str(c) for c in df_b2.columns]

        def build_key(df: pd.DataFrame, mapping_entry: dict[str, Any], side: str) -> pd.Series:
            cols = mapping_entry.get("a_columns") if side == "a" else mapping_entry.get("b_columns")
            if not isinstance(cols, list) or not cols:
                raise ValueError("Invalid key mapping.")
            cols = [str(c) for c in cols]
            for c in cols:
                if c not in df.columns:
                    raise ValueError(f"Key column not found: {c}")
            if len(cols) == 1:
                return df[cols[0]].apply(lambda x: x)
            return df[cols].apply(lambda r: tuple(r.values.tolist()), axis=1)

        parts_a = []
        parts_b = []
        for entry in key_mapping:
            if not isinstance(entry, dict):
                raise ValueError("Invalid key mapping entry.")
            parts_a.append(build_key(df_a2, entry, "a"))
            parts_b.append(build_key(df_b2, entry, "b"))

        if len(parts_a) == 1:
            key_a = parts_a[0]
            key_b = parts_b[0]
        else:
            key_a = pd.concat(parts_a, axis=1).apply(lambda r: tuple(r.values.tolist()), axis=1)
            key_b = pd.concat(parts_b, axis=1).apply(lambda r: tuple(r.values.tolist()), axis=1)

        # Normalize incoming key_json into tuple form where appropriate (JSON lists represent tuples).
        lookup = tuple(key_value) if isinstance(key_value, list) else key_value

        match_a = df_a2.loc[key_a.apply(lambda x: tuple(x) if isinstance(x, list) else x) == lookup]
        match_b = df_b2.loc[key_b.apply(lambda x: tuple(x) if isinstance(x, list) else x) == lookup]

        row_a = match_a.iloc[0].to_dict() if len(match_a) else None
        row_b = match_b.iloc[0].to_dict() if len(match_b) else None
        safe_a = {str(k): (None if pd.isna(v) else v) for k, v in (row_a or {}).items()}
        safe_b = {str(k): (None if pd.isna(v) else v) for k, v in (row_b or {}).items()}

        return ok(
            "Row context loaded",
            {
                "key": key_value,
                "found_a": bool(row_a is not None),
                "found_b": bool(row_b is not None),
                "row_a": safe_a if row_a is not None else None,
                "row_b": safe_b if row_b is not None else None,
                "columns_a": [str(c) for c in df_a2.columns.tolist()],
                "columns_b": [str(c) for c in df_b2.columns.tolist()],
            },
            200,
        )
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        logger.exception("align/row-context failed: %s", e)
        print("ALIGNMENT ERROR:", str(e))
        return err(
            f"Row context failed: {e}",
            500,
            {
                "error": str(e),
                "key": key_value,
                "found_a": False,
                "found_b": False,
                "row_a": None,
                "row_b": None,
                "columns_a": [],
                "columns_b": [],
            },
        )

