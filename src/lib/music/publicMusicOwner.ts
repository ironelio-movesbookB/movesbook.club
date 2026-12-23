import { prisma } from '@/lib/prisma';

export type PublicMusicOwner = {
  /** users_new id, or the super_admins id when the super admin has no linked user yet. */
  id: string;
  username: string | null;
  name: string | null;
  country: string | null;
  userType: string;
  /** Admin / super admin: the public link shows the full catalog (as in the admin panel). */
  isPrivileged: boolean;
  /** users_new row exists (used for sports / language visibility). */
  hasUserRow: boolean;
  languageCode: string;
};

/**
 * Resolves the owner of a public My Music link (`/music/[userKey]`).
 *
 * userKey is a username or id from `users_new`. The admin panel's Get Link uses the super admin's
 * own username / id (`super_admins`), which has no `users_new` row with that key (or only a linked
 * `sa-…` user), so fall back to the super admin and its linked user.
 */
export async function resolvePublicMusicOwner(userKey: string): Promise<PublicMusicOwner | null> {
  const userSelect = {
    id: true,
    username: true,
    name: true,
    country: true,
    userType: true,
    superAdminId: true,
    settings: { select: { language: true } },
  } as const;

  const toOwner = (u: {
    id: string;
    username: string | null;
    name: string | null;
    country: string | null;
    userType: string;
    superAdminId: string | null;
    settings: { language: string | null } | null;
  }): PublicMusicOwner => ({
    id: u.id,
    username: u.username,
    name: u.name,
    country: u.country,
    userType: u.userType,
    isPrivileged: u.userType === 'ADMIN' || Boolean(u.superAdminId),
    hasUserRow: true,
    languageCode: (u.settings?.language ?? 'en').slice(0, 2).toLowerCase() || 'en',
  });

  const user = await prisma.user.findFirst({
    where: { OR: [{ username: userKey }, { id: userKey }] },
    select: userSelect,
  });
  if (user) return toOwner(user);

  const superAdmin = await prisma.superAdmin.findFirst({
    where: { OR: [{ username: userKey }, { id: userKey }] },
    select: { id: true, username: true, name: true },
  });
  if (!superAdmin) return null;

  const linked = await prisma.user.findUnique({
    where: { superAdminId: superAdmin.id },
    select: userSelect,
  });
  if (linked) {
    return {
      ...toOwner(linked),
      // Show the super admin's own name on the public page, not the internal `sa-…` user.
      username: superAdmin.username,
      name: superAdmin.name?.trim() || linked.name || superAdmin.username,
      isPrivileged: true,
    };
  }

  return {
    id: superAdmin.id,
    username: superAdmin.username,
    name: superAdmin.name?.trim() || superAdmin.username,
    country: null,
    userType: 'ADMIN',
    isPrivileged: true,
    hasUserRow: false,
    languageCode: 'en',
  };
}
