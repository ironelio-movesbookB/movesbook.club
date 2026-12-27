import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  isOgpGroupShownToPreviewedUser,
  isOgpGroupVisibleToViewer,
  loadOgpGroupViewer,
  loadOgpGroupViewerByUsername,
} from '@/lib/ogpGroupVisibility';
import {
  requireAuthWithUser,
  requireAuthForNews,
  getOrCreateUserForSuperAdmin,
  getSuperAdminCreatorIds,
} from '../auth';
import {
  anyClubRowIds,
  clubRowIds,
  normalizeMusicGenreInput,
  readMusicGroupExtras,
  resolveMusicScope,
  setMusicGroupFavourite,
  setMusicGroupGenre,
  setRowClubId,
} from '@/lib/music/musicClubScope';

/** A group of OG Music is always a Playlist (not editable). */
const MUSIC_GROUP_REGISTRATION_TYPE = 'Playlist';

/** Adds the raw columns (`isFavourite`, `genre`) and the fixed Playlist type to mapped groups. */
async function withGroupExtras<T extends { id: string }>(
  groups: T[]
): Promise<(T & { isFavourite: boolean; genre: string | null; registrationType: string })[]> {
  const extras = await readMusicGroupExtras(groups.map((g) => g.id));
  return groups.map((g) => ({
    ...g,
    isFavourite: extras.get(g.id)?.isFavourite === true,
    genre: extras.get(g.id)?.genre ?? null,
    registrationType: MUSIC_GROUP_REGISTRATION_TYPE,
  }));
}

function mapGroupResponse(
  g: {
    id: string;
    userId: string;
    name: string;
    topic: string;
    customDescription: string | null;
    coverImage: string | null;
    savedAt: Date;
    expiresAt: Date | null;
    deletedAt: Date | null;
    visibilityUserTypes: string | null;
    visibilityCountries: string | null;
    visibilityLanguages: string | null;
    visibilitySports: string | null;
    user: { username: string; name: string | null; country: string | null } | null;
    items: Array<{
      musicOgpArticleId: string;
      sortOrder: number;
      addedAt: Date;
      musicOgpArticle: {
        id: string;
        title: string | null;
        image: string | null;
        description: string | null;
        url: string;
        siteName: string | null;
        type: string | null;
        customDescription: string | null;
        topic: string;
        languageCode: string | null;
        savedAt: Date;
        deletedAt: Date | null;
        user: { username: string; country: string | null } | null;
      };
    }>;
  },
  currentUserId: string,
  superAdminEffectiveUserId: string | null,
  /** Ids that count as "Movesbook" (super admins + news system user), for the "posted by Movesbook" filter. */
  superAdminCreatorIds: readonly string[] = [],
) {
  const sortedItems = [...g.items].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.addedAt.getTime() - b.addedAt.getTime()
  );
  const first = sortedItems[0]?.musicOgpArticle ?? null;
  const createdByCurrentUser =
    g.userId === currentUserId ||
    (superAdminEffectiveUserId != null && g.userId === superAdminEffectiveUserId);

  const creatorName =
    (g.user?.name && g.user.name.trim()) || g.user?.username || null;

  const parseVis = (str: string | null | undefined): string[] => {
    if (str == null || str === '') return [];
    try {
      const a = JSON.parse(str);
      return Array.isArray(a) ? a : [];
    } catch {
      return [];
    }
  };

  return {
    id: g.id,
    userId: g.userId,
    name: g.name,
    topic: g.topic,
    savedAt: g.savedAt.toISOString(),
    memberCount: sortedItems.length,
    memberIds: sortedItems.map((i) => i.musicOgpArticleId),
    creatorUsername: g.user?.username ?? null,
    creatorName,
    creatorCountry: g.user?.country ?? null,
    createdByCurrentUser,
    /** When true, group was created by a Super Admin account (same rule as single OGPs). */
    createdBySuperAdmin: superAdminCreatorIds.includes(g.userId),
    customDescription: g.customDescription ?? first?.customDescription ?? null,
    coverImage: g.coverImage ?? null,
    deletedAt: g.deletedAt?.toISOString() ?? null,
    visibilityUserTypes: parseVis(g.visibilityUserTypes),
    visibilityCountries: parseVis(g.visibilityCountries),
    visibilityLanguages: parseVis(g.visibilityLanguages),
    visibilitySports: parseVis(g.visibilitySports),
    expiresAt: g.expiresAt?.toISOString() ?? null,
    title: first?.title ?? g.name,
    image: g.coverImage ?? first?.image ?? null,
    description: first?.description ?? null,
    url: first?.url ?? '',
    siteName: first?.siteName ?? null,
    type: first?.type ?? null,
    languageCode: first?.languageCode ?? null,
    previewTopic: first?.topic ?? g.topic,
    previewCreatorUsername: first?.user?.username ?? g.user?.username ?? null,
  };
}

