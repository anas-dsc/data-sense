import { describe, expect, it } from "vitest";
import { parseStrictDateString, validateDateCell } from "./dateFieldValidation";

describe("parseStrictDateString", () => {
  it("YYYY-MM-DD date only", () => {
    const d = parseStrictDateString("2024-03-15", "YYYY-MM-DD", false);
    expect(d).not.toBeNull();
    expect(d!.toISOString().slice(0, 10)).toBe("2024-03-15");
    expect(parseStrictDateString("2024-03-15x", "YYYY-MM-DD", false)).toBeNull();
  });

  it("DD/MM/YYYY", () => {
    const d = parseStrictDateString("05/12/2024", "DD/MM/YYYY", false);
    expect(d).not.toBeNull();
    expect(d!.getUTCDate()).toBe(5);
    expect(d!.getUTCMonth()).toBe(11);
  });

  it("MM/DD/YYYY", () => {
    const d = parseStrictDateString("12/05/2024", "MM/DD/YYYY", false);
    expect(d).not.toBeNull();
    expect(d!.getUTCMonth()).toBe(11);
    expect(d!.getUTCDate()).toBe(5);
  });

  it("datetime YYYY-MM-DD", () => {
    const d = parseStrictDateString("2024-01-10 14:30", "YYYY-MM-DD", true);
    expect(d).not.toBeNull();
    expect(d!.getUTCHours()).toBe(14);
    expect(d!.getUTCMinutes()).toBe(30);
  });
});

describe("validateDateCell", () => {
  it("invalid_date when format mismatch", () => {
    const e = validateDateCell("15-03-2024", { date_rules: { format: "YYYY-MM-DD" } }, 0);
    expect(e.some((x) => x.errorType === "invalid_date")).toBe(true);
  });

  it("defaults missing format to YYYY-MM-DD", () => {
    expect(validateDateCell("2024-01-01", { date_rules: {} }, 0)).toHaveLength(0);
  });

  it("range (YYYY-MM-DD)", () => {
    const rules = {
      date_rules: {
        format: "YYYY-MM-DD" as const,
        range_from: "2024-01-10",
        range_to: "2024-01-20",
      },
    };
    expect(validateDateCell("2024-01-15", rules, 0)).toHaveLength(0);
    expect(validateDateCell("2024-01-05", rules, 0).map((e) => e.errorType)).toEqual(["date_before_min"]);
  });

  it("range boundaries use same format as column (DD/MM/YYYY)", () => {
    const rules = {
      date_rules: {
        format: "DD/MM/YYYY" as const,
        range_from: "10/01/2024",
        range_to: "20/01/2024",
      },
    };
    expect(validateDateCell("15/01/2024", rules, 0)).toHaveLength(0);
    expect(validateDateCell("05/01/2024", rules, 0).map((e) => e.errorType)).toEqual(["date_before_min"]);
    expect(validateDateCell("2024-01-15", rules, 0).map((e) => e.errorType)).toEqual(["invalid_date"]);
  });

  it("always parses with default format when date_rules empty — invalid strings fail", () => {
    expect(validateDateCell("anything", {}, 0).map((e) => e.errorType)).toEqual(["invalid_date"]);
    expect(validateDateCell("2024-01-01", { required: true }, 0)).toHaveLength(0);
  });

  it("range uses UTC ms when set (preferred over legacy strings)", () => {
    const fromMs = Date.UTC(2024, 0, 10);
    const toMs = Date.UTC(2024, 0, 20);
    const rules = {
      date_rules: {
        format: "YYYY-MM-DD" as const,
        range_from_ms: fromMs,
        range_to_ms: toMs,
        range_from: "2099-01-01",
        range_to: "2099-12-31",
      },
    };
    expect(validateDateCell("2024-01-15", rules, 0)).toHaveLength(0);
    expect(validateDateCell("2024-01-05", rules, 0).map((e) => e.errorType)).toEqual(["date_before_min"]);
  });
});
