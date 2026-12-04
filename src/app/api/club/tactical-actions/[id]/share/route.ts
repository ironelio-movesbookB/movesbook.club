import { NextRequest, NextResponse } from 'next/server';
import { withTacticalActionAccess } from '@/lib/club/tacticalActions';
import { tacticalActionSharePath } from '@/lib/club/tacticalActionSharing';

export const dynamic = 'force-dynamic';

export function POST(request: NextRequest, { params }: { params: { id: string } }) {
  return withTacticalActionAccess(request, params.id, async (action) => {
    const path = tacticalActionSharePath(action.id);
    if (!path) return NextResponse.json({ error: 'Sharing is unavailable on this server.' }, { status: 503 });
    return NextResponse.json({ path }, { headers: { 'Cache-Control': 'private, no-store' } });
  });
}
