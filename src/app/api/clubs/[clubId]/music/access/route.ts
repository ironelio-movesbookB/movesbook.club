import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';
import { getClubMusicAccess } from '@/lib/music/musicClubScope';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ clubId: string }> };

/**
 * GET — what the signed-in user may do with the club's music (My Club → Music for the club).
 * canManage: club admin / staff (OG Music panel, add / edit). canView: also club members.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  const authHeader = request.headers.get('authorization');
  const decoded = authHeader?.startsWith('Bearer ') ? verifyToken(authHeader.slice(7)) : null;
  const userId = typeof decoded?.userId === 'string' ? decoded.userId : null;
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { clubId } = await context.params;
  try {
    const access = await getClubMusicAccess(userId, clubId);
    if (!access.clubExists) return NextResponse.json({ error: 'Club not found' }, { status: 404 });
    return NextResponse.json({ canView: access.canView, canManage: access.canManage });
  } catch (e) {
    console.error('GET /api/clubs/[clubId]/music/access', e);
    return NextResponse.json({ error: 'Failed to check club music access' }, { status: 500 });
  }
}
