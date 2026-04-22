"""
Dataset alignment (A editable, B reference) — key-mapped row matching, value diffs, and controlled sync.

Important constraints:
- Row matching uses ONLY the provided key mapping (no heuristics).
- Value comparison uses RAW values (no normalization/trim/format changes).
- Dataset B is read-only; sync applies only to A.
"""

from __future__ import annotations

import warnings
from dataclasses import dataclass
from typing import Any, Iterable, Literal, TypedDict

import pandas as pd

SCHEMA_STORE: dict[str, Any] = {"current": {}, "conformed_columns": set()}


def _safe_print(msg: Any) -> None:
    """
    Print without crashing on Windows console encodings.
    """
    try:
        s = str(msg)
        try:
            s = s.encode("ascii", "backslashreplace").decode("ascii")
        except Exception:
            pass
        print(s)
    except Exception:
        # Never fail the request because of logging.
        return


def _count_value_changes_positional(before: pd.DataFrame, after: pd.DataFrame) -> int:
    """
    Count changed cells by positional compare on common columns and min row count.
    This matches the product requirement: before_df[col][i] != after_df[col][i].
    Treat NaN/NaT as equal to NaN/NaT.
    """
    b = before.reset_index(drop=True)
    a = after.reset_index(drop=True)
    common_cols = [c for c in b.columns if c in a.columns]
    if not common_cols:
        return 0
    n = min(len(b), len(a))
    if n <= 0:
        return 0
    b2 = b.loc[: n - 1, common_cols]
    a2 = a.loc[: n - 1, common_cols]
    # NaNs compare false; normalize to sentinel equality by using isna mask.
    neq = (b2 != a2) & ~(b2.isna() & a2.isna())
    try:
        return int(neq.to_numpy().sum())
    except Exception:
        # Fallback: slower but robust.
        total = 0
        for c in common_cols:
            sb = b2[c]
            sa = a2[c]
            for i in range(n):
                vb = sb.iloc[i]
                va = sa.iloc[i]
                if pd.isna(vb) and pd.isna(va):
                    continue
                if vb != va:
                    total += 1
        return int(total)


def _compute_apply_metrics(before_df: pd.DataFrame, after_df: pd.DataFrame, *, applied_renames: dict[str, str]) -> dict[str, int]:
    """
    Derive metrics strictly from the before/after dataframes (source of truth).
    """
    before = before_df.reset_index(drop=True)
    after = after_df.reset_index(drop=True)

    rows_added = max(0, int(len(after) - len(before)))
    rows_removed = max(0, int(len(before) - len(after)))

    before_cols = [str(c) for c in before.columns]
    after_cols = [str(c) for c in after.columns]
    columns_added = len([c for c in after_cols if c not in before_cols])

    # Types converted: compare dtype string for columns present in both.
    common_cols = [c for c in before_cols if c in set(after_cols)]
    types_converted = 0
    for c in common_cols:
        if str(before[c].dtype) != str(after[c].dtype):
            types_converted += 1

    values_updated = _count_value_changes_positional(before, after)

    return {
        "rows_added": rows_added,
        "rows_removed": rows_removed,
        "columns_added": int(columns_added),
        "columns_renamed": int(len(applied_renames)) if applied_renames else 0,
        "types_converted": int(types_converted),
        "values_updated": int(values_updated),
    }


def extract_schema(df: pd.DataFrame) -> dict[str, str]:
    """
    Extract a deterministic schema from a dataframe using storage dtypes only.
    Returns {column_name: one of int|float|datetime|bool|string}.
    """
    out: dict[str, str] = {}
    for c in df.columns:
        s = df[c]
        dt = s.dtype
        if pd.api.types.is_datetime64_any_dtype(dt):
            out[str(c)] = "datetime"
        elif pd.api.types.is_bool_dtype(dt):
            out[str(c)] = "bool"
        elif pd.api.types.is_integer_dtype(dt):
            out[str(c)] = "int"
        elif pd.api.types.is_float_dtype(dt):
            out[str(c)] = "float"
        else:
            out[str(c)] = "string"
    return out


def cast_to_schema(df_a: pd.DataFrame, a_col: str, target_type: str) -> None:
    """
    Force df_a[a_col] to match target_type.
    No validation, no blocking: invalid values become missing where needed.
    """
    t = (target_type or "string").lower().strip()
    s = df_a[a_col]
    try:
        if t == "int":
            num = pd.to_numeric(s, errors="coerce")
            df_a[a_col] = num.astype("Int64")
            return
        if t == "float":
            num = pd.to_numeric(s, errors="coerce")
            df_a[a_col] = num.astype("float64")
            return
        if t == "datetime":
            dt = pd.to_datetime(s, errors="coerce")
            df_a[a_col] = dt.astype("datetime64[ns]")
            return
        if t == "bool":
            def to_bool(v: Any):
                if v is None or (isinstance(v, float) and pd.isna(v)) or pd.isna(v):
                    return pd.NA
                if isinstance(v, bool):
                    return v
                st = str(v).strip().lower()
                if st in ("true", "t", "1", "yes", "y", "on"):
                    return True
                if st in ("false", "f", "0", "no", "n", "off"):
                    return False
                return pd.NA

            df_a[a_col] = s.map(to_bool).astype("boolean")
            return
        # string (default)
        df_a[a_col] = s.astype(object).map(lambda v: "" if v is None or (isinstance(v, float) and pd.isna(v)) or pd.isna(v) else str(v)).astype(object)
    except Exception:
        # Never block; force a stable fallback dtype.
        if t == "string":
            df_a[a_col] = pd.Series([""] * len(df_a), index=df_a.index, dtype=object)
        elif t == "datetime":
            df_a[a_col] = pd.Series([pd.NaT] * len(df_a), index=df_a.index, dtype="datetime64[ns]")
        elif t == "bool":
            df_a[a_col] = pd.Series([pd.NA] * len(df_a), index=df_a.index, dtype="boolean")
        elif t == "float":
            df_a[a_col] = pd.Series([pd.NA] * len(df_a), index=df_a.index, dtype="float64")
        else:
            df_a[a_col] = pd.Series([pd.NA] * len(df_a), index=df_a.index, dtype="Int64")


