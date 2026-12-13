import { prisma } from '@/lib/prisma';
import { matchesLanguageOrSport } from '@/lib/ogpAudienceMatch';

/**
 * Audience visibility for OGP groups (News / Music / Events / Exercises).
 *
 * Same rules as single OGP posts in the main lists (`/api/<section>/ogp` GET):
 * - Users Type: viewer's users_new.userType must be listed (e.g. CLUB_COADMIN /
 *   CLUB_OPERATOR / CLUB_COLLABORATOR for club staff).
 * - Country: viewer's profile country must be listed.
 * - Language: viewer's browser language (Accept-Language, first 2 letters) must be listed.
 * - Users Sports: at least one of the viewer's main sports must be listed.
 * Combined as: Users Type AND Country AND (Language OR Users Sports); an empty list means
 * "no restriction" for that field (see ogpAudienceMatch.ts).
 * Admins / super admins and the group's creator always see it. Deleted / expired handling
 * stays on the client (show deleted / show expired toggles).
 */

export type OgpGroupViewer = {
  userId: string;
  userType: string;
  country: string | null;
  isAdmin: boolean;
  /** 2-letter language code. */
  languageCode: string;
  /** Viewer main sports (SportType values). */
  sports: string[];
};

type GroupVisibilityRow = {
  userId: string;
  visibilityUserTypes: string | null;
  visibilityCountries: string | null;
  visibilityLanguages: string | null;
  visibilitySports: string | null;
};

function parseList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Build the viewer profile used by single OGP posts: profile country, browser language, main sports. */
export async function loadOgpGroupViewer(
  auth: { userType: string; country: string | null; isAdmin: boolean },
  userId: string,
  acceptLanguage: string | null,
): Promise<OgpGroupViewer> {
  let sports: string[] = [];
  // Admins bypass the rules, so their sports are never needed.
  if (!auth.isAdmin) {
    const rows = await prisma.userMainSport.findMany({
      where: { userId },
      select: { sport: true },
    });
    sports = rows.map((r) => String(r.sport));
  }
  return {
    userId,
    userType: auth.userType,
    country: auth.country,
    isAdmin: auth.isAdmin,
    languageCode: (acceptLanguage || 'en').slice(0, 2).toLowerCase(),
    sports,
  };
}

/**
 * Super admin "visible by user <username>" preview: the viewer is that real user.
 * Language comes from the user's saved settings (no browser to read), as in the single-post preview.
 * Returns null when the user does not exist.
 */
export async function loadOgpGroupViewerByUsername(username: string): Promise<OgpGroupViewer | null> {
  const user = await prisma.user.findFirst({
    where: { username },
    select: {
      id: true,
      userType: true,
      country: true,
      settings: { select: { language: true } },
    },
  });
  if (!user) return null;
  const isAdmin = user.userType === 'ADMIN';
  const viewer = await loadOgpGroupViewer(
    { userType: user.userType, country: user.country, isAdmin },
    user.id,
    user.settings?.language ?? 'en',
  );
  return viewer;
}

/**
 * Exactly what the real user's group list shows (server audience rules + the client rules a
 * normal user's browser applies): own groups always; other groups only when not deleted, not
 * expired, with at least one setting (a group with no setting is hidden from normal users),
 * and matching Users Type AND Country AND (Language OR Users Sports).
 */
export function isOgpGroupShownToPreviewedUser(
  group: GroupVisibilityRow & { deletedAt: Date | null; expiresAt: Date | null },
  viewer: OgpGroupViewer,
): boolean {
  if (viewer.isAdmin || group.userId === viewer.userId) return true;
  if (group.deletedAt) return false;
  if (group.expiresAt && group.expiresAt.getTime() < Date.now()) return false;
  const hasAnySetting =
    group.expiresAt != null ||
    parseList(group.visibilityUserTypes).length > 0 ||
    parseList(group.visibilityCountries).length > 0 ||
    parseList(group.visibilityLanguages).length > 0 ||
    parseList(group.visibilitySports).length > 0;
  if (!hasAnySetting) return false;
  return isOgpGroupVisibleToViewer(group, viewer);
}

export function isOgpGroupVisibleToViewer(group: GroupVisibilityRow, viewer: OgpGroupViewer): boolean {
  if (viewer.isAdmin || group.userId === viewer.userId) return true;

  const userTypes = parseList(group.visibilityUserTypes);
  const countries = parseList(group.visibilityCountries);
  const languages = parseList(group.visibilityLanguages);
  const sports = parseList(group.visibilitySports);

  if (userTypes.length > 0 && !userTypes.includes(viewer.userType)) return false;
  if (countries.length > 0 && !countries.includes(viewer.country ?? '')) return false;
  // Language OR Users Sports (Users Type and Country above are AND).
  if (!matchesLanguageOrSport(languages, sports, viewer.languageCode, viewer.sports)) return false;
  return true;
}
