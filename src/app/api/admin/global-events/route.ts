import { NextRequest, NextResponse } from 'next/server';
import { requireTableSuperAdmin } from '@/lib/globalNewsAuth';
import { fetchGlobalEventsFeedItems } from '@/lib/events/globalEventsFeed';
import { getSuperAdminCreatorIds } from '@/app/api/news/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** GET — events + event groups marked for Global Events, newest first (super admin only). */
export async function GET(request: NextRequest) {
  const auth = await requireTableSuperAdmin(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const flag = request.nextUrl.searchParams.get('includeDeleted');
    const items = await fetchGlobalEventsFeedItems({
      includeDeleted: flag === '1' || flag === 'true',
    });

    const [movesbookUserIds, linkedUser] = await Promise.all([
      getSuperAdminCreatorIds(),
      prisma.user.findUnique({
        where: { superAdminId: auth.superAdminId },
        select: { country: true },
      }),
    ]);

    return NextResponse.json({
      items,
      currentUserCountry: linkedUser?.country ?? null,
      movesbookUserIds,
    });
  } catch (e) {
    console.error('GET /api/admin/global-events', e);
    return NextResponse.json({ error: 'Failed to load global events' }, { status: 500 });
  }
}
