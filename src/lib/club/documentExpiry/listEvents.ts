import { prisma } from '@/lib/prisma';
import type { ClubAuthContext } from '@/lib/procedures/types';
import {
  formatDisplayDate,
  resolveMemberEventDate,
} from '@/lib/club/documentExpiry/eventDates';
import type { DocumentExpiryEventType } from '@/lib/club/documentExpiry/types';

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
    personal: {
      ...((o.personal as object) || {}),
      ...((s.personal as object) || {}),
    },
    documents: {
      ...((o.documents as object) || {}),
      ...((s.documents as object) || {}),
    },
    medical: {
      ...((o.medical as object) || {}),
      ...((s.medical as object) || {}),
    },
    settings: {
      ...((o.settings as object) || {}),
      ...((s.settings as object) || {}),
    },
  };
}

export type DocumentExpiryEventRow = {
  memberId: string;
  name: string;
  surname: string;
  fullName: string;
  image: string | null;
  eventType: DocumentExpiryEventType;
  eventDate: string;
  eventDateDisplay: string;
};

export async function listDocumentExpiryEvents(
  ctx: ClubAuthContext,
  opts: {
    eventType: DocumentExpiryEventType;
    fromIso: string;
    toIso: string;
  },
): Promise<DocumentExpiryEventRow[]> {
  const clubId = ctx.club?.id;
  if (!clubId) return [];

  const members = await prisma.clubMember.findMany({
    where: { clubId },
    include: {
      member: {
        select: {
          id: true,
          firstName: true,
          surname: true,
          name: true,
          image: true,
          birthdate: true,
        },
      },
    },
    take: 5000,
  });

  // Profiles
  const memberIds = members.map((m) => m.memberId);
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

  const rows: DocumentExpiryEventRow[] = [];
  for (const row of members) {
    const person = row.member;
    if (!person) continue;
    const owner = ownerByUserId.get(person.id) || {};
    const scoped = profileByClubMemberId.get(row.id) || {};
    const merged = mergeProfiles(owner, scoped);
    // Birthday fallback from User.birthdate
    if (opts.eventType === 'birthday' && person.birthdate) {
      const personal = (merged.personal as Record<string, unknown>) || {};
      if (!personal.dateOfBirth) {
        merged.personal = {
          ...personal,
          dateOfBirth: person.birthdate.toISOString().slice(0, 10),
        };
      }
    }
    const eventDate = resolveMemberEventDate(opts.eventType, merged, {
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
      eventType: opts.eventType,
      eventDate,
      eventDateDisplay: formatDisplayDate(eventDate),
    });
  }

  // Most recent → least recent
  rows.sort((a, b) => b.eventDate.localeCompare(a.eventDate) || a.surname.localeCompare(b.surname));
  return rows;
}
