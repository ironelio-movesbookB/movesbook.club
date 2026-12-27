import { SportType, UserType } from '@prisma/client';
import { ensureStaffPrismaModels, prisma } from '@/lib/prisma';
import { hashPassword, verifyPassword } from '@/lib/auth';
import { ensureUserSettingsColumns } from '@/lib/userSettingsDb';
import { normalizeTelegramAccount, isValidSportType } from '@/lib/profileSports';
import { assertTelegramAccountAvailable } from '@/lib/telegramAccountUnique';
import {
  mergeProfilePanelIntoAdminSettings,
  readAdminReferences,
} from '@/lib/admin/userProfilePanelSettings';
import {
  mergeClubAdminInfoIntoSocialSettings,
  parseClubAdminInfo,
  readClubAdminInfoFromSocialSettings,
  type ClubAdminInfo,
} from '@/lib/club/clubAdminInfo';
import {
  CLUB_STAFF_DB_USER_TYPES,
  CLUB_STAFF_USER_LEVELS,
  MAX_STAFF_EMPLOYMENT_AREAS,
  encodeEmploymentAreas,
  isClubStaffType,
  isClubStaffUserLevel,
  operativeLevelForStaffType,
  parseEmploymentAreas,
  staffTypeLabel,
  userTypeForClubStaffType,
  type ClubOwnedWorkspace,
  type ClubStaffListItem,
  type ClubStaffProfile,
  type ClubStaffType,
  type ClubStaffUserLevel,
} from '@/lib/club/clubStaff.constants';
import type { ClubAuthContext } from '@/lib/procedures/types';
import type { CoachWorkspace } from '@/lib/club/clubCoachService';
import {
  assertStaffDetailsSavable,
  deleteStaffAdminData,
  getStaffDetails,
  listStaffDetails,
  listStaffIdsWithGroups,
  listStaffRemunerationCounts,
  parseStaffDetails,
  saveStaffDetails,
  staffWorkspace,
} from '@/lib/club/clubStaffAdminService';
import { EMPTY_STAFF_DETAILS, type StaffDetails } from '@/lib/club/clubStaffAdmin.constants';
import { syncStaffNotMemberArchive } from '@/lib/club/clubStaffNotMemberSync';

export type { ClubStaffListItem, ClubStaffProfile };

export type ClubStaffArchivePayload = {
  /** One row per person (List of the Staff). */
  items: ClubStaffListItem[];
  /** One row per club/team membership (specialized tabs). */
  memberships: ClubStaffListItem[];
  ownedWorkspaces: ClubOwnedWorkspace[];
};

/** Staff user rows that may be deleted with a club_staff membership. */
const DELETABLE_STAFF_USER_TYPES = [
  UserType.CLUB_TRAINER,
  ...CLUB_STAFF_DB_USER_TYPES,
] as UserType[];

export type ClubStaffWriteInput = {
  name: string;
  firstName?: string | null;
  surname?: string | null;
  username?: string;
  email?: string;
  password?: string;
  country?: string | null;
  gender?: string | null;
  birthdate?: string | null;
  preferredLanguage?: string;
  telegramAccount?: string | null;
  youtubeChannelUrl?: string | null;
  mainSports?: string[];
  staffType: string;
  /** Single area, JSON array string, or string[] (max 4). */
  role: string | string[];
  userLevels?: string[];
  referencesHtml?: string;
  referencesLevel?: string;
  image?: string | null;
  adminInfo?: unknown;
  details?: unknown;
};

/** Staff administration data belongs to clubs and teams; the coach workspace keeps the plain staff account. */
function detailsWorkspace(ctx: ClubAuthContext): CoachWorkspace | null {
  return ctx.workspaceKind === 'club' || ctx.workspaceKind === 'team' ? staffWorkspace(ctx) : null;
}

async function getStaffDetailsFor(ctx: ClubAuthContext, staffId: string): Promise<StaffDetails> {
  const ws = detailsWorkspace(ctx);
  return ws ? getStaffDetails(ws, staffId) : { ...EMPTY_STAFF_DETAILS };
}

/**
 * Resolve a staff membership by id across any club/team owned by this admin
 * (not only the currently selected sidebar club). Prevents “Staff member not found”
 * when opening/saving a multi-club staff profile.
 */
async function findOwnedStaffMembership(ctx: ClubAuthContext, staffId: string) {
  const id = String(staffId ?? '').trim();
  if (!id) return null;

  if (ctx.workspaceKind === 'team') {
    const row = await prisma.teamStaff.findFirst({
      where: { id, team: { adminId: ctx.userId } },
      include: {
        user: { select: userSelect },
        team: { select: { id: true, name: true } },
      },
    });
    if (!row) return null;
    return {
      kind: 'team' as const,
      row,
      workspace: {
        kind: 'team' as const,
        id: row.teamId,
        name: row.team.name,
      } satisfies CoachWorkspace,
    };
  }

  const row = await prisma.clubStaff.findFirst({
    where: { id, club: { adminId: ctx.userId } },
    include: {
      user: { select: userSelect },
      club: { select: { id: true, name: true } },
    },
  });
  if (!row) return null;
  return {
    kind: 'club' as const,
    row,
    workspace: {
      kind: 'club' as const,
      id: row.clubId,
      name: row.club.name,
    } satisfies CoachWorkspace,
  };
}

function assertPersonalData(firstName: string, surname: string, birthdate: unknown) {
  if (!surname) throw new Error('Surname is required.');
  if (!firstName) throw new Error('Name is required.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(birthdate ?? '').trim())) throw new Error('Date of birth is required.');
}

function formatDisplayName(user: {
  firstName: string | null;
  surname: string | null;
  name: string;
  username: string;
}): string {
  return [user.firstName, user.surname].filter(Boolean).join(' ').trim() || user.name || user.username;
}

function parseUserLevels(raw: string | null | undefined): ClubStaffUserLevel[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is ClubStaffUserLevel => typeof value === 'string' && isClubStaffUserLevel(value));
  } catch {
    return [];
  }
}

