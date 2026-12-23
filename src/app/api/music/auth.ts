import type { NextRequest } from 'next/server';
import {
  requireAuthForNews as requireAuthForNewsBase,
  requireAuthWithUser as requireAuthWithUserBase,
} from '../news/auth';
import { ensureMusicClubSchema } from '@/lib/music/musicClubScope';

export {
  getOrCreateNewsSystemUser,
  getSuperAdminUserIds,
  getSuperAdminCreatorIds,
  getOrCreateUserForSuperAdmin,
  getUserIdFromRequest,
} from '../news/auth';

/*
 * Every /api/music route authenticates through these two helpers, so they also make sure the
 * club-music columns exist (music_*.clubId) before any music query runs. Without it a freshly
 * generated Prisma client (which selects `clubId`) would fail on a database not yet `db push`ed.
 */

export async function requireAuthWithUser(request: NextRequest) {
  await ensureMusicClubSchema();
  return requireAuthWithUserBase(request);
}

export async function requireAuthForNews(request: NextRequest) {
  await ensureMusicClubSchema();
  return requireAuthForNewsBase(request);
}
