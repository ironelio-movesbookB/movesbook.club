import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithUser } from '@/app/api/news/auth';
import { loadEventViewer } from '@/lib/events/eventViewer';
import { globalEventsWhere, listExternalEvents } from '@/lib/events/externalEvents';

export const dynamic = 'force-dynamic';

function parseDay(v: string | null, endOfDay: boolean): Date | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * GET /api/events/global[?from=YYYY-MM-DD&to=YYYY-MM-DD]
 * Global Events of the viewer's country (including the events inside Global groups), optionally
 * only those whose event date falls in [from, to]. Same visibility rules as OGP News.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuthWithUser(request);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = request.nextUrl;
  const hasRange = searchParams.has('from') || searchParams.has('to');
  const from = parseDay(searchParams.get('from'), false);
  const to = parseDay(searchParams.get('to'), true);
  if (hasRange && (!from || !to || to < from)) {
    return NextResponse.json({ error: 'from and to must be valid days (YYYY-MM-DD)' }, { status: 400 });
  }

  try {
    const viewer = await loadEventViewer(auth, request.headers.get('accept-language'));
    const events = await listExternalEvents(
      { ...globalEventsWhere(), ...(from && to ? { eventDate: { gte: from, lte: to } } : {}) },
      viewer,
      { onlyViewerCountry: true },
    );
    return NextResponse.json({ events });
  } catch (e) {
    console.error('GET /api/events/global', e);
    return NextResponse.json({ error: 'Failed to load global events' }, { status: 500 });
  }
}
