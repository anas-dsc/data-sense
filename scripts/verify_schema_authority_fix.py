import sys

import pandas as pd


def run_fix(A: pd.DataFrame, B: pd.DataFrame, cols: list[dict], fix_cols: list[str]):
    # Import backend services with correct path on Windows.
    sys.path.insert(0, "backend")
    from services.alignment_engine import apply_alignment_sync, build_alignment_diff  # noqa: PLC0415

    key = [{"a_columns": ["id"], "b_columns": ["id"]}]

    before = build_alignment_diff(
        A,
        B,
        key_mapping=key,
        column_mapping=cols,
        scope={},
        sync_rules={},
        sync_direction="A_MATCH_B",
    )

    res = apply_alignment_sync(
        A,
        B,
        key_mapping=key,
        column_mapping=cols,
        sync_rules={},
        actions={
            "apply_modified_keys": [],
            "add_missing_keys": [],
            "strict_convert_columns_only": fix_cols,
        },
    )
    # NOTE: dataset_a.rows is record-serialized, so pandas dtypes are lost if we reconstruct a DataFrame.
    # Use dataset_a_dtypes for dtype verification.
    A2 = pd.DataFrame(res["dataset_a"]["rows"])

    after = build_alignment_diff(
        A2,
        B,
        key_mapping=key,
        column_mapping=cols,
        scope={},
        sync_rules={},
        sync_direction="A_MATCH_B",
    )
    return before, res, A2, after


def assert_match(after_report: dict, a_col: str):
    rec = next(r for r in after_report["structure_issues"]["type_comparison"] if r["a_column"] == a_col)
    assert rec["status"] == "MATCH", f"Expected MATCH for {a_col}, got {rec['status']} (A={rec['a_type']} B={rec['b_type']})"


def main():
    print("TEST 1: Basic mismatch -> fix (string -> int)")
    A = pd.DataFrame({"id": [1, 2, 3], "x": ["1", "2", "3"]})
    B = pd.DataFrame({"id": [1, 2, 3], "x": pd.Series([1, 2, 3], dtype="int64")})
    before, res, A2, after = run_fix(A, B, [{"a_column": "x", "b_column": "x"}], ["x"])
    print("before:", before["structure_issues"]["type_comparison"][0])
    print("after:", after["structure_issues"]["type_comparison"][0])
    print("dataset_a_dtypes['x'] =", res.get("dataset_a_dtypes", {}).get("x"))
    assert (res.get("dataset_a_dtypes", {}).get("x", "") or "").lower().startswith("int")
    assert_match(after, "x")

    print("\nTEST 2: Invalid values (string -> float, contains 'abc')")
    A = pd.DataFrame({"id": [1, 2, 3], "y": ["1.5", "abc", "2.0"]})
    B = pd.DataFrame({"id": [1, 2, 3], "y": pd.Series([1.5, 3.3, 2.0], dtype="float64")})
    _, res, A2, after = run_fix(A, B, [{"a_column": "y", "b_column": "y"}], ["y"])
    print("dataset_a_dtypes['y'] =", res.get("dataset_a_dtypes", {}).get("y"), "values =", A2["y"].tolist())
    assert res.get("dataset_a_dtypes", {}).get("y") == "float64"
    assert_match(after, "y")

    print("\nTEST 3: Idempotency (run Fix twice)")
    A = pd.DataFrame({"id": [1, 2, 3], "z": ["1", "2", "3"]})
    B = pd.DataFrame({"id": [1, 2, 3], "z": pd.Series([1, 2, 3], dtype="int64")})
    _, res, A2, _ = run_fix(A, B, [{"a_column": "z", "b_column": "z"}], ["z"])
    _, res2, A3, _ = run_fix(A2, B, [{"a_column": "z", "b_column": "z"}], ["z"])
    print("dtypes:", res.get("dataset_a_dtypes", {}).get("z"), "then", res2.get("dataset_a_dtypes", {}).get("z"))
    assert str(res.get("dataset_a_dtypes", {}).get("z")) == str(res2.get("dataset_a_dtypes", {}).get("z"))
    assert A2["z"].equals(A3["z"])

    print("\nTEST 4: dtype verification (print df_a.dtypes after Fix)")
    A = pd.DataFrame(
        {
            "id": [1, 2, 3],
            "a": ["1", "2", "x"],
            "b": ["true", "false", "maybe"],
            "c": ["2026-01-01", "bad", ""],
        }
    )
    B = pd.DataFrame(
        {
            "id": [1, 2, 3],
            "a": pd.Series([1, 2, 3], dtype="int64"),
            "b": pd.Series([True, False, True], dtype="bool"),
            "c": pd.to_datetime(["2026-01-01", "2026-01-02", "2026-01-03"]),
        }
    )
    cols = [
        {"a_column": "a", "b_column": "a"},
        {"a_column": "b", "b_column": "b"},
        {"a_column": "c", "b_column": "c"},
    ]
    _, res, A2, after = run_fix(A, B, cols, ["a", "b", "c"])
    print("dataset_a_dtypes:", res.get("dataset_a_dtypes"))
    assert (res.get("dataset_a_dtypes", {}).get("a", "") or "").lower().startswith("int")
    assert res.get("dataset_a_dtypes", {}).get("b") in ("bool", "boolean")
    assert "datetime64" in (res.get("dataset_a_dtypes", {}).get("c", "") or "")
    assert_match(after, "a")
    assert_match(after, "b")
    assert_match(after, "c")

    print("\nALL TESTS PASSED")


if __name__ == "__main__":
    main()

