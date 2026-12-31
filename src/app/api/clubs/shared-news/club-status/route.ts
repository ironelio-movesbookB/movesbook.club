import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireClubAdmin } from '@/lib/clubNewsShareAuth';

export const dynamic = 'force-dynamic';

type ClubShareStatus = {
  clubId: string;
  /** Id of the item actually shared to the club (an OGP copy with the same URL may differ from the requested id). */
  sharedItemId: string;
  /** Shown in the club's News / OGP News feed. */
  inClubFeed: boolean;
  inClubGlobalNews: boolean;
};

/**
 * GET ?kind=news|ogp|ogp-group&id=… — for each club the current club admin owns, whether this item
 * is already shared there and whether it is promoted to that club's Global News.
 * Used by "Share in My Clubs" to show "OGP News shared · Remove" / "Global News shared · Remove".
 * Ownership-based (not "shared by me"), so shares made by anyone into my clubs count.
 * OGP: articles with the same URL count as the same article (users often paste the same link).
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireClubAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const kind = request.nextUrl.searchParams.get('kind');
    const id = request.nextUrl.searchParams.get('id')?.trim();
    if (!id || (kind !== 'news' && kind !== 'ogp' && kind !== 'ogp-group')) {
      return NextResponse.json({ error: 'kind (news, ogp, ogp-group) and id are required' }, { status: 400 });
    }

    const myClubs = await prisma.club.findMany({
      where: { adminId: auth.userId },
      select: { id: true },
    });
    const clubIds = myClubs.map((c) => c.id);
    if (clubIds.length === 0) return NextResponse.json({ clubs: [] as ClubShareStatus[] });

    let rows: ClubShareStatus[] = [];
    if (kind === 'news') {
      const shares = await prisma.clubSharedNews.findMany({
        where: { newsId: id, clubId: { in: clubIds } },
        select: { clubId: true, newsId: true, inClubFeed: true, inClubGlobalNews: true },
      });
      rows = shares.map((s) => ({
        clubId: s.clubId,
        sharedItemId: s.newsId,
        inClubFeed: s.inClubFeed,
        inClubGlobalNews: s.inClubGlobalNews,
      }));
    } else if (kind === 'ogp-group') {
      const shares = await prisma.clubSharedOgpGroup.findMany({
        where: { ogpNewsGroupId: id, clubId: { in: clubIds } },
        select: { clubId: true, ogpNewsGroupId: true, inClubFeed: true, inClubGlobalNews: true },
      });
      rows = shares.map((s) => ({
        clubId: s.clubId,
        sharedItemId: s.ogpNewsGroupId,
        inClubFeed: s.inClubFeed,
        inClubGlobalNews: s.inClubGlobalNews,
      }));
    } else {
      const article = await prisma.ogpArticle.findUnique({ where: { id }, select: { url: true } });
      const url = article?.url?.trim();
      const sameArticleIds = url
        ? (
            await prisma.ogpArticle.findMany({
              where: { url, deletedAt: null },
              select: { id: true },
            })
          ).map((a) => a.id)
        : [];
      const articleIds = Array.from(new Set([id, ...sameArticleIds]));
      const shares = await prisma.clubSharedOgpArticle.findMany({
        where: { ogpArticleId: { in: articleIds }, clubId: { in: clubIds } },
        select: { clubId: true, ogpArticleId: true, inClubFeed: true, inClubGlobalNews: true },
      });
      // One row per club; prefer the exact item, then a copy promoted to Global News.
      const byClub = new Map<string, ClubShareStatus>();
      for (const s of shares) {
        const row = {
          clubId: s.clubId,
          sharedItemId: s.ogpArticleId,
          inClubFeed: s.inClubFeed,
          inClubGlobalNews: s.inClubGlobalNews,
        };
        const prev = byClub.get(s.clubId);
        const better =
          !prev ||
          (row.sharedItemId === id && prev.sharedItemId !== id) ||
          (prev.sharedItemId !== id && row.inClubGlobalNews && !prev.inClubGlobalNews);
        if (better) byClub.set(s.clubId, row);
      }
      rows = Array.from(byClub.values());
    }

    return NextResponse.json({ clubs: rows });
  } catch (error) {
    console.error('Club shared news club-status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