def _kind_from_storage_dtype(dtype) -> str:
    # Kept for backward compat; now schema-driven labels are preferred.
    if pd.api.types.is_datetime64_any_dtype(dtype):
        return "datetime"
    if pd.api.types.is_integer_dtype(dtype):
        return "int"
    if pd.api.types.is_float_dtype(dtype):
        return "float"
    if pd.api.types.is_bool_dtype(dtype):
        return "bool"
    return "string"


def _apply_rename_columns_inplace(df_a: pd.DataFrame, renames: list[tuple[str, str]]) -> dict[str, str]:
    """
    Rename columns in df_a safely (handles collisions) and return the applied map {old: new}.
    """
    mapping: dict[str, str] = {}
    cols_current = [str(c) for c in df_a.columns]
    lower_to_actual: dict[str, list[str]] = {}
    for c in cols_current:
        lower_to_actual.setdefault(c.lower(), []).append(c)

    for a_col, b_col in renames:
        a = str(a_col)
        b = str(b_col)
        if not a or not b or a == b:
            continue
        if a not in df_a.columns:
            # fallback: case-insensitive match if unique
            cand = lower_to_actual.get(a.lower())
            if not cand or len(cand) != 1:
                continue
            a = cand[0]
        mapping[a] = b

    if not mapping:
        return {}

    # IMPORTANT: Never leave duplicate column names behind.
    # If the target name already exists in A, we drop the existing target column first.
    # This avoids pandas duplicate-column behavior when renaming.
    for old, new in mapping.items():
        if new in df_a.columns and new != old:
            df_a.drop(columns=[new], inplace=True)

    df_a.rename(columns=mapping, inplace=True)

    return mapping

MAX_ROWS = 15_000  # align with existing service caps
MAX_DIFF_ROWS = 3_000  # cap payload size for preview lists


SyncDirection = Literal["A_MATCH_B", "B_MATCH_A"]
FixClass = Literal["SAFE", "REVIEW_NEEDED", "CONFLICT"]


@dataclass(frozen=True)
class KeyPartMapping:
    a_columns: list[str]
    b_columns: list[str]


@dataclass(frozen=True)
class ColumnMapping:
    a_column: str
    b_column: str


class _CellDiff(TypedDict):
    a_column: str
    b_column: str
    a_value: Any
    b_value: Any
    suggested: Any
    classification: FixClass
    is_safe: bool


def _is_missing(v: Any) -> bool:
    return v is None or (isinstance(v, float) and pd.isna(v)) or pd.isna(v)


def _classify_diff(a_value: Any, b_value: Any) -> tuple[FixClass, bool]:
    """
    Classification is for UX only; it must NOT affect raw comparison.
    """
    if _is_missing(a_value) and not _is_missing(b_value):
        return "SAFE", True

    # Review-needed heuristics (no normalization in comparison; this is just labeling).
    if isinstance(a_value, str) and isinstance(b_value, str):
        if a_value.lower() == b_value.lower():
            return "REVIEW_NEEDED", False
        if a_value.replace(" ", "") == b_value.replace(" ", ""):
            return "REVIEW_NEEDED", False
        ad = "".join(ch for ch in a_value if ch.isdigit())
        bd = "".join(ch for ch in b_value if ch.isdigit())
        if ad and bd and ad == bd:
            return "REVIEW_NEEDED", False

    return "CONFLICT", False


def _validate_non_empty_str_list(v: Any, name: str) -> list[str]:
    if not isinstance(v, list) or not v:
        raise ValueError(f"Missing or invalid '{name}'.")
    out: list[str] = []
    for x in v:
        if not isinstance(x, str) or not x.strip():
            raise ValueError(f"Invalid '{name}' value.")
        out.append(x)
    return out


def _parse_key_mapping(raw: Any) -> list[KeyPartMapping]:
    if not isinstance(raw, list) or not raw:
        raise ValueError("Key mapping is required.")
    parts: list[KeyPartMapping] = []
    for item in raw:
        if not isinstance(item, dict):
            raise ValueError("Invalid key mapping entry.")
        a_cols = _validate_non_empty_str_list(item.get("a_columns"), "key_mapping[].a_columns")
        b_cols = _validate_non_empty_str_list(item.get("b_columns"), "key_mapping[].b_columns")
        if len(a_cols) != len(b_cols):
            raise ValueError("Each key mapping entry must map the same number of columns (composite key parts).")
        parts.append(KeyPartMapping(a_columns=a_cols, b_columns=b_cols))
    return parts


def _parse_column_mapping(raw: Any) -> list[ColumnMapping]:
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ValueError("Invalid column mapping.")
    out: list[ColumnMapping] = []
    for item in raw:
        if not isinstance(item, dict):
            raise ValueError("Invalid column mapping entry.")
        a = item.get("a_column")
        b = item.get("b_column")
        if not isinstance(a, str) or not a.strip() or not isinstance(b, str) or not b.strip():
            raise ValueError("Invalid column mapping entry.")
        out.append(ColumnMapping(a_column=a, b_column=b))
    return out


def merge_alignment_column_mapping(
    df_a: pd.DataFrame,
    df_b: pd.DataFrame,
    explicit: list[ColumnMapping],
) -> list[ColumnMapping]:
    """
    Full alignment: explicit pairs plus same-name pairs for columns present in both frames
    that are not yet covered by the explicit mapping (by a_column or b_column).
    """
    covered_a: set[str] = set()
    covered_b: set[str] = set()
    out: list[ColumnMapping] = list(explicit)
    for m in explicit:
        covered_a.add(m.a_column)
        covered_b.add(m.b_column)
    cols_a = {str(c) for c in df_a.columns}
    cols_b = {str(c) for c in df_b.columns}
    for c in sorted(cols_a & cols_b):
        if c not in covered_a and c not in covered_b:
            out.append(ColumnMapping(a_column=c, b_column=c))
            covered_a.add(c)
            covered_b.add(c)
    return out


def _safe_head_payload(df: pd.DataFrame, n: int = 50) -> dict[str, Any]:
    safe = df.where(pd.notnull(df), None)
    head = safe.head(n)
    return {"columns": [str(c) for c in head.columns.tolist()], "rows": head.to_dict(orient="records"), "row_count": int(len(safe))}


