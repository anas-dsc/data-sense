/** Error types that have a deterministic, user-triggered safe fix (trim / casing). */
const SAFE_FIX_TYPES = new Set(["trim_spaces", "trim", "capitalize"]);

export function isSafeFixErrorType(errorType: string): boolean {
  return SAFE_FIX_TYPES.has(errorType);
}
