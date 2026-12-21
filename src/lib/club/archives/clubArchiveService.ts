import { prisma } from '@/lib/prisma';
import { findExistingTable } from '@/lib/club/legacyTableLookup';
import { procedureService } from '@/lib/procedures';
import {
  listInstallmentsForRecords,
  projectInstallmentsOnBalance,
  type InstallmentDto,
} from '@/lib/procedures/installmentService';
import { getProcedureDirection, procedureTypologyFor } from '@/lib/procedures/registry';
import { procedureSubscriber } from '@/lib/procedures/subscriberOverride';
import { loadToBeVerifiedPaymentIds } from '@/lib/procedures/paymentVerification';
import { loadMoneyTransferSummaries } from '@/lib/procedures/moneyTransferStorage';
import { PROCEDURE_TYPE_CODES } from '@/lib/procedures/types';
import type { ClubAuthContext } from '@/lib/procedures/types';
import { fetchClubStaffOperators } from '@/lib/procedures/clubOperators';
import {
  operativeLevelForStaffType,
  staffTypeLabel,
} from '@/lib/club/clubStaff.constants';
import { listClubStaff } from '@/lib/club/clubStaffService';
import {
  normalizeMemberArchiveStatus,
  type MemberArchiveStatus,
} from '@/lib/club/memberArchiveStatus';
import {
  type ArchiveQueryParams,
  applyFilters,
  formatName,
  num,
  paginate,
  queryClubMemberSubscriptions,
  queryLegacyTableArchive,
  text,
  type PaginatedArchive,
} from '@/lib/club/archives/legacyArchiveQueries';

import {
  loadClubMemberTypeNames,
  memberTypeIdFromProfileJson,
} from '@/lib/club/clubMemberTypes';
import { listCoachAthleteLinks } from '@/lib/club/coachMemberLists';
import { displaySellingNumber } from '@/lib/shop/sellingNumber';

export type { ArchiveQueryParams, PaginatedArchive };

async function clubMemberUserIds(clubId: string): Promise<string[]> {
  const rows = await prisma.clubMember.findMany({
    where: { clubId },
    select: { memberId: true },
  });
  return rows.map((r) => r.memberId);
}

function metadataHasProduct(meta: Record<string, unknown>, productId: string): boolean {
  if (!productId) return true;
  if (text(meta.productId) === productId) return true;
  const products = Array.isArray(meta.products) ? meta.products : [];
  return products.some((line) => {
    if (!line || typeof line !== 'object') return false;
    return text((line as Record<string, unknown>).productId) === productId;
  });
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatArchiveDate(value: Date | null | undefined): string {
  if (!value || Number.isNaN(value.getTime())) return '-';
  const dd = String(value.getDate()).padStart(2, '0');
  const mm = String(value.getMonth() + 1).padStart(2, '0');
  const yyyy = value.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function titleCaseRole(role: string | null | undefined): string {
  const raw = String(role ?? '').trim();
  if (!raw) return 'Member';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

type ArchivePerson = {
  id: string;
  firstName: string | null;
  surname: string | null;
  name: string;
  username: string;
  image: string | null;
  gender: string | null;
  birthdate: Date | null;
  country: string | null;
};

function mapArchivePersonRow(params: {
  person: ArchivePerson;
  joinedAt: Date;
  membershipType: string | null;
  operatorLabel: string;
  staffType?: string | null;
  staffRole?: string | null;
  /** ClubMember.role / TeamMember.role — drives A/B/C archive colors. */
  membershipRole?: string | null;
  /** Staff-only rows are not pending/not-member athletes. */
  isStaffOnly?: boolean;
}): Record<string, unknown> {
  const {
    person,
    joinedAt,
    membershipType,
    operatorLabel,
    staffType,
    staffRole,
    membershipRole,
    isStaffOnly,
  } = params;
  const firstName =
    text(person.firstName) ||
    text(person.name).split(/\s+/)[0] ||
    text(person.username) ||
    '-';
  const surname =
    text(person.surname) ||
    (() => {
      const parts = text(person.name).split(/\s+/).filter(Boolean);
      return parts.length > 1 ? parts.slice(1).join(' ') : '';
    })();

  const membershipStatus: MemberArchiveStatus = isStaffOnly
    ? 'member'
    : normalizeMemberArchiveStatus(membershipRole);

  return {
    id: person.id,
    memberId: person.id,
    name: firstName,
    surname: surname || '-',
    fullName: formatName(person.firstName, person.surname, person.name),
    image: person.image,
    gender: text(person.gender) || '-',
    dateOfBirth: formatArchiveDate(person.birthdate),
    memberType: text(membershipType) || 'Standard',
    localCity: text(person.country) || '-',
    Localcity: text(person.country) || '-',
    phone: '-',
    /** ISO for From/To filters; UI formats for display. */
    insertDate: joinedAt.toISOString().slice(0, 10),
    insertDateDisplay: formatArchiveDate(joinedAt),
    operator: operatorLabel,
    typology: operatorLabel,
    staffType: staffType ?? null,
    staffRole: staffRole ?? null,
    membershipStatus,
    isStaffOnly: Boolean(isStaffOnly),
  };
}

export async function listClubMembersArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;

  const rows = await prisma.clubMember.findMany({
    where: { clubId: ctx.club.id },
    include: {
      member: {
        select: {
          id: true,
          firstName: true,
          surname: true,
          name: true,
          username: true,
          email: true,
          image: true,
          gender: true,
          birthdate: true,
          country: true,
          userType: true,
          createdAt: true,
        },
      },
      profile: { select: { profileJson: true } },
    },
    orderBy: { joinedAt: 'desc' },
  });

  type StaffRow = {
    userId: string;
    staffType: string;
    role: string;
    createdAt: Date;
    user: {
      id: string;
      firstName: string | null;
      surname: string | null;
      name: string;
      username: string;
      image: string | null;
      gender: string | null;
      birthdate: Date | null;
      country: string | null;
      createdAt: Date;
    };
  };

  let staffRows: StaffRow[] = [];
  try {
    staffRows = await prisma.clubStaff.findMany({
      where: { clubId: ctx.club.id },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            surname: true,
            name: true,
            username: true,
            image: true,
            gender: true,
            birthdate: true,
            country: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  } catch (error) {
    // Main added ClubStaff model; local DB may not have `club_staff` yet.
    console.warn(
      'listClubMembersArchive: club_staff unavailable, continuing without staff rows',
      error,
    );
    staffRows = [];
  }

  const memberIds = rows.map((r) => r.memberId);
  let extrasRows: Array<{ userId: string; ownerJson: string }> = [];
  try {
    extrasRows =
      memberIds.length > 0
        ? await prisma.userProfileExtras.findMany({
            where: { userId: { in: memberIds } },
            select: { userId: true, ownerJson: true },
          })
        : [];
  } catch (error) {
    console.warn(
      'listClubMembersArchive: user_profile_extras unavailable',
      error,
    );
    extrasRows = [];
  }
  const ownerSportByUser = new Map<string, string>();
  for (const ex of extrasRows) {
    try {
      const owner = JSON.parse(ex.ownerJson || '{}') as {
        personal?: { mainSport?: string };
      };
      const sport = text(owner.personal?.mainSport);
      if (sport) ownerSportByUser.set(ex.userId, sport);
    } catch {
      /* ignore */
    }
  }

  const staffByUserId = new Map<string, StaffRow>(
    staffRows.map((row) => [row.userId, row]),
  );
  const memberUserIds = new Set(rows.map((row) => row.memberId));
  const memberTypeNames = await loadClubMemberTypeNames(ctx.club.id);

  const memberItems: Record<string, unknown>[] = rows.map((row) => {
    const staff = staffByUserId.get(row.memberId);
    const operatorLabel = staff ? staffTypeLabel(staff.staffType) : 'Member';

    let scopedSafe: {
      otherDetails?: { groupTrainedId?: string };
      settings?: {
        football?: { teamNames?: string; category?: string };
        teamSport?: string;
      };
    } = {};
    try {
      scopedSafe = row.profile?.profileJson
        ? (JSON.parse(row.profile.profileJson) as typeof scopedSafe)
        : {};
    } catch {
      scopedSafe = {};
    }
    const sport =
      ownerSportByUser.get(row.memberId) ||
      text(scopedSafe.settings?.football?.category) ||
      text(scopedSafe.settings?.teamSport) ||
      '-';
    const groupTrainedId = text(scopedSafe.otherDetails?.groupTrainedId);
    const groupTrained =
      text(scopedSafe.settings?.football?.teamNames) || groupTrainedId || '-';

    const base = mapArchivePersonRow({
      person: row.member,
      joinedAt: row.joinedAt,
      membershipType: row.membershipType,
      operatorLabel,
      staffType: staff?.staffType ?? null,
      staffRole: staff?.role ?? null,
      membershipRole: row.role,
    });

    const memberTypeId = memberTypeIdFromProfileJson(row.profile?.profileJson);

    return {
      ...base,
      memberType: memberTypeNames.get(memberTypeId) || '-',
      memberTypeId,
      email: text(row.member.email) || '',
      isCoach: row.member.userType === 'COACH',
      clubMemberId: row.id,
      sport,
      groupTrained,
      groupTrainedId: groupTrainedId || '',
      casual: 'No',
    };
  });

  const staffOnlyItems: Record<string, unknown>[] = staffRows
    .filter((row) => !memberUserIds.has(row.userId))
    .map((row) => ({
      ...mapArchivePersonRow({
        person: row.user,
        joinedAt: row.createdAt,
        membershipType: 'Staff',
        operatorLabel: staffTypeLabel(row.staffType),
        staffType: row.staffType,
        staffRole: row.role,
        isStaffOnly: true,
      }),
      memberType: '-',
      sport: '-',
      groupTrained: '-',
      groupTrainedId: '',
      casual: 'No',
    }));

  const items: Record<string, unknown>[] = [
    ...memberItems,
    ...staffOnlyItems,
  ].sort((a, b) => {
    const aDate = String(a.insertDate ?? '');
    const bDate = String(b.insertDate ?? '');
    return bDate.localeCompare(aDate);
  });
  items.forEach((item, i) => {
    item.number = i + 1;
  });

  return paginate(applyFilters(items, params), page, pageSize);
}

/** Team admin Archive of Users — athletes on the selected team. */
export async function listTeamMembersArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const teamId = ctx.club.id;

  const rows = await prisma.teamMember.findMany({
    where: { teamId },
    include: {
      athlete: {
        select: {
          id: true,
          firstName: true,
          surname: true,
          name: true,
          username: true,
          email: true,
          image: true,
          gender: true,
          birthdate: true,
          country: true,
          userType: true,
          createdAt: true,
        },
      },
      profile: { select: { profileJson: true } },
    },
    orderBy: { joinedAt: 'desc' },
  });
  const memberTypeNames = await loadClubMemberTypeNames(teamId);

  const memberIds = rows.map((r) => r.athleteId);
  let extrasRows: Array<{ userId: string; ownerJson: string }> = [];
  try {
    extrasRows =
      memberIds.length > 0
        ? await prisma.userProfileExtras.findMany({
            where: { userId: { in: memberIds } },
            select: { userId: true, ownerJson: true },
          })
        : [];
  } catch (error) {
    console.warn(
      'listTeamMembersArchive: user_profile_extras unavailable',
      error,
    );
    extrasRows = [];
  }
  const ownerSportByUser = new Map<string, string>();
  for (const ex of extrasRows) {
    try {
      const owner = JSON.parse(ex.ownerJson || '{}') as {
        personal?: { mainSport?: string };
      };
      const sport = text(owner.personal?.mainSport);
      if (sport) ownerSportByUser.set(ex.userId, sport);
    } catch {
      /* ignore */
    }
  }

  const items: Record<string, unknown>[] = rows.map((row, i) => {
    const sport = ownerSportByUser.get(row.athleteId) || '-';
    const base = mapArchivePersonRow({
      person: row.athlete,
      joinedAt: row.joinedAt,
      membershipType: 'Standard',
      operatorLabel: 'Member',
      membershipRole: row.role,
    });
    const memberTypeId = memberTypeIdFromProfileJson(row.profile?.profileJson);
    return {
      ...base,
      number: i + 1,
      email: text(row.athlete.email) || '',
      isCoach: row.athlete.userType === 'COACH',
      teamMemberId: row.id,
      memberType: memberTypeNames.get(memberTypeId) || '-',
      memberTypeId,
      sport,
      groupTrained: '-',
      groupTrainedId: '',
      casual: 'No',
    };
  });

  return paginate(applyFilters(items, params), page, pageSize);
}

/** Coach workspace: athletes trained (direct links + members of the coach's groups trained). */
export async function listCoachAthletesArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const coachId = ctx.club.id;

  const [links, groups] = await Promise.all([
    listCoachAthleteLinks(coachId),
    prisma.coachingGroup.findMany({
      where: { coachId },
      select: { id: true, name: true },
    }),
  ]);
  if (links.length === 0) return paginate([], page, pageSize);
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const athleteIds = links.map((l) => l.athleteId);

  const [athletes, extrasRows] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: athleteIds } },
      select: {
        id: true,
        firstName: true,
        surname: true,
        name: true,
        username: true,
        email: true,
        image: true,
        gender: true,
        birthdate: true,
        country: true,
        userType: true,
      },
    }),
    prisma.userProfileExtras
      .findMany({
        where: { userId: { in: athleteIds } },
        select: { userId: true, ownerJson: true },
      })
      .catch(() => [] as Array<{ userId: string; ownerJson: string }>),
  ]);
  const athleteById = new Map(athletes.map((a) => [a.id, a]));
  const ownerSportByUser = new Map<string, string>();
  for (const ex of extrasRows) {
    try {
      const owner = JSON.parse(ex.ownerJson || '{}') as {
        personal?: { mainSport?: string };
      };
      const sport = text(owner.personal?.mainSport);
      if (sport) ownerSportByUser.set(ex.userId, sport);
    } catch {
      /* ignore */
    }
  }

  const items: Record<string, unknown>[] = [];
  for (const link of links) {
    const athlete = athleteById.get(link.athleteId);
    if (!athlete) continue;
    const groupNames = link.groupIds
      .map((id) => groupName.get(id))
      .filter(Boolean) as string[];
    items.push({
      ...mapArchivePersonRow({
        person: athlete,
        joinedAt: link.joinedAt,
        membershipType: 'Standard',
        operatorLabel:
          athlete.userType === 'COACH' ? 'Coach' : 'Athlete trained',
        membershipRole: null,
      }),
      number: items.length + 1,
      email: text(athlete.email) || '',
      isCoach: athlete.userType === 'COACH',
      sport: ownerSportByUser.get(athlete.id) || '-',
      groupTrained: groupNames.join(', ') || '-',
      groupTrainedId: link.groupIds[0] ?? '',
      groupIds: link.groupIds,
      casual: 'No',
    });
  }

  return paginate(applyFilters(items, params), page, pageSize);
}

