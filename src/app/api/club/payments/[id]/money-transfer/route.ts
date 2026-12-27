import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubAuthContext } from '@/lib/procedures';
import { loadPaymentMoneyTransfer } from '@/lib/procedures/moneyTransferStorage';

export const dynamic = 'force-dynamic';

/** GET — full Money Transfer module for Archive Pay mode click (includes photo). */
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;

    const paymentId = String(params.id ?? '').trim();
    if (!paymentId) {
      return NextResponse.json({ error: 'paymentId is required' }, { status: 400 });
    }

    const payment = await prisma.procedurePayment.findFirst({
      where: { id: paymentId, procedureRecord: { clubId: auth.ctx.club.id } },
      select: { id: true },
    });
    if (!payment) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }

    const moneyTransfer = await loadPaymentMoneyTransfer(payment.id);
    return NextResponse.json({ moneyTransfer });
  } catch (error) {
    console.error('GET payment money-transfer:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
