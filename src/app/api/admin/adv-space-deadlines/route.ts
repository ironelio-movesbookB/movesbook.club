import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { listAllAdvSpaceDeadlinesForAdmin } from '@/lib/club/advSpaces/advSpaceService';

export const dynamic = 'force-dynamic';

/** Admin deadlines filter: Advertising (club ADV purchases — not org_sponsors). */
export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const includePaid = request.nextUrl.searchParams.get('includePaid') === '1';
    let items = await listAllAdvSpaceDeadlinesForAdmin();
    if (!includePaid) items = items.filter((row) => row.restEur > 0.005);
    const totals = items.reduce(
      (acc, row) => {
        acc.amountEur += row.amountEur;
        acc.paidEur += row.paidEur;
        acc.restEur += row.restEur;
        return acc;
      },
      { amountEur: 0, paidEur: 0, restEur: 0 },
    );
    return NextResponse.json({
      total: items.length,
      page: 1,
      pageSize: items.length,
      totals,
      items,
    });
  } catch (error) {
    console.error('GET /api/admin/adv-space-deadlines', error);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
