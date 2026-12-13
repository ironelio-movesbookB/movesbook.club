import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithUser } from '@/app/api/news/auth';

/** The part of a Prisma delegate (ogpArticle, ogpNewsGroup, eventOgpArticle, …) a restore needs. */
export type SoftDeletedOgpDelegate = {
  findUnique(args: {
    where: { id: string };
    select: { id: true; deletedAt: true };
  }): Promise<{ id: string; deletedAt: Date | null } | null>;
  update(args: {
    where: { id: string };
    data: { deletedAt: null; deletedByUserId: null };
  }): Promise<unknown>;
};

/**
 * POST …/ogp(-groups)/[id]/restore — Super Admin only: bring back an OGP item its creator
 * deleted (soft delete keeps the row with deletedAt / deletedByUserId).
 */
export async function restoreSoftDeletedOgp(
  request: NextRequest,
  id: string,
  delegate: SoftDeletedOgpDelegate,
  logLabel: string,
): Promise<NextResponse> {
  const auth = await requireAuthWithUser(request);
  if (auth instanceof NextResponse) return auth;
  if (!auth.isSuperAdmin) {
    return NextResponse.json({ error: 'Only the Super Admin can restore deleted items' }, { status: 403 });
  }

  try {
    const existing = await delegate.findUnique({ where: { id }, select: { id: true, deletedAt: true } });
    if (!existing) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }
    if (!existing.deletedAt) {
      return NextResponse.json({ ok: true, alreadyActive: true });
    }
    await delegate.update({ where: { id }, data: { deletedAt: null, deletedByUserId: null } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(logLabel, error);
    return NextResponse.json({ error: 'Failed to restore' }, { status: 500 });
  }
}
