import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { pickEventDetails, type EventDetails } from '@/constants/events.constants';
import {
  isEventForViewerCountry,
  isEventVisibleTo,
  isViewerSport,
  type EventViewer,
} from '@/lib/events/eventViewer';
import { parseClubDescriptionMeta } from '@/lib/club/clubSidebarLabel';
import { findPublicOrg, publicOrgCard } from '@/lib/club/publicOrg';
import { resolveEntityLogoUrl } from '@/lib/entity/entityLogo';
import type { EventOrgCard, EventOrgKind } from '@/lib/events/eventOrg';

/** External event as listed to the users (right sidebar and /external-events page). */
export type ExternalEvent = EventDetails & {
  id: string;
  title: string | null;
  description: string | null;
  customDescription: string | null;
  image: string | null;
  url: string;
  topic: string;
  creatorUsername: string | null;
  savedAt: string;
  /** The event sport is one of the viewer's main sports. */
  isMySport: boolean;
};

/** Events put in Global, alone or through a group of events (neither deleted nor expired). */
export function globalEventsWhere(): Prisma.EventOgpArticleWhereInput {
  return {
    deletedAt: null,
    OR: [
      { inGlobalNews: true },
      {
        groupItems: {
          some: {
            group: {
              inGlobalNews: true,
              deletedAt: null,
              OR: [{ expiresAt: null }, { expiresAt: { gte: new Date() } }],
            },
          },
        },
      },
    ],
  };
}

/** Next events first (soonest on top), then undated ones, then past ones (latest on top). */
function sortNextFirst(events: ExternalEvent[]): ExternalEvent[] {
  const today = new Date().toISOString().slice(0, 10);
  const rank = (e: ExternalEvent) => (!e.eventDate ? 1 : e.eventDate.slice(0, 10) >= today ? 0 : 2);
  return [...events].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    const byDate = (a.eventDate ?? a.savedAt).localeCompare(b.eventDate ?? b.savedAt);
    return rank(a) === 0 ? byDate : -byDate;
  });
}

/** Events matching `where` that this viewer may see. Expired and deleted events are never listed. */
export async function listExternalEvents(
  where: Prisma.EventOgpArticleWhereInput,
  viewer: EventViewer,
  options: { onlyViewerCountry: boolean },
): Promise<ExternalEvent[]> {
  const rows = await prisma.eventOgpArticle.findMany({
    where: { AND: [{ deletedAt: null }, where] },
    include: { user: { select: { username: true } }, _count: { select: { participants: true } } },
  });
  return sortNextFirst(
    rows
      .filter(
        (a) =>
          isEventVisibleTo(a, viewer) &&
          (!options.onlyViewerCountry || isEventForViewerCountry(a, viewer)),
      )
      .map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description,
        customDescription: a.customDescription,
        image: a.image,
        url: a.url,
        topic: a.topic,
        creatorUsername: a.user?.username ?? null,
        savedAt: a.savedAt.toISOString(),
        ...pickEventDetails(a as unknown as Record<string, unknown>),
        isMySport: isViewerSport(a.eventSport, viewer),
      })),
  );
}

/** The club / team / coach whose events are listed, and the account that posts them. */
export async function findEventOrg(
  kind: EventOrgKind,
  id: string,
): Promise<{ ownerId: string; card: EventOrgCard } | null> {
  if (kind === 'coach') {
    const coach = await prisma.user.findFirst({
      where: { id, userType: 'COACH' },
      select: { id: true, name: true, username: true, image: true },
    });
    return coach
      ? { ownerId: coach.id, card: { name: coach.name || coach.username, logoUrl: coach.image } }
      : null;
  }
  if (kind === 'coaching-group') {
    const group = await prisma.coachingGroup.findUnique({
      where: { id },
      select: { coachId: true, name: true, description: true },
    });
    if (!group) return null;
    const logoUrl = resolveEntityLogoUrl(parseClubDescriptionMeta(group.description).logoUrl);
    return { ownerId: group.coachId, card: { name: group.name, logoUrl } };
  }
  const org = await findPublicOrg(id);
  if (!org || org.kind !== kind) return null;
  const { name, logoUrl } = publicOrgCard(org);
  return { ownerId: org.ownerId, card: { name, logoUrl } };
}
