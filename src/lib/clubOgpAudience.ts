/** Club OGP News audience modes (News Setting radios). Shared client/server. */

import { matchesLanguageOrSport } from '@/lib/ogpAudienceMatch';

export const CLUB_OGP_AUDIENCE_MODES = [
  'only-me',
  'me-and-club-members',
  'me-club-members-and-filters',
] as const;

export type ClubOgpAudienceMode = (typeof CLUB_OGP_AUDIENCE_MODES)[number];

export const CLUB_AUDIENCE_OPTIONS: { value: ClubOgpAudienceMode; label: string }[] = [
  { value: 'only-me', label: 'Only me' },
  { value: 'me-and-club-members', label: 'Me and members of my clubs' },
  {
    value: 'me-club-members-and-filters',
    label: 'Me, members of my clubs and users who match these parameters here below',
  },
];

export function isClubOgpAudienceMode(value: unknown): value is ClubOgpAudienceMode {
  return (
    typeof value === 'string' &&
    (CLUB_OGP_AUDIENCE_MODES as readonly string[]).includes(value)
  );
}

export function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Whether a viewer may see a club-shared OGP under its audience mode.
 * Club admin always sees. Members: mode-dependent. Filter mode uses OGP visibility fields.
 */
export function canViewerSeeClubSharedOgp(params: {
  audienceMode: string | null | undefined;
  isClubAdmin: boolean;
  isClubMember: boolean;
  viewer: {
    userType: string;
    country: string | null;
    languageCode: string;
    sports: string[];
  };
  visibility: {
    userTypes: string[];
    countries: string[];
    languages: string[];
    sports: string[];
    expiresAt: Date | string | null;
  };
}): boolean {
  if (params.isClubAdmin) return true;

  const mode = isClubOgpAudienceMode(params.audienceMode)
    ? params.audienceMode
    : 'me-and-club-members';

  if (mode === 'only-me') return false;
  if (!params.isClubMember) return false;
  if (mode === 'me-and-club-members') return true;

  // me-club-members-and-filters: member must also match visibility params (empty = open).
  const { visibility, viewer } = params;
  const now = new Date();
  const expiresAt =
    visibility.expiresAt == null
      ? null
      : visibility.expiresAt instanceof Date
        ? visibility.expiresAt
        : new Date(visibility.expiresAt);
  if (expiresAt && !Number.isNaN(expiresAt.getTime()) && expiresAt < now) {
    return false;
  }

  const vUserTypes = visibility.userTypes ?? [];
  const vCountries = visibility.countries ?? [];
  const vLanguages = visibility.languages ?? [];
  const vSports = visibility.sports ?? [];
  const hasNoVisibilitySet =
    vUserTypes.length === 0 &&
    vCountries.length === 0 &&
    vLanguages.length === 0 &&
    vSports.length === 0;

  if (hasNoVisibilitySet) return true;
  if (vUserTypes.length > 0 && !vUserTypes.includes(viewer.userType)) return false;
  if (vCountries.length > 0 && !vCountries.includes(viewer.country ?? '')) return false;
  // Language OR Users Sports (Users Type and Country above are AND).
  if (!matchesLanguageOrSport(vLanguages, vSports, viewer.languageCode, viewer.sports)) return false;
  return true;
}

/** Map News article settings to club visibility fields (same shape as OGP visibility). */
export function newsSettingsToClubVisibility(
  settings:
    | Array<{
        duration: number | null;
        sports?: Array<{ sport: string }>;
        roles?: Array<{ role: string }>;
        languages?: Array<{ language: { code: string } }>;
        countries?: Array<{ countryCode: string }>;
      }>
    | null
    | undefined,
  newsCreatedAt: Date,
): {
  userTypes: string[];
  countries: string[];
  languages: string[];
  sports: string[];
  expiresAt: Date | null;
} {
  const s = settings?.[0];
  if (!s) {
    return { userTypes: [], countries: [], languages: [], sports: [], expiresAt: null };
  }
  let expiresAt: Date | null = null;
  if (s.duration != null && s.duration > 0) {
    expiresAt = new Date(newsCreatedAt);
    expiresAt.setDate(expiresAt.getDate() + s.duration);
  }
  return {
    userTypes: s.roles?.map((r) => r.role) ?? [],
    countries: s.countries?.map((c) => c.countryCode) ?? [],
    languages: s.languages?.map((l) => l.language.code) ?? [],
    sports: s.sports?.map((sp) => sp.sport) ?? [],
    expiresAt,
  };
}
