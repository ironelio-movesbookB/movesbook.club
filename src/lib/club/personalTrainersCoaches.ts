import { prisma } from '@/lib/prisma';
import { getUserVersionSettings, subscriptionUserTypeForUser } from '@/lib/admin/versionSettingsStore';
import { listClubCoaches, type CoachWorkspace } from '@/lib/club/clubCoachService';
import type { ClubAuthContext } from '@/lib/procedures/types';
import type { ShareLimit } from '@/lib/sharing/sharingTypes';

export type PersonalTrainerCoachRow = {
  id: string;
  name: string;
  roleLabel: string;
  source: 'coach' | 'personal-trainer';
  userId: string | null;
};

/** Same people shown under Staff → Personal Trainers & Coaches. */
export async function listPersonalTrainersAndCoaches(
  ws: CoachWorkspace,
): Promise<PersonalTrainerCoachRow[]> {
  const [coaches, staffRows] = await Promise.all([
    listClubCoaches(ws, 'active'),
    ws.kind === 'team'
      ? prisma.teamStaff.findMany({
          where: { teamId: ws.id, role: 'Personal trainer' },
          include: {
            user: {
              select: {
                id: true,
                username: true,
                name: true,
                firstName: true,
                surname: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        })
      : prisma.clubStaff.findMany({
          where: { clubId: ws.id, role: 'Personal trainer' },
          include: {
            user: {
              select: {
                id: true,
                username: true,
                name: true,
                firstName: true,
                surname: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        }),
  ]);

  const coachRows: PersonalTrainerCoachRow[] = coaches.map((c) => {
    const name = [c.firstName, c.surname].filter(Boolean).join(' ').trim() || c.email || 'Coach';
    return {
      id: `coach:${c.id}`,
      name,
      roleLabel: c.role?.trim() || 'Coach',
      source: 'coach',
      userId: c.userId || null,
    };
  });

  const trainerRows: PersonalTrainerCoachRow[] = staffRows.map((row) => {
    const name =
      [row.user.firstName, row.user.surname].filter(Boolean).join(' ').trim() ||
      row.user.name ||
      row.user.username;
    return {
      id: `staff:${row.id}`,
      name,
      roleLabel: 'Personal trainer',
      source: 'personal-trainer',
      userId: row.user.id,
    };
  });

  const byUser = new Map<string, PersonalTrainerCoachRow>();
  for (const row of [...coachRows, ...trainerRows]) {
    const key = row.userId || row.id;
    if (!byUser.has(key)) byUser.set(key, row);
  }
  return Array.from(byUser.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
}

export async function countPersonalTrainersAndCoaches(ws: CoachWorkspace): Promise<number> {
  return (await listPersonalTrainersAndCoaches(ws)).length;
}

/** Club/team PCU “Coaches” / coachSharing limit (−1 = unlimited). */
export async function getWorkspaceCoachSlotLimit(
  adminUserId: string,
  userType: string,
): Promise<number> {
  const pcu = await getUserVersionSettings(adminUserId);
  if (!pcu) return 0;
  const subType = subscriptionUserTypeForUser(userType);
  const s = pcu.data.settings;
  if (subType === 'athlete') return Number(s.coachesLimit) || 0;
  // Club / team / coach company: Coaches row on the subscription (coachSharing.limit).
  const limit = Number(s.coachSharing?.limit);
  return Number.isFinite(limit) ? limit : 0;
}

export function coachSlotsFromCount(limit: number, used: number): ShareLimit {
  return {
    limit,
    used,
    available: limit === -1 ? null : Math.max(0, limit - used),
  };
}

export async function getPersonalTrainersAndCoachesBundle(
  ctx: ClubAuthContext & { userType?: string },
  userType: string,
): Promise<{ items: PersonalTrainerCoachRow[]; slots: ShareLimit }> {
  const ws: CoachWorkspace =
    ctx.workspaceKind === 'team'
      ? { kind: 'team', id: ctx.club.id, name: ctx.club.name }
      : { kind: 'club', id: ctx.club.id, name: ctx.club.name };
  const items = await listPersonalTrainersAndCoaches(ws);
  const limit = await getWorkspaceCoachSlotLimit(ctx.userId, userType);
  return { items, slots: coachSlotsFromCount(limit, items.length) };
}

/** Throws if adding one more Personal Trainer / Coach would exceed the subscription. */
export async function assertCoachSlotAvailable(
  ws: CoachWorkspace,
  adminUserId: string,
  userType: string,
): Promise<void> {
  const limit = await getWorkspaceCoachSlotLimit(adminUserId, userType);
  if (limit === -1) return;
  const used = await countPersonalTrainersAndCoaches(ws);
  if (used >= limit) {
    throw new Error(
      limit <= 0
        ? 'Your subscription does not allow coaches / personal trainers.'
        : `Coach limit reached (${used}/${limit}). Upgrade your subscription or remove a coach first.`,
    );
  }
}
