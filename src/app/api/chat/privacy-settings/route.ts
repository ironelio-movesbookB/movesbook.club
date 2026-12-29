import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { resolveMessageDatabaseUserId } from '@/lib/messages/resolveMessageUserId';
import {
  CHAT_PRIVACY_OPTIONS,
  chatPrivacyFromSocialSettings,
  mergeChatPrivacyIntoSocialSettings,
  type ChatPrivacySettings,
} from '@/lib/chat/chatPrivacySettings';

export const dynamic = 'force-dynamic';

async function authedUserId(request: NextRequest): Promise<string | null> {
  const authHeader = request.headers.get('authorization');
  const decoded = authHeader?.startsWith('Bearer ') ? verifyToken(authHeader.slice(7)) : null;
  if (!decoded?.userId) return null;
  return resolveMessageDatabaseUserId(decoded.userId, decoded.userType);
}

/** GET - my chat settings (defaults when never saved). */
export async function GET(request: NextRequest) {
  try {
    const myId = await authedUserId(request);
    if (!myId) return NextResponse.json({ error: 'Authorization required' }, { status: 401 });
    const row = await prisma.userSettings.findUnique({
      where: { userId: myId },
      select: { socialSettings: true },
    });
    return NextResponse.json({ settings: chatPrivacyFromSocialSettings(row?.socialSettings) });
  } catch (error) {
    console.error('Chat privacy settings GET:', error);
    return NextResponse.json({ error: 'Failed to load the settings' }, { status: 500 });
  }
}

/** PUT { hideFromUsers, showName, showPhoto, hideOnline } - save my chat settings. */
export async function PUT(request: NextRequest) {
  try {
    const myId = await authedUserId(request);
    if (!myId) return NextResponse.json({ error: 'Authorization required' }, { status: 401 });

    const body = await request.json().catch(() => null);
    if (!CHAT_PRIVACY_OPTIONS.every((o) => typeof body?.[o.key] === 'boolean')) {
      return NextResponse.json({ error: 'Invalid settings' }, { status: 400 });
    }
    const settings: ChatPrivacySettings = {
      hideFromUsers: body.hideFromUsers,
      showName: body.showName,
      showPhoto: body.showPhoto,
      hideOnline: body.hideOnline,
    };

    const row = await prisma.userSettings.findUnique({
      where: { userId: myId },
      select: { socialSettings: true },
    });
    const socialSettings = mergeChatPrivacyIntoSocialSettings(row?.socialSettings, settings);
    await prisma.userSettings.upsert({
      where: { userId: myId },
      update: { socialSettings },
      create: {
        userId: myId,
        colorSettings: '{}',
        toolsSettings: '{}',
        favouritesSettings: '{}',
        myBestSettings: '{}',
        adminSettings: '{}',
        workoutPreferences: '{}',
        socialSettings,
        notificationSettings: '{}',
        widgetArrangement: '[]',
      },
    });
    return NextResponse.json({ settings });
  } catch (error) {
    console.error('Chat privacy settings PUT:', error);
    return NextResponse.json({ error: 'Failed to save the settings' }, { status: 500 });
  }
}
