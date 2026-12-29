import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { resolveMessageDatabaseUserId } from '@/lib/messages/resolveMessageUserId';
import { calcAge } from '@/lib/club/memberProfileDefaults';
import { formatSportLabel } from '@/lib/profileSports';
import {
  loadChatPrivacyMap,
  publicPresence,
  resolveChatPeerName,
} from '@/lib/chat/loadChatPrivacy';
import { flagEmojiFromCountryName } from '@/lib/admin/countryFlag';

export const dynamic = 'force-dynamic';

/**
 * GET - Public-ish chat peer profile from users_new (for the chat User Info sidebar).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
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

    const peerId = String(params.id ?? '').trim();
    if (!peerId) {
      return NextResponse.json({ error: 'User id required' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: peerId },
      select: {
        id: true,
        name: true,
        firstName: true,
        surname: true,
        username: true,
        telegramAccount: true,
        image: true,
        country: true,
        gender: true,
        birthdate: true,
        userType: true,
        lastSeenAt: true,
        youtubeChannelUrl: true,
        mainSports: {
          select: { sport: true, order: true },
          orderBy: { order: 'asc' },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const birthIso = user.birthdate ? user.birthdate.toISOString().slice(0, 10) : null;
    const privacy = (await loadChatPrivacyMap([user.id])).get(user.id);
    const { name, nameHidden } = await resolveChatPeerName(myId, user, privacy);
    const sports = user.mainSports.map((s) => formatSportLabel(s.sport));
    const fullName = nameHidden
      ? name
      : [user.firstName, user.surname].filter((p) => p && String(p).trim()).join(' ').trim() ||
        user.name;

    return NextResponse.json({
      id: user.id,
      name,
      fullName,
      firstName: nameHidden ? null : user.firstName,
      surname: nameHidden ? null : user.surname,
      username: user.username,
      telegramAccount: user.telegramAccount,
      image: myId === user.id || privacy?.showPhoto ? user.image : null,
      country: user.country,
      countryFlag: flagEmojiFromCountryName(user.country),
      gender: user.gender,
      birthdate: birthIso,
      age: calcAge(birthIso),
      userType: user.userType,
      youtubeChannelUrl: user.youtubeChannelUrl,
      sports,
      ...publicPresence(user.lastSeenAt, privacy),
    });
  } catch (error) {
    console.error('Chat peer profile GET:', error);
    return NextResponse.json({ error: 'Failed to load user profile' }, { status: 500 });
  }
}
