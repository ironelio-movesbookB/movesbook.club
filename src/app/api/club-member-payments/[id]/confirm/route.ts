import { NextRequest, NextResponse } from 'next/server';
import { getMemberOnlinePayment } from '@/lib/club/memberOnlinePayments';
import { confirmMemberOnlinePayment } from '@/lib/club/memberOnlineConfirm';
import { clubAdminLanguage } from '@/lib/club/clubAdminLanguage';
import { payErrorText } from '@/lib/payments/paymentErrorCodes';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      sessionId?: string;
      orderId?: string;
      satispayId?: string;
    };
    const payment = await getMemberOnlinePayment(params.id);
    if (!payment) return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    const result = await confirmMemberOnlinePayment(payment, body);
    if (result.paid) return NextResponse.json({ paid: true });
    if ('notCompleted' in result) return NextResponse.json({ paid: false, notCompleted: true });
    const text = payErrorText(result.code, await clubAdminLanguage(payment.entityId));
    return NextResponse.json({ paid: false, code: result.code, title: text.title, error: text.message }, { status: 402 });
  } catch (error) {
    console.error('club member confirm:', error);
    return NextResponse.json({ paid: false, code: '99', error: 'Could not confirm the payment' }, { status: 502 });
  }
}
