import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthWithUser } from '../auth';
import { isManagedEntityAdminUserType } from '@/utils/dashboardRouting';
import {
  canToggleMovesbookShare,
  getMovesbookShareState,
  isEventShareKind,
  type MovesbookShareKind,
} from '@/lib/news/movesbookShare';
import {
  loadMovesbookShareRow,
  updateMovesbookShareRow,
  type MovesbookShareUpdate,
} from '@/lib/news/movesbookShareServer';

export const dynamic = 'force-dynamic';

const KINDS: readonly MovesbookShareKind[] = ['news', 'ogp', 'ogp-group', 'event', 'event-group'];

/** Shares of the item in the clubs this user administers. */
async function loadOwnClubShares(kind: MovesbookShareKind, id: string, userId: string) {
  if (isEventShareKind(kind)) return []; // events are not shared among clubs
  const club = { adminId: userId };
  const select = { fromMovesbookGlobal: true } as const;
  if (kind === 'news') {
    return prisma.clubSharedNews.findMany({ where: { newsId: id, club }, select });
  }
  if (kind === 'ogp') {
    return prisma.clubSharedOgpArticle.findMany({ where: { ogpArticleId: id, club }, select });
  }
  return prisma.clubSharedOgpGroup.findMany({ where: { ogpNewsGroupId: id, club }, select });
}

/**
 * PATCH { kind, id, shared } — "Share in Movesbook for all" (News) / "Share on Movesbook" (events).
 * shared=true sends the item to the Super Admin ("shared and pending Global"); it reaches Global
 * News only when the Super Admin puts it there. shared=false withdraws it.
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireAuthWithUser(request);
  if (auth instanceof NextResponse) return auth;
  if (!isManagedEntityAdminUserType(auth.userType)) {
    return NextResponse.json({ error: 'Club, team or coach account only' }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      kind?: MovesbookShareKind;
      id?: unknown;
      shared?: unknown;
    };
    const { kind, shared } = body;
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!kind || !KINDS.includes(kind) || !id || typeof shared !== 'boolean') {
      return NextResponse.json(
        { error: `kind (${KINDS.join(', ')}), id and shared (boolean) are required` },
        { status: 400 },
      );
    }

    const row = await loadMovesbookShareRow(kind, id);
    if (!row || row.deletedAt) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }

    const isAuthor = row.userId === auth.userId;
    const clubShares = isAuthor ? [] : await loadOwnClubShares(kind, id, auth.userId);
    if (!isAuthor && clubShares.length === 0 && row.globalSharedById !== auth.userId) {
      return NextResponse.json(
        { error: 'You can share only your own items or those of your clubs' },
        { status: 403 },
      );
    }

    const item = {
      ...row,
      fromMovesbookGlobal: clubShares.some((s) => s.fromMovesbookGlobal),
    };
    const state = getMovesbookShareState(item, row.userId, auth.userId);
    const isShared = state === 'pending' || state === 'global';
    if (state === 'from-global') {
      return NextResponse.json(
        { error: 'This item comes from Movesbook Global News: it cannot be shared again' },
        { status: 409 },
      );
    }
    if (state === 'blocked' || state === 'unavailable') {
      return NextResponse.json(
        { error: 'Removed by Movesbook: this item cannot be shared again' },
        { status: 409 },
      );
    }
    if (isShared !== shared && !canToggleMovesbookShare(item, row.userId, auth.userId)) {
      return NextResponse.json(
        { error: 'Only who shared this item can remove it' },
        { status: 403 },
      );
    }

    const current = {
      inGlobalNews: row.inGlobalNews,
      globalShareStatus: row.globalShareStatus,
      globalSharedById: row.globalSharedById,
    };
    if (isShared === shared) return NextResponse.json({ id, ...current });

    const update: MovesbookShareUpdate = shared
      ? {
          inGlobalNews: false,
          globalShareStatus: 'pending',
          globalSharedById: auth.userId,
          globalSharedAt: new Date(),
        }
      : {
          inGlobalNews: false,
          globalShareStatus: null,
          globalSharedById: null,
          globalSharedAt: null,
        };
    if (!(await updateMovesbookShareRow(kind, row, update))) {
      return NextResponse.json(
        { error: 'This item changed meanwhile. Reload the page and try again.' },
        { status: 409 },
      );
    }
    return NextResponse.json({
      id,
      inGlobalNews: update.inGlobalNews,
      globalShareStatus: update.globalShareStatus,
      globalSharedById: update.globalSharedById ?? null,
    });
  } catch (e) {
    console.error('PATCH /api/news/movesbook-share', e);
    return NextResponse.json({ error: 'Failed to update the Movesbook share' }, { status: 500 });
  }
}
