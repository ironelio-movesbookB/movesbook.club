import { NextRequest, NextResponse } from 'next/server';
import {
  getPublicPurchaseOffer,
  SponsorPurchaseError,
  submitPublicSponsorshipPurchase,
} from '@/lib/club/sponsors/sponsorPublicPurchase';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ orgId: string }> };

export async function GET(_request: NextRequest, context: Ctx) {
  try {
    const { orgId } = await context.params;
    const offer = await getPublicPurchaseOffer(orgId);
    if (!offer) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ offer });
  } catch (error) {
    console.error('GET /api/public/sponsor-kit/[orgId]/purchase', error);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const { orgId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const result = await submitPublicSponsorshipPurchase(orgId, {
      name: String(body?.name || ''),
      businessName: body?.businessName,
      contactName: body?.contactName,
      email: body?.email,
      phone: body?.phone,
      address: body?.address,
      landingUrl: body?.landingUrl,
      contractChoice: Number(body?.contractChoice) === 2 ? 2 : 1,
      startDate: body?.startDate,
      deadlinesCount: body?.deadlinesCount != null ? Number(body.deadlinesCount) : undefined,
      payMode: String(body?.payMode || 'pending_bank'),
      paidAmount: body?.paidAmount != null ? Number(body.paidAmount) : 0,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof SponsorPurchaseError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('POST /api/public/sponsor-kit/[orgId]/purchase', error);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
