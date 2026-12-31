import { prisma } from '@/lib/prisma';
import { pickEventDetails, type EventDetails } from '@/constants/events.constants';

/** One row of the Global Events feed (single event or event group). */
export type GlobalEventsFeedItem = EventDetails & {
  kind: 'event' | 'event-group';
  id: string;
  title: string | null;
  /** Date the item was saved (used for "sort by date added"). */
  date: string;
  /** Type of event (topic). */
  topic: string;
  creatorUsername: string | null;
  image: string | null;
  url: string;
  /** Subtitle */
  description: string | null;
  customDescription: string | null;
  /** Event groups only. */
  memberCount?: number;
  posterUserId: string | null;
  creatorCountry: string | null;
  expiresAt: string | null;
  deletedAt: string | null;
  /** A user shared it ("Share on Movesbook"); false = put in Global by Movesbook. */
  sharedByUser: boolean;
};

/** Events + event groups marked for Global Events (inGlobalNews), newest first. */
export async function fetchGlobalEventsFeedItems(
  options: { includeDeleted?: boolean } = {},
): Promise<GlobalEventsFeedItem[]> {
  const notDeleted = options.includeDeleted ? {} : { deletedAt: null };

  const [events, groups] = await Promise.all([
    prisma.eventOgpArticle.findMany({
      where: { inGlobalNews: true, ...notDeleted },
      orderBy: { savedAt: 'desc' },
      include: {
        user: { select: { username: true, country: true } },
        _count: { select: { participants: true } },
      },
    }),
    prisma.eventOgpGroup.findMany({
      where: { inGlobalNews: true, ...notDeleted },
      orderBy: { savedAt: 'desc' },
      include: {
        user: { select: { username: true, country: true } },
        items: {
          orderBy: [{ sortOrder: 'asc' }, { addedAt: 'asc' }],
          take: 1,
          include: { eventOgpArticle: { include: { _count: { select: { participants: true } } } } },
        },
        _count: { select: { items: true } },
      },
    }),
  ]);

  const items: GlobalEventsFeedItem[] = [
    ...events.map((a) => ({
      kind: 'event' as const,
      id: a.id,
      title: a.title,
      date: a.savedAt.toISOString(),
      topic: a.topic,
      creatorUsername: a.user?.username ?? null,
      image: a.image,
      url: a.url,
      description: a.description,
      customDescription: a.customDescription,
      posterUserId: a.userId ?? null,
      creatorCountry: a.user?.country ?? null,
      expiresAt: a.expiresAt ? a.expiresAt.toISOString() : null,
      deletedAt: a.deletedAt ? a.deletedAt.toISOString() : null,
      sharedByUser: Boolean(a.globalSharedById),
      ...pickEventDetails(a as unknown as Record<string, unknown>),
    })),
    ...groups.map((g) => {
      const first = g.items[0]?.eventOgpArticle ?? null;
      return {
        kind: 'event-group' as const,
        id: g.id,
        title: g.name,
        date: g.savedAt.toISOString(),
        topic: g.topic,
        creatorUsername: g.user?.username ?? null,
        image: g.coverImage ?? first?.image ?? null,
        url: first?.url ?? '',
        description: first?.description ?? null,
        customDescription: g.customDescription ?? first?.customDescription ?? null,
        memberCount: g._count.items,
        posterUserId: g.userId ?? null,
        creatorCountry: g.user?.country ?? null,
        expiresAt: g.expiresAt ? g.expiresAt.toISOString() : null,
        deletedAt: g.deletedAt ? g.deletedAt.toISOString() : null,
        sharedByUser: Boolean(g.globalSharedById),
        ...pickEventDetails(first as unknown as Record<string, unknown> | null),
      };
    }),
  ];

  items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  return items;
}
