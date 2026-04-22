import type { ColumnConfig, PrefixRule } from "../../components/config/columnConfigTypes";
import { isValidPatternSource } from "./patternCompile";
import { countDecimalPlaces } from "./localeNumeric";
import { applyNumericPreset } from "./numericPreset";
import { prefixRuleFromLegacy, prefixRuleMatches } from "./prefixRule";

export type NumericValidationError = { rowIndex: number; value: unknown; errorType: string };

/** Optional minus, digits, optional fractional part (no spaces, no locale). */
const STRICT_DECIMAL = /^-?\d+(\.\d+)?$/;

/** When `digits_only` is on: must be digits only (exact). */
const STRICT_DIGITS_ONLY = /^\d+$/;

export type NumericRules = NonNullable<NonNullable<ColumnConfig["rules"]>["numeric_rules"]>;

function getEffectivePrefixRule(nr: NumericRules): PrefixRule | undefined {
  if (nr.prefix_rule?.values?.length) return nr.prefix_rule;
  return prefixRuleFromLegacy(nr.starts_with);
}

function hasAnyNumericConstraint(nr: NumericRules, required: boolean): boolean {
  if (required) return true;
  const pr = getEffectivePrefixRule(nr);
  return (
    nr.numeric_preset != null ||
    Boolean(nr.structured_numeric) ||
    Boolean(nr.identifier_alphanumeric) ||
    typeof nr.pattern === "string" ||
    (pr?.values?.length ?? 0) > 0 ||
    typeof nr.min === "number" ||
    typeof nr.max === "number" ||
    Boolean(nr.integer_only) ||
    Boolean(nr.no_negative) ||
    Boolean(nr.digits_only) ||
    typeof nr.fixed_length === "number" ||
    typeof nr.min_length === "number" ||
    typeof nr.max_length === "number" ||
    typeof nr.max_decimal_places === "number"
  );
}

// NOTE: No digit-stripping helpers are allowed in validation.

/**
 * Numeric column validation. Order: required → not_numeric → structure → range (range skipped when `structured_numeric`).
 */
export function validateNumericCell(
  value: unknown,
  rules: ColumnConfig["rules"] | undefined,
  rowIndex: number
): NumericValidationError[] {
  const r = rules ?? {};
  const nrRaw = r.numeric_rules ?? {};
  const nr = applyNumericPreset(nrRaw);
  const rawValue = value;
  const rawString = String(value ?? "");
  const isEmpty = rawValue === null || rawValue === undefined || rawString === "";

  if (import.meta.env.DEV) {
    // Validation must not preprocess values.
    console.log({ rawValue, processedValue: rawValue });
  }

  if (r.required && isEmpty) {
    return [{ rowIndex, value: rawValue, errorType: "required" }];
  }

  if (isEmpty) {
    return [];
  }

  const substantive = hasAnyNumericConstraint(nr, Boolean(r.required));

  /** Letters + numbers identifiers: structure only on the trimmed string (no float parse). */
  if (nr.identifier_alphanumeric) {
    const letterNumberOk = /^[\p{L}\p{N}]+$/u.test(rawString);
    if (!letterNumberOk) {
      return [{ rowIndex, value: rawValue, errorType: "not_numeric" }];
    }
    if (!substantive) {
      return [];
    }
    const len = rawString.length;
    const structure: NumericValidationError[] = [];
    if (typeof nr.fixed_length === "number" && len !== nr.fixed_length) {
      structure.push({ rowIndex, value: rawValue, errorType: "fixed_length" });
    }
    if (typeof nr.min_length === "number" && len < nr.min_length) {
      structure.push({ rowIndex, value: rawValue, errorType: "min_length" });
    }
    if (typeof nr.max_length === "number" && len > nr.max_length) {
      structure.push({ rowIndex, value: rawValue, errorType: "max_length" });
    }
    const prefixRule = getEffectivePrefixRule(nr);
    if (prefixRule?.values?.length) {
      if (!prefixRuleMatches(prefixRule, rawString)) {
        structure.push({ rowIndex, value: rawValue, errorType: "invalid_prefix" });
      }
    }
    if (typeof nr.pattern === "string" && nr.pattern.length > 0 && isValidPatternSource(nr.pattern)) {
      if (!new RegExp(nr.pattern).test(rawString)) {
        structure.push({ rowIndex, value: rawValue, errorType: "pattern_mismatch" });
      }
    }
    return structure;
  }

  const skipRange = Boolean(nr.structured_numeric);

  // No preprocessing: numeric must match strict patterns on the raw string.

  let candidate: string;
  let num: number | null;

  if (nr.digits_only) {
    if (!STRICT_DIGITS_ONLY.test(rawString)) {
      return [{ rowIndex, value: rawValue, errorType: "not_numeric" }];
    }
    candidate = rawString;
    num = Number(candidate);
    if (!Number.isFinite(num)) {
      return [{ rowIndex, value: rawValue, errorType: "not_numeric" }];
    }
  } else {
    candidate = rawString;
    const isStrictNumeric = STRICT_DECIMAL.test(candidate);
    num = isStrictNumeric ? Number(candidate) : null;
    if (!isStrictNumeric || num === null || !Number.isFinite(num)) {
      return [{ rowIndex, value: rawValue, errorType: "not_numeric" }];
    }
  }

  if (!substantive) {
    return [];
  }

  const rawLen = rawString.length;
  const forPrefix = rawString;

  const structure: NumericValidationError[] = [];
  const range: NumericValidationError[] = [];

  if (typeof nr.fixed_length === "number" && rawLen !== nr.fixed_length) {
    structure.push({ rowIndex, value: rawValue, errorType: "fixed_length" });
  }
  if (typeof nr.min_length === "number" && rawLen < nr.min_length) {
    structure.push({ rowIndex, value: rawValue, errorType: "min_length" });
  }
  if (typeof nr.max_length === "number" && rawLen > nr.max_length) {
    structure.push({ rowIndex, value: rawValue, errorType: "max_length" });
  }

  const prefixRule = getEffectivePrefixRule(nr);
  if (prefixRule?.values?.length) {
    if (!prefixRuleMatches(prefixRule, forPrefix)) {
      structure.push({ rowIndex, value: rawValue, errorType: "invalid_prefix" });
    }
  }

  if (typeof nr.pattern === "string" && nr.pattern.length > 0 && isValidPatternSource(nr.pattern)) {
    if (!new RegExp(nr.pattern).test(rawString)) {
      structure.push({ rowIndex, value: rawValue, errorType: "pattern_mismatch" });
    }
  }

  if (skipRange) {
    return structure;
  }

  if (typeof nr.min === "number" && num < nr.min) {
    range.push({ rowIndex, value: rawValue, errorType: "min" });
  }
  if (typeof nr.max === "number" && num > nr.max) {
    range.push({ rowIndex, value: rawValue, errorType: "max" });
  }
  if (nr.integer_only && !Number.isInteger(num)) {
    range.push({ rowIndex, value: rawValue, errorType: "integer_only" });
  }
  if (nr.no_negative && num < 0) {
    range.push({ rowIndex, value: rawValue, errorType: "no_negative" });
  }
  if (typeof nr.max_decimal_places === "number" && countDecimalPlaces(candidate) > nr.max_decimal_places) {
    range.push({ rowIndex, value: rawValue, errorType: "max_decimal_places" });
  }

  return [...structure, ...range];
}
