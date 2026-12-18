import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import {
  addDocumentExpiryReceipt,
  listDocumentExpiryReceipts,
} from '@/lib/club/documentExpiry/receiptStore';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await getClubAuthContext(request);
  if ('error' in auth) return auth.error;
  const clubId = auth.ctx.club?.id;
  if (!clubId) {
    return NextResponse.json({ error: 'Club workspace required' }, { status: 400 });
  }
  const kind = new URL(request.url).searchParams.get('kind');
  let items = listDocumentExpiryReceipts(clubId);
  if (kind) {
    items = items.filter(
      (r) => String(r.documentType) === kind || String(r.documentType).includes(kind),
    );
  }
  return NextResponse.json({ items });
}

export async function POST(request: NextRequest) {
  const auth = await getClubAuthContext(request);
  if ('error' in auth) return auth.error;
  const clubId = auth.ctx.club?.id;
  if (!clubId) {
    return NextResponse.json({ error: 'Club workspace required' }, { status: 400 });
  }
  const body = await request.json().catch(() => ({}));
  if (!body.memberId || !body.documentType) {
    return NextResponse.json({ error: 'memberId and documentType required' }, { status: 400 });
  }
  const row = addDocumentExpiryReceipt(clubId, {
    memberId: String(body.memberId),
    memberName: String(body.memberName || 'Member'),
    documentType: body.documentType,
    fileUrl: body.fileUrl ? String(body.fileUrl) : null,
    receivedAt: body.receivedAt ? String(body.receivedAt) : new Date().toISOString(),
  });
  return NextResponse.json({ item: row }, { status: 201 });
}
