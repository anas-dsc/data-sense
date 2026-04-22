/**
 * User-facing copy for validation `errorType` codes (string + numeric + shared).
 * Unknown types fall back to the raw code.
 */
export const VALIDATION_ERROR_MESSAGES: Record<string, string> = {
  required: "This field is required",

  trim_spaces: "Leading/trailing or extra spaces must be normalized",
  capitalize: "Capitalization does not match the rule",
  min_length: "Length is below the minimum",
  max_length: "Length is above the maximum",

  not_numeric: "Value is not a valid number (strict format)",

  min: "Value is below the minimum allowed",
  max: "Value is above the maximum allowed",
  integer_only: "Value must be a whole number",
  no_negative: "Negative values are not allowed",

  fixed_length: "Digit count does not match the required length",
  starts_with: "Value does not start with the required prefix",
  invalid_prefix: "Value does not match the allowed prefix rule",
  pattern_mismatch: "Value does not match the required pattern",

  max_decimal_places: "Too many digits after the decimal point",

  invalid_boolean: "Value is not one of the allowed true/false representations",

  invalid_date: "Value does not match the configured date format",
  date_before_min: "Date is before the allowed range",
  date_after_max: "Date is after the allowed range",

  duplicate_value: "This value is duplicated in the column",
};

export function validationErrorMessage(errorType: string): string {
  return VALIDATION_ERROR_MESSAGES[errorType] ?? errorType;
}
