import { NextRequest, NextResponse } from 'next/server';
import { getClubCoach } from '@/lib/club/clubCoachService';
import {
  deleteTacticalAction, findTacticalAction, saveTacticalAction, saveTacticalDocument, tacticalActionDetail,
  withTacticalActionAccess, withTacticalWorkspace,
} from '@/lib/club/tacticalActions';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

export function GET(request: NextRequest, { params }: Context) {
  return withTacticalActionAccess(request, params.id, async (action, assignedCoach, workspace) => {
    const coachImage = assignedCoach ? (await getClubCoach(workspace, action.coachId)).image : undefined;
    return NextResponse.json(tacticalActionDetail(action, assignedCoach, coachImage), { headers: { 'Cache-Control': 'private, no-store' } });
  });
}

export function PATCH(request: NextRequest, { params }: Context) {
  return withTacticalActionAccess(request, params.id, async (action) =>
    NextResponse.json(await saveTacticalDocument(request, action)));
}

export function PUT(request: NextRequest, { params }: Context) {
  return withTacticalActionAccess(request, params.id, async (action, assignedCoach, workspace) =>
    NextResponse.json(await saveTacticalAction(request, workspace, action, assignedCoach ? action.coachId : undefined)));
}

export function POST(request: NextRequest, { params }: Context) {
  return withTacticalActionAccess(request, params.id, async (action, assignedCoach, workspace) =>
    NextResponse.json(await saveTacticalAction(request, workspace, undefined, assignedCoach ? action.coachId : undefined), { status: 201 }));
}

export function DELETE(request: NextRequest, { params }: Context) {
  return withTacticalWorkspace(request, async (workspace) => {
    await deleteTacticalAction(workspace, params.id);
    return new Response(null, { status: 204 });
  });
}
