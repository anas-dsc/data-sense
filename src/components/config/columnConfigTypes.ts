export type ColumnDataType = "String" | "Numeric" | "Boolean" | "Date";

export type NumberLocale = "en-US" | "eu";

export type NumericPresetId = "phone_sa" | "id_sa";

/** Reusable prefix check for string and numeric columns. Legacy `starts_with` maps to a single-value `any` rule. */
export type PrefixRule = {
  values: string[];
  mode: "any" | "all";
  case_sensitive?: boolean;
  ignore_spaces?: boolean;
};

export type ColumnConfig = {
  data_type: ColumnDataType;
  rules?: {
    required?: boolean;
    /** Non-empty values must be unique within the column (canonical comparison for numbers). */
    unique?: boolean;

    string_rules?: {
      trim?: boolean;
      capitalize?: boolean;
      /** Default `first_latin` — first Latin letter uppercase; `title` = each word’s first Latin letter. */
      capitalize_mode?: "first_latin" | "title";
      /** Optional: إأآ → ا for length / consistency (does not affect trim_spaces detection). */
      normalize_arabic_alef?: boolean;
      max_length?: number;
      min_length?: number;
      prefix_rule?: PrefixRule;
      /** Regex source (e.g. `^[A-Z]{2}\\d+$`). Tested against trimmed value. */
      pattern?: string;
    };

    numeric_rules?: {
      /** Configure UI: amounts vs codes — drives which controls are shown (both map to the same engine fields). */
      numeric_ui_kind?: "regular" | "identifier";
      /** Identifier: allow letters and digits in the cell; length and prefix apply to the trimmed string (no numeric range). */
      identifier_alphanumeric?: boolean;
      /** Identifier / phone mode: enforce structure first; skip min/max/integer/negative/decimal-place range rules. */
      structured_numeric?: boolean;
      /** Applies default digit length and prefix (phone) — merged with explicit rules. */
      numeric_preset?: NumericPresetId;
      /** How to interpret commas and dots before strict format checks. Default en-US. */
      number_locale?: NumberLocale;
      min?: number;
      max?: number;
      integer_only?: boolean;
      no_negative?: boolean;
      /** Max digits after the decimal point (after locale normalization). */
      max_decimal_places?: number;
      /** Only ASCII digits (no sign, no decimal). Checked on the trimmed string. */
      digits_only?: boolean;
      /** Exact character length of the trimmed string. */
      fixed_length?: number;
      /** Inclusive length range on the trimmed string (identifiers / digit strings). */
      min_length?: number;
      max_length?: number;
      /** Preferred: multi-prefix rule. */
      prefix_rule?: PrefixRule;
      /** @deprecated Use `prefix_rule.values` */
      starts_with?: string;
      /** Regex source tested against locale-normalized numeric string (strict decimal form). */
      pattern?: string;
    };

    /** Boolean column: allowed representations only — no inference. */
    boolean_rules?: {
      value_mode?: "yes_no" | "true_false" | "one_zero" | "custom";
      /** Custom mode: values counted as true (trimmed; compared case-insensitively). */
      true_values?: string[];
      /** Custom mode: values counted as false. */
      false_values?: string[];
    };

    /** Date column: strict format — no inference. */
    date_rules?: {
      /** `false` = date only; `true` = date + time (HH:mm or HH:mm:ss). */
      includes_time?: boolean;
      /** Required for validation; cell text must match this format exactly. */
      format?: "YYYY-MM-DD" | "DD/MM/YYYY" | "MM/DD/YYYY";
      /** Inclusive lower bound (UTC instant, ms). Preferred; set via date picker in Configure. */
      range_from_ms?: number;
      /** Inclusive upper bound (UTC instant, ms). */
      range_to_ms?: number;
      /** @deprecated Prefer `range_from_ms` — legacy string bound from older UI */
      range_from?: string;
      /** @deprecated Prefer `range_to_ms` */
      range_to?: string;
    };
  };
};

export type ColumnConfigMap = Record<string, ColumnConfig>;

export const COLUMN_DATA_TYPES: ColumnDataType[] = ["String", "Numeric", "Boolean", "Date"];

export function ensureColumnConfig(map: ColumnConfigMap, columnName: string): ColumnConfigMap {
  if (map[columnName]) return map;
  return { ...map, [columnName]: { data_type: "String", rules: {} } };
}

