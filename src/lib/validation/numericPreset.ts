import type { ColumnConfig } from "../../components/config/columnConfigTypes";

type NumericRules = NonNullable<NonNullable<ColumnConfig["rules"]>["numeric_rules"]>;

/** Default rules merged when a preset is selected (explicit config wins). */
export function applyNumericPreset(nr: NumericRules): NumericRules {
  const preset = nr.numeric_preset;
  if (!preset) return nr;
  const base = { ...nr };
  if (preset === "phone_sa") {
    return {
      ...base,
      structured_numeric: base.structured_numeric ?? true,
      digits_only: base.digits_only ?? true,
      fixed_length: base.fixed_length ?? 10,
      prefix_rule: base.prefix_rule ?? { values: ["05"], mode: "any" },
    };
  }
  if (preset === "id_sa") {
    return {
      ...base,
      structured_numeric: base.structured_numeric ?? true,
      digits_only: base.digits_only ?? true,
      fixed_length: base.fixed_length ?? 10,
    };
  }
  return base;
}
