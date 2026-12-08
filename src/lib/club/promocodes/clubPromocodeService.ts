import { prisma } from '@/lib/prisma';
import { randomBytes } from 'crypto';

export type ClubCreditDisplay = {
  registration: { earned: number; assigned: boolean };
  membership: { earned: number; assigned: boolean };
  subscription: { earned: number; assigned: boolean };
  assignedTotal: number;
  /** e.g. "60+20+50\\80" */
  format: string;
};

function genCode(len = 9): string {
  return randomBytes(8).toString('base64url').replace(/[^a-z0-9]/gi, '').slice(0, len).toLowerCase();
}

export async function getOrCreateClubCreditSettings(clubId: string) {
  // Dev HMR can keep a PrismaClient generated before ClubCreditSettings existed.
  const credits = (prisma as { clubCreditSettings?: typeof prisma.clubCreditSettings })
    .clubCreditSettings;
  if (!credits?.findUnique || !credits?.create) {
    throw new Error(
      'Prisma client is missing clubCreditSettings. Run `npx prisma generate` and restart `npm run dev`.',
    );
  }
  const existing = await credits.findUnique({ where: { clubId } });
  if (existing) return existing;
  return credits.create({
    data: { clubId, subscriptionTiersJson: '[]' },
  });
}

export async function updateClubCreditSettings(
  clubId: string,
  patch: Partial<{
    creditMode: string;
    percentEveryCredits: number;
    percentDiscountValue: number;
    moneyPerCredit: number;
    creditSenderOnRegister: number;
    creditReceiverOnRegister: number;
    creditSenderOnFriendOfFriend: number;
    creditMembership: number;
    creditSubscription: number;
    subscriptionTiersJson: string;
    useForMembership: boolean;
    useForSubscriptions: boolean;
    useForServices: boolean;
    useForProducts: boolean;
    useForSpecialAccounts: boolean;
  }>,
) {
  await getOrCreateClubCreditSettings(clubId);
  return prisma.clubCreditSettings.update({ where: { clubId }, data: patch });
}

/** Pick subscription earn credits from day tiers when configured; else flat creditSubscription. */
export function resolveSubscriptionEarnCredits(
  settings: { creditSubscription: number; subscriptionTiersJson: string },
  subscriptionDays?: number | null,
): number {
  const fallback = Number(settings.creditSubscription) || 0;
  if (!(subscriptionDays != null && subscriptionDays > 0)) return fallback;
  try {
    const tiers = JSON.parse(settings.subscriptionTiersJson || '[]') as Array<{
      days?: unknown;
      credits?: unknown;
    }>;
    if (!Array.isArray(tiers) || tiers.length === 0) return fallback;
    const normalized = tiers
      .map((t) => ({ days: Number(t.days), credits: Number(t.credits) }))
      .filter((t) => Number.isFinite(t.days) && t.days > 0 && Number.isFinite(t.credits) && t.credits >= 0)
      .sort((a, b) => a.days - b.days);
    if (normalized.length === 0) return fallback;
    // Highest tier whose days <= subscriptionDays; if none, use the smallest tier.
    let chosen = normalized[0]!;
    for (const tier of normalized) {
      if (tier.days <= subscriptionDays) chosen = tier;
    }
    return chosen.credits;
  } catch {
    return fallback;
  }
}

export function formatCreditDisplay(ledger: {
  registrationEarned: number;
  membershipEarned: number;
  subscriptionEarned: number;
  registrationAssigned: number;
  membershipAssigned: number;
  subscriptionAssigned: number;
}): ClubCreditDisplay {
  const r = ledger.registrationEarned;
  const m = ledger.membershipEarned;
  const s = ledger.subscriptionEarned;
  const assigned =
    ledger.registrationAssigned + ledger.membershipAssigned + ledger.subscriptionAssigned;
  return {
    registration: { earned: r, assigned: ledger.registrationAssigned > 0 },
    membership: { earned: m, assigned: ledger.membershipAssigned > 0 },
    subscription: { earned: s, assigned: ledger.subscriptionAssigned > 0 },
    assignedTotal: assigned,
    format: `${r}+${m}+${s}\\${assigned}`,
  };
}

