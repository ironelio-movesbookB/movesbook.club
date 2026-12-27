import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';
import { requireAdmin } from '@/lib/adminAuth';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import { prisma } from '@/lib/prisma';

export type ClubAdminAuth = {
  userId: string;
  clubId: string;
  clubName: string;
};

export type ClubMemberOrAdminAuth = ClubAdminAuth & {
  isAdmin: boolean;
};

function resolveClubIdFromRequest(request: NextRequest, explicit?: string | null): string | null {
  if (explicit) return explicit;
  const fromQuery = request.nextUrl.searchParams.get('clubId');
  if (fromQuery) return fromQuery;
  const fromHeader = request.headers.get('x-club-id');
  if (fromHeader?.trim()) return fromHeader.trim();
  return null;
}

/**
 * Club workspace admin (same rules as other `/api/club/*` admin routes).
 * Super Admin / platform ADMIN may also act when `clubId` is provided (PCU tabs).
 */
export async function requireClubAdmin(
  request: NextRequest,
): Promise<ClubAdminAuth | { error: NextResponse }> {
  const auth = await getClubAuthContext(request);
  if (!('error' in auth)) {
    if (auth.ctx.workspaceKind && auth.ctx.workspaceKind !== 'club') {
      return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
    }
    return {
      userId: auth.ctx.userId,
      clubId: auth.ctx.club.id,
      clubName: auth.ctx.club.name,
    };
  }

  // PCU / Super Admin path
  const admin = await requireAdmin(request);
  if (!admin.ok) {
    return { error: auth.error };
  }
  const clubId = resolveClubIdFromRequest(request);
  if (!clubId) {
    return { error: NextResponse.json({ error: 'clubId is required' }, { status: 400 }) };
  }
  const club = await prisma.club.findUnique({
    where: { id: clubId },
    select: { id: true, name: true },
  });
  if (!club) {
    return { error: NextResponse.json({ error: 'Club not found' }, { status: 404 }) };
  }
  return {
    userId: admin.adminUserId,
    clubId: club.id,
    clubName: club.name,
  };
}

/**
 * Logged-in user who is the club admin or an active club member.
 * Pass `clubId` when it comes from the request body (query / `x-club-id` are resolved automatically).
 * Super Admin counts as admin when clubId is present.
 */
export async function requireClubMemberOrAdmin(
  request: NextRequest,
  clubId?: string | null,
): Promise<ClubMemberOrAdminAuth | { error: NextResponse }> {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  const decoded = verifyToken(token);
  if (!decoded?.userId) {
    // Try admin token
    const admin = await requireAdmin(request);
    if (!admin.ok) {
      return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
    }
    const resolvedClubId = resolveClubIdFromRequest(request, clubId);
    if (!resolvedClubId) {
      return { error: NextResponse.json({ error: 'clubId is required' }, { status: 400 }) };
    }
    const club = await prisma.club.findUnique({
      where: { id: resolvedClubId },
      select: { id: true, name: true },
    });
    if (!club) {
      return { error: NextResponse.json({ error: 'Club not found' }, { status: 404 }) };
    }
    return {
      userId: admin.adminUserId,
      clubId: club.id,
      clubName: club.name,
      isAdmin: true,
    };
  }
  const userId = String(decoded.userId);

  const resolvedClubId = resolveClubIdFromRequest(request, clubId);
  if (!resolvedClubId) {
    return { error: NextResponse.json({ error: 'clubId is required' }, { status: 400 }) };
  }

  const club = await prisma.club.findUnique({
    where: { id: resolvedClubId },
    select: { id: true, name: true, adminId: true },
  });
  if (!club) {
    return { error: NextResponse.json({ error: 'Club not found' }, { status: 404 }) };
  }

  const isAdmin = club.adminId === userId;
  if (isAdmin) {
    return { userId, clubId: club.id, clubName: club.name, isAdmin: true };
  }

  // Platform admin / SUPER_ADMIN userType
  const ut = String(decoded.userType || '').toUpperCase();
  if (ut === 'ADMIN' || ut === 'SUPER_ADMIN' || ut === 'SUPERADMIN') {
    return { userId, clubId: club.id, clubName: club.name, isAdmin: true };
  }

  const membership = await prisma.clubMember.findFirst({
    where: { clubId: club.id, memberId: userId },
    select: { id: true },
  });
  if (!membership) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }

  return { userId, clubId: club.id, clubName: club.name, isAdmin: false };
}

export async function requireLoggedInUser(
  request: NextRequest,
): Promise<{ userId: string } | { error: NextResponse }> {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  const decoded = verifyToken(token);
  if (!decoded?.userId) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  return { userId: String(decoded.userId) };
}

export function serviceErrorResponse(error: unknown, fallback: string): NextResponse {
  const message = error instanceof Error ? error.message : fallback;
  const clientErrors = ['not found', 'Invalid', 'expired', 'required'];
  const isClient = clientErrors.some((frag) =>
    message.toLowerCase().includes(frag.toLowerCase()),
  );
  if (!isClient) console.error(fallback, error);
  return NextResponse.json({ error: message }, { status: isClient ? 400 : 500 });
}
