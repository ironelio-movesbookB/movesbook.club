import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthWithUser } from '@/app/api/news/auth';
import { pickEventDetails } from '@/constants/events.constants';
import { isEventVisibleTo, isViewerSport, loadEventViewer } from '@/lib/events/eventViewer';

export const dynamic = 'force-dynamic';

/** Max range a client may request (a calendar month view + a few days of spill-over). */
const MAX_RANGE_DAYS = 62;

function parseDay(v: string | null, endOfDay: boolean): Date | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * GET /api/events/global?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Global Events (events shared in Global Events, including the events inside shared groups)
 * whose event date falls in [from, to]. Applies the same visibility rules as OGP News.
 * Each event carries `isMySport` (event sport is one of the viewer's main sports).
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuthWithUser(request);
  if (auth instanceof NextResponse) return auth;

  const from = parseDay(request.nextUrl.searchParams.get('from'), false);
  const to = parseDay(request.nextUrl.searchParams.get('to'), true);
  if (!from || !to || to < from) {
    return NextResponse.json({ error: 'from and to (YYYY-MM-DD) are required' }, { status: 400 });
  }
  if ((to.getTime() - from.getTime()) / 86_400_000 > MAX_RANGE_DAYS) {
    return NextResponse.json({ error: `Range too large (max ${MAX_RANGE_DAYS} days)` }, { status: 400 });
  }

  try {
    const [rows, viewer] = await Promise.all([
      prisma.eventOgpArticle.findMany({
        where: {
          deletedAt: null,
          eventDate: { gte: from, lte: to },
          OR: [
            { inGlobalNews: true },
            { groupItems: { some: { group: { inGlobalNews: true, deletedAt: null } } } },
          ],
        },
        orderBy: { eventDate: 'asc' },
        include: { user: { select: { username: true } }, _count: { select: { participants: true } } },
      }),
      loadEventViewer(auth, request.headers.get('accept-language')),
    ]);

    return NextResponse.json({
      events: rows
        .filter((a) => isEventVisibleTo(a, viewer))
        .map((a) => ({
          id: a.id,
          title: a.title,
          description: a.description,
          customDescription: a.customDescription,
          image: a.image,
          savedAt: a.savedAt.toISOString(),
          url: a.url,
          topic: a.topic,
          creatorUsername: a.user?.username ?? null,
          ...pickEventDetails(a as unknown as Record<string, unknown>),
          isMySport: isViewerSport(a.eventSport, viewer),
        })),
    });
  } catch (e) {
    console.error('GET /api/events/global', e);
    return NextResponse.json({ error: 'Failed to load global events' }, { status: 500 });
  }
}
