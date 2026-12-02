import { NextRequest, NextResponse } from 'next/server';
import { clubPromoMonthlyStats } from '@/lib/club/promocodes/clubPromocodeService';
import { requireClubAdmin, serviceErrorResponse } from '@/lib/club/promocodes/clubPromocodeAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireClubAdmin(request);
    if ('error' in auth) return auth.error;

    const rawYear = request.nextUrl.searchParams.get('year');
    const year = rawYear ? Number.parseInt(rawYear, 10) : new Date().getFullYear();
    if (!Number.isFinite(year) || year < 1970 || year > 3000) {
      return NextResponse.json({ error: 'Invalid year' }, { status: 400 });
    }

    const stats = await clubPromoMonthlyStats(auth.clubId, year);
    return NextResponse.json(stats);
  } catch (error) {
    return serviceErrorResponse(error, 'GET /api/club/promocodes/statistics');
  }
}