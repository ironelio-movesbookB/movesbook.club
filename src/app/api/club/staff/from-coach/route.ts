import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures';
import { ClubCoachError } from '@/lib/club/clubCoachService';
import { ensureStaffFromCoach } from '@/lib/club/clubStaffService';

export const dynamic = 'force-dynamic';

/** Promote / open a coach with the full Club Staff Profile (same structure as Instructors). */
export async function POST(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;

    const body = await request.json().catch(() => ({}));
    const coachId = String(body.coachId ?? '').trim();
    if (!coachId) {
      return NextResponse.json({ error: 'coachId is required' }, { status: 400 });
    }

    const result = await ensureStaffFromCoach(auth.ctx, coachId);
    return NextResponse.json(result, { status: result.created ? 201 : 200 });
  } catch (error) {
    if (error instanceof ClubCoachError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'Failed to open staff profile for coach';
    const status =
      message.includes('email') || message.includes('required') || message.includes('Select') ? 400 : 500;
    if (status === 500) console.error('POST /api/club/staff/from-coach:', error);
    return NextResponse.json({ error: message }, { status });
  }
}
