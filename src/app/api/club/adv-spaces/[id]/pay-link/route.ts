import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import { resolveSponsorWorkspace, sponsorErrorResponse } from '@/lib/club/sponsors/sponsorApi';
import {
  AdvSpaceError,
  createAdvSpaceOnlinePayLink,
} from '@/lib/club/advSpaces/advSpaceService';
import { emailMemberPayLink } from '@/lib/club/memberOnlinePayments';
import { registrationOrigin } from '@/lib/registration/registrationFlow';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Create PayPal/Stripe (or choice) pay link for the first unpaid ADV installment; optionally email it. */
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const auth = await resolveSponsorWorkspace(request);
  if ('error' in auth) return auth.error;
  const clubAuth = await getClubAuthContext(request);
  if ('error' in clubAuth) return clubAuth.error;

  try {
    const body = await request.json().catch(() => ({}));
    const sendEmail = Boolean(body?.sendEmail);
    const to = typeof body?.email === 'string' ? body.email.trim() : '';
    const provider =
      body?.provider === 'stripe' || body?.provider === 'paypal' ? body.provider : 'paypal';

    const user = await prisma.user.findUnique({
      where: { id: clubAuth.ctx.userId },
      select: { email: true, username: true, firstName: true, lastName: true },
    });
    const memberName =
      [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
      user?.username ||
      'Club admin';

    const link = await createAdvSpaceOnlinePayLink({
      ws: auth.ws,
      purchaseId: params.id,
      userId: clubAuth.ctx.userId,
      entityName: clubAuth.ctx.club.name || 'Club',
      memberName,
      provider,
      allowChoice: true,
    });

    const origin = registrationOrigin(request);
    const payUrl = `${origin}/pay/club/${encodeURIComponent(link.onlinePaymentId)}`;

    let emailed = false;
    if (sendEmail) {
      emailed = await emailMemberPayLink({
        memberUserId: clubAuth.ctx.userId,
        entityId: auth.ws.id,
        entityName: clubAuth.ctx.club.name || 'Movesbook',
        amountEur: link.amountEur,
        payUrl,
        description: link.description,
        to: to || user?.email || undefined,
      });
    }

    return NextResponse.json({
      onlinePaymentId: link.onlinePaymentId,
      payUrl,
      amountEur: link.amountEur,
      emailed,
    });
  } catch (error) {
    if (error instanceof AdvSpaceError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return sponsorErrorResponse(error, 'POST /api/club/adv-spaces/[id]/pay-link');
  }
}