export async function listTeamParentsArchive(
  _ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  // Team athlete dossiers do not store parent slots yet (no TeamMemberProfile).
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  return paginate([], page, pageSize);
}

export async function listClubParentsArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const members = await prisma.clubMember.findMany({
    where: { clubId: ctx.club.id },
    include: {
      member: {
        select: {
          id: true,
          firstName: true,
          surname: true,
          name: true,
          username: true,
        },
      },
      profile: { select: { profileJson: true } },
    },
    orderBy: { joinedAt: 'desc' },
  });

  const items: Record<string, unknown>[] = [];
  for (const row of members) {
    const memberLabel =
      formatName(row.member.firstName, row.member.surname, row.member.name) ||
      text(row.member.username) ||
      row.memberId;
    let scoped: {
      parents?: {
        parent1?: Record<string, unknown>;
        parent2?: Record<string, unknown>;
      };
    } = {};
    try {
      scoped = row.profile?.profileJson
        ? (JSON.parse(row.profile.profileJson) as typeof scoped)
        : {};
    } catch {
      scoped = {};
    }
    for (const slot of ['parent1', 'parent2'] as const) {
      const p = scoped.parents?.[slot] || {};
      const surname = text(p.surname);
      const name = text(p.name);
      const fiscalCode = text(p.fiscalCode);
      const mail = text(p.mainEmail);
      const kinship = text(p.kinship);
      const phone = text(p.phone1) || text(p.phone2);
      if (!surname && !name && !fiscalCode && !mail && !kinship && !phone)
        continue;

      const localCity =
        text(p.location) || text(p.residenceLocation) || text(p.country) || '-';

      items.push({
        id: `${row.memberId}:${slot}`,
        key: `${row.memberId}:${slot}`,
        memberId: row.memberId,
        slot,
        image: null,
        surname: surname || '-',
        name: name || '-',
        gender: text(p.gender) || '-',
        kinship: kinship || '-',
        member: memberLabel,
        memberLabel,
        localCity,
        Localcity: localCity,
        phone: phone || '-',
        birthDate: text(p.birthDate) || '-',
        fiscalCode: fiscalCode || '-',
        mail: mail || '-',
        insertDate: row.joinedAt.toISOString().slice(0, 10),
        insertDateDisplay: formatArchiveDate(row.joinedAt),
      });
    }
  }

  return paginate(applyFilters(items, params), page, pageSize);
}

export async function listClubOperatorsArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const items: Record<string, unknown>[] = [];
  const seenUserIds = new Set<string>();

  const pushItem = (row: Record<string, unknown>, userKey: string) => {
    if (!userKey || seenUserIds.has(userKey)) return;
    seenUserIds.add(userKey);
    items.push(row);
  };

  // Prefer club_staff (same source as /club/staff) for typology / employment / level.
  try {
    const staff = await listClubStaff(ctx);
    const hasManagedStaff = staff.some((row) => !row.isClubAdmin);
    if (hasManagedStaff) {
      for (const row of staff) {
        pushItem(
          {
            id: row.id,
            name: row.name,
            image: row.image,
            operator: row.username,
            username: row.username,
            typology: row.staffTypeLabel,
            staffType: row.staffType,
            employmentArea: row.role || '-',
            operativeLevel: row.operativeLevel || '-',
            insertDate: '-',
          },
          row.userId,
        );
      }
      return paginate(applyFilters(items, params), page, pageSize);
    }
    // Admin-only club_staff: keep admin row, then also load legacy operators below.
    for (const row of staff) {
      pushItem(
        {
          id: row.id,
          name: row.name,
          image: row.image,
          operator: row.username,
          username: row.username,
          typology: row.staffTypeLabel,
          staffType: row.staffType,
          employmentArea: row.role || '-',
          operativeLevel: row.operativeLevel || '-',
          insertDate: '-',
        },
        row.userId,
      );
    }
  } catch (error) {
    console.warn(
      'listClubOperatorsArchive: club_staff unavailable, using legacy operators',
      error,
    );
  }

  const staffOperators = await fetchClubStaffOperators(ctx.club.id);
  if (staffOperators.length > 0) {
    const userIds = staffOperators.map((s) => s.id);
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, image: true },
    });
    const imageMap = new Map(users.map((u) => [u.id, u.image]));
    for (const row of staffOperators) {
      pushItem(
        {
          id: row.id,
          name: row.name,
          image: imageMap.get(row.id) ?? null,
          operator: row.username,
          username: row.username,
          typology: 'Operator',
          employmentArea: row.occupation || '-',
          operativeLevel: operativeLevelForStaffType('operator'),
          insertDate: '-',
        },
        row.id,
      );
    }
  } else if (items.length === 0) {
    const club = await prisma.club.findUnique({
      where: { id: ctx.club.id },
      select: {
        admin: {
          select: {
            id: true,
            firstName: true,
            surname: true,
            name: true,
            username: true,
            image: true,
          },
        },
      },
    });
    if (club?.admin) {
      pushItem(
        {
          id: club.admin.id,
          name: formatName(
            club.admin.firstName,
            club.admin.surname,
            club.admin.name,
          ),
          image: club.admin.image,
          operator: club.admin.username,
          username: club.admin.username,
          typology: staffTypeLabel('club_admin'),
          employmentArea: 'Director',
          operativeLevel: operativeLevelForStaffType('club_admin'),
          insertDate: '-',
        },
        club.admin.id,
      );
    }
  }

  return paginate(applyFilters(items, params), page, pageSize);
}

