import type { ColumnDataType } from "../../components/config/columnConfigTypes";

/**
 * Stable key for duplicate detection within a column.
 * IMPORTANT: validation compares ONLY raw data.
 * Duplicate detection is trim-only (no numeric coercion, no normalization).
 */
export function canonicalUniqueKey(value: unknown, dataType: ColumnDataType): string {
  if (value === null || value === undefined) return "__null__";
  const s = String(value).trim();
  if (s === "") return "__empty__";
  void dataType;
  return `s:${s}`;
}
