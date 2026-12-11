import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireTableSuperAdmin } from '@/lib/globalNewsAuth';

/** PATCH — toggle an event group in the Global Events feed (super admin only). Body: { inGlobalNews: boolean } */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireTableSuperAdmin(request);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;

  try {
    const body = await request.json().catch(() => ({}));
    if (typeof body.inGlobalNews !== 'boolean') {
      return NextResponse.json({ error: 'inGlobalNews (boolean) is required' }, { status: 400 });
    }

    const existing = await prisma.eventOgpGroup.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      return NextResponse.json({ error: 'Event group not found' }, { status: 404 });
    }

    const updated = await prisma.eventOgpGroup.update({
      where: { id },
      data: { inGlobalNews: body.inGlobalNews },
      select: { id: true, inGlobalNews: true },
    });
    return NextResponse.json(updated);
  } catch (e) {
    console.error('PATCH /api/admin/global-events/event-group/[id]', e);
    return NextResponse.json({ error: 'Failed to update global events flag' }, { status: 500 });
  }
}
