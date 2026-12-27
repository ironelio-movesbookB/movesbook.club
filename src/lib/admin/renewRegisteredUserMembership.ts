import {
  inferMembershipEndDateYmd,
  parseClubSubscriptionEndDate,
  parseClubSubscriptionStartDate,
} from '@/lib/admin/clubSubscriptionStatus';
import {
  applyMembershipRenewalToAdminSettings,
  appendMembershipPeriodToHistory,
  computeRenewalEndDate,
  computeRenewalStartDate,
  isNotYetActiveMembershipPeriod,
  shouldSyncPcuAccessOnRenewal,
  type MembershipRenewalInput,
} from '@/lib/admin/networkSubscriptionHistory';
import { mergeClubSubscriptionDates } from '@/lib/club/clubProfilePayload';
import {
  mergePcuAccessIntoAdminSettings,
  readPcuAccessSettings,
} from '@/lib/admin/userPcuAccessSettings';
import {
  pickPrimaryMembershipEntityId,
  type MembershipEntityKind,
} from '@/lib/admin/membershipEntity';
import { addRenewalMemberSlotsToUser } from '@/lib/admin/pcuMemberSlots';

export type { MembershipEntityKind };

export type MembershipRenewalTarget = {
  userId: string;
  entityId: string;
  entityKind: MembershipEntityKind;
  dateStart: string;
  dateEnd: string | null;
  version?: string;
  companyName?: string;
  username?: string;
};

type DescribedEntity = {
  id: string;
  name: string;
  description: string | null;
  createdAt: Date;
};

export type RenewalUserRecord = {
  id: string;
  username: string;
  createdAt: Date;
  ownedClubs: DescribedEntity[];
  ownedTeams: DescribedEntity[];
  ownedGroups: DescribedEntity[];
  ownedCoachingGroups: DescribedEntity[];
};

function subscriptionWindowFromEntity(entity: DescribedEntity): {
  dateStart: string;
  dateEnd: string | null;
} {
  const dateStart =
    parseClubSubscriptionStartDate(entity.description, entity.createdAt) ||
    entity.createdAt.toISOString().slice(0, 10);
  const parsedEnd = parseClubSubscriptionEndDate(entity.description, entity.createdAt);
  const dateEnd =
    inferMembershipEndDateYmd(
      dateStart,
      parsedEnd?.toISOString().slice(0, 10) ?? null,
    ) ?? null;
  return { dateStart, dateEnd };
}

function subscriptionWindowFromAccount(
  user: RenewalUserRecord,
  adminSettingsRaw: string | null | undefined,
): { dateStart: string; dateEnd: string | null } {
  const defaultStart = user.createdAt.toISOString().slice(0, 10);
  const defaultEnd = inferMembershipEndDateYmd(defaultStart, null) ?? '';
  const pcu = readPcuAccessSettings(adminSettingsRaw, {
    accessStartIso: defaultStart,
    accessEndIso: defaultEnd,
  });
  const dateStart = pcu.accessStartIso.trim().slice(0, 10) || defaultStart;
  const dateEnd =
    inferMembershipEndDateYmd(dateStart, pcu.accessEndIso.trim().slice(0, 10) || null) ?? null;
  return { dateStart, dateEnd };
}

export type RenewMembershipResult = {
  userId: string;
  entityId: string;
  entityKind: MembershipEntityKind;
  dateStart: string;
  dateEnd: string;
  adminSettings: string;
};

