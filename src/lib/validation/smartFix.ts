import type { NumberLocale } from "../../components/config/columnConfigTypes";
import {
  capitalizeFirstLatinLetter,
  capitalizeTitleLatinWords,
  getWhitespaceNormalized,
  normalizeSpaces,
  replaceNbspWithSpace,
  stripInvisibleSeparators,
} from "./stringUnicode";
import { normalizeEnUsNumeric } from "./localeNumeric";

export type SmartFixOptions = {
  capitalizeMode?: "first_latin" | "title";
  /**
   * Reserved for future safe fixes. Intentionally NOT used for prefix/length “guessing”.
   * Validation must be raw-data only; fixes must be explicit, deterministic, and safe.
   */
  numberLocale?: NumberLocale;
};

/** en-US style normalization (comma/dot rules). */
export function normalizeNumericInputForFix(value: unknown): string {
  return normalizeEnUsNumeric(value);
}

export function stripNonDigits(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

/** Allowed safe fixes (trim → capitalize). */
const STRING_FIX_ORDER: Record<string, number> = {
  trim_spaces: 0,
  trim: 0,
  capitalize: 2,
};

/** Intentionally empty: numeric fixes are unsafe without explicit user action/confirmation. */
export const NUMERIC_FIX_ORDER: Record<string, number> = {
};

function pipelineOrderOne(errorType: string, options: SmartFixOptions): number {
  void options;
  if (errorType in STRING_FIX_ORDER) return STRING_FIX_ORDER[errorType]!;
  if (errorType in NUMERIC_FIX_ORDER) return NUMERIC_FIX_ORDER[errorType]! + 0.5;
  return 100;
}

/**
 * Apply several fix types in sequence on the same value (e.g. trim then capitalize).
 * De-duplicates types and uses {@link STRING_FIX_ORDER} and {@link NUMERIC_FIX_ORDER}.
 * Pass {@link SmartFixOptions.numericColumn} so `max_length` sorts with the numeric pipeline when appropriate.
 */
export function smartFixPipeline(value: unknown, errorTypes: string[], options: SmartFixOptions = {}): unknown {
  const uniq = [...new Set(errorTypes)].filter((t) => t in STRING_FIX_ORDER || t in NUMERIC_FIX_ORDER);
  uniq.sort((a, b) => pipelineOrderOne(a, options) - pipelineOrderOne(b, options));
  let v = value;
  for (const et of uniq) {
    v = smartFixValue(et, v, options);
  }
  return v;
}

/**
 * Applies a single smart fix for a known validation error type. User-triggered only — never call automatically.
 */
export function smartFixValue(errorType: string, value: unknown, options: SmartFixOptions = {}): unknown {
  const s = value == null ? "" : String(value);
  switch (errorType) {
    case "trim_spaces":
    case "trim": {
      const withAsciiNbsp = replaceNbspWithSpace(s);
      const stripped = stripInvisibleSeparators(withAsciiNbsp);
      return normalizeSpaces(stripped);
    }
    case "capitalize": {
      const mode = options.capitalizeMode ?? "first_latin";
      if (mode === "title") return capitalizeTitleLatinWords(s);
      return capitalizeFirstLatinLetter(s);
    }
    case "pattern_mismatch":
      return value;
    default:
      return value;
  }
}

/** Same normalization as validation trim check (for tests / tooling). */
export function normalizeForTrimLikeValidation(s: string, cache = new Map<string, string>()): string {
  return getWhitespaceNormalized(s, cache);
}
