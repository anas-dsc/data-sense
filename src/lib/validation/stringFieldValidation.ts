import type { ColumnConfig } from "../../components/config/columnConfigTypes";
import { isValidPatternSource } from "./patternCompile";
import { prefixRuleMatches } from "./prefixRule";
import { graphemeLength, isStringValidationDev, titleCaseLatinHasViolation, firstLatinLetterIsLowercase } from "./stringUnicode";

export type StringValidationError = { rowIndex: number; value: unknown; errorType: string };

/**
 * String column validation only. Caller must pass column `rules` (including `required` / `string_rules`).
 * Pass `cache` from {@link validateDataset} to reuse whitespace-normalized strings across rows.
 *
 * Naming:
 * - `rawValue` — cell value as received
 * - `rawString` — `String(rawValue)`; all rule checks use this except length when Arabic alef normalization is on
 * - `normalizedWhitespace` — strip invisibles + collapse {@link WHITE_SPACE_RUN} + trim (trim_spaces rule); also used for capitalize checks
 * - `stringForLength` — `rawString`, or Arabic-alef–normalized when that option is enabled
 */
export function validateStringCell(
  value: unknown,
  rules: ColumnConfig["rules"] | undefined,
  rowIndex: number,
  cache?: Map<string, string>
): StringValidationError[] {
  const r = rules ?? {};
  const sr = r.string_rules ?? {};
  const rawValue = value;
  const rawString = String(rawValue ?? "");
  void cache;

  const errors: StringValidationError[] = [];

  // DEV-only guardrail: validation must not preprocess.
  if (isStringValidationDev()) {
    console.log({ rawValue, processedValue: rawValue });
  }

  const emptyRaw = rawValue === null || rawValue === undefined || rawString === "";
  const emptyWithTrimRule = Boolean(sr.trim) && rawString.trim() === "";

  if (r.required) {
    if (emptyRaw || emptyWithTrimRule) {
      errors.push({ rowIndex, value: rawValue, errorType: "required" });
      return errors;
    }
  } else if (emptyRaw || emptyWithTrimRule) {
    return [];
  }

  // Only allowed transformation for validation is String(raw).trim(), and only when trim rule is enabled.
  const trimmed = sr.trim ? rawString.trim() : rawString;
  if (sr.trim && rawString !== trimmed) {
    errors.push({ rowIndex, value: rawValue, errorType: "trim_spaces" });
  }

  if (sr.capitalize && /[A-Za-z]/.test(rawString)) {
    const mode = sr.capitalize_mode ?? "first_latin";
    const bad = mode === "title" ? titleCaseLatinHasViolation(rawString) : firstLatinLetterIsLowercase(rawString);
    if (bad) {
      errors.push({ rowIndex, value: rawValue, errorType: "capitalize" });
    }
  }

  // No implicit normalization (including Arabic-alef normalization) is allowed.
  const len = graphemeLength(rawString);
  if (typeof sr.max_length === "number" && len > sr.max_length) {
    errors.push({ rowIndex, value: rawValue, errorType: "max_length" });
  }
  if (typeof sr.min_length === "number" && len < sr.min_length) {
    errors.push({ rowIndex, value: rawValue, errorType: "min_length" });
  }

  if (sr.prefix_rule?.values?.length) {
    // No ignore_spaces normalization during validation; match exactly on raw string.
    if (!prefixRuleMatches(sr.prefix_rule, rawString)) {
      errors.push({ rowIndex, value: rawValue, errorType: "invalid_prefix" });
    }
  }

  if (typeof sr.pattern === "string" && sr.pattern.length > 0 && isValidPatternSource(sr.pattern)) {
    if (!new RegExp(sr.pattern).test(rawString)) {
      errors.push({ rowIndex, value: rawValue, errorType: "pattern_mismatch" });
    }
  }

  if (isStringValidationDev()) {
    console.debug("[string validation]", {
      rawValue,
      rawString,
      processedValue: rawValue,
      errors,
    });
  }

  return errors;
}
