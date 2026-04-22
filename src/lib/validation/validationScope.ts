import type { ColumnConfig, ColumnConfigMap } from "../../components/config/columnConfigTypes";

/** Which rules are turned ON for validation (gates rules defined in column config + scope). */
export type ActiveRulesFlags = {
  required?: boolean;
  unique?: boolean;
  /** String `string_rules` */
  trim?: boolean;
  capitalize?: boolean;
  normalize_arabic_alef?: boolean;
  string_min_length?: boolean;
  string_max_length?: boolean;
  string_prefix_rule?: boolean;
  /** Applies to string `pattern` and numeric `pattern` when each is configured. */
  pattern?: boolean;
  /** Numeric `numeric_rules` */
  min?: boolean;
  max?: boolean;
  integer_only?: boolean;
  no_negative?: boolean;
  max_decimal_places?: boolean;
  number_locale?: boolean;
  digits_only?: boolean;
  structured_numeric?: boolean;
  identifier_alphanumeric?: boolean;
  numeric_preset?: boolean;
  numeric_fixed_length?: boolean;
  numeric_min_length?: boolean;
  numeric_max_length?: boolean;
  numeric_prefix_rule?: boolean;
  /**
   * Inclusive date bounds only (from/to). When false, bounds are not checked; format/time parsing still applies.
   * @deprecated Legacy saved scopes may use `date_rules: false` — treated like `date_range: false`.
   */
  date_range?: boolean;
  date_rules?: boolean;
  /** `rules.boolean_rules` */
  boolean_rules?: boolean;
};

export type ColumnValidationScope = {
  enabled: boolean;
  active_rules?: ActiveRulesFlags;
};

export type ValidationScope = Record<string, ColumnValidationScope>;

/** True when validation scope disables date range checks (legacy `date_rules: false` included). */
export function isDateRangeScopeOff(ar: ActiveRulesFlags): boolean {
  return ar.date_range === false || ar.date_rules === false;
}

function cleanObject<T extends Record<string, unknown>>(obj: T): T | undefined {
  const out = { ...obj };
  for (const k of Object.keys(out)) {
    if (out[k as keyof T] === undefined) delete out[k as keyof T];
  }
  return Object.keys(out).length ? out : undefined;
}

function hasPatternConfigured(cfg: ColumnConfig["rules"] | undefined): boolean {
  const r = cfg ?? {};
  const sp = r.string_rules?.pattern;
  const np = r.numeric_rules?.pattern;
  return Boolean((typeof sp === "string" && sp.length > 0) || (typeof np === "string" && np.length > 0));
}

/** True when criteria include at least one inclusive date bound. */
export function hasDateRangeConfigured(cfg: ColumnConfig["rules"] | undefined): boolean {
  const dr = cfg?.date_rules;
  if (!dr) return false;
  return (
    typeof dr.range_from_ms === "number" ||
    typeof dr.range_to_ms === "number" ||
    (typeof dr.range_from === "string" && dr.range_from.trim() !== "") ||
    (typeof dr.range_to === "string" && dr.range_to.trim() !== "")
  );
}

function hasBooleanRulesConfigured(cfg: ColumnConfig["rules"] | undefined): boolean {
  const br = cfg?.boolean_rules;
  return br != null && Object.keys(br).length > 0;
}

/** Default scope: all columns enabled; each rule flag mirrors what was configured in columnConfig. */
export function deriveInitialValidationScope(columns: string[], columnConfig: ColumnConfigMap): ValidationScope {
  const scope: ValidationScope = {};
  for (const col of columns) {
    const cfg = columnConfig[col];
    const r = cfg?.rules ?? {};
    const sr = r.string_rules ?? {};
    const nr = r.numeric_rules ?? {};
    scope[col] = {
      enabled: true,
      active_rules: {
        required: Boolean(r.required),
        unique: Boolean(r.unique),
        trim: Boolean(sr.trim),
        capitalize: Boolean(sr.capitalize),
        normalize_arabic_alef: Boolean(sr.normalize_arabic_alef),
        string_min_length: typeof sr.min_length === "number",
        string_max_length: typeof sr.max_length === "number",
        string_prefix_rule: Boolean(sr.prefix_rule?.values?.length),
        pattern: hasPatternConfigured(r),
        min: typeof nr.min === "number",
        max: typeof nr.max === "number",
        integer_only: Boolean(nr.integer_only),
        no_negative: Boolean(nr.no_negative),
        max_decimal_places: typeof nr.max_decimal_places === "number",
        number_locale: Boolean(nr.number_locale),
        digits_only: Boolean(nr.digits_only),
        structured_numeric: Boolean(nr.structured_numeric),
        identifier_alphanumeric: Boolean(nr.identifier_alphanumeric),
        numeric_preset: nr.numeric_preset != null,
        numeric_fixed_length: typeof nr.fixed_length === "number",
        numeric_min_length: typeof nr.min_length === "number",
        numeric_max_length: typeof nr.max_length === "number",
        numeric_prefix_rule: Boolean(nr.prefix_rule?.values?.length) || Boolean(nr.starts_with),
        date_range: hasDateRangeConfigured(r),
        boolean_rules: hasBooleanRulesConfigured(r),
      },
    };
  }
  return scope;
}

