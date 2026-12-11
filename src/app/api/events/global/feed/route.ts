import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthWithUser, getSuperAdminCreatorIds } from '@/app/api/news/auth';
import { fetchGlobalEventsFeedItems } from '@/lib/events/globalEventsFeed';
import { isEventVisibleTo, isViewerSport, loadEventViewer } from '@/lib/events/eventViewer';

export const dynamic = 'force-dynamic';

const visibilitySelect = {
  id: true,
  userId: true,
  expiresAt: true,
  visibilityUserTypes: true,
  visibilityCountries: true,
  visibilityLanguages: true,
  visibilitySports: true,
} as const;

/**
 * GET /api/events/global/feed — every Global Event / group of events visible to the viewer
 * (same item format as the admin Global Events list, without deleted items).
 * Items carry `isMySport` for the "Events of my sports" / "Event of other sport" filters.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuthWithUser(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const [items, viewer, movesbookUserIds] = await Promise.all([
      fetchGlobalEventsFeedItems({ includeDeleted: false }),
      loadEventViewer(auth, request.headers.get('accept-language')),
      getSuperAdminCreatorIds(),
    ]);

    const eventIds = items.filter((i) => i.kind === 'event').map((i) => i.id);
    const groupIds = items.filter((i) => i.kind === 'event-group').map((i) => i.id);
    const [eventRows, groupRows] = await Promise.all([
      eventIds.length
        ? prisma.eventOgpArticle.findMany({ where: { id: { in: eventIds } }, select: visibilitySelect })
        : [],
      groupIds.length
        ? prisma.eventOgpGroup.findMany({ where: { id: { in: groupIds } }, select: visibilitySelect })
        : [],
    ]);
    const rowByKey = new Map([
      ...eventRows.map((r) => [`event:${r.id}`, r] as const),
      ...groupRows.map((r) => [`event-group:${r.id}`, r] as const),
    ]);

    const visible = items
      .filter((i) => {
        const row = rowByKey.get(`${i.kind}:${i.id}`);
        return row ? isEventVisibleTo(row, viewer) : false;
      })
      .map((i) => ({ ...i, isMySport: isViewerSport(i.eventSport, viewer) }));

    return NextResponse.json({
      items: visible,
      currentUserCountry: auth.country ?? null,
      movesbookUserIds,
    });
  } catch (e) {
    console.error('GET /api/events/global/feed', e);
    return NextResponse.json({ error: 'Failed to load global events' }, { status: 500 });
  }
}
