import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const q = (new URL(request.url).searchParams.get('q') || '').trim();
  if (q.length < 2) return NextResponse.json({ users: [] });

  const users = await prisma.user.findMany({
    where: {
      OR: [
        { username: { contains: q } },
        { name: { contains: q } },
        { email: { contains: q } },
        { firstName: { contains: q } },
        { surname: { contains: q } },
      ],
    },
    select: {
      id: true,
      username: true,
      name: true,
      userType: true,
      country: true,
      image: true,
      profileBanner: true,
    },
    take: 20,
    orderBy: { name: 'asc' },
  });

  return NextResponse.json({ users });
}
