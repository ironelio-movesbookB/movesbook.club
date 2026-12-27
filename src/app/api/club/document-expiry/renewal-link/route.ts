import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import { readDocumentExpirySettings } from '@/lib/club/documentExpiry/settingsStore';
import { createDocumentRenewalToken } from '@/lib/club/documentExpiry/renewalToken';
import { isoDaysFromToday } from '@/lib/club/documentExpiry/eventDates';
import type {
  DocumentExpiryCheckKind,
  DocumentExpiryEventType,
  DocumentExpirySettings,
} from '@/lib/club/documentExpiry/types';

export const dynamic = 'force-dynamic';

type ControlKey = keyof DocumentExpirySettings['controls'];

function resolveControlKey(documentType: string): ControlKey | null {
  switch (documentType) {
    case 'medical':
    case 'medical-members':
      return 'medical';
    case 'medical-staff':
    case 'medical_staff':
      return 'medical_staff';
    case 'id_card':
    case 'id-card':
      return 'id_card';
    case 'sports-membership':
    case 'sports_membership':
      return 'sports_membership';
    case 'passport':
      return 'passport';
    case 'membership':
      return 'membership';
    default:
      return null;
  }
}

/** Staff can mint a renewal URL for a member (alerts cron will use the same helper). */
export async function POST(request: NextRequest) {
  const auth = await getClubAuthContext(request);
  if ('error' in auth) return auth.error;
  const clubId = auth.ctx.club?.id;
  if (!clubId) {
    return NextResponse.json({ error: 'Club workspace required' }, { status: 400 });
  }
  const body = await request.json().catch(() => ({}));
  const memberId = String(body.memberId || '').trim();
  const documentType = String(body.documentType || '').trim() as
    | DocumentExpiryCheckKind
    | DocumentExpiryEventType;
  if (!memberId || !documentType) {
    return NextResponse.json({ error: 'memberId and documentType required' }, { status: 400 });
  }

  const settings = readDocumentExpirySettings(clubId);
  const controlKey = resolveControlKey(documentType);
  const blockAfterDays =
    controlKey && settings.controls[controlKey]
      ? settings.controls[controlKey].blockAfterDays
      : 7;
  const dueBy = String(body.dueBy || isoDaysFromToday(Math.max(1, blockAfterDays || 7)));
  const token = createDocumentRenewalToken({
    clubId,
    memberId,
    documentType,
    dueBy,
    exp: Date.parse(`${dueBy}T23:59:59`) || Date.now() + 30 * 24 * 60 * 60 * 1000,
  });

  const origin = request.nextUrl.origin;
  const url = `${origin}/document-renewal/${encodeURIComponent(token)}`;
  return NextResponse.json({ url, dueBy, token });
}
