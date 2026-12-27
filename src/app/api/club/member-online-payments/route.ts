import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import {
  applyCreditsToMemberOnlinePayment,
  cancelPendingLinksForRecords,
  createMemberOnlinePayment,
  emailMemberPayLink,
  memberPayLinkContact,
  onlineProviderForMethod,
  readyMemberProviders,
  type MemberOnlineProvider,
  type OnlineReceiptIntent,
} from '@/lib/club/memberOnlinePayments';
import { settleCreditsOnPayment } from '@/lib/club/promocodes/clubPromocodeService';
import { memberGatewayReady } from '@/lib/club/memberPaymentMethods';
import { loadStoredMemberPaymentMethods } from '@/lib/club/memberPaymentMethodsStore';
import { clubAdminLanguage } from '@/lib/club/clubAdminLanguage';
import { getMemberPaymentMode } from '@/lib/payments/paymentSettings';
import {
  isPayLinkChoiceMode,
  PAY_LINK_METHODS,
  payModeLabel,
} from '@/lib/procedures/payModes';
import { registrationOrigin } from '@/lib/registration/registrationFlow';

export const dynamic = 'force-dynamic';

const STAFF_TEXT = {
  en: {
    noProvider:
      'Pay by link needs at least one connected method: Stripe, PayPal or Satispay. Connect it under Payment methods for members.',
    notConnected: (method: string) =>
      `${method} links are not connected yet. Use Credit card, Debit card, Prepaid card, Apple Pay, Google Pay, Stripe, PayPal, Satispay or Pay by link.`,
    chooseRed: 'Choose a red (card/PayPal/Satispay) or blue (Bank transfer) payment method.',
    amount: 'Enter an amount greater than 0.',
    selectDeadline: 'Select at least one deadline to pay.',
    mismatch: 'The amount does not match the selected deadlines.',
    notFound: 'That deadline was not found for this member.',
    exceeds: 'Payment exceeds remaining balance.',
    notReady:
      'Online payment is not connected for the current mode. Save the matching keys under Payment methods for members.',
    failed: 'Could not create the payment link',
  },
  it: {
    noProvider:
      'Pay by link richiede almeno un metodo collegato: Stripe, PayPal o Satispay. Collegalo in Metodi di pagamento per i membri.',
    notConnected: (method: string) =>
      `I link ${method} non sono ancora collegati. Usa Carta di credito, Carta di debito, Carta prepagata, Apple Pay, Google Pay, Stripe, PayPal, Satispay o Pay by link.`,
    chooseRed: 'Scegli un metodo rosso (carta/PayPal/Satispay) o blu (Bonifico).',
    amount: "Inserisci un importo maggiore di 0.",
    selectDeadline: 'Seleziona almeno una scadenza da pagare.',
    mismatch: "L'importo non corrisponde alle scadenze selezionate.",
    notFound: 'Scadenza non trovata per questo membro.',
    exceeds: 'Il pagamento supera il saldo residuo.',
    notReady:
      'Il pagamento online non è collegato per la modalità attuale. Salva le chiavi in Metodi di pagamento per i membri.',
    failed: 'Impossibile creare il link di pagamento',
  },
} as const;

type LineInput = { recordId?: unknown; amount?: unknown };

const CHANNELS = ['mail', 'whatsapp', 'telegram', 'facebook', 'sms'] as const;
type PayLinkChannel = (typeof CHANNELS)[number];

function text(value: unknown, max: number): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function receiptIntent(raw: unknown): OnlineReceiptIntent | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  return {
    documentType: text(value.documentType, 120) || undefined,
    documentNumber: text(value.documentNumber, 120) || undefined,
    annotations: text(value.annotations, 1000) || undefined,
    serviceName: text(value.serviceName, 255) || undefined,
  };
}

async function workspaceAuth(request: NextRequest) {
  const auth = await getClubAuthContext(request);
  if ('error' in auth) return auth;
  if (auth.ctx.workspaceKind !== 'club' && auth.ctx.workspaceKind !== 'team') {
    return {
      error: NextResponse.json({ error: 'Payment links are available for a club or a team' }, { status: 403 }),
    };
  }
  return auth;
}

