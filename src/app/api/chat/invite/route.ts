import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { signChatInviteToken, verifyToken } from '@/lib/auth';
import { loadOwnedClubMemberIds } from '@/lib/chat/chatInvitees';
import { loadChatPrivacyMap, loadInviterName } from '@/lib/chat/loadChatPrivacy';
import { loadClubStaffPeers } from '@/lib/chat/clubStaffPeers';
import { sendIonosEmail } from '@/lib/ionosEmail';
import { resolveMessageDatabaseUserId } from '@/lib/messages/resolveMessageUserId';
import { resolvePublicOrigin } from '@/lib/siteUrl';

export const dynamic = 'force-dynamic';

const RESEND_WAIT_MS = 10 * 60 * 1000;
/** Any Movesbook user can be invited, so each sender gets a daily limit (per server process). */
const MAX_USER_INVITES_PER_DAY = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const userInvitesSentAt = new Map<string, number[]>();
/** Last invite per club (or any sender, for Movesbook users) + person (per server process) so repeated clicks do not flood an inbox. */
const lastSentAt = new Map<string, number>();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * POST { userId, audience, clubId? } - emails a chat invite to someone without a Telegram ID.
 * club-staff / club-member: the club owner invites that club's people.
 * movesbook-user: anyone invites a normal Movesbook user who is not hidden from the list.
 */
export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    const decoded = authHeader?.startsWith('Bearer ') ? verifyToken(authHeader.slice(7)) : null;
    if (!decoded?.userId) {
      return NextResponse.json({ error: 'Authorization required' }, { status: 401 });
    }
    const myId = await resolveMessageDatabaseUserId(decoded.userId, decoded.userType);
    if (!myId) {
      return NextResponse.json({ error: 'User not found' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
    const clubId = typeof body?.clubId === 'string' ? body.clubId.trim() : '';
    const audience = body?.audience;
    const isUserInvite = audience === 'movesbook-user';
    if (!isUserInvite && audience !== 'club-staff' && audience !== 'club-member') {
      return NextResponse.json({ error: 'This chat type has no invites' }, { status: 400 });
    }
    if (!userId || (!isUserInvite && !clubId)) {
      return NextResponse.json({ error: 'userId and clubId are required' }, { status: 400 });
    }

    let inviterName: string;
    if (isUserInvite) {
      if ((await loadChatPrivacyMap([userId])).get(userId)?.hideFromUsers) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }
      inviterName = (await loadInviterName(myId)) ?? 'A Movesbook user';
    } else {
      const club = await prisma.club.findFirst({
        where: { id: clubId, adminId: myId },
        select: { name: true },
      });
      if (!club) {
        return NextResponse.json({ error: 'Only the club owner can send invites' }, { status: 403 });
      }
      const inClub =
        audience === 'club-staff'
          ? (await loadClubStaffPeers(myId, clubId)).typeLabelByUserId.has(userId)
          : (await loadOwnedClubMemberIds(myId, clubId))?.has(userId);
      if (!inClub) {
        return NextResponse.json(
          {
            error:
              audience === 'club-staff'
                ? 'This person is not staff of the club'
                : 'This person is not a member of the club',
          },
          { status: 404 },
        );
      }
      inviterName = club.name?.trim() || 'Your club';
    }

    const invitee = await prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true, telegramAccount: true, superAdminId: true },
    });
    if (!invitee || (isUserInvite && invitee.superAdminId)) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }
    if (invitee.telegramAccount) {
      return NextResponse.json({ error: 'This person can already chat' }, { status: 409 });
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(invitee.email ?? '')) {
      return NextResponse.json({ error: 'This person has no valid email address' }, { status: 400 });
    }

    const key = `${isUserInvite ? 'user' : clubId}:${userId}`;
    if (Date.now() - (lastSentAt.get(key) ?? 0) < (isUserInvite ? DAY_MS : RESEND_WAIT_MS)) {
      return NextResponse.json(
        {
          error: isUserInvite
            ? 'This person was already invited today. Try again tomorrow.'
            : 'Invite already sent. You can send it again in 10 minutes.',
        },
        { status: 429 },
      );
    }
    if (isUserInvite) {
      const recent = (userInvitesSentAt.get(myId) ?? []).filter((t) => Date.now() - t < DAY_MS);
      if (recent.length >= MAX_USER_INVITES_PER_DAY) {
        return NextResponse.json(
          { error: `You can invite up to ${MAX_USER_INVITES_PER_DAY} Movesbook users a day.` },
          { status: 429 },
        );
      }
      userInvitesSentAt.set(myId, [...recent, Date.now()]);
    }
    lastSentAt.set(key, Date.now());

    const link = `${resolvePublicOrigin(request)}/chat-invite/${signChatInviteToken(
      isUserInvite ? { inviteeId: userId, inviterId: myId } : { inviteeId: userId, clubId },
    )}`;
    try {
      await sendIonosEmail({
        to: invitee.email,
        subject: `${inviterName} invites you to chat on Movesbook`,
        html: `<p>Hello ${escapeHtml(invitee.name)},</p>
<p><strong>${escapeHtml(inviterName)}</strong> invites you to the Movesbook chat. To take part you need a Telegram username; the page below shows you how to get one and add it to your account.</p>
<p><a href="${link}">Accept the invite</a></p>
<p>This link is personal and expires in 14 days. If you did not expect it, you can ignore this email.</p>`,
        text: `Hello ${invitee.name},\n\n${inviterName} invites you to the Movesbook chat. Accept the invite:\n${link}\n\nThis link is personal and expires in 14 days. If you did not expect it, you can ignore this email.`,
      });
    } catch (error) {
      lastSentAt.delete(key);
      console.error('Chat invite email failed:', error);
      return NextResponse.json({ error: 'The invite email could not be sent' }, { status: 502 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Chat invite POST:', error);
    return NextResponse.json({ error: 'Failed to send invite' }, { status: 500 });
  }
}