function normalizeUserLevels(values: unknown): ClubStaffUserLevel[] {
  if (!Array.isArray(values)) return [];
  const allowed = new Set(CLUB_STAFF_USER_LEVELS.map((item) => item.value));
  const unique: ClubStaffUserLevel[] = [];
  for (const value of values) {
    const key = String(value ?? '').trim();
    if (!allowed.has(key as ClubStaffUserLevel)) continue;
    if (!unique.includes(key as ClubStaffUserLevel)) unique.push(key as ClubStaffUserLevel);
  }
  return unique;
}

function normalizeStaffType(value: unknown): ClubStaffType {
  const raw = String(value ?? '').trim().toLowerCase();
  if (isClubStaffType(raw)) return raw;
  throw new Error('Select a type of staff.');
}

/** Accepts a string[], JSON string, or legacy single area. Returns encoded JSON for DB. */
function normalizeRoleField(value: unknown): string {
  let areas: string[] = [];
  if (Array.isArray(value)) {
    areas = value.map((v) => String(v ?? '').trim());
  } else if (typeof value === 'string') {
    const parsed = parseEmploymentAreas(value);
    areas = parsed.length > 0 ? parsed : value.trim() ? [value.trim()] : [];
  }
  const encoded = encodeEmploymentAreas(areas);
  const parsed = parseEmploymentAreas(encoded);
  if (parsed.length === 0) throw new Error('Select at least one employment area.');
  if (parsed.length > MAX_STAFF_EMPLOYMENT_AREAS) {
    throw new Error(`Select at most ${MAX_STAFF_EMPLOYMENT_AREAS} employment areas.`);
  }
  return encoded;
}

function normalizeSports(values: unknown): SportType[] {
  if (!Array.isArray(values)) return [];
  const sports: SportType[] = [];
  for (const value of values) {
    const key = String(value ?? '').trim();
    if (isValidSportType(key) && !sports.includes(key)) sports.push(key);
  }
  return sports;
}

const userSelect = {
  id: true,
  username: true,
  email: true,
  name: true,
  firstName: true,
  surname: true,
  image: true,
  country: true,
  gender: true,
  birthdate: true,
  telegramAccount: true,
  youtubeChannelUrl: true,
  createdAt: true,
  settings: { select: { language: true, adminSettings: true, socialSettings: true } },
  mainSports: { select: { sport: true, order: true }, orderBy: { order: 'asc' as const } },
};

function toListItem(row: {
  id: string;
  staffType: string;
  role: string;
  userLevels: string;
  user: {
    id: string;
    username: string;
    email: string;
    name: string;
    firstName: string | null;
    surname: string | null;
    image: string | null;
  };
}, details: StaffDetails = EMPTY_STAFF_DETAILS): ClubStaffListItem {
  const staffType = isClubStaffType(row.staffType) ? row.staffType : 'operator';
  return {
    id: row.id,
    userId: row.user.id,
    username: row.user.username,
    email: row.user.email,
    name: formatDisplayName(row.user),
    image: row.user.image,
    staffType,
    staffTypeLabel: staffTypeLabel(staffType),
    role: row.role,
    operativeLevel: operativeLevelForStaffType(staffType),
    userLevels: parseUserLevels(row.userLevels),
    isClubAdmin: false,
    companyRole: details.companyRole,
    boardMember: details.boardMember,
    putInStaffList: details.putInStaffList,
    volunteer: details.volunteer,
    memberNumber: details.memberNumber,
  };
}

