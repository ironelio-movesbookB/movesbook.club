import { prisma } from '@/lib/prisma';
import { matchesLanguageOrSport } from '@/lib/ogpAudienceMatch';

/** Event sport keys (Exercise Data Bank) that correspond to a different SportType of the user. */
const SPORT_ALIASES: Record<string, string[]> = {
  ATHLETICS: ['TRACK_FIELD', 'RUN'],
  DOWNHILL_SKIING: ['SKI'],
  KICKBOXING: ['BOXING', 'MARTIAL_ARTS'],
  ARTISTIC_GYMNASTICS: ['GYMNASTIC'],
  POWERLIFTING: ['BODY_BUILDING'],
};

export function parseJsonStringArray(str: string | null | undefined): string[] {
  if (!str) return [];
  try {
    const a = JSON.parse(str);
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Visibility columns shared by event_ogp_articles / event_ogp_groups. */
export type EventVisibilityRow = {
  userId: string;
  expiresAt: Date | null;
  visibilityUserTypes: string | null;
  visibilityCountries: string | null;
  visibilityLanguages: string | null;
  visibilitySports: string | null;
};

export type EventViewer = {
  userId: string;
  userType: string;
  country: string | null;
  isAdmin: boolean;
  /** Viewer main sports (SportType values). */
  sports: Set<string>;
  /** 2-letter language code. */
  language: string;
};

/** Load the viewer's main sports + language (for visibility and "Events of my sports"). */
export async function loadEventViewer(
  auth: { userId: string; userType: string; country: string | null; isAdmin: boolean },
  acceptLanguage: string | null,
): Promise<EventViewer> {
  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: {
      mainSports: { select: { sport: true } },
      settings: { select: { language: true } },
    },
  });
  return {
    ...auth,
    sports: new Set((user?.mainSports ?? []).map((s) => String(s.sport))),
    language: (user?.settings?.language ?? acceptLanguage ?? 'en').slice(0, 2).toLowerCase(),
  };
}

/** Same rules as OGP News for normal users: Users Type AND Country AND (Language OR Users Sports).
 *  Admins and the creator skip them, but nobody sees an expired event outside the Events Archive. */
export function isEventVisibleTo(row: EventVisibilityRow, viewer: EventViewer): boolean {
  if (row.expiresAt && row.expiresAt < new Date()) return false;
  if (viewer.isAdmin || row.userId === viewer.userId) return true;
  const types = parseJsonStringArray(row.visibilityUserTypes);
  const countries = parseJsonStringArray(row.visibilityCountries);
  const languages = parseJsonStringArray(row.visibilityLanguages);
  const sports = parseJsonStringArray(row.visibilitySports);
  if (types.length > 0 && !types.includes(viewer.userType)) return false;
  if (countries.length > 0 && !countries.includes(viewer.country ?? '')) return false;
  // Language OR Users Sports (Users Type and Country above are AND).
  if (!matchesLanguageOrSport(languages, sports, viewer.language, viewer.sports)) return false;
  return true;
}

/** Global events are shown by country: the viewer's own one, or events without a country (all countries).
 *  Viewers without a country in their profile see every event. */
export function isEventForViewerCountry(
  row: { userId: string; country: string | null },
  viewer: EventViewer,
): boolean {
  const eventCountry = row.country?.trim().toLowerCase();
  const viewerCountry = viewer.country?.trim().toLowerCase();
  if (!eventCountry || !viewerCountry) return true;
  return eventCountry === viewerCountry || viewer.isAdmin || row.userId === viewer.userId;
}

/** True when the event sport is one of the viewer's main sports (with close equivalents). */
export function isViewerSport(eventSport: string | null | undefined, viewer: EventViewer): boolean {
  if (!eventSport) return false;
  if (viewer.sports.has(eventSport)) return true;
  return (SPORT_ALIASES[eventSport] ?? []).some((s) => viewer.sports.has(s));
}
