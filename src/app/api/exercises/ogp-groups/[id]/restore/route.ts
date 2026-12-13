import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { restoreSoftDeletedOgp, type SoftDeletedOgpDelegate } from '@/lib/ogpRestore';

/** POST — Super Admin restores an item its creator deleted (soft delete). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return restoreSoftDeletedOgp(
    request,
    id,
    prisma.exerciseOgpGroup as unknown as SoftDeletedOgpDelegate,
    'POST /api/exercises/ogp-groups/[id]/restore',
  );
}