function parseSocialSettingsJson(raw: string | null | undefined): Record<string, unknown> {
  if (!raw?.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function socialSettingsForAdminInfo(
  existingJson: string | null | undefined,
  rawAdminInfo: unknown,
): string {
  const existing = parseSocialSettingsJson(existingJson);
  const adminInfo = parseClubAdminInfo(rawAdminInfo);
  return JSON.stringify(mergeClubAdminInfoIntoSocialSettings(existing, adminInfo));
}

function youtubeUrlFromAdminInfo(adminInfo: ClubAdminInfo, fallback?: string | null): string | null {
  const fromInfo = adminInfo.youtube.url.trim();
  if (fromInfo) return fromInfo;
  const fromFallback = String(fallback ?? '').trim();
  return fromFallback || null;
}

function toProfile(item: ClubStaffListItem, details: StaffDetails, user: {
  firstName: string | null;
  surname: string | null;
  country: string | null;
  gender: string | null;
  birthdate: Date | null;
  telegramAccount: string | null;
  youtubeChannelUrl: string | null;
  createdAt: Date;
  settings: { language: string; adminSettings: string; socialSettings?: string | null } | null;
  mainSports: { sport: string }[];
}): ClubStaffProfile {
  const refs = readAdminReferences(user.settings?.adminSettings);
  const adminInfo = readClubAdminInfoFromSocialSettings(
    parseSocialSettingsJson(user.settings?.socialSettings),
  );
  return {
    ...item,
    firstName: user.firstName,
    surname: user.surname,
    country: user.country,
    gender: user.gender,
    birthdate: user.birthdate ? user.birthdate.toISOString().slice(0, 10) : null,
    telegramAccount: user.telegramAccount,
    youtubeChannelUrl: user.youtubeChannelUrl,
    preferredLanguage: user.settings?.language || 'en',
    mainSports: user.mainSports.map((s) => s.sport),
    referencesHtml: refs.referencesHtml,
    referencesLevel: refs.referencesLevel,
    createdAt: user.createdAt.toISOString(),
    adminInfo,
    details,
  };
}

/**
 * Staff archive payload:
 * - `items`: one row per person (List of the Staff — no Club\\Team column)
 * - `memberships`: one row per club/team staff membership (specialized tabs)
 */
export async function listClubStaffArchive(ctx: ClubAuthContext): Promise<ClubStaffArchivePayload> {
  await ensureStaffPrismaModels();
  const isTeam = ctx.workspaceKind === 'team';
  const currentWorkspaceId = ctx.club.id;
  const wsKind = (isTeam ? 'team' : 'club') as 'club' | 'team';

  const owned: ClubOwnedWorkspace[] = isTeam
    ? (
        await prisma.team.findMany({
          where: { adminId: ctx.userId },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        })
      ).map((t) => ({ id: t.id, name: t.name, kind: 'team' as const, location: '' }))
    : (
        await prisma.club.findMany({
          where: { adminId: ctx.userId },
          select: { id: true, name: true, location: true },
          orderBy: { name: 'asc' },
        })
      ).map((c) => ({
        id: c.id,
        name: c.name,
        kind: 'club' as const,
        location: String(c.location ?? '').trim(),
      }));

  if (owned.length === 0) {
    owned.push({
      id: ctx.club.id,
      name: ctx.club.name,
      kind: wsKind,
      location: '',
    });
  }

  const ownedIds = owned.map((w) => w.id);
  const nameById = new Map(owned.map((w) => [w.id, w.name]));
  const locationById = new Map(owned.map((w) => [w.id, w.location || '']));

  const staffRows = isTeam
    ? await prisma.teamStaff.findMany({
        where: { teamId: { in: ownedIds } },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              email: true,
              name: true,
              firstName: true,
              surname: true,
              image: true,
            },
          },
        },
      })
    : await prisma.clubStaff.findMany({
        where: { clubId: { in: ownedIds } },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              email: true,
              name: true,
              firstName: true,
              surname: true,
              image: true,
            },
          },
        },
      });

  const detailsByStaffId = new Map<string, StaffDetails>();
  const groupsByStaffId = new Map<string, string[]>();
  const remunCountByStaffId = new Map<string, number>();

  for (const ws of owned) {
    const coachWs: CoachWorkspace = { kind: ws.kind, id: ws.id, name: ws.name };
    const [detailsMap, groupsMap, remunMap] = await Promise.all([
      listStaffDetails(coachWs).catch(() => new Map<string, StaffDetails>()),
      listStaffIdsWithGroups(coachWs).catch(() => new Map<string, string[]>()),
      listStaffRemunerationCounts(coachWs).catch(() => new Map<string, number>()),
    ]);
    for (const [staffId, details] of detailsMap) {
      detailsByStaffId.set(staffId, details);
    }
    for (const [staffId, names] of groupsMap) {
      groupsByStaffId.set(staffId, names);
    }
    for (const [staffId, cnt] of remunMap) {
      remunCountByStaffId.set(staffId, cnt);
    }
  }

  const memberships: ClubStaffListItem[] = staffRows.map((row) => {
    const workspaceId = isTeam
      ? (row as { teamId: string }).teamId
      : (row as { clubId: string }).clubId;
    const details = detailsByStaffId.get(row.id) ?? { ...EMPTY_STAFF_DETAILS };
    const areas = parseEmploymentAreas(row.role);
    const base = toListItem(row, details);
    return {
      ...base,
      role: row.role,
      employmentAreas: areas,
      workspaceId,
      workspaceName: nameById.get(workspaceId) || workspaceId,
      workspaceKind: wsKind,
      workspaceLocation: locationById.get(workspaceId) || '',
      locality: details.city || '',
      workspaces: [
        {
          staffId: row.id,
          workspaceId,
          workspaceName: nameById.get(workspaceId) || workspaceId,
          workspaceKind: wsKind,
        },
      ],
      groupNames: groupsByStaffId.get(row.id) ?? [],
      hireDate: details.hireDate || '',
      contractExpiry: details.contractExpiry || '',
      remunerationCount: remunCountByStaffId.get(row.id) ?? 0,
    };
  });

  memberships.sort((a, b) => {
    const byName = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    if (byName !== 0) return byName;
    return (a.workspaceName || '').localeCompare(b.workspaceName || '', undefined, {
      sensitivity: 'base',
    });
  });

  type Agg = {
    preferred: ClubStaffListItem;
    workspaces: NonNullable<ClubStaffListItem['workspaces']>;
    areas: string[];
    boardMember: boolean;
    putInStaffList: boolean;
    volunteer: boolean;
    companyRole: string;
    memberNumber: string;
  };

  const byUser = new Map<string, Agg>();
  for (const row of memberships) {
    const areas = row.employmentAreas ?? parseEmploymentAreas(row.role);
    const wsRef = {
      staffId: row.id,
      workspaceId: row.workspaceId || '',
      workspaceName: row.workspaceName || '',
      workspaceKind: (row.workspaceKind || wsKind) as 'club' | 'team',
    };
    const existing = byUser.get(row.userId);
    if (!existing) {
      byUser.set(row.userId, {
        preferred: row,
        workspaces: [wsRef],
        areas: [...areas],
        boardMember: row.boardMember,
        putInStaffList: row.putInStaffList,
        volunteer: row.volunteer,
        companyRole: row.companyRole,
        memberNumber: row.memberNumber,
      });
      continue;
    }
    if (!existing.workspaces.some((w) => w.workspaceId === wsRef.workspaceId)) {
      existing.workspaces.push(wsRef);
    }
    for (const a of areas) {
      if (!existing.areas.includes(a) && existing.areas.length < MAX_STAFF_EMPLOYMENT_AREAS) {
        existing.areas.push(a);
      }
    }
    if (row.workspaceId === currentWorkspaceId) {
      existing.preferred = row;
      existing.boardMember = row.boardMember;
      existing.putInStaffList = row.putInStaffList;
      existing.volunteer = row.volunteer;
      existing.companyRole = row.companyRole;
      existing.memberNumber = row.memberNumber;
    }
  }

  const items: ClubStaffListItem[] = [...byUser.values()].map((agg) => ({
    ...agg.preferred,
    role: encodeEmploymentAreas(agg.areas),
    employmentAreas: agg.areas.slice(0, MAX_STAFF_EMPLOYMENT_AREAS),
    workspaces: agg.workspaces.sort((a, b) =>
      a.workspaceName.localeCompare(b.workspaceName, undefined, { sensitivity: 'base' }),
    ),
    boardMember: agg.boardMember,
    putInStaffList: agg.putInStaffList,
    volunteer: agg.volunteer,
    companyRole: agg.companyRole,
    memberNumber: agg.memberNumber,
    // Clear membership-only fields on person rows
    workspaceId: undefined,
    workspaceName: undefined,
    workspaceKind: undefined,
    workspaceLocation: undefined,
    locality: undefined,
    groupNames: undefined,
    hireDate: undefined,
    contractExpiry: undefined,
    remunerationCount: undefined,
  }));

  items.sort((a, b) => a.username.localeCompare(b.username, undefined, { sensitivity: 'base' }));

  const adminUser = await prisma.user.findUnique({
    where: { id: ctx.userId },
    select: {
      id: true,
      username: true,
      email: true,
      name: true,
      firstName: true,
      surname: true,
      image: true,
    },
  });

  if (adminUser) {
    items.unshift({
      id: `admin:${adminUser.id}`,
      userId: adminUser.id,
      username: adminUser.username,
      email: adminUser.email,
      name: formatDisplayName(adminUser),
      image: adminUser.image,
      staffType: isTeam ? 'team_admin' : 'club_admin',
      staffTypeLabel: isTeam ? 'Team Admin' : 'Club Admin',
      role: encodeEmploymentAreas(['Director']),
      employmentAreas: ['Director'],
      workspaces: owned.map((w) => ({
        staffId: `admin:${adminUser.id}`,
        workspaceId: w.id,
        workspaceName: w.name,
        workspaceKind: w.kind,
      })),
      operativeLevel: 'Supervisor',
      userLevels: [],
      isClubAdmin: true,
      companyRole: '',
      boardMember: false,
      putInStaffList: false,
      volunteer: false,
      memberNumber: '',
    });
  }

  return { items, memberships, ownedWorkspaces: owned };
}

