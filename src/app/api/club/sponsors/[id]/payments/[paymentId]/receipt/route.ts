import { NextRequest, NextResponse } from 'next/server';
import { resolveSponsorWorkspace, sponsorErrorResponse } from '@/lib/club/sponsors/sponsorApi';
import { resendPaymentReceipt } from '@/lib/club/sponsors/sponsorService';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string; paymentId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  const auth = await resolveSponsorWorkspace(request);
  if ('error' in auth) return auth.error;
  try {
    const { id, paymentId } = await params;
    const result = await resendPaymentReceipt(auth.ws, id, paymentId);
    return NextResponse.json(result);
  } catch (error) {
    return sponsorErrorResponse(error, 'POST /api/club/sponsors/[id]/payments/[paymentId]/receipt');
  }
}