const groupInclude = {
  user: { select: { username: true, name: true, country: true } },
  items: {
    include: {
      musicOgpArticle: {
        include: {
          user: { select: { username: true, country: true } },
        },
      },
    },
  },
} as const;

/** GET /api/music/ogp-groups — list OGP Music groups (optionally by topic). */
export async function GET(request: NextRequest) {
  const auth = await requireAuthWithUser(request);
  if (auth instanceof NextResponse) return auth;

  let currentUserId = auth.userId;
  let superAdminEffectiveUserId: string | null = null;
  if (auth.isSuperAdmin) {
    superAdminEffectiveUserId = await getOrCreateUserForSuperAdmin(auth.userId);
    currentUserId = superAdminEffectiveUserId;
  }

  const { searchParams } = new URL(request.url);
  const topic = searchParams.get('topic')?.trim() || null;

  const scope = await resolveMusicScope(request, auth.userId);
  if (scope instanceof NextResponse) return scope;

  try {
    const superAdminCreatorIds = await getSuperAdminCreatorIds();
    // Music for the club: this club's groups only, no audience filters (club members audience).
    if (scope.kind === 'club') {
      const ids = await clubRowIds('music_ogp_groups', scope.clubId);
      const now = new Date();
      const clubGroups = (
        await prisma.musicOgpGroup.findMany({
          where: { id: { in: ids }, ...(topic ? { topic } : {}) },
          orderBy: { savedAt: 'desc' },
          include: groupInclude,
        })
      ).filter(
        (g) => scope.canManage || (!g.deletedAt && (!g.expiresAt || g.expiresAt >= now))
      );
      return NextResponse.json(
        await withGroupExtras(
          clubGroups.map((g) => ({
            ...mapGroupResponse(g, currentUserId, superAdminEffectiveUserId, superAdminCreatorIds),
            createdByCurrentUser: scope.canManage,
            clubId: scope.clubId,
          }))
        )
      );
    }

    // Super admin "visible by user <username>" preview: list exactly what that user sees.
    const viewAsUsername = searchParams.get('viewAsUsername')?.trim() || null;
    if (viewAsUsername && !auth.isSuperAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const previewViewer = viewAsUsername ? await loadOgpGroupViewerByUsername(viewAsUsername) : null;
    if (viewAsUsername && !previewViewer) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }
    // Same audience rules as single OGPs: Users Type, Country, Language, Users Sports.
    const viewer =
      previewViewer ??
      (await loadOgpGroupViewer(auth, currentUserId, request.headers.get('accept-language')));
    const excludedClubIds = await anyClubRowIds('music_ogp_groups');
    const groups = (await prisma.musicOgpGroup.findMany({
      where: {
        ...(topic ? { topic } : {}),
        ...(excludedClubIds.length > 0 ? { id: { notIn: excludedClubIds } } : {}),
      },
      orderBy: { savedAt: 'desc' },
      include: groupInclude,
    })).filter((g) =>
      previewViewer
        ? isOgpGroupShownToPreviewedUser(g, previewViewer)
        : isOgpGroupVisibleToViewer(g, viewer),
    );
    if (previewViewer) {
      // "Created by me" is relative to the previewed user, as in the single-post preview.
      currentUserId = previewViewer.userId;
      superAdminEffectiveUserId = null;
    }

    return NextResponse.json(
      await withGroupExtras(
        groups.map((g) => mapGroupResponse(g, currentUserId, superAdminEffectiveUserId, superAdminCreatorIds))
      )
    );
  } catch (e) {
    console.error('GET /api/music/ogp-groups', e);
    return NextResponse.json({ error: 'Failed to load OGP music groups' }, { status: 500 });
  }
}

