import type { ColumnValidationResult, ValidationError } from "./validateDataset";

/** Flat row-level error with column context (for global views). */
export type ValidationErrorRef = {
  column: string;
  rowIndex: number;
  errorType: string;
  value: unknown;
  suggestedFix?: unknown;
};

/** All row errors for a column, keyed by errorType (dynamic — no fixed keys). */
export function groupErrorsByTypeForColumn(errors: ValidationError[]): Map<string, ValidationError[]> {
  const m = new Map<string, ValidationError[]>();
  for (const e of errors) {
    const list = m.get(e.errorType) ?? [];
    list.push(e);
    m.set(e.errorType, list);
  }
  return new Map([...m.entries()].sort((a, b) => a[0].localeCompare(b[0])));
}

/** Aggregate errors across columns grouped by errorType. */
export function groupByErrorTypeGlobally(
  columnResults: Record<string, ColumnValidationResult>,
  columns: string[]
): Map<string, ValidationErrorRef[]> {
  const m = new Map<string, ValidationErrorRef[]>();
  for (const col of columns) {
    const errs = columnResults[col]?.errors ?? [];
    for (const e of errs) {
      const ref: ValidationErrorRef = {
        column: col,
        rowIndex: e.rowIndex,
        errorType: e.errorType,
        value: e.value,
        ...(e.suggestedFix !== undefined ? { suggestedFix: e.suggestedFix } : {}),
      };
      const list = m.get(e.errorType) ?? [];
      list.push(ref);
      m.set(e.errorType, list);
    }
  }
  for (const [, list] of m) {
    list.sort((a, b) => a.column.localeCompare(b.column) || a.rowIndex - b.rowIndex);
  }
  return new Map([...m.entries()].sort((a, b) => a[0].localeCompare(b[0])));
}

export function totalErrorCountForColumn(cr: ColumnValidationResult | undefined): number {
  if (!cr) return 0;
  const n = cr.errors?.length ?? 0;
  return n + (cr.columnConfigurationError ? 1 : 0);
}
