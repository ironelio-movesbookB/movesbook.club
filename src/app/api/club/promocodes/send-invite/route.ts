import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendClubPromocodeInvite } from '@/lib/club/promocodes/clubPromocodeService';
import {
  requireClubMemberOrAdmin,
  serviceErrorResponse,
} from '@/lib/club/promocodes/clubPromocodeAuth';
import { sendClubInviteEmail } from '@/lib/club/promocodes/clubInviteEmail';
import { resolvePublicOrigin } from '@/lib/siteUrl';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const clubIdFromBody = typeof body.clubId === 'string' ? body.clubId : null;
    const auth = await requireClubMemberOrAdmin(request, clubIdFromBody);
    if ('error' in auth) return auth.error;

    const promocodeId = typeof body.promocodeId === 'string' ? body.promocodeId : '';
    const receiverEmail = typeof body.receiverEmail === 'string' ? body.receiverEmail.trim() : '';
    if (!promocodeId || !receiverEmail) {
      return NextResponse.json(
        { error: 'promocodeId and receiverEmail are required' },
        { status: 400 },
      );
    }

    const contactType =
      body.contactType === 'secondary' || body.contactType === 'primary'
        ? body.contactType
        : 'primary';

    const message =
      typeof body.message === 'string'
        ? body.message
        : typeof body.emailBody === 'string'
          ? body.emailBody
          : null;

    const apply = await sendClubPromocodeInvite(auth.clubId, {
      promocodeId,
      senderUserId: auth.userId,
      receiverEmail,
      contactType,
      secondarySenderId:
        typeof body.secondarySenderId === 'string' ? body.secondarySenderId : null,
      locality:
        typeof body.locality === 'string'
          ? body.locality
          : body.locality === null
            ? null
            : undefined,
      inviteMode: typeof body.inviteMode === 'string' ? body.inviteMode : 'email',
    });

    const [promo, club, sender] = await Promise.all([
      prisma.clubPromocodeSetting.findUnique({
        where: { id: promocodeId },
        select: { code: true },
      }),
      prisma.club.findUnique({
        where: { id: auth.clubId },
        select: { name: true },
      }),
      prisma.user.findUnique({
        where: { id: auth.userId },
        select: { firstName: true, surname: true, username: true, email: true, name: true },
      }),
    ]);

    const code = promo?.code || '';
    const clubName = club?.name || auth.clubName || 'Club';
    const senderName =
      [sender?.firstName, sender?.surname].filter(Boolean).join(' ') ||
      sender?.name ||
      sender?.username ||
      'A club member';

    if (!code) {
      await prisma.clubPromocodeApply.delete({ where: { id: apply.id } }).catch(() => undefined);
      return NextResponse.json({ error: 'Promocode code missing' }, { status: 500 });
    }

    const skipEmail = body.skipEmail === true;
    let joinUrl: string | null = null;

    if (!skipEmail) {
      try {
        const origin = resolvePublicOrigin(request);
        const sent = await sendClubInviteEmail({
          to: receiverEmail,
          clubName,
          senderName,
          senderEmail: sender?.email || null,
          code,
          message,
          origin,
          clubId: auth.clubId,
          lang: body.lang === 'it' ? 'it' : 'en',
        });
        joinUrl = sent.joinUrl;
      } catch (e) {
        // Do not leave a silent "invite saved" when mail fails — roll back the apply.
        await prisma.clubPromocodeApply.delete({ where: { id: apply.id } }).catch(() => undefined);
        await prisma.clubPromocodeSetting
          .update({
            where: { id: promocodeId },
            data: { usedCount: { decrement: 1 } },
          })
          .catch(() => undefined);
        const emailError = e instanceof Error ? e.message : 'Failed to send invite email';
        console.warn('club send-invite email:', e);
        return NextResponse.json(
          { error: `Invite email failed: ${emailError}` },
          { status: 502 },
        );
      }
    }

    return NextResponse.json(
      { apply, emailSent: !skipEmail, joinUrl },
      { status: 201 },
    );
  } catch (error) {
    return serviceErrorResponse(error, 'POST /api/club/promocodes/send-invite');
  }
}
