import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  CHAT_HIDE_FROM_USERS_KEY,
  chatPrivacyFromSocialSettings,
  DEFAULT_CHAT_PRIVACY_SETTINGS,
  type ChatPrivacySettings,
} from '@/lib/chat/chatPrivacySettings';
import {
  MOVESBOOK_USER_NAME_VISIBILITY_KEY,
  maskedMovesbookUserDisplayName,
} from '@/lib/chat/movesbookUserNameVisibility';
import {
  loadClubMemberNameVisibilityContext,
  loadClubMemberNameVisibilityMap,
  resolveClubMemberPublicName,
} from '@/lib/chat/loadClubMemberNameVisibility';
import { DEFAULT_CLUB_MEMBER_NAME_VISIBILITY } from '@/lib/chat/clubMemberNameVisibility';
import { clubBelongingWhere } from '@/lib/chat/clubBelonging';
import { loadClubStaffPeers } from '@/lib/chat/clubStaffPeers';

const ONLINE_THRESHOLD_MS = 2 * 60 * 1000;

/** Prisma filter: people whose "Hide my profile from the list of users" is `hidden`. */
export function hiddenFromUsersWhere(hidden: boolean): Prisma.UserWhereInput {
  // Only the non-default value has to be stored for a person to differ from the default.
  const nonDefault = !DEFAULT_CHAT_PRIVACY_SETTINGS.hideFromUsers;
  const storedNonDefault: Prisma.UserWhereInput = {
    settings: {
      is: { socialSettings: { contains: `"${CHAT_HIDE_FROM_USERS_KEY}":${nonDefault}` } },
    },
  };
  return hidden === nonDefault ? storedNonDefault : { NOT: storedNonDefault };
}

/** Prisma filter: people who did not turn off "Display the whole name". */
export const wholeNameVisibleWhere: Prisma.UserWhereInput = {
  NOT: {
    settings: {
      is: { socialSettings: { contains: `"${MOVESBOOK_USER_NAME_VISIBILITY_KEY}":"hidden"` } },
    },
  },
};

/** Chat settings by user id; every requested id is present. Server-only. */
export async function loadChatPrivacyMap(
  userIds: string[],
): Promise<Map<string, ChatPrivacySettings>> {
  const map = new Map(userIds.map((id) => [id, DEFAULT_CHAT_PRIVACY_SETTINGS]));
  if (userIds.length === 0) return map;
  const rows = await prisma.userSettings.findMany({
    where: { userId: { in: userIds } },
    select: { userId: true, socialSettings: true },
  });
  for (const row of rows) map.set(row.userId, chatPrivacyFromSocialSettings(row.socialSettings));
  return map;
}

/** Online status as others may see it. */
export function publicPresence(
  lastSeenAt: Date | null,
  privacy: ChatPrivacySettings | undefined,
): { lastSeenAt: string | null; isOnline: boolean } {
  if (!lastSeenAt || privacy?.hideOnline) return { lastSeenAt: null, isOnline: false };
  return {
    lastSeenAt: lastSeenAt.toISOString(),
    isOnline: Date.now() - lastSeenAt.getTime() < ONLINE_THRESHOLD_MS,
  };
}

type NamedUser = {
  id: string;
  name: string;
  username: string;
  telegramAccount: string | null;
};

/**
 * Name to show where the chat type is unknown. With "Display the whole name" off, only people
 * from the same club still see it: for staff and club admins always, for members when their
 * club-member name setting allows it.
 */
export async function resolveChatPeerName(
  viewerId: string,
  target: NamedUser,
  privacy?: ChatPrivacySettings,
): Promise<{ name: string; nameHidden: boolean }> {
  const settings = privacy ?? (await loadChatPrivacyMap([target.id])).get(target.id);
  if (viewerId === target.id || settings?.showName) return { name: target.name, nameHidden: false };

  const [{ typeLabelByUserId }, adminOfMyClub, sharedClub] = await Promise.all([
    loadClubStaffPeers(viewerId),
    prisma.club.findFirst({
      where: { AND: [clubBelongingWhere(viewerId), { adminId: target.id }] },
      select: { id: true },
    }),
    prisma.club.findFirst({
      where: {
        AND: [clubBelongingWhere(viewerId), { members: { some: { memberId: target.id } } }],
      },
      select: { id: true },
    }),
  ]);
  if (typeLabelByUserId.has(target.id) || adminOfMyClub) {
    return { name: target.name, nameHidden: false };
  }
  if (sharedClub) {
    const [ctx, visibility] = await Promise.all([
      loadClubMemberNameVisibilityContext(viewerId),
      loadClubMemberNameVisibilityMap([target.id]),
    ]);
    return resolveClubMemberPublicName({
      viewerId,
      target,
      visibility: visibility.get(target.id) ?? DEFAULT_CLUB_MEMBER_NAME_VISIBILITY,
      ctx,
    });
  }
  return { name: maskedMovesbookUserDisplayName(target), nameHidden: true };
}

/** Name of a person who invites others by email: respects their setting, and carries no links. */
export async function loadInviterName(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, username: true, telegramAccount: true },
  });
  if (!user) return null;
  const showName = (await loadChatPrivacyMap([userId])).get(userId)?.showName;
  const name = showName && !/[/:]|www\./i.test(user.name) ? user.name : user.username;
  return name.replace(/\s+/g, ' ').trim().slice(0, 60) || 'A Movesbook user';
}
