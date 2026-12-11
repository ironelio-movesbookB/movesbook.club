import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthForNews, getUserIdFromRequest } from '@/app/api/news/auth';

/**
 * GET /api/events/ogp/likes?ids=id1,id2,id3
 * Returns like count and (if authenticated) whether the current user liked each OGP article.
 * Response: { [ogpId]: { count: number, likedByMe: boolean } }
 */
export async function GET(request: NextRequest) {
  const rawUserId = getUserIdFromRequest(request);
  let effectiveUserId: string | null = null;
  if (rawUserId) {
    const auth = await requireAuthForNews(request);
    if (!(auth instanceof NextResponse)) effectiveUserId = auth.userId;
  }

  const { searchParams } = new URL(request.url);
  const idsParam = searchParams.get('ids');
  const ids = idsParam
    ? idsParam.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  if (ids.length === 0) {
    return NextResponse.json({});
  }

  try {
    const [counts, myLikes] = await Promise.all([
      prisma.eventOgpArticleLike.groupBy({
        by: ['eventOgpArticleId'],
        where: { eventOgpArticleId: { in: ids } },
        _count: { id: true },
      }),
      effectiveUserId
        ? prisma.eventOgpArticleLike.findMany({
            where: { eventOgpArticleId: { in: ids }, userId: effectiveUserId },
            select: { eventOgpArticleId: true },
          })
        : [],
    ]);

    const countMap = new Map(counts.map((c) => [c.eventOgpArticleId, c._count.id]));
    const mySet = new Set(myLikes.map((l) => l.eventOgpArticleId));

    const result: Record<string, { count: number; likedByMe: boolean }> = {};
    for (const id of ids) {
      result[id] = {
        count: countMap.get(id) ?? 0,
        likedByMe: effectiveUserId ? mySet.has(id) : false,
      };
    }
    return NextResponse.json(result);
  } catch (e) {
    console.error('GET /api/events/ogp/likes', e);
    return NextResponse.json({ error: 'Failed to fetch likes' }, { status: 500 });
  }
}
