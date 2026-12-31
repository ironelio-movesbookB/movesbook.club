import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getMovesbookPosterIdentity } from '@/app/api/news/auth';
import { requireTableSuperAdmin } from '@/lib/globalNewsAuth';
import {
  parseGlobalShareStatus,
  type GlobalShareStatus,
  type MovesbookShareKind,
} from '@/lib/news/movesbookShare';

export type MovesbookShareRow = {
  id: string;
  userId: string | null;
  inGlobalNews: boolean;
  globalShareStatus: GlobalShareStatus | null;
  globalSharedById: string | null;
  deletedAt: Date | null;
};

export type MovesbookShareUpdate = {
  inGlobalNews: boolean;
  globalShareStatus: GlobalShareStatus | null;
  globalSharedById?: string | null;
  globalSharedAt?: Date | null;
};

const baseSelect = {
  id: true,
  userId: true,
  inGlobalNews: true,
  globalShareStatus: true,
  globalSharedById: true,
} as const;

export async function loadMovesbookShareRow(
  kind: MovesbookShareKind,
  id: string,
): Promise<MovesbookShareRow | null> {
  const select = { ...baseSelect, deletedAt: true } as const;
  const findRow = () => {
    switch (kind) {
      case 'news':
        return prisma.news.findUnique({ where: { id }, select: baseSelect });
      case 'ogp':
        return prisma.ogpArticle.findUnique({ where: { id }, select });
      case 'ogp-group':
        return prisma.ogpNewsGroup.findUnique({ where: { id }, select });
      case 'event':
        return prisma.eventOgpArticle.findUnique({ where: { id }, select });
      case 'event-group':
        return prisma.eventOgpGroup.findUnique({ where: { id }, select });
    }
  };
  const row = await findRow();
  if (!row) return null;
  return {
    ...row,
    globalShareStatus: parseGlobalShareStatus(row.globalShareStatus),
    deletedAt: 'deletedAt' in row ? (row.deletedAt as Date | null) : null,
  };
}

/**
 * Applies the change only if the item is still in the state it was read in, so a user's click and
 * the Super Admin's decision cannot overwrite each other. Returns false when it changed meanwhile.
 */
export async function updateMovesbookShareRow(
  kind: MovesbookShareKind,
  row: MovesbookShareRow,
  data: MovesbookShareUpdate,
): Promise<boolean> {
  const where = {
    id: row.id,
    inGlobalNews: row.inGlobalNews,
    globalShareStatus: row.globalShareStatus,
  };
  const update = () => {
    switch (kind) {
      case 'news':
        return prisma.news.updateMany({ where, data });
      case 'ogp':
        return prisma.ogpArticle.updateMany({ where, data });
      case 'ogp-group':
        return prisma.ogpNewsGroup.updateMany({ where, data });
      case 'event':
        return prisma.eventOgpArticle.updateMany({ where, data });
      case 'event-group':
        return prisma.eventOgpGroup.updateMany({ where, data });
    }
  };
  const { count } = await update();
  return count > 0;
}

/**
 * Super Admin PATCH { inGlobalNews }: put in Global News / Global Events (approve / restore) or
 * remove from there or from "shared and pending Global".
 */
export async function handleSuperAdminGlobalNewsPatch(
  request: NextRequest,
  kind: MovesbookShareKind,
  id: string,
): Promise<NextResponse> {
  const auth = await requireTableSuperAdmin(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await request.json().catch(() => ({}))) as { inGlobalNews?: unknown };
    if (typeof body.inGlobalNews !== 'boolean') {
      return NextResponse.json({ error: 'inGlobalNews (boolean) is required' }, { status: 400 });
    }

    const row = await loadMovesbookShareRow(kind, id);
    if (!row) return NextResponse.json({ error: 'Item not found' }, { status: 404 });

    let globalShareStatus = row.globalShareStatus;
    if (body.inGlobalNews) {
      if (row.globalShareStatus === 'blocked') {
        return NextResponse.json(
          { error: 'This item was shared by a user and then removed: it cannot be shared again' },
          { status: 409 },
        );
      }
      globalShareStatus = null;
    } else if (row.inGlobalNews || row.globalShareStatus === 'pending') {
      const authorIsMovesbook =
        !row.userId || (await getMovesbookPosterIdentity()).ids.includes(row.userId);
      globalShareStatus = row.globalSharedById && !authorIsMovesbook ? 'blocked' : 'removed';
    }

    const saved = await updateMovesbookShareRow(kind, row, {
      inGlobalNews: body.inGlobalNews,
      globalShareStatus,
    });
    if (!saved) {
      return NextResponse.json(
        { error: 'This item changed meanwhile. Reload the page and try again.' },
        { status: 409 },
      );
    }
    return NextResponse.json({ id, inGlobalNews: body.inGlobalNews, globalShareStatus });
  } catch (e) {
    console.error(`PATCH /api/admin/global-news/${kind}/[id]`, e);
    return NextResponse.json({ error: 'Failed to update global news flag' }, { status: 500 });
  }
}
