/** Returns true if `pattern` is a non-empty valid `RegExp` source; empty/undefined is valid (no pattern). */
export function isValidPatternSource(pattern: string | undefined): boolean {
  if (pattern == null || pattern === "") return true;
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}
