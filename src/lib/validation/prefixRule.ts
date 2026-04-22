import type { PrefixRule } from "../../components/config/columnConfigTypes";

/** Legacy single string → prefix rule. */
export function prefixRuleFromLegacy(startsWith: string | undefined): PrefixRule | undefined {
  if (typeof startsWith !== "string" || startsWith.length === 0) return undefined;
  return { values: [startsWith], mode: "any" };
}

/**
 * `any`: value must start with at least one prefix.
 * `all`: value must start with every prefix (nested prefixes, e.g. "0" and "05").
 */
export function prefixRuleMatches(rule: PrefixRule, raw: string): boolean {
  if (!rule.values.length) return true;
  // CRITICAL: validation must be raw-data only (no minus stripping, no space removal, no case folding).
  const v = raw;
  const prefixes = rule.values;
  if (rule.mode === "all") {
    return prefixes.every((p) => v.startsWith(p));
  }
  return prefixes.some((p) => v.startsWith(p));
}