export async function listClubPromocodes(
  clubId: string,
  opts?: { enabledOnly?: boolean; createdByUserId?: string | null },
) {
  const where: Record<string, unknown> = { clubId };
  if (opts?.enabledOnly) where.enabled = true;
  if (opts?.createdByUserId) where.createdByUserId = opts.createdByUserId;
  const rows = await prisma.clubPromocodeSetting.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { applies: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    usableBy: row.usableBy,
    usageLimit: row.usageLimit,
    validFrom: row.validFrom.toISOString(),
    validTo: row.validTo.toISOString(),
    subscriptionIds: row.subscriptionIds,
    expeditionName: row.expeditionName,
    enabled: row.enabled,
    usedCount: row.usedCount,
    inviteCount: row._count.applies,
    createdAt: row.createdAt.toISOString(),
    createdByUserId: row.createdByUserId,
  }));
}

function resolveUsageLimit(usableBy: string, usageLimit: number | null | undefined): number | null {
  const usable = String(usableBy || 'once').toLowerCase();
  if (usable === 'once') return 1;
  if (usable === 'limited') {
    return usageLimit && usageLimit > 0 ? usageLimit : 10;
  }
  return null; // always
}

function assertInviteCapacity(promo: {
  usableBy: string;
  usageLimit: number | null;
  usedCount: number;
}) {
  const limit = resolveUsageLimit(promo.usableBy, promo.usageLimit);
  if (limit != null && promo.usedCount >= limit) {
    throw new Error(
      limit === 1
        ? 'This promocode can only be used once'
        : 'This promocode has reached its invite limit',
    );
  }
}

/** Ensure a club member has a personal (univocal) promocode to share. */
export async function ensureMemberClubPromocode(clubId: string, userId: string) {
  const existing = await prisma.clubPromocodeSetting.findFirst({
    where: { clubId, createdByUserId: userId, enabled: true },
    orderBy: { createdAt: 'desc' },
  });
  if (existing) return existing;
  const validTo = new Date();
  validTo.setFullYear(validTo.getFullYear() + 1);
  return createClubPromocode(clubId, {
    validTo,
    usableBy: 'always',
    expeditionName: 'member',
    createdByUserId: userId,
  });
}

export async function createClubPromocode(
  clubId: string,
  input: {
    code?: string;
    validTo: string | Date;
    validFrom?: string | Date;
    usableBy?: string;
    usageLimit?: number | null;
    subscriptionIds?: string;
    expeditionName?: string | null;
    createdByUserId?: string | null;
  },
) {
  let code = (input.code || '').trim().toLowerCase() || genCode();
  for (let i = 0; i < 5; i++) {
    const clash = await prisma.clubPromocodeSetting.findUnique({
      where: { clubId_code: { clubId, code } },
    });
    if (!clash) break;
    code = genCode();
  }
  const usableBy = input.usableBy || 'once';
  const usageLimit =
    String(usableBy).toLowerCase() === 'limited'
      ? input.usageLimit && input.usageLimit > 0
        ? input.usageLimit
        : 10
      : null;
  return prisma.clubPromocodeSetting.create({
    data: {
      clubId,
      code,
      usableBy,
      ...(usageLimit != null ? { usageLimit } : {}),
      validFrom: input.validFrom ? new Date(input.validFrom) : new Date(),
      validTo: new Date(input.validTo),
      subscriptionIds: input.subscriptionIds || '',
      expeditionName: input.expeditionName || null,
      createdByUserId: input.createdByUserId || null,
    },
  });
}

export async function updateClubPromocode(
  clubId: string,
  id: string,
  patch: Partial<{
    enabled: boolean;
    validTo: string | Date;
    usableBy: string;
    usageLimit: number | null;
    subscriptionIds: string;
    expeditionName: string | null;
  }>,
) {
  const row = await prisma.clubPromocodeSetting.findFirst({ where: { id, clubId } });
  if (!row) throw new Error('Promocode not found');
  const nextUsable = patch.usableBy ?? row.usableBy;
  let nextLimit = patch.usageLimit !== undefined ? patch.usageLimit : row.usageLimit;
  if (String(nextUsable).toLowerCase() === 'limited') {
    if (nextLimit == null || nextLimit <= 0) nextLimit = 10;
  } else if (patch.usableBy) {
    nextLimit = null;
  }
  return prisma.clubPromocodeSetting.update({
    where: { id },
    data: {
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.validTo ? { validTo: new Date(patch.validTo) } : {}),
      ...(patch.usableBy ? { usableBy: patch.usableBy } : {}),
      ...(patch.usableBy || patch.usageLimit !== undefined ? { usageLimit: nextLimit } : {}),
      ...(patch.subscriptionIds !== undefined ? { subscriptionIds: patch.subscriptionIds } : {}),
      ...(patch.expeditionName !== undefined ? { expeditionName: patch.expeditionName } : {}),
    },
  });
}

