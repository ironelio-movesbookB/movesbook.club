import { NextRequest, NextResponse } from 'next/server';
import { listClubPromocodeApplies } from '@/lib/club/promocodes/clubPromocodeService';
import {
  requireClubMemberOrAdmin,
  serviceErrorResponse,
} from '@/lib/club/promocodes/clubPromocodeAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireClubMemberOrAdmin(request);
    if ('error' in auth) return auth.error;

    const sp = request.nextUrl.searchParams;
    let applies = await listClubPromocodeApplies(auth.clubId, {
      status: sp.get('status'),
      q: sp.get('q'),
    });

    // Members only see invites they sent (or where they are secondary sender).
    if (!auth.isAdmin) {
      applies = applies.filter(
        (a) => a.senderUserId === auth.userId || a.secondarySenderId === auth.userId,
      );
    }

    return NextResponse.json({ applies });
  } catch (error) {
    return serviceErrorResponse(error, 'GET /api/club/promocodes/applies');
  }
}
