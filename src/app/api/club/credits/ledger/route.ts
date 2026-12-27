import { NextRequest, NextResponse } from 'next/server';
import {
  getMemberCreditLedger,
  listMemberCreditsForClub,
} from '@/lib/club/promocodes/clubPromocodeService';
import { requireClubMemberOrAdmin, serviceErrorResponse } from '@/lib/club/promocodes/clubPromocodeAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireClubMemberOrAdmin(request);
    if ('error' in auth) return auth.error;

    const sp = request.nextUrl.searchParams;
    const all = sp.get('all') === '1' || sp.get('all') === 'true';

    if (all) {
      if (!auth.isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const ledgers = await listMemberCreditsForClub(auth.clubId);
      return NextResponse.json({ ledgers });
    }

    const memberUserId = sp.get('memberUserId');
    const targetUserId =
      memberUserId && auth.isAdmin ? memberUserId : auth.userId;

    if (memberUserId && !auth.isAdmin && memberUserId !== auth.userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const ledger = await getMemberCreditLedger(auth.clubId, targetUserId);
    return NextResponse.json({ ledger });
  } catch (error) {
    return serviceErrorResponse(error, 'GET /api/club/credits/ledger');
  }
}