export async function listClubAffiliationsArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  return queryClubMemberSubscriptions(ctx.club.id, params);
}

export async function listClubSubscriptionsArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const table = await findExistingTable([
    'club_member_subscriptions',
    'club_member_subscription',
  ]);
  const items: Record<string, unknown>[] = [];

  if (table) {
    const rows = await prisma.$queryRawUnsafe<
      {
        id: bigint | number;
        user_id: bigint | number | null;
        start_date: string | Date | null;
        end_date: string | Date | null;
        subscription_name: string | null;
        amount: string | number | null;
        installments: string | number | null;
      }[]
    >(
      `SELECT id, user_id, start_date, end_date, subscription_name, amount, installments
       FROM \`${table}\` WHERE club_id = ? AND (delete_status IS NULL OR delete_status = 0)
       ORDER BY id DESC LIMIT 500`,
      ctx.club.id,
    );

    const userIds = rows.map((r) => String(r.user_id ?? '')).filter(Boolean);
    const users =
      userIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              firstName: true,
              surname: true,
              name: true,
              image: true,
            },
          })
        : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    for (const row of rows) {
      const uid = String(row.user_id ?? '');
      const user = userMap.get(uid);
      const dateStart = row.start_date ? String(row.start_date).slice(0, 10) : '';
      const rawEnd = row.end_date ? String(row.end_date).slice(0, 10) : '';
      // Date END defaults to 1 year after Date START when not set.
      const dateEnd =
        rawEnd ||
        (dateStart
          ? (() => {
              const [y, m, d] = dateStart.split('-').map((v) => Number(v));
              if (!y || !m || !d) return '';
              const dt = new Date(Date.UTC(y, m - 1, d));
              dt.setUTCFullYear(dt.getUTCFullYear() + 1);
              return dt.toISOString().slice(0, 10);
            })()
          : '');
      items.push({
        id: String(row.id),
        memberId: uid || undefined,
        userId: uid || undefined,
        name: user ? formatName(user.firstName, user.surname, user.name) : '-',
        image: user?.image ?? null,
        service: text(row.subscription_name) || '-',
        insertDate: dateStart || '-',
        dateStart: dateStart || '-',
        dateEnd: dateEnd || '-',
        value: num(row.amount),
        installment: text(row.installments) || '-',
        typology: 'Subscription',
        status: '-',
      });
    }
  }

  return paginate(applyFilters(items, params), page, pageSize);
}

async function loadLegacyProductSaleItems(
  ctx: ClubAuthContext,
): Promise<Record<string, unknown>[]> {
  const table = await findExistingTable(['archive_seles', 'archive_sele']);
  const items: Record<string, unknown>[] = [];
  if (!table) return items;
  {
    const rows = await prisma.$queryRawUnsafe<
      {
        id: bigint | number;
        user_id: bigint | number | null;
        purchase_date: string | Date | null;
        total_amount: string | number | null;
        sector: string | null;
        status: string | number | null;
        order_id: string | null;
      }[]
    >(
      `SELECT id, user_id, purchase_date, total_amount, sector, status, order_id
       FROM \`${table}\` WHERE delete_status = 0
       ORDER BY id DESC LIMIT 500`,
    );

    const userIds = rows.map((r) => String(r.user_id ?? '')).filter(Boolean);
    const users =
      userIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              firstName: true,
              surname: true,
              name: true,
              image: true,
            },
          })
        : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    for (const row of rows) {
      const uid = String(row.user_id ?? '');
      const user = userMap.get(uid);
      items.push({
        id: String(row.id),
        memberId: uid || undefined,
        userId: uid || undefined,
        name: user ? formatName(user.firstName, user.surname, user.name) : '-',
        image: user?.image ?? null,
        insertDate: row.purchase_date
          ? String(row.purchase_date).slice(0, 10)
          : '-',
        typology: 'Sellings',
        casual: text(row.sector) || text(row.order_id),
        value: num(row.total_amount),
        status: String(row.status) === '0' ? 'Paid' : 'Not paid',
      });
    }
  }
  return items;
}

export async function listUnifiedProductSales(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const productId = text(params.productId);
  const items: Record<string, unknown>[] = productId ? [] : await loadLegacyProductSaleItems(ctx);

  try {
    const procedure = await procedureService.listRecords(ctx, PROCEDURE_TYPE_CODES.PRODUCT_SALE, {
      page: 1,
      pageSize: 500,
      memberId: params.memberId,
    });
    const recordIds = procedure.items.map((row) => row.id);
    const receipts = recordIds.length
      ? await prisma.procedureReceipt.findMany({
          where: { procedureRecordId: { in: recordIds } },
          select: { procedureRecordId: true, documentNumber: true },
          orderBy: { createdAt: 'desc' },
        })
      : [];
    const invoiceByRecord = new Map<string, string>();
    for (const receipt of receipts) {
      if (receipt.documentNumber && !invoiceByRecord.has(receipt.procedureRecordId)) {
        invoiceByRecord.set(receipt.procedureRecordId, receipt.documentNumber);
      }
    }

    for (const row of procedure.items) {
      const meta = (row.metadata ?? {}) as Record<string, unknown>;
      if (productId && !metadataHasProduct(meta, productId)) continue;
      const products = Array.isArray(meta.products) ? meta.products : [];
      const purchaseLines = products
        .map((line) => {
          if (!line || typeof line !== 'object') return null;
          const item = line as Record<string, unknown>;
          const name = text(item.name);
          const quantity = num(item.quantity);
          if (!name) return null;
          return {
            name,
            quantity: quantity > 0 ? quantity : 1,
            productId: text(item.productId) || undefined,
            price: num(item.price),
          };
        })
        .filter(
          (line): line is { name: string; quantity: number; productId?: string; price: number } =>
            Boolean(line),
        );
      const productCount = num(meta.productCount) || purchaseLines.reduce((sum, line) => sum + line.quantity, 0);
      const online = text(meta.source).toLowerCase() === 'online';
      items.push({
        id: `proc-${row.id}`,
        procedureRecordId: row.id,
        memberId: row.memberId,
        userId: row.memberId,
        name: row.memberName,
        image: row.memberImage,
        insertDate: row.recordDate,
        typology: 'PURCHASE PRODUCTS',
        casual: online ? 'Shop online' : text(meta.sector) || text(meta.sectorName) || 'Shop',
        description: online ? 'Member' : 'Operator',
        course: purchaseLines[0]?.name || text(meta.productName) || '-',
        value: row.totalAmount,
        paid: row.paidAmount,
        rest: row.balanceAmount,
        number: productCount,
        purchaseLines,
        category: displaySellingNumber(meta.sellingNumber) || '-',
        service: invoiceByRecord.get(row.id) || text(meta.invoiceNumber) || '-',
        operator: online ? '-' : row.operatorName || '-',
        status: row.balanceAmount > 0 ? 'Not paid' : 'Paid',
        source: 'procedure',
      });
    }
  } catch {
    // product_sale procedure type may not be seeded yet
  }

  items.sort((a, b) =>
    String(b.insertDate).localeCompare(String(a.insertDate)),
  );
  return paginate(applyFilters(items, params), page, pageSize);
}

function sellingListStatus(record: {
  recordStatus?: string;
  balanceAmount: number;
  paidAmount: number;
  metadata: Record<string, unknown> | null;
}) {
  if (record.recordStatus === 'DELETED') return 'Cancelled';
  const marked = text(record.metadata?.orderStatus).toLowerCase() === 'completed';
  const settled = record.balanceAmount <= 0 && record.paidAmount > 0;
  return marked || settled ? 'Completed' : 'Pending';
}

function soldProductSector(sector: string | null | undefined) {
  const parts = String(sector ?? '')
    .split(/[,|/]/)
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part === 'shop' || part === 'bar' || part === 'restaurant');
  if (parts.length === 0) return 'OTHER';
  return ['shop', 'bar', 'restaurant']
    .filter((name) => parts.includes(name))
    .map((name) => name.toUpperCase())
    .join(', ');
}

