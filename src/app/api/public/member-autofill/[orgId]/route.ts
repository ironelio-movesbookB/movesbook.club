import { NextRequest, NextResponse } from 'next/server';
import {
  loadMemberAutofillForOrg,
  submitMemberAutofill,
  type MemberAutofillDocKey,
} from '@/lib/club/memberAutofill';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  { params }: { params: { orgId: string } },
) {
  try {
    const data = await loadMemberAutofillForOrg(params.orgId);
    if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (!data.settings.enabled) {
      return NextResponse.json({ error: 'Autofill is disabled' }, { status: 403 });
    }
    return NextResponse.json(data);
  } catch (error) {
    console.error('GET /api/public/member-autofill:', error);
    return NextResponse.json({ error: 'Failed to load' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: { orgId: string } },
) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const documents = (body.documents || {}) as Partial<
      Record<MemberAutofillDocKey, string | { front?: string; back?: string }>
    >;
    const result = await submitMemberAutofill({
      orgId: params.orgId,
      username: String(body.username || ''),
      email: String(body.email || ''),
      password: String(body.password || ''),
      firstName: String(body.firstName || ''),
      surname: String(body.surname || ''),
      gender: String(body.gender || ''),
      nationality: String(body.nationality || ''),
      phonePrefix: String(body.phonePrefix || ''),
      phoneNumber: String(body.phoneNumber || ''),
      privacyDataTreatments: Boolean(body.privacyDataTreatments),
      privacyThirdParty: Boolean(body.privacyThirdParty),
      paymentMethods: Array.isArray(body.paymentMethods)
        ? body.paymentMethods.map((v) => String(v))
        : [],
      documents,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      success: true,
      userId: result.userId,
      memberId: result.memberId,
      message:
        'Profile submitted. The club/team will review your membership (pending). You can sign in with your username and password.',
    });
  } catch (error) {
    console.error('POST /api/public/member-autofill:', error);
    return NextResponse.json({ error: 'Failed to submit' }, { status: 500 });
  }
}