/** Backward-compatible person-level list. */
export async function listClubStaff(ctx: ClubAuthContext): Promise<ClubStaffListItem[]> {
  const archive = await listClubStaffArchive(ctx);
  return archive.items;
}

/** Employment areas are person-level: union across all owned club/team memberships. */
async function personEmploymentAreas(
  ctx: ClubAuthContext,
  userId: string,
): Promise<string[]> {
  const isTeam = ctx.workspaceKind === 'team';
  const owned = isTeam
    ? await prisma.team.findMany({
        where: { adminId: ctx.userId },
        select: { id: true },
      })
    : await prisma.club.findMany({
        where: { adminId: ctx.userId },
        select: { id: true },
      });
  const ownedIds = owned.length > 0 ? owned.map((w) => w.id) : [ctx.club.id];

  const rows = isTeam
    ? await prisma.teamStaff.findMany({
        where: { userId, teamId: { in: ownedIds } },
        select: { role: true },
      })
    : await prisma.clubStaff.findMany({
        where: { userId, clubId: { in: ownedIds } },
        select: { role: true },
      });

  const areas: string[] = [];
  for (const row of rows) {
    for (const a of parseEmploymentAreas(row.role)) {
      if (!areas.includes(a) && areas.length < MAX_STAFF_EMPLOYMENT_AREAS) areas.push(a);
    }
  }
  return areas;
}

/** Keep employment areas identical on every owned club/team staff row for this person. */
async function syncEmploymentAreasForUser(
  ctx: ClubAuthContext,
  userId: string,
  encodedRole: string,
) {
  const isTeam = ctx.workspaceKind === 'team';
  const owned = isTeam
    ? await prisma.team.findMany({
        where: { adminId: ctx.userId },
        select: { id: true },
      })
    : await prisma.club.findMany({
        where: { adminId: ctx.userId },
        select: { id: true },
      });
  const ownedIds = owned.map((w) => w.id);
  if (ownedIds.length === 0) return;

  if (isTeam) {
    await prisma.teamStaff.updateMany({
      where: { userId, teamId: { in: ownedIds } },
      data: { role: encodedRole },
    });
  } else {
    await prisma.clubStaff.updateMany({
      where: { userId, clubId: { in: ownedIds } },
      data: { role: encodedRole },
    });
  }
}

export async function getClubStaffById(
  ctx: ClubAuthContext,
  staffId: string,
): Promise<ClubStaffProfile | null> {
  await ensureStaffPrismaModels();
  const found = await findOwnedStaffMembership(ctx, staffId);
  if (!found) return null;
  const { row, workspace } = found;
  const details = await getStaffDetails(workspace, row.id);
  const areas = await personEmploymentAreas(ctx, row.userId);
  const item = toListItem(row, details);
  return toProfile(
    {
      ...item,
      role: areas.length ? encodeEmploymentAreas(areas) : item.role,
      employmentAreas: areas.length ? areas : parseEmploymentAreas(item.role),
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      workspaceKind: workspace.kind,
    },
    details,
    row.user,
  );
}

/** Clubs/teams (owned by this admin) where the same person is also staff — for profile club tabs. */
export async function listStaffClubMemberships(
  ctx: ClubAuthContext,
  staffId: string,
): Promise<{ staffId: string; workspaceId: string; workspaceName: string; workspaceKind: 'club' | 'team' }[]> {
  await ensureStaffPrismaModels();
  const current = await getClubStaffById(ctx, staffId);
  if (!current?.userId) return [];

  if (ctx.workspaceKind === 'team') {
    const teams = await prisma.team.findMany({
      where: { adminId: ctx.userId },
      select: { id: true, name: true },
    });
    if (teams.length === 0) return [];
    const rows = await prisma.teamStaff.findMany({
      where: { userId: current.userId, teamId: { in: teams.map((t) => t.id) } },
      select: { id: true, teamId: true },
    });
    const nameById = new Map(teams.map((t) => [t.id, t.name]));
    return rows.map((r) => ({
      staffId: r.id,
      workspaceId: r.teamId,
      workspaceName: nameById.get(r.teamId) || r.teamId,
      workspaceKind: 'team' as const,
    }));
  }

  const clubs = await prisma.club.findMany({
    where: { adminId: ctx.userId },
    select: { id: true, name: true },
  });
  if (clubs.length === 0) {
    return [
      {
        staffId,
        workspaceId: ctx.club.id,
        workspaceName: ctx.club.name,
        workspaceKind: 'club' as const,
      },
    ];
  }
  const rows = await prisma.clubStaff.findMany({
    where: { userId: current.userId, clubId: { in: clubs.map((c) => c.id) } },
    select: { id: true, clubId: true },
  });
  const nameById = new Map(clubs.map((c) => [c.id, c.name]));
  const memberships = rows.map((r) => ({
    staffId: r.id,
    workspaceId: r.clubId,
    workspaceName: nameById.get(r.clubId) || r.clubId,
    workspaceKind: 'club' as const,
  }));
  if (memberships.length === 0) {
    return [
      {
        staffId,
        workspaceId: ctx.club.id,
        workspaceName: ctx.club.name,
        workspaceKind: 'club' as const,
      },
    ];
  }
  return memberships;
}

