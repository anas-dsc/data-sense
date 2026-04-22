import type { ColumnConfigMap } from "../../components/config/columnConfigTypes";
import { mergeValidationScope, type ValidationScope } from "./validationScope";
import type { ColumnValidationResult, ValidationOutput } from "./validateDataset";
import { validateDataset } from "./validateDataset";

/**
 * Pure validation pipeline (no UI). Merges scope + rules, then runs {@link validateDataset}.
 */
export function runValidation(input: {
  columns: string[];
  columnConfig: ColumnConfigMap;
  validationScope: ValidationScope;
  rows: Record<string, unknown>[];
  partial?: { only: string[]; reuseBaseline: Record<string, ColumnValidationResult> };
}): ValidationOutput & { effectiveColumns: string[]; effectiveConfig: ColumnConfigMap } {
  const { columns, columnConfig, validationScope, rows, partial } = input;
  const { effectiveColumns, effectiveConfig } = mergeValidationScope(columns, columnConfig, validationScope);
  const out = validateDataset({ columns: effectiveColumns, rows, columnConfig: effectiveConfig, partial });
  return { ...out, effectiveColumns, effectiveConfig };
}
