import { NextRequest, NextResponse } from 'next/server';
import {
  settleCreditsOnApprove,
  settleCreditsOnPayment,
} from '@/lib/club/promocodes/clubPromocodeService';
import { requireClubAdmin, serviceErrorResponse } from '@/lib/club/promocodes/clubPromocodeAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const auth = await requireClubAdmin(request);
    if ('error' in auth) return auth.error;

    const body = await request.json().catch(() => ({}));
    const memberUserId = typeof body.memberUserId === 'string' ? body.memberUserId.trim() : '';
    const mode = body.mode === 'payment' || body.mode === 'approve' ? body.mode : null;
    if (!memberUserId || !mode) {
      return NextResponse.json(
        { error: 'memberUserId and mode (payment|approve) are required' },
        { status: 400 },
      );
    }

    let ledger;
    if (mode === 'payment') {
      ledger = await settleCreditsOnPayment({
        clubId: auth.clubId,
        memberUserId,
        paidMembership: typeof body.paidMembership === 'boolean' ? body.paidMembership : undefined,
        paidSubscription: typeof body.paidSubscription === 'boolean' ? body.paidSubscription : undefined,
      });
    } else {
      ledger = await settleCreditsOnApprove(auth.clubId, memberUserId);
    }

    if (!ledger) {
      return NextResponse.json({ error: 'No credit ledger for this member' }, { status: 404 });
    }
    return NextResponse.json({ ledger });
  } catch (error) {
    return serviceErrorResponse(error, 'POST /api/club/credits/settle');
  }
}