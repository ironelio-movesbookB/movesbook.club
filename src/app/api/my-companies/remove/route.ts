import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyPassword, verifyToken } from '@/lib/auth';
import {
  parseClubDescriptionMeta,
  type ClubDescriptionMeta,
} from '@/lib/club/clubSidebarLabel';
import type { ManagedEntityKind } from '@/lib/entity/entityProfileLabels';

export const dynamic = 'force-dynamic';

function withRemovedFlag(description: string | null): string {
  const meta: ClubDescriptionMeta = {
    ...parseClubDescriptionMeta(description),
    removedFromMyCompanies: true,
  };
  return JSON.stringify(meta);
}

/**
 * Remove an owned company from My Companies (soft).
 * UI asks for “club password”; body.password must be the signed-in admin password.
 */
export async function POST(request: NextRequest) {
  try {
    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const decoded = verifyToken(token);
    if (!decoded?.userId) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }
    const userId = String(decoded.userId);

    const body = (await request.json().catch(() => ({}))) as {
      kind?: string;
      id?: string;
      password?: string;
    };
    const kind = String(body.kind ?? '').trim() as ManagedEntityKind;
    const id = String(body.id ?? '').trim();
    const password = String(body.password ?? '');
    if (!id || !password) {
      return NextResponse.json({ error: 'Company and password are required' }, { status: 400 });
    }
    if (!['club', 'team', 'group', 'coaching-group'].includes(kind)) {
      return NextResponse.json({ error: 'Invalid company type' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { password: true },
    });
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }
    // Contrary to the “club password” label in the UI — verify admin password.
    if (!(await verifyPassword(password, user.password))) {
      return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
    }

    if (kind === 'club') {
      const row = await prisma.club.findFirst({
        where: { id, adminId: userId },
        select: { id: true, description: true },
      });
      if (!row) return NextResponse.json({ error: 'Club not found' }, { status: 404 });
      await prisma.club.update({
        where: { id: row.id },
        data: { description: withRemovedFlag(row.description) },
      });
    } else if (kind === 'team') {
      const row = await prisma.team.findFirst({
        where: { id, adminId: userId },
        select: { id: true, description: true },
      });
      if (!row) return NextResponse.json({ error: 'Team not found' }, { status: 404 });
      await prisma.team.update({
        where: { id: row.id },
        data: { description: withRemovedFlag(row.description) },
      });
    } else if (kind === 'group') {
      const row = await prisma.group.findFirst({
        where: { id, adminId: userId },
        select: { id: true, description: true },
      });
      if (!row) return NextResponse.json({ error: 'Group not found' }, { status: 404 });
      await prisma.group.update({
        where: { id: row.id },
        data: { description: withRemovedFlag(row.description) },
      });
    } else {
      const row = await prisma.coachingGroup.findFirst({
        where: { id, coachId: userId },
        select: { id: true, description: true },
      });
      if (!row) return NextResponse.json({ error: 'Coach group not found' }, { status: 404 });
      await prisma.coachingGroup.update({
        where: { id: row.id },
        data: { description: withRemovedFlag(row.description) },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('POST /api/my-companies/remove:', error);
    return NextResponse.json({ error: 'Could not remove company' }, { status: 500 });
  }
}
