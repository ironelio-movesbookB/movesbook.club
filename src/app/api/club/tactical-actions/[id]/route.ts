import { NextRequest, NextResponse } from 'next/server';
import {
  deleteTacticalAction, findTacticalAction, saveTacticalAction, tacticalActionDetail, withTacticalWorkspace,
} from '@/lib/club/tacticalActions';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

export function GET(request: NextRequest, { params }: Context) {
  return withTacticalWorkspace(request, async (workspace) => {
    const action = await findTacticalAction(workspace, params.id);
    return NextResponse.json(tacticalActionDetail(action), { headers: { 'Cache-Control': 'private, no-store' } });
  });
}

export function PUT(request: NextRequest, { params }: Context) {
  return withTacticalWorkspace(request, async (workspace) => {
    const action = await findTacticalAction(workspace, params.id);
    return NextResponse.json(await saveTacticalAction(request, workspace, action));
  });
}

export function DELETE(request: NextRequest, { params }: Context) {
  return withTacticalWorkspace(request, async (workspace) => {
    await deleteTacticalAction(workspace, params.id);
    return new Response(null, { status: 204 });
  });
}
