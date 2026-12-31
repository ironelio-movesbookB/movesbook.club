import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithUser } from '@/app/api/news/auth';
import { isEventOrgKind } from '@/lib/events/eventOrg';
import { loadEventViewer } from '@/lib/events/eventViewer';
import { findEventOrg, listExternalEvents } from '@/lib/events/externalEvents';

export const dynamic = 'force-dynamic';

/**
 * GET /api/events/org?kind=club|team|coach|coaching-group&id=…
 * External events posted by that club / team / coach, shared on Movesbook or not
 * (MY CLUB / MY TEAM / MY GROUPS TRAINED).
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuthWithUser(request);
  if (auth instanceof NextResponse) return auth;

  const kind = request.nextUrl.searchParams.get('kind');
  const id = request.nextUrl.searchParams.get('id')?.trim();
  if (!isEventOrgKind(kind) || !id) {
    return NextResponse.json({ error: 'kind and id are required' }, { status: 400 });
  }

  try {
    const [org, viewer] = await Promise.all([
      findEventOrg(kind, id),
      loadEventViewer(auth, request.headers.get('accept-language')),
    ]);
    if (!org) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const events = await listExternalEvents({ userId: org.ownerId }, viewer, {
      onlyViewerCountry: false,
    });
    return NextResponse.json({ org: org.card, events });
  } catch (e) {
    console.error('GET /api/events/org', e);
    return NextResponse.json({ error: 'Failed to load events' }, { status: 500 });
  }
}
