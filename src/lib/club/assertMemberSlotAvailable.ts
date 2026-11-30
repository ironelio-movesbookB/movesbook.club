import { prisma } from '@/lib/prisma';
import {
  computeClubMemberCapacity,
  computeClubMemberCapacityFromClubWithPcu,
} from '@/lib/club/clubMemberCapacity';
import { ensureMembersAddedLifetime } from '@/lib/club/clubMembersAddedCounter';
import { getPcuMemberSlotsGranted } from '@/lib/admin/pcuMemberSlots';
import {
  getUserVersionSettings,
  saveUserVersionSettings,
} from '@/lib/admin/versionSettingsStore';
import { getMemberRegistrationInfoForUser } from '@/lib/registration/memberRegistrationInfoService';

/** Block member inserts when Archive residual slots are exhausted. */
export async function assertMemberSlotAvailable(params: {
  adminUserId: string;
  kind: 'club' | 'team' | 'coach';
  entityId: string;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const registrationInfo = await getMemberRegistrationInfoForUser(params.adminUserId).catch(
    () => null,
  );
  const subscriptionSettingId = registrationInfo?.subscriptionSettingId ?? null;

  if (params.kind === 'coach') {
    const groups = await prisma.coachingGroup.findMany({
      where: { coachId: params.adminUserId },
      select: { id: true },
    });
    const groupIds = groups.map((g) => g.id);
    const currentMembers =
      groupIds.length === 0
        ? 0
        : await prisma.coachingGroupMember.count({
            where: { coachingGroupId: { in: groupIds } },
          });
    const pcu = await getUserVersionSettings(params.adminUserId);
    const pcuSlots = await getPcuMemberSlotsGranted(params.adminUserId);
    const membersAdded =
      typeof pcu?.data.settings.membersAddedLifetime === 'number'
        ? Math.max(pcu.data.settings.membersAddedLifetime, currentMembers)
        : currentMembers;
    const capacity = computeClubMemberCapacity({
      currentMembers,
      membersAdded,
      membersPurchasedBase: 0,
      subscriptionSettingId,
      subscriptionPhase: 'first',
      subscriptionEndDate: null,
      usersAllowanceFirst: pcuSlots?.first ?? null,
      usersAllowanceRenewal: pcuSlots?.renewal ?? null,
      memberSlotsGranted: pcuSlots?.granted ?? null,
    });
    if (!capacity.canInsertMember) {
      return {
        ok: false,
        error: 'No residual slots left. Increase Total available slots before adding members.',
        status: 403,
      };
    }
    return { ok: true };
  }

  const select = { id: true, description: true, createdAt: true } as const;
  const row =
    params.kind === 'team'
      ? await prisma.team.findUnique({ where: { id: params.entityId }, select })
      : await prisma.club.findUnique({ where: { id: params.entityId }, select });
  if (!row) {
    return { ok: false, error: params.kind === 'team' ? 'Team not found' : 'Club not found', status: 404 };
  }

  const currentMembers =
    params.kind === 'team'
      ? await prisma.teamMember.count({ where: { teamId: params.entityId } })
      : await prisma.clubMember.count({ where: { clubId: params.entityId } });

  const membersAdded = await ensureMembersAddedLifetime(prisma, {
    kind: params.kind,
    id: params.entityId,
    currentMembers,
  });

  const capacity = await computeClubMemberCapacityFromClubWithPcu({
    description: row.description,
    createdAt: row.createdAt,
    currentMembers,
    membersAdded,
    subscriptionSettingId,
    adminUserId: params.adminUserId,
  });

  if (!capacity.canInsertMember) {
    return {
      ok: false,
      error: 'No residual slots left. Increase Total available slots before adding members.',
      status: 403,
    };
  }
  return { ok: true };
}

/** After a coach adds an athlete, bump PCU membersAddedLifetime. */
export async function incrementCoachMembersAddedLifetime(adminUserId: string): Promise<void> {
  const pcu = await getUserVersionSettings(adminUserId);
  if (!pcu) return;
  const groups = await prisma.coachingGroup.findMany({
    where: { coachId: adminUserId },
    select: { id: true },
  });
  const groupIds = groups.map((g) => g.id);
  const live =
    groupIds.length === 0
      ? 0
      : await prisma.coachingGroupMember.count({
          where: { coachingGroupId: { in: groupIds } },
        });
  const prev =
    typeof pcu.data.settings.membersAddedLifetime === 'number'
      ? pcu.data.settings.membersAddedLifetime
      : Math.max(0, live - 1);
  const next = Math.max(prev + 1, live);
  await saveUserVersionSettings(
    adminUserId,
    {
      ...pcu.data,
      settings: { ...pcu.data.settings, membersAddedLifetime: next },
    },
    null,
  );
}
