import { prisma } from '@/lib/prisma';
import type { CoachWorkspace } from '@/lib/club/clubCoachService';
import {
  getStaffDetails,
  saveStaffDetailsRaw,
} from '@/lib/club/clubStaffAdminService';
import type { StaffDetails } from '@/lib/club/clubStaffAdmin.constants';
import {
  normalizeMemberArchiveStatus,
  roleValueForMemberArchiveStatus,
  type MemberArchiveStatus,
} from '@/lib/club/memberArchiveStatus';
import { syncProfileAthleteStatusFromArchive } from '@/lib/club/memberProfileService';

/**
 * Staff Company role “SET AS NOT MEMBER” (`StaffDetails.isMember`) ↔ Archive of Users → Not members.
 * When ON: upsert ClubMember/TeamMember with role `not_member`.
 * When OFF: remove that not_member membership row (leave other archive statuses alone).
 */
export async function syncStaffNotMemberArchive(
  ws: CoachWorkspace,
  userId: string,
  details: StaffDetails,
): Promise<void> {
  const uid = String(userId ?? '').trim();
  if (!uid) return;

  if (ws.kind === 'team') {
    const existing = await prisma.teamMember.findFirst({
      where: { teamId: ws.id, athleteId: uid },
      select: { id: true, role: true },
    });
    if (details.isMember) {
      if (existing) {
        if (normalizeMemberArchiveStatus(existing.role) !== 'not_member') {
          await prisma.teamMember.update({
            where: { id: existing.id },
            data: { role: roleValueForMemberArchiveStatus('not_member') },
          });
          await syncProfileAthleteStatusFromArchive({
            workspaceKind: 'team',
            membershipRowId: existing.id,
            membershipStatus: 'not_member',
          });
        }
      } else {
        const created = await prisma.teamMember.create({
          data: {
            teamId: ws.id,
            athleteId: uid,
            role: roleValueForMemberArchiveStatus('not_member'),
          },
        });
        await syncProfileAthleteStatusFromArchive({
          workspaceKind: 'team',
          membershipRowId: created.id,
          membershipStatus: 'not_member',
        });
      }
      return;
    }
    if (existing && normalizeMemberArchiveStatus(existing.role) === 'not_member') {
      await prisma.teamMember.delete({ where: { id: existing.id } });
    }
    return;
  }

  const existing = await prisma.clubMember.findFirst({
    where: { clubId: ws.id, memberId: uid },
    select: { id: true, role: true },
  });
  if (details.isMember) {
    if (existing) {
      if (normalizeMemberArchiveStatus(existing.role) !== 'not_member') {
        await prisma.clubMember.update({
          where: { id: existing.id },
          data: { role: roleValueForMemberArchiveStatus('not_member') },
        });
        await syncProfileAthleteStatusFromArchive({
          workspaceKind: 'club',
          membershipRowId: existing.id,
          membershipStatus: 'not_member',
        });
      }
    } else {
      const created = await prisma.clubMember.create({
        data: {
          clubId: ws.id,
          memberId: uid,
          role: roleValueForMemberArchiveStatus('not_member'),
          membershipType: 'Staff',
        },
      });
      await syncProfileAthleteStatusFromArchive({
        workspaceKind: 'club',
        membershipRowId: created.id,
        membershipStatus: 'not_member',
      });
    }
    return;
  }
  if (existing && normalizeMemberArchiveStatus(existing.role) === 'not_member') {
    await prisma.clubMember.delete({ where: { id: existing.id } });
  }
}

/**
 * Archive of Users → staff Company role flag.
 * `membershipStatus === 'not_member'` turns SET AS NOT MEMBER ON; anything else (or removed) turns it OFF.
 */
export async function syncStaffDetailsFromArchiveStatus(
  ws: CoachWorkspace,
  userId: string,
  membershipStatus: MemberArchiveStatus | null,
): Promise<void> {
  const uid = String(userId ?? '').trim();
  if (!uid) return;

  const staff =
    ws.kind === 'team'
      ? await prisma.teamStaff.findFirst({
          where: { teamId: ws.id, userId: uid },
          select: { id: true },
        })
      : await prisma.clubStaff.findFirst({
          where: { clubId: ws.id, userId: uid },
          select: { id: true },
        });
  if (!staff) return;

  const wantNotMember = membershipStatus === 'not_member';
  const details = await getStaffDetails(ws, staff.id);
  if (details.isMember === wantNotMember) return;

  const next: StaffDetails = {
    ...details,
    isMember: wantNotMember,
    ...(wantNotMember ? {} : { memberNumber: '' }),
  };
  await saveStaffDetailsRaw(ws, staff.id, next);
}