/** Public QR contact card — limited fields, no auth / no club context. */
export type StaffPublicContact = {
  id: string;
  name: string;
  firstName: string | null;
  surname: string | null;
  email: string;
  username: string;
  image: string | null;
  staffTypeLabel: string;
  employmentAreas: string;
  phone: string;
  phonePrefix: string;
  telegramAccount: string | null;
  youtubeChannelUrl: string | null;
  country: string | null;
  clubName: string | null;
};

export async function getStaffPublicContact(staffId: string): Promise<StaffPublicContact | null> {
  await ensureStaffPrismaModels();
  const clubRow = await prisma.clubStaff.findFirst({
    where: { id: staffId },
    include: {
      user: { select: userSelect },
      club: { select: { name: true } },
    },
  });
  if (clubRow) {
    const adminInfo = readClubAdminInfoFromSocialSettings(
      parseSocialSettingsJson(clubRow.user.settings?.socialSettings),
    );
    return {
      id: clubRow.id,
      name: formatDisplayName(clubRow.user),
      firstName: clubRow.user.firstName,
      surname: clubRow.user.surname,
      email: clubRow.user.email,
      username: clubRow.user.username,
      image: clubRow.user.image,
      staffTypeLabel: staffTypeLabel(clubRow.staffType),
      employmentAreas: formatEmploymentAreasDisplay(clubRow.role),
      phone: adminInfo.phoneNumber,
      phonePrefix: adminInfo.phonePrefix,
      telegramAccount: clubRow.user.telegramAccount,
      youtubeChannelUrl: clubRow.user.youtubeChannelUrl,
      country: clubRow.user.country,
      clubName: clubRow.club?.name ?? null,
    };
  }

  const teamRow = await prisma.teamStaff.findFirst({
    where: { id: staffId },
    include: {
      user: { select: userSelect },
      team: { select: { name: true } },
    },
  });
  if (!teamRow) return null;
  const adminInfo = readClubAdminInfoFromSocialSettings(
    parseSocialSettingsJson(teamRow.user.settings?.socialSettings),
  );
  return {
    id: teamRow.id,
    name: formatDisplayName(teamRow.user),
    firstName: teamRow.user.firstName,
    surname: teamRow.user.surname,
    email: teamRow.user.email,
    username: teamRow.user.username,
    image: teamRow.user.image,
    staffTypeLabel: staffTypeLabel(teamRow.staffType),
    employmentAreas: formatEmploymentAreasDisplay(teamRow.role),
    phone: adminInfo.phoneNumber,
    phonePrefix: adminInfo.phonePrefix,
    telegramAccount: teamRow.user.telegramAccount,
    youtubeChannelUrl: teamRow.user.youtubeChannelUrl,
    country: teamRow.user.country,
    clubName: teamRow.team?.name ?? null,
  };
}

function formatEmploymentAreasDisplay(raw: string | null | undefined): string {
  const areas = parseEmploymentAreas(raw);
  return areas.length ? areas.join(', ') : '';
}

/**
 * Open a coach with the same Club Staff Profile as Instructors (Company role, Groups,
 * Contracts, Level settings, Type of staff, Employment area, …).
 * Reuses an existing club_staff row when the coach is already linked to a user.
 */