export async function listProductSaleLines(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {}
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const productId = text(params.productId);
  const items: Record<string, unknown>[] = productId
    ? []
    : (await loadLegacyProductSaleItems(ctx)).map((item) => ({
        ...item,
        course: '-',
        description: '',
        typology: 'Selling',
        casual: soldProductSector(text(item.casual)),
        paid: item.value,
        rest: item.status === 'Paid' ? 0 : item.value,
        status: item.status === 'Paid' ? 'Completed' : 'Pending',
        service: '-',
        operator: '-',
      }));

  try {
    const procedure = await procedureService.listRecords(ctx, PROCEDURE_TYPE_CODES.PRODUCT_SALE, {
      page: 1,
      pageSize: 500,
      memberId: params.memberId,
      includeDeleted: true,
    });
    const recordIds = procedure.items.map((row) => row.id);
    const receipts = recordIds.length
      ? await prisma.procedureReceipt.findMany({
          where: { procedureRecordId: { in: recordIds } },
          select: { procedureRecordId: true, documentNumber: true },
          orderBy: { createdAt: 'desc' },
        })
      : [];
    const invoiceByRecord = new Map<string, string>();
    for (const receipt of receipts) {
      if (receipt.documentNumber && !invoiceByRecord.has(receipt.procedureRecordId)) {
        invoiceByRecord.set(receipt.procedureRecordId, receipt.documentNumber);
      }
    }

    const productIds = new Set<string>();
    for (const row of procedure.items) {
      const meta = (row.metadata ?? {}) as Record<string, unknown>;
      for (const line of Array.isArray(meta.products) ? meta.products : []) {
        const id = line && typeof line === 'object' ? text((line as Record<string, unknown>).productId) : '';
        if (id) productIds.add(id);
      }
    }
    const shopProducts = productIds.size
      ? await prisma.shopProduct.findMany({
          where: { id: { in: [...productIds] } },
          select: { id: true, imageUrl: true, sector: true },
        })
      : [];
    const productById = new Map(shopProducts.map((product) => [product.id, product]));

    for (const row of procedure.items) {
      const meta = (row.metadata ?? {}) as Record<string, unknown>;
      if (productId && !metadataHasProduct(meta, productId)) continue;
      const online = text(meta.source).toLowerCase() === 'online';
      const lines = (Array.isArray(meta.products) ? meta.products : [])
        .filter((line): line is Record<string, unknown> => Boolean(line) && typeof line === 'object')
        .map((line) => ({
          productId: text(line.productId),
          name: text(line.name) || '-',
          quantity: num(line.quantity) > 0 ? num(line.quantity) : 1,
          price: num(line.price),
        }));
      if (lines.length === 0) {
        lines.push({ productId: text(meta.productId), name: text(meta.productName) || '-', quantity: 1, price: row.totalAmount });
      }
      const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
      const orderTotal = row.totalAmount > 0 ? row.totalAmount : subtotal;
      // Scale line values to the record total so "Add new deadline" (extra € on
      // totalAmount) shows up in Value / Cost paid, not only in deadlines.
      const valueScale = subtotal > 0.005 ? orderTotal / subtotal : 1;
      const paidRatio = orderTotal > 0 ? row.paidAmount / orderTotal : 0;
      const restRatio = orderTotal > 0 ? row.balanceAmount / orderTotal : 0;
      const saleSector = text(meta.sector) || text(meta.sectorName);
      const customerMeta =
        meta.customer && typeof meta.customer === 'object' && !Array.isArray(meta.customer)
          ? (meta.customer as Record<string, unknown>)
          : null;
      const customerPhoto = customerMeta ? text(customerMeta.photoUrl) : '';

      lines.forEach((line, index) => {
        if (productId && line.productId !== productId) return;
        const product = productById.get(line.productId);
        const lineBase = Math.round(line.price * line.quantity * 100) / 100;
        const value = Math.round(lineBase * valueScale * 100) / 100;
        items.push({
          id: `proc-${row.id}-${index}`,
          procedureRecordId: row.id,
          memberId: row.memberId,
          userId: row.memberId,
          name: row.memberName,
          image: customerPhoto || row.memberImage,
          description: product?.imageUrl || '',
          course: line.quantity > 1 ? `${line.name} × ${line.quantity}` : line.name,
          insertDate: row.recordDate,
          typology: 'Selling',
          casual: soldProductSector(product?.sector || (saleSector.includes(' - ') ? '' : saleSector) || 'Shop'),
          value,
          paid: Math.round(value * paidRatio * 100) / 100,
          category: displaySellingNumber(meta.sellingNumber) || '-',
          service: invoiceByRecord.get(row.id) || text(meta.invoiceNumber) || '-',
          operator: online ? 'Online shop' : row.operatorName || '-',
          rest: Math.round(value * restRatio * 100) / 100,
          status: sellingListStatus(row),
          source: 'procedure',
        });
      });
    }
  } catch {
    // product_sale procedure type may not be seeded yet
  }

  items.sort((a, b) => String(b.insertDate).localeCompare(String(a.insertDate)));
  let filtered = applyFilters(items, params);
  // Archive of Sellings → "Hide paid": only rows still owing (REST > 0).
  if (params.includePaid === false) {
    filtered = filtered.filter((row) => Number(row.rest) > 0.005);
  }
  return paginate(filtered, page, pageSize);
}

export async function listLegacyProductSales(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  return listUnifiedProductSales(ctx, params);
}

export async function listAccessesArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const memberIds = await clubMemberUserIds(ctx.club.id);
  const result = await queryLegacyTableArchive(
    ['club_access_controls'],
    (row, userMap) => {
      const uid = String(row.user_id ?? '');
      if (memberIds.length > 0 && !memberIds.includes(uid)) return null;
      const user = userMap.get(uid);
      return {
        id: String(row.id),
        memberId: uid || undefined,
        userId: uid || undefined,
        name: user ? formatName(user.firstName, user.surname, user.name) : '-',
        image: user?.image ?? null,
        outcome: text(row.outcome),
        insertDate: row.date ? String(row.date).slice(0, 10) : '-',
        hour: text(row.hour) || '-',
        typology: 'Access',
      };
    },
    `SELECT id, user_id, date, hour, outcome FROM \`{table}\` ORDER BY date DESC, hour DESC LIMIT 1000`,
    [],
    params,
  );
  return result;
}

export async function listReservationsArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  return queryLegacyTableArchive(
    ['reservations'],
    (row, userMap) => {
      const uid = String(row.user_id ?? '');
      const user = userMap.get(uid);
      return {
        id: String(row.id),
        memberId: uid || undefined,
        userId: uid || undefined,
        name:
          text(row.name) ||
          (user ? formatName(user.firstName, user.surname, user.name) : '-'),
        image: user?.image ?? null,
        course: text(row.course_name) || text(row.course) || '-',
        insertDate: row.date
          ? String(row.date).slice(0, 10)
          : text(row.reservation_date).slice(0, 10) || '-',
        typology: 'Reservation',
        status: text(row.status) || '-',
      };
    },
    `SELECT id, user_id, name, course_name, course, date, reservation_date, status
     FROM \`{table}\` WHERE club_id = ? ORDER BY id DESC LIMIT 1000`,
    [ctx.club.id],
    params,
  );
}

export async function listCardAssignmentsArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const tables = [
    'card_rfidbadges_pool_allocations',
    'card_rfidbracelets_pool_allocations',
  ];
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const items: Record<string, unknown>[] = [];

  for (const candidate of tables) {
    const table = await findExistingTable([candidate]);
    if (!table) continue;
    try {
      const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT id, user_id, card_number, badge_number, assigned_date, created, modified
         FROM \`${table}\` ORDER BY id DESC LIMIT 500`,
      );
      const userIds = rows.map((r) => String(r.user_id ?? '')).filter(Boolean);
      const users = userIds.length
        ? await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              firstName: true,
              surname: true,
              name: true,
              image: true,
            },
          })
        : [];
      const userMap = new Map(users.map((u) => [u.id, u]));
      for (const row of rows) {
        const user = userMap.get(String(row.user_id ?? ''));
        items.push({
          id: `${table}-${row.id}`,
          name: user
            ? formatName(user.firstName, user.surname, user.name)
            : '-',
          image: user?.image ?? null,
          casual: text(row.card_number) || text(row.badge_number) || '-',
          insertDate: row.assigned_date
            ? String(row.assigned_date).slice(0, 10)
            : row.created
              ? String(row.created).slice(0, 10)
              : '-',
          typology: table.includes('bracelet') ? 'Bracelet' : 'Badge',
        });
      }
    } catch {
      // skip table variant
    }
  }

  return paginate(applyFilters(items, params), page, pageSize);
}

export async function listEventsArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  return queryLegacyTableArchive(
    ['events'],
    (row) => ({
      id: String(row.id),
      name: text(row.title) || text(row.name) || text(row.event_name) || '-',
      insertDate: row.date
        ? String(row.date).slice(0, 10)
        : row.start_date
          ? String(row.start_date).slice(0, 10)
          : '-',
      typology: text(row.typology) || text(row.event_type) || 'Event',
      casual: text(row.description) || '-',
      status: text(row.status) || '-',
    }),
    `SELECT id, title, name, event_name, date, start_date, typology, event_type, description, status
     FROM \`{table}\` WHERE club_id = ? OR user_id = ? ORDER BY id DESC LIMIT 1000`,
    [ctx.club.id, ctx.userId],
    params,
  );
}

export async function listPollsArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  return queryLegacyTableArchive(
    ['polls'],
    (row) => ({
      id: String(row.id),
      name: text(row.question) || text(row.title) || text(row.name) || '-',
      insertDate: row.created
        ? String(row.created).slice(0, 10)
        : row.start_date
          ? String(row.start_date).slice(0, 10)
          : '-',
      typology: 'Poll',
      status: text(row.status) || '-',
    }),
    `SELECT id, question, title, name, created, start_date, status
     FROM \`{table}\` WHERE club_id = ? OR user_id = ? ORDER BY id DESC LIMIT 1000`,
    [ctx.club.id, ctx.userId],
    params,
  );
}

export async function listMarketingContactsArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  return queryLegacyTableArchive(
    ['club_setting_contacts', 'club_setting_contact'],
    (row) => ({
      id: String(row.id),
      name: text(row.name) || text(row.contact_name) || '-',
      casual: text(row.email) || text(row.phone) || '-',
      insertDate: row.created ? String(row.created).slice(0, 10) : '-',
      typology: text(row.contact_type) || 'Marketing',
    }),
    `SELECT id, name, contact_name, email, phone, contact_type, created
     FROM \`{table}\` WHERE club_id = ? ORDER BY id DESC LIMIT 1000`,
    [ctx.club.id],
    params,
  );
}

