import { NextRequest, NextResponse } from 'next/server';
import { getMemberOnlinePayment } from '@/lib/club/memberOnlinePayments';
import { confirmMemberOnlinePayment } from '@/lib/club/memberOnlineConfirm';

export const dynamic = 'force-dynamic';

/**
 * Satispay calls this when the payment changes state (also when the payer closes the browser
 * before coming back). The status is always read again from Satispay, never trusted from the URL.
 */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const payment = await getMemberOnlinePayment(params.id);
    if (!payment || payment.provider !== 'satispay') return NextResponse.json({ ok: true });
    const satispayId = request.nextUrl.searchParams.get('payment_id') || undefined;
    if (satispayId && payment.providerRef && satispayId !== payment.providerRef) {
      return NextResponse.json({ ok: true });
    }
    await confirmMemberOnlinePayment(payment, { satispayId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('satispay callback:', error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
