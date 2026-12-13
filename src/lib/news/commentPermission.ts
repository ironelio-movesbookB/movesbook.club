import { prisma } from '@/lib/prisma';
import { readPcuSettingsForScope } from '@/lib/admin/userPcuSettings';
import { mergeClubScoped, safeJsonParse } from '@/lib/club/memberProfileDefaults';
import type { ClubMemberScopedData } from '@/lib/club/memberProfileTypes';

export const NEWS_COMMENTS_BLOCKED_BY_PCU =
  'You are not enabled to post comments. Please contact Movesbook staff.';

export function newsCommentsBlockedByClubError(clubName: string): string {
  return `You are not enabled to post comments by ${clubName}. Please contact your club admin.`;
}

/**
 * PCU "Enable user to add comments" (Movesbook staff). Unset = allowed: the switch only
 * blocks once someone explicitly unticks it. The legacy `enableUserComments` flag was
 * saved as false by default on every PCU save, so it is deliberately not read here.
 */
export function isPcuCommentsAllowed(adminSettingsRaw: string | null | undefined): boolean {
  const pcu = readPcuSettingsForScope(adminSettingsRaw, null);
  return pcu?.publishing?.allowComments !== false;
}

/** Club / team memberships keep the member profile (Section News) in separate tables. */
const MEMBERSHIP_QUERIES = [
  `SELECT c.name AS entityName, p.profileJson
     FROM club_members_new cm
     INNER JOIN clubs_new c
       ON c.id COLLATE utf8mb4_unicode_ci = cm.clubId COLLATE utf8mb4_unicode_ci
     LEFT JOIN club_member_profiles p
       ON p.clubMemberId COLLATE utf8mb4_unicode_ci = cm.id COLLATE utf8mb4_unicode_ci
     WHERE cm.memberId COLLATE utf8mb4_unicode_ci = ?`,
  `SELECT t.name AS entityName, p.profileJson
     FROM team_members_new tm
     INNER JOIN teams_new t
       ON t.id COLLATE utf8mb4_unicode_ci = tm.teamId COLLATE utf8mb4_unicode_ci
     LEFT JOIN team_member_profiles p
       ON p.teamMemberId COLLATE utf8mb4_unicode_ci = tm.id COLLATE utf8mb4_unicode_ci
     WHERE tm.athleteId COLLATE utf8mb4_unicode_ci = ?`,
];

export type NewsCommentPermission =
  | { allowed: true }
  | { allowed: false; error: string };

/**
 * A user may post news comments only when BOTH switches are on:
 * 1) PCU (Movesbook staff) "Enable user to add comments", and
 * 2) member profile → Section News "Enable the user to post comments to the articles"
 *    in EVERY club / team the user belongs to (non-members only need the PCU switch).
 */
export async function getNewsCommentPermission(userId: string): Promise<NewsCommentPermission> {
  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: { adminSettings: true },
  });
  if (!isPcuCommentsAllowed(settings?.adminSettings)) {
    return { allowed: false, error: NEWS_COMMENTS_BLOCKED_BY_PCU };
  }

  for (const sql of MEMBERSHIP_QUERIES) {
    let rows: { entityName: string | null; profileJson: string | null }[] = [];
    try {
      rows = await prisma.$queryRawUnsafe(sql, userId);
    } catch (error) {
      // team_member_profiles is created lazily; a missing table means no team settings.
      console.error('News comment permission: membership lookup failed', error);
      continue;
    }
    for (const row of rows) {
      const scoped = mergeClubScoped(
        row.profileJson
          ? (safeJsonParse(row.profileJson, {}) as Partial<ClubMemberScopedData>)
          : undefined,
      );
      if (scoped.otherDetails.newsCommentEnabled === false) {
        return { allowed: false, error: newsCommentsBlockedByClubError(row.entityName || 'your club') };
      }
    }
  }

  return { allowed: true };
}
