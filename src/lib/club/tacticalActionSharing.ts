import { createHmac, timingSafeEqual } from 'node:crypto';
import type { TacticalAction } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ClubCoachError, getClubCoach } from '@/lib/club/clubCoachService';
import { getBannerUrlFromEntityDescription, getLogoUrlFromEntityDescription } from '@/lib/entity/entityLogo';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import { ensureTacticalActionSchema } from './tacticalActionSchema';

function signTacticalAction(id: string) {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret === 'movesbook-nextjs-jwt-secret-key-2024'
    || secret === 'your-super-secret-jwt-key-change-in-production') return null;
  return createHmac('sha256', secret).update(`movesbook:tactical-action-share:${id}`).digest('base64url');
}

export function tacticalActionSharePath(id: string) {
  const signature = signTacticalAction(id);
  return signature ? `/shared/tactical-actions/${id}/${signature}` : null;
}

export async function getSharedTacticalBranding(action: Pick<TacticalAction, 'workspaceKind' | 'workspaceId' | 'coachId'>) {
  const select = { name: true, description: true } as const;
  const { workspaceKind: kind, workspaceId: id } = action;
  if (kind !== 'club' && kind !== 'team') return null;

  const entity = kind === 'team'
    ? await prisma.team.findUnique({ where: { id }, select })
    : await prisma.club.findUnique({ where: { id }, select });
  if (!entity) return null;

  const coach = await getClubCoach({ kind, id, name: entity.name }, action.coachId).catch((error: unknown) => {
    if (error instanceof ClubCoachError && error.status === 404) return null;
    throw error;
  });

  return {
    name: entity.name,
    logoUrl: getLogoUrlFromEntityDescription(entity.description),
    bannerUrl: getBannerUrlFromEntityDescription(entity.description),
    coachPhotoUrl: resolvePublicImageUrl(coach?.image),
  };
}

export async function findSharedTacticalAction(id: string, token: string) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) || !/^[\w-]{43}$/.test(token)) return null;
  const signature = signTacticalAction(id);
  if (!signature || !timingSafeEqual(Buffer.from(signature), Buffer.from(token))) return null;
  await ensureTacticalActionSchema();
  return prisma.tacticalAction.findUnique({ where: { id } });
}
