import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { restoreSoftDeletedOgp, type SoftDeletedOgpDelegate } from '@/lib/ogpRestore';
import { ensureMusicClubSchema } from '@/lib/music/musicClubScope';

/** POST — Super Admin restores an item its creator deleted (soft delete). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await ensureMusicClubSchema();
  return restoreSoftDeletedOgp(
    request,
    id,
    prisma.musicOgpGroup as unknown as SoftDeletedOgpDelegate,
    'POST /api/music/ogp-groups/[id]/restore',
  );
}
