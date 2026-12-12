import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { prisma } from '@/lib/prisma';
import {
  getBannerUrlFromEntityDescription,
  getLogoUrlFromEntityDescription,
} from '@/lib/entity/entityLogo';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';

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
      ownedClubs: {
        take: 1,
        orderBy: { createdAt: 'desc' },
        select: { id: true, name: true, description: true },
      },
      ownedTeams: {
        take: 1,
        orderBy: { createdAt: 'desc' },
        select: { id: true, name: true, description: true },
      },
    },
    take: 20,
    orderBy: { name: 'asc' },
  });

  const mapped = users.map((u) => {
    const club = u.ownedClubs[0];
    const team = u.ownedTeams[0];
    const entity = club || team || null;
    const entityLogo = entity ? getLogoUrlFromEntityDescription(entity.description) : null;
    const entityBanner = entity ? getBannerUrlFromEntityDescription(entity.description) : null;
    const userType = String(u.userType || '').toUpperCase();
    const preferEntity =
      Boolean(entity) &&
      (userType.includes('CLUB') || userType.includes('TEAM') || Boolean(club) || Boolean(team));

    return {
      id: u.id,
      username: u.username,
      name: u.name,
      userType: u.userType,
      country: u.country,
      image: resolvePublicImageUrl(u.image) || u.image,
      profileBanner: resolvePublicImageUrl(u.profileBanner) || u.profileBanner,
      /** Club/team logo from my-club/edit (entity description). */
      entityLogo: resolvePublicImageUrl(entityLogo) || entityLogo,
      /** Club/team mainpage banner from my-club/edit. */
      entityBanner: resolvePublicImageUrl(entityBanner) || entityBanner,
      entityName: entity?.name || null,
      entityKind: club ? 'club' : team ? 'team' : null,
      preferEntityMedia: preferEntity,
    };
  });

  return NextResponse.json({ users: mapped });
}