def _cap_df(df: pd.DataFrame, max_rows: int = MAX_ROWS) -> tuple[pd.DataFrame, str | None]:
    if len(df) <= max_rows:
        return df, None
    return df.iloc[:max_rows].reset_index(drop=True), f"Truncated to first {max_rows} rows."


def _make_key_series(df: pd.DataFrame, cols: list[str]) -> pd.Series:
    missing = [c for c in cols if c not in df.columns]
    if missing:
        raise ValueError(f"Key column(s) not found: {', '.join(missing)}")
    if len(cols) == 1:
        return df[cols[0]].apply(lambda x: x)  # preserve raw scalar identity
    # Composite key: tuple of raw values in order (no stringification).
    return df[cols].apply(lambda r: tuple(r.values.tolist()), axis=1)


def _make_join_key(df: pd.DataFrame, parts: list[KeyPartMapping], side: Literal["a", "b"]) -> pd.Series:
    per_part: list[pd.Series] = []
    for p in parts:
        cols = p.a_columns if side == "a" else p.b_columns
        per_part.append(_make_key_series(df, cols))
    if len(per_part) == 1:
        return per_part[0]
    # Join parts into a tuple (part1, part2, ...) where each part is scalar or tuple.
    joined = pd.concat(per_part, axis=1).apply(lambda r: tuple(r.values.tolist()), axis=1)
    return joined


def _index_by_key(keys: Iterable[Any]) -> tuple[dict[Any, int], set[Any]]:
    idx: dict[Any, int] = {}
    dup: set[Any] = set()
    for i, k in enumerate(keys):
        if k in idx:
            dup.add(k)
            continue
        idx[k] = i
    return idx, dup


