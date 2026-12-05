import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { listAllAdvSpacePurchasesForAdmin } from '@/lib/club/advSpaces/advSpaceService';

export const dynamic = 'force-dynamic';

/** Products purchased — Advertising rows (G filter). Separate from org_sponsors. */
export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const items = await listAllAdvSpacePurchasesForAdmin();
    return NextResponse.json({ items });
  } catch (error) {
    console.error('GET /api/admin/adv-space-purchases', error);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