export async function sendClubPromocodeInvite(
  clubId: string,
  input: {
    promocodeId: string;
    senderUserId: string;
    receiverEmail: string;
    contactType?: 'primary' | 'secondary';
    secondarySenderId?: string | null;
    locality?: string | null;
    inviteMode?: string | null;
  },
) {
  const promo = await prisma.clubPromocodeSetting.findFirst({
    where: { id: input.promocodeId, clubId, enabled: true },
  });
  if (!promo) throw new Error('Promocode not found');
  if (promo.validTo.getTime() < Date.now()) throw new Error('Promocode expired');

  assertInviteCapacity(promo);

  const apply = await prisma.clubPromocodeApply.create({
    data: {
      clubId,
      promocodeId: promo.id,
      contactType: input.contactType || 'primary',
      senderUserId: input.senderUserId,
      secondarySenderId: input.secondarySenderId || null,
      receiverEmail: input.receiverEmail.trim().toLowerCase(),
      inviteMode: input.inviteMode || 'email',
      locality: input.locality || null,
      earnedJson: '{}',
      paymentJson: '{}',
      status: 'invited',
    },
  });
  await prisma.clubPromocodeSetting.update({
    where: { id: promo.id },
    data: { usedCount: { increment: 1 } },
  });
  return apply;
}

