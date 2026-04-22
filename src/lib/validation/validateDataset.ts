import type { ColumnConfigMap, ColumnDataType } from "../../components/config/columnConfigTypes";
import { applyNumericPreset } from "./numericPreset";
import { validateBooleanCell } from "./booleanFieldValidation";
import { validateDateCell } from "./dateFieldValidation";
import { validateNumericCell } from "./numericFieldValidation";
import { validateStringCell } from "./stringFieldValidation";
import { isValidPatternSource } from "./patternCompile";
import { canonicalUniqueKey } from "./uniqueColumn";

export type ValidationError = {
  rowIndex: number;
  value: unknown;
  errorType: string;
  /** When the validator provides a concrete fix preview. */
  suggestedFix?: unknown;
};
export type ColumnValidationResult = {
  valid: boolean;
  errors: ValidationError[];
  /** Invalid rule configuration (e.g. bad regex); row validation is skipped for this column. */
  columnConfigurationError?: string;
};
export type ValidationOutput = { columnResults: Record<string, ColumnValidationResult> };

const INVALID_PATTERN_MSG = "Invalid pattern configuration";

function isEmptyRaw(v: unknown): boolean {
  // Validation must operate on raw values only.
  // Do NOT trim / normalize emptiness unless a rule explicitly asks for it.
  return v === null || v === undefined || v === "";
}

function collectDuplicateErrors(
  rows: Record<string, unknown>[],
  col: string,
  dataType: ColumnDataType
): { rowIndex: number; value: unknown; errorType: string }[] {
  const seen = new Map<string, number>();
  const flagged = new Set<number>();
  const errors: { rowIndex: number; value: unknown; errorType: string }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const value = rows[i]?.[col];
    if (isEmptyRaw(value)) continue;
    if (import.meta.env.DEV) {
      console.log({ rawValue: value, processedValue: value });
    }
    const key = canonicalUniqueKey(value, dataType);
    const firstIndex = seen.get(key);
    if (firstIndex !== undefined) {
      // keep=false semantics: flag ALL rows in a duplicate group (first occurrence included).
      if (!flagged.has(firstIndex)) {
        flagged.add(firstIndex);
        const firstValue = rows[firstIndex]?.[col];
        errors.push({ rowIndex: firstIndex, value: firstValue, errorType: "duplicate_value" });
      }
      if (!flagged.has(i)) {
        flagged.add(i);
        errors.push({ rowIndex: i, value, errorType: "duplicate_value" });
      }
    } else {
      seen.set(key, i);
    }
  }
  return errors;
}

export function validateDataset(args: {
  columns: string[];
  rows: Record<string, unknown>[];
  columnConfig: ColumnConfigMap;
  /** Recompute only these columns; shallow-copy the rest from {@link partial.reuseBaseline}. */
  partial?: { only: string[]; reuseBaseline: Record<string, ColumnValidationResult> };
}): ValidationOutput {
  const { columns, rows, columnConfig, partial } = args;
  const columnResults: Record<string, ColumnValidationResult> = {};
  const whitespaceNormCache = new Map<string, string>();

  for (const col of columns) {
    if (partial && !partial.only.includes(col)) {
      const b = partial.reuseBaseline[col];
      columnResults[col] = b
        ? {
            valid: b.valid,
            errors: [...b.errors],
            columnConfigurationError: b.columnConfigurationError,
          }
        : { valid: true, errors: [] };
      continue;
    }

    const cfg = columnConfig[col];
    const type = cfg?.data_type;
    const rules = cfg?.rules ?? {};
    const errors: ValidationError[] = [];

    if (type === "String") {
      const p = rules.string_rules?.pattern;
      if (typeof p === "string" && p.length > 0 && !isValidPatternSource(p)) {
        columnResults[col] = { valid: false, errors: [], columnConfigurationError: INVALID_PATTERN_MSG };
        continue;
      }
    }
    if (type === "Numeric") {
      const nr = applyNumericPreset(rules.numeric_rules ?? {});
      const p = nr.pattern;
      if (typeof p === "string" && p.length > 0 && !isValidPatternSource(p)) {
        columnResults[col] = { valid: false, errors: [], columnConfigurationError: INVALID_PATTERN_MSG };
        continue;
      }
    }

    for (let i = 0; i < rows.length; i++) {
      const value = rows[i]?.[col];

      if (type === "String") {
        errors.push(...validateStringCell(value, rules, i, whitespaceNormCache));
        continue;
      }

      if (type === "Numeric") {
        errors.push(...validateNumericCell(value, rules, i));
        continue;
      }

      if (type === "Boolean") {
        errors.push(...validateBooleanCell(value, rules, i));
        continue;
      }

      if (type === "Date") {
        errors.push(...validateDateCell(value, rules, i));
        continue;
      }

      if (rules.required && isEmptyRaw(value)) {
        errors.push({ rowIndex: i, value, errorType: "required" });
        continue;
      }
      if (isEmptyRaw(value)) continue;
    }

    if (rules.unique && type && type !== "Boolean" && type !== "Date") {
      errors.push(...collectDuplicateErrors(rows, col, type));
    }

    columnResults[col] = { valid: errors.length === 0, errors };
  }

  return { columnResults };
}

