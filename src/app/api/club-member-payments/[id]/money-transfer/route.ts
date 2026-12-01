import { NextRequest, NextResponse } from 'next/server';
import {
  getMemberOnlinePayment,
  markMemberOnlinePaymentPaid,
  memberOnlinePaymentStillDue,
  settleMemberOnlinePayment,
  type MoneyTransferSubmission,
} from '@/lib/club/memberOnlinePayments';

export const dynamic = 'force-dynamic';

function text(value: unknown, max = 255): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Public: member submits the money-transfer module for a blue Bank transfer link. */
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const payment = await getMemberOnlinePayment(params.id);
    if (!payment) return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    if (payment.provider !== 'money_transfer') {
      return NextResponse.json({ error: 'This link is not a money-transfer module.' }, { status: 400 });
    }
    if (payment.status === 'paid') {
      return NextResponse.json({ ok: true, alreadyPaid: true });
    }
    if (payment.status === 'cancelled') {
      return NextResponse.json({ error: 'This link is no longer valid.' }, { status: 410 });
    }
    if (!(await memberOnlinePaymentStillDue(payment.id))) {
      return NextResponse.json({ error: 'This payment link is closed.' }, { status: 409 });
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const details: MoneyTransferSubmission = {
      senderName: text(body.senderName, 191),
      beneficiaryName: text(body.beneficiaryName, 191),
      iban: text(body.iban, 64),
      bankName: text(body.bankName, 191),
      paymentDate: text(body.paymentDate, 32),
      croTrn: text(body.croTrn, 120),
      causal: text(body.causal, 1000),
      photoDataUrl: text(body.photoDataUrl, 6_000_000),
    };
    if (!details.senderName || !details.iban || !details.croTrn) {
      return NextResponse.json(
        { error: 'Sender name, IBAN and CRO/TRN are required.' },
        { status: 400 },
      );
    }
    if (details.photoDataUrl && !details.photoDataUrl.startsWith('data:image/')) {
      return NextResponse.json(
        { error: 'Load a photo of the money transfer (image file).' },
        { status: 400 },
      );
    }

    // Create a to-be-verified payment; do not settle balances yet.
    // Cash movements, balances and receipt stay deferred until operator confirm.
    const paymentIds = await settleMemberOnlinePayment(payment, { moneyTransfer: details });
    await markMemberOnlinePaymentPaid(payment.id, `mt:${details.croTrn}`);

    return NextResponse.json({ ok: true, paymentIds });
  } catch (error) {
    console.error('POST money-transfer module:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Could not submit the money transfer.' },
      { status: 500 },
    );
  }
}
