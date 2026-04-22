import { describe, expect, it, vi } from "vitest";
import { validateStringCell } from "./stringFieldValidation";

const ZWSP = "\u200B";

describe("validateStringCell — string rules only", () => {
  it("trim_spaces: leading space when trim rule enabled", () => {
    const e = validateStringCell(
      " Ahmed",
      { string_rules: { trim: true } },
      0
    );
    expect(e.some((x) => x.errorType === "trim_spaces")).toBe(true);
  });

  it("trim_spaces: trailing space when trim rule enabled", () => {
    const e = validateStringCell(
      "Ahmed ",
      { string_rules: { trim: true } },
      0
    );
    expect(e.some((x) => x.errorType === "trim_spaces")).toBe(true);
  });

  it("trim_spaces: multiple internal spaces collapsed", () => {
    const e = validateStringCell(
      "Ahmed  Ali",
      { string_rules: { trim: true } },
      0
    );
    expect(e.some((x) => x.errorType === "trim_spaces")).toBe(false);
  });

  it("no trim error when normalized form matches", () => {
    const e = validateStringCell(
      "Ahmed",
      { string_rules: { trim: true } },
      0
    );
    expect(e.filter((x) => x.errorType === "trim_spaces")).toHaveLength(0);
  });

  it("trim_spaces: zero-width space before text", () => {
    const e = validateStringCell(
      `${ZWSP}Ahmed`,
      { string_rules: { trim: true } },
      0
    );
    expect(e.some((x) => x.errorType === "trim_spaces")).toBe(false);
  });

  it("required: empty string", () => {
    const e = validateStringCell("", { required: true }, 0);
    expect(e.some((x) => x.errorType === "required")).toBe(true);
  });

  it("required: whitespace-only", () => {
    const e = validateStringCell("   ", { required: true }, 0);
    expect(e.some((x) => x.errorType === "required")).toBe(false);
  });

  it("required: invisible-only (ZWSP)", () => {
    const e = validateStringCell(`${ZWSP}${ZWSP}`, { required: true }, 0);
    expect(e.some((x) => x.errorType === "required")).toBe(false);
  });

  it("min_length", () => {
    const e = validateStringCell(
      "a",
      { string_rules: { min_length: 3 } },
      0
    );
    expect(e.some((x) => x.errorType === "min_length")).toBe(true);
  });

  it("max_length", () => {
    const e = validateStringCell(
      "verylongtext",
      { string_rules: { max_length: 5 } },
      0
    );
    expect(e.some((x) => x.errorType === "max_length")).toBe(true);
  });

  it("Arabic-only: capitalize on — no capitalize error", () => {
    const e = validateStringCell(
      "أحمد",
      { string_rules: { capitalize: true } },
      0
    );
    expect(e.filter((x) => x.errorType === "capitalize")).toHaveLength(0);
  });

  it("Arabic: leading space + trim rule — trim_spaces", () => {
    const e = validateStringCell(
      " أحمد",
      { string_rules: { trim: true } },
      0
    );
    expect(e.some((x) => x.errorType === "trim_spaces")).toBe(true);
  });

  it("mixed Arabic + English: title mode — lowercase English word", () => {
    const e = validateStringCell(
      "أحمد ahmed",
      { string_rules: { capitalize: true, capitalize_mode: "title" } },
      0
    );
    expect(e.some((x) => x.errorType === "capitalize")).toBe(true);
  });

  it("English: lowercase first letter — capitalize (first_latin)", () => {
    const e = validateStringCell(
      "ahmed",
      { string_rules: { capitalize: true, capitalize_mode: "first_latin" } },
      0
    );
    expect(e.some((x) => x.errorType === "capitalize")).toBe(true);
  });

  it("capitalize uses raw text (leading spaces)", () => {
    const e = validateStringCell(
      "  ahmed",
      { string_rules: { capitalize: true, capitalize_mode: "first_latin" } },
      0
    );
    expect(e.some((x) => x.errorType === "capitalize")).toBe(true);
  });

  it("title mode: hello world", () => {
    const e = validateStringCell(
      "hello world",
      { string_rules: { capitalize: true, capitalize_mode: "title" } },
      0
    );
    expect(e.some((x) => x.errorType === "capitalize")).toBe(true);
  });

  it("logs structured debug in DEV", () => {
    const dbg = vi.spyOn(console, "debug").mockImplementation(() => {});
    validateStringCell("x", {}, 0);
    expect(dbg).toHaveBeenCalledWith(
      "[string validation]",
      expect.objectContaining({
        rawValue: "x",
        rawString: "x",
        processedValue: "x",
        errors: expect.any(Array),
      })
    );
    dbg.mockRestore();
  });
});

describe("smartFixValue (trim + NBSP)", async () => {
  const { smartFixValue } = await import("./smartFix");

  it("normalizes spaces, ZWSP, and NBSP on trim_spaces fix", () => {
    const out = smartFixValue("trim_spaces", ` \u00A0 foo${ZWSP}  bar \u00A0 `, {});
    expect(out).toBe("foo bar");
  });

  it("does not attempt unsafe fixes like invalid_prefix", () => {
    const out = smartFixValue("invalid_prefix", "abc", {
      // options intentionally ignored for unsafe fix types
      capitalizeMode: "first_latin",
    });
    expect(out).toBe("abc");
  });
});

describe("smartFixPipeline", async () => {
  const { smartFixPipeline } = await import("./smartFix");

  it("applies trim then capitalize in pipeline order", () => {
    const out = smartFixPipeline("  ahmed", ["capitalize", "trim_spaces"], {
      capitalizeMode: "first_latin",
    });
    expect(out).toBe("Ahmed");
  });
});

describe("normalizeNumericInputForFix", async () => {
  const { normalizeNumericInputForFix } = await import("./smartFix");

  it("normalizes comma decimal and removes spaces", () => {
    expect(normalizeNumericInputForFix(" 3,14 ")).toBe("3.14");
    expect(normalizeNumericInputForFix("1 000")).toBe("1000");
  });

  it("treats comma+dot or multiple commas as thousands separators", () => {
    expect(normalizeNumericInputForFix("1,234.56")).toBe("1234.56");
    expect(normalizeNumericInputForFix("1,234,567.89")).toBe("1234567.89");
    expect(normalizeNumericInputForFix("1,234,567")).toBe("1234567");
  });
});

describe("smartFixPipeline numeric order", async () => {
  const { smartFixPipeline } = await import("./smartFix");

  it("ignores unsafe numeric fix types", () => {
    const out = smartFixPipeline("  03,14  ", ["not_numeric", "invalid_prefix", "max_length"], {});
    expect(out).toBe("  03,14  ");
  });
});
