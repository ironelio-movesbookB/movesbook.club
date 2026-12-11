import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthForNews } from '@/app/api/news/auth';

/** POST /api/events/ogp-groups/[id]/like — toggle like for current user. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthForNews(request);
  if (auth instanceof NextResponse) return auth;
  const { userId } = auth;
  const { id: groupId } = await params;

  try {
    const group = await prisma.eventOgpGroup.findUnique({
      where: { id: groupId },
      select: { id: true },
    });
    if (!group) {
      return NextResponse.json({ error: 'Group not found' }, { status: 404 });
    }

    const existing = await prisma.eventOgpGroupLike.findUnique({
      where: { groupId_userId: { groupId, userId } },
    });

    if (existing) {
      await prisma.eventOgpGroupLike.delete({ where: { id: existing.id } });
      const count = await prisma.eventOgpGroupLike.count({ where: { groupId } });
      return NextResponse.json({ count, liked: false });
    }

    await prisma.eventOgpGroupLike.create({ data: { groupId, userId } });
    const count = await prisma.eventOgpGroupLike.count({ where: { groupId } });
    return NextResponse.json({ count, liked: true });
  } catch (e) {
    console.error('POST /api/events/ogp-groups/[id]/like', e);
    return NextResponse.json({ error: 'Failed to update like' }, { status: 500 });
  }
}
