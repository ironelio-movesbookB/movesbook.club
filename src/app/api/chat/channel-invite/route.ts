import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { readChannelSettings } from '@/lib/chat/channelSettings';
import { loadClubMemberIds } from '@/lib/chat/chatInvitees';
import { loadChatPrivacyMap, loadInviterName } from '@/lib/chat/loadChatPrivacy';
import { userBelongsToClub } from '@/lib/chat/userBelongsToClub';
import { resolveMessageDatabaseUserId } from '@/lib/messages/resolveMessageUserId';

export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_INVITES_PER_DAY = 30;
const MAX_PENDING_SHOWN = 20;

async function resolveMyId(request: NextRequest): Promise<string | null> {
  const authHeader = request.headers.get('authorization');
  const decoded = authHeader?.startsWith('Bearer ') ? verifyToken(authHeader.slice(7)) : null;
  if (!decoded?.userId) return null;
  return resolveMessageDatabaseUserId(decoded.userId, decoded.userType);
}

/** Channel name shown in the invite; null when the invited user is no longer in the club. */
async function inviteChannelName(myId: string, clubId: string): Promise<string | null> {
  if (!clubId) return (await readChannelSettings()).channelName;
  if (!(await userBelongsToClub(myId, clubId))) return null;
  const [settings, club] = await Promise.all([
    readChannelSettings(clubId),
    prisma.club.findUnique({ where: { id: clubId }, select: { name: true } }),
  ]);
  return club?.name ? `${settings.channelName} (${club.name})` : settings.channelName;
}

/** GET - Invites the current user has not answered yet, one entry per channel. */
export async function GET(request: NextRequest) {
  try {
    const myId = await resolveMyId(request);
    if (!myId) return NextResponse.json({ error: 'Authorization required' }, { status: 401 });

    const [me, rows] = await Promise.all([
      prisma.user.findUnique({ where: { id: myId }, select: { telegramAccount: true } }),
      prisma.channelInvite.findMany({
        where: { inviteeId: myId, respondedAt: null },
        orderBy: { createdAt: 'desc' },
        take: MAX_PENDING_SHOWN,
        select: { inviterId: true, clubId: true },
      }),
    ]);

    const inviterIdsByClub = new Map<string, string[]>();
    for (const row of rows) {
      inviterIdsByClub.set(row.clubId, [...(inviterIdsByClub.get(row.clubId) ?? []), row.inviterId]);
    }
    const invites = await Promise.all(
      [...inviterIdsByClub].map(async ([clubId, inviterIds]) => {
        const [channelName, names] = await Promise.all([
          inviteChannelName(myId, clubId),
          Promise.all(inviterIds.map(loadInviterName)),
        ]);
        const inviterNames = names.filter((name): name is string => Boolean(name));
        return channelName && inviterNames.length > 0 ? { clubId, channelName, inviterNames } : null;
      }),
    );

    return NextResponse.json({
      invites: invites.filter(Boolean),
      needsTelegram: !me?.telegramAccount,
    });
  } catch (error) {
    console.error('Channel invite GET:', error);
    return NextResponse.json({ error: 'Failed to load invites' }, { status: 500 });
  }
}

/**
 * POST { userId, clubId? } - Invite an existing user to the Movesbook channel, or a club's member
 * to its channel. Nothing is emailed: the invite waits for the user inside Movesbook.
 */
export async function POST(request: NextRequest) {
  try {
    const myId = await resolveMyId(request);
    if (!myId) return NextResponse.json({ error: 'Authorization required' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const inviteeId = typeof body?.userId === 'string' ? body.userId.trim() : '';
    const clubId = typeof body?.clubId === 'string' ? body.clubId.trim() : '';
    if (!inviteeId || inviteeId === myId) {
      return NextResponse.json({ error: 'Choose a user to invite' }, { status: 400 });
    }

    if (clubId) {
      if (!(await userBelongsToClub(myId, clubId))) {
        return NextResponse.json({ error: 'You are not in this club' }, { status: 403 });
      }
      if (!(await loadClubMemberIds(clubId)).has(inviteeId)) {
        return NextResponse.json(
          { error: 'This person is not a member of the club' },
          { status: 404 },
        );
      }
    } else {
      const invitee = await prisma.user.findUnique({
        where: { id: inviteeId },
        select: { superAdminId: true },
      });
      const hidden = (await loadChatPrivacyMap([inviteeId])).get(inviteeId)?.hideFromUsers;
      if (!invitee || invitee.superAdminId || hidden) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }
    }

    const now = new Date();
    const dayAgo = new Date(now.getTime() - DAY_MS);
    const key = { inviteeId, inviterId: myId, clubId };
    const [previous, sentToday] = await Promise.all([
      prisma.channelInvite.findUnique({
        where: { inviteeId_inviterId_clubId: key },
        select: { createdAt: true },
      }),
      prisma.channelInvite.count({ where: { inviterId: myId, createdAt: { gt: dayAgo } } }),
    ]);
    if (previous && previous.createdAt > dayAgo) {
      return NextResponse.json(
        { error: 'You already invited this person today' },
        { status: 409 },
      );
    }
    if (sentToday >= MAX_INVITES_PER_DAY) {
      return NextResponse.json(
        { error: `You can invite up to ${MAX_INVITES_PER_DAY} people a day` },
        { status: 429 },
      );
    }

    await prisma.channelInvite.upsert({
      where: { inviteeId_inviterId_clubId: key },
      create: { ...key, createdAt: now },
      update: { createdAt: now, respondedAt: null },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Channel invite POST:', error);
    return NextResponse.json({ error: 'Failed to send invite' }, { status: 500 });
  }
}

/** PATCH { clubId? } - Mark my invites as answered: those of one channel ('' = Movesbook), or all. */
export async function PATCH(request: NextRequest) {
  try {
    const myId = await resolveMyId(request);
    if (!myId) return NextResponse.json({ error: 'Authorization required' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    await prisma.channelInvite.updateMany({
      where: {
        inviteeId: myId,
        respondedAt: null,
        ...(typeof body?.clubId === 'string' ? { clubId: body.clubId } : {}),
      },
      data: { respondedAt: new Date() },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Channel invite PATCH:', error);
    return NextResponse.json({ error: 'Failed to save your answer' }, { status: 500 });
  }
}
