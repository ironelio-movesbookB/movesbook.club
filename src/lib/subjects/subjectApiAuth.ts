import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';

/** Super Admin / admin staff guard for the /api/admin/subjects/* routes. Returns a response on failure. */
export async function subjectAdminGuard(request: NextRequest): Promise<NextResponse | null> {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }
  return null;
}

export function subjectServerError(scope: string, error: unknown): NextResponse {
  console.error(`[subjects] ${scope}:`, error);
  return NextResponse.json({ success: false, error: 'Server error' }, { status: 500 });
}