export async function listAlertsAssignedArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const tables = [
    'member_alert_users',
    'panel_control_alerts',
    'automatic_alerts',
  ];
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const items: Record<string, unknown>[] = [];

  for (const candidate of tables) {
    const table = await findExistingTable([candidate]);
    if (!table) continue;
    try {
      const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT id, user_id, member_id, alert_type, title, message, created, date
         FROM \`${table}\` ORDER BY id DESC LIMIT 400`,
      );
      const userIds = rows
        .flatMap((r) => [String(r.user_id ?? ''), String(r.member_id ?? '')])
        .filter(Boolean);
      const users = userIds.length
        ? await prisma.user.findMany({
            where: { id: { in: Array.from(new Set(userIds)) } },
            select: {
              id: true,
              firstName: true,
              surname: true,
              name: true,
              image: true,
            },
          })
        : [];
      const userMap = new Map(users.map((u) => [u.id, u]));
      for (const row of rows) {
        const uid = String(row.user_id ?? row.member_id ?? '');
        const user = userMap.get(uid);
        items.push({
          id: `${table}-${row.id}`,
          name: user
            ? formatName(user.firstName, user.surname, user.name)
            : text(row.title) || '-',
          image: user?.image ?? null,
          casual: text(row.message) || text(row.alert_type) || '-',
          insertDate: row.date
            ? String(row.date).slice(0, 10)
            : row.created
              ? String(row.created).slice(0, 10)
              : '-',
          typology: 'Alert',
        });
      }
    } catch {
      // column mismatch on legacy table
    }
  }

  return paginate(applyFilters(items, params), page, pageSize);
}

export async function listAdvertisingCampaignsArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  return queryLegacyTableArchive(
    ['campaigns'],
    (row) => ({
      id: String(row.id),
      name: text(row.name) || text(row.title) || '-',
      insertDate: row.start_date ? String(row.start_date).slice(0, 10) : '-',
      dateEnd: row.end_date ? String(row.end_date).slice(0, 10) : '-',
      typology: 'Campaign',
      status: text(row.status) || '-',
    }),
    `SELECT id, name, title, start_date, end_date, status
     FROM \`{table}\` WHERE club_id = ? OR user_id = ? ORDER BY id DESC LIMIT 1000`,
    [ctx.club.id, ctx.userId],
    params,
  );
}

export async function listStaffQueriesArchive(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  return queryLegacyTableArchive(
    ['supportcontactmails', 'supportcontactmail'],
    (row, userMap) => {
      const user = userMap.get(String(row.user_id ?? ''));
      return {
        id: String(row.id),
        name: user
          ? formatName(user.firstName, user.surname, user.name)
          : text(row.name) || '-',
        image: user?.image ?? null,
        casual: text(row.subject) || text(row.message) || '-',
        insertDate: row.created
          ? String(row.created).slice(0, 10)
          : row.date
            ? String(row.date).slice(0, 10)
            : '-',
        typology: 'Staff query',
        status: text(row.status) || '-',
      };
    },
    `SELECT id, user_id, name, subject, message, created, date, status
     FROM \`{table}\` WHERE club_id = ? OR user_id = ? ORDER BY id DESC LIMIT 1000`,
    [ctx.club.id, ctx.userId],
    params,
  );
}

export async function listCashMovements(
  ctx: ClubAuthContext,
  direction: 'all' | 'IN' | 'OUT',
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const items: Record<string, unknown>[] = [];

  async function pushPayments(procedureType: string, idPrefix: string) {
    const payments = await procedureService
      .listPayments(ctx, procedureType, { page: 1, pageSize: 500 })
      .catch(() => ({
        items: [] as Awaited<
          ReturnType<typeof procedureService.listPayments>
        >['items'],
      }));
    for (const p of payments.items) {
      const baseDirection = p.direction ?? getProcedureDirection(procedureType);
      const cashDirection =
        p.amount < 0 ? (baseDirection === 'IN' ? 'OUT' : 'IN') : baseDirection;
      if (direction !== 'all' && cashDirection !== direction) continue;
      items.push({
        id: `${idPrefix}${p.id}`,
        paymentId: p.id,
        procedureRecordId: p.procedureRecordId,
        procedureType,
        name: p.memberName,
        typology: p.typology,
        service: p.serviceName,
        insertDate: p.paymentDate,
        paid: Math.abs(p.amount),
        rest: p.residualDebt,
        value: p.originalDebt,
        direction: cashDirection,
        cancelled: Boolean(p.cancelledAt),
        reversalOfId: p.reversalOfId,
        payMod: p.payMode,
        casual: p.notes,
        operator: p.operatorName,
      });
    }
  }

  await pushPayments(PROCEDURE_TYPE_CODES.SERVICE_SALE, 'in-');
  await pushPayments(PROCEDURE_TYPE_CODES.PRODUCT_SALE, 'pin-');
  await pushPayments(PROCEDURE_TYPE_CODES.MEMBER_DEBT, 'mdin-');
  await pushPayments(PROCEDURE_TYPE_CODES.MEMBERSHIP, 'min-');
  await pushPayments(PROCEDURE_TYPE_CODES.COURSE_SUBSCRIPTION, 'cin-');
  await pushPayments(PROCEDURE_TYPE_CODES.EVENT_SUBSCRIPTION, 'evin-');
  await pushPayments(PROCEDURE_TYPE_CODES.MEMBER_CREDIT, 'mcout-');
  await pushPayments(PROCEDURE_TYPE_CODES.EXPENSE, 'out-');

  // To-be-verified payments stay out of Cash movements
  // until confirmed (Archive of Payments still lists them).
  const cashPaymentIds = items
    .map((row) => String(row.paymentId ?? ''))
    .filter(Boolean);
  const unverifiedCash = await loadToBeVerifiedPaymentIds(cashPaymentIds);
  if (unverifiedCash.size > 0) {
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const pid = String(items[i]?.paymentId ?? '');
      if (pid && unverifiedCash.has(pid)) items.splice(i, 1);
    }
  }

  // Attach money-transfer summary; show bank name in the Operator column when present.
  const cashMt = await loadMoneyTransferSummaries(
    items.map((row) => String(row.paymentId ?? '')).filter(Boolean),
  );
  for (const row of items) {
    const mt = cashMt.get(String(row.paymentId ?? ''));
    if (!mt) continue;
    row.moneyTransfer = mt;
    if (mt.bankName) row.operator = mt.bankName;
  }

  if (direction === 'all' || direction === 'OUT') {
    try {
      const { listStaffArchiveCash } =
        await import('@/lib/club/clubStaffAdminService');
      const staffCash = await listStaffArchiveCash({
        kind: ctx.workspaceKind === 'team' ? 'team' : 'club',
        id: ctx.club.id,
        name: ctx.club.name,
      });
      // Staff remunerations = Payments OUT (also listed under Staff Profile → Remunerations).
      items.push(...staffCash);
    } catch (err) {
      console.error('listCashMovements: staff remunerations unavailable', err);
    }
  }

  if (direction === 'all' || direction === 'IN') {
    try {
      const { listSponsorArchiveCash } =
        await import('@/lib/club/sponsors/sponsorService');
      const sponsorCash = await listSponsorArchiveCash({
        kind: ctx.workspaceKind === 'team' ? 'team' : 'club',
        id: ctx.club.id,
      });
      items.push(...sponsorCash);
    } catch {
      /* sponsor tables may be unavailable */
    }
    try {
      const { listEventArchiveCash } =
        await import('@/lib/club/events/eventService');
      const eventCash = await listEventArchiveCash({
        kind: ctx.workspaceKind === 'team' ? 'team' : 'club',
        id: ctx.club.id,
      });
      items.push(...eventCash);
    } catch {
      /* event tables may be unavailable */
    }
  }

  if (direction === 'all' || direction === 'OUT') {
    try {
      const { listAdvSpaceArchiveCash } = await import(
        '@/lib/club/advSpaces/advSpaceService'
      );
      const advCash = await listAdvSpaceArchiveCash({
        kind: ctx.workspaceKind === 'team' ? 'team' : 'club',
        id: ctx.club.id,
      });
      items.push(...advCash);
    } catch {
      /* adv tables may be unavailable */
    }
  }

  if (direction === 'all' || direction === 'IN') {
    try {
      const online = await prisma.$queryRawUnsafe<
        Array<{
          id: string;
          member_name: string;
          description: string;
          amount_eur: number | string;
          provider: string;
          paid_at: Date | string | null;
        }>
      >(
        `SELECT id, member_name, description, amount_eur, provider, paid_at
         FROM club_member_online_payments
         WHERE entity_id = ? AND status = 'paid'
           AND (settlement_json IS NULL OR settlement_json = '')
         ORDER BY paid_at DESC
         LIMIT 500`,
        ctx.club.id,
      );
      for (const row of online) {
        const paidAt =
          row.paid_at instanceof Date
            ? row.paid_at
            : row.paid_at
              ? new Date(row.paid_at)
              : null;
        const insertDate =
          paidAt && !Number.isNaN(paidAt.getTime())
            ? `${paidAt.getFullYear()}-${String(paidAt.getMonth() + 1).padStart(2, '0')}-${String(paidAt.getDate()).padStart(2, '0')}`
            : '-';
        items.push({
          id: `online-${row.id}`,
          name: row.member_name || '-',
          typology: 'Payment',
          service: row.description || '-',
          insertDate,
          paid: Number(row.amount_eur) || 0,
          direction: 'IN',
          payMod: row.provider === 'paypal' ? 'PayPal' : 'Credit card',
          casual: row.description || '',
          operator: 'Online',
        });
      }
    } catch {
      /* The online-payment table is created the first time a pay link is sent. */
    }
  }

  items.sort((a, b) =>
    String(b.insertDate).localeCompare(String(a.insertDate)),
  );
  return paginate(applyFilters(items, params), page, pageSize);
}

function firstExistingColumn(
  columns: Set<string>,
  candidates: readonly string[],
): string | null {
  return candidates.find((candidate) => columns.has(candidate)) ?? null;
}

