import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubAuthContext } from '@/lib/procedures';
import {
  computeClubMemberCapacity,
  computeClubMemberCapacityFromClubWithPcu,
} from '@/lib/club/clubMemberCapacity';
import { ensureMembersAddedLifetime } from '@/lib/club/clubMembersAddedCounter';
import { resolveRenameQuotaForEntity } from '@/lib/club/clubMemberRenameQuota.server';
import { getMemberRegistrationInfoForUser } from '@/lib/registration/memberRegistrationInfoService';
import { getPcuMemberSlotsGranted } from '@/lib/admin/pcuMemberSlots';
import { getUserVersionSettings } from '@/lib/admin/versionSettingsStore';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request, { allowCoach: true });
    if ('error' in auth) return auth.error;

    const registrationInfo = await getMemberRegistrationInfoForUser(auth.ctx.userId);
    const subscriptionSettingId = registrationInfo?.subscriptionSettingId ?? null;

    if (auth.ctx.workspaceKind === 'coach') {
      const groups = await prisma.coachingGroup.findMany({
        where: { coachId: auth.ctx.userId },
        select: { id: true },
      });
      const groupIds = groups.map((g) => g.id);
      const currentMembers =
        groupIds.length === 0
          ? 0
          : await prisma.coachingGroupMember.count({
              where: { coachingGroupId: { in: groupIds } },
            });
      const pcu = await getUserVersionSettings(auth.ctx.userId);
      const pcuSlots = await getPcuMemberSlotsGranted(auth.ctx.userId);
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

      return NextResponse.json({
        clubId: auth.ctx.club.id,
        workspaceKind: 'coach',
        subscriptionSettingId,
        capacity,
      });
    }

    const isTeam = auth.ctx.workspaceKind === 'team';
    const select = { id: true, description: true, createdAt: true } as const;
    const club = isTeam
      ? await prisma.team.findUnique({ where: { id: auth.ctx.club.id }, select })
      : await prisma.club.findUnique({ where: { id: auth.ctx.club.id }, select });

    if (!club) {
      return NextResponse.json({ error: isTeam ? 'Team not found' : 'Club not found' }, { status: 404 });
    }

    const currentMembers = isTeam
      ? await prisma.teamMember.count({ where: { teamId: auth.ctx.club.id } })
      : await prisma.clubMember.count({ where: { clubId: auth.ctx.club.id } });

    const membersAdded = await ensureMembersAddedLifetime(prisma, {
      kind: isTeam ? 'team' : 'club',
      id: auth.ctx.club.id,
      currentMembers,
    });

    // Persist A (rename quota) on first load: floor(10% × total available slots).
    await resolveRenameQuotaForEntity({
      description: club.description,
      createdAt: club.createdAt,
      viewerUserId: auth.ctx.userId,
      persistKind: isTeam ? 'team' : 'club',
      persistId: auth.ctx.club.id,
      db: prisma,
    });

    const refreshed = isTeam
      ? await prisma.team.findUnique({ where: { id: auth.ctx.club.id }, select })
      : await prisma.club.findUnique({ where: { id: auth.ctx.club.id }, select });

    const capacity = await computeClubMemberCapacityFromClubWithPcu({
      description: refreshed?.description ?? club.description,
      createdAt: refreshed?.createdAt ?? club.createdAt,
      currentMembers,
      membersAdded,
      subscriptionSettingId,
      adminUserId: auth.ctx.userId,
    });

    return NextResponse.json({
      clubId: club.id,
      workspaceKind: isTeam ? 'team' : 'club',
      subscriptionSettingId,
      capacity,
    });
  } catch (error) {
    console.error('GET /api/club/member-capacity:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
