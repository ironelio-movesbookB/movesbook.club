import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { buildCostRecoveryReal } from '@/lib/admin/buildStatistics';
import { loadCostRecoveryPlans, saveCostRecoveryPlan } from '@/lib/admin/costRecoveryPlanStore';
import {
  isCostRecoveryCaseId,
  isCostRecoveryVersion,
  type CostRecoveryPayload,
} from '@/lib/admin/costRecoveryTypes';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const [real, plans] = await Promise.all([buildCostRecoveryReal(), loadCostRecoveryPlans()]);
    const payload: CostRecoveryPayload = { real, plans };
    return NextResponse.json(payload);
  } catch (err) {
    console.error('cost recovery load failed', err);
    return NextResponse.json({ error: 'Failed to load the cost recovery plan' }, { status: 500 });
  }
}

/** Body: { version, case: 'case1' | 'case2', plan: { costs, planN } } */
export async function PUT(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = (await request.json().catch(() => null)) as {
    version?: unknown;
    case?: unknown;
    plan?: unknown;
  } | null;
  if (!body || !isCostRecoveryVersion(body.version)) {
    return NextResponse.json({ error: 'Invalid version' }, { status: 400 });
  }
  // Legacy clients without `case` write CASE 1.
  const caseId = isCostRecoveryCaseId(body.case) ? body.case : 'case1';
  try {
    const plan = await saveCostRecoveryPlan(body.version, caseId, body.plan);
    return NextResponse.json({ version: body.version, case: caseId, plan });
  } catch (err) {
    console.error('cost recovery save failed', err);
    return NextResponse.json({ error: 'Failed to save the cost recovery plan' }, { status: 500 });
  }
}
