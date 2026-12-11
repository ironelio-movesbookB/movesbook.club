import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthForNews } from '@/app/api/news/auth';

export const dynamic = 'force-dynamic';

/** Avatars may be stored as large data URLs; skip those in the list payload. */
const MAX_AVATAR_LENGTH = 2048;

async function loadStatus(eventOgpArticleId: string, userId: string) {
  const [participants, likeCount, myLike] = await Promise.all([
    prisma.eventParticipant.findMany({
      where: { eventOgpArticleId },
      orderBy: { createdAt: 'asc' },
      select: {
        createdAt: true,
        user: { select: { id: true, username: true, name: true, country: true, image: true } },
      },
    }),
    prisma.eventOgpArticleLike.count({ where: { eventOgpArticleId } }),
    prisma.eventOgpArticleLike.findUnique({
      where: { eventOgpArticleId_userId: { eventOgpArticleId, userId } },
      select: { id: true },
    }),
  ]);
  return {
    participantCount: participants.length,
    goingByMe: participants.some((p) => p.user.id === userId),
    likeCount,
    likedByMe: Boolean(myLike),
    participants: participants.map((p) => ({
      userId: p.user.id,
      username: p.user.username,
      name: p.user.name,
      country: p.user.country,
      image: p.user.image && p.user.image.length <= MAX_AVATAR_LENGTH ? p.user.image : null,
      joinedAt: p.createdAt.toISOString(),
    })),
  };
}

/**
 * GET /api/events/ogp/[id]/participants
 * Participants ("I will be there") list + like status of the event for the current user.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthForNews(request);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;

  try {
    const event = await prisma.eventOgpArticle.findUnique({ where: { id }, select: { id: true } });
    if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    return NextResponse.json(await loadStatus(id, auth.userId));
  } catch (e) {
    console.error('GET /api/events/ogp/[id]/participants', e);
    return NextResponse.json({ error: 'Failed to load participants' }, { status: 500 });
  }
}

/**
 * POST /api/events/ogp/[id]/participants — toggle "I will be there" for the current user.
 * Joining is refused when the ticket purchase date has passed or the event is full.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthForNews(request);
  if (auth instanceof NextResponse) return auth;
  const { userId } = auth;
  const { id } = await params;

  try {
    const event = await prisma.eventOgpArticle.findUnique({
      where: { id },
      select: { id: true, deletedAt: true, maxParticipants: true, ticketExpiresAt: true },
    });
    if (!event || event.deletedAt) return NextResponse.json({ error: 'Event not found' }, { status: 404 });

    const existing = await prisma.eventParticipant.findUnique({
      where: { eventOgpArticleId_userId: { eventOgpArticleId: id, userId } },
      select: { id: true },
    });

    if (existing) {
      await prisma.eventParticipant.delete({ where: { id: existing.id } });
    } else {
      if (event.ticketExpiresAt) {
        // Tickets can be purchased until the end of that day (stored as noon UTC of the chosen day).
        const lastDay = new Date(event.ticketExpiresAt);
        lastDay.setUTCHours(23, 59, 59, 999);
        if (lastDay < new Date()) {
          return NextResponse.json({ error: 'Ticket purchase for this event is closed' }, { status: 409 });
        }
      }
      if (event.maxParticipants != null) {
        const count = await prisma.eventParticipant.count({ where: { eventOgpArticleId: id } });
        if (count >= event.maxParticipants) {
          return NextResponse.json({ error: 'This event is full' }, { status: 409 });
        }
      }
      await prisma.eventParticipant.create({ data: { eventOgpArticleId: id, userId } });
    }

    return NextResponse.json(await loadStatus(id, userId));
  } catch (e) {
    console.error('POST /api/events/ogp/[id]/participants', e);
    return NextResponse.json({ error: 'Failed to update participation' }, { status: 500 });
  }
}
