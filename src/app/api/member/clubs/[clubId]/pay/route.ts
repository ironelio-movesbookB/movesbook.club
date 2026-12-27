import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getMemberClubContext } from '@/lib/club/memberSelfService';
import {
  cancelPendingLinksForRecords,
  createMemberOnlinePayment,
  readyMemberProviders,
  type MemberOnlineProvider,
} from '@/lib/club/memberOnlinePayments';
import { getWorkspaceCurrency } from '@/lib/club/clubCurrency.server';
import { fetchTaxDocumentClubSettings } from '@/lib/club/otherSettingsReader';
import { verifyOperatorPassword } from '@/lib/procedures/operatorAuth';
import { registrationOrigin } from '@/lib/registration/registrationFlow';

export const dynamic = 'force-dynamic';

/** A member pays his own deadlines only with these two. */
const MEMBER_PROVIDERS: MemberOnlineProvider[] = ['paypal', 'stripe'];

async function memberProviders(clubId: string): Promise<MemberOnlineProvider[]> {
  const currency = await getWorkspaceCurrency('club', clubId);
  const ready = await readyMemberProviders(clubId, currency);
  return MEMBER_PROVIDERS.filter((p) => ready.includes(p));
}

export async function GET(request: NextRequest, { params }: { params: { clubId: string } }) {
  try {
    const auth = await getMemberClubContext(request, params.clubId);
    if ('error' in auth) return auth.error;
    const settings = await fetchTaxDocumentClubSettings({ userId: auth.ctx.club.adminId, clubId: auth.ctx.club.id });
    return NextResponse.json({
      providers: await memberProviders(auth.ctx.club.id),
      currency: await getWorkspaceCurrency('club', auth.ctx.club.id),
      documentType: settings.documentType || 'Tax receipt',
      username: auth.ctx.username,
    });
  } catch (error) {
    console.error('GET member pay options:', error);
    return NextResponse.json({ error: 'Could not load the payment options' }, { status: 500 });
  }
}

type PayLine = { installmentId: string; amount: number };

function parseLines(raw: unknown): PayLine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((l) => ({
      installmentId: String((l as Record<string, unknown>)?.installmentId ?? '').trim(),
      amount: Math.round(Number((l as Record<string, unknown>)?.amount ?? 0) * 100) / 100,
    }))
    .filter((l) => l.installmentId && Number.isFinite(l.amount) && l.amount > 0);
}

/**
 * The member pays selected deadlines online: own password required, today's date, the member as
 * operator, tax document always issued. The payment is written when PayPal / Stripe confirms.
 */
export async function POST(request: NextRequest, { params }: { params: { clubId: string } }) {
  try {
    const auth = await getMemberClubContext(request, params.clubId);
    if ('error' in auth) return auth.error;
    const { ctx } = auth;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    const password = String(body.password ?? '');
    if (!password.trim()) return NextResponse.json({ error: 'Enter your password.' }, { status: 400 });
    if (!(await verifyOperatorPassword(ctx.userId, password))) {
      return NextResponse.json({ error: 'Wrong password.' }, { status: 403 });
    }

    const provider = String(body.provider ?? '') as MemberOnlineProvider;
    const available = await memberProviders(ctx.club.id);
    if (!available.includes(provider)) {
      return NextResponse.json({ error: 'Choose PayPal or Stripe.' }, { status: 400 });
    }

    const lines = parseLines(body.lines);
    if (lines.length === 0) return NextResponse.json({ error: 'Enter an amount greater than 0.' }, { status: 400 });

    const installments = await prisma.procedureInstallment.findMany({
      where: {
        id: { in: lines.map((l) => l.installmentId) },
        procedureRecord: { clubId: ctx.club.id, memberId: ctx.userId, status: 'ACTIVE' },
      },
      include: { procedureRecord: { include: { procedureType: { select: { code: true } } } } },
    });
    if (installments.length !== new Set(lines.map((l) => l.installmentId)).size) {
      return NextResponse.json({ error: 'Deadline not found.' }, { status: 404 });
    }

    const byRecord = new Map<string, { code: string; amount: number; balance: number }>();
    for (const line of lines) {
      const inst = installments.find((i) => i.id === line.installmentId)!;
      if (line.amount > Number(inst.balance) + 0.001) {
        return NextResponse.json({ error: 'The amount is greater than the rest of the deadline.' }, { status: 400 });
      }
      const rec = inst.procedureRecord;
      const entry = byRecord.get(rec.id) ?? {
        code: rec.procedureType.code,
        amount: 0,
        balance: Number(rec.balanceAmount),
      };
      entry.amount = Math.round((entry.amount + line.amount) * 100) / 100;
      byRecord.set(rec.id, entry);
    }
    for (const entry of byRecord.values()) {
      if (entry.amount > entry.balance + 0.001) {
        return NextResponse.json({ error: 'The amount is greater than the rest to pay.' }, { status: 400 });
      }
    }

    const total = Math.round([...byRecord.values()].reduce((s, e) => s + e.amount, 0) * 100) / 100;
    const today = new Date().toISOString().slice(0, 10);
    const description = String(body.description ?? '').trim().slice(0, 255) || 'Payment';
    const [member, settings, currency] = await Promise.all([
      prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true, username: true } }),
      fetchTaxDocumentClubSettings({ userId: ctx.club.adminId, clubId: ctx.club.id }),
      getWorkspaceCurrency('club', ctx.club.id),
    ]);

    await cancelPendingLinksForRecords(ctx.club.id, [...byRecord.keys()]);
    const payment = await createMemberOnlinePayment({
      entityId: ctx.club.id,
      entityName: ctx.club.name,
      memberUserId: ctx.userId,
      memberName: member?.name?.trim() || member?.username || 'Member',
      createdByUserId: ctx.club.adminId,
      provider,
      amountEur: total,
      currency,
      description,
      settlement: [...byRecord.entries()].map(([recordId, e]) => ({
        procedureType: e.code,
        recordId,
        amount: e.amount,
        payMode: provider,
        operatorId: ctx.userId,
        paymentDate: today,
        description,
        paymentType: Math.round((e.balance - e.amount) * 100) / 100 === 0 ? 'D' : 'B',
      })),
      receipt: { documentType: settings.documentType || 'Tax receipt' },
    });

    return NextResponse.json({ id: payment.id, url: `${registrationOrigin(request)}/pay/club/${payment.id}` });
  } catch (error) {
    console.error('POST member pay:', error);
    return NextResponse.json({ error: 'Could not start the payment' }, { status: 500 });
  }
}
