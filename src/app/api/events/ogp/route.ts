import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuthWithUser, requireAuthForNews, getOrCreateUserForSuperAdmin, getSuperAdminCreatorIds } from '@/app/api/news/auth';
import { pickEventDetails, eventDetailsToDbData, canPostEvents } from '@/constants/events.constants';
import { matchesLanguageOrSport } from '@/lib/ogpAudienceMatch';
import { globalEventsWhere } from '@/lib/events/externalEvents';

/** Load viewCount even if Prisma client is stale (dev server locking generate). */
async function loadOgpViewCounts(ids: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (ids.length === 0) return map;
  try {
    const rows = await prisma.$queryRaw<{ id: string; viewCount: number | null }[]>`
      SELECT id, viewCount FROM event_ogp_articles WHERE id IN (${Prisma.join(ids)})
    `;
    for (const row of rows) {
      map.set(row.id, typeof row.viewCount === 'number' ? row.viewCount : 0);
    }
  } catch {
    /* column may not exist yet */
  }
  return map;
}

function parseJsonArray(str: string | null | undefined): string[] {
  if (str == null || str === '') return [];
  try {
    const a = JSON.parse(str);
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

/** Same rules as non-admin branch in GET: what OGPs can this user see (excluding admin bypass). */
function ogpVisibleToViewer(
  a: {
    userId: string;
    deletedAt: Date | null;
    expiresAt: Date | null;
    visibilityUserTypes: string | null;
    visibilityCountries: string | null;
    visibilityLanguages: string | null;
    visibilitySports: string | null;
  },
  viewer: { userId: string; userType: string; country: string | null; userSports: string[]; languageCode: string }
): boolean {
  const isCreator = a.userId === viewer.userId;
  if (isCreator) return true;
  const now = new Date();
  if (a.deletedAt) return false;
  if (a.expiresAt && a.expiresAt < now) return false;
  const vUserTypes = parseJsonArray(a.visibilityUserTypes);
  const vCountries = parseJsonArray(a.visibilityCountries);
  const vLanguages = parseJsonArray(a.visibilityLanguages);
  const vSports = parseJsonArray(a.visibilitySports);
  const hasNoVisibilitySet =
    vUserTypes.length === 0 &&
    vCountries.length === 0 &&
    vLanguages.length === 0 &&
    vSports.length === 0 &&
    !a.expiresAt;
  if (hasNoVisibilitySet) return true;
  if (vUserTypes.length > 0 && !vUserTypes.includes(viewer.userType)) return false;
  if (vCountries.length > 0 && !vCountries.includes(viewer.country ?? '')) return false;
  // Language OR Users Sports (Users Type and Country above are AND).
  if (!matchesLanguageOrSport(vLanguages, vSports, viewer.languageCode, viewer.userSports)) return false;
  return true;
}

export async function GET(request: NextRequest) {
  const auth = await requireAuthWithUser(request);
  if (auth instanceof NextResponse) return auth;
  const { userId, userType, country, isAdmin } = auth;
  // Super admin (super_admins table) and userType ADMIN are excepted from News Setting visibility: they see all articles.
  const { searchParams } = new URL(request.url);
  const topic = searchParams.get('topic');
  const viewAsUsername = searchParams.get('viewAsUsername')?.trim();

  // When super admin, resolve their users_new id so we can mark articles they created as createdByCurrentUser.
  let superAdminEffectiveUserId: string | null = null;
  if (auth.isSuperAdmin) {
    superAdminEffectiveUserId = await getOrCreateUserForSuperAdmin(auth.userId);
  }

  try {
    /** Super admin only: return OGPs visible to the given username (same rules as normal users), all topics. */
    if (viewAsUsername) {
      if (!auth.isSuperAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const targetUser = await prisma.user.findFirst({
        where: { username: viewAsUsername },
        select: {
          id: true,
          userType: true,
          country: true,
          settings: { select: { language: true } },
        },
      });
      if (!targetUser) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }
      const sportsRows = await prisma.userMainSport.findMany({
        where: { userId: targetUser.id },
        select: { sport: true },
      });
      const userSports = sportsRows.map((s) => s.sport);
      const languageCode = ((targetUser.settings?.language ?? 'en').slice(0, 2).toLowerCase() || 'en') as string;
      const viewer = {
        userId: targetUser.id,
        userType: targetUser.userType,
        country: targetUser.country,
        userSports,
        languageCode,
      };

      const list = (await prisma.eventOgpArticle.findMany({
        where: { OR: [{ userId: targetUser.id, deletedAt: null }, globalEventsWhere()] },
        orderBy: { savedAt: 'desc' },
        include: {
          deletedBy: { select: { name: true, username: true } },
          user: { select: { username: true, country: true } },
          _count: { select: { participants: true } },
        } as never,
      })) as Array<
        Awaited<ReturnType<typeof prisma.eventOgpArticle.findMany>>[number] & {
          deletedByUserId: string | null;
          deletedBy: { name: string | null; username: string } | null;
          user: { username: string; country: string | null } | null;
        }
      >;

      const superAdminCreatorIds = await getSuperAdminCreatorIds();
      const filtered = list.filter((a) => ogpVisibleToViewer(a, viewer));
      const viewById = await loadOgpViewCounts(filtered.map((a) => a.id));

      const articles = filtered.map((a) => ({
        id: a.id,
        userId: a.userId,
        creatorUsername: a.user?.username ?? null,
        creatorCountry: a.user?.country ?? null,
        createdByCurrentUser: a.userId === targetUser.id,
        createdBySuperAdmin: superAdminCreatorIds.includes(a.userId),
        title: a.title,
        image: a.image,
        description: a.description,
        url: a.url,
        siteName: a.siteName,
        type: a.type,
        customDescription: a.customDescription,
        topic: a.topic,
        ...pickEventDetails(a as unknown as Record<string, unknown>),
        languageCode: a.languageCode ?? null,
        savedAt: a.savedAt.toISOString(),
        viewCount: viewById.get(a.id) ?? (a as { viewCount?: number }).viewCount ?? 0,
        inGlobalNews: a.inGlobalNews === true,
        globalShareStatus: a.globalShareStatus,
        globalSharedById: a.globalSharedById,
        visibilityUserTypes: parseJsonArray(a.visibilityUserTypes),
        visibilityCountries: parseJsonArray(a.visibilityCountries),
        visibilityLanguages: parseJsonArray(a.visibilityLanguages),
        visibilitySports: parseJsonArray(a.visibilitySports),
        expiresAt: a.expiresAt?.toISOString() ?? null,
        ...(a.deletedAt && {
          deletedAt: a.deletedAt.toISOString(),
          deletedByUserId: a.deletedByUserId ?? undefined,
          deletedByName: a.deletedBy ? (a.deletedBy.name || a.deletedBy.username) : undefined,
        }),
      }));
      return NextResponse.json({
        articles,
        viewAsUserId: targetUser.id,
        viewAsUserCountry: targetUser.country ?? null,
      });
    }

    const where = isAdmin
      ? // Admin / super admin: load all OGPs (topic filter applied below).
        ({} as any)
      : // Normal users: their own events (even if expired) plus the Global ones. Other users' events
        // that Movesbook has not put in Global stay private to their club / team / coach pages.
        ({
          OR: [{ userId, deletedAt: null }, globalEventsWhere()],
        } as any);
    if (topic != null && topic !== '') (where as any).topic = topic;

    const list = (await prisma.eventOgpArticle.findMany({
      where,
      orderBy: { savedAt: 'desc' },
      include: {
        deletedBy: { select: { name: true, username: true } },
        user: { select: { username: true, country: true } },
        _count: { select: { participants: true } },
      } as never,
    })) as Array<
      Awaited<ReturnType<typeof prisma.eventOgpArticle.findMany>>[number] & {
        deletedByUserId: string | null;
        deletedBy: { name: string | null; username: string } | null;
        user: { username: string; country: string | null } | null;
      }
    >;

    let userSports: string[] = [];
    if (!isAdmin) {
      const sportsRows = await prisma.userMainSport.findMany({
        where: { userId },
        select: { sport: true },
      });
      userSports = sportsRows.map((s) => s.sport);
    }

    const now = new Date();
    const superAdminCreatorIds = await getSuperAdminCreatorIds();
    const viewById = await loadOgpViewCounts(list.map((a) => a.id));
    const filtered = list.filter((a) => {
      const isCreator = a.userId === userId;

      // Admin / super admin: see everything (including deleted and expired).
      if (isAdmin) return true;

      // Normal user (creator): always see own OGPs, including deleted / expired / without settings.
      if (isCreator) return true;

      // Non-admin viewing others' OGPs:
      // - Hide deleted
      if (a.deletedAt) return false;
      if (a.expiresAt && a.expiresAt < now) return false;
      const vUserTypes = parseJsonArray(a.visibilityUserTypes);
      const vCountries = parseJsonArray(a.visibilityCountries);
      const vLanguages = parseJsonArray(a.visibilityLanguages);
      const vSports = parseJsonArray(a.visibilitySports);
      // If creator didn't set any visibility, show to everyone (default public)
      const hasNoVisibilitySet =
        vUserTypes.length === 0 &&
        vCountries.length === 0 &&
        vLanguages.length === 0 &&
        vSports.length === 0 &&
        !a.expiresAt;
      if (hasNoVisibilitySet) return true;
      if (vUserTypes.length > 0 && !vUserTypes.includes(userType)) return false;
      if (vCountries.length > 0 && !vCountries.includes(country ?? '')) return false;
      // Language OR Users Sports (Users Type and Country above are AND).
      if (!matchesLanguageOrSport(vLanguages, vSports, request.headers.get('accept-language') || 'en', userSports)) return false;
      return true;
    });

    const articles = filtered.map((a) => ({
      id: a.id,
      userId: a.userId,
      creatorUsername: a.user?.username ?? null,
      creatorCountry: a.user?.country ?? null,
      /** When true, article was created by the current super admin (so Pencil/settings/delete show as creator). */
      ...(superAdminEffectiveUserId != null && { createdByCurrentUser: a.userId === superAdminEffectiveUserId }),
      /** When true, article was posted by a Super Admin account (show MB badge instead of trash). */
      createdBySuperAdmin: superAdminCreatorIds.includes(a.userId),
      title: a.title,
      image: a.image,
      description: a.description,
      url: a.url,
      siteName: a.siteName,
      type: a.type,
      customDescription: a.customDescription,
      topic: a.topic,
      ...pickEventDetails(a as unknown as Record<string, unknown>),
      languageCode: a.languageCode ?? null,
      savedAt: a.savedAt.toISOString(),
      viewCount: viewById.get(a.id) ?? (a as { viewCount?: number }).viewCount ?? 0,
      inGlobalNews: a.inGlobalNews === true,
      globalShareStatus: a.globalShareStatus,
      globalSharedById: a.globalSharedById,
      visibilityUserTypes: parseJsonArray(a.visibilityUserTypes),
      visibilityCountries: parseJsonArray(a.visibilityCountries),
      visibilityLanguages: parseJsonArray(a.visibilityLanguages),
      visibilitySports: parseJsonArray(a.visibilitySports),
      expiresAt: a.expiresAt?.toISOString() ?? null,
      ...(a.deletedAt && {
        deletedAt: a.deletedAt.toISOString(),
        deletedByUserId: a.deletedByUserId ?? undefined,
        deletedByName: a.deletedBy ? (a.deletedBy.name || a.deletedBy.username) : undefined,
      }),
    }));
    return NextResponse.json(articles);
  } catch (e) {
    console.error('GET /api/events/ogp', e);
    return NextResponse.json({ error: 'Failed to load events' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuthForNews(request);
  if (auth instanceof NextResponse) return auth;
  const { userId, isSuperAdmin } = auth;
  // Events are posted by Movesbook and by club / team / coach accounts ("+" in EXTERNAL EVENTS).
  const isMovesbook = isSuperAdmin || auth.isAdmin;
  if (!isMovesbook && !canPostEvents(auth.userType)) {
    return NextResponse.json(
      { error: 'Only club, team and coach accounts can post events' },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();
    const {
      title,
      image,
      description,
      url,
      siteName,
      type,
      customDescription,
      topic,
      languageCode,
      expiresAt,
      visibilityUserTypes,
      visibilityCountries,
      visibilityLanguages,
      visibilitySports,
    } = body;
    if (!url || typeof url !== 'string' || !url.trim()) {
      return NextResponse.json({ error: 'URL is required' }, { status: 400 });
    }
    if (!title || typeof title !== 'string' || !title.trim()) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }

    const topicName = typeof topic === 'string' && topic.trim() ? topic.trim() : 'Sport event';
    const event = pickEventDetails(body);
    const created = await prisma.eventOgpArticle.create({
      data: {
        userId,
        title: title.trim(),
        image: image ?? null,
        description: description ?? null,
        url: url.trim(),
        siteName: siteName ?? null,
        type: type ?? null,
        customDescription: customDescription ?? null,
        topic: topicName,
        ...eventDetailsToDbData(event),
        // Movesbook's events go straight to Global; users' ones need "Share on Movesbook" + approval.
        inGlobalNews: isMovesbook,
        languageCode: typeof languageCode === 'string' && languageCode.trim() ? languageCode.trim() : null,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        visibilityUserTypes: Array.isArray(visibilityUserTypes) ? JSON.stringify(visibilityUserTypes) : null,
        visibilityCountries: Array.isArray(visibilityCountries) ? JSON.stringify(visibilityCountries) : null,
        visibilityLanguages: Array.isArray(visibilityLanguages) ? JSON.stringify(visibilityLanguages) : null,
        visibilitySports: Array.isArray(visibilitySports) ? JSON.stringify(visibilitySports) : null,
      },
    });

    return NextResponse.json({
      id: created.id,
      title: created.title,
      image: created.image,
      description: created.description,
      url: created.url,
      siteName: created.siteName,
      type: created.type,
      customDescription: created.customDescription,
      topic: created.topic,
      ...pickEventDetails(created as unknown as Record<string, unknown>),
      languageCode: created.languageCode ?? null,
      savedAt: created.savedAt.toISOString(),
      inGlobalNews: created.inGlobalNews,
      createdBySuperAdmin: isSuperAdmin,
    });
  } catch (e) {
    console.error('POST /api/events/ogp', e);
    return NextResponse.json({ error: 'Failed to create event' }, { status: 500 });
  }
}
