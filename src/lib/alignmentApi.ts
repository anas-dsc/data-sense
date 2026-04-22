/**
 * Compare & Sync (Alignment) API — key-mapped row matching and controlled sync to Dataset A.
 */

import { ApiError, getApiBaseUrl } from "./apiClient";
import type { DbConnectionPayload } from "./dbApi";

function joinUrl(path: string): string {
  const base = getApiBaseUrl();
  const p = path.startsWith("/") ? path : `/${path}`;
  if (base) return `${base}${p}`;
  return `/api${p}`;
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Original upload format for Dataset A export (preserved when working copy is rebuilt as CSV in memory). */
export type DatasetAFileType = "csv" | "xlsx";

export type AlignSidePayload =
  | { mode: "upload"; file: File; file_type?: DatasetAFileType }
  | { mode: "database"; connection: DbConnectionPayload; table: string };

export function inferDatasetAFileTypeFromFile(file: File): DatasetAFileType {
  const n = file.name.toLowerCase();
  if (n.endsWith(".xlsx") || n.endsWith(".xls")) return "xlsx";
  return "csv";
}

/** Export format for Dataset A: explicit file_type on upload, else inferred from filename; DB sources default to CSV. */
export function getDatasetAFileType(side: AlignSidePayload): DatasetAFileType {
  if (side.mode === "database") return "csv";
  return side.file_type ?? inferDatasetAFileTypeFromFile(side.file);
}

export type KeyMappingPart = {
  a_columns: string[];
  b_columns: string[];
};

export type ColumnMapping = {
  a_column: string;
  b_column: string;
};

export type AlignConfig = {
  key_mapping: KeyMappingPart[];
  column_mapping?: ColumnMapping[];
  scope?: { structure?: boolean; row_existence?: boolean; values?: boolean; full_alignment?: boolean };
  sync_direction?: "A_MATCH_B" | "B_MATCH_A";
  sync_rules?: {
    update_different_values?: boolean;
    fill_missing_values?: boolean;
    add_missing_rows?: boolean;
    ignore_extra_rows?: boolean;
  };
  control_mode?: "SUGGEST_ONLY" | "AUTO_APPLY_SAFE";
};

export type AlignmentDiffReport = {
  notes: { a?: string | null; b?: string | null };
  key_mapping: KeyMappingPart[];
  column_mapping: ColumnMapping[];
  scope: { structure: boolean; row_existence: boolean; values: boolean; full_alignment?: boolean };
  sync_direction: "A_MATCH_B" | "B_MATCH_A";
  sync_rules: Required<NonNullable<AlignConfig["sync_rules"]>>;
  integrity: { duplicate_keys_a: number; duplicate_keys_b: number };
  key_issues?: { duplicate_keys_a: number; duplicate_keys_b: number; note?: string };
  structure_issues?: {
    missing_columns_only_in_a: string[];
    missing_columns_only_in_b: string[];
    column_name_comparison?: {
      scope: "key" | "mapped";
      a_column: string;
      b_column: string;
      status: "MATCH" | "MISMATCH";
    }[];
    type_comparison: {
      a_column: string;
      b_column: string;
      /** Semantic kind: empty | string | integer | float | datetime */
      a_type?: string;
      b_type?: string;
      a_storage_dtype?: string;
      b_storage_dtype?: string;
      a_detected_hint?: string;
      b_detected_hint?: string;
      status: "MATCH" | "MISMATCH";
    }[];
    type_mismatches: {
      a_column: string;
      b_column: string;
      a_type?: string;
      b_type?: string;
      a_storage_dtype?: string;
      b_storage_dtype?: string;
      a_detected_hint?: string;
      b_detected_hint?: string;
      status: "MATCH" | "MISMATCH";
    }[];
  };
  summary: {
    rows_a: number;
    rows_b: number;
    matched_rows: number;
    missing_rows_in_a: number;
    extra_rows_in_a: number;
    modified_rows: number;
    safe_value_fixes: number;
    column_name_mismatches?: number;
    type_mismatches?: number;
  };
  alignment_plan?: {
    values_to_update: number;
    types_to_convert: number;
    columns_to_add_from_b: number;
    rows_to_add: number;
  };
  schema?: {
    only_in_a: string[];
    only_in_b: string[];
    common: string[];
    counts: { columns_a: number; columns_b: number; common: number };
  };
  missing_keys_in_a: unknown[];
  extra_keys_in_a: unknown[];
  modified: {
    key: unknown;
    diffs: {
      a_column: string;
      b_column: string;
      a_value: unknown;
      b_value: unknown;
      suggested: unknown;
      classification: "SAFE" | "REVIEW_NEEDED" | "CONFLICT";
      is_safe: boolean;
    }[];
  }[];
};

type ApiSuccess<T> = { success: true; message: string; data: T };

function messageFromUnknown(json: unknown, fallback: string): string {
  if (json && typeof json === "object" && "message" in json) {
    const m = (json as { message?: unknown }).message;
    if (typeof m === "string" && m.trim()) return m;
  }
  return fallback;
}

function toFormSide(form: FormData, prefix: "a" | "b", side: AlignSidePayload) {
  form.append(`${prefix}_mode`, side.mode);
  if (side.mode === "upload") {
    form.append(`${prefix}_file`, side.file);
  } else {
    form.append(`${prefix}_connection`, JSON.stringify(side.connection));
    form.append(`${prefix}_table`, side.table);
  }
}

export async function runAlignmentCompare(
  sideA: AlignSidePayload,
  sideB: AlignSidePayload,
  config: AlignConfig
): Promise<AlignmentDiffReport> {
  const form = new FormData();
  toFormSide(form, "a", sideA);
  toFormSide(form, "b", sideB);
  form.append("config_json", JSON.stringify(config));

  let res: Response;
  try {
    res = await fetch(joinUrl("/align/compare"), { method: "POST", body: form });
  } catch (cause) {
    throw new ApiError("Cannot reach the alignment API.", 0, cause);
  }

  const json = await parseBody(res);
  if (!res.ok) {
    throw new ApiError(messageFromUnknown(json, res.statusText), res.status, json);
  }
  if (json && typeof json === "object" && "success" in json && (json as { success?: boolean }).success === true && "data" in json) {
    return (json as ApiSuccess<AlignmentDiffReport>).data;
  }
  throw new ApiError("Invalid response from alignment API.", res.status, json);
}

export type ApplyActions = {
  apply_modified_keys: unknown[];
  add_missing_keys: unknown[];
  apply_cells?: { key: unknown; a_column: string; value?: unknown }[];
  /** Override mode: replace working Dataset A with Dataset B (full copy). */
  replace_a_with_b?: boolean;
  /** Full alignment: types, columns, values, rows in one pass (working copy only). */
  auto_align?: boolean;
  convert_types?: boolean;
  /** When set with convert_types, only these Dataset A column names are cast to match B. */
  convert_columns_only?: string[];
  /**
   * Strict, validated full-column conversion for Fix:
   * - numeric: pd.to_numeric(errors="coerce")
   * - datetime: pd.to_datetime(errors="coerce") then normalize to YYYY-MM-DD strings
   * The backend will validate dtype/semantic kind change + success rate + mismatch resolved.
   */
  strict_convert_columns_only?: string[];
  rename_columns?: { a_column: string; b_column: string }[];
  reorder_columns_to_b?: boolean;
  add_columns_from_b?: string[];
  sync_all_matched_values?: boolean;
  /** Drop rows whose join key exists in A but not in B (working copy only). */
  remove_extra_keys?: unknown[];
  /**
   * Convert a single cell in A toward B’s semantic type for that mapped column.
   * Use either `key` (join key) or `row_index` (0-based position in Dataset A), not both.
   */
  fix_cell_types?: { key?: unknown; row_index?: number; a_column: string }[];
};

export type ApplySyncResult = {
  result: {
    updated_rows: number;
    changed_values: number;
    added_rows: number;
    types_changed?: number;
    columns_added?: number;
    columns_renamed?: number;
    rows_removed?: number;
    cell_types_fixed?: number;
  };
  dataset_a: { columns: string[]; rows: Record<string, unknown>[]; row_count: number };
  /** Pre-apply snapshot (deep copy on backend) for trustworthy BEFORE/AFTER preview. */
  before_dataset_a?: { columns: string[]; rows: Record<string, unknown>[]; row_count: number };
  /** Real pandas dtypes of Dataset A in the working copy (before serialization). */
  dataset_a_dtypes?: Record<string, string>;
  change_log: unknown[];
  change_log_structured?: {
    types_changed: unknown[];
    columns_added: unknown[];
    columns_renamed?: unknown[];
    values_updated: unknown[];
    rows_added: unknown[];
    rows_removed?: unknown[];
    cell_types_fixed?: unknown[];
  };
  integrity: { duplicate_keys_a: number; duplicate_keys_b: number };
  notes: { a?: string | null; b?: string | null };
  /** Non-fatal messages (e.g. partial date parse). */
  warnings?: string[];
};

export async function applyAlignmentSync(
  sideA: AlignSidePayload,
  sideB: AlignSidePayload,
  config: AlignConfig,
  actions: ApplyActions
): Promise<ApplySyncResult> {
  const form = new FormData();
  toFormSide(form, "a", sideA);
  toFormSide(form, "b", sideB);
  form.append("config_json", JSON.stringify(config));
  form.append("actions_json", JSON.stringify(actions));

  let res: Response;
  try {
    res = await fetch(joinUrl("/align/apply"), { method: "POST", body: form });
  } catch (cause) {
    throw new ApiError("Cannot reach the alignment API.", 0, cause);
  }

  const json = await parseBody(res);
  if (!res.ok) {
    throw new ApiError(messageFromUnknown(json, res.statusText), res.status, json);
  }
  if (json && typeof json === "object" && "success" in json && (json as { success?: boolean }).success === true && "data" in json) {
    return (json as ApiSuccess<ApplySyncResult>).data;
  }
  throw new ApiError("Invalid response from alignment API.", res.status, json);
}

export type RowContextResult = {
  key: unknown;
  found_a: boolean;
  found_b: boolean;
  row_a: Record<string, unknown> | null;
  row_b: Record<string, unknown> | null;
  columns_a: string[];
  columns_b: string[];
};

export async function fetchRowContext(
  sideA: AlignSidePayload,
  sideB: AlignSidePayload,
  config: AlignConfig,
  key: unknown
): Promise<RowContextResult> {
  const form = new FormData();
  toFormSide(form, "a", sideA);
  toFormSide(form, "b", sideB);
  form.append("config_json", JSON.stringify(config));
  form.append("key_json", JSON.stringify(key));

  let res: Response;
  try {
    res = await fetch(joinUrl("/align/row-context"), { method: "POST", body: form });
  } catch (cause) {
    throw new ApiError("Cannot reach the alignment API.", 0, cause);
  }

  const json = await parseBody(res);
  if (!res.ok) {
    throw new ApiError(messageFromUnknown(json, res.statusText), res.status, json);
  }
  if (json && typeof json === "object" && "success" in json && (json as { success?: boolean }).success === true && "data" in json) {
    return (json as ApiSuccess<RowContextResult>).data;
  }
  throw new ApiError("Invalid response from alignment API.", res.status, json);
}

