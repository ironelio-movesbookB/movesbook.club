import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';
import { getCreatorContext } from '@/lib/news/writerPolicy';

/**
 * GET /api/news/writer-policy — the default writer (own username) and the Club Admin(s) the
 * creator may also use as writer. Editable Options are read from the form on the page.
 */
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  const decoded = authHeader?.startsWith('Bearer ') ? verifyToken(authHeader.slice(7)) : null;
  if (!decoded?.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const creator = await getCreatorContext(decoded.userId);
    if (!creator) return NextResponse.json({ error: 'User not found' }, { status: 401 });
    return NextResponse.json({
      ownUsername: creator.ownUsername,
      clubAdminUsernames: creator.clubAdmins.map((a) => a.username),
    });
  } catch (error) {
    console.error('GET /api/news/writer-policy', error);
    return NextResponse.json({ error: 'Failed to load writer policy' }, { status: 500 });
  }
}