export async function listClubPromocodeApplies(
  clubId: string,
  opts?: { status?: string | null; q?: string | null },
) {
  const where: Record<string, unknown> = { clubId };
  if (opts?.status) where.status = opts.status;
  if (opts?.q?.trim()) {
    where.OR = [
      { receiverEmail: { contains: opts.q.trim() } },
      { locality: { contains: opts.q.trim() } },
      { subscriptionLabel: { contains: opts.q.trim() } },
    ];
  }
  return prisma.clubPromocodeApply.findMany({
    where,
    include: { promocode: { select: { code: true, expeditionName: true, subscriptionIds: true } } },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
}

/**
 * Complete registration with a club promocode: create/update ledger, place pending or member.
 */
export async function registerWithClubPromocode(opts: {
  clubId: string;
  code: string;
  receiverUserId: string;
  locality?: string | null;
  paidMembership?: boolean;
  paidSubscription?: boolean;
  subscriptionLabel?: string | null;
  /** Optional course length in days — selects subscriptionTiersJson earn amount when set. */
  subscriptionDays?: number | null;
}) {
  const promo = await prisma.clubPromocodeSetting.findFirst({
    where: {
      clubId: opts.clubId,
      code: opts.code.trim().toLowerCase(),
      enabled: true,
    },
  });
  if (!promo) throw new Error('Invalid promocode');
  if (promo.validTo.getTime() < Date.now()) throw new Error('Promocode expired');

  const usable = String(promo.usableBy || 'once').toLowerCase();
  if (usable === 'once' || usable === 'limited') {
    const priorReg = await prisma.clubPromocodeApply.count({
      where: {
        promocodeId: promo.id,
        status: { startsWith: 'registered' },
        NOT: { receiverUserId: opts.receiverUserId },
      },
    });
    const limit = resolveUsageLimit(promo.usableBy, promo.usageLimit) ?? 1;
    if (priorReg >= limit) {
      throw new Error(
        limit === 1
          ? 'This promocode can only be used once'
          : 'This promocode has reached its registration limit',
      );
    }
  }

  const settings = await getOrCreateClubCreditSettings(opts.clubId);
  const paidSomething = Boolean(opts.paidMembership || opts.paidSubscription);

  const receiver = await prisma.user.findUnique({
    where: { id: opts.receiverUserId },
    select: { email: true },
  });
  const receiverEmail = (receiver?.email || '').trim().toLowerCase();

  // Prefer exact invite match for this user/email; never steal another invitee's row.
  let apply =
    (await prisma.clubPromocodeApply.findFirst({
      where: {
        clubId: opts.clubId,
        promocodeId: promo.id,
        receiverUserId: opts.receiverUserId,
      },
      orderBy: { createdAt: 'desc' },
    })) ||
    (receiverEmail
      ? await prisma.clubPromocodeApply.findFirst({
          where: {
            clubId: opts.clubId,
            promocodeId: promo.id,
            status: 'invited',
            receiverEmail,
          },
          orderBy: { createdAt: 'desc' },
        })
      : null);

  const contactType = apply?.contactType === 'secondary' ? 'secondary' : 'primary';
  const earned = {
    registration: settings.creditReceiverOnRegister,
    membership: settings.creditMembership,
    subscription: resolveSubscriptionEarnCredits(settings, opts.subscriptionDays),
  };
  const assigned = {
    registration: paidSomething ? earned.registration : 0,
    membership: opts.paidMembership ? earned.membership : 0,
    subscription: opts.paidSubscription ? earned.subscription : 0,
  };
  const assignedTotal = assigned.registration + assigned.membership + assigned.subscription;

  if (apply) {
    apply = await prisma.clubPromocodeApply.update({
      where: { id: apply.id },
      data: {
        receiverUserId: opts.receiverUserId,
        registeredAt: new Date(),
        locality: opts.locality || apply.locality,
        subscriptionLabel: opts.subscriptionLabel || promo.subscriptionIds || apply.subscriptionLabel,
        earnedJson: JSON.stringify(earned),
        assignedCredits: assignedTotal,
        paymentJson: JSON.stringify({
          membershipPaid: Boolean(opts.paidMembership),
          subscriptionPaid: Boolean(opts.paidSubscription),
        }),
        status: paidSomething ? 'registered_paid' : 'registered_unpaid',
      },
    });
  } else {
    apply = await prisma.clubPromocodeApply.create({
      data: {
        clubId: opts.clubId,
        promocodeId: promo.id,
        contactType: 'primary',
        senderUserId: promo.createdByUserId,
        receiverUserId: opts.receiverUserId,
        registeredAt: new Date(),
        locality: opts.locality || null,
        subscriptionLabel: opts.subscriptionLabel || promo.subscriptionIds || null,
        earnedJson: JSON.stringify(earned),
        assignedCredits: assignedTotal,
        paymentJson: JSON.stringify({
          membershipPaid: Boolean(opts.paidMembership),
          subscriptionPaid: Boolean(opts.paidSubscription),
        }),
        status: paidSomething ? 'registered_paid' : 'registered_unpaid',
      },
    });
  }

  const ledger = await prisma.clubMemberCreditLedger.upsert({
    where: {
      clubId_memberUserId: { clubId: opts.clubId, memberUserId: opts.receiverUserId },
    },
    create: {
      clubId: opts.clubId,
      memberUserId: opts.receiverUserId,
      registrationEarned: earned.registration,
      membershipEarned: earned.membership,
      subscriptionEarned: earned.subscription,
      registrationAssigned: assigned.registration,
      membershipAssigned: assigned.membership,
      subscriptionAssigned: assigned.subscription,
      inviteSenderUserId: apply.senderUserId,
      contactType,
      registeredAt: new Date(),
    },
    update: {
      registrationEarned: earned.registration,
      membershipEarned: earned.membership,
      subscriptionEarned: earned.subscription,
      registrationAssigned: assigned.registration,
      membershipAssigned: assigned.membership,
      subscriptionAssigned: assigned.subscription,
      inviteSenderUserId: apply.senderUserId,
      contactType,
      registeredAt: new Date(),
    },
  });

  // Credit invite sender
  if (apply.senderUserId) {
    const senderBonus =
      contactType === 'secondary'
        ? settings.creditSenderOnFriendOfFriend
        : settings.creditSenderOnRegister;
    const senderLedger = await prisma.clubMemberCreditLedger.findUnique({
      where: {
        clubId_memberUserId: { clubId: opts.clubId, memberUserId: apply.senderUserId },
      },
    });
    if (senderLedger) {
      await prisma.clubMemberCreditLedger.update({
        where: { id: senderLedger.id },
        data: {
          registrationEarned: senderLedger.registrationEarned + senderBonus,
          registrationAssigned: paidSomething
            ? senderLedger.registrationAssigned + senderBonus
            : senderLedger.registrationAssigned,
        },
      });
    } else {
      await prisma.clubMemberCreditLedger.create({
        data: {
          clubId: opts.clubId,
          memberUserId: apply.senderUserId,
          registrationEarned: senderBonus,
          registrationAssigned: paidSomething ? senderBonus : 0,
        },
      });
    }
  }

  // Place in pending or members
  const existing = await prisma.clubMember.findFirst({
    where: { clubId: opts.clubId, memberId: opts.receiverUserId },
  });
  const role = paidSomething ? 'member' : 'pending';
  if (existing) {
    await prisma.clubMember.update({ where: { id: existing.id }, data: { role } });
  } else {
    await prisma.clubMember.create({
      data: { clubId: opts.clubId, memberId: opts.receiverUserId, role },
    });
  }

  return { apply, ledger: formatCreditDisplay(ledger), role };
}

export async function settleCreditsOnPayment(opts: {
  clubId: string;
  memberUserId: string;
  paidMembership?: boolean;
  paidSubscription?: boolean;
  subscriptionDays?: number | null;
}) {
  const settings = await getOrCreateClubCreditSettings(opts.clubId);
  const ledger = await prisma.clubMemberCreditLedger.findUnique({
    where: {
      clubId_memberUserId: { clubId: opts.clubId, memberUserId: opts.memberUserId },
    },
  });
  if (!ledger) return null;

  const subscriptionEarn = resolveSubscriptionEarnCredits(settings, opts.subscriptionDays);
  const next = {
    registrationAssigned: Math.max(ledger.registrationAssigned, ledger.registrationEarned),
    membershipAssigned: opts.paidMembership
      ? Math.max(ledger.membershipAssigned, ledger.membershipEarned || settings.creditMembership)
      : ledger.membershipAssigned,
    subscriptionAssigned: opts.paidSubscription
      ? Math.max(ledger.subscriptionAssigned, ledger.subscriptionEarned || subscriptionEarn)
      : ledger.subscriptionAssigned,
  };

  const updated = await prisma.clubMemberCreditLedger.update({
    where: { id: ledger.id },
    data: {
      ...next,
      membershipEarned: Math.max(ledger.membershipEarned, settings.creditMembership),
      subscriptionEarned: Math.max(ledger.subscriptionEarned, subscriptionEarn),
    },
  });

  // Promote to member if paid anything
  if (opts.paidMembership || opts.paidSubscription) {
    await prisma.clubMember.updateMany({
      where: { clubId: opts.clubId, memberId: opts.memberUserId },
      data: { role: 'member' },
    });
  }

  await syncApplyAfterSettle(opts.clubId, opts.memberUserId, {
    membershipPaid: Boolean(opts.paidMembership),
    subscriptionPaid: Boolean(opts.paidSubscription),
    markPaid: true,
  });

  return formatCreditDisplay(updated);
}

export async function settleCreditsOnApprove(clubId: string, memberUserId: string) {
  const ledger = await prisma.clubMemberCreditLedger.findUnique({
    where: { clubId_memberUserId: { clubId, memberUserId } },
  });
  if (!ledger) return null;
  const updated = await prisma.clubMemberCreditLedger.update({
    where: { id: ledger.id },
    data: {
      registrationAssigned: ledger.registrationEarned,
      membershipAssigned: ledger.membershipEarned,
      subscriptionAssigned: ledger.subscriptionEarned,
    },
  });
  await syncApplyAfterSettle(clubId, memberUserId, { markPaid: false });
  return formatCreditDisplay(updated);
}

/** Keep ClubPromocodeApply.assignedCredits / paymentJson / status aligned with ledger. */
async function syncApplyAfterSettle(
  clubId: string,
  memberUserId: string,
  opts: {
    membershipPaid?: boolean;
    subscriptionPaid?: boolean;
    markPaid: boolean;
  },
) {
  const ledger = await prisma.clubMemberCreditLedger.findUnique({
    where: { clubId_memberUserId: { clubId, memberUserId } },
  });
  if (!ledger) return;

  const assignedCredits =
    ledger.registrationAssigned + ledger.membershipAssigned + ledger.subscriptionAssigned;

  const applies = await prisma.clubPromocodeApply.findMany({
    where: {
      clubId,
      receiverUserId: memberUserId,
      status: { startsWith: 'registered' },
    },
  });

  for (const apply of applies) {
    let payment: Record<string, unknown> = {};
    try {
      payment = JSON.parse(apply.paymentJson || '{}') as Record<string, unknown>;
    } catch {
      payment = {};
    }
    if (opts.membershipPaid) payment.membershipPaid = true;
    if (opts.subscriptionPaid) payment.subscriptionPaid = true;

    const alreadyPaid =
      Boolean(payment.membershipPaid) ||
      Boolean(payment.subscriptionPaid) ||
      apply.status === 'registered_paid';

    await prisma.clubPromocodeApply.update({
      where: { id: apply.id },
      data: {
        assignedCredits,
        paymentJson: JSON.stringify(payment),
        status: opts.markPaid || alreadyPaid ? 'registered_paid' : apply.status,
      },
    });
  }
}

export async function getMemberCreditLedger(clubId: string, memberUserId: string) {
  const ledger = await prisma.clubMemberCreditLedger.findUnique({
    where: { clubId_memberUserId: { clubId, memberUserId } },
  });
  if (!ledger) {
    return formatCreditDisplay({
      registrationEarned: 0,
      membershipEarned: 0,
      subscriptionEarned: 0,
      registrationAssigned: 0,
      membershipAssigned: 0,
      subscriptionAssigned: 0,
    });
  }
  return { ...formatCreditDisplay(ledger), raw: ledger };
}

export async function listMemberCreditsForClub(clubId: string) {
  const rows = await prisma.clubMemberCreditLedger.findMany({ where: { clubId } });
  return Object.fromEntries(
    rows.map((r) => [r.memberUserId, formatCreditDisplay(r)]),
  ) as Record<string, ClubCreditDisplay>;
}

export async function clubPromoMonthlyStats(clubId: string, year: number) {
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  const applies = await prisma.clubPromocodeApply.findMany({
    where: {
      clubId,
      createdAt: { gte: start, lt: end },
    },
    select: {
      createdAt: true,
      registeredAt: true,
      senderUserId: true,
      contactType: true,
      receiverUserId: true,
    },
  });

  const months = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    invites: 0,
    registrations: 0,
    byClub: 0,
    males: 0,
    females: 0,
    ageUnder18: 0,
    age18to35: 0,
    age36to50: 0,
    age51to65: 0,
    ageOver65: 0,
  }));

  // Demographics are for people who registered (receivers), not invite senders.
  const registrantIds = Array.from(
    new Set(applies.map((a) => a.receiverUserId).filter(Boolean) as string[]),
  );
  const users = registrantIds.length
    ? await prisma.user.findMany({
        where: { id: { in: registrantIds } },
        select: { id: true, gender: true, birthdate: true },
      })
    : [];
  const userMap = new Map(users.map((u) => [u.id, u]));

  function ageYears(birth: Date | null | undefined): number | null {
    if (!birth) return null;
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    const m = now.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age -= 1;
    return age;
  }

  for (const a of applies) {
    const mi = a.createdAt.getUTCMonth();
    months[mi].invites += 1;
    if (a.registeredAt) {
      const rm = a.registeredAt.getUTCMonth();
      months[rm].registrations += 1;
      // Invited by Club = no personal sender (club-origin invite / self path).
      if (!a.senderUserId) {
        months[rm].byClub += 1;
      }
      const u = a.receiverUserId ? userMap.get(a.receiverUserId) : undefined;
      if (u) {
        const g = String(u.gender || '').toLowerCase();
        if (g.startsWith('f') || g.includes('female')) months[rm].females += 1;
        else if (g.startsWith('m') || g.includes('male')) months[rm].males += 1;
        const age = ageYears(u.birthdate ?? null);
        if (age != null) {
          if (age < 18) months[rm].ageUnder18 += 1;
          else if (age <= 35) months[rm].age18to35 += 1;
          else if (age <= 50) months[rm].age36to50 += 1;
          else if (age <= 65) months[rm].age51to65 += 1;
          else months[rm].ageOver65 += 1;
        }
      }
    }
  }

  const invites = months.reduce((s, m) => s + m.invites, 0);
  const registrations = months.reduce((s, m) => s + m.registrations, 0);
  return {
    year,
    invites,
    registrations,
    success: invites ? Math.round((registrations / invites) * 1000) / 10 : 0,
    months,
  };
}

export const CLUB_PROMOTE_COPY = (clubName: string) =>
  `Suggest ${clubName}\nInvite friends to the club and you both benefit. When someone registers with your promocode they get a discount on their subscription, and you earn credits each time a friend — or a friend of a friend — completes registration. Share by email, WhatsApp or Telegram. If your promocode allows it, you can also create your own promocodes to grow your network.`;
