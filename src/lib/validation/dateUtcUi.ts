/** UTC calendar components ↔ native `<input type="date|datetime-local">` ↔ display strings. Matches {@link parseStrictDateString} (UTC semantics). */

export type DateDisplayFormat = "YYYY-MM-DD" | "DD/MM/YYYY" | "MM/DD/YYYY";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isValidYmd(y: number, mo: number, d: number): boolean {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Display bound using selected column format (UTC instant). */
export function formatUtcMsForDisplay(ms: number, format: DateDisplayFormat, includesTime: boolean): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const mo = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hh = d.getUTCHours();
  const mm = d.getUTCMinutes();
  const ss = d.getUTCSeconds();
  if (format === "YYYY-MM-DD") {
    const ds = `${y}-${pad2(mo)}-${pad2(day)}`;
    if (!includesTime) return ds;
    return `${ds} ${pad2(hh)}:${pad2(mm)}${ss ? `:${pad2(ss)}` : ""}`;
  }
  if (format === "DD/MM/YYYY") {
    const ds = `${pad2(day)}/${pad2(mo)}/${y}`;
    if (!includesTime) return ds;
    return `${ds} ${pad2(hh)}:${pad2(mm)}${ss ? `:${pad2(ss)}` : ""}`;
  }
  const ds = `${pad2(mo)}/${pad2(day)}/${y}`;
  if (!includesTime) return ds;
  return `${ds} ${pad2(hh)}:${pad2(mm)}${ss ? `:${pad2(ss)}` : ""}`;
}

/** Value for `input type="date"` (UTC calendar date). */
export function utcMsToDateInputValue(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Value for `input type="datetime-local"` (UTC components as naive local string, consistent with validation). */
export function utcMsToDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const mo = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hh = d.getUTCHours();
  const mm = d.getUTCMinutes();
  const ss = d.getUTCSeconds();
  const base = `${y}-${pad2(mo)}-${pad2(day)}T${pad2(hh)}:${pad2(mm)}`;
  return ss ? `${base}:${pad2(ss)}` : base;
}

/**
 * Parse native picker output to UTC ms. `date`: `yyyy-mm-dd`; `datetime-local`: `yyyy-mm-ddThh:mm` or with seconds.
 */
export function utcMsFromNativePickerValue(raw: string, includesTime: boolean): number | null {
  const t = raw.trim();
  if (!t) return null;
  if (!includesTime) {
    const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const y = +m[1]!;
    const mo = +m[2]!;
    const d = +m[3]!;
    if (!isValidYmd(y, mo, d)) return null;
    return Date.UTC(y, mo - 1, d);
  }
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const y = +m[1]!;
  const mo = +m[2]!;
  const d = +m[3]!;
  const hh = +m[4]!;
  const mm = +m[5]!;
  const ss = m[6] != null ? +m[6] : 0;
  if (hh > 23 || mm > 59 || ss > 59) return null;
  if (!isValidYmd(y, mo, d)) return null;
  return Date.UTC(y, mo - 1, d, hh, mm, ss);
}
