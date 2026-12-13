/**
 * How the Setting modal fields combine (OGP News / Music / Events / Exercises, single posts and groups):
 *
 *   Users Type  AND  Country  AND  (Language  OR  Users Sports)
 *
 * - A field with nothing ticked is no restriction.
 * - Users Type / Country: when ticked, the viewer's value must be one of them.
 * - Language / Users Sports: when one or both are ticked, the viewer must match at least one of
 *   the ticked ones (their language is listed, or one of their main sports is listed).
 *
 * Pure (no server imports) so the browser preview ("visible by this user") uses the same rule.
 */

/** Language OR Users Sports part of the rule. */
export function matchesLanguageOrSport(
  languages: readonly string[],
  sports: readonly string[],
  viewerLanguages: string | Iterable<string>,
  viewerSports: Iterable<string>,
): boolean {
  if (languages.length === 0 && sports.length === 0) return true;
  const wantedLangs = new Set(
    (typeof viewerLanguages === 'string' ? [viewerLanguages] : [...viewerLanguages]).map((l) =>
      l.slice(0, 2).toLowerCase(),
    ),
  );
  if (languages.some((l) => wantedLangs.has(l.slice(0, 2).toLowerCase()))) return true;
  const have = new Set(viewerSports);
  return sports.some((s) => have.has(s));
}

/**
 * Full rule for a viewer profile where each field may hold several values (the preview modal).
 * An empty viewer field means the viewer has no value for it, like a real user without one.
 */
export function matchesOgpAudience(
  visibility: {
    userTypes: readonly string[];
    countries: readonly string[];
    languages: readonly string[];
    sports: readonly string[];
  },
  viewer: {
    userTypes: readonly string[];
    countries: readonly string[];
    languages: readonly string[];
    sports: readonly string[];
  },
): boolean {
  if (visibility.userTypes.length > 0 && !viewer.userTypes.some((t) => visibility.userTypes.includes(t))) {
    return false;
  }
  if (visibility.countries.length > 0 && !viewer.countries.some((c) => visibility.countries.includes(c))) {
    return false;
  }
  return matchesLanguageOrSport(visibility.languages, visibility.sports, viewer.languages, viewer.sports);
}
