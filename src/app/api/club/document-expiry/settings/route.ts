import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import {
  readDocumentExpirySettings,
  writeDocumentExpirySettings,
} from '@/lib/club/documentExpiry/settingsStore';
import { defaultDocumentExpirySettings } from '@/lib/club/documentExpiry/types';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await getClubAuthContext(request);
  if ('error' in auth) return auth.error;
  const clubId = auth.ctx.club?.id;
  if (!clubId) {
    return NextResponse.json({ error: 'Club workspace required' }, { status: 400 });
  }
  return NextResponse.json({ settings: readDocumentExpirySettings(clubId) });
}

export async function PUT(request: NextRequest) {
  const auth = await getClubAuthContext(request);
  if ('error' in auth) return auth.error;
  const clubId = auth.ctx.club?.id;
  if (!clubId) {
    return NextResponse.json({ error: 'Club workspace required' }, { status: 400 });
  }
  const body = await request.json().catch(() => ({}));
  const incoming = body.settings ?? body;
  const merged = {
    ...defaultDocumentExpirySettings(),
    ...incoming,
  };
  const settings = writeDocumentExpirySettings(clubId, merged);
  return NextResponse.json({ settings });
}
