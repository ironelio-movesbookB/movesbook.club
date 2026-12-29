import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { resolveMessageDatabaseUserId } from '@/lib/messages/resolveMessageUserId';
import { buildChatAudienceWhere, isChatAudience } from '@/lib/chat/chatAudience';
import { loadClubStaffPeers } from '@/lib/chat/clubStaffPeers';
import {
  loadClubMemberIds,
  loadOwnedClubMemberIds,
  MAX_INVITABLE_USERS_LISTED,
} from '@/lib/chat/chatInvitees';
import {
  hiddenFromUsersWhere,
  loadChatPrivacyMap,
  publicPresence,
  wholeNameVisibleWhere,
} from '@/lib/chat/loadChatPrivacy';
import { userBelongsToClub } from '@/lib/chat/userBelongsToClub';
import { DEFAULT_CLUB_MEMBER_NAME_VISIBILITY } from '@/lib/chat/clubMemberNameVisibility';
import {
  loadClubMemberNameVisibilityContext,
  loadClubMemberNameVisibilityMap,
  resolveClubMemberPublicName,
} from '@/lib/chat/loadClubMemberNameVisibility';
import { resolveMovesbookUserPublicName } from '@/lib/chat/movesbookUserNameVisibility';

export const dynamic = 'force-dynamic';

/** GET - List users who have a Telegram account (for starting a chat). Excludes current user.
 *  Exceptions, returned with canChat=false so they can be invited:
 *    - a club owner listing one club's staff or members gets everyone in that list;
 *    - "Share invite" of a club channel (forInvite=1) lists all members, for anyone in the club;
 *    - the list of Movesbook users also includes some without Telegram (moreToInvite=true
 *      when there are others, to be found by searching).
 *  People who chose "Hide my profile from the list of users" are left out of the Movesbook users.
 *  Query params:
 *    search - filter by telegramAccount / username (and name when visibility allows), case-insensitive.
 *    forInvite - 1 with audience=club-member and clubId: people to invite to the club channel.
 *    audience - movesbook-staff | club-admin | club-staff | club-member | movesbook-user | …
 */