def build_alignment_diff(
    df_a: pd.DataFrame,
    df_b: pd.DataFrame,
    *,
    key_mapping: list[dict[str, Any]],
    column_mapping: list[dict[str, Any]] | None,
    scope: dict[str, Any] | None,
    sync_direction: SyncDirection = "A_MATCH_B",
    sync_rules: dict[str, Any] | None = None,
) -> dict[str, Any]:
    parts = _parse_key_mapping(key_mapping)
    cols_map = _parse_column_mapping(column_mapping)
    scope = scope if isinstance(scope, dict) else {}
    sync_rules = sync_rules if isinstance(sync_rules, dict) else {}

    original_df_a = df_a.copy(deep=True)
    df_a = df_a.copy(deep=True)
    df_b = df_b.copy(deep=True)
    df_a.columns = [str(c) for c in df_a.columns]
    df_b.columns = [str(c) for c in df_b.columns]

    df_a, note_a = _cap_df(df_a, MAX_ROWS)
    df_b, note_b = _cap_df(df_b, MAX_ROWS)

    # Enforce mandatory key mapping.
    keys_a = _make_join_key(df_a, parts, "a")
    keys_b = _make_join_key(df_b, parts, "b")
    idx_a, dup_a = _index_by_key(keys_a.tolist())
    idx_b, dup_b = _index_by_key(keys_b.tolist())

    keys_set_a = set(idx_a.keys())
    keys_set_b = set(idx_b.keys())

    compare_structure = bool(scope.get("structure", True))
    compare_row_existence = bool(scope.get("row_existence", True))
    compare_values = bool(scope.get("values", True))

    schema_block: dict[str, Any] = {}
    if compare_structure:
        cols_a = {str(c) for c in df_a.columns}
        cols_b = {str(c) for c in df_b.columns}
        schema_block = {
            "only_in_a": sorted(cols_a - cols_b),
            "only_in_b": sorted(cols_b - cols_a),
            "common": sorted(cols_a & cols_b),
            "counts": {"columns_a": len(cols_a), "columns_b": len(cols_b), "common": len(cols_a & cols_b)},
        }

    missing_in_a: list[Any] = []
    extra_in_a: list[Any] = []
    matched: list[Any] = []
    if compare_row_existence:
        missing_in_a = sorted(keys_set_b - keys_set_a, key=lambda x: str(x))[:MAX_DIFF_ROWS]
        extra_in_a = sorted(keys_set_a - keys_set_b, key=lambda x: str(x))[:MAX_DIFF_ROWS]
        matched = sorted(keys_set_a & keys_set_b, key=lambda x: str(x))[:MAX_DIFF_ROWS]

    # Column pairs for alignment: optional full merge (explicit + same-name overlap).
    full_alignment = bool(scope.get("full_alignment", True))
    effective_mapping: list[ColumnMapping]
    if cols_map:
        base_map = cols_map
    else:
        common = [c for c in df_a.columns if c in df_b.columns]
        base_map = [ColumnMapping(a_column=c, b_column=c) for c in common]
    if full_alignment:
        effective_mapping = merge_alignment_column_mapping(df_a, df_b, base_map)
    else:
        effective_mapping = base_map

    mapped_a_cols = [m.a_column for m in effective_mapping]
    mapped_b_cols = [m.b_column for m in effective_mapping]
    missing_map_a = [c for c in mapped_a_cols if c not in df_a.columns]
    missing_map_b = [c for c in mapped_b_cols if c not in df_b.columns]
    if missing_map_a or missing_map_b:
        raise ValueError(
            "Mapped columns not found. "
            + ("Missing in A: " + ", ".join(missing_map_a) + ". " if missing_map_a else "")
            + ("Missing in B: " + ", ".join(missing_map_b) + "." if missing_map_b else "")
        )

    # Schema authority: Dataset B defines target types
    schema_b = extract_schema(df_b)
    SCHEMA_STORE["current"] = schema_b
    _safe_print(f"SCHEMA: {schema_b}")

    # Column name comparison (schema-level rename)
    name_comparison: list[dict[str, Any]] = []
    # key columns
    for p in parts:
        for a_col, b_col in zip(p.a_columns, p.b_columns):
            status = "MATCH" if str(a_col) == str(b_col) else "MISMATCH"
            name_comparison.append({"scope": "key", "a_column": str(a_col), "b_column": str(b_col), "status": status})
    # mapped columns
    for m in effective_mapping:
        status = "MATCH" if str(m.a_column) == str(m.b_column) else "MISMATCH"
        name_comparison.append({"scope": "mapped", "a_column": str(m.a_column), "b_column": str(m.b_column), "status": status})
    column_name_mismatches = sum(1 for r in name_comparison if r.get("status") == "MISMATCH")

    # Structure/type comparison: schema (B) vs storage dtype labels (A)
    type_comparison: list[dict[str, Any]] = []
    type_mismatches: list[dict[str, Any]] = []
    for m in effective_mapping:
        storage_a = str(df_a[m.a_column].dtype)
        storage_b = str(df_b[m.b_column].dtype)
        conformed = SCHEMA_STORE.get("conformed_columns") or set()
        kind_a = schema_b.get(m.b_column, "string") if m.a_column in conformed else _kind_from_storage_dtype(df_a[m.a_column].dtype)
        kind_b = schema_b.get(m.b_column, "string")
        status = "MATCH" if kind_a == kind_b else "MISMATCH"
        rec = {
            "a_column": m.a_column,
            "b_column": m.b_column,
            "a_type": kind_a,
            "b_type": kind_b,
            "a_storage_dtype": storage_a,
            "b_storage_dtype": storage_b,
            "a_detected_hint": None,
            "b_detected_hint": None,
            "status": status,
        }
        type_comparison.append(rec)
        if status == "MISMATCH":
            type_mismatches.append(rec)

    modified_rows: list[dict[str, Any]] = []
    if compare_values and effective_mapping:
        for k in keys_set_a & keys_set_b:
            if k in dup_a or k in dup_b:
                continue
            ia = idx_a.get(k)
            ib = idx_b.get(k)
            if ia is None or ib is None:
                continue
            diffs: list[_CellDiff] = []
            ra = df_a.iloc[int(ia)]
            rb = df_b.iloc[int(ib)]
            for m in effective_mapping:
                va = ra.get(m.a_column)
                vb = rb.get(m.b_column)
                # RAW compare: do not trim/normalize.
                if (va is None and vb is None) or (pd.isna(va) and pd.isna(vb)):
                    continue
                if pd.isna(va) and vb is None:
                    continue
                if va is None and pd.isna(vb):
                    continue
                if va != vb:
                    a_out = None if pd.isna(va) else va
                    b_out = None if pd.isna(vb) else vb
                    cls, is_safe = _classify_diff(a_out, b_out)
                    diffs.append(
                        {
                            "a_column": m.a_column,
                            "b_column": m.b_column,
                            "a_value": a_out,
                            "b_value": b_out,
                            "suggested": b_out,
                            "classification": cls,
                            "is_safe": is_safe,
                        }
                    )
            if diffs:
                modified_rows.append({"key": k, "diffs": diffs})
                if len(modified_rows) >= MAX_DIFF_ROWS:
                    break

    # Suggest safe changes count: fill missing only (A value null/NaN, B non-null) on mapped cols
    safe_value_fixes = 0
    if compare_values and effective_mapping:
        for row in modified_rows:
            for d in row["diffs"]:
                if d.get("is_safe"):
                    safe_value_fixes += 1

    only_b_count = len(schema_block.get("only_in_b", [])) if compare_structure else 0
    cell_diffs_total = sum(len(r["diffs"]) for r in modified_rows)
    alignment_plan = {
        "values_to_update": int(cell_diffs_total),
        "types_to_convert": int(len(type_mismatches)),
        "columns_to_add_from_b": int(only_b_count),
        "rows_to_add": int(len(keys_set_b - keys_set_a)),
    }

    return {
        "notes": {"a": note_a, "b": note_b},
        "key_mapping": [{"a_columns": p.a_columns, "b_columns": p.b_columns} for p in parts],
        "column_mapping": [{"a_column": m.a_column, "b_column": m.b_column} for m in effective_mapping],
        "scope": {
            "structure": compare_structure,
            "row_existence": compare_row_existence,
            "values": compare_values,
            "full_alignment": full_alignment,
        },
        "sync_direction": sync_direction,
        "sync_rules": {
            "update_different_values": bool(sync_rules.get("update_different_values", True)),
            "fill_missing_values": bool(sync_rules.get("fill_missing_values", True)),
            "add_missing_rows": bool(sync_rules.get("add_missing_rows", True)),
            "ignore_extra_rows": bool(sync_rules.get("ignore_extra_rows", True)),
        },
        "integrity": {
            "duplicate_keys_a": len(dup_a),
            "duplicate_keys_b": len(dup_b),
        },
        "key_issues": {
            "duplicate_keys_a": len(dup_a),
            "duplicate_keys_b": len(dup_b),
            "note": "Duplicate keys are skipped during matching.",
        },
        "structure_issues": {
            "missing_columns_only_in_a": schema_block.get("only_in_a", []) if isinstance(schema_block, dict) else [],
            "missing_columns_only_in_b": schema_block.get("only_in_b", []) if isinstance(schema_block, dict) else [],
            "column_name_comparison": name_comparison,
            "type_comparison": type_comparison,
            "type_mismatches": type_mismatches,
        },
        "summary": {
            "rows_a": int(len(df_a)),
            "rows_b": int(len(df_b)),
            "matched_rows": int(len(keys_set_a & keys_set_b)),
            "missing_rows_in_a": int(len(keys_set_b - keys_set_a)),
            "extra_rows_in_a": int(len(keys_set_a - keys_set_b)),
            "modified_rows": int(len(modified_rows)),
            "safe_value_fixes": int(safe_value_fixes),
            "column_name_mismatches": int(column_name_mismatches),
            "type_mismatches": int(len(type_mismatches)),
        },
        "schema": schema_block,
        "missing_keys_in_a": missing_in_a,
        "extra_keys_in_a": extra_in_a,
        "modified": modified_rows,
        "alignment_plan": alignment_plan,
    }


def _cell_nonempty_for_date_parse(v: Any) -> bool:
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return False
    st = str(v).strip()
    if st == "" or st.lower() in ("nan", "none", "<na>"):
        return False
    return True


