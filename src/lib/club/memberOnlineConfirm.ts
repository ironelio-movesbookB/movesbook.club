import { prisma } from '@/lib/prisma';
import {
  credentialsForMemberPayment,
  getMemberOnlinePayment,
  getMemberOnlineSettlement,
  markMemberOnlinePaymentPaid,
  recordMemberPaymentError,
  settleMemberOnlinePayment,
  type MemberOnlinePayment,
} from '@/lib/club/memberOnlinePayments';
import { settleCreditsOnPayment } from '@/lib/club/promocodes/clubPromocodeService';
import { clubAdminLanguage } from '@/lib/club/clubAdminLanguage';
import { currencyMinorUnits, retrieveStripeCheckoutSession } from '@/lib/payments/stripeRest';
import { capturePaypalOrder, currencyValue } from '@/lib/payments/paypalRest';
import { retrieveSatispayPayment, type ActiveSatispayCredentials } from '@/lib/payments/satispayRest';
import { payErrorCode, type PayErrorCode } from '@/lib/payments/paymentErrorCodes';
import type { ActivePaypalCredentials, ActiveStripeCredentials } from '@/lib/payments/paymentSettings';

const PAID_CHAT = {
  en: (amount: string, provider: string, entity: string) =>
    `Payment received: ${amount} by ${provider}. The money is in the ${entity} account.`,
  it: (amount: string, provider: string, entity: string) =>
    `Pagamento ricevuto: ${amount} con ${provider}. Il denaro è sul conto di ${entity}.`,
} as const;

export type ConfirmResult =
  | { paid: true }
  /** The payer did not finish (cancelled or still pending at the provider): not an error. */
  | { paid: false; notCompleted: true }
  | { paid: false; code: PayErrorCode };

const PROVIDER_NAME = { stripe: 'card', paypal: 'PayPal', satispay: 'Satispay' } as const;

async function tellTheClub(paymentId: string, text: string) {
  const payment = await getMemberOnlinePayment(paymentId);
  if (!payment || payment.createdByUserId === payment.memberUserId) return;
  const [user1Id, user2Id] = [payment.createdByUserId, payment.memberUserId].sort();
  const conversation = await prisma.chatConversation.upsert({
    where: { user1Id_user2Id: { user1Id, user2Id } },
    update: {},
    create: { user1Id, user2Id },
    select: { id: true },
  });
  await prisma.chatMessage.create({
    data: { conversationId: conversation.id, senderId: payment.createdByUserId, content: text },
  });
}

/**
 * Checks the payment at the provider and, when paid, settles the deadlines once.
 * Provider messages are saved on the row; the caller only gets a short code.
 */
export async function confirmMemberOnlinePayment(
  payment: MemberOnlinePayment,
  refs: { sessionId?: string; orderId?: string; satispayId?: string },
): Promise<ConfirmResult> {
  if (payment.status === 'paid') return { paid: true };
  const provider = payment.provider;
  if (provider === 'money_transfer') {
    return { paid: false, code: '99' };
  }
  const credentials = await credentialsForMemberPayment(payment);
  if (!credentials) {
    const code = payErrorCode(provider, 'connect');
    await recordMemberPaymentError(payment.id, code, `${provider} keys missing at confirm`);
    return { paid: false, code };
  }

  let ref = '';
  try {
    if (provider === 'stripe') {
      const sessionId = (refs.sessionId || payment.providerRef || '').trim();
      if (!sessionId) return { paid: false, notCompleted: true };
      const session = await retrieveStripeCheckoutSession(credentials as ActiveStripeCredentials, sessionId);
      if (!session.paid) return { paid: false, notCompleted: true };
      const valid =
        session.currency === payment.currency.toLowerCase() &&
        session.amountCents === currencyMinorUnits(payment.amountEur, payment.currency) &&
        session.reference === payment.id;
      if (!valid) throw new Error(`Stripe session ${sessionId} does not match the payment`);
      ref = session.paymentIntent || sessionId;
    } else if (provider === 'satispay') {
      const satispayId = (refs.satispayId || payment.providerRef || '').trim();
      if (!satispayId) return { paid: false, notCompleted: true };
      const result = await retrieveSatispayPayment(credentials as ActiveSatispayCredentials, satispayId);
      if (!result.accepted) return { paid: false, notCompleted: true };
      const valid =
        result.currency === 'EUR' &&
        result.amountCents === Math.round(payment.amountEur * 100) &&
        result.reference === payment.id;
      if (!valid) throw new Error(`Satispay payment ${satispayId} does not match the payment`);
      ref = satispayId;
    } else {
      const orderId = (refs.orderId || payment.providerRef || '').trim();
      if (!orderId) return { paid: false, notCompleted: true };
      const capture = await capturePaypalOrder(credentials as ActivePaypalCredentials, orderId, payment.id);
      if (!capture.completed) return { paid: false, notCompleted: true };
      const valid =
        capture.currency === payment.currency &&
        capture.amountValue === currencyValue(payment.amountEur, payment.currency) &&
        capture.reference === payment.id;
      if (!valid) throw new Error(`PayPal order ${orderId} does not match the payment`);
      ref = capture.captureId || orderId;
    }
  } catch (error) {
    const code = payErrorCode(provider, 'confirm');
    const message = error instanceof Error ? error.message : String(error);
    console.error('club member confirm:', payment.id, code, message);
    await recordMemberPaymentError(payment.id, code, message);
    return { paid: false, code };
  }

  if (!(await markMemberOnlinePaymentPaid(payment.id, ref))) return { paid: true };
  // The money is already taken, so a settle error is logged instead of failing the member's page.
  await settleMemberOnlinePayment(payment).catch((error) => {
    console.error('club member settle:', payment.id, error);
    void recordMemberPaymentError(payment.id, 'settle', error instanceof Error ? error.message : String(error));
  });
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
    console.warn('settleCreditsOnPayment after member online confirm:', e);
  }
  const amountLabel = `${payment.currency === 'EUR' ? '€' : `${payment.currency} `}${payment.amountEur.toFixed(2)}`;
  const lang = await clubAdminLanguage(payment.entityId).catch(() => 'en' as const);
  await tellTheClub(
    payment.id,
    PAID_CHAT[lang](amountLabel, PROVIDER_NAME[provider], payment.entityName),
  ).catch(() => undefined);
  return { paid: true };
}
