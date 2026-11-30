import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';
import {
  loadMemberAutofillForOrg,
  normalizeMemberAutofillSettings,
  saveMemberAutofillSettings,
} from '@/lib/club/memberAutofill';

export const dynamic = 'force-dynamic';

function userIdFrom(request: NextRequest): string | null {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return null;
  return verifyToken(token)?.userId ?? null;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  try {
    const userId = userIdFrom(_request);
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const data = await loadMemberAutofillForOrg(params.clubId);
    if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(data);
  } catch (error) {
    console.error('GET member-autofill:', error);
    return NextResponse.json({ error: 'Failed to load' }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  try {
    const userId = userIdFrom(request);
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const settings = normalizeMemberAutofillSettings(body.settings ?? body);
    const saved = await saveMemberAutofillSettings({
      orgId: params.clubId,
      adminUserId: userId,
      settings,
    });
    if (!saved) return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    return NextResponse.json({ success: true, settings });
  } catch (error) {
    console.error('PATCH member-autofill:', error);
    return NextResponse.json({ error: 'Failed to save' }, { status: 500 });
  }
}
