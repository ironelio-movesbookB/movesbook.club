import { NextRequest, NextResponse } from 'next/server';
import { getMemberClubContext, isMemberAdminSection, memberSectionData } from '@/lib/club/memberSelfService';

export const dynamic = 'force-dynamic';

/** My administrative data: one section (memberships, deadlines, receipts, ...) of the logged-in member only. */
export async function GET(request: NextRequest, { params }: { params: { clubId: string } }) {
  try {
    const auth = await getMemberClubContext(request, params.clubId);
    if ('error' in auth) return auth.error;
    const section = request.nextUrl.searchParams.get('section');
    if (!isMemberAdminSection(section)) {
      return NextResponse.json({ error: 'Unknown section' }, { status: 400 });
    }
    const data = await memberSectionData(auth.ctx, section);
    return NextResponse.json({ ...data, club: { id: auth.ctx.club.id, name: auth.ctx.club.name }, username: auth.ctx.username });
  } catch (error) {
    console.error('GET member admin section:', error);
    return NextResponse.json({ error: 'Could not load the data' }, { status: 500 });
  }
}
