import { NextRequest } from 'next/server';
import { tacticalActionMediaResponse } from '@/lib/club/tacticalActionMedia';
import { tacticalActionFile, withTacticalActionAccess } from '@/lib/club/tacticalActions';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest, { params }: { params: { id: string; key: string } }) {
  return withTacticalActionAccess(request, params.id, async (action) => {
    const file = tacticalActionFile(action, request.nextUrl.searchParams.get('revision'), params.key);
    return tacticalActionMediaResponse(request, file);
  });
}
