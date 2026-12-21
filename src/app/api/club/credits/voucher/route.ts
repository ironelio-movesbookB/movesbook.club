import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures';
import {
  createInsertCredit,
  getInsertCreditBalance,
  trackCreditVoucherPurchase,
} from '@/lib/procedures/insertCreditService';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;

    const memberId = request.nextUrl.searchParams.get('memberId')?.trim();
    if (!memberId) {
      return NextResponse.json({ error: 'Member is required' }, { status: 400 });
    }

    const available = await getInsertCreditBalance(auth.ctx.club.id, memberId);
    return NextResponse.json({ available });
  } catch (error) {
    console.error('GET voucher balance:', error);
    return NextResponse.json({ error: 'Failed to load voucher balance' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;

    const body = await request.json().catch(() => null) as {
      memberId?: unknown;
      amount?: unknown;
      operatorId?: unknown;
      description?: unknown;
    } | null;
    const memberId = typeof body?.memberId === 'string' ? body.memberId.trim() : '';
    const amount = Number(body?.amount);
    const operatorId =
      typeof body?.operatorId === 'string' && body.operatorId.trim()
        ? body.operatorId.trim()
        : auth.ctx.userId;
    const description =
      typeof body?.description === 'string' ? body.description.trim() : '';

    if (!memberId || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: 'Member and a positive credit amount are required' },
        { status: 400 },
      );
    }

    const available = await createInsertCredit(
      auth.ctx.club.id,
      memberId,
      amount,
      operatorId,
      description,
    );
    await trackCreditVoucherPurchase(
      auth.ctx.club.id,
      memberId,
      amount,
      operatorId,
      description,
    );
    return NextResponse.json({ success: true, available });
  } catch (error) {
    console.error('POST voucher balance:', error);
    const message = error instanceof Error ? error.message : 'Failed to create voucher';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
