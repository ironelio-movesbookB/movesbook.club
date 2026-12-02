import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubAuthContext, procedureService } from '@/lib/procedures';
import {
  ensurePaymentVerificationColumn,
  loadToBeVerifiedPaymentIds,
  setPaymentToBeVerified,
} from '@/lib/procedures/paymentVerification';
import { sendShopInvoiceForConfirmedPayment } from '@/lib/shop/service';
import {
  loadMoneyTransferEnvelope,
  moneyTransferArchiveNotes,
  normalizeMoneyTransfer,
  savePaymentMoneyTransfer,
} from '@/lib/procedures/moneyTransferStorage';
import { settleCreditsOnPayment } from '@/lib/club/promocodes/clubPromocodeService';

export const dynamic = 'force-dynamic';

/** POST { paymentId } — confirms a payment stored as "To be verified" (Archive of Payments). */
export async function POST(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;

    const body = (await request.json().catch(() => ({}))) as {
      paymentId?: unknown;
      notes?: unknown;
      moneyTransfer?: Record<string, unknown>;
    };
    const paymentId = String(body.paymentId ?? '').trim();
    if (!paymentId) {
      return NextResponse.json({ error: 'paymentId is required' }, { status: 400 });
    }

    const payment = await prisma.procedurePayment.findFirst({
      where: { id: paymentId, procedureRecord: { clubId: auth.ctx.club.id } },
      select: {
        id: true,
        notes: true,
        procedureRecord: {
          select: {
            memberId: true,
            clubId: true,
            procedureType: { select: { code: true } },
          },
        },
      },
    });
    if (!payment) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }
    await ensurePaymentVerificationColumn();
    const pending = await loadToBeVerifiedPaymentIds([payment.id]);
    if (!pending.has(payment.id)) {
      return NextResponse.json({ error: 'This payment is already confirmed' }, { status: 409 });
    }

    const existingEnvelope = await loadMoneyTransferEnvelope(payment.id);
    const mt = normalizeMoneyTransfer(body.moneyTransfer);
    if (mt) {
      await savePaymentMoneyTransfer(payment.id, mt, {
        deferredSettlement: existingEnvelope?.deferredSettlement ?? true,
        pendingReceipt: existingEnvelope?.pendingReceipt ?? null,
      });
      // Keep payment notes as CRO + causal; full details stay in moneyTransferJson.
      await prisma.procedurePayment.update({
        where: { id: payment.id },
        data: { notes: moneyTransferArchiveNotes(mt) },
      });
    } else {
      const extra = String(body.notes ?? '').trim();
      if (extra) {
        const previous = String(payment.notes ?? '').trim();
        await prisma.procedurePayment.update({
          where: { id: payment.id },
          data: { notes: previous ? `${previous}\n${extra}` : extra },
        });
      }
    }

    // Apply deferred balance updates and create the pending receipt now.
    await procedureService.applyDeferredPaymentSettlement(payment.id);

    await setPaymentToBeVerified(payment.id, false);
    await sendShopInvoiceForConfirmedPayment(payment.id).catch((error) => {
      console.error('Payment confirmed, but the shop invoice email failed:', error);
    });

    if (auth.ctx.workspaceKind === 'club' && payment.procedureRecord?.memberId) {
      try {
        const code = String(payment.procedureRecord.procedureType?.code || '').toLowerCase();
        await settleCreditsOnPayment({
          clubId: payment.procedureRecord.clubId || auth.ctx.club.id,
          memberUserId: payment.procedureRecord.memberId,
          paidMembership: code === 'membership',
          paidSubscription: code === 'course_subscription' || code === 'event_subscription',
        });
      } catch (e) {
        console.warn('settleCreditsOnPayment after verification:', e);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('POST payment verification:', error);
    const message = error instanceof Error ? error.message : 'Internal server error';
    const status = /exceeds remaining balance|not found/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
