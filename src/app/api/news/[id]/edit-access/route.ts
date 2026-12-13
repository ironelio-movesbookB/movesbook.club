import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { getNewsEditAccess } from '@/lib/news/newsEditPolicy';

/** GET /api/news/[id]/edit-access — { access: 'full' | 'translations' | 'none' } for the logged-in account. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authHeader = request.headers.get('authorization');
  const decoded = authHeader?.startsWith('Bearer ') ? verifyToken(authHeader.slice(7)) : null;
  if (!decoded?.userId) {
    return NextResponse.json({ access: 'none' });
  }
  try {
    const { id } = await params;
    const news = await prisma.news.findUnique({
      where: { id },
      select: {
        userId: true,
        editableAdmin: true,
        editableOperators: true,
        editableUsers: true,
        editableTranslators: true,
      },
    });
    if (!news) return NextResponse.json({ error: 'News not found' }, { status: 404 });
    const access = await getNewsEditAccess(decoded.userId, { ...news, userId: news.userId ?? '' });
    return NextResponse.json({ access });
  } catch (error) {
    console.error('GET /api/news/[id]/edit-access', error);
    return NextResponse.json({ error: 'Failed to check edit access' }, { status: 500 });
  }
}