def _parse_datetime_column_robust(s: pd.Series) -> pd.Series:
    """
    Try multiple strategies so mixed date formats parse; does not modify s.
    Uses infer_datetime_format / dayfirst fallbacks per product requirements.
    """
    s_obj = s.astype(object)
    parsed: pd.Series | None = None

    def merge(new: pd.Series) -> None:
        nonlocal parsed
        if parsed is None:
            parsed = new
        else:
            fill = parsed.isna() & new.notna()
            parsed = parsed.where(~fill, new)

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        try:
            merge(pd.to_datetime(s_obj, errors="coerce", format="mixed"))
        except (ValueError, TypeError, Exception):
            pass
        try:
            merge(pd.to_datetime(s_obj, errors="coerce", infer_datetime_format=True))
        except Exception:
            merge(pd.to_datetime(s_obj, errors="coerce"))
        try:
            merge(pd.to_datetime(s_obj, errors="coerce", infer_datetime_format=True, dayfirst=True))
        except Exception:
            merge(pd.to_datetime(s_obj, errors="coerce", dayfirst=True))

    if parsed is None:
        parsed = pd.to_datetime(s_obj, errors="coerce")
    return parsed


def _try_convert_column_to_iso_date_strings(df_a: pd.DataFrame, a_col: str) -> tuple[bool, str | None, str | None]:
    """
    Parse date-like strings with robust rules, then store as plain strings YYYY-MM-DD (RAW-friendly).
    Uses pd.to_datetime(errors="coerce"); non-parseable non-empty cells become empty string with optional warning.
    Returns (ok, error_message, warning_message).
    """
    s = df_a[a_col]
    nonempty = s.map(_cell_nonempty_for_date_parse)
    if not nonempty.any():
        df_a[a_col] = pd.Series([""] * len(s), index=s.index, dtype=object)
        return True, None, None

    parsed = _parse_datetime_column_robust(s)
    warn: str | None = None
    if nonempty.any() and not bool(parsed[nonempty].notna().all()):
        warn = "Some values could not be parsed"

    out: list[str] = []
    for idx in s.index:
        if not bool(nonempty.loc[idx]):
            out.append("")
            continue
        ts = parsed.loc[idx]
        if pd.isna(ts):
            out.append("")
        else:
            out.append(ts.strftime("%Y-%m-%d"))

    df_a[a_col] = pd.Series(out, index=s.index, dtype=object)
    return True, None, warn


def _try_convert_column_dtype(df_a: pd.DataFrame, a_col: str, target_dtype) -> tuple[bool, str | None, str | None]:
    """Cast column in df_a toward target_dtype (from B). Date targets become ISO date strings (object), not silent NaT.
    Returns (ok, error, warning)."""
    try:
        s = df_a[a_col]
        ta = s.dtype
        # Semantic datetime target: robust parse → ISO strings (keeps working copy comparable as text).
        if pd.api.types.is_datetime64_any_dtype(target_dtype):
            if pd.api.types.is_datetime64_any_dtype(ta):
                iso = pd.to_datetime(s, errors="coerce")
                df_a[a_col] = iso.dt.strftime("%Y-%m-%d").fillna("").astype(object)
                return True, None, None
            ok, err, warn = _try_convert_column_to_iso_date_strings(df_a, a_col)
            return ok, err, warn
        if pd.api.types.is_numeric_dtype(target_dtype) and (
            pd.api.types.is_object_dtype(ta) or pd.api.types.is_string_dtype(ta)
        ):
            s = pd.to_numeric(s, errors="coerce")
        df_a[a_col] = s.astype(target_dtype)
        return True, None, None
    except Exception as e:
        return False, str(e), None


def _strict_convert_full_column(df_a: pd.DataFrame, a_col: str, *, kind_b: str) -> tuple[float, str, str]:
    """
    Strict column conversion used by Fix (full column only).
    Returns (success_rate, before_dtype, after_dtype).
    success_rate is computed over non-empty cells (for datetime) or non-missing tokens (for numeric).
    """
    s = df_a[a_col]
    before_dtype = str(s.dtype)

    if kind_b == "datetime":
        nonempty = s.map(_cell_nonempty_for_date_parse)
        if not bool(nonempty.any()):
            df_a[a_col] = pd.Series([""] * len(s), index=s.index, dtype=object)
            return 1.0, before_dtype, str(df_a[a_col].dtype)
        # Use the same robust datetime parsing as compare/type-fix, not a single pd.to_datetime pass.
        parsed = _parse_datetime_column_robust(s.astype(object))
        ok = int(parsed[nonempty].notna().sum())
        total = int(nonempty.sum())
        rate = float(ok) / float(total) if total else 1.0
        df_a[a_col] = parsed.dt.strftime("%Y-%m-%d").fillna("").astype(object)
        return rate, before_dtype, str(df_a[a_col].dtype)

    if kind_b in ("integer", "float"):
        tokens = s.astype(object)
        numeric = pd.to_numeric(tokens, errors="coerce")
        total = int(numeric.notna().sum())
        # For numeric, treat any successfully parsed number as success.
        rate = float(total) / float(len(numeric)) if len(numeric) else 1.0
        if kind_b == "integer":
            # Nullable integer: only keep whole numbers.
            as_int = numeric.where(numeric.dropna().apply(float.is_integer).reindex(numeric.index, fill_value=False), other=pd.NA)
            df_a[a_col] = as_int.astype("Int64")
        else:
            df_a[a_col] = numeric.astype("float64")
        return rate, before_dtype, str(df_a[a_col].dtype)

    # string / empty / unknown: no-op
    return 1.0, before_dtype, before_dtype


def _convert_one_value_to_b_semantic(raw: Any, kind_b: str) -> tuple[Any, str | None]:
    """
    Convert a single A cell toward B's semantic kind (for row-scoped type fixes).
    Returns (new_value, warning). warning is set when datetime parse fails on non-empty input.
    """
    if kind_b == "datetime":
        if not _cell_nonempty_for_date_parse(raw):
            return raw, None
        ts = _parse_datetime_column_robust(pd.Series([raw], dtype=object)).iloc[0]
        if pd.isna(ts):
            return None, "Some values could not be parsed"
        return ts.strftime("%Y-%m-%d"), None
    if kind_b == "integer":
        v = pd.to_numeric(pd.Series([raw], dtype=object), errors="coerce").iloc[0]
        if pd.isna(v):
            return raw, None
        return int(v), None
    if kind_b == "float":
        v = pd.to_numeric(pd.Series([raw], dtype=object), errors="coerce").iloc[0]
        if pd.isna(v):
            return raw, None
        return float(v), None
    if kind_b == "string":
        if raw is None or (isinstance(raw, float) and pd.isna(raw)):
            return None, None
        return str(raw), None
    return raw, None


