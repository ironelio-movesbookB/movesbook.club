import { NextRequest, NextResponse } from 'next/server';
import {
  credentialsForMemberPayment,
  getMemberOnlinePayment,
  isMemberOnlineProvider,
  readyMemberProviders,
  recordMemberPaymentError,
  setMemberOnlineCheckout,
  setMemberOnlineProvider,
  type MemberOnlineProvider,
} from '@/lib/club/memberOnlinePayments';
import { clubAdminLanguage } from '@/lib/club/clubAdminLanguage';
import { createPaypalOrder } from '@/lib/payments/paypalRest';
import { createStripeCheckoutSession } from '@/lib/payments/stripeRest';
import { createSatispayPayment, type ActiveSatispayCredentials } from '@/lib/payments/satispayRest';
import { payErrorCode, payErrorText, type PayErrorCode } from '@/lib/payments/paymentErrorCodes';
import { registrationOrigin } from '@/lib/registration/registrationFlow';
import type { ActivePaypalCredentials, ActiveStripeCredentials } from '@/lib/payments/paymentSettings';

export const dynamic = 'force-dynamic';

async function codedError(
  paymentId: string,
  entityId: string,
  code: PayErrorCode,
  technical: string,
  status: number,
) {
  console.error('club member checkout:', paymentId, code, technical);
  await recordMemberPaymentError(paymentId, code, technical);
  const text = payErrorText(code, await clubAdminLanguage(entityId));
  return NextResponse.json({ error: text.message, code, title: text.title }, { status });
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  const payment = await getMemberOnlinePayment(params.id).catch(() => null);
  if (!payment) return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
  const origin = registrationOrigin(request);
  const pageUrl = `${origin}/pay/club/${payment.id}`;
  if (payment.status === 'paid') return NextResponse.json({ url: pageUrl });
  if (payment.status === 'cancelled') {
    return NextResponse.json(
      { error: 'This payment link was replaced by a newer one. Use the latest link you received.' },
      { status: 410 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as { provider?: string };
  let provider: MemberOnlineProvider = payment.provider;
  if (payment.allowChoice && isMemberOnlineProvider(body.provider)) {
    const ready = await readyMemberProviders(payment.entityId, payment.currency);
    if (!ready.includes(body.provider)) {
      return codedError(payment.id, payment.entityId, '31', `provider ${body.provider} not ready`, 400);
    }
    provider = body.provider;
    await setMemberOnlineProvider(payment.id, provider);
  }

  const credentials = await credentialsForMemberPayment(payment, provider);
  if (!credentials) {
    return codedError(
      payment.id,
      payment.entityId,
      payErrorCode(provider, 'connect'),
      `${provider} keys missing for the site mode`,
      400,
    );
  }

  try {
    if (provider === 'stripe') {
      const stripe = credentials as ActiveStripeCredentials;
      const session = await createStripeCheckoutSession(stripe, {
        amountEur: payment.amountEur,
        currency: payment.currency,
        productName: payment.description,
        reference: payment.id,
        successUrl: `${pageUrl}?provider=stripe&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${pageUrl}?cancelled=1`,
      });
      await setMemberOnlineCheckout(payment.id, { mode: stripe.mode, ref: session.id });
      return NextResponse.json({ url: session.url });
    }

    if (provider === 'satispay') {
      const satispay = credentials as ActiveSatispayCredentials;
      const created = await createSatispayPayment(satispay, {
        amountEur: payment.amountEur,
        reference: payment.id,
        description: payment.description,
        redirectUrl: `${pageUrl}?provider=satispay`,
        callbackUrl: `${origin}/api/club-member-payments/${payment.id}/satispay-callback?payment_id={uuid}`,
      });
      await setMemberOnlineCheckout(payment.id, { mode: satispay.mode, ref: created.id });
      return NextResponse.json({ url: created.url });
    }

    const paypal = credentials as ActivePaypalCredentials;
    const order = await createPaypalOrder(paypal, {
      amountEur: payment.amountEur,
      currency: payment.currency,
      description: payment.description,
      reference: payment.id,
      returnUrl: `${pageUrl}?provider=paypal`,
      cancelUrl: `${pageUrl}?cancelled=1`,
    });
    await setMemberOnlineCheckout(payment.id, { mode: paypal.mode, ref: order.id });
    return NextResponse.json({ url: order.approveUrl });
  } catch (error) {
    return codedError(
      payment.id,
      payment.entityId,
      payErrorCode(provider, 'start'),
      error instanceof Error ? error.message : String(error),
      502,
    );
  }
}