export async function ensureStaffFromCoach(
  ctx: ClubAuthContext,
  coachId: string,
): Promise<{ staff: ClubStaffProfile; created: boolean }> {
  await ensureStaffPrismaModels();
  if (ctx.workspaceKind !== 'club' && ctx.workspaceKind !== 'team') {
    throw new Error('Coaches are managed from a Club or Team');
  }

  const { getClubCoach } = await import('@/lib/club/clubCoachService');
  const coachWs = { kind: ctx.workspaceKind, id: ctx.club.id, name: ctx.club.name };
  const coach = await getClubCoach(coachWs, coachId);

  const employment = encodeEmploymentAreas(['Personal trainer']);
  const detailsSeed: StaffDetails = {
    ...EMPTY_STAFF_DETAILS,
    taxCode: coach.taxCode || '',
    iban: coach.iban || '',
    address: coach.address || '',
    city: coach.city || '',
    province: coach.province || '',
    zip: coach.zip || '',
    birthCountry: coach.birthCountry || 'Italy',
    birthCity: coach.birthCity || '',
    birthProvince: coach.birthProvince || '',
    notes: coach.notes || '',
    companyRole: coach.role || '',
    memberNumber: coach.membershipNumber || '',
  };

  const findByUserId = async (userId: string) => {
    if (ctx.workspaceKind === 'team') {
      return prisma.teamStaff.findFirst({
        where: { teamId: ctx.club.id, userId },
      include: { user: { select: userSelect } },
    });
  }
    return prisma.clubStaff.findFirst({
      where: { clubId: ctx.club.id, userId },
    include: { user: { select: userSelect } },
  });
  };

  if (coach.userId) {
    const existing = await findByUserId(coach.userId);
    if (existing) {
      const details = await getStaffDetailsFor(ctx, existing.id);
      return {
        staff: toProfile(toListItem(existing, details), details, existing.user),
        created: false,
      };
    }

    const created =
      ctx.workspaceKind === 'team'
        ? await prisma.teamStaff.create({
            data: {
              teamId: ctx.club.id,
              userId: coach.userId,
              staffType: 'collaborator',
              role: employment,
              userLevels: '[]',
            },
            include: { user: { select: userSelect } },
          })
        : await prisma.clubStaff.create({
            data: {
              clubId: ctx.club.id,
              userId: coach.userId,
              staffType: 'collaborator',
              role: employment,
              userLevels: '[]',
            },
            include: { user: { select: userSelect } },
          });

    const ws = detailsWorkspace(ctx);
    if (ws) await saveStaffDetails(ws, created.id, detailsSeed);
    const details = await getStaffDetailsFor(ctx, created.id);
    return {
      staff: toProfile(toListItem(created, details), details, created.user),
      created: true,
    };
  }

  // Manual coach without a linked login — create a staff account from coach fields.
  const email = String(coach.email || '').trim().toLowerCase();
  if (!email) {
    throw new Error('This coach has no email. Add an email on the coach record, then open the staff profile.');
  }

  const byEmail = await prisma.user.findFirst({
    where: { email },
    select: { id: true },
  });
  if (byEmail) {
    const existing = await findByUserId(byEmail.id);
    if (existing) {
      const details = await getStaffDetailsFor(ctx, existing.id);
      return {
        staff: toProfile(toListItem(existing, details), details, existing.user),
        created: false,
      };
    }
    const created =
      ctx.workspaceKind === 'team'
        ? await prisma.teamStaff.create({
            data: {
              teamId: ctx.club.id,
              userId: byEmail.id,
              staffType: 'collaborator',
              role: employment,
              userLevels: '[]',
            },
            include: { user: { select: userSelect } },
          })
        : await prisma.clubStaff.create({
            data: {
              clubId: ctx.club.id,
              userId: byEmail.id,
              staffType: 'collaborator',
              role: employment,
              userLevels: '[]',
            },
            include: { user: { select: userSelect } },
          });
    const ws = detailsWorkspace(ctx);
    if (ws) await saveStaffDetails(ws, created.id, detailsSeed);
    const details = await getStaffDetailsFor(ctx, created.id);
    return {
      staff: toProfile(toListItem(created, details), details, created.user),
      created: true,
    };
  }

  const baseUser =
    [coach.firstName, coach.surname].filter(Boolean).join('.').toLowerCase().replace(/[^a-z0-9.]+/g, '') ||
    email.split('@')[0] ||
    'coach';
  let username = baseUser.slice(0, 24);
  let n = 0;
  while (await prisma.user.findFirst({ where: { username }, select: { id: true } })) {
    n += 1;
    username = `${baseUser.slice(0, 20)}${n}`;
  }

  const tempPassword = `Coach${Math.random().toString(36).slice(2, 10)}!`;
  const staff = await createClubStaff(ctx, {
    name: [coach.firstName, coach.surname].filter(Boolean).join(' ').trim() || email,
    firstName: coach.firstName || null,
    surname: coach.surname || null,
    username,
    email,
    password: tempPassword,
    birthdate: coach.birthDate || null,
    country: coach.birthCountry || null,
    staffType: 'collaborator',
    role: ['Personal trainer'],
    details: detailsSeed,
    adminInfo: parseClubAdminInfo({ phonePrefix: '+39', phoneNumber: coach.phone || '' }),
  });

  // Link the coach archive row to the new user when possible.
  try {
    await prisma.$executeRawUnsafe(
      `UPDATE \`club_coaches\` SET user_id = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ? LIMIT 1`,
      staff.userId,
      coachId,
    );
  } catch {
    /* table/column may differ in some workspaces — staff profile is still usable */
  }

  return { staff, created: true };
}

async function assertUniqueCredentials(username: string, email: string, excludeUserId?: string) {
  const existing = await prisma.user.findFirst({
    where: {
      OR: [{ username }, { email }],
      ...(excludeUserId ? { NOT: { id: excludeUserId } } : {}),
    },
    select: { id: true, username: true, email: true },
  });
  if (!existing) return;
  if (existing.username === username) throw new Error('Username already exists');
  throw new Error('Email already exists');
}