function historicalColumnValue(
  row: Record<string, unknown>,
  candidates: readonly string[],
): unknown {
  for (const candidate of candidates) {
    if (row[candidate] !== undefined && row[candidate] !== null) {
      return row[candidate];
    }
  }
  return null;
}

export async function listCreditHistorical(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const table = await findExistingTable(['insert_credit']);
  if (!table) return paginate([], page, pageSize);

  const columns = await prisma.$queryRawUnsafe<{ Field: string }[]>(
    `SHOW COLUMNS FROM \`${table}\``,
  );
  const columnNames = new Set(columns.map((column) => column.Field));
  const clubColumn = firstExistingColumn(columnNames, ['club_id', 'clubId']);
  const dateColumn = firstExistingColumn(columnNames, [
    'created',
    'modified',
    'insert_date',
    'insertDate',
    'date',
  ]);
  const where = clubColumn ? ` WHERE ${clubColumn} = ?` : '';
  const order = dateColumn ? ` ORDER BY ${dateColumn} DESC` : ' ORDER BY id DESC';
  const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
    `SELECT * FROM \`${table}\`${where}${order} LIMIT 500`,
    ...(clubColumn ? [ctx.club.id] : []),
  );

  const memberIds = rows
    .map((row) =>
      String(historicalColumnValue(row, ['user_id', 'member_id', 'memberId']) ?? ''),
    )
    .filter(Boolean);
  const users = memberIds.length
    ? await prisma.user.findMany({
        where: { id: { in: Array.from(new Set(memberIds)) } },
        select: { id: true, firstName: true, surname: true, name: true, image: true },
      })
    : [];
  const operatorIds = rows
    .map((row) =>
      String(historicalColumnValue(row, ['operator_id', 'operatorId']) ?? ''),
    )
    .filter(Boolean);
  const operators = operatorIds.length
    ? await prisma.user.findMany({
        where: { id: { in: Array.from(new Set(operatorIds)) } },
        select: { id: true, firstName: true, surname: true, name: true },
      })
    : [];
  const userMap = new Map(users.map((user) => [user.id, user]));
  const operatorMap = new Map(operators.map((operator) => [operator.id, operator]));

  const items = rows.map((row) => {
    const memberId = String(
      historicalColumnValue(row, ['user_id', 'member_id', 'memberId']) ?? '',
    );
    const operatorId = String(
      historicalColumnValue(row, ['operator_id', 'operatorId']) ?? '',
    );
    const member = userMap.get(memberId);
    const operator = operatorMap.get(operatorId);
    const added = historicalColumnValue(row, [
      'value_in',
      'valueIn',
      'pay',
      'value',
    ]);
    const currentVoucher = historicalColumnValue(row, [
      'credit_available',
      'creditAvailable',
      'last_annotations',
      'lastAnnotations',
    ]);
    const date = historicalColumnValue(row, [
      'created',
      'modified',
      'insert_date',
      'insertDate',
      'date',
    ]);
    return {
      id: String(row.id ?? ''),
      memberId,
      image: member?.image ?? null,
      name: member ? formatName(member.firstName, member.surname, member.name) : '-',
      typology: historicalColumnValue(row, ['typology', 'type']) ?? 'Credit voucher',
      section: historicalColumnValue(row, [
        'section_course',
        'sectionCourse',
        'section',
        'course',
        'sector',
      ]) ?? 'Credit loaded',
      operator: operator
        ? formatName(operator.firstName, operator.surname, operator.name)
        : '-',
      date: date ? String(date).slice(0, 10) : '-',
      dateIso:
        date instanceof Date
          ? date.toISOString().slice(0, 10)
          : String(date ?? '').slice(0, 10),
      insertDate: date ? String(date).slice(0, 10) : '',
      valueIn: num(added),
      currentVoucher: num(currentVoucher ?? added),
      category: historicalColumnValue(row, ['category']) ?? 'Credit',
      description: historicalColumnValue(row, [
        'description',
        'annotations',
        'last_annotations',
        'lastAnnotations',
      ]) ?? '-',
    };
  });

  return paginate(applyFilters(items, params), page, pageSize);
}

export async function listCreditPayments(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const items: Record<string, unknown>[] = [];

  if (!params.memberId) return paginate([], page, pageSize);

  const ledgers = await prisma.$queryRawUnsafe<
    Array<{
      registrationAssigned: number | string | null;
      membershipAssigned: number | string | null;
      subscriptionAssigned: number | string | null;
    }>
  >(
    `SELECT registrationAssigned, membershipAssigned, subscriptionAssigned
     FROM club_member_credit_ledgers
     WHERE clubId = ? AND memberUserId = ?
     LIMIT 1`,
    ctx.club.id,
    params.memberId,
  ).catch(() => [] as Array<{ registrationAssigned: number | string | null; membershipAssigned: number | string | null; subscriptionAssigned: number | string | null }>);
  const ledger = ledgers[0];
  const currentVoucher = ledger
    ? num(ledger.registrationAssigned) +
      num(ledger.membershipAssigned) +
      num(ledger.subscriptionAssigned)
    : 0;

  const member = await prisma.user.findUnique({
    where: { id: params.memberId },
    select: { id: true, firstName: true, surname: true, name: true, image: true },
  });

  const deskRows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      amount: number | string;
      paymentDate: Date | string;
      notes: string | null;
      metadata: unknown;
    }>
  >(
    `SELECT pp.id AS id, pp.amount AS amount, pp.paymentDate AS paymentDate,
            pp.notes AS notes, pr.metadata AS metadata
     FROM procedure_payments pp
     INNER JOIN procedure_records pr ON pr.id = pp.procedureRecordId
     WHERE pr.clubId = ? AND pr.memberId = ? AND pp.payMode = 'credit_voucher'
       AND pp.cancelledAt IS NULL
       AND (? IS NULL OR pp.paymentDate >= ?)
       AND (? IS NULL OR pp.paymentDate <= ?)
     ORDER BY pp.paymentDate DESC, pp.createdAt DESC
     LIMIT 500`,
    ctx.club.id,
    params.memberId,
    params.fromDate ?? null,
    params.fromDate ?? null,
    params.toDate ?? null,
    params.toDate ?? null,
  ).catch(() => [] as Array<{ id: string; amount: number | string; paymentDate: Date | string; notes: string | null; metadata: unknown }>);

  for (const row of deskRows) {
    const date = row.paymentDate instanceof Date
      ? row.paymentDate
      : row.paymentDate
        ? new Date(String(row.paymentDate))
        : null;
    let description = row.notes ? String(row.notes) : '';
    if (!description) {
      try {
        const metadata = typeof row.metadata === 'string'
          ? JSON.parse(row.metadata)
          : row.metadata;
        if (metadata && typeof metadata === 'object') {
          const data = metadata as Record<string, unknown>;
          description = String(data.serviceName ?? data.description ?? data.notes ?? '');
        }
      } catch {
        description = '';
      }
    }
    items.push({
      id: String(row.id),
      memberId: params.memberId,
      name: member ? formatName(member.firstName, member.surname, member.name) : params.memberId,
      image: member?.image ?? null,
      date: date && !Number.isNaN(date.getTime())
        ? date.toISOString().slice(0, 10)
        : '-',
      dateIso: date && !Number.isNaN(date.getTime())
        ? date.toISOString().slice(0, 10)
        : '',
      description: description || '-',
      paid: num(row.amount),
      currentVoucher,
      info: 'Payment made with credit voucher',
    });
  }

  try {
    const onlineRows = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        member_user_id: string;
        member_name: string;
        description: string;
        paid_at: Date | string | null;
        settlement_json: string | null;
      }>
    >(
      `SELECT id, member_user_id, member_name, description, paid_at, settlement_json
       FROM club_member_online_payments
       WHERE entity_id = ? AND member_user_id = ? AND status = 'paid'
         AND settlement_json IS NOT NULL
         AND (? IS NULL OR paid_at >= ?)
         AND (? IS NULL OR paid_at <= ?)
       ORDER BY paid_at DESC
       LIMIT 500`,
      ctx.club.id,
      params.memberId,
      params.fromDate ?? null,
      params.fromDate ?? null,
      params.toDate ?? null,
      params.toDate ?? null,
    );
    for (const row of onlineRows) {
      let settlement: Record<string, unknown> | null = null;
      try {
        settlement = JSON.parse(String(row.settlement_json ?? '{}')) as Record<string, unknown>;
      } catch {
        settlement = null;
      }
      const credits = settlement?.credits;
      if (!credits || typeof credits !== 'object') continue;
      const spent = num((credits as Record<string, unknown>).spent);
      if (spent <= 0) continue;
      const date = row.paid_at instanceof Date
        ? row.paid_at
        : row.paid_at
          ? new Date(String(row.paid_at))
          : null;
      items.push({
        id: String(row.id),
        memberId: row.member_user_id,
        name: row.member_name,
        image: member?.image ?? null,
        date: date && !Number.isNaN(date.getTime())
          ? date.toISOString().slice(0, 10)
          : '-',
        dateIso: date && !Number.isNaN(date.getTime())
          ? date.toISOString().slice(0, 10)
          : '',
        description: row.description ? String(row.description) : '-',
        paid: spent,
        currentVoucher,
        info: 'Payment made with member credit',
      });
    }
  } catch {
    // The online-payment table is optional and may not exist.
  }

  items.sort((a, b) => String(b.dateIso).localeCompare(String(a.dateIso)));
  return paginate(applyFilters(items, params), page, pageSize);
}

