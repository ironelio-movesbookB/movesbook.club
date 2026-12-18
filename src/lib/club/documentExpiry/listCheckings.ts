import { prisma } from '@/lib/prisma';
import type { ClubAuthContext } from '@/lib/procedures/types';
import {
  formatDisplayDate,
  resolveCheckKindDate,
} from '@/lib/club/documentExpiry/eventDates';
import type { DocumentExpiryCheckKind } from '@/lib/club/documentExpiry/types';
import { listDocumentExpiryReceipts } from '@/lib/club/documentExpiry/receiptStore';

function safeParse(raw: string | null | undefined): unknown {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function mergeProfiles(owner: unknown, scoped: unknown): Record<string, unknown> {
  const o = owner && typeof owner === 'object' ? (owner as Record<string, unknown>) : {};
  const s = scoped && typeof scoped === 'object' ? (scoped as Record<string, unknown>) : {};
  return {
    ...o,
    ...s,
    personal: { ...((o.personal as object) || {}), ...((s.personal as object) || {}) },
    documents: { ...((o.documents as object) || {}), ...((s.documents as object) || {}) },
    medical: { ...((o.medical as object) || {}), ...((s.medical as object) || {}) },
    settings: { ...((o.settings as object) || {}), ...((s.settings as object) || {}) },
    otherDetails: {
      ...((o.otherDetails as object) || {}),
      ...((s.otherDetails as object) || {}),
    },
  };
}

export type DocumentCheckingRow = {
  memberId: string;
  name: string;
  surname: string;
  fullName: string;
  image: string | null;
  kind: DocumentExpiryCheckKind;
  eventDate: string;
  eventDateDisplay: string;
  isStaff: boolean;
};

export async function listDocumentCheckings(
  ctx: ClubAuthContext,
  opts: {
    kind: DocumentExpiryCheckKind;
    fromIso: string;
    toIso: string;
  },
): Promise<DocumentCheckingRow[]> {
  const clubId = ctx.club?.id;
  if (!clubId) return [];

  const [members, staffRows] = await Promise.all([
    prisma.clubMember.findMany({
      where: { clubId },
      include: {
        member: {
          select: {
            id: true,
            firstName: true,
            surname: true,
            name: true,
            image: true,
          },
        },
      },
      take: 5000,
    }),
    prisma.clubStaff.findMany({
      where: { clubId },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            surname: true,
            name: true,
            image: true,
          },
        },
      },
    }),
  ]);

  const staffUserIds = new Set(staffRows.map((s) => s.userId));
  const memberIds = [
    ...new Set([...members.map((m) => m.memberId), ...staffRows.map((s) => s.userId)]),
  ];
  const [clubProfiles, extras] = await Promise.all([
    prisma.clubMemberProfile.findMany({
      where: { clubMemberId: { in: members.map((m) => m.id) } },
      select: { clubMemberId: true, profileJson: true },
    }),
    prisma.userProfileExtras.findMany({
      where: { userId: { in: memberIds } },
      select: { userId: true, ownerJson: true },
    }),
  ]);

  const profileByClubMemberId = new Map(
    clubProfiles.map((p) => [p.clubMemberId, safeParse(p.profileJson)]),
  );
  const ownerByUserId = new Map(extras.map((e) => [e.userId, safeParse(e.ownerJson)]));
  const clubMemberByUserId = new Map(members.map((m) => [m.memberId, m]));

  type PersonRef = {
    id: string;
    firstName: string | null;
    surname: string | null;
    name: string | null;
    image: string | null;
  };

  const candidates: { person: PersonRef; clubMemberRowId: string | null; isStaff: boolean }[] =
    [];

  if (opts.kind === 'medical-staff') {
    for (const s of staffRows) {
      if (!s.user) continue;
      const cm = clubMemberByUserId.get(s.userId);
      candidates.push({
        person: s.user,
        clubMemberRowId: cm?.id ?? null,
        isStaff: true,
      });
    }
  } else {
    for (const row of members) {
      if (!row.member) continue;
      const isStaff = staffUserIds.has(row.member.id);
      if (opts.kind === 'medical-members' && isStaff) continue;
      candidates.push({
        person: row.member,
        clubMemberRowId: row.id,
        isStaff,
      });
    }
  }

  const rows: DocumentCheckingRow[] = [];
  for (const c of candidates) {
    const person = c.person;
    const owner = ownerByUserId.get(person.id) || {};
    const scoped = c.clubMemberRowId
      ? profileByClubMemberId.get(c.clubMemberRowId) || {}
      : {};
    const merged = mergeProfiles(owner, scoped);
    const eventDate = resolveCheckKindDate(opts.kind, merged, {
      fromIso: opts.fromIso,
      toIso: opts.toIso,
    });
    if (!eventDate) continue;
    if (eventDate < opts.fromIso || eventDate > opts.toIso) continue;

    const firstName =
      String(person.firstName || '').trim() ||
      String(person.name || '').trim().split(/\s+/)[0] ||
      '—';
    const surname = String(person.surname || '').trim() || '—';
    rows.push({
      memberId: person.id,
      name: firstName,
      surname,
      fullName: `${surname} ${firstName}`.trim(),
      image: person.image,
      kind: opts.kind,
      eventDate,
      eventDateDisplay: formatDisplayDate(eventDate),
      isStaff: c.isStaff,
    });
  }

  rows.sort((a, b) => b.eventDate.localeCompare(a.eventDate) || a.surname.localeCompare(b.surname));
  return rows;
}

export function listReceiptsForKind(clubId: string, kind: DocumentExpiryCheckKind) {
  const aliases = new Set<string>([kind]);
  if (kind === 'medical-members') aliases.add('medical');
  if (kind === 'id-card') aliases.add('id_card');
  if (kind === 'sports-membership') aliases.add('sports_membership');
  if (kind === 'medical-staff') aliases.add('medical_staff');

  return listDocumentExpiryReceipts(clubId).filter((r) =>
    aliases.has(String(r.documentType)),
  );
}
