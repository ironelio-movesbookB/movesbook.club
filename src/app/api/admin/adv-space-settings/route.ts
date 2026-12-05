import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { AdvSpaceError, getAdvSpaceSettings, saveAdvSpaceSettings } from '@/lib/club/advSpaces/advSpaceService';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    return NextResponse.json({ settings: await getAdvSpaceSettings() });
  } catch (error) {
    console.error('GET /api/admin/adv-space-settings', error);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const body = await request.json().catch(() => ({}));
    const settings = await saveAdvSpaceSettings(body?.settings ?? body ?? {});
    return NextResponse.json({ settings });
  } catch (error) {
    if (error instanceof AdvSpaceError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('PUT /api/admin/adv-space-settings', error);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
