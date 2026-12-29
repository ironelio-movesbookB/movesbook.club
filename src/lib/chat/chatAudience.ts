import type { Prisma } from '@prisma/client';
import { clubBelongingWhere } from '@/lib/chat/clubBelonging';
import { isGroupAccountUserType } from '@/utils/dashboardRouting';

/**
 * Who a normal user intends to 1:1 chat with from the Chat panel.
 */
export type ChatAudience =
  | 'movesbook-staff'
  | 'club-admin'
  | 'club-staff'
  | 'club-member'
  | 'movesbook-user';

/** Audiences available in the Chat panel modal. */
export const CHAT_AUDIENCE_OPTIONS: {
  value: ChatAudience;
  label: string;
  description: string;
  enabled: boolean;
}[] = [
  {
    value: 'movesbook-staff',
    label: 'Chatting with Movesbook Staff',
    description: '1:1 chat with Super Administrator accounts that have a Telegram ID',
    enabled: true,
  },
  {
    value: 'club-admin',
    label: 'Chatting with Club Admin',
    description: '1:1 chat with CLUB admins of clubs you belong to (Telegram required)',
    // Not in the menu: club admins are reached under "Movesbook User".
    enabled: false,
  },
  {
    value: 'club-staff',
    label: 'Chatting with Club Staff',
    description:
      '1:1 chat with staff of clubs you own or belong to — pick a club first (Telegram required)',
    enabled: true,
  },
  {
    value: 'club-member',
    label: 'Chatting with Club Member',
    description:
      '1:1 chat with members of clubs you own or belong to — pick a club first (Telegram required; staff excluded)',
    enabled: true,
  },
  {
    value: 'movesbook-user',
    label: 'Chatting with Movesbook User',
    description: '1:1 chat with any user — type their username; invite those without a Telegram ID',
    enabled: true,
  },
];

/** "Chatting with Club Staff" is for coaches, teams and clubs, not for single users and groups. */
export function canChatWithClubStaff(userType: string | null | undefined): boolean {
  return Boolean(userType) && userType !== 'ATHLETE' && !isGroupAccountUserType(String(userType));
}

export function isChatAudience(value: unknown): value is ChatAudience {
  return (
    value === 'movesbook-staff' ||
    value === 'club-admin' ||
    value === 'club-staff' ||
    value === 'club-member' ||
    value === 'movesbook-user'
  );
}

/**
 * Prisma filter for peer users eligible for a chat audience.
 * Always combine with `telegramAccount: { not: null }` and exclude self.
 * Returns null when the audience is not implemented yet.
 * Optional `clubId` narrows club-admin / club-member to that club.
 * club-staff needs `clubStaffIds` (see loadClubStaffPeers), already scoped to the club.
 */
export function buildChatAudienceWhere(
  audience: ChatAudience,
  myId: string,
  clubId?: string | null,
  clubStaffIds?: Iterable<string>
): Prisma.UserWhereInput | null {
  const scopedClubId = typeof clubId === 'string' ? clubId.trim() : '';

  switch (audience) {
    case 'movesbook-staff':
      return { superAdminId: { not: null } };
    case 'movesbook-user':
      return { superAdminId: null };
    case 'club-admin':
      // CLUB accounts that administer a club the current user belongs to
      // (as ClubMember or ClubStaff — staff accounts are not ClubMembers)
      if (scopedClubId) {
        return {
          userType: 'CLUB',
          ownedClubs: {
            some: {
              id: scopedClubId,
              ...clubBelongingWhere(myId),
            },
          },
        };
      }
      return {
        userType: 'CLUB',
        ownedClubs: {
          some: clubBelongingWhere(myId),
        },
      };
    case 'club-staff':
      // Staff + active coaches. Under AND so callers can also filter on `id`.
      return { AND: [{ id: { in: [...(clubStaffIds ?? [])] } }] };
    case 'club-member':
      // ClubMember rows only (not club staff, not club admin)
      if (scopedClubId) {
        return {
          AND: [
            {
              clubMemberships: {
                some: {
                  clubId: scopedClubId,
                  club: clubBelongingWhere(myId),
                },
              },
            },
            { clubStaffRoles: { none: { clubId: scopedClubId } } },
            { NOT: { ownedClubs: { some: { id: scopedClubId } } } },
          ],
        };
      }
      return {
        AND: [
          {
            clubMemberships: {
              some: {
                club: clubBelongingWhere(myId),
              },
            },
          },
          {
            NOT: {
              clubStaffRoles: {
                some: {
                  club: clubBelongingWhere(myId),
                },
              },
            },
          },
          {
            NOT: {
              ownedClubs: {
                some: clubBelongingWhere(myId),
              },
            },
          },
        ],
      };
    default:
      return null;
  }
}

/** Fields needed to evaluate audience match for an already-loaded peer. */
export type ChatAudiencePeerFields = {
  id: string;
  telegramAccount: string | null;
  superAdminId: string | null;
  userType: string;
};

export type ChatAudienceMatchContext = {
  /** adminId values for clubs `myId` belongs to (club-admin) */
  myClubAdminIds?: ReadonlySet<string>;
  /** userId values of staff and active coaches on clubs `myId` belongs to (club-staff) */
  myFellowClubStaffIds?: ReadonlySet<string>;
  /** memberId values sharing a club with `myId` (club-member) */
  myFellowClubMemberIds?: ReadonlySet<string>;
};

/**
 * Whether `other` matches the audience.
 * Pass club context sets when filtering club-admin / club-staff / club-member conversations.
 */
export function peerMatchesChatAudience(
  audience: ChatAudience,
  other: ChatAudiencePeerFields,
  ctx?: ChatAudienceMatchContext
): boolean {
  if (!other.telegramAccount) return false;

  switch (audience) {
    case 'movesbook-staff':
      return other.superAdminId != null;
    case 'movesbook-user':
      return other.superAdminId == null;
    case 'club-admin':
      return (
        other.userType === 'CLUB' &&
        !!ctx?.myClubAdminIds &&
        ctx.myClubAdminIds.has(other.id)
      );
    case 'club-staff':
      return !!ctx?.myFellowClubStaffIds && ctx.myFellowClubStaffIds.has(other.id);
    case 'club-member':
      return !!ctx?.myFellowClubMemberIds && ctx.myFellowClubMemberIds.has(other.id);
    default:
      return false;
  }
}
