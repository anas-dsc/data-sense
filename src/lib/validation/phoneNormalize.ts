/** Saudi-style: +966 / 00966 → leading 0 national number. */
export function normalizeSaudiPhonePrefix(s: string): string {
  let t = s.trim().replace(/\s+/g, "");
  if (t.startsWith("+966")) {
    t = "0" + t.slice(4);
  } else if (t.startsWith("00966")) {
    t = "0" + t.slice(5);
  }
  return t;
}
