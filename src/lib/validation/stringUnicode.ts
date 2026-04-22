/** Full Unicode whitespace (property escape). */
export const WHITE_SPACE_RUN = /[\p{White_Space}]+/gu;

/** Zero-width space, ZWJ/ZWNJ, BOM — not in `\p{White_Space}` the same way in all contexts. */
export const INVISIBLE_SEPARATORS = /[\u200B-\u200D\uFEFF]/g;

const MAX_NORM_CACHE = 20_000;

function cacheGet(map: Map<string, string>, key: string): string | undefined {
  return map.get(key);
}

function cacheSet(map: Map<string, string>, key: string, val: string): void {
  if (map.size >= MAX_NORM_CACHE) {
    const first = map.keys().next();
    if (!first.done && first.value !== undefined) {
      map.delete(first.value);
    }
  }
  map.set(key, val);
}

/** True in Vite dev or Node `development` (for logging). */
export function isStringValidationDev(): boolean {
  if (typeof import.meta !== "undefined" && (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV) {
    return true;
  }
  const nodeEnv = (globalThis as unknown as { process?: { env?: { NODE_ENV?: string } } }).process?.env
    ?.NODE_ENV;
  return nodeEnv === "development";
}

export function stripInvisibleSeparators(s: string): string {
  return s.replace(INVISIBLE_SEPARATORS, "");
}

/** Optional: unify Arabic alef variants for comparison / length. */
export function normalizeArabicAlef(s: string): string {
  return s.replace(/[إأآ]/g, "ا");
}

/** Non-breaking space → ASCII space before other normalization (explicit for smart-fix). */
export function replaceNbspWithSpace(s: string): string {
  return s.replace(/\u00A0/g, " ");
}

/**
 * True when there is no visible content after removing invisibles and all Unicode whitespace.
 */
export function isEffectivelyEmpty(s: string): boolean {
  return stripInvisibleSeparators(s).replace(WHITE_SPACE_RUN, "").length === 0;
}

/** Collapse runs of Unicode whitespace to a single ASCII space, then trim ends. */
export function normalizeSpaces(s: string): string {
  return s.replace(WHITE_SPACE_RUN, " ").trim();
}

const graphemeSegmenter: Intl.Segmenter | null =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

/** Grapheme cluster count (falls back to code points if `Intl.Segmenter` is unavailable). */
export function graphemeLength(s: string): number {
  if (!graphemeSegmenter) return [...s].length;
  return [...graphemeSegmenter.segment(s)].length;
}

/** @deprecated Prefer {@link graphemeLength} */
export function codePointLength(s: string): number {
  return graphemeLength(s);
}

/** Truncate to at most `maxLen` code points (legacy). */
export function sliceByCodePointLength(s: string, maxLen: number): string {
  if (maxLen < 0) return s;
  const arr = [...s];
  if (arr.length <= maxLen) return s;
  return arr.slice(0, maxLen).join("");
}

/** Truncate to at most `maxLen` grapheme clusters. */
export function sliceByGraphemeLength(s: string, maxLen: number): string {
  if (maxLen < 0) return s;
  if (!graphemeSegmenter) return sliceByCodePointLength(s, maxLen);
  const parts: string[] = [];
  let n = 0;
  for (const { segment } of graphemeSegmenter.segment(s)) {
    if (n >= maxLen) break;
    parts.push(segment);
    n++;
  }
  return parts.join("");
}

/** Cached: strip invisibles + collapse Unicode whitespace (trim check only — no Arabic normalization). */
export function getWhitespaceNormalized(s: string, cache: Map<string, string>): string {
  const key = `w::${s}`;
  let v = cacheGet(cache, key);
  if (v === undefined) {
    v = normalizeSpaces(stripInvisibleSeparators(s));
    cacheSet(cache, key, v);
  }
  return v;
}

/**
 * True if the first Latin letter in the string is lowercase (mixed Arabic+English safe).
 * Pass {@link getWhitespaceNormalized} output so capitalization is judged on normalized text.
 */
export function firstLatinLetterIsLowercase(normalizedWhitespace: string): boolean {
  const firstLatin = normalizedWhitespace.match(/[A-Za-z]/);
  if (!firstLatin) return false;
  return /[a-z]/.test(firstLatin[0]!);
}

/**
 * True if any word’s first Latin letter is lowercase (title-case / each-word rule).
 * Pass whitespace-normalized text (see {@link getWhitespaceNormalized}).
 */
export function titleCaseLatinHasViolation(normalizedWhitespace: string): boolean {
  const trimmed = normalizedWhitespace;
  if (!/[A-Za-z]/.test(trimmed)) return false;
  for (const word of trimmed.split(WHITE_SPACE_RUN).filter(Boolean)) {
    if (!/[A-Za-z]/.test(word)) continue;
    for (let i = 0; i < word.length; i++) {
      const ch = word[i];
      if (/[A-Za-z]/.test(ch)) {
        if (/[a-z]/.test(ch)) return true;
        break;
      }
    }
  }
  return false;
}

/** Uppercase only the first Latin letter in the string (user-triggered fix). */
export function capitalizeFirstLatinLetter(s: string): string {
  const t = stripInvisibleSeparators(s).trim();
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (/[A-Za-z]/.test(ch)) {
      if (ch === ch.toUpperCase()) return t;
      return t.slice(0, i) + ch.toUpperCase() + t.slice(i + 1);
    }
  }
  return t;
}

/** Title-case Latin words (split on Unicode whitespace). */
export function capitalizeTitleLatinWords(s: string): string {
  const t = stripInvisibleSeparators(s).trim();
  if (!t) return t;
  return t
    .split(WHITE_SPACE_RUN)
    .filter(Boolean)
    .map((part) => capitalizeFirstLatinLetter(part))
    .join(" ");
}