export function mergeValidationScope(
  columns: string[],
  columnConfig: ColumnConfigMap,
  validationScope: ValidationScope
): { effectiveColumns: string[]; effectiveConfig: ColumnConfigMap } {
  const effectiveColumns: string[] = [];
  const effectiveConfig: ColumnConfigMap = {};

  for (const col of columns) {
    const sc = validationScope[col];
    if (!sc?.enabled) continue;

    const base = columnConfig[col];
    if (!base) continue;

    const ar = sc.active_rules ?? {};
    const rules = base.rules
      ? (JSON.parse(JSON.stringify(base.rules)) as NonNullable<ColumnConfig["rules"]>)
      : ({} as NonNullable<ColumnConfig["rules"]>);

    if (rules.required && ar.required === false) delete rules.required;
    if (rules.unique !== undefined && ar.unique === false) delete rules.unique;

    if (rules.string_rules) {
      const sr = { ...rules.string_rules };
      if (ar.trim === false) delete sr.trim;
      if (ar.capitalize === false) delete sr.capitalize;
      if (ar.normalize_arabic_alef === false) delete sr.normalize_arabic_alef;
      if (ar.string_min_length === false) delete sr.min_length;
      if (ar.string_max_length === false) delete sr.max_length;
      if (ar.string_prefix_rule === false) delete sr.prefix_rule;
      if (ar.pattern === false) delete sr.pattern;
      const cleanedSr = cleanObject(sr as Record<string, unknown>);
      if (cleanedSr) rules.string_rules = cleanedSr as typeof rules.string_rules;
      else delete rules.string_rules;
    }

    if (rules.numeric_rules) {
      const nr = { ...rules.numeric_rules };
      if (ar.min === false) delete nr.min;
      if (ar.max === false) delete nr.max;
      if (ar.integer_only === false) delete nr.integer_only;
      if (ar.no_negative === false) delete nr.no_negative;
      if (ar.max_decimal_places === false) delete nr.max_decimal_places;
      if (ar.number_locale === false) delete nr.number_locale;
      if (ar.digits_only === false) delete nr.digits_only;
      if (ar.structured_numeric === false) delete nr.structured_numeric;
      if (ar.identifier_alphanumeric === false) delete nr.identifier_alphanumeric;
      if (ar.numeric_preset === false) delete nr.numeric_preset;
      if (ar.numeric_fixed_length === false) delete nr.fixed_length;
      if (ar.numeric_min_length === false) delete nr.min_length;
      if (ar.numeric_max_length === false) delete nr.max_length;
      if (ar.numeric_prefix_rule === false) {
        delete nr.prefix_rule;
        delete nr.starts_with;
      }
      if (ar.pattern === false) delete nr.pattern;
      const cleanedNr = cleanObject(nr as Record<string, unknown>);
      if (cleanedNr) rules.numeric_rules = cleanedNr as typeof rules.numeric_rules;
      else delete rules.numeric_rules;
    }

    if (rules.date_rules && isDateRangeScopeOff(ar)) {
      const dr = { ...rules.date_rules };
      delete dr.range_from_ms;
      delete dr.range_to_ms;
      delete dr.range_from;
      delete dr.range_to;
      const cleanedDr = cleanObject(dr as Record<string, unknown>);
      rules.date_rules = (cleanedDr ?? {}) as typeof rules.date_rules;
    }

    if (rules.boolean_rules !== undefined && ar.boolean_rules === false) {
      delete rules.boolean_rules;
    }

    const cleanedRules = cleanObject(rules as Record<string, unknown>);
    effectiveColumns.push(col);
    effectiveConfig[col] = { ...base, rules: cleanedRules as ColumnConfig["rules"] };
  }

  return { effectiveColumns, effectiveConfig };
}

export function countValidationSummary(
  columns: string[],
  columnConfig: ColumnConfigMap,
  validationScope: ValidationScope
): { selectedColumns: number; activeRules: number } {
  let selectedColumns = 0;
  let activeRules = 0;

  for (const col of columns) {
    const sc = validationScope[col];
    if (!sc?.enabled) continue;
    selectedColumns += 1;

    const cfg = columnConfig[col];
    const ar = sc.active_rules ?? {};
    const r = cfg?.rules ?? {};
    const sr = r.string_rules ?? {};
    const nr = r.numeric_rules ?? {};

    const bump = (configured: boolean, key: keyof ActiveRulesFlags) => {
      if (!configured) return;
      if (ar[key] === false) return;
      activeRules += 1;
    };

    bump(Boolean(r.required), "required");
    bump(Boolean(r.unique), "unique");
    bump(Boolean(sr.trim), "trim");
    bump(Boolean(sr.capitalize), "capitalize");
    bump(Boolean(sr.normalize_arabic_alef), "normalize_arabic_alef");
    bump(typeof sr.min_length === "number", "string_min_length");
    bump(typeof sr.max_length === "number", "string_max_length");
    bump(Boolean(sr.prefix_rule?.values?.length), "string_prefix_rule");
    bump(hasPatternConfigured(r), "pattern");
    bump(typeof nr.min === "number", "min");
    bump(typeof nr.max === "number", "max");
    bump(Boolean(nr.integer_only), "integer_only");
    bump(Boolean(nr.no_negative), "no_negative");
    bump(typeof nr.max_decimal_places === "number", "max_decimal_places");
    bump(Boolean(nr.number_locale), "number_locale");
    bump(Boolean(nr.digits_only), "digits_only");
    bump(Boolean(nr.structured_numeric), "structured_numeric");
    bump(Boolean(nr.identifier_alphanumeric), "identifier_alphanumeric");
    bump(nr.numeric_preset != null, "numeric_preset");
    bump(typeof nr.fixed_length === "number", "numeric_fixed_length");
    bump(typeof nr.min_length === "number", "numeric_min_length");
    bump(typeof nr.max_length === "number", "numeric_max_length");
    bump(Boolean(nr.prefix_rule?.values?.length) || Boolean(nr.starts_with), "numeric_prefix_rule");
    bump(hasDateRangeConfigured(r), "date_range");
    bump(hasBooleanRulesConfigured(r), "boolean_rules");
  }

  return { selectedColumns, activeRules };
}
