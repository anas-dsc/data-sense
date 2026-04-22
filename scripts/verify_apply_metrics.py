import sys
from typing import Any

import pandas as pd

# Allow running from repo root with `python scripts/verify_apply_metrics.py`
sys.path.insert(0, "backend")

from services.alignment_engine import apply_alignment_sync, build_alignment_diff  # noqa: E402


def _run_apply(df_a: pd.DataFrame, df_b: pd.DataFrame, *, config: dict[str, Any], actions: dict[str, Any]) -> dict[str, Any]:
    return apply_alignment_sync(
        df_a,
        df_b,
        key_mapping=config["key_mapping"],
        column_mapping=config.get("column_mapping"),
        sync_rules=config.get("sync_rules") or {},
        actions=actions,
    )


def _assert_int(res: dict[str, Any], path: str) -> int:
    cur: Any = res
    for part in path.split("."):
        cur = cur[part]
    assert isinstance(cur, int), f"{path} should be int, got {type(cur)}"
    return cur


def main() -> None:
    config = {"key_mapping": [{"a_columns": ["id"], "b_columns": ["id"]}], "column_mapping": [{"a_column": "name", "b_column": "name"}]}

    # 1) only rename (doesn't affect before/after value metrics much, but should not crash)
    df_a = pd.DataFrame({"id": [1, 2], "fullname": ["A", "B"]})
    df_b = pd.DataFrame({"id": [1, 2], "name": ["A", "B"]})
    config_rename = {**config, "column_mapping": [{"a_column": "fullname", "b_column": "name"}]}
    res = _run_apply(df_a, df_b, config=config_rename, actions={"apply_modified_keys": [], "add_missing_keys": [], "rename_columns": [{"a_column": "fullname", "b_column": "name"}]})
    _assert_int(res, "result.columns_renamed")

    # 2) only remove
    df_a = pd.DataFrame({"id": [1, 2, 3], "name": ["A", "B", "C"]})
    df_b = pd.DataFrame({"id": [1, 2], "name": ["A", "B"]})
    rep = build_alignment_diff(df_a, df_b, key_mapping=config["key_mapping"], column_mapping=config["column_mapping"], scope=None, sync_rules=None)
    extra = rep["extra_keys_in_a"]
    res = _run_apply(df_a, df_b, config=config, actions={"apply_modified_keys": [], "add_missing_keys": [], "remove_extra_keys": extra})
    assert _assert_int(res, "result.rows_removed") >= 1

    # 3) only add
    df_a = pd.DataFrame({"id": [1], "name": ["A"]})
    df_b = pd.DataFrame({"id": [1, 2, 3], "name": ["A", "B", "C"]})
    rep = build_alignment_diff(df_a, df_b, key_mapping=config["key_mapping"], column_mapping=config["column_mapping"], scope=None, sync_rules=None)
    missing = rep["missing_keys_in_a"]
    res = _run_apply(df_a, df_b, config=config, actions={"apply_modified_keys": [], "add_missing_keys": missing})
    assert _assert_int(res, "result.added_rows") >= 2

    # 4) mixed ops
    df_a = pd.DataFrame({"id": [1, 9], "name": ["X", "Z"]})
    df_b = pd.DataFrame({"id": [1, 2], "name": ["A", "B"]})
    rep = build_alignment_diff(df_a, df_b, key_mapping=config["key_mapping"], column_mapping=config["column_mapping"], scope=None, sync_rules=None)
    res = _run_apply(
        df_a,
        df_b,
        config=config,
        actions={
            "apply_modified_keys": [],
            "add_missing_keys": rep["missing_keys_in_a"],
            "remove_extra_keys": rep["extra_keys_in_a"],
            "apply_cells": [{"key": 1, "a_column": "name"}],
            "convert_types": True,
        },
    )
    _assert_int(res, "result.changed_values")

    # 5) no changes
    df_a = pd.DataFrame({"id": [1, 2], "name": ["A", "B"]})
    df_b = pd.DataFrame({"id": [1, 2], "name": ["A", "B"]})
    res = _run_apply(df_a, df_b, config=config, actions={"apply_modified_keys": [], "add_missing_keys": []})
    assert _assert_int(res, "result.changed_values") == 0

    print("OK: verify_apply_metrics.py passed")


if __name__ == "__main__":
    main()

