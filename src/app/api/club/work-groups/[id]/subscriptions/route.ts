import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures';
import { workspaceFromContext } from '@/lib/club/clubCoachService';
import { workGroupErrorResponse } from '@/lib/club/clubWorkGroupApi';
import {
  assignSelectedPlanToMember,
  createCustomPlanForMember,
  listWorkGroupMemberSubscriptions,
} from '@/lib/club/workGroupSubscriptionService';
import { MAX_DEADLINES } from '@/lib/club/clubWorkGroup.constants';
import { WorkGroupError } from '@/lib/club/clubWorkGroupService';

export const dynamic = 'force-dynamic';

type Params = { params: { id: string } };

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    const ws = workspaceFromContext(auth.ctx);
    const items = await listWorkGroupMemberSubscriptions(ws, params.id);
    return NextResponse.json({ items });
  } catch (error) {
    return workGroupErrorResponse(error, 'GET /api/club/work-groups/[id]/subscriptions:');
  }
}

/** Deadlines selected (planId) or Create new (custom plan body). */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    const ws = workspaceFromContext(auth.ctx);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const memberId = String(body.memberId ?? '').trim();
    if (!memberId) throw new WorkGroupError('Select an athlete', 400);

    if (typeof body.planId === 'string' && body.planId.trim()) {
      const item = await assignSelectedPlanToMember(auth.ctx, ws, params.id, memberId, body.planId.trim());
      return NextResponse.json({ item }, { status: 201 });
    }

    const count = Number(body.count);
    const costEach = Number(String(body.costEach ?? '').replace(',', '.'));
    const recurrenceMonths = Number(body.recurrenceMonths) as 1 | 2 | 3;
    const firstDate = String(body.firstDate ?? '').trim();
    if (![1, 2, 3].includes(recurrenceMonths)) throw new WorkGroupError('Select the recurrence', 400);
    if (!Number.isInteger(count) || count < 1 || count > MAX_DEADLINES) {
      throw new WorkGroupError('The number of deadlines must be between 1 and 36', 400);
    }
    if (!Number.isFinite(costEach) || costEach <= 0) throw new WorkGroupError('Enter the cost of each deadline', 400);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDate)) throw new WorkGroupError('Enter the date of the first deadline', 400);

    const item = await createCustomPlanForMember(auth.ctx, ws, params.id, memberId, {
      recurrenceMonths,
      count,
      costEach: Math.round(costEach * 100) / 100,
      firstDate,
      showStatusAtCallUp: Boolean(body.showStatusAtCallUp),
    });
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return workGroupErrorResponse(error, 'POST /api/club/work-groups/[id]/subscriptions:');
  }
}
