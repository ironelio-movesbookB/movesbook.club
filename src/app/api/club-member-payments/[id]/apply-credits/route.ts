import { NextRequest, NextResponse } from 'next/server';
import {
  applyCreditsToMemberOnlinePayment,
  getMemberOnlinePayment,
  getMemberOnlineSettlement,
} from '@/lib/club/memberOnlinePayments';
import { settleCreditsOnPayment } from '@/lib/club/promocodes/clubPromocodeService';

export const dynamic = 'force-dynamic';

/**
 * Public pay-page action: apply the member's assigned club credits to reduce what they pay.
 * Credits are deducted immediately; cancelled/replaced links restore them.
 */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const payment = await getMemberOnlinePayment(params.id);
    if (!payment) return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    if (payment.status !== 'pending') {
      return NextResponse.json({ error: 'Payment is not pending' }, { status: 400 });
    }

    const body = (await request.json().catch(() => ({}))) as { creditsToSpend?: unknown };
    const creditsToSpend =
      typeof body.creditsToSpend === 'number'
        ? body.creditsToSpend
        : typeof body.creditsToSpend === 'string' && body.creditsToSpend.trim()
          ? Number(body.creditsToSpend)
          : null;

    const result = await applyCreditsToMemberOnlinePayment(payment.id, {
      creditsToSpend: creditsToSpend != null && Number.isFinite(creditsToSpend) ? creditsToSpend : null,
    });

    if (result.paidByCreditsOnly) {
      try {
        const settlement = await getMemberOnlineSettlement(payment.id);
        const types = new Set(
          (settlement?.lines || []).map((line) => String(line.procedureType || '').toLowerCase()),
        );
        await settleCreditsOnPayment({
          clubId: payment.entityId,
          memberUserId: payment.memberUserId,
          paidMembership: types.has('membership'),
          paidSubscription:
            types.has('course_subscription') || types.has('event_subscription'),
        });
      } catch (e) {
        console.warn('settleCreditsOnPayment after credits-only pay:', e);
      }
    }

    return NextResponse.json({
      ok: true,
      amountEur: result.payment.amountEur,
      status: result.payment.status,
      paidByCreditsOnly: result.paidByCreditsOnly,
      discountEur: result.quote.discountEur,
      creditsSpent: result.quote.creditsToSpend,
      amountAfter: result.quote.amountAfter,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not apply club credits';
    const status = /already applied|not pending|not found|enough|disabled|cannot/i.test(message)
      ? 400
      : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