export async function renewMembershipForTarget(
  user: RenewalUserRecord,
  target: MembershipRenewalTarget,
  adminSettingsRaw: string,
  updateEntityDescription: (
    kind: MembershipEntityKind,
    entityId: string,
    description: string,
  ) => Promise<void>,
  options?: {
    /** When true (default), add PCU renewal allotment to Total available slots. */
    grantRenewalMemberSlots?: boolean;
    updatedBy?: string | null;
  },
): Promise<RenewMembershipResult> {
  let previousStart: string;
  let previousEnd: string | null;
  let previousMeta: Pick<
    MembershipRenewalInput,
    'version' | 'entityId' | 'companyName' | 'username'
  >;

  if (target.entityKind === 'account' || target.entityId === user.id) {
    const accountWindow = subscriptionWindowFromAccount(user, adminSettingsRaw);
    previousStart = accountWindow.dateStart;
    previousEnd = accountWindow.dateEnd;
    previousMeta = {
      entityId: null,
      companyName: target.companyName,
      username: target.username || user.username,
      version: target.version,
    };
  } else {
    const entity =
      target.entityKind === 'club'
        ? user.ownedClubs.find((c) => c.id === target.entityId)
        : target.entityKind === 'team'
          ? user.ownedTeams.find((t) => t.id === target.entityId)
          : target.entityKind === 'group'
            ? user.ownedGroups.find((g) => g.id === target.entityId)
            : user.ownedCoachingGroups.find((g) => g.id === target.entityId);

    if (!entity) {
      throw new Error(
        `${target.entityKind} ${target.entityId} not owned by user ${target.userId}`,
      );
    }

    const window = subscriptionWindowFromEntity(entity);
    previousStart = window.dateStart;
    previousEnd = window.dateEnd;
    previousMeta = {
      entityId: entity.id,
      companyName: target.companyName ?? entity.name?.trim(),
      username: target.username,
      version: target.version,
    };
  }

  const previous: MembershipRenewalInput = {
    dateStart: previousStart,
    dateEnd: previousEnd,
    ...previousMeta,
  };

  const nextStart = computeRenewalStartDate(previousEnd);
  const nextEnd = computeRenewalEndDate(nextStart);
  const nextIsNotYetActive = isNotYetActiveMembershipPeriod({
    dateStart: nextStart,
    dateEnd: nextEnd,
  });

  let nextAdminSettings = applyMembershipRenewalToAdminSettings(
    adminSettingsRaw,
    previous,
    nextStart,
    nextEnd,
  );

  if (nextIsNotYetActive && (target.entityKind === 'account' || target.entityId === user.id)) {
    nextAdminSettings = appendMembershipPeriodToHistory(nextAdminSettings, {
      id: `pending-${Date.now()}`,
      dateStart: nextStart,
      dateEnd: nextEnd,
      version: previous.version,
      entityId: previousMeta.entityId ?? null,
      companyName: previousMeta.companyName,
      username: previousMeta.username,
    });
  }

  const pcuDefaults = {
    accessStartIso: previousStart,
    accessEndIso: previousEnd ?? '',
  };
  const pcuAccess = readPcuAccessSettings(nextAdminSettings, pcuDefaults);
  const primaryEntityId = pickPrimaryMembershipEntityId(user);

  if (
    !nextIsNotYetActive &&
    shouldSyncPcuAccessOnRenewal(
      target.entityKind === 'account' ? null : target.entityId,
      primaryEntityId,
      previous,
      pcuAccess,
    )
  ) {
    nextAdminSettings = mergePcuAccessIntoAdminSettings(nextAdminSettings, {
      accessStartIso: nextStart,
      accessEndIso: nextEnd,
    });
  }

  if (target.entityKind !== 'account' && target.entityId !== user.id) {
    const entity =
      target.entityKind === 'club'
        ? user.ownedClubs.find((c) => c.id === target.entityId)
        : target.entityKind === 'team'
          ? user.ownedTeams.find((t) => t.id === target.entityId)
          : target.entityKind === 'group'
            ? user.ownedGroups.find((g) => g.id === target.entityId)
            : user.ownedCoachingGroups.find((g) => g.id === target.entityId);

    if (entity) {
      const nextDescription = mergeClubSubscriptionDates(
        entity.description,
        nextStart,
        nextEnd,
        { bumpRenewalCount: true },
      );
      await updateEntityDescription(target.entityKind, entity.id, nextDescription);
      entity.description = nextDescription;
    }
  }

  // Add renewal allotment to Archive Total available slots (once per caller decision).
  if (options?.grantRenewalMemberSlots !== false) {
    await addRenewalMemberSlotsToUser(user.id, options?.updatedBy ?? null);
  }

  return {
    userId: user.id,
    entityId: target.entityId,
    entityKind: target.entityKind,
    dateStart: nextStart,
    dateEnd: nextEnd,
    adminSettings: nextAdminSettings,
  };
}
