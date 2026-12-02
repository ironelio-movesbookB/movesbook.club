import { NextRequest, NextResponse } from 'next/server';
import { quoteClubCreditSpend } from '@/lib/club/promocodes/clubCreditSpend';
import {
  requireClubMemberOrAdmin,
  serviceErrorResponse,
} from '@/lib/club/promocodes/clubPromocodeAuth';

export const dynamic = 'force-dynamic';

/** Preview club-credit discount for a member charge (staff / member). */
export async function GET(request: NextRequest) {
  try {
    const clubId = request.nextUrl.searchParams.get('clubId');
    const auth = await requireClubMemberOrAdmin(request, clubId);
    if ('error' in auth) return auth.error;

    const memberUserId =
      request.nextUrl.searchParams.get('memberUserId')?.trim() ||
      (!auth.isAdmin ? auth.userId : '');
    const amountEur = Number(request.nextUrl.searchParams.get('amount') || 0);
    const procedureType = request.nextUrl.searchParams.get('procedureType');

    if (!memberUserId) {
      return NextResponse.json({ error: 'memberUserId is required' }, { status: 400 });
    }
    if (!auth.isAdmin && memberUserId !== auth.userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const quote = await quoteClubCreditSpend({
      clubId: auth.clubId,
      memberUserId,
      amountEur,
      procedureType,
    });
    return NextResponse.json({ quote });
  } catch (error) {
    return serviceErrorResponse(error, 'GET /api/club/credits/spend-quote');
  }
}
