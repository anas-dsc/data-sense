import { describe, expect, it } from "vitest";
import { validateDataset } from "./validateDataset";
import { runValidation } from "./runValidation";
import { deriveInitialValidationScope, mergeValidationScope } from "./validationScope";
import type { ColumnConfigMap } from "../../components/config/columnConfigTypes";

const numericCol = (rules: NonNullable<ColumnConfigMap[string]["rules"]>): ColumnConfigMap[string] => ({
  data_type: "Numeric",
  rules,
});

const stringCol = (rules: NonNullable<ColumnConfigMap[string]["rules"]>): ColumnConfigMap[string] => ({
  data_type: "String",
  rules,
});

describe("validateDataset partial", () => {
  it("recomputes only requested columns and copies baseline for the rest", () => {
    const columnConfig: ColumnConfigMap = {
      A: stringCol({ string_rules: { trim: true } }),
      B: stringCol({}),
    };
    const rows = [{ A: " x", B: "ok" }];
    const full = validateDataset({ columns: ["A", "B"], rows, columnConfig });
    const partial = validateDataset({
      columns: ["A", "B"],
      rows: [{ A: "x", B: "ok" }],
      columnConfig,
      partial: { only: ["A"], reuseBaseline: full.columnResults },
    });
    expect(partial.columnResults.B).toEqual(full.columnResults.B);
    expect(partial.columnResults.A.valid).toBe(true);
  });
});

describe("validateDataset unique", () => {
  it("flags duplicate values when unique is set", () => {
    const columnConfig: ColumnConfigMap = {
      N: numericCol({ unique: true, numeric_rules: {} }),
    };
    const rows = [{ N: "1" }, { N: "2" }, { N: "1" }];
    const out = validateDataset({ columns: ["N"], rows, columnConfig });
    const dupes = out.columnResults.N?.errors.filter((e) => e.errorType === "duplicate_value") ?? [];
    expect(dupes.map((d) => d.rowIndex).sort((a, b) => a - b)).toEqual([0, 2]);
  });

  it("does not coerce numeric strings for uniqueness (leading zeros preserved)", () => {
    const columnConfig: ColumnConfigMap = {
      Phone: numericCol({ unique: true, numeric_rules: { digits_only: true } }),
    };
    const rows = [{ Phone: "0512345678" }, { Phone: "512345678" }];
    const out = validateDataset({ columns: ["Phone"], rows, columnConfig });
    expect(out.columnResults.Phone?.errors.filter((e) => e.errorType === "duplicate_value")).toHaveLength(0);
  });

  it("flags all rows in a duplicate group (keep=false semantics)", () => {
    const columnConfig: ColumnConfigMap = {
      S: stringCol({ unique: true, string_rules: {} }),
    };
    const rows = [{ S: "x" }, { S: "x" }];
    const out = validateDataset({ columns: ["S"], rows, columnConfig });
    const dupes = out.columnResults.S?.errors.filter((e) => e.errorType === "duplicate_value") ?? [];
    expect(dupes.map((d) => d.rowIndex).sort((a, b) => a - b)).toEqual([0, 1]);
  });

  it("does not enforce unique on Boolean or Date columns", () => {
    const columnConfig: ColumnConfigMap = {
      B: { data_type: "Boolean", rules: { unique: true, boolean_rules: { value_mode: "yes_no" } } },
      D: { data_type: "Date", rules: { unique: true, date_rules: { format: "YYYY-MM-DD" } } },
    };
    const rows = [
      { B: "yes", D: "2024-01-01" },
      { B: "yes", D: "2024-01-01" },
    ];
    const out = validateDataset({ columns: ["B", "D"], rows, columnConfig });
    expect(out.columnResults.B?.errors.filter((e) => e.errorType === "duplicate_value")).toHaveLength(0);
    expect(out.columnResults.D?.errors.filter((e) => e.errorType === "duplicate_value")).toHaveLength(0);
  });
});