export async function createClubStaff(ctx: ClubAuthContext, input: ClubStaffWriteInput) {
  await ensureStaffPrismaModels();
  const staffType = normalizeStaffType(input.staffType);
  const role = normalizeRoleField(input.role);
  const userLevels = normalizeUserLevels(input.userLevels);
  const username = String(input.username ?? '').trim();
  const email = String(input.email ?? '').trim().toLowerCase();
  const password = String(input.password ?? '');
  const firstName = String(input.firstName ?? '').trim();
  const surname = String(input.surname ?? '').trim();
  const name =
    String(input.name ?? '').trim() ||
    [firstName, surname].filter(Boolean).join(' ').trim();
  const language = String(input.preferredLanguage ?? 'en').trim().toLowerCase() || 'en';

  assertPersonalData(firstName, surname, input.birthdate);
  const ws = detailsWorkspace(ctx);
  const details = parseStaffDetails(input.details);
  if (ws) await assertStaffDetailsSavable(ws, null, details);
  if (!name) throw new Error('Display name is required.');
  if (!username) throw new Error('Username is required.');
  if (!email) throw new Error('Email is required.');
  if (password.length < 6) throw new Error('Password must be at least 6 characters.');

  await assertUniqueCredentials(username, email);

  const hashedPassword = await hashPassword(password);
  const sports = normalizeSports(input.mainSports);
  const telegramAccount = input.telegramAccount
    ? normalizeTelegramAccount(String(input.telegramAccount))
    : null;
  await assertTelegramAccountAvailable(telegramAccount);
  const youtubeChannelUrl = youtubeUrlFromAdminInfo(
    parseClubAdminInfo(input.adminInfo),
    input.youtubeChannelUrl,
  );
  const birthdate = input.birthdate ? new Date(String(input.birthdate)) : null;
  const adminSettings = mergeProfilePanelIntoAdminSettings('{}', {
    referencesHtml: String(input.referencesHtml ?? ''),
    referencesLevel: String(input.referencesLevel ?? '1').trim() || '1',
  });
  const socialSettings = socialSettingsForAdminInfo('{}', input.adminInfo);

  await ensureUserSettingsColumns();

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name,
        firstName: firstName || null,
        surname: surname || null,
        username,
        email,
        password: hashedPassword,
        userType: userTypeForClubStaffType(staffType) as UserType,
        gender: String(input.gender ?? '').trim() || null,
        birthdate: birthdate && !Number.isNaN(birthdate.getTime()) ? birthdate : null,
        country: String(input.country ?? '').trim() || null,
        telegramAccount,
        youtubeChannelUrl,
        image: input.image ?? null,
      },
    });

    await tx.userSettings.create({
      data: {
        userId: user.id,
        language,
        colorSettings: '{}',
        toolsSettings: '{}',
        favouritesSettings: '{}',
        myBestSettings: '{}',
        adminSettings,
        workoutPreferences: '{}',
        socialSettings,
        notificationSettings: '{}',
        widgetArrangement: '[]',
      },
    });

    if (sports.length > 0) {
      await tx.userMainSport.createMany({
        data: sports.map((sport, order) => ({ userId: user.id, sport, order })),
      });
    }

    const staff =
      ctx.workspaceKind === 'team'
        ? await tx.teamStaff.create({
            data: {
              teamId: ctx.club.id,
              userId: user.id,
              staffType,
              role,
              userLevels: JSON.stringify(userLevels),
            },
            include: { user: { select: userSelect } },
          })
        : await tx.clubStaff.create({
            data: {
              clubId: ctx.club.id,
              userId: user.id,
              staffType,
              role,
              userLevels: JSON.stringify(userLevels),
            },
            include: { user: { select: userSelect } },
          });

    return staff;
  });

  if (ws) {
  await saveStaffDetails(ws, created.id, details);
    await syncStaffNotMemberArchive(ws, created.userId, details);
  }
  return toProfile(toListItem(created, details), details, created.user);
}

export async function updateClubStaff(
  ctx: ClubAuthContext,
  staffId: string,
  input: ClubStaffWriteInput,
) {
  await ensureStaffPrismaModels();
  const found = await findOwnedStaffMembership(ctx, staffId);
  if (!found) throw new Error('Staff member not found.');
  const isTeam = found.kind === 'team';
  const existing = found.row;
  const ws = found.workspace;

  const staffType = normalizeStaffType(input.staffType);
  const role = normalizeRoleField(input.role);
  const userLevels = normalizeUserLevels(input.userLevels);
  const firstName = String(input.firstName ?? '').trim();
  const surname = String(input.surname ?? '').trim();
  const name =
    String(input.name ?? '').trim() ||
    [firstName, surname].filter(Boolean).join(' ').trim();
  if (!name) throw new Error('Display name is required.');
  assertPersonalData(firstName, surname, input.birthdate);
  const details = parseStaffDetails(input.details);
  await assertStaffDetailsSavable(ws, existing.id, details);

  const language = String(input.preferredLanguage ?? 'en').trim().toLowerCase() || 'en';
  const sports = normalizeSports(input.mainSports);
  const telegramAccount = input.telegramAccount
    ? normalizeTelegramAccount(String(input.telegramAccount))
    : null;
  await assertTelegramAccountAvailable(telegramAccount, existing.userId);
  const youtubeChannelUrl = youtubeUrlFromAdminInfo(
    parseClubAdminInfo(input.adminInfo),
    input.youtubeChannelUrl,
  );
  const birthdate = input.birthdate ? new Date(String(input.birthdate)) : null;
  const adminSettings = mergeProfilePanelIntoAdminSettings(existing.user.settings?.adminSettings, {
    referencesHtml: String(input.referencesHtml ?? ''),
    referencesLevel: String(input.referencesLevel ?? '1').trim() || '1',
  });
  const socialSettings = socialSettingsForAdminInfo(
    existing.user.settings?.socialSettings,
    input.adminInfo,
  );

  const password = String(input.password ?? '').trim();
  const hashedPassword = password.length >= 6 ? await hashPassword(password) : undefined;
  if (password && password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: existing.userId },
      data: {
        name,
        firstName: firstName || null,
        surname: surname || null,
        gender: String(input.gender ?? '').trim() || null,
        birthdate: birthdate && !Number.isNaN(birthdate.getTime()) ? birthdate : null,
        country: String(input.country ?? '').trim() || null,
        telegramAccount,
        youtubeChannelUrl,
        userType: userTypeForClubStaffType(staffType) as UserType,
        ...(hashedPassword ? { password: hashedPassword } : {}),
        ...(input.image !== undefined ? { image: input.image } : {}),
      },
    });

    await tx.userSettings.upsert({
      where: { userId: existing.userId },
      update: { language, adminSettings, socialSettings },
      create: {
        userId: existing.userId,
        language,
        colorSettings: '{}',
        toolsSettings: '{}',
        favouritesSettings: '{}',
        myBestSettings: '{}',
        adminSettings,
        workoutPreferences: '{}',
        socialSettings,
        notificationSettings: '{}',
        widgetArrangement: '[]',
      },
    });

    await tx.userMainSport.deleteMany({ where: { userId: existing.userId } });
    if (sports.length > 0) {
      await tx.userMainSport.createMany({
        data: sports.map((sport, order) => ({ userId: existing.userId, sport, order })),
      });
    }

    return isTeam
      ? tx.teamStaff.update({
          where: { id: existing.id },
          data: {
            staffType,
            role,
            userLevels: JSON.stringify(userLevels),
          },
          include: { user: { select: userSelect } },
        })
      : tx.clubStaff.update({
          where: { id: existing.id },
          data: {
            staffType,
            role,
            userLevels: JSON.stringify(userLevels),
          },
          include: { user: { select: userSelect } },
        });
  });

  await saveStaffDetails(ws, existing.id, details);
  await syncStaffNotMemberArchive(ws, existing.userId, details);
  // Employment areas are person-level — mirror onto every owned club/team membership.
  await syncEmploymentAreasForUser(ctx, existing.userId, role);
  const areas = parseEmploymentAreas(role);
  const item = toListItem(updated, details);
  return toProfile(
    {
      ...item,
      role,
      employmentAreas: areas,
      workspaceId: ws.id,
      workspaceName: ws.name,
      workspaceKind: ws.kind,
    },
    details,
    updated.user,
  );
}

