import { describe, expect, it } from "vitest";
import { prefixRuleMatches, prefixRuleFromLegacy } from "./prefixRule";

describe("prefixRuleMatches", () => {
  it("any mode", () => {
    expect(prefixRuleMatches({ values: ["05", "54"], mode: "any" }, "0512345678")).toBe(true);
    expect(prefixRuleMatches({ values: ["05", "54"], mode: "any" }, "612345678")).toBe(false);
  });

  it("all mode", () => {
    expect(prefixRuleMatches({ values: ["0", "05"], mode: "all" }, "0512345678")).toBe(true);
  });
});

describe("prefixRuleFromLegacy", () => {
  it("maps starts_with", () => {
    expect(prefixRuleFromLegacy("abc")).toEqual({ values: ["abc"], mode: "any" });
  });
});
