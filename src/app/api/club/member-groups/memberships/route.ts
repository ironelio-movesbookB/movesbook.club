import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures';
import { setMemberArchiveGroupIds } from '@/lib/club/memberLists';

export const dynamic = 'force-dynamic';

/** PUT — replace which archive groups a member belongs to. */
export async function PUT(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request, { allowCoach: true });
    if ('error' in auth) return auth.error;

    const body = await request.json().catch(() => ({}));
    const memberId = typeof body.memberId === 'string' ? body.memberId.trim() : '';
    const groupIds = Array.isArray(body.groupIds)
      ? body.groupIds.filter((id: unknown): id is string => typeof id === 'string' && Boolean(id.trim()))
      : [];

    if (!memberId) {
      return NextResponse.json({ error: 'memberId is required' }, { status: 400 });
    }

    const next = await setMemberArchiveGroupIds(auth.ctx, memberId, groupIds);
    return NextResponse.json({ memberId, groupIds: next });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    const status = message.includes('not found') ? 404 : 500;
    if (status === 500) console.error('PUT member-groups/memberships:', error);
    return NextResponse.json({ error: message }, { status });
  }
}
