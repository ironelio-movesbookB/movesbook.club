import { NextRequest, NextResponse } from 'next/server';
import { getPublicMemberContacts } from '@/lib/club/memberProfileService';

export const dynamic = 'force-dynamic';

/** Public Create-link contacts card — only Show in public info fields. No auth. */
export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const contact = await getPublicMemberContacts(params.id);
    if (!contact) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }
    return NextResponse.json({ contact });
  } catch (error) {
    console.error('GET /api/members/[id]/public-contacts:', error);
    return NextResponse.json({ error: 'Failed to load contacts' }, { status: 500 });
  }
}
