import { NextRequest, NextResponse } from 'next/server';
import { listAccessibleTacticalActions, saveTacticalAction, withTacticalWorkspace } from '@/lib/club/tacticalActions';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return listAccessibleTacticalActions(request);
}

export function POST(request: NextRequest) {
  return withTacticalWorkspace(request, async (workspace) =>
    NextResponse.json(await saveTacticalAction(request, workspace), { status: 201 }));
}
