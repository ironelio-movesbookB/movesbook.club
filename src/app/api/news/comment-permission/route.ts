import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';
import { getNewsCommentPermission } from '@/lib/news/commentPermission';

export const dynamic = 'force-dynamic';

/**
 * GET — may the logged-in user post news comments? (PCU switch AND every club/team
 * member-profile switch.) Used by the comment box to hide itself for blocked users;
 * the comment POST routes enforce the same rule.
 */
export async function GET(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const decoded = verifyToken(token);
  if (!decoded?.userId) {
    return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
  }

  try {
    const permission = await getNewsCommentPermission(decoded.userId);
    return NextResponse.json(permission);
  } catch (error) {
    console.error('GET news comment permission:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
