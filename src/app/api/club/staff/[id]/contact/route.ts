import { NextRequest, NextResponse } from 'next/server';
import { getStaffPublicContact } from '@/lib/club/clubStaffService';

export const dynamic = 'force-dynamic';

/** Public QR contact card — no auth required. */
export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const contact = await getStaffPublicContact(params.id);
    if (!contact) {
      return NextResponse.json({ error: 'Staff member not found' }, { status: 404 });
    }
    return NextResponse.json({ contact });
  } catch (error) {
    console.error('GET /api/club/staff/[id]/contact:', error);
    return NextResponse.json({ error: 'Failed to load contact' }, { status: 500 });
  }
}
