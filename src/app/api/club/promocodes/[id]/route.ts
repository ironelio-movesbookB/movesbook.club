import { NextRequest, NextResponse } from 'next/server';
import { updateClubPromocode } from '@/lib/club/promocodes/clubPromocodeService';
import { requireClubAdmin, serviceErrorResponse } from '@/lib/club/promocodes/clubPromocodeAuth';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const auth = await requireClubAdmin(request);
    if ('error' in auth) return auth.error;

    const body = await request.json().catch(() => ({}));
    const patch: Parameters<typeof updateClubPromocode>[2] = {};
    if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
    if (body.validTo) patch.validTo = body.validTo;
    if (typeof body.usableBy === 'string') patch.usableBy = body.usableBy;
    if (typeof body.usageLimit === 'number') patch.usageLimit = body.usageLimit;
    else if (body.usageLimit === null) patch.usageLimit = null;
    else if (typeof body.usageLimit === 'string' && body.usageLimit.trim()) {
      patch.usageLimit = Number(body.usageLimit);
    }
    if (typeof body.subscriptionIds === 'string') patch.subscriptionIds = body.subscriptionIds;
    if (body.expeditionName === null || typeof body.expeditionName === 'string') {
      patch.expeditionName = body.expeditionName;
    }

    const promocode = await updateClubPromocode(auth.clubId, params.id, patch);
    return NextResponse.json({ promocode });
  } catch (error) {
    return serviceErrorResponse(error, 'PATCH /api/club/promocodes/[id]');
  }
}