export async function listInsertCredits(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const historicalTable = await findExistingTable(['insert_credit']);
  const currentTable = await findExistingTable(['insert_credits']);
  const items: Record<string, unknown>[] = [];

  const currentBalances = new Map<string, number>();
  if (currentTable) {
    const currentRows = await prisma.$queryRawUnsafe<
      { user_id: string | number | null; credit_available: string | number | null }[]
    >(
      `SELECT user_id, credit_available FROM \`${currentTable}\`
       WHERE club_id = ?`,
      ctx.club.id,
    );
    for (const row of currentRows) {
      const memberId = String(row.user_id ?? '');
      if (memberId) currentBalances.set(memberId, num(row.credit_available));
    }
  }

  if (historicalTable) {
    const rows = await prisma.$queryRawUnsafe<
      {
        id: bigint | number;
        user_id: string | number | null;
        value_in: string | number | null;
        credit_available: string | number | null;
        created: string | Date | null;
        modified: string | Date | null;
        description: string | null;
      }[]
    >(
      `SELECT id, user_id, value_in, credit_available, created, modified, description
       FROM \`${historicalTable}\` WHERE club_id = ?
       ORDER BY created DESC, modified DESC LIMIT 500`,
      ctx.club.id,
    );

    const grouped = new Map<
      string,
      {
        id: string;
        valueIn: number;
        residual: number;
        insertDate: string;
        description: string;
      }
    >();
    for (const row of rows) {
      const memberId = String(row.user_id ?? '');
      if (!memberId) continue;
      const date = row.created ?? row.modified;
      const dateText = date ? String(date).slice(0, 10) : '';
      const existing = grouped.get(memberId);
      if (existing) {
        existing.valueIn = roundMoney(existing.valueIn + num(row.value_in));
        if (!existing.description && row.description) {
          existing.description = String(row.description);
        }
      } else {
        grouped.set(memberId, {
          id: memberId,
          valueIn: num(row.value_in),
          residual: num(row.credit_available),
          insertDate: dateText,
          description: row.description ? String(row.description) : '',
        });
      }
    }

    const memberIds = [...grouped.keys()];
    const users = memberIds.length
      ? await prisma.user.findMany({
          where: { id: { in: memberIds } },
          select: { id: true, firstName: true, surname: true, name: true, image: true },
        })
      : [];
    const userMap = new Map(users.map((user) => [user.id, user]));

    for (const [memberId, summary] of grouped) {
      const member = userMap.get(memberId);
      items.push({
        id: summary.id,
        memberId,
        name: member
          ? formatName(member.firstName, member.surname, member.name)
          : '-',
        image: member?.image ?? null,
        valueIn: summary.valueIn,
        residual: currentBalances.get(memberId) ?? summary.residual,
        insertDate: summary.insertDate,
        description: summary.description || '-',
      });
    }
  } else if (currentTable) {
    const rows = await prisma.$queryRawUnsafe<
      {
        id: bigint | number;
        user_id: string | number | null;
        credit_available: string | number | null;
        last_annotations: string | number | null;
        modified: string | Date | null;
      }[]
    >(
      `SELECT id, user_id, credit_available, last_annotations, modified
       FROM \`${currentTable}\` WHERE club_id = ? ORDER BY modified DESC LIMIT 500`,
      ctx.club.id,
    );
    const userIds = rows.map((row) => String(row.user_id ?? '')).filter(Boolean);
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: Array.from(new Set(userIds)) } },
          select: { id: true, firstName: true, surname: true, name: true, image: true },
        })
      : [];
    const userMap = new Map(users.map((user) => [user.id, user]));
    for (const row of rows) {
      const memberId = String(row.user_id ?? '');
      const member = userMap.get(memberId);
      items.push({
        id: String(row.id),
        memberId,
        name: member
          ? formatName(member.firstName, member.surname, member.name)
          : '-',
        image: member?.image ?? null,
        valueIn: num(row.last_annotations),
        residual: num(row.credit_available),
        insertDate: row.modified ? String(row.modified).slice(0, 10) : '',
        description: '-',
      });
    }
  }

  return paginate(applyFilters(items, params), page, pageSize);
}

const UNIFIED_PROCEDURE_TYPES = [
  PROCEDURE_TYPE_CODES.SERVICE_SALE,
  PROCEDURE_TYPE_CODES.PRODUCT_SALE,
  PROCEDURE_TYPE_CODES.EXPENSE,
  PROCEDURE_TYPE_CODES.MEMBER_DEBT,
  PROCEDURE_TYPE_CODES.MEMBERSHIP,
  PROCEDURE_TYPE_CODES.COURSE_SUBSCRIPTION,
  PROCEDURE_TYPE_CODES.MEMBER_CREDIT,
  PROCEDURE_TYPE_CODES.EVENT_SUBSCRIPTION,
] as const;

const UNIFIED_DEADLINE_PROCEDURE_TYPES = [
  ...UNIFIED_PROCEDURE_TYPES,
  PROCEDURE_TYPE_CODES.MEMBER_CREDIT,
] as const;

type UnifiedDeadlineRecord = Awaited<
  ReturnType<typeof procedureService.listRecords>
>['items'][number];

/** One row per procedure record, with the record's own totals. */
function deadlineRecordRow(
  procedureType: string,
  r: UnifiedDeadlineRecord,
): Record<string, unknown> {
  const meta = r.metadata ?? {};
  // Product deadlines: show selling number — not the long product-name list.
  const primary =
    procedureType === PROCEDURE_TYPE_CODES.PRODUCT_SALE
      ? displaySellingNumber(meta.sellingNumber) || '-'
      : String(
          meta.serviceName ??
            meta.productName ??
            meta.expenseName ??
            meta.debtLabel ??
            meta.eventName ??
            '',
        ).trim() || '-';
  const subscriber = procedureSubscriber(meta);
  const secondary = String(meta.sectorName ?? meta.typologyName ?? '').trim() || '';
  const purchaseLines = Array.isArray(meta.products)
    ? meta.products.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return [];
        const line = entry as Record<string, unknown>;
        const name = String(line.name ?? '').trim();
        if (!name) return [];
        return [
          {
            name,
            quantity: Math.max(1, Math.floor(Number(line.quantity) || 1)),
            price: Number.isFinite(Number(line.price)) ? Number(line.price) : undefined,
          },
        ];
      })
    : [];
  const recurrence = meta.expenseRecurrence;
  const isScheduledExpense =
    recurrence !== null &&
    typeof recurrence === 'object' &&
    !Array.isArray(recurrence) &&
    (recurrence as Record<string, unknown>).enabled === true &&
    meta.recurrentActivated !== true;
  return {
    id: r.id,
    userId: r.memberId,
    memberId: r.memberId,
    name: r.memberName,
    image: subscriber ? null : r.memberImage,
    email: subscriber?.email || undefined,
    subscriberEmail: subscriber?.email || undefined,
    typology: procedureTypologyFor(procedureType, meta),
    procedureType,
    direction:
      procedureType === PROCEDURE_TYPE_CODES.EXPENSE
        ? String(meta.expenseDirection ?? '').trim().toUpperCase() === 'IN'
          ? 'IN'
          : 'OUT'
        : getProcedureDirection(procedureType),
    expenseDirection:
      procedureType === PROCEDURE_TYPE_CODES.EXPENSE &&
      String(meta.expenseDirection ?? '').trim().toUpperCase() === 'IN'
        ? 'IN'
        : procedureType === PROCEDURE_TYPE_CODES.EXPENSE
          ? 'OUT'
          : undefined,
    isRecurringOccurrence:
      procedureType === PROCEDURE_TYPE_CODES.EXPENSE &&
      meta.isRecurringOccurrence === true,
    isRecurrent:
      procedureType === PROCEDURE_TYPE_CODES.EXPENSE &&
      (meta.isRecurringOccurrence === true || isScheduledExpense),
    procedureRecordId: r.id,
    service: primary,
    category:
      procedureType === PROCEDURE_TYPE_CODES.PRODUCT_SALE ? primary : undefined,
    purchaseLines:
      procedureType === PROCEDURE_TYPE_CODES.PRODUCT_SALE ? purchaseLines : undefined,
    course: secondary || undefined,
    insertDate: r.recordDate,
    // Full timestamp — Archive of Deadlines default order is creation of the record.
    createdAt: r.createdAt,
    expirationDate: r.dueDate ?? r.recordDate,
    value: r.totalAmount,
    paid: r.paidAmount,
    rest: r.balanceAmount,
    casual: r.notes ?? '',
    operator: r.operatorName,
    dateEnd: r.lastPaymentDate,
  };
}

/** Records created before deadlines were split still owe their balance as a single deadline. */
function recordAsSingleInstallment(r: UnifiedDeadlineRecord): InstallmentDto {
  return {
    id: `${r.id}-record`,
    procedureRecordId: r.id,
    paid: r.paidAmount,
    balance: r.balanceAmount,
    paymentDate: r.recordDate,
    expireDate: r.dueDate,
    createdAt: r.createdAt,
    description: null,
  };
}

/**
 * "Display every deadlines": one row per installment, matching the Deadlines list of the payment
 * form — each row carries that deadline's own expire date, amount and rest.
 */
function deadlineInstallmentRows(
  procedureType: string,
  r: UnifiedDeadlineRecord,
  installments: InstallmentDto[],
  includePaid: boolean,
): Record<string, unknown>[] {
  const base = deadlineRecordRow(procedureType, r);
  const source =
    installments.length > 0
      ? projectInstallmentsOnBalance(installments, r.balanceAmount)
      : [recordAsSingleInstallment(r)];

  const rows = source.map((inst, index) => ({
    ...base,
    id: inst.id,
    deadlineNo: `${index + 1} of ${source.length}`,
    expirationDate: inst.expireDate ?? inst.paymentDate,
    expireAt: inst.createdAt,
    createdAt: base.createdAt || inst.createdAt,
    value: Math.round((inst.paid + inst.balance) * 100) / 100,
    paid: inst.paid,
    rest: inst.balance,
    casual: inst.description ?? base.casual,
  }));

  if (includePaid) return rows;
  const open = rows.filter((row) => row.rest > 0.005);
  // Never let a record that still owes money vanish because its installments drifted.
  return open.length > 0 || r.balanceAmount <= 0.005 ? open : rows;
}

