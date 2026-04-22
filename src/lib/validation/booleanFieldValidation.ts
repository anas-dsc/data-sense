import type { ColumnConfig } from "../../components/config/columnConfigTypes";

export type BooleanValidationError = { rowIndex: number; value: unknown; errorType: string };

type BooleanRules = NonNullable<NonNullable<ColumnConfig["rules"]>["boolean_rules"]>;

function classify(value: unknown, br: BooleanRules): "true" | "false" | null {
  const mode = br.value_mode ?? "yes_no";

  if (mode === "custom") {
    const ts = br.true_values ?? [];
    const fs = br.false_values ?? [];
    const s = String(value ?? "");
    const matchList = (list: string[], x: string) => list.some((entry) => entry === x);
    if (matchList(ts, s)) return "true";
    if (matchList(fs, s)) return "false";
    return null;
  }

  if (value === true) return "true";
  if (value === false) return "false";

  const s = String(value ?? "");

  if (mode === "yes_no") {
    if (s === "yes") return "true";
    if (s === "no") return "false";
  }
  if (mode === "true_false") {
    if (s === "true") return "true";
    if (s === "false") return "false";
  }
  if (mode === "one_zero") {
    if (s === "1" || value === 1) return "true";
    if (s === "0" || value === 0) return "false";
  }

  return null;
}

export function validateBooleanCell(
  value: unknown,
  rules: ColumnConfig["rules"] | undefined,
  rowIndex: number
): BooleanValidationError[] {
  const r = rules ?? {};
  const br = r.boolean_rules ?? {};
  const raw = value;
  const isEmpty = value === null || value === undefined || value === "";

  if (import.meta.env.DEV) {
    console.log({ rawValue: raw, processedValue: raw });
  }

  if (r.required && isEmpty) {
    return [{ rowIndex, value: raw, errorType: "required" }];
  }
  if (isEmpty) {
    return [];
  }

  const c = classify(value, br);
  if (c === null) {
    return [{ rowIndex, value: raw, errorType: "invalid_boolean" }];
  }
  return [];
}
