import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures';
import { workspaceFromContext } from '@/lib/club/clubCoachService';
import { listSubscriptionGridRows } from '@/lib/club/subscriptionGridService';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    const ws = workspaceFromContext(auth.ctx);
    const workGroupId = request.nextUrl.searchParams.get('workGroupId') || undefined;
    const items = await listSubscriptionGridRows(ws, { workGroupId });
    return NextResponse.json({ items });
  } catch (error) {
    console.error('GET /api/club/subscriptions-grid:', error);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