export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Authorization required' }, { status: 401 });
    }
    const decoded = verifyToken(authHeader.replace('Bearer ', ''));
    if (!decoded?.userId) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }
    const myId = await resolveMessageDatabaseUserId(decoded.userId, decoded.userType);
    if (!myId) {
      return NextResponse.json({ error: 'User not found' }, { status: 401 });
    }

    const searchRaw = request.nextUrl.searchParams.get('search')?.trim() ?? '';
    const searchNorm = searchRaw.replace(/^@+/, ''); // strip leading @ like Telegram
    const audienceRaw = request.nextUrl.searchParams.get('audience')?.trim() ?? '';
    const audience = isChatAudience(audienceRaw) ? audienceRaw : null;
    const clubId = request.nextUrl.searchParams.get('clubId')?.trim() || null;
    const staffPeers = audience === 'club-staff' ? await loadClubStaffPeers(myId, clubId) : null;
    const listAllStaff = Boolean(staffPeers?.isOwner && clubId);
    const forInvite = request.nextUrl.searchParams.get('forInvite') === '1';
    /** Set when members without Telegram are listed too. Club access is checked below. */
    const listedMemberIds =
      audience === 'club-member' && clubId
        ? forInvite
          ? await loadClubMemberIds(clubId)
          : await loadOwnedClubMemberIds(myId, clubId)
        : null;
    /** Movesbook users list (or no chat type): the person's own chat settings decide. */
    const usesUserSettings = audience === 'movesbook-user' || !audience;
    const audienceWhere = audience
      ? buildChatAudienceWhere(audience, myId, clubId, staffPeers?.typeLabelByUserId.keys())
      : null;

    if (audience && !audienceWhere) {
      return NextResponse.json({ users: [] });
    }

    // When scoping club-member/club-admin/club-staff to a club, require caller membership or staff role
    if (
      clubId &&
      (audience === 'club-member' || audience === 'club-admin' || audience === 'club-staff')
    ) {
      const belongs = await userBelongsToClub(myId, clubId);
      if (!belongs) {
        return NextResponse.json({ users: [] });
      }
    }

    const whereClause: Prisma.UserWhereInput = {
      id: { not: myId },
      ...(listAllStaff || listedMemberIds ? {} : { telegramAccount: { not: null } }),
      ...(audienceWhere ?? {}),
      // Movesbook Staff accounts stay reachable whatever they chose.
      ...(usesUserSettings
        ? { AND: [{ OR: [hiddenFromUsersWhere(false), { superAdminId: { not: null } }] }] }
        : {}),
    };

    if (searchNorm.length > 0) {
      // Club-member: username / Telegram are always searchable; name match is gated later.
      if (audience === 'club-member' || audience === 'club-staff') {
        whereClause.OR = [
          { telegramAccount: { contains: searchNorm } },
          { username: { contains: searchNorm } },
          { name: { contains: searchNorm } },
        ];
      } else if (usesUserSettings) {
        // For movesbook-user, username / Telegram are always searchable; name match is gated by target's setting.
        whereClause.OR = [
          { telegramAccount: { contains: searchNorm } },
          { username: { contains: searchNorm } },
          { name: { contains: searchNorm } },
        ];
      } else {
        whereClause.OR = [
          { telegramAccount: { contains: searchNorm } },
          { name: { contains: searchNorm } },
        ];
      }
    }

    const userSelect = {
      id: true,
      name: true,
      username: true,
      telegramAccount: true,
      lastSeenAt: true,
      image: true,
    } satisfies Prisma.UserSelect;
    let users = await prisma.user.findMany({
      where: whereClause,
      select: userSelect,
      orderBy: { name: 'asc' },
    });
    if (listedMemberIds) users = users.filter((u) => listedMemberIds.has(u.id));

    let moreToInvite = false;
    if (audience === 'movesbook-user') {
      const invitable = await prisma.user.findMany({
        where: {
          ...audienceWhere,
          id: { not: myId },
          telegramAccount: null,
          AND: [hiddenFromUsersWhere(false)],
          ...(searchNorm
            ? {
                OR: [
                  { username: { contains: searchNorm } },
                  // Name matches only for people who display their whole name.
                  { AND: [{ name: { contains: searchNorm } }, wholeNameVisibleWhere] },
                ],
              }
            : {}),
        },
        select: userSelect,
        orderBy: { username: 'asc' },
        take: MAX_INVITABLE_USERS_LISTED + 1,
      });
      moreToInvite = invitable.length > MAX_INVITABLE_USERS_LISTED;
      users = [...users, ...invitable.slice(0, MAX_INVITABLE_USERS_LISTED)];
    }

    const visibilityCtx =
      audience === 'club-member'
        ? await loadClubMemberNameVisibilityContext(myId, clubId)
        : null;
    const visibilityMap =
      audience === 'club-member'
        ? await loadClubMemberNameVisibilityMap(users.map((u) => u.id))
        : null;

    const privacyMap = await loadChatPrivacyMap(users.map((u) => u.id));

    let orderedUsers = users;

    if (audience === 'club-member' && visibilityCtx && visibilityMap) {
      orderedUsers = users.filter((u) => {
        if (searchNorm.length === 0) return true;
        const q = searchNorm.toLowerCase();
        const tg = (u.telegramAccount ?? '').toLowerCase().replace(/^@+/, '');
        const username = (u.username ?? '').toLowerCase();
        const matchedIdentity = tg.includes(q) || username.includes(q);
        if (matchedIdentity) return true;

        // Name-only match: only if viewer may see this member's whole name
        const name = u.name.toLowerCase();
        if (!name.includes(q)) return false;
        const visibility =
          visibilityMap.get(u.id) ?? DEFAULT_CLUB_MEMBER_NAME_VISIBILITY;
        const resolved = resolveClubMemberPublicName({
          viewerId: myId,
          target: u,
          visibility,
          ctx: visibilityCtx,
        });
        return !resolved.nameHidden;
      });
    }

    if (usesUserSettings) {
      orderedUsers = users.filter((u) => {
        if (searchNorm.length === 0) return true;
        const q = searchNorm.toLowerCase();
        const tg = (u.telegramAccount ?? '').toLowerCase().replace(/^@+/, '');
        const username = (u.username ?? '').toLowerCase();
        const matchedIdentity = tg.includes(q) || username.includes(q);
        if (matchedIdentity) return true;

        // Name-only match: only if viewer may see this target's whole name
        const name = u.name.toLowerCase();
        if (!name.includes(q)) return false;
        return Boolean(privacyMap.get(u.id)?.showName);
      });
    }

    // When searching, put users whose telegramAccount / username matches at the top
    if (searchNorm.length > 0) {
      const q = searchNorm.toLowerCase();
      orderedUsers = [...orderedUsers].sort((a, b) => {
        const tgA = (a.telegramAccount ?? '').toLowerCase().replace(/^@+/, '');
        const tgB = (b.telegramAccount ?? '').toLowerCase().replace(/^@+/, '');
        const userA = (a.username ?? '').toLowerCase();
        const userB = (b.username ?? '').toLowerCase();
        const nameA = a.name.toLowerCase();
        const nameB = b.name.toLowerCase();
        const score = (tg: string, username: string, name: string) => {
          if (tg.startsWith(q) || username.startsWith(q)) return 0;
          if (tg.includes(q) || username.includes(q)) return 1;
          if (name.includes(q)) return 2;
          return 3;
        };
        const diff =
          score(tgA, userA, nameA) - score(tgB, userB, nameB);
        return diff !== 0 ? diff : nameA.localeCompare(nameB);
      });
    }

    const usersWithPresence = orderedUsers.map((u) => {
      let name = u.name;
      let nameHidden = false;
      if (audience === 'club-member' && visibilityCtx && visibilityMap) {
        const visibility =
          visibilityMap.get(u.id) ?? DEFAULT_CLUB_MEMBER_NAME_VISIBILITY;
        const resolved = resolveClubMemberPublicName({
          viewerId: myId,
          target: u,
          visibility,
          ctx: visibilityCtx,
        });
        name = resolved.name;
        nameHidden = resolved.nameHidden;
      } else if (usesUserSettings) {
        const resolved = resolveMovesbookUserPublicName({
          viewerId: myId,
          target: u,
          visibility: privacyMap.get(u.id)?.showName ? 'visible' : 'hidden',
        });
        name = resolved.name;
        nameHidden = resolved.nameHidden;
      }
      return {
        id: u.id,
        name,
        username: u.username,
        telegramAccount: u.telegramAccount,
        nameHidden,
        staffTypeLabel: staffPeers?.typeLabelByUserId.get(u.id) ?? null,
        canChat: Boolean(u.telegramAccount),
        image: privacyMap.get(u.id)?.showPhoto ? u.image : null,
        ...publicPresence(u.lastSeenAt, privacyMap.get(u.id)),
      };
    });

    const q = searchNorm.toLowerCase();
    const coachesWithoutAccount = (listAllStaff ? staffPeers?.coachesWithoutAccount ?? [] : [])
      .filter((c) => !q || `${c.name} ${c.email}`.toLowerCase().includes(q))
      .map((c) => ({
        id: c.id,
        name: c.name,
        username: '',
        telegramAccount: null,
        nameHidden: false,
        staffTypeLabel: 'Coach',
        canChat: false,
        image: null,
        lastSeenAt: null,
        isOnline: false,
      }));

    return NextResponse.json({
      users: [...usersWithPresence, ...coachesWithoutAccount],
      moreToInvite,
    });
  } catch (error) {
    console.error('Chat users GET:', error);
    return NextResponse.json({ error: 'Failed to load users' }, { status: 500 });
  }
}