/**
 * POST /api/music/ogp-groups — create a group or merge into an existing one by name.
 * Body: { name, topic, articleIds: string[], confirmExisting?: boolean, coverImage?: string | null,
 *         isFavourite?: boolean, genre?: string | null, customDescription?: string | null }
 * A group of OG Music is always a Playlist.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuthForNews(request);
  if (auth instanceof NextResponse) return auth;

  const userId = auth.userId;

  const scope = await resolveMusicScope(request, userId, { requireManage: true });
  if (scope instanceof NextResponse) return scope;

  try {
    const superAdminCreatorIds = await getSuperAdminCreatorIds();
    const body = await request.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const confirmExisting = body.confirmExisting === true;
    /** "Put in my favourites" — when merging into an existing group, only ever turns it on. */
    const isFavourite = body.isFavourite === true;
    const genre = normalizeMusicGenreInput(body.genre);
    /** Brief description (e.g. the track titles of the songs in the playlist). */
    const customDescription =
      typeof body.customDescription === 'string' && body.customDescription.trim()
        ? body.customDescription.trim()
        : null;
    const coverImage =
      typeof body.coverImage === 'string' && body.coverImage.trim()
        ? body.coverImage.trim()
        : null;
    const rawIds = Array.isArray(body.articleIds) ? body.articleIds : [];
    const articleIds: string[] = Array.from(
      new Set(
        rawIds.filter((id: unknown): id is string => typeof id === 'string' && id.trim() !== '')
      )
    );

    if (!name) {
      return NextResponse.json({ error: 'Group name is required' }, { status: 400 });
    }
    if (!topic) {
      return NextResponse.json({ error: 'Topic is required' }, { status: 400 });
    }
    if (articleIds.length < 2) {
      return NextResponse.json(
        { error: 'Select at least two OGP Music items to create a group' },
        { status: 400 }
      );
    }

    // Club groups may only contain music of the same club.
    const allowedIds =
      scope.kind === 'club' ? new Set(await clubRowIds('music_ogp_articles', scope.clubId)) : null;
    const articles = await prisma.musicOgpArticle.findMany({
      where: { id: { in: articleIds } },
      select: { id: true },
    });
    if (
      articles.length !== articleIds.length ||
      (allowedIds && articleIds.some((id) => !allowedIds.has(id)))
    ) {
      return NextResponse.json({ error: 'One or more OGP Music were not found' }, { status: 400 });
    }

    let existing;
    if (scope.kind === 'club') {
      // Same group name inside the club → merge; a personal group of the same user is untouched.
      const clubGroupIds = await clubRowIds('music_ogp_groups', scope.clubId);
      existing = await prisma.musicOgpGroup.findFirst({
        where: { id: { in: clubGroupIds }, name },
        include: groupInclude,
      });
      if (!existing) {
        const personalClash = await prisma.musicOgpGroup.findUnique({
          where: { userId_name: { userId, name } },
          select: { id: true },
        });
        if (personalClash) {
          return NextResponse.json(
            { error: `You already have a group named "${name}" in your own music. Choose another name.` },
            { status: 409 }
          );
        }
      }
    } else {
      existing = await prisma.musicOgpGroup.findUnique({
        where: { userId_name: { userId, name } },
        include: groupInclude,
      });
    }

    if (existing && !confirmExisting) {
      return NextResponse.json(
        {
          exists: true,
          message: `A group named "${name}" already exists. Confirm to add the selected OGP Music to it, or change the name.`,
          group: mapGroupResponse(existing, userId, null, superAdminCreatorIds),
        },
        { status: 409 }
      );
    }

    const now = new Date();

    if (existing && confirmExisting) {
      await prisma.$transaction(async (tx) => {
        for (let i = 0; i < articleIds.length; i++) {
          const musicOgpArticleId = articleIds[i];
          const row = await tx.musicOgpGroupItem.findUnique({
            where: { groupId_musicOgpArticleId: { groupId: existing.id, musicOgpArticleId } },
          });
          if (row) {
            await tx.musicOgpGroupItem.update({
              where: { id: row.id },
              data: { addedAt: now, sortOrder: i },
            });
          } else {
            await tx.musicOgpGroupItem.create({
              data: { groupId: existing.id, musicOgpArticleId, sortOrder: i, addedAt: now },
            });
          }
        }
        await tx.musicOgpGroup.update({
          where: { id: existing.id },
          data: {
            topic,
            savedAt: now,
            ...(coverImage ? { coverImage } : {}),
            ...(customDescription ? { customDescription } : {}),
          },
        });
      });

      if (isFavourite) await setMusicGroupFavourite(existing.id, true);
      if (genre) await setMusicGroupGenre(existing.id, genre);
      const updated = await prisma.musicOgpGroup.findUniqueOrThrow({
        where: { id: existing.id },
        include: groupInclude,
      });
      const [group] = await withGroupExtras([mapGroupResponse(updated, userId, null, superAdminCreatorIds)]);
      return NextResponse.json({ ok: true, merged: true, group });
    }

    const created = await prisma.musicOgpGroup.create({
      data: {
        userId,
        name,
        topic,
        coverImage,
        customDescription,
        savedAt: now,
        items: {
          create: articleIds.map((musicOgpArticleId, i) => ({
            musicOgpArticleId,
            sortOrder: i,
            addedAt: now,
          })),
        },
      },
      include: groupInclude,
    });
    if (scope.kind === 'club') {
      await setRowClubId('music_ogp_groups', created.id, scope.clubId);
    }
    if (isFavourite) await setMusicGroupFavourite(created.id, true);
    if (genre) await setMusicGroupGenre(created.id, genre);

    return NextResponse.json(
      {
        ok: true,
        merged: false,
        group: {
          ...mapGroupResponse(created, userId, null, superAdminCreatorIds),
          isFavourite,
          genre,
          registrationType: MUSIC_GROUP_REGISTRATION_TYPE,
        },
      },
      { status: 201 }
    );
  } catch (e) {
    console.error('POST /api/music/ogp-groups', e);
    return NextResponse.json({ error: 'Failed to save OGP music group' }, { status: 500 });
  }
}