export async function deleteClubStaff(ctx: ClubAuthContext, staffIds: string[]) {
  await ensureStaffPrismaModels();
  const ids = [...new Set(staffIds.map((id) => String(id ?? '').trim()).filter(Boolean))];
  if (ids.length === 0) throw new Error('Select at least one staff member.');

  const isTeam = ctx.workspaceKind === 'team';
  const rows = isTeam
    ? await prisma.teamStaff.findMany({
        where: { teamId: ctx.club.id, id: { in: ids } },
        select: { id: true, userId: true },
      })
    : await prisma.clubStaff.findMany({
        where: { clubId: ctx.club.id, id: { in: ids } },
        select: { id: true, userId: true },
      });
  if (rows.length === 0) throw new Error('Staff member not found.');

  const userIds = rows.map((row) => row.userId);
  await prisma.$transaction(async (tx) => {
    if (isTeam) {
      await tx.teamStaff.deleteMany({
        where: { teamId: ctx.club.id, id: { in: rows.map((row) => row.id) } },
      });
    } else {
      await tx.clubStaff.deleteMany({
        where: { clubId: ctx.club.id, id: { in: rows.map((row) => row.id) } },
      });
    }
    await tx.user.deleteMany({
      where: {
        id: { in: userIds },
        userType: { in: DELETABLE_STAFF_USER_TYPES },
      },
    });
  });
  const detailsWs = detailsWorkspace(ctx);
  if (detailsWs) await deleteStaffAdminData(detailsWs, rows.map((row) => row.id));

  return { deleted: rows.length };
}

export async function setClubStaffImage(
  ctx: ClubAuthContext,
  staffId: string,
  imagePath: string | null,
) {
  await ensureStaffPrismaModels();
  const found = await findOwnedStaffMembership(ctx, staffId);
  if (!found) throw new Error('Staff member not found.');
  await prisma.user.update({
    where: { id: found.row.userId },
    data: { image: imagePath },
  });
  return { image: imagePath };
}

/** Change login password for a club staff User account (used to sign in as staff). */
export async function changeClubStaffPassword(
  ctx: ClubAuthContext,
  staffId: string,
  input: { oldPassword: string; newPassword: string },
) {
  await ensureStaffPrismaModels();
  const oldPassword = String(input.oldPassword ?? '');
  const newPassword = String(input.newPassword ?? '');

  if (!oldPassword || !newPassword) {
    throw new Error('Old password and new password are required.');
  }
  if (newPassword.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const found = await findOwnedStaffMembership(ctx, staffId);
  if (!found) throw new Error('Staff member not found.');

  const user = await prisma.user.findUnique({
    where: { id: found.row.userId },
    select: { id: true, password: true },
  });
  if (!user) throw new Error('Staff member not found.');

  const ok = await verifyPassword(oldPassword, user.password);
  if (!ok) throw new Error('Old password is incorrect.');

  const hashed = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: user.id },
    data: { password: hashed },
  });

  return { success: true as const };
}

/**
 * Archive-style “Add an existing user” into the Instructors staff list:
 * verify Movesbook credentials, link the account as staff with role Instructor.
 * Does not change the user’s account type (coach accounts stay coaches).
 */
export async function addExistingInstructorByCredentials(
  ctx: ClubAuthContext,
  username: string,
  password: string,
): Promise<ClubStaffListItem> {
  await ensureStaffPrismaModels();
  const login = username.trim();
  if (!login) throw new Error('Username is required.');
  if (!password) throw new Error('Password is required.');

  const user = await prisma.user.findFirst({
    where: { OR: [{ username: login }, { email: login }] },
    select: {
      id: true,
      userType: true,
      password: true,
      username: true,
      email: true,
      name: true,
      firstName: true,
      surname: true,
      image: true,
    },
  });
  if (!user) throw new Error('User not found');
  if (String(user.userType).toUpperCase() !== 'COACH') {
    throw new Error('Only coach accounts can be added with this option');
  }
  if (!(await verifyPassword(password, user.password))) {
    throw new Error('Invalid password');
  }

  const isTeam = ctx.workspaceKind === 'team';
  const existing = isTeam
    ? await prisma.teamStaff.findFirst({
        where: { teamId: ctx.club.id, userId: user.id },
        select: { id: true },
      })
    : await prisma.clubStaff.findFirst({
        where: { clubId: ctx.club.id, userId: user.id },
        select: { id: true },
      });
  if (existing) {
    throw new Error(
      isTeam
        ? 'This account is already on the staff of this team'
        : 'This account is already on the staff of this club',
    );
  }

  const staff =
    isTeam
      ? await prisma.teamStaff.create({
          data: {
            teamId: ctx.club.id,
            userId: user.id,
            staffType: 'collaborator',
            role: 'Instructor',
            userLevels: JSON.stringify([]),
          },
          include: { user: { select: userSelect } },
        })
      : await prisma.clubStaff.create({
          data: {
            clubId: ctx.club.id,
            userId: user.id,
            staffType: 'collaborator',
            role: 'Instructor',
            userLevels: JSON.stringify([]),
          },
          include: { user: { select: userSelect } },
        });

  const details = await getStaffDetailsFor(ctx, staff.id);
  return toListItem(staff, details);
}
