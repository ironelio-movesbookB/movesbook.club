import { NextRequest, NextResponse } from 'next/server';
import { listTacticalActions, saveTacticalAction, withTacticalWorkspace } from '@/lib/club/tacticalActions';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return withTacticalWorkspace(request, async (workspace) => {
    const items = await listTacticalActions(workspace, request.nextUrl.searchParams.get('coachId'));
    return NextResponse.json({ items }, { headers: { 'Cache-Control': 'private, no-store' } });
  });
}

export function POST(request: NextRequest) {
  return withTacticalWorkspace(request, async (workspace) =>
    NextResponse.json(await saveTacticalAction(request, workspace), { status: 201 }));
}
