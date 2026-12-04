import { NextRequest } from 'next/server';
import { tacticalActionFile, TacticalActionError } from '@/lib/club/tacticalActions';
import { tacticalActionMediaResponse } from '@/lib/club/tacticalActionMedia';
import { findSharedTacticalAction } from '@/lib/club/tacticalActionSharing';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: { id: string; token: string; key: string } }) {
  const action = await findSharedTacticalAction(params.id, params.token);
  if (!action) return new Response(null, { status: 404 });

  try {
    const file = tacticalActionFile(action, request.nextUrl.searchParams.get('revision'), params.key);
    return await tacticalActionMediaResponse(request, file);
  } catch (error) {
    if (error instanceof TacticalActionError) return new Response(null, { status: error.status });
    throw error;
  }
}

export const HEAD = GET;
