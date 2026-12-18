import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { migrateLegacyMobileUsers } from '@/lib/app-settings/mobileAuth';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Super Admin: move former mobile-only accounts (app_mobile_users) into website
 * accounts. Passwords, sports and registration dates are kept.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    return NextResponse.json(await migrateLegacyMobileUsers(req));
  } catch (err) {
    console.error('[admin mobile users migrate]', err);
    return NextResponse.json({ error: 'Migration failed' }, { status: 500 });
  }
}
