import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures';
import { workspaceFromContext } from '@/lib/club/clubCoachService';
import { workGroupErrorResponse } from '@/lib/club/clubWorkGroupApi';
import {
  markWorkGroupDeadlinePaid,
  updateWorkGroupDeadline,
} from '@/lib/club/workGroupSubscriptionService';
import { WorkGroupError } from '@/lib/club/clubWorkGroupService';

export const dynamic = 'force-dynamic';

type Params = { params: { id: string; installmentId: string } };

/** Put deadline as paid. */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    const ws = workspaceFromContext(auth.ctx);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? 'pay');
    if (action !== 'pay') throw new WorkGroupError('Unknown action', 400);
    const item = await markWorkGroupDeadlinePaid(auth.ctx, ws, params.id, params.installmentId);
    return NextResponse.json({ item });
  } catch (error) {
    return workGroupErrorResponse(error, 'POST .../subscriptions/deadlines/[installmentId]:');
  }
}

/** Double-click edit: cost cannot be less than already paid. */
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    const ws = workspaceFromContext(auth.ctx);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const cost = Number(String(body.cost ?? '').replace(',', '.'));
    const date = String(body.date ?? '').trim();
    if (!Number.isFinite(cost) || cost < 0) throw new WorkGroupError('Enter a valid cost', 400);
    const item = await updateWorkGroupDeadline(auth.ctx, ws, params.id, params.installmentId, {
      cost: Math.round(cost * 100) / 100,
      date,
      showStatusAtCallUp: body.showStatusAtCallUp === undefined ? undefined : Boolean(body.showStatusAtCallUp),
    });
    return NextResponse.json({ item });
  } catch (error) {
    return workGroupErrorResponse(error, 'PATCH .../subscriptions/deadlines/[installmentId]:');
  }
}