/** Archives menu: all typologies in one Deadlines list. */
export async function listUnifiedDeadlines(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams & {
    includePaid?: boolean;
    expandDeadlines?: boolean;
  } = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const records: { procedureType: string; record: UnifiedDeadlineRecord }[] =
    [];

  const procedureTypes = params.procedureType
    ? UNIFIED_DEADLINE_PROCEDURE_TYPES.filter(
        (type) => type === params.procedureType,
      )
    : UNIFIED_DEADLINE_PROCEDURE_TYPES;

  for (const procedureType of procedureTypes) {
    const res = await procedureService
      .listRecords(
        ctx,
        procedureType,
        {
          page: 1,
          pageSize: 500,
          memberId: params.memberId,
          recordId: params.recordId,
        },
        { onlyWithBalance: !params.includePaid },
      )
      .catch(() => ({ items: [] as UnifiedDeadlineRecord[] }));

    for (const record of res.items) records.push({ procedureType, record });
  }

  const installmentsByRecord = params.expandDeadlines
    ? await listInstallmentsForRecords(records.map((r) => r.record.id))
    : new Map<string, InstallmentDto[]>();

  const items: Record<string, unknown>[] = [];
  for (const { procedureType, record } of records) {
    if (!params.expandDeadlines) {
      items.push(deadlineRecordRow(procedureType, record));
      continue;
    }
    items.push(
      ...deadlineInstallmentRows(
        procedureType,
        record,
        installmentsByRecord.get(record.id) ?? [],
        Boolean(params.includePaid),
      ),
    );
  }

  const sponsorViewSelected =
    params.procedureType === 'sponsor_advertising';
  const sponsorIncludedInView =
    !params.procedureType || sponsorViewSelected;

  if (
    params.direction !== 'OUT' &&
    (sponsorIncludedInView || sponsorViewSelected)
  ) {
    try {
      const { listSponsorArchiveDeadlines } =
        await import('@/lib/club/sponsors/sponsorService');
      let sponsorDeadlines = await listSponsorArchiveDeadlines({
        kind: ctx.workspaceKind === 'team' ? 'team' : 'club',
        id: ctx.club.id,
      });
      if (!params.includePaid) {
        sponsorDeadlines = sponsorDeadlines.filter(
          (row) => Number(row.rest) > 0.005,
        );
      }
      items.push(...sponsorDeadlines);
    } catch {
      /* sponsor tables may be unavailable */
    }
  }

  /** ADV capacity bought from Movesbook = club expense OUT (never mixed with sponsor IN). */
  const advViewSelected = params.procedureType === 'adv_space_purchase';
  const advIncludedInView = !params.procedureType || advViewSelected;
  if (params.direction !== 'IN' && (advIncludedInView || advViewSelected)) {
    try {
      const { listAdvSpaceArchiveDeadlines } = await import(
        '@/lib/club/advSpaces/advSpaceService'
      );
      let advDeadlines = await listAdvSpaceArchiveDeadlines({
        kind: ctx.workspaceKind === 'team' ? 'team' : 'club',
        id: ctx.club.id,
      });
      if (!params.includePaid) {
        advDeadlines = advDeadlines.filter((row) => Number(row.rest) > 0.005);
      }
      items.push(...advDeadlines);
    } catch {
      /* adv tables may be unavailable */
    }
  }

  // Open pay links: show "Pending by PayPal" / "Pending by link sent" in Last payment.
  try {
    const { pendingOnlineLabelsForRecords } = await import('@/lib/club/memberOnlinePayments');
    const idsForLookup = [
      ...new Set(
        items
          .map((row) => String(row.procedureRecordId ?? row.id ?? ''))
          .filter((id) => id && !String(id).includes('-inst-')),
      ),
    ];
    const pending = await pendingOnlineLabelsForRecords(ctx.club.id, idsForLookup);
    if (pending.size > 0) {
      for (const row of items) {
        const recordId = String(row.procedureRecordId ?? row.id ?? '');
        const label = recordId ? pending.get(recordId) : undefined;
        if (label) row.dateEnd = label;
      }
    }
  } catch {
    /* online payments table may be unavailable */
  }

  // Default: newest record creation first (Fed: sort by date creation of the record).
  // `orderBy: old` in applyFilters reverses this list.
  const createdAtMs = (row: Record<string, unknown>) => {
    const raw = String(row.createdAt ?? row.expireAt ?? '');
    const fromTs = Date.parse(raw);
    if (!Number.isNaN(fromTs)) return fromTs;
    const day = String(row.insertDate ?? '');
    const fromDay = Date.parse(day);
    return Number.isNaN(fromDay) ? 0 : fromDay;
  };
  items.sort((a, b) => {
    const delta = createdAtMs(b) - createdAtMs(a);
    if (delta !== 0) return delta;
    return String(b.insertDate ?? '').localeCompare(String(a.insertDate ?? ''));
  });

  // All deadlines IN / OUT and Hide Deadlines IN / OUT must drop the other side's rows.
  const directionFiltered =
    params.direction === 'IN' || params.direction === 'OUT'
      ? items.filter((row) => row.direction === params.direction)
      : items;

  return paginate(applyFilters(directionFiltered, params), page, pageSize);
}

/** Archives menu: all typologies in one Payments list. */
export async function listUnifiedPayments(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const items: Record<string, unknown>[] = [];

  for (const procedureType of UNIFIED_PROCEDURE_TYPES) {
    const res = await procedureService
      .listPayments(ctx, procedureType, {
        page: 1,
        pageSize: 500,
        memberId: params.memberId,
        recordId: params.recordId,
      })
      .catch(() => ({
        items: [] as Awaited<
          ReturnType<typeof procedureService.listPayments>
        >['items'],
      }));

    for (const p of res.items) {
      const direction = p.direction ?? getProcedureDirection(procedureType);
      items.push({
        id: p.id,
        userId: p.memberId,
        memberId: p.memberId,
        procedureRecordId: p.procedureRecordId,
        procedureType,
        name: p.memberName,
        typology: p.typology,
        service: p.serviceName ?? '-',
        insertDate: p.paymentDate,
        paid: p.amount,
        direction,
        paymentIn: direction === 'IN' ? p.amount : null,
        paymentOut: direction === 'OUT' ? p.amount : null,
        originalDebt: p.originalDebt,
        residualDebt: p.residualDebt,
        rest: p.balanceAfter ?? p.residualDebt,
        casual: p.notes ?? '',
        operator: p.operatorName,
        operatorId: p.operatorId,
        payMod: p.payMode,
      });
    }
  }

  const paymentIds = items.map((row) => String(row.id));
  const [unverified, moneyTransfers] = await Promise.all([
    loadToBeVerifiedPaymentIds(paymentIds),
    loadMoneyTransferSummaries(paymentIds),
  ]);
  for (const row of items) {
    const id = String(row.id);
    row.toBeVerified = unverified.has(id);
    const mt = moneyTransfers.get(id);
    if (!mt) continue;
    row.moneyTransfer = mt;
    // Operator column shows the bank name from money-transfer details when present.
    if (mt.bankName) row.operator = mt.bankName;
  }
  const listed = params.toBeVerified
    ? items.filter((row) => row.toBeVerified)
    : items;

  listed.sort((a, b) =>
    String(b.insertDate).localeCompare(String(a.insertDate)),
  );
  return paginate(applyFilters(listed, params), page, pageSize);
}

/** Archives menu: all typologies in one Receipts list. */
export async function listUnifiedReceipts(
  ctx: ClubAuthContext,
  params: ArchiveQueryParams = {},
): Promise<PaginatedArchive<Record<string, unknown>>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const items: Record<string, unknown>[] = [];

  for (const procedureType of UNIFIED_PROCEDURE_TYPES) {
    const res = await procedureService
      .listReceipts(ctx, procedureType, {
        page: 1,
        pageSize: 500,
        memberId: params.memberId,
        recordId: params.recordId,
      })
      .catch(() => ({
        items: [] as Awaited<
          ReturnType<typeof procedureService.listReceipts>
        >['items'],
      }));

    const direction = getProcedureDirection(procedureType);
    for (const r of res.items) {
      items.push({
        id: r.id,
        userId: r.memberId,
        memberId: r.memberId,
        procedureRecordId: r.procedureRecordId,
        procedureType,
        name: r.memberName,
        email: r.memberEmail ?? undefined,
        typology: r.typology,
        service: r.serviceName ?? '-',
        insertDate: r.receiptDate,
        category: r.documentType,
        contract: r.documentNumber,
        value: r.amount,
        paid: r.paymentAmount,
        direction,
        paymentIn: direction === 'IN' ? r.paymentAmount : null,
        paymentOut: direction === 'OUT' ? r.paymentAmount : null,
        residualDebt: r.residualDebt ?? Math.max(0, r.amount - r.paymentAmount),
        casual: r.annotations ?? '',
        operator: r.operatorName,
        payMod: r.payMode ?? '',
        isDuplicate: r.isDuplicate ?? false,
      });
    }
  }

  items.sort((a, b) =>
    String(b.insertDate).localeCompare(String(a.insertDate)),
  );
  return paginate(applyFilters(items, params), page, pageSize);
}

export async function listCompanies(
  ctx: ClubAuthContext,
): Promise<{ id: string; name: string }[]> {
  const table = await findExistingTable(['multifactories', 'multifactory']);
  if (!table) {
    return [{ id: 'default', name: 'Default company' }];
  }

  const rows = await prisma.$queryRawUnsafe<
    { id: bigint | number; name: string | null }[]
  >(
    `SELECT id, name FROM \`${table}\` WHERE club_id = ? OR user_id = ? ORDER BY name ASC`,
    ctx.club.id,
    ctx.userId,
  );

  const companies = rows.map((r) => ({
    id: String(r.id),
    name: text(r.name) || `Company ${r.id}`,
  }));
  return companies.length > 0
    ? companies
    : [{ id: 'default', name: 'Default company' }];
}
