import { prisma } from '@/lib/prisma';
import { normalizeMemberArchiveStatus } from '@/lib/club/memberArchiveStatus';

/** Movesbook users without a Telegram ID shown at once; the rest are found by searching. */
export const MAX_INVITABLE_USERS_LISTED = 50;

function activeMemberIds(members: { memberId: string; role: string | null }[]): Set<string> {
  return new Set(
    members.filter((m) => normalizeMemberArchiveStatus(m.role) === 'member').map((m) => m.memberId),
  );
}

/** Same people as Archive of Users -> Members. Callers check who may see them. Server-only. */
export async function loadClubMemberIds(clubId: string): Promise<Set<string>> {
  return activeMemberIds(
    await prisma.clubMember.findMany({
      where: { clubId },
      select: { memberId: true, role: true },
    }),
  );
}

/**
 * Same people as Archive of Users -> Members (not pending, not-member or archived) when `ownerId`
 * owns the club; null when they do not. Server-only.
 */
export async function loadOwnedClubMemberIds(
  ownerId: string,
  clubId: string,
): Promise<Set<string> | null> {
  const club = await prisma.club.findFirst({
    where: { id: clubId, adminId: ownerId },
    select: { members: { select: { memberId: true, role: true } } },
  });
  return club ? activeMemberIds(club.members) : null;
}
