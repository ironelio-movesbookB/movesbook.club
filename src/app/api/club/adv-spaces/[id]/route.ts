import { NextRequest, NextResponse } from 'next/server';
import { resolveSponsorWorkspace, sponsorErrorResponse } from '@/lib/club/sponsors/sponsorApi';
import { AdvSpaceError, setAdvSpacePurchaseActive } from '@/lib/club/advSpaces/advSpaceService';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: Ctx) {
  const auth = await resolveSponsorWorkspace(request);
  if ('error' in auth) return auth.error;
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    if (typeof body?.active !== 'boolean') {
      return NextResponse.json({ error: 'Provide active true/false' }, { status: 400 });
    }
    const purchase = await setAdvSpacePurchaseActive(auth.ws, id, body.active);
    return NextResponse.json({ purchase });
  } catch (error) {
    if (error instanceof AdvSpaceError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return sponsorErrorResponse(error, 'PATCH /api/club/adv-spaces/[id]');
  }
}
