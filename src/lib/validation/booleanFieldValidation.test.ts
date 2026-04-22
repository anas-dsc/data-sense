import { describe, expect, it } from "vitest";
import { validateBooleanCell } from "./booleanFieldValidation";

describe("validateBooleanCell", () => {
  it("yes_no preset", () => {
    expect(validateBooleanCell("yes", { boolean_rules: { value_mode: "yes_no" } }, 0)).toHaveLength(0);
    expect(validateBooleanCell("NO", { boolean_rules: { value_mode: "yes_no" } }, 0).map((e) => e.errorType)).toEqual([
      "invalid_boolean",
    ]);
    expect(validateBooleanCell("maybe", { boolean_rules: { value_mode: "yes_no" } }, 0).map((e) => e.errorType)).toEqual([
      "invalid_boolean",
    ]);
  });

  it("one_zero preset", () => {
    expect(validateBooleanCell("1", { boolean_rules: { value_mode: "one_zero" } }, 0)).toHaveLength(0);
    expect(validateBooleanCell(0, { boolean_rules: { value_mode: "one_zero" } }, 0)).toHaveLength(0);
    expect(validateBooleanCell("2", { boolean_rules: { value_mode: "one_zero" } }, 0).map((e) => e.errorType)).toEqual([
      "invalid_boolean",
    ]);
  });

  it("custom lists", () => {
    const rules = {
      boolean_rules: {
        value_mode: "custom" as const,
        true_values: ["Y", "oui"],
        false_values: ["N"],
      },
    };
    expect(validateBooleanCell("y", rules, 0).map((e) => e.errorType)).toEqual(["invalid_boolean"]);
    expect(validateBooleanCell("N", rules, 0)).toHaveLength(0);
    expect(validateBooleanCell("x", rules, 0).map((e) => e.errorType)).toEqual(["invalid_boolean"]);
  });
});
