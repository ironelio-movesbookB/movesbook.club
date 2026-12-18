import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import { isoDaysFromToday } from '@/lib/club/documentExpiry/eventDates';
import {
  listDocumentCheckings,
  listReceiptsForKind,
} from '@/lib/club/documentExpiry/listCheckings';
import { isDocumentExpiryCheckKind } from '@/lib/club/documentExpiry/checkKinds';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await getClubAuthContext(request);
  if ('error' in auth) return auth.error;
  const clubId = auth.ctx.club?.id;
  if (!clubId) {
    return NextResponse.json({ error: 'Club workspace required' }, { status: 400 });
  }
  const sp = new URL(request.url).searchParams;
  const kind = String(sp.get('kind') || '');
  if (!isDocumentExpiryCheckKind(kind)) {
    return NextResponse.json({ error: 'Invalid kind' }, { status: 400 });
  }
  const fromIso = sp.get('from') || isoDaysFromToday(-30);
  const toIso = sp.get('to') || isoDaysFromToday(90);
  const [items, receipts] = await Promise.all([
    listDocumentCheckings(auth.ctx, { kind, fromIso, toIso }),
    Promise.resolve(listReceiptsForKind(clubId, kind)),
  ]);
  return NextResponse.json({ items, receipts, from: fromIso, to: toIso, kind });
}
