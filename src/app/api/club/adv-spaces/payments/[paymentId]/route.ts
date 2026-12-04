import { NextRequest, NextResponse } from 'next/server';
import { resolveSponsorWorkspace, sponsorErrorResponse } from '@/lib/club/sponsors/sponsorApi';
import { AdvSpaceError, settleAdvSpacePayment } from '@/lib/club/advSpaces/advSpaceService';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ paymentId: string }> };

/** Partial pay on an ADV purchase installment — Cost stays fixed; Paid/Rest update. */
export async function POST(request: NextRequest, context: Ctx) {
  const auth = await resolveSponsorWorkspace(request);
  if ('error' in auth) return auth.error;
  try {
    const { paymentId } = await context.params;
    const body = await request.json().catch(() => ({}));
    await settleAdvSpacePayment(auth.ws, paymentId, {
      paidAmount: Number(body?.paidAmount ?? body?.amount ?? 0),
      payMode: String(body?.payMode || ''),
      operatorUsername: String(body?.operatorUsername || ''),
      paymentDate: body?.paymentDate ? String(body.paymentDate) : undefined,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AdvSpaceError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return sponsorErrorResponse(error, 'POST /api/club/adv-spaces/payments/[paymentId]');
  }
}
