import type { ColumnConfig } from "../../components/config/columnConfigTypes";

export type DateValidationError = { rowIndex: number; value: unknown; errorType: string };

type DateRules = NonNullable<NonNullable<ColumnConfig["rules"]>["date_rules"]>;
type DateFormatId = NonNullable<DateRules["format"]>;

/** Parse strict cell text; returns null if the string does not match the configured pattern. */
export function parseStrictDateString(input: string, format: DateFormatId, includesTime: boolean): Date | null {
  // No preprocessing: match strictly on raw string.
  const t = input;
  const timePart = includesTime ? String.raw`\s+(\d{1,2}):(\d{2})(?::(\d{2}))?` : "";
  let m: RegExpMatchArray | null;

  if (format === "YYYY-MM-DD") {
    const re = includesTime
      ? new RegExp(`^(\\d{4})-(\\d{2})-(\\d{2})${timePart}$`)
      : /^(\d{4})-(\d{2})-(\d{2})$/;
    m = t.match(re);
    if (!m) return null;
    const y = +m[1]!;
    const mo = +m[2]!;
    const d = +m[3]!;
    if (!includesTime) {
      if (!isValidYmd(y, mo, d)) return null;
      return new Date(Date.UTC(y, mo - 1, d));
    }
    const hh = +m[4]!;
    const mm = +m[5]!;
    const ss = m[6] != null ? +m[6] : 0;
    if (hh > 23 || mm > 59 || ss > 59) return null;
    if (!isValidYmd(y, mo, d)) return null;
    return new Date(Date.UTC(y, mo - 1, d, hh, mm, ss));
  }

  if (format === "DD/MM/YYYY") {
    const re = includesTime
      ? new RegExp(`^(\\d{2})/(\\d{2})/(\\d{4})${timePart}$`)
      : /^(\d{2})\/(\d{2})\/(\d{4})$/;
    m = t.match(re);
    if (!m) return null;
    const d = +m[1]!;
    const mo = +m[2]!;
    const y = +m[3]!;
    if (!includesTime) {
      if (!isValidYmd(y, mo, d)) return null;
      return new Date(Date.UTC(y, mo - 1, d));
    }
    const hh = +m[4]!;
    const mm = +m[5]!;
    const ss = m[6] != null ? +m[6] : 0;
    if (hh > 23 || mm > 59 || ss > 59) return null;
    if (!isValidYmd(y, mo, d)) return null;
    return new Date(Date.UTC(y, mo - 1, d, hh, mm, ss));
  }

  // MM/DD/YYYY
  const re = includesTime
    ? new RegExp(`^(\\d{2})/(\\d{2})/(\\d{4})${timePart}$`)
    : /^(\d{2})\/(\d{2})\/(\d{4})$/;
  m = t.match(re);
  if (!m) return null;
  const mo = +m[1]!;
  const d = +m[2]!;
  const y = +m[3]!;
  if (!includesTime) {
    if (!isValidYmd(y, mo, d)) return null;
    return new Date(Date.UTC(y, mo - 1, d));
  }
  const hh = +m[4]!;
  const mm = +m[5]!;
  const ss = m[6] != null ? +m[6] : 0;
  if (hh > 23 || mm > 59 || ss > 59) return null;
  if (!isValidYmd(y, mo, d)) return null;
  return new Date(Date.UTC(y, mo - 1, d, hh, mm, ss));
}

function isValidYmd(y: number, mo: number, d: number): boolean {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Prefer UTC ms from picker; fall back to legacy string bounds. */
function resolveRangeBound(
  dr: DateRules,
  which: "from" | "to",
  format: DateFormatId,
  includesTime: boolean
): Date | null {
  const ms = which === "from" ? dr.range_from_ms : dr.range_to_ms;
  if (typeof ms === "number" && Number.isFinite(ms)) {
    return new Date(ms);
  }
  const raw = which === "from" ? dr.range_from : dr.range_to;
  if (typeof raw === "string" && raw.trim()) {
    return parseStrictDateString(raw.trim(), format, includesTime);
  }
  return null;
}

export function validateDateCell(
  value: unknown,
  rules: ColumnConfig["rules"] | undefined,
  rowIndex: number
): DateValidationError[] {
  const r = rules ?? {};
  const raw = value;
  const isEmpty = value === null || value === undefined || value === "";

  if (import.meta.env.DEV) {
    console.log({ rawValue: raw, processedValue: raw });
  }

  if (r.required && isEmpty) {
    return [{ rowIndex, value: raw, errorType: "required" }];
  }
  if (isEmpty) {
    return [];
  }

  /** Format/time parsing always runs; `date_rules` may be empty (defaults). Range bounds are optional on `dr`. */
  const dr = r.date_rules ?? {};
  const format: DateFormatId = dr.format ?? "YYYY-MM-DD";
  const s = String(value ?? "");
  const includesTime = Boolean(dr.includes_time);
  const parsed = parseStrictDateString(s, format, includesTime);
  if (parsed === null) {
    return [{ rowIndex, value: raw, errorType: "invalid_date" }];
  }

  const from = resolveRangeBound(dr, "from", format, includesTime);
  const to = resolveRangeBound(dr, "to", format, includesTime);
  const tMs = parsed.getTime();

  if (from != null && tMs < from.getTime()) {
    return [{ rowIndex, value: raw, errorType: "date_before_min" }];
  }
  if (to != null && tMs > to.getTime()) {
    return [{ rowIndex, value: raw, errorType: "date_after_max" }];
  }

  return [];
}
