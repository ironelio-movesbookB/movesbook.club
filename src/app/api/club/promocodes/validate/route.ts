import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serviceErrorResponse } from '@/lib/club/promocodes/clubPromocodeAuth';

export const dynamic = 'force-dynamic';

/** Public validate for club join UI — no auth required. */
export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const clubId = (sp.get('clubId') || '').trim();
    const code = (sp.get('code') || '').trim().toLowerCase();
    if (!clubId || !code) {
      return NextResponse.json({ error: 'clubId and code are required' }, { status: 400 });
    }

    const [club, promo] = await Promise.all([
      prisma.club.findUnique({ where: { id: clubId }, select: { id: true, name: true } }),
      prisma.clubPromocodeSetting.findFirst({
        where: { clubId, code, enabled: true },
        select: {
          id: true,
          code: true,
          validTo: true,
          subscriptionIds: true,
          usableBy: true,
          usedCount: true,
        },
      }),
    ]);

    if (!club) {
      return NextResponse.json({ error: 'Club not found' }, { status: 404 });
    }
    if (!promo) {
      return NextResponse.json({ valid: false, club, error: 'Invalid promocode' });
    }
    if (promo.validTo.getTime() < Date.now()) {
      return NextResponse.json({ valid: false, club, error: 'Promocode expired' });
    }

    return NextResponse.json({
      valid: true,
      club,
      promocode: {
        id: promo.id,
        code: promo.code,
        validTo: promo.validTo.toISOString(),
        subscriptionIds: promo.subscriptionIds,
        usableBy: promo.usableBy,
      },
    });
  } catch (error) {
    return serviceErrorResponse(error, 'GET /api/club/promocodes/validate');
  }
}
