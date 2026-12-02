import { NextRequest, NextResponse } from 'next/server';
import {
  createClubPromocode,
  ensureMemberClubPromocode,
  listClubPromocodes,
} from '@/lib/club/promocodes/clubPromocodeService';
import {
  requireClubAdmin,
  requireClubMemberOrAdmin,
  serviceErrorResponse,
} from '@/lib/club/promocodes/clubPromocodeAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireClubMemberOrAdmin(request);
    if ('error' in auth) return auth.error;

    // Members: ensure a personal univocal code, then list their codes (+ club-wide enabled).
    if (!auth.isAdmin) {
      await ensureMemberClubPromocode(auth.clubId, auth.userId);
      const mine = await listClubPromocodes(auth.clubId, {
        enabledOnly: true,
        createdByUserId: auth.userId,
      });
      const clubWide = (await listClubPromocodes(auth.clubId, { enabledOnly: true })).filter(
        (p) => !p.createdByUserId || p.createdByUserId !== auth.userId,
      );
      // Prefer personal codes first for the Suggest UI.
      const byId = new Map([...mine, ...clubWide].map((p) => [p.id, p]));
      return NextResponse.json({ promocodes: Array.from(byId.values()) });
    }

    const items = await listClubPromocodes(auth.clubId);
    return NextResponse.json({ promocodes: items });
  } catch (error) {
    return serviceErrorResponse(error, 'GET /api/club/promocodes');
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireClubAdmin(request);
    if ('error' in auth) return auth.error;

    const body = await request.json().catch(() => ({}));
    const validTo = body.validTo;
    if (!validTo) {
      return NextResponse.json({ error: 'validTo is required' }, { status: 400 });
    }

    const created = await createClubPromocode(auth.clubId, {
      code: typeof body.code === 'string' ? body.code : undefined,
      validTo,
      validFrom: body.validFrom,
      usableBy: typeof body.usableBy === 'string' ? body.usableBy : undefined,
      usageLimit:
        typeof body.usageLimit === 'number'
          ? body.usageLimit
          : body.usageLimit === null
            ? null
            : typeof body.usageLimit === 'string' && body.usageLimit.trim()
              ? Number(body.usageLimit)
              : undefined,
      subscriptionIds: typeof body.subscriptionIds === 'string' ? body.subscriptionIds : undefined,
      expeditionName:
        body.expeditionName === null || typeof body.expeditionName === 'string'
          ? body.expeditionName
          : undefined,
      createdByUserId: auth.userId,
    });
    return NextResponse.json({ promocode: created }, { status: 201 });
  } catch (error) {
    return serviceErrorResponse(error, 'POST /api/club/promocodes');
  }
}
