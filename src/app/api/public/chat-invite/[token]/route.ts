import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyChatInviteToken } from '@/lib/auth';
import { loadInviterName } from '@/lib/chat/loadChatPrivacy';
import { normalizeTelegramAccount } from '@/lib/profileSports';
import {
  assertTelegramAccountAvailable,
  isTelegramAccountTakenError,
  TELEGRAM_ACCOUNT_TAKEN_MESSAGE,
} from '@/lib/telegramAccountUnique';

export const dynamic = 'force-dynamic';

const INVALID_INVITE = 'This invite is not valid or has expired. Ask for a new one.';

async function loadInvite(token: string) {
  const claims = verifyChatInviteToken(token);
  if (!claims) return null;
  const [user, inviterName] = await Promise.all([
    prisma.user.findUnique({
      where: { id: claims.inviteeId },
      select: { id: true, name: true, telegramAccount: true },
    }),
    'clubId' in claims
      ? prisma.club
          .findUnique({ where: { id: claims.clubId }, select: { name: true } })
          .then((club) => club?.name ?? null)
      : loadInviterName(claims.inviterId),
  ]);
  return user && inviterName ? { user, inviterName } : null;
}

/** GET - What the invite page shows. The emailed token is the only credential. */
export async function GET(_request: NextRequest, { params }: { params: { token: string } }) {
  try {
    const invite = await loadInvite(params.token);
    if (!invite) return NextResponse.json({ error: INVALID_INVITE }, { status: 404 });
    return NextResponse.json({
      name: invite.user.name,
      inviterName: invite.inviterName,
      accepted: Boolean(invite.user.telegramAccount),
    });
  } catch (error) {
    console.error('Chat invite GET:', error);
    return NextResponse.json({ error: 'Failed to load the invite' }, { status: 500 });
  }
}

/** POST { telegramAccount } - Accept: adds the Telegram ID, never replaces an existing one. */
export async function POST(request: NextRequest, { params }: { params: { token: string } }) {
  try {
    const invite = await loadInvite(params.token);
    if (!invite) return NextResponse.json({ error: INVALID_INVITE }, { status: 404 });

    const body = await request.json().catch(() => ({}));
    const telegramAccount = normalizeTelegramAccount(String(body?.telegramAccount ?? ''));
    if (!telegramAccount || !/^@?[A-Za-z0-9_]{4,32}$/.test(telegramAccount)) {
      return NextResponse.json(
        { error: 'Enter your Telegram username, for example @username' },
        { status: 400 },
      );
    }

    await assertTelegramAccountAvailable(telegramAccount, invite.user.id);
    const { count } = await prisma.user.updateMany({
      where: { id: invite.user.id, OR: [{ telegramAccount: null }, { telegramAccount: '' }] },
      data: { telegramAccount },
    });
    if (count === 0) {
      return NextResponse.json({ error: 'This invite was already accepted' }, { status: 409 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    if (
      isTelegramAccountTakenError(error) ||
      (error as { code?: string } | null)?.code === 'P2002'
    ) {
      return NextResponse.json({ error: TELEGRAM_ACCOUNT_TAKEN_MESSAGE }, { status: 409 });
    }
    console.error('Chat invite accept:', error);
    return NextResponse.json({ error: 'Failed to accept the invite' }, { status: 500 });
  }
}
