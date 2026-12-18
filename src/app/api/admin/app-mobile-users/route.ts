import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { listMobileUsers } from '@/lib/app-settings/mobileAuth';

export const dynamic = 'force-dynamic';

/** Super Admin → Movesbook Apps → Mobile users: accounts created in the FitAI Coach app. */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = req.nextUrl;
  try {
    const list = await listMobileUsers({
      q: searchParams.get('q') || '',
      type: searchParams.get('type') || '',
      page: Number(searchParams.get('page') || '1'),
      pageSize: Number(searchParams.get('pageSize') || '25'),
    });
    return NextResponse.json(list);
  } catch (err) {
    console.error('[admin mobile users]', err);
    return NextResponse.json({ error: 'Failed to load mobile users' }, { status: 500 });
  }
}
