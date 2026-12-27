import { getUserVersionSettings, saveUserVersionSettings } from '@/lib/admin/versionSettingsStore';
import { isMemberDatabaseUnlimited } from '@/lib/admin/subscriptionManageableUsers';
import { getCreatableCompaniesQuota } from '@/lib/club/creatableCompaniesQuota';
import { getSharingLimits } from '@/lib/sharing/sharingService';

/** Usage floors shown in red next to editable PCU limits. */
export type PcuLimitUsage = {
  creatableCompanies: number;
  coaches: number;
  teams: number;
  clubs: number;
  groups: number;
};

export async function getPcuLimitUsage(
  userId: string,
  userType: string,
): Promise<PcuLimitUsage> {
  const [quota, sharing] = await Promise.all([
    getCreatableCompaniesQuota(userId, userType),
    getSharingLimits(userId, userType),
  ]);
  return {
    creatableCompanies: quota?.created ?? 0,
    coaches: sharing.coach?.used ?? 0,
    teams: sharing.team?.used ?? 0,
    clubs: sharing.club?.used ?? 0,
    groups: sharing.group?.used ?? 0,
  };
}

/**
 * Resolve the cumulative member-slot grant from PCU.
 * Prefer `memberSlotsGranted`; fall back to 1st-subscription value for legacy copies
 * (treated as already granted once).
 */
export async function getPcuMemberSlotsGranted(userId: string): Promise<{
  granted: number;
  first: number;
  renewal: number;
  unlimited: boolean;
} | null> {
  const pcu = await getUserVersionSettings(userId);
  if (!pcu) return null;
  const s = pcu.data.settings;
  const first = Number(s.usersAvailableFirstSubscription);
  const renewal = Number(s.usersAvailableRenewal);
  const firstSafe = Number.isFinite(first) ? first : 0;
  const renewalSafe = Number.isFinite(renewal) ? renewal : 0;
  const rawGranted = s.memberSlotsGranted;
  const granted =
    typeof rawGranted === 'number' && Number.isFinite(rawGranted)
      ? rawGranted
      : firstSafe;
  return {
    granted,
    first: firstSafe,
    renewal: renewalSafe,
    unlimited: isMemberDatabaseUnlimited(granted),
  };
}

/**
 * On subscription renewal — add the renewal allotment to Total available slots.
 * No-op when unlimited or when renewal allotment is not a positive finite number.
 */
export async function addRenewalMemberSlotsToUser(
  userId: string,
  updatedBy: string | null = null,
): Promise<{ granted: number } | { error: string; status: number }> {
  const pcu = await getUserVersionSettings(userId);
  if (!pcu) return { error: 'No version settings for this user', status: 404 };
  const current = await getPcuMemberSlotsGranted(userId);
  if (!current) return { error: 'No version settings for this user', status: 404 };
  if (current.unlimited || current.granted === -1) {
    return { granted: current.granted };
  }
  const add = current.renewal;
  if (!Number.isFinite(add) || add === -1) {
    if (add === -1) {
      const saved = await saveUserVersionSettings(
        userId,
        {
          ...pcu.data,
          settings: { ...pcu.data.settings, memberSlotsGranted: -1 },
        },
        updatedBy,
      );
      if (!saved) return { error: 'Could not save member slots', status: 500 };
      return { granted: -1 };
    }
    return { granted: current.granted };
  }
  const nextGranted = current.granted + Math.max(0, Math.round(add));
  const saved = await saveUserVersionSettings(
    userId,
    {
      ...pcu.data,
      settings: { ...pcu.data.settings, memberSlotsGranted: nextGranted },
    },
    updatedBy,
  );
  if (!saved) return { error: 'Could not save member slots', status: 500 };
  return { granted: nextGranted };
}

/** Staff “Add manually” — adds N to Total available slots (PCU cumulative grant). */
export async function addManualMemberSlotsToUser(
  userId: string,
  slots: number,
  updatedBy: string | null,
): Promise<{ granted: number } | { error: string; status: number }> {
  const n = Math.round(Number(slots));
  if (!Number.isFinite(n) || n < 1) {
    return { error: 'Enter a positive number of slots to add.', status: 400 };
  }
  if (n > 100_000) {
    return { error: 'Slot quantity is too large.', status: 400 };
  }
  const pcu = await getUserVersionSettings(userId);
  if (!pcu) return { error: 'No version settings for this user', status: 404 };
  const current = await getPcuMemberSlotsGranted(userId);
  const nextGranted = (current?.granted ?? 0) + n;
  const saved = await saveUserVersionSettings(
    userId,
    {
      ...pcu.data,
      settings: {
        ...pcu.data.settings,
        memberSlotsGranted: nextGranted,
      },
    },
    updatedBy,
  );
  if (!saved) return { error: 'Could not save member slots', status: 500 };
  return { granted: nextGranted };
}

function clampLimit(value: number, used: number): number {
  if (value === -1) return -1;
  if (!Number.isFinite(value)) return used;
  return Math.max(used, Math.round(value));
}

/** Clamp editable red fields so new values cannot be &lt; already-created/used. */
export async function clampPcuEditableLimits(
  userId: string,
  userType: string,
  data: import('@/types/adminSubscriptionSettings').SubscriptionEditData,
): Promise<import('@/types/adminSubscriptionSettings').SubscriptionEditData> {
  const usage = await getPcuLimitUsage(userId, userType);
  const s = data.settings;
  const coachSharing = s.coachSharing ?? { limit: 1, sharingEnabled: true };
  return {
    ...data,
    settings: {
      ...s,
      creatableCompanies: clampLimit(Number(s.creatableCompanies), usage.creatableCompanies),
      coachSharing: {
        ...coachSharing,
        limit: clampLimit(Number(coachSharing.limit), usage.coaches),
      },
      teams: {
        ...s.teams,
        limit: clampLimit(Number(s.teams.limit), usage.teams),
      },
      clubs: {
        ...s.clubs,
        limit: clampLimit(Number(s.clubs.limit), usage.clubs),
      },
      groups: {
        ...s.groups,
        limit: clampLimit(Number(s.groups.limit), usage.groups),
      },
    },
  };
}
