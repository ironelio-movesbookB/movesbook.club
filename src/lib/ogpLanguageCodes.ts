/**
 * "Language used" of an OGP entry (`languageCode` column).
 *
 * Music can be in several languages (or none in particular, e.g. instrumental / ambient music),
 * so Add Music stores a comma-separated list such as "en,it,fr" in the same column. A single code
 * ("en"), as News / Exercises / older music store it, is simply a one-item list.
 */

/** Column is VARCHAR(191). */
const MAX_STORED_LENGTH = 191;
const CODE_PATTERN = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/;

/** "en, IT ,en" or ["en","it"] → ["en","it"] (trimmed, lower-case, de-duplicated, order kept). */
export function parseLanguageCodes(value: string | readonly string[] | null | undefined): string[] {
  const parts = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  const out: string[] = [];
  for (const part of parts) {
    if (typeof part !== 'string') continue;
    const code = part.trim().toLowerCase();
    if (code && CODE_PATTERN.test(code) && !out.includes(code)) out.push(code);
  }
  return out;
}

/** ["en","it"] → "en,it"; empty → null. Keeps whole codes within the column length. */
export function joinLanguageCodes(codes: readonly string[]): string | null {
  let joined = '';
  for (const code of parseLanguageCodes(codes)) {
    const next = joined ? `${joined},${code}` : code;
    if (next.length > MAX_STORED_LENGTH) break;
    joined = next;
  }
  return joined || null;
}

/** API input (string "en,it", array, or empty) → value to store in `languageCode`. */
export function normalizeLanguageCodeInput(value: unknown): string | null {
  if (typeof value === 'string' || Array.isArray(value)) {
    return joinLanguageCodes(parseLanguageCodes(value as string | string[]));
  }
  return null;
}

/** Does the stored "Language used" include `language`? (compares the 2-letter base code) */
export function languageCodesInclude(stored: string | null | undefined, language: string): boolean {
  const wanted = language.trim().toLowerCase().slice(0, 2);
  if (!wanted) return true;
  return parseLanguageCodes(stored).some((code) => code.slice(0, 2) === wanted);
}