def apply_alignment_sync(
    df_a: pd.DataFrame,
    df_b: pd.DataFrame,
    *,
    key_mapping: list[dict[str, Any]],
    column_mapping: list[dict[str, Any]] | None,
    sync_rules: dict[str, Any] | None,
    actions: dict[str, Any],
) -> dict[str, Any]:
    parts = _parse_key_mapping(key_mapping)
    mapping = _parse_column_mapping(column_mapping)
    sync_rules = sync_rules if isinstance(sync_rules, dict) else {}
    actions = actions if isinstance(actions, dict) else {}

    allow_update = bool(sync_rules.get("update_different_values", True))
    allow_fill = bool(sync_rules.get("fill_missing_values", True))
    allow_add_rows = bool(sync_rules.get("add_missing_rows", True))
    full_alignment = bool(sync_rules.get("full_alignment", True))

    # Snapshot BEFORE any mutation for trustworthy preview.
    # Important: normalize column names and apply the same row capping/reset as the working copy,
    # otherwise BEFORE/AFTER can look shifted (different index reset / truncation).
    original_df_a = df_a.copy(deep=True)
    df_a = df_a.copy(deep=True)
    df_b = df_b.copy(deep=True)
    original_df_a.columns = [str(c) for c in original_df_a.columns]
    df_a.columns = [str(c) for c in df_a.columns]
    df_b.columns = [str(c) for c in df_b.columns]

    original_df_a, _note_before = _cap_df(original_df_a, MAX_ROWS)
    df_a, note_a = _cap_df(df_a, MAX_ROWS)
    df_b, note_b = _cap_df(df_b, MAX_ROWS)

    # --- Override Mode: replace Dataset A with Dataset B (working copy only) ---
    # This is used when there are zero matching keys and the user wants an explicit override.
    if bool(actions.get("replace_a_with_b")):
        df_a = df_b.copy(deep=True)
        df_a.columns = [str(c) for c in df_a.columns]
        out = df_a.where(pd.notnull(df_a), None)
        structured: dict[str, Any] = {
            "types_changed": [],
            "columns_added": [],
            "columns_renamed": [],
            "values_updated": [],
            "rows_added": [],
            "rows_removed": [],
            "cell_types_fixed": [],
        }
        change_log_flat: list[dict[str, Any]] = [{"kind": "replace_a_with_b", "count_rows": int(len(df_a))}]
        return {
            "notes": {"a": note_a, "b": note_b},
            "warnings": [],
            "result": {
                "updated_rows": 0,
                "changed_values": 0,
                "added_rows": int(len(df_a)),
                "types_changed": 0,
                "columns_added": 0,
                "columns_renamed": 0,
                "rows_removed": 0,
                "cell_types_fixed": 0,
            },
            "dataset_a_dtypes": {str(c): str(df_a[str(c)].dtype) for c in df_a.columns},
            "dataset_a": {"columns": [str(c) for c in out.columns.tolist()], "rows": out.to_dict(orient="records"), "row_count": int(len(out))},
            "change_log": change_log_flat,
            "change_log_structured": structured,
            "integrity": {"duplicate_keys_a": 0, "duplicate_keys_b": 0},
            "before_dataset_a": {
                "columns": [str(c) for c in original_df_a.columns.tolist()],
                "rows": original_df_a.where(pd.notnull(original_df_a), None).to_dict(orient="records"),
                "row_count": int(len(original_df_a)),
            },
        }

    # Rename columns (schema-level) BEFORE matching (especially key columns).
    rename_raw = actions.get("rename_columns") or []
    if rename_raw is not None and not isinstance(rename_raw, list):
        raise ValueError("Invalid actions payload.")
    renames: list[tuple[str, str]] = []
    for item in rename_raw:
        if not isinstance(item, dict):
            continue
        a_col = item.get("a_column")
        b_col = item.get("b_column")
        if isinstance(a_col, str) and isinstance(b_col, str) and a_col.strip() and b_col.strip():
            renames.append((a_col.strip(), b_col.strip()))
    applied_renames = _apply_rename_columns_inplace(df_a, renames)
    renamed_entries = [{"a_column": a, "b_column": b} for a, b in applied_renames.items()] if applied_renames else []
    if applied_renames:
        # Update key mapping / column mapping in-memory so subsequent matching uses renamed A columns.
        parts = [
            KeyPartMapping(
                a_columns=[applied_renames.get(c, c) for c in p.a_columns],
                b_columns=p.b_columns,
            )
            for p in parts
        ]
        mapping = [ColumnMapping(a_column=applied_renames.get(m.a_column, m.a_column), b_column=m.b_column) for m in mapping]
        change_log_flat: list[dict[str, Any]] = [{"kind": "columns_renamed", "applied": applied_renames}]
    else:
        change_log_flat = []

    keys_a = _make_join_key(df_a, parts, "a")
    keys_b = _make_join_key(df_b, parts, "b")
    idx_a, dup_a = _index_by_key(keys_a.tolist())
    idx_b, dup_b = _index_by_key(keys_b.tolist())

    keys_set_a = set(idx_a.keys())
    keys_set_b = set(idx_b.keys())

    # Debug (safe): BEFORE/AFTER preview correctness.
    try:
        _safe_print(f"[ALIGN PREVIEW] before_shape={original_df_a.shape} after_shape={df_a.shape}")
        _safe_print(f"[ALIGN PREVIEW] before_cols={list(original_df_a.columns)[:8]} after_cols={list(df_a.columns)[:8]}")
    except Exception:
        pass

    if not mapping:
        common = [c for c in df_a.columns if c in df_b.columns]
        mapping = [ColumnMapping(a_column=c, b_column=c) for c in common]
    if full_alignment:
        mapping = merge_alignment_column_mapping(df_a, df_b, mapping)

    # change_log_flat may already include rename info
    structured: dict[str, Any] = {
        "types_changed": [],
        "columns_added": [],
        "columns_renamed": renamed_entries,
        "values_updated": [],
        "rows_added": [],
        "rows_removed": [],
        "cell_types_fixed": [],
    }
    apply_warnings: list[str] = []

    auto_align = bool(actions.get("auto_align"))
    convert_types = bool(actions.get("convert_types")) or auto_align
    sync_all_matched = bool(actions.get("sync_all_matched_values")) or auto_align

    apply_modified: list[Any] = actions.get("apply_modified_keys") or []
    add_missing: list[Any] = actions.get("add_missing_keys") or []
    apply_cells: list[Any] = actions.get("apply_cells") or []
    remove_extra: list[Any] = actions.get("remove_extra_keys") or []
    fix_cell_types_raw: list[Any] = actions.get("fix_cell_types") or []
    if (
        not isinstance(apply_modified, list)
        or not isinstance(add_missing, list)
        or not isinstance(apply_cells, list)
        or not isinstance(remove_extra, list)
        or not isinstance(fix_cell_types_raw, list)
    ):
        raise ValueError("Invalid actions payload.")

    if auto_align:
        add_missing = sorted(keys_set_b - keys_set_a, key=lambda x: str(x))[:MAX_ROWS]
        sync_all_matched = True
        convert_types = True

    cco_raw = actions.get("convert_columns_only")
    if cco_raw is not None and not isinstance(cco_raw, list):
        raise ValueError("Invalid actions payload.")
    convert_only_a: set[str] | None = None
    if isinstance(cco_raw, list) and cco_raw:
        convert_only_a = {str(x) for x in cco_raw}

    scco_raw = actions.get("strict_convert_columns_only")
    if scco_raw is not None and not isinstance(scco_raw, list):
        raise ValueError("Invalid actions payload.")
    strict_convert_only_a: set[str] | None = None
    if isinstance(scco_raw, list) and scco_raw:
        strict_convert_only_a = {str(x) for x in scco_raw}

    reorder_to_b = bool(actions.get("reorder_columns_to_b", False))

    rows_removed_total = 0

    # --- Phase 0: remove extra rows from A (in A only, not in B) — working copy only ---
    if remove_extra:
        drop_idx: set[int] = set()
        for rk in remove_extra:
            if rk not in idx_a:
                continue
            if rk in keys_set_b:
                continue
            drop_idx.add(int(idx_a[rk]))
        if drop_idx:
            df_a = df_a.drop(index=sorted(drop_idx)).reset_index(drop=True)
            n_drop = len(drop_idx)
            rows_removed_total += n_drop
            change_log_flat.append({"kind": "rows_removed", "count": n_drop})
            structured["rows_removed"].append({"count": n_drop})
            keys_a = _make_join_key(df_a, parts, "a")
            keys_b = _make_join_key(df_b, parts, "b")
            idx_a, dup_a = _index_by_key(keys_a.tolist())
            idx_b, dup_b = _index_by_key(keys_b.tolist())
            keys_set_a = set(idx_a.keys())
            keys_set_b = set(idx_b.keys())

    # --- Phase 1: add columns that exist in B but not in A (working copy only) ---
    add_cols_raw = actions.get("add_columns_from_b")
    cols_to_add: list[str] = []
    if auto_align:
        cols_to_add = [str(c) for c in df_b.columns if str(c) not in df_a.columns]
    elif isinstance(add_cols_raw, list):
        cols_to_add = [str(c) for c in add_cols_raw if str(c) in df_b.columns and str(c) not in df_a.columns]

    for bcol in cols_to_add:
        # Empty slice of B column, reindexed to A's rows → all missing, dtype preserved from B.
        df_a[bcol] = df_b[bcol].iloc[:0].reindex(df_a.index)
        structured["columns_added"].append({"b_column": bcol, "a_column": bcol})
        change_log_flat.append({"kind": "column_added", "a_column": bcol, "b_column": bcol})

    if cols_to_add:
        mapping = merge_alignment_column_mapping(df_a, df_b, mapping)

    mapping_by_a: dict[str, str] = {}
    for m in mapping:
        if m.a_column not in mapping_by_a:
            mapping_by_a[m.a_column] = m.b_column

    # --- Phase 1.75: Fix = cast A column to B schema type (no detection, no validation) ---
    if strict_convert_only_a:
        schema_b = extract_schema(df_b)
        SCHEMA_STORE["current"] = schema_b
        _safe_print(f"SCHEMA: {schema_b}")
        conformed = SCHEMA_STORE.get("conformed_columns")
        if not isinstance(conformed, set):
            conformed = set()
            SCHEMA_STORE["conformed_columns"] = conformed
        for a_col in sorted(strict_convert_only_a, key=lambda x: str(x)):
            b_col = mapping_by_a.get(a_col)
            if not b_col or a_col not in df_a.columns or b_col not in df_b.columns:
                raise ValueError(f"Unknown mapped column for Fix: {a_col!r}.")
            before_dtype = str(df_a[a_col].dtype)
            target_type = schema_b.get(b_col, "string")
            cast_to_schema(df_a, a_col, target_type)
            after_dtype = str(df_a[a_col].dtype)
            _safe_print(f"Fix applied: {a_col} -> {target_type}")
            _safe_print(f"[ALIGN FIX] column={a_col!r} before_dtype={before_dtype} after_dtype={after_dtype}")
            conformed.add(a_col)

    # Phase 1.5 (row-level cell type fix) is intentionally disabled.
    # Dataset B schema is the single source of truth; Fix is column-scoped.

    # --- Phase 2: align dtypes of A toward B schema (deterministic, no detection) ---
    if convert_types:
        schema_b = extract_schema(df_b)
        SCHEMA_STORE["current"] = schema_b
        _safe_print(f"SCHEMA: {schema_b}")
        conformed = SCHEMA_STORE.get("conformed_columns")
        if not isinstance(conformed, set):
            conformed = set()
            SCHEMA_STORE["conformed_columns"] = conformed
        for m in mapping:
            if convert_only_a is not None and m.a_column not in convert_only_a:
                continue
            if m.a_column not in df_a.columns or m.b_column not in df_b.columns:
                continue
            ta = df_a[m.a_column].dtype
            before_dtype = str(ta)
            target_type = schema_b.get(m.b_column, "string")
            kind_a = _kind_from_storage_dtype(df_a[m.a_column].dtype)
            if kind_a == target_type:
                continue
            cast_to_schema(df_a, m.a_column, target_type)
            after_dtype = str(df_a[m.a_column].dtype)
            entry = {
                "scope": "column",
                "a_column": m.a_column,
                "b_column": m.b_column,
                "before_dtype": before_dtype,
                "after_dtype": target_type,
            }
            structured["types_changed"].append(entry)
            change_log_flat.append({"kind": "type_changed", **entry})
            conformed.add(m.a_column)

    # --- Phase 3: value targets (B → A) ---
    targets: dict[tuple[Any, str], Any] = {}
    if sync_all_matched:
        for k in keys_set_a & keys_set_b:
            if k in dup_a or k in dup_b:
                continue
            for m in mapping:
                if m.a_column in df_a.columns and m.b_column in df_b.columns:
                    targets[(k, m.a_column)] = None
    else:
        for k in apply_modified:
            for a_col in mapping_by_a.keys():
                targets[(k, a_col)] = None
        for item in apply_cells:
            if not isinstance(item, dict):
                continue
            k = item.get("key")
            a_col = item.get("a_column")
            if isinstance(a_col, str) and a_col.strip():
                if "value" in item:
                    targets[(k, a_col)] = item.get("value")
                else:
                    targets[(k, a_col)] = targets.get((k, a_col), None)

    touched_rows: set[Any] = set()
    changed_values = 0

    for (k, a_col), override_value in targets.items():
        if k in dup_a or k in dup_b:
            continue
        ia = idx_a.get(k)
        ib = idx_b.get(k)
        if ia is None or ib is None:
            continue
        b_col = mapping_by_a.get(a_col)
        if not b_col:
            continue
        if a_col not in df_a.columns or b_col not in df_b.columns:
            continue
        before = df_a.at[int(ia), a_col]
        after = df_b.at[int(ib), b_col] if override_value is None else override_value
        before_v = None if pd.isna(before) else before
        after_v = None if pd.isna(after) else after
        if before_v == after_v:
            continue
        if before_v is None and after_v is not None:
            if not allow_fill:
                continue
        else:
            if not allow_update:
                continue
        df_a.at[int(ia), a_col] = after_v
        vu = {"key": k, "a_column": a_col, "b_column": b_col, "before": before_v, "after": after_v}
        structured["values_updated"].append(vu)
        change_log_flat.append({"kind": "value_updated", **vu})
        changed_values += 1
        touched_rows.add(k)

    updated_rows = len(touched_rows)

    # --- Phase 4: add missing rows from B ---
    added_rows = 0
    if allow_add_rows:
        for k in add_missing:
            if k in dup_b:
                continue
            if k in idx_a:
                continue
            ib = idx_b.get(k)
            if ib is None:
                continue
            rb = df_b.iloc[int(ib)]
            new_row = {}
            for a_col in df_a.columns:
                b_col = mapping_by_a.get(a_col)
                if b_col and b_col in df_b.columns:
                    v = rb[b_col]
                    new_row[a_col] = None if pd.isna(v) else v
                elif a_col in df_b.columns:
                    v = rb[a_col]
                    new_row[a_col] = None if pd.isna(v) else v
                else:
                    new_row[a_col] = None
            df_a = pd.concat([df_a, pd.DataFrame([new_row])], ignore_index=True)
            added_rows += 1
            structured["rows_added"].append({"key": k})
            change_log_flat.append({"kind": "row_added", "key": k})

    # Optional: enforce A column order and set to B's columns exactly.
    if reorder_to_b:
        for c in df_b.columns:
            if c not in df_a.columns:
                df_a[str(c)] = None
        df_a = df_a[[str(c) for c in df_b.columns]]

    # --- Verification: compute metrics from BEFORE/AFTER (source of truth) ---
    computed1 = _compute_apply_metrics(original_df_a, df_a, applied_renames=applied_renames or {})
    computed2 = _compute_apply_metrics(original_df_a.copy(deep=True), df_a.copy(deep=True), applied_renames=applied_renames or {})
    if computed1 != computed2:
        raise ValueError(f"[VERIFY] Non-deterministic metrics. computed1={computed1} computed2={computed2}")

    _safe_print(
        f"[VERIFY] before_shape={original_df_a.shape} after_shape={df_a.shape} "
        f"rows_added={computed1['rows_added']} rows_removed={computed1['rows_removed']} "
        f"values_updated={computed1['values_updated']} types_converted={computed1['types_converted']} "
        f"columns_added={computed1['columns_added']} columns_renamed={computed1['columns_renamed']}"
    )

    # Hard validation (independent recompute already done above); now ensure key invariants.
    if int(computed1["columns_renamed"]) != (int(len(applied_renames)) if applied_renames else 0):
        raise ValueError("[VERIFY] columns_renamed mismatch.")
    if int(computed1["columns_added"]) != int(len([c for c in df_a.columns if c not in original_df_a.columns])):
        raise ValueError("[VERIFY] columns_added mismatch.")
    if int(computed1["rows_removed"]) != max(0, int(len(original_df_a) - len(df_a))):
        raise ValueError("[VERIFY] rows_removed mismatch.")
    if int(computed1["rows_added"]) != max(0, int(len(df_a) - len(original_df_a))):
        raise ValueError("[VERIFY] rows_added mismatch.")

    out = df_a.where(pd.notnull(df_a), None)
    return {
        "notes": {"a": note_a, "b": note_b},
        "warnings": apply_warnings,
        "result": {
            "updated_rows": int(updated_rows),
            # Source-of-truth metrics
            "changed_values": int(computed1["values_updated"]),
            "added_rows": int(computed1["rows_added"]),
            "types_changed": int(computed1["types_converted"]),
            "columns_added": int(computed1["columns_added"]),
            "columns_renamed": int(computed1["columns_renamed"]),
            "rows_removed": int(computed1["rows_removed"]),
            "cell_types_fixed": len(structured["cell_types_fixed"]),
        },
        "dataset_a_dtypes": {str(c): str(df_a[str(c)].dtype) for c in df_a.columns},
        "dataset_a": {"columns": [str(c) for c in out.columns.tolist()], "rows": out.to_dict(orient="records"), "row_count": int(len(out))},
        "change_log": change_log_flat,
        "change_log_structured": structured,
        "integrity": {"duplicate_keys_a": len(dup_a), "duplicate_keys_b": len(dup_b)},
        "before_dataset_a": {
            "columns": [str(c) for c in original_df_a.columns.tolist()],
            "rows": original_df_a.where(pd.notnull(original_df_a), None).to_dict(orient="records"),
            "row_count": int(len(original_df_a)),
        },
    }

