import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthForNews } from '@/app/api/news/auth';

/**
 * POST /api/events/ogp/[id]/like
 * Toggle like for the current user. Returns { count, liked }.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthForNews(request);
  if (auth instanceof NextResponse) return auth;
  const { userId } = auth;
  const { id: eventOgpArticleId } = await params;

  try {
    const article = await prisma.eventOgpArticle.findUnique({
      where: { id: eventOgpArticleId },
      select: { id: true },
    });
    if (!article) {
      return NextResponse.json({ error: 'Article not found' }, { status: 404 });
    }

    const existing = await prisma.eventOgpArticleLike.findUnique({
      where: {
        eventOgpArticleId_userId: { eventOgpArticleId, userId },
      },
    });

    if (existing) {
      await prisma.eventOgpArticleLike.delete({
        where: { id: existing.id },
      });
      const count = await prisma.eventOgpArticleLike.count({
        where: { eventOgpArticleId },
      });
      return NextResponse.json({ count, liked: false });
    }

    await prisma.eventOgpArticleLike.create({
      data: { eventOgpArticleId, userId },
    });
    const count = await prisma.eventOgpArticleLike.count({
      where: { eventOgpArticleId },
    });
    return NextResponse.json({ count, liked: true });
  } catch (e) {
    console.error('POST /api/events/ogp/[id]/like', e);
    return NextResponse.json({ error: 'Failed to update like' }, { status: 500 });
  }
}
