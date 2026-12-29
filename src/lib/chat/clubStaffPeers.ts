import { prisma } from '@/lib/prisma';
import { clubBelongingWhere } from '@/lib/chat/clubBelonging';
import { listActiveCoachAccounts } from '@/lib/club/clubCoachService';
import { staffTypeLabel } from '@/lib/club/clubStaff.constants';

export type ClubStaffPeers = {
  /** Staff type shown in "List of the Staff" (Coadmin, Operator, Coach, ...) by user id. */
  typeLabelByUserId: Map<string, string>;
  /** Active coaches with no Movesbook account: listed for the owner, but nobody to chat with. */
  coachesWithoutAccount: { id: string; name: string; email: string }[];
  /** The viewer owns every club in scope, so may also see staff who cannot chat yet. */
  isOwner: boolean;
};

/**
 * Same people as Archive of Users -> Staff -> "List of the Staff": club staff plus active coaches,
 * for the clubs `myId` belongs to (or only `clubId`). Excludes `myId`. Server-only.
 */
export async function loadClubStaffPeers(
  myId: string,
  clubId?: string | null,
): Promise<ClubStaffPeers> {
  const clubs = await prisma.club.findMany({
    where: { ...clubBelongingWhere(myId), ...(clubId ? { id: clubId } : {}) },
    select: { id: true, adminId: true },
  });
  const clubIds = clubs.map((c) => c.id);
  const typeLabelByUserId = new Map<string, string>();
  if (clubIds.length === 0) {
    return { typeLabelByUserId, coachesWithoutAccount: [], isOwner: false };
  }

  const [staff, coaches] = await Promise.all([
    prisma.clubStaff.findMany({
      where: { clubId: { in: clubIds }, userId: { not: myId } },
      select: { userId: true, staffType: true },
    }),
    listActiveCoachAccounts(clubIds),
  ]);

  for (const s of staff) typeLabelByUserId.set(s.userId, staffTypeLabel(s.staffType));
  const coachesWithoutAccount: ClubStaffPeers['coachesWithoutAccount'] = [];
  for (const c of coaches) {
    if (!c.user_id) {
      coachesWithoutAccount.push({
        id: `coach:${c.id}`,
        name: `${c.first_name} ${c.surname}`.trim() || c.email || 'Coach',
        email: c.email ?? '',
      });
    } else if (c.user_id !== myId && !typeLabelByUserId.has(c.user_id)) {
      typeLabelByUserId.set(c.user_id, 'Coach');
    }
  }

  return {
    typeLabelByUserId,
    coachesWithoutAccount,
    isOwner: clubs.every((c) => c.adminId === myId),
  };
}
