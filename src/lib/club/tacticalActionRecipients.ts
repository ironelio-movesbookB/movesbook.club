import { prisma } from '@/lib/prisma';
import { ClubCoachError, getClubCoach, type CoachWorkspace } from './clubCoachService';
import { listStaffGroupIds } from './clubStaffAdminService';
import { getClubMemberGroup, listClubMemberGroups } from './memberLists';
import { TacticalActionError } from './tacticalActions';
import { tacticalShareLanguage, type TacticalShareDetails, type TacticalShareRecipient } from './tacticalActionShareMessage';

function archiveContext(workspace: CoachWorkspace) {
  return { workspaceKind: workspace.kind, club: workspace, userId: '' };
}

export async function getTacticalShareDetails(
  action: { coachId: string; coachName: string },
  workspace: CoachWorkspace,
  assignedCoach: boolean,
): Promise<TacticalShareDetails> {
  const [coach, archiveGroups] = await Promise.all([
    getClubCoach(workspace, action.coachId).catch((error: unknown) => {
      if (error instanceof ClubCoachError && error.status === 404) return null;
      throw error;
    }),
    listClubMemberGroups(archiveContext(workspace)),
  ]);
  const accountSelect = { settings: { select: { language: true } } } as const;
  const staffSelect = { id: true, user: { select: accountSelect } } as const;
  const staffFilter = coach?.userId ? { userId: coach.userId } : coach?.email ? { user: { email: coach.email } } : null;
  const staff = staffFilter
    ? workspace.kind === 'team'
      ? await prisma.teamStaff.findFirst({ where: { teamId: workspace.id, ...staffFilter }, select: staffSelect })
      : await prisma.clubStaff.findFirst({ where: { clubId: workspace.id, ...staffFilter }, select: staffSelect })
    : null;
  const [staffGroups, account] = await Promise.all([
    staff ? listStaffGroupIds(workspace, staff.id) : Promise.resolve([]),
    !staff && coach?.userId
      ? prisma.user.findUnique({ where: { id: coach.userId }, select: accountSelect })
      : Promise.resolve(null),
  ]);
  const assignedGroups = [...staffGroups, coach?.groupId, ...(coach?.clubRoles ?? []).map(({ groupId }) => groupId)];
  const groups = assignedCoach ? archiveGroups.filter(({ id }) => assignedGroups.includes(id)) : archiveGroups;
  const defaultGroupId = assignedGroups.find((id) => groups.some((group) => group.id === id)) ?? '';
  return {
    coachName: [coach?.firstName, coach?.surname].filter(Boolean).join(' ') || action.coachName,
    language: tacticalShareLanguage((staff?.user ?? account)?.settings?.language),
    groups: groups.map(({ id, name, memberCount }) => ({ id, name, memberCount })),
    defaultGroupId,
  };
}

function memberPhone(profile: string | null | undefined) {
  try {
    const { address } = JSON.parse(profile ?? '{}') ?? {};
    const phone = address?.mobile1 || address?.phone;
    return typeof phone === 'string' ? phone.trim() : '';
  } catch {
    return '';
  }
}

export async function listTacticalShareRecipients(
  workspace: CoachWorkspace,
  share: TacticalShareDetails,
  groupId: string,
  selectedIds?: string[],
): Promise<TacticalShareRecipient[]> {
  if (!share.groups.some(({ id }) => id === groupId)) {
    throw new TacticalActionError('Archive group not found.', 404);
  }
  const group = await getClubMemberGroup(archiveContext(workspace), groupId);
  if (!group) throw new TacticalActionError('Archive group not found.', 404);

  const members = new Set(group.memberIds);
  if (selectedIds?.some((id) => !members.has(id))) {
    throw new TacticalActionError('A selected athlete is no longer in this group.', 400);
  }
  const ids = selectedIds ?? [...members];
  if (ids.length === 0) return [];

  const membership = workspace.kind === 'team'
    ? { teamMemberships: { some: { teamId: workspace.id } } }
    : { clubMemberships: { some: { clubId: workspace.id } } };
  const users = await prisma.user.findMany({
    where: { id: { in: ids }, ...membership },
    select: {
      id: true, firstName: true, surname: true, name: true, email: true,
      profileExtras: { select: { ownerJson: true, disallowClubAdmins: true } },
    },
    orderBy: [{ surname: 'asc' }, { firstName: 'asc' }, { name: 'asc' }],
  });
  if (selectedIds && users.length !== ids.length) {
    throw new TacticalActionError('A selected athlete is no longer in this workspace.', 400);
  }
  return users.map((user) => ({
    id: user.id,
    name: [user.firstName, user.surname].filter(Boolean).join(' ') || user.name,
    firstName: user.firstName?.trim() || user.name.trim().split(/\s+/)[0] || '',
    email: user.email.trim(),
    phone: user.profileExtras?.disallowClubAdmins ? '' : memberPhone(user.profileExtras?.ownerJson),
  }));
}
