import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  requireClubAdmin,
  verifyClubAdminPassword,
  resolveClubShareFlags,
  verifyClubOwnership,
} from '@/lib/clubNewsShareAuth';
import { isClubOgpAudienceMode } from '@/lib/clubOgpAudience';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const auth = await requireClubAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const { id: newsId } = await context.params;
    const body = (await request.json()) as {
      clubId?: string;
      password?: string;
      inClubFeed?: boolean;
      inClubGlobalNews?: boolean;
      fromMovesbookGlobal?: boolean;
    };
    const clubId = body.clubId?.trim();
    const password = body.password?.trim();
    const flags = resolveClubShareFlags(null, body);

    if (!clubId) {
      return NextResponse.json({ error: 'clubId is required' }, { status: 400 });
    }
    if (!password) {
      return NextResponse.json({ error: 'password is required' }, { status: 400 });
    }
    if (!flags.inClubFeed && !flags.inClubGlobalNews) {
      return NextResponse.json({ error: 'Select where to share the item' }, { status: 400 });
    }

    const validPassword = await verifyClubAdminPassword(auth.userId, password);
    if (!validPassword) {
      return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
    }

    const ownsClub = await verifyClubOwnership(auth.userId, clubId);
    if (!ownsClub) {
      return NextResponse.json({ error: 'Club not found or access denied' }, { status: 403 });
    }

    const article = await prisma.news.findUnique({
      where: { id: newsId },
      select: { id: true, inGlobalNews: true },
    });
    if (!article) {
      return NextResponse.json({ error: 'News article not found' }, { status: 404 });
    }

    const share = await prisma.clubSharedNews.upsert({
      where: { clubId_newsId: { clubId, newsId } },
      create: {
        clubId,
        newsId,
        sharedById: auth.userId,
        ...flags,
        // Origin of the share: trusted only while the item really is in Movesbook Global News.
        fromMovesbookGlobal: body.fromMovesbookGlobal === true && article.inGlobalNews,
      },
      update: {
        sharedById: auth.userId,
        ...flags,
      },
      select: {
        id: true,
        clubId: true,
        newsId: true,
        inClubFeed: true,
        inClubGlobalNews: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      shareId: share.id,
      clubId: share.clubId,
      newsId: share.newsId,
      inClubFeed: share.inClubFeed,
      inClubGlobalNews: share.inClubGlobalNews,
      sharedAt: share.createdAt.toISOString(),
    });
  } catch (error) {
    console.error('Share news to club:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const auth = await requireClubAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const { id: newsId } = await context.params;
    const clubId = request.nextUrl.searchParams.get('clubId')?.trim();
    if (!clubId) {
      return NextResponse.json({ error: 'clubId query param is required' }, { status: 400 });
    }

    const ownsClub = await verifyClubOwnership(auth.userId, clubId);
    if (!ownsClub) {
      return NextResponse.json({ error: 'Club not found or access denied' }, { status: 403 });
    }

    // The club owner (verified above) may remove any share in their club, whoever shared it.
    await prisma.clubSharedNews.deleteMany({
      where: { clubId, newsId },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Unshare news from club:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/** PATCH — toggle Club Global News and/or Club News audience mode. */
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const auth = await requireClubAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const { id: newsId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      clubId?: string;
      inClubFeed?: boolean;
      inClubGlobalNews?: boolean;
      audienceMode?: string;
    };
    const clubId = body.clubId?.trim();
    if (!clubId) {
      return NextResponse.json({ error: 'clubId is required' }, { status: 400 });
    }

    const hasShareFlag =
      typeof body.inClubGlobalNews === 'boolean' || typeof body.inClubFeed === 'boolean';
    const audienceMode = isClubOgpAudienceMode(body.audienceMode) ? body.audienceMode : null;
    if (!hasShareFlag && !audienceMode) {
      return NextResponse.json(
        { error: 'inClubFeed, inClubGlobalNews (boolean) and/or audienceMode is required' },
        { status: 400 },
      );
    }

    const ownsClub = await verifyClubOwnership(auth.userId, clubId);
    if (!ownsClub) {
      return NextResponse.json({ error: 'Club not found or access denied' }, { status: 403 });
    }

    const article = await prisma.news.findUnique({
      where: { id: newsId },
      select: { id: true },
    });
    if (!article) {
      return NextResponse.json({ error: 'News article not found' }, { status: 404 });
    }

    const existing = await prisma.clubSharedNews.findUnique({
      where: { clubId_newsId: { clubId, newsId } },
      select: { inClubFeed: true, inClubGlobalNews: true },
    });
    const flags = resolveClubShareFlags(existing, body);
    if (!flags.inClubFeed && !flags.inClubGlobalNews) {
      // Shown nowhere anymore: the item is no longer shared in this club.
      await prisma.clubSharedNews.deleteMany({ where: { clubId, newsId } });
      return NextResponse.json({ clubId, newsId, ...flags });
    }

    // Upsert so audience mode still saves when the share row was missing.
    const updated = await prisma.clubSharedNews.upsert({
      where: { clubId_newsId: { clubId, newsId } },
      create: {
        clubId,
        newsId,
        sharedById: auth.userId,
        ...flags,
        ...(audienceMode ? { audienceMode } : {}),
      },
      update: {
        ...flags,
        ...(audienceMode ? { audienceMode } : {}),
      },
      select: {
        id: true,
        clubId: true,
        newsId: true,
        inClubFeed: true,
        inClubGlobalNews: true,
        audienceMode: true,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('PATCH club shared news:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
