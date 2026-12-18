import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import { isoDaysFromToday } from '@/lib/club/documentExpiry/eventDates';
import { listDocumentExpiryEvents } from '@/lib/club/documentExpiry/listEvents';
import type { DocumentExpiryEventType } from '@/lib/club/documentExpiry/types';
import { DOCUMENT_EXPIRY_EVENT_OPTIONS } from '@/lib/club/documentExpiry/types';

export const dynamic = 'force-dynamic';

const VALID = new Set(DOCUMENT_EXPIRY_EVENT_OPTIONS.map((o) => o.key));

export async function GET(request: NextRequest) {
  const auth = await getClubAuthContext(request);
  if ('error' in auth) return auth.error;
  const sp = new URL(request.url).searchParams;
  const eventType = String(sp.get('type') || '') as DocumentExpiryEventType;
  if (!VALID.has(eventType)) {
    return NextResponse.json(
      { error: 'Invalid type', allowed: [...VALID] },
      { status: 400 },
    );
  }
  const fromIso = sp.get('from') || isoDaysFromToday(-7);
  const toIso = sp.get('to') || isoDaysFromToday(7);
  const items = await listDocumentExpiryEvents(auth.ctx, {
    eventType,
    fromIso,
    toIso,
  });
  return NextResponse.json({ items, from: fromIso, to: toIso, type: eventType });
}
