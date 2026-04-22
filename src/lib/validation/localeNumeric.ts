import type { NumberLocale } from "../../components/config/columnConfigTypes";

/**
 * Normalizes user input to a strict decimal string (`-?\d+(\.\d+)?`) for validation.
 * - **en-US**: comma thousands, dot decimal (same rules as smart-fix normalization).
 * - **eu**: dot thousands, comma decimal; if both separators exist, the rightmost wins.
 */

/**
 * en-US style: trim, strip spaces, single comma+no dot → decimal comma; thousands otherwise.
 */
export function normalizeEnUsNumeric(value: unknown): string {
  let t = String(value ?? "").trim().replace(/\s/g, "");
  const commas = (t.match(/,/g) ?? []).length;
  const dots = (t.match(/\./g) ?? []).length;

  if (commas === 1 && dots === 0) {
    t = t.replace(",", ".");
  } else if (commas >= 1 && dots >= 1) {
    t = t.replace(/,/g, "");
  } else if (commas >= 2 && dots === 0) {
    t = t.replace(/,/g, "");
  } else if (commas > 0) {
    t = t.replace(/,/g, "");
  }
  return t;
}

/**
 * EU style: `1.234.567,89` → `1234567.89`; `1,234.56` (dot decimal) → strip commas.
 */
export function normalizeEuNumeric(trimmed: string): string | null {
  const t = trimmed.replace(/\s/g, "");
  if (t === "") return null;

  const neg = t.startsWith("-");
  const body = neg ? t.slice(1) : t;
  if (body === "") return null;

  const lastComma = body.lastIndexOf(",");
  const lastDot = body.lastIndexOf(".");

  if (lastDot > lastComma) {
    const cleaned = body.replace(/,/g, "");
    return neg ? "-" + cleaned : cleaned;
  }
  if (lastComma > lastDot) {
    const intPart = body.slice(0, lastComma).replace(/\./g, "");
    const fracPart = body.slice(lastComma + 1);
    if (!/^\d+$/.test(fracPart)) return null;
    if (intPart === "" || !/^\d+$/.test(intPart)) return null;
    return neg ? "-" + intPart + "." + fracPart : intPart + "." + fracPart;
  }
  if (lastComma === -1 && lastDot === -1) {
    return neg ? "-" + body : body;
  }
  if (lastComma === -1) {
    const stripped = body.replace(/\./g, "");
    return neg ? "-" + stripped : stripped;
  }
  const commaCount = (body.match(/,/g) ?? []).length;
  if (commaCount === 1) {
    const [a, b] = body.split(",");
    const intPart = a.replace(/\./g, "");
    if (!/^\d+$/.test(intPart) || !/^\d+$/.test(b)) return null;
    return neg ? "-" + intPart + "." + b : intPart + "." + b;
  }
  const stripped = body.replace(/,/g, "");
  return neg ? "-" + stripped : stripped;
}

export function normalizeForNumericValidation(trimmed: string, locale: NumberLocale | undefined): string | null {
  if (locale === "eu") return normalizeEuNumeric(trimmed);
  return normalizeEnUsNumeric(trimmed);
}

/** Fractional digit count for a strict decimal string (after normalization). */
export function countDecimalPlaces(canonicalDecimal: string): number {
  if (!canonicalDecimal.includes(".")) return 0;
  const frac = canonicalDecimal.split(".")[1] ?? "";
  return frac.length;
}
