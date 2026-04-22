import { describe, expect, it } from "vitest";
import { countDecimalPlaces, normalizeEnUsNumeric, normalizeEuNumeric, normalizeForNumericValidation } from "./localeNumeric";

describe("normalizeEnUsNumeric", () => {
  it("matches legacy comma rules", () => {
    expect(normalizeEnUsNumeric(" 3,14 ")).toBe("3.14");
    expect(normalizeEnUsNumeric("1,234.56")).toBe("1234.56");
  });
});

describe("normalizeEuNumeric", () => {
  it("parses EU thousands and decimal comma", () => {
    expect(normalizeEuNumeric("1.234.567,89")).toBe("1234567.89");
    expect(normalizeEuNumeric("3,14")).toBe("3.14");
  });

  it("accepts US-style when dot is rightmost separator", () => {
    expect(normalizeEuNumeric("1,234.56")).toBe("1234.56");
  });
});

describe("normalizeForNumericValidation", () => {
  it("dispatches by locale", () => {
    expect(normalizeForNumericValidation("1.234,56", "eu")).toBe("1234.56");
    expect(normalizeForNumericValidation("1,234.56", "en-US")).toBe("1234.56");
  });
});

describe("countDecimalPlaces", () => {
  it("counts fractional digits", () => {
    expect(countDecimalPlaces("3.141")).toBe(3);
    expect(countDecimalPlaces("42")).toBe(0);
  });
});