/** Member email and phone, used to prefill the "send the link by" dialog. */
export async function GET(request: NextRequest) {
  try {
    const auth = await workspaceAuth(request);
    if ('error' in auth) return auth.error;
    const memberUserId = String(request.nextUrl.searchParams.get('memberUserId') ?? '').trim();
    if (!memberUserId) return NextResponse.json({ error: 'Member is required' }, { status: 400 });
    const [contact, language] = await Promise.all([
      memberPayLinkContact(memberUserId),
      clubAdminLanguage(auth.ctx.club.id),
    ]);
    return NextResponse.json({ ...contact, language });
  } catch (error) {
    console.error('GET member online payment contact:', error);
    return NextResponse.json({ email: '', phone: '', language: 'en' });
  }
}

/** Starts a club/team pay link from a reception form; mails it only when Mail is the chosen channel. */
export async function POST(request: NextRequest) {
  try {
    const auth = await workspaceAuth(request);
    if ('error' in auth) return auth.error;

    const body = (await request.json().catch(() => ({}))) as {
      memberUserId?: unknown;
      amountEur?: unknown;
      description?: unknown;
      payMode?: unknown;
      procedureType?: unknown;
      operatorId?: unknown;
      paymentDate?: unknown;
      lines?: LineInput[];
      channel?: unknown;
      email?: unknown;
      receipt?: unknown;
      /** When true, apply the member's assigned club credits to lower the payable amount. */
      applyCredits?: unknown;
    };

    const t = STAFF_TEXT[await clubAdminLanguage(auth.ctx.club.id)];
    const memberUserId = String(body.memberUserId ?? '').trim();
    const payMode = String(body.payMode ?? '').trim();
    const procedureType = String(body.procedureType ?? '').trim();
    const allowChoice = isPayLinkChoiceMode(payMode);
    let provider: MemberOnlineProvider | null = allowChoice ? null : onlineProviderForMethod(payMode);
    const amountEur = Math.round(Number(body.amountEur) * 100) / 100;
    const channelRaw = String(body.channel ?? 'mail').trim().toLowerCase();
    const channel: PayLinkChannel = (CHANNELS as readonly string[]).includes(channelRaw)
      ? (channelRaw as PayLinkChannel)
      : 'mail';
    if (allowChoice) {
      const ready = await readyMemberProviders(auth.ctx.club.id);
      if (ready.length === 0) return NextResponse.json({ error: t.noProvider }, { status: 400 });
      provider = ready[0];
    }
    if (!provider && PAY_LINK_METHODS.includes(payMode)) {
      return NextResponse.json({ error: t.notConnected(payModeLabel(payMode)) }, { status: 400 });
    }
    if (!memberUserId || !provider || !procedureType || procedureType === 'expense') {
      return NextResponse.json({ error: t.chooseRed }, { status: 400 });
    }
    if (!Number.isFinite(amountEur) || amountEur <= 0) {
      return NextResponse.json({ error: t.amount }, { status: 400 });
    }

    const rawLines = Array.isArray(body.lines) ? body.lines : [];
    const grouped = new Map<string, number>();
    for (const line of rawLines) {
      const recordId = String(line.recordId ?? '').trim();
      const amount = Math.round(Number(line.amount) * 100) / 100;
      if (!recordId || !(amount > 0)) continue;
      grouped.set(recordId, Math.round(((grouped.get(recordId) ?? 0) + amount) * 100) / 100);
    }
    if (grouped.size === 0) {
      return NextResponse.json({ error: t.selectDeadline }, { status: 400 });
    }
    const allocated = Math.round([...grouped.values()].reduce((sum, value) => sum + value, 0) * 100) / 100;
    if (Math.abs(allocated - amountEur) > 0.02) {
      return NextResponse.json({ error: t.mismatch }, { status: 400 });
    }

    const procedureTypeRow = await prisma.procedureType.findFirst({
      where: { code: procedureType, isActive: true },
      select: { id: true },
    });
    if (!procedureTypeRow) {
      return NextResponse.json({ error: 'Unknown payment type' }, { status: 400 });
    }

    for (const recordId of grouped.keys()) {
      const record = await prisma.procedureRecord.findFirst({
        where: {
          id: recordId,
          clubId: auth.ctx.club.id,
          memberId: memberUserId,
          procedureTypeId: procedureTypeRow.id,
          status: 'ACTIVE',
        },
        select: { id: true, balanceAmount: true },
      });
      if (!record) {
        return NextResponse.json({ error: t.notFound }, { status: 404 });
      }
      if (Number(record.balanceAmount) + 0.001 < (grouped.get(recordId) ?? 0)) {
        return NextResponse.json({ error: t.exceeds }, { status: 400 });
      }
    }

    // Stripe / PayPal / Satispay need club gateway keys. Money-transfer (blue) links do not.
    if (provider !== 'money_transfer') {
      const stored = await loadStoredMemberPaymentMethods(auth.ctx.club.id);
      const siteMode = await getMemberPaymentMode();
      if (!memberGatewayReady(stored, provider, siteMode)) {
        return NextResponse.json({ error: t.notReady }, { status: 400 });
      }
    }

    const member = await prisma.user.findUnique({
      where: { id: memberUserId },
      select: { name: true, username: true },
    });
    const description = text(body.description, 255) || 'Payment';
    const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.paymentDate ?? ''))
      ? String(body.paymentDate)
      : new Date().toISOString().slice(0, 10);
    const operatorId = String(body.operatorId ?? '').trim() || auth.ctx.userId;

    const replaced = await cancelPendingLinksForRecords(auth.ctx.club.id, [...grouped.keys()]);
    let payment = await createMemberOnlinePayment({
      entityId: auth.ctx.club.id,
      entityName: auth.ctx.club.name,
      memberUserId,
      memberName: member?.name?.trim() || member?.username || 'Member',
      createdByUserId: auth.ctx.userId,
      provider,
      allowChoice,
      amountEur,
      description,
      settlement: [...grouped.entries()].map(([recordId, amount]) => ({
        procedureType,
        recordId,
        amount,
        payMode,
        operatorId,
        paymentDate,
        description,
      })),
      receipt: receiptIntent(body.receipt),
    });

    let credits: {
      applied: boolean;
      discountEur: number;
      creditsSpent: number;
      amountAfter: number;
      paidByCreditsOnly: boolean;
    } | null = null;

    if (body.applyCredits === true) {
      try {
        const applied = await applyCreditsToMemberOnlinePayment(payment.id);
        payment = applied.payment;
        credits = {
          applied: true,
          discountEur: applied.quote.discountEur,
          creditsSpent: applied.quote.creditsToSpend,
          amountAfter: applied.quote.amountAfter,
          paidByCreditsOnly: applied.paidByCreditsOnly,
        };
        if (applied.paidByCreditsOnly) {
          await settleCreditsOnPayment({
            clubId: auth.ctx.club.id,
            memberUserId,
            paidMembership: procedureType === 'membership',
            paidSubscription:
              procedureType === 'course_subscription' || procedureType === 'event_subscription',
          }).catch((e) => console.warn('settleCreditsOnPayment after credits-only link:', e));
        }
      } catch (e) {
        console.warn('applyCredits on member online payment:', e);
        credits = {
          applied: false,
          discountEur: 0,
          creditsSpent: 0,
          amountAfter: payment.amountEur,
          paidByCreditsOnly: false,
        };
      }
    }

    const payUrl = `${registrationOrigin(request)}/pay/club/${payment.id}`;
    let emailed = false;
    if (channel === 'mail' && payment.status === 'pending') {
      emailed = await emailMemberPayLink({
        memberUserId,
        entityId: auth.ctx.club.id,
        entityName: auth.ctx.club.name,
        amountEur: payment.amountEur,
        payUrl,
        description,
        to: text(body.email, 191) || undefined,
      }).catch(() => false);
    }

    return NextResponse.json({
      ok: true,
      payUrl,
      emailed,
      channel,
      replacedLinks: replaced,
      entityName: auth.ctx.club.name,
      amountEur: payment.amountEur,
      status: payment.status,
      credits,
    });
  } catch (error) {
    console.error('POST member online payment:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Could not create the payment link' },
      { status: 500 },
    );
  }
}