describe("validateDataset rule coverage", () => {
  it("string: trim_spaces and min_length both reported", () => {
    const columnConfig: ColumnConfigMap = {
      S: stringCol({
        string_rules: {
          trim: true,
          min_length: 99,
        },
      }),
    };
    const rows = [{ S: "  hi " }];
    const out = validateDataset({ columns: ["S"], rows, columnConfig });
    const types = new Set(out.columnResults.S?.errors.map((e) => e.errorType));
    expect(types.has("trim_spaces")).toBe(true);
    expect(types.has("min_length")).toBe(true);
  });

  it("numeric: digits_only and min", () => {
    const columnConfig: ColumnConfigMap = {
      N: numericCol({ numeric_rules: { digits_only: true, min: 100 } }),
    };
    const rows = [{ N: "50" }, { N: "abc" }];
    const out = validateDataset({ columns: ["N"], rows, columnConfig });
    expect(out.columnResults.N?.errors.some((e) => e.errorType === "min")).toBe(true);
    expect(out.columnResults.N?.errors.some((e) => e.errorType === "not_numeric")).toBe(true);
  });

  it("numeric: structured_numeric skips min/max range", () => {
    const columnConfig: ColumnConfigMap = {
      N: numericCol({ numeric_rules: { structured_numeric: true, min: 100, fixed_length: 3 } }),
    };
    const rows = [{ N: "999" }];
    const out = validateDataset({ columns: ["N"], rows, columnConfig });
    expect(out.columnResults.N?.errors.some((e) => e.errorType === "min")).toBe(false);
  });

  it("boolean: invalid value", () => {
    const columnConfig: ColumnConfigMap = {
      B: { data_type: "Boolean", rules: { boolean_rules: { value_mode: "yes_no" } } },
    };
    const out = validateDataset({ columns: ["B"], rows: [{ B: "maybe" }], columnConfig });
    expect(out.columnResults.B?.errors[0]?.errorType).toBe("invalid_boolean");
  });

  it("date: range", () => {
    const columnConfig: ColumnConfigMap = {
      D: { data_type: "Date", rules: { date_rules: { format: "YYYY-MM-DD", range_from_ms: Date.UTC(2024, 0, 10) } } },
    };
    const out = validateDataset({ columns: ["D"], rows: [{ D: "2024-01-05" }], columnConfig });
    expect(out.columnResults.D?.errors[0]?.errorType).toBe("date_before_min");
  });

  it("runValidation merges scope and validates fullData shape", () => {
    const columnConfig: ColumnConfigMap = {
      A: stringCol({ string_rules: { trim: true } }),
    };
    const columns = ["A"];
    const rows = [{ A: " x" }];
    const scope = deriveInitialValidationScope(columns, columnConfig);
    const out = runValidation({ columns, columnConfig, validationScope: scope, rows });
    expect(out.columnResults.A?.errors.some((e) => e.errorType === "trim_spaces")).toBe(true);
    expect(out.effectiveColumns).toEqual(["A"]);
  });

  it("invalid regex: column configuration error only, no row errors", () => {
    const columnConfig: ColumnConfigMap = {
      S: stringCol({ string_rules: { pattern: "[bad" } }),
    };
    const out = validateDataset({
      columns: ["S"],
      rows: [{ S: "hello" }, { S: "world" }],
      columnConfig,
    });
    expect(out.columnResults.S?.columnConfigurationError).toBe("Invalid pattern configuration");
    expect(out.columnResults.S?.errors).toHaveLength(0);
    expect(out.columnResults.S?.valid).toBe(false);
  });

  it("mergeValidationScope: pattern disabled removes pattern from effective config", () => {
    const columnConfig: ColumnConfigMap = {
      S: stringCol({ string_rules: { trim: true, pattern: "^[A-Z]+$" } }),
    };
    const columns = ["S"];
    const scope = deriveInitialValidationScope(columns, columnConfig);
    scope.S!.active_rules = { ...scope.S!.active_rules, pattern: false };
    const { effectiveConfig } = mergeValidationScope(columns, columnConfig, scope);
    expect(effectiveConfig.S?.rules?.string_rules?.pattern).toBeUndefined();
    expect(effectiveConfig.S?.rules?.string_rules?.trim).toBe(true);
  });

  it("mergeValidationScope: date_range disabled strips bounds but keeps format — invalid cell still errors", () => {
    const columnConfig: ColumnConfigMap = {
      D: {
        data_type: "Date",
        rules: {
          date_rules: {
            format: "YYYY-MM-DD",
            range_from_ms: Date.UTC(2024, 0, 10),
          },
        },
      },
    };
    const columns = ["D"];
    const scope = deriveInitialValidationScope(columns, columnConfig);
    scope.D!.active_rules = { ...scope.D!.active_rules, date_range: false };
    const { effectiveConfig } = mergeValidationScope(columns, columnConfig, scope);
    expect(effectiveConfig.D?.rules?.date_rules?.range_from_ms).toBeUndefined();
    expect(effectiveConfig.D?.rules?.date_rules?.format).toBe("YYYY-MM-DD");
    const out = validateDataset({
      columns: ["D"],
      rows: [{ D: "not-a-date" }],
      columnConfig: effectiveConfig,
    });
    expect(out.columnResults.D?.errors.some((e) => e.errorType === "invalid_date")).toBe(true);
  });
});
