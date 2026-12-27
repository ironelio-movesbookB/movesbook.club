import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures';
import { listPersonalTrainersAndCoaches } from '@/lib/club/personalTrainersCoaches';
import type { CoachWorkspace } from '@/lib/club/clubCoachService';

export const dynamic = 'force-dynamic';

/**
 * Staff shown under Personal Trainers & Coaches (for Communities → My Coaches list).
 * Sharing “N available” comes from PCU version settings, not from this count.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    if (auth.ctx.workspaceKind !== 'club' && auth.ctx.workspaceKind !== 'team') {
      return NextResponse.json({ error: 'Club or Team workspace required' }, { status: 403 });
    }

    const ws: CoachWorkspace = {
      kind: auth.ctx.workspaceKind,
      id: auth.ctx.club.id,
      name: auth.ctx.club.name,
    };
    const items = await listPersonalTrainersAndCoaches(ws);
    return NextResponse.json({ items });
  } catch (error) {
    console.error('GET /api/club/personal-trainers-coaches:', error);
    return NextResponse.json({ error: 'Failed to load coaches' }, { status: 500 });
  }
}
