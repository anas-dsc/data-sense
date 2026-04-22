import { describe, expect, it } from "vitest";
import { validateNumericCell } from "./numericFieldValidation";

describe("validateNumericCell", () => {
  it("required: empty string", () => {
    const e = validateNumericCell("", { required: true }, 0);
    expect(e.some((x) => x.errorType === "required")).toBe(true);
  });

  it("required: whitespace-only", () => {
    const e = validateNumericCell("   ", { required: true }, 0);
    expect(e.some((x) => x.errorType === "required")).toBe(false);
    expect(e.some((x) => x.errorType === "not_numeric")).toBe(true);
  });

  it("optional: empty returns no errors", () => {
    expect(validateNumericCell("", {}, 0)).toHaveLength(0);
    expect(validateNumericCell(null, {}, 0)).toHaveLength(0);
    expect(validateNumericCell(undefined, {}, 0)).toHaveLength(0);
  });

  it("no substantive rules: valid strict number returns no errors", () => {
    expect(validateNumericCell("5", {}, 0)).toHaveLength(0);
  });

  it("does not treat empty as 0", () => {
    expect(validateNumericCell("", { numeric_rules: { min: 0 } }, 0)).toHaveLength(0);
  });

  it("strict: rejects 123abc", () => {
    const e = validateNumericCell("123abc", {}, 0);
    expect(e.some((x) => x.errorType === "not_numeric")).toBe(true);
  });

  it("non-empty with no digits (e.g. minus alone) is not_numeric", () => {
    expect(validateNumericCell("-", {}, 0).map((x) => x.errorType)).toEqual(["not_numeric"]);
    expect(validateNumericCell(".", {}, 0).map((x) => x.errorType)).toEqual(["not_numeric"]);
  });

  it("max_decimal_places", () => {
    expect(
      validateNumericCell("3.14159", { numeric_rules: { max_decimal_places: 2 } }, 0).some((x) => x.errorType === "max_decimal_places")
    ).toBe(true);
    expect(validateNumericCell("3.14", { numeric_rules: { max_decimal_places: 2 } }, 0)).toHaveLength(0);
  });

  it("EU locale parses before strict check", () => {
    expect(
      validateNumericCell("1.234,56", { numeric_rules: { number_locale: "eu", min: 0 } }, 0).some((x) => x.errorType === "not_numeric")
    ).toBe(true);
  });

  it("strict: rejects Infinity string", () => {
    const e = validateNumericCell("Infinity", {}, 0);
    expect(e.some((x) => x.errorType === "not_numeric")).toBe(true);
  });

  it("strict: rejects NaN string", () => {
    const e = validateNumericCell("NaN", {}, 0);
    expect(e.some((x) => x.errorType === "not_numeric")).toBe(true);
  });

  it("number Infinity is not_numeric", () => {
    const e = validateNumericCell(Number.POSITIVE_INFINITY, {}, 0);
    expect(e.some((x) => x.errorType === "not_numeric")).toBe(true);
  });

  it("accepts integer and decimal strict forms", () => {
    expect(validateNumericCell("0", {}, 0)).toHaveLength(0);
    expect(validateNumericCell("-42", {}, 0)).toHaveLength(0);
    expect(validateNumericCell("3.14", {}, 0)).toHaveLength(0);
    expect(validateNumericCell(3.14, {}, 0)).toHaveLength(0);
  });

  it("digits_only: decimals rejected as not_numeric", () => {
    const e = validateNumericCell("12.3", { numeric_rules: { digits_only: true } }, 0);
    expect(e.map((x) => x.errorType)).toEqual(["not_numeric"]);
  });

  it("digits_only: accepts digit string", () => {
    expect(validateNumericCell("123", { numeric_rules: { digits_only: true } }, 0)).toHaveLength(0);
  });

  it("error order: structure before range", () => {
    const e = validateNumericCell("5", { numeric_rules: { min: 10, min_length: 5 } }, 0);
    const types = e.map((x) => x.errorType);
    expect(types.indexOf("min_length")).toBeLessThan(types.indexOf("min"));
  });

  it("min / max", () => {
    expect(validateNumericCell("5", { numeric_rules: { min: 10 } }, 0).some((x) => x.errorType === "min")).toBe(true);
    expect(validateNumericCell("15", { numeric_rules: { max: 10 } }, 0).some((x) => x.errorType === "max")).toBe(true);
  });

  it("integer_only", () => {
    expect(validateNumericCell("3.5", { numeric_rules: { integer_only: true } }, 0).some((x) => x.errorType === "integer_only")).toBe(
      true
    );
  });

  it("no_negative", () => {
    expect(validateNumericCell("-1", { numeric_rules: { no_negative: true } }, 0).some((x) => x.errorType === "no_negative")).toBe(
      true
    );
  });

  it("fixed_length uses raw length", () => {
    expect(
      validateNumericCell("12", { numeric_rules: { fixed_length: 3 } }, 0).some((x) => x.errorType === "fixed_length")
    ).toBe(true);
    expect(validateNumericCell("123", { numeric_rules: { fixed_length: 3 } }, 0)).toHaveLength(0);
  });

  it("min_length / max_length use raw length", () => {
    expect(
      validateNumericCell("12", { numeric_rules: { min_length: 3 } }, 0).some((x) => x.errorType === "min_length")
    ).toBe(true);
    expect(
      validateNumericCell("1234", { numeric_rules: { max_length: 3 } }, 0).some((x) => x.errorType === "max_length")
    ).toBe(true);
  });

  it("legacy starts_with maps to invalid_prefix", () => {
    expect(
      validateNumericCell("200", { numeric_rules: { starts_with: "1" } }, 0).some((x) => x.errorType === "invalid_prefix")
    ).toBe(true);
    expect(validateNumericCell("100", { numeric_rules: { starts_with: "1" } }, 0)).toHaveLength(0);
    expect(validateNumericCell("-100", { numeric_rules: { starts_with: "1" } }, 0).some((x) => x.errorType === "invalid_prefix")).toBe(true);
  });

  it("prefix_rule any: matches one of several prefixes", () => {
    const rules = {
      numeric_rules: {
        digits_only: true,
        prefix_rule: { values: ["05", "54"], mode: "any" as const },
      },
    };
    expect(validateNumericCell("0512345678", rules, 0)).toHaveLength(0);
    expect(validateNumericCell("512345678", rules, 0).some((x) => x.errorType === "invalid_prefix")).toBe(true);
  });

  it("structured_numeric skips range rules", () => {
    const e = validateNumericCell("5", { numeric_rules: { structured_numeric: true, min: 100 } }, 0);
    expect(e.some((x) => x.errorType === "min")).toBe(false);
  });

  it("phone_sa preset does not normalize country codes for validation", () => {
    const rules = { numeric_rules: { numeric_preset: "phone_sa" as const } };
    const types = validateNumericCell("+966512345678", rules, 0).map((x) => x.errorType);
    expect(types.length).toBeGreaterThan(0);
    expect(types.includes("not_numeric")).toBe(true);
  });

  it("identifier_alphanumeric: letter+number code and fixed length", () => {
    const rules = { numeric_rules: { identifier_alphanumeric: true, fixed_length: 4 } };
    expect(validateNumericCell("AB12", rules, 0)).toHaveLength(0);
    expect(validateNumericCell("AB1", rules, 0).some((x) => x.errorType === "fixed_length")).toBe(true);
  });

  it("identifier_alphanumeric: rejects punctuation in code", () => {
    const rules = { numeric_rules: { identifier_alphanumeric: true, fixed_length: 3 } };
    expect(validateNumericCell("A-B", rules, 0).some((x) => x.errorType === "not_numeric")).toBe(true);
  });
});
