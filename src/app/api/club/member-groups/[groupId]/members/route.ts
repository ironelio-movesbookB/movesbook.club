import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures';
import { removeMemberFromArchiveGroup } from '@/lib/club/memberLists';

export const dynamic = 'force-dynamic';

type RouteContext = { params: { groupId: string } };

/** DELETE — remove a member from this archive group only (club/team membership stays). */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const auth = await getClubAuthContext(request, { allowCoach: true });
    if ('error' in auth) return auth.error;

    const body = await request.json().catch(() => ({}));
    const memberId =
      typeof body.memberId === 'string'
        ? body.memberId.trim()
        : String(request.nextUrl.searchParams.get('memberId') || '').trim();

    if (!memberId) {
      return NextResponse.json({ error: 'memberId is required' }, { status: 400 });
    }

    const removed = await removeMemberFromArchiveGroup(auth.ctx, params.groupId, memberId);
    if (!removed) {
      return NextResponse.json({ error: 'Member was not in this group' }, { status: 404 });
    }

    return NextResponse.json({ success: true, groupId: params.groupId, memberId });
  } catch (error) {
    console.error('DELETE member-groups/[groupId]/members:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
