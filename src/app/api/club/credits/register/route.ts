import { NextRequest, NextResponse } from 'next/server';
import { registerWithClubPromocode } from '@/lib/club/promocodes/clubPromocodeService';
import { requireLoggedInUser, serviceErrorResponse } from '@/lib/club/promocodes/clubPromocodeAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const auth = await requireLoggedInUser(request);
    if ('error' in auth) return auth.error;

    const body = await request.json().catch(() => ({}));
    const clubId = typeof body.clubId === 'string' ? body.clubId.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!clubId || !code) {
      return NextResponse.json({ error: 'clubId and code are required' }, { status: 400 });
    }

    // Self-serve join never trusts client paid flags — unpaid → pending;
    // club payment verification / membership approve settle credits later.
    const result = await registerWithClubPromocode({
      clubId,
      code,
      receiverUserId: auth.userId,
      locality: typeof body.locality === 'string' ? body.locality : body.locality === null ? null : undefined,
      paidMembership: false,
      paidSubscription: false,
      subscriptionLabel:
        typeof body.subscriptionLabel === 'string'
          ? body.subscriptionLabel
          : body.subscriptionLabel === null
            ? null
            : undefined,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return serviceErrorResponse(error, 'POST /api/club/credits/register');
  }
}