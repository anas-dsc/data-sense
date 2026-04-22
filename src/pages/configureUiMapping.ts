import type { ColumnConfig } from "../components/config/columnConfigTypes";
import type { ActiveRulesFlags } from "../lib/validation/validationScope";
import { hasDateRangeConfigured, isDateRangeScopeOff } from "../lib/validation/validationScope";

/** Human-friendly string validation → engine `pattern` (full-string match). */
export const STRING_PATTERN_DIGITS = "^\\d+$";
export const STRING_PATTERN_LETTERS = "^[A-Za-z\\s\\u0600-\\u06FF]+$";
export const STRING_PATTERN_ALNUM = "^[A-Za-z0-9\\u0600-\\u06FF]+$";

export type StringContentChoice = "none" | "digits" | "letters" | "alnum" | "custom";

export function deriveStringContentChoice(pattern: string | undefined): StringContentChoice {
  if (!pattern?.trim()) return "none";
  const p = pattern.trim();
  if (p === STRING_PATTERN_DIGITS) return "digits";
  if (p === STRING_PATTERN_LETTERS) return "letters";
  if (p === STRING_PATTERN_ALNUM) return "alnum";
  return "custom";
}

export function patternForStringContent(choice: Exclude<StringContentChoice, "custom">): string | undefined {
  switch (choice) {
    case "none":
      return undefined;
    case "digits":
      return STRING_PATTERN_DIGITS;
    case "letters":
      return STRING_PATTERN_LETTERS;
    case "alnum":
      return STRING_PATTERN_ALNUM;
    default:
      return undefined;
  }
}

/** String column UI: only "any / letters / alnum" — digits-only patterns are treated as `custom` (prefer Numeric type). */
export type StringFormContent = "none" | "letters" | "alnum" | "custom";

export function deriveStringFormContent(pattern: string | undefined): StringFormContent {
  const c = deriveStringContentChoice(pattern);
  if (c === "digits") return "custom";
  if (c === "custom") return "custom";
  return c === "none" ? "none" : c === "letters" ? "letters" : "alnum";
}

export function patternForStringFormContent(choice: Exclude<StringFormContent, "custom">): string | undefined {
  switch (choice) {
    case "none":
      return undefined;
    case "letters":
      return STRING_PATTERN_LETTERS;
    case "alnum":
      return STRING_PATTERN_ALNUM;
    default:
      return undefined;
  }
}

export type StringLengthMode = "none" | "exact" | "range";

export function deriveStringLengthState(sr: {
  min_length?: number;
  max_length?: number;
}): { mode: StringLengthMode; exact?: number; from?: number; to?: number } {
  const { min_length: min, max_length: max } = sr;
  if (typeof min === "number" && typeof max === "number" && min === max) {
    return { mode: "exact", exact: min };
  }
  if (typeof min === "number" || typeof max === "number") {
    return { mode: "range", from: typeof min === "number" ? min : undefined, to: typeof max === "number" ? max : undefined };
  }
  return { mode: "none" };
}

export type NumericLengthMode = "none" | "exact" | "range";

export function deriveNumericLengthState(nr: {
  fixed_length?: number;
  min_length?: number;
  max_length?: number;
}): { mode: NumericLengthMode; exact?: number; from?: number; to?: number } {
  if (typeof nr.fixed_length === "number") {
    return { mode: "exact", exact: nr.fixed_length };
  }
  const { min_length: min, max_length: max } = nr;
  if (typeof min === "number" || typeof max === "number") {
    return { mode: "range", from: typeof min === "number" ? min : undefined, to: typeof max === "number" ? max : undefined };
  }
  return { mode: "none" };
}

type NumericRulesPartial = NonNullable<NonNullable<ColumnConfig["rules"]>["numeric_rules"]>;

/** Configure screen: amounts vs codes/IDs. */
export type NumericUiKind = "regular" | "identifier";

/** Persisted `numeric_ui_kind`, or infer from existing rules for older configs. */
export function deriveNumericUiKind(nr: NumericRulesPartial | undefined): NumericUiKind {
  if (nr?.numeric_ui_kind === "regular" || nr?.numeric_ui_kind === "identifier") return nr.numeric_ui_kind;
  const idSignals = [
    nr?.digits_only,
    nr?.identifier_alphanumeric,
    typeof nr?.fixed_length === "number",
    typeof nr?.min_length === "number",
    typeof nr?.max_length === "number",
    (nr?.prefix_rule?.values?.length ?? 0) > 0,
    nr?.starts_with,
    nr?.structured_numeric,
    nr?.numeric_preset,
  ].filter(Boolean).length;
  const regSignals = [
    typeof nr?.min === "number",
    typeof nr?.max === "number",
    typeof nr?.max_decimal_places === "number",
    nr?.integer_only,
    nr?.no_negative,
  ].filter(Boolean).length;
  if (idSignals > regSignals) return "identifier";
  if (regSignals > idSignals) return "regular";
  return "regular";
}

/** Matches `date_rules.format` — placeholders for range text inputs. */
export type DateFormatChoice = "YYYY-MM-DD" | "DD/MM/YYYY" | "MM/DD/YYYY";

export function dateRangePlaceholder(format: DateFormatChoice, includesTime: boolean): string {
  if (format === "YYYY-MM-DD") {
    return includesTime ? "2024-03-15 14:30" : "2024-03-15";
  }
  if (format === "DD/MM/YYYY") {
    return includesTime ? "15/03/2024 14:30" : "15/03/2024";
  }
  return includesTime ? "03/15/2024 14:30" : "03/15/2024";
}

/** Shown next to a label when the rule exists in criteria but validation scope has it turned off. */
export const RULE_NOT_APPLIED_SCOPE_SUFFIX = " — not applied in validation";

export function isRuleInactiveInScope(ar: ActiveRulesFlags | undefined, key: keyof ActiveRulesFlags): boolean {
  if (!ar) return false;
  if (key === "date_range") return isDateRangeScopeOff(ar);
  return ar[key] === false;
}

export function inactiveRuleSuffix(
  ar: ActiveRulesFlags | undefined,
  key: keyof ActiveRulesFlags,
  configured: boolean
): string {
  return configured && isRuleInactiveInScope(ar, key) ? RULE_NOT_APPLIED_SCOPE_SUFFIX : "";
}

export function inactiveDateRangeSuffix(ar: ActiveRulesFlags | undefined, rules: ColumnConfig["rules"] | undefined): string {
  return inactiveRuleSuffix(ar, "date_range", hasDateRangeConfigured(rules));
}

export function dateRangeFormatHint(format: DateFormatChoice, includesTime: boolean): string {
  const base =
    format === "YYYY-MM-DD"
      ? "YYYY-MM-DD"
      : format === "DD/MM/YYYY"
        ? "DD/MM/YYYY"
        : "MM/DD/YYYY";
  return includesTime ? `${base}, then space, then HH:mm or HH:mm:ss (24h)` : base;
}
