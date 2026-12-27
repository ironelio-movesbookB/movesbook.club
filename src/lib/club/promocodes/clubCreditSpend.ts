import { prisma } from '@/lib/prisma';
import {
  formatCreditDisplay,
  getOrCreateClubCreditSettings,
  type ClubCreditDisplay,
} from '@/lib/club/promocodes/clubPromocodeService';
import { PROCEDURE_TYPE_CODES } from '@/lib/procedures/types';

export type ClubCreditSpendCategory =
  | 'membership'
  | 'subscription'
  | 'service'
  | 'product'
  | 'special';

export type ClubCreditSpendQuote = {
  allowed: boolean;
  reason?: string;
  creditMode: string;
  assignedAvailable: number;
  /** Credits that would be consumed for this quote. */
  creditsToSpend: number;
  /** Money discount in club currency units. */
  discountEur: number;
  /** Amount due after discount (never negative). */
  amountAfter: number;
  originalAmount: number;
  category: ClubCreditSpendCategory | null;
};

export type ClubCreditSpendRecord = {
  spent: number;
  discountEur: number;
  originalAmountEur: number;
  category: ClubCreditSpendCategory;
  creditMode: string;
  appliedAt: string;
};

function roundMoney(n: number): number {
  return Math.round(Math.max(0, n) * 100) / 100;
}

function roundCredits(n: number): number {
  return Math.round(Math.max(0, n) * 100) / 100;
}

export function categoryForProcedureType(procedureType: string | null | undefined): ClubCreditSpendCategory | null {
  const code = String(procedureType || '').trim().toLowerCase();
  if (!code) return null;
  if (code === PROCEDURE_TYPE_CODES.MEMBERSHIP) return 'membership';
  if (
    code === PROCEDURE_TYPE_CODES.COURSE_SUBSCRIPTION ||
    code === PROCEDURE_TYPE_CODES.EVENT_SUBSCRIPTION
  ) {
    return 'subscription';
  }
  if (code === PROCEDURE_TYPE_CODES.SERVICE_SALE) return 'service';
  if (code === PROCEDURE_TYPE_CODES.PRODUCT_SALE) return 'product';
  if (
    code === PROCEDURE_TYPE_CODES.MEMBER_DEBT ||
    code === PROCEDURE_TYPE_CODES.MEMBER_CREDIT
  ) {
    return 'special';
  }
  return null;
}

function categoryAllowed(
  settings: {
    useForMembership: boolean;
    useForSubscriptions: boolean;
    useForServices: boolean;
    useForProducts: boolean;
    useForSpecialAccounts: boolean;
  },
  category: ClubCreditSpendCategory,
): boolean {
  switch (category) {
    case 'membership':
      return settings.useForMembership;
    case 'subscription':
      return settings.useForSubscriptions;
    case 'service':
      return settings.useForServices;
    case 'product':
      return settings.useForProducts;
    case 'special':
      return settings.useForSpecialAccounts;
    default:
      return false;
  }
}

async function assignedAvailable(clubId: string, memberUserId: string): Promise<{
  total: number;
  ledger: {
    id: string;
    registrationAssigned: number;
    membershipAssigned: number;
    subscriptionAssigned: number;
  } | null;
}> {
  const ledger = await prisma.clubMemberCreditLedger.findUnique({
    where: { clubId_memberUserId: { clubId, memberUserId } },
  });
  if (!ledger) return { total: 0, ledger: null };
  const total = roundCredits(
    ledger.registrationAssigned + ledger.membershipAssigned + ledger.subscriptionAssigned,
  );
  return {
    total,
    ledger: {
      id: ledger.id,
      registrationAssigned: ledger.registrationAssigned,
      membershipAssigned: ledger.membershipAssigned,
      subscriptionAssigned: ledger.subscriptionAssigned,
    },
  };
}

/**
 * Quote how many credits / how much money discount apply for a charge.
 * Uses only assigned credits. percent_discount spends in blocks of `percentEveryCredits`.
 */
export async function quoteClubCreditSpend(opts: {
  clubId: string;
  memberUserId: string;
  amountEur: number;
  procedureType?: string | null;
  /** Optional: spend at most this many credits (defaults to max useful). */
  creditsToSpend?: number | null;
}): Promise<ClubCreditSpendQuote> {
  const originalAmount = roundMoney(opts.amountEur);
  const category = categoryForProcedureType(opts.procedureType);
  const settings = await getOrCreateClubCreditSettings(opts.clubId);
  const { total: available } = await assignedAvailable(opts.clubId, opts.memberUserId);

  const base: ClubCreditSpendQuote = {
    allowed: false,
    creditMode: settings.creditMode,
    assignedAvailable: available,
    creditsToSpend: 0,
    discountEur: 0,
    amountAfter: originalAmount,
    originalAmount,
    category,
  };

  if (!(originalAmount > 0)) {
    return { ...base, reason: 'Amount must be greater than 0' };
  }
  if (!category) {
    return { ...base, reason: 'This payment type cannot use club credits' };
  }
  if (!categoryAllowed(settings, category)) {
    return { ...base, reason: 'Club credits are disabled for this payment type' };
  }
  if (!(available > 0)) {
    return { ...base, reason: 'No assigned credits available' };
  }

  const mode = String(settings.creditMode || 'percent_discount').toLowerCase();
  let creditsToSpend = 0;
  let discountEur = 0;

  if (mode === 'money_voucher') {
    const per = Number(settings.moneyPerCredit) || 0;
    if (!(per > 0)) {
      return { ...base, reason: 'Money-per-credit is not configured' };
    }
    const maxByCredits = available * per;
    const maxDiscount = Math.min(originalAmount, maxByCredits);
    const requestedCredits =
      opts.creditsToSpend != null && Number.isFinite(opts.creditsToSpend)
        ? Math.min(available, Math.max(0, Number(opts.creditsToSpend)))
        : available;
    const byRequest = roundMoney(requestedCredits * per);
    discountEur = roundMoney(Math.min(maxDiscount, byRequest));
    creditsToSpend = per > 0 ? roundCredits(discountEur / per) : 0;
    // Never spend more credits than available; snap down if rounding drifted.
    if (creditsToSpend > available) creditsToSpend = available;
  } else {
    const every = Math.max(1, Math.floor(Number(settings.percentEveryCredits) || 100));
    const pct = Math.max(0, Number(settings.percentDiscountValue) || 0);
    if (!(pct > 0)) {
      return { ...base, reason: 'Percent discount is not configured' };
    }
    const maxBlocks = Math.floor(available / every);
    if (maxBlocks < 1) {
      return {
        ...base,
        reason: `Need at least ${every} assigned credits for one discount block`,
      };
    }
    let blocks = maxBlocks;
    if (opts.creditsToSpend != null && Number.isFinite(opts.creditsToSpend)) {
      blocks = Math.min(maxBlocks, Math.floor(Math.max(0, Number(opts.creditsToSpend)) / every));
    }
    // Cap blocks so discount never exceeds 100% (do not charge an extra block for a capped %).
    const maxUsefulBlocks = Math.max(1, Math.floor(100 / pct));
    blocks = Math.min(blocks, maxUsefulBlocks);
    if (blocks < 1) {
      return { ...base, reason: 'Not enough credits for a discount block' };
    }
    creditsToSpend = blocks * every;
    discountEur = roundMoney(originalAmount * ((blocks * pct) / 100));
    if (discountEur > originalAmount) discountEur = originalAmount;
  }

  if (!(discountEur > 0) || !(creditsToSpend > 0)) {
    return { ...base, reason: 'No usable credit discount for this amount' };
  }

  return {
    allowed: true,
    creditMode: settings.creditMode,
    assignedAvailable: available,
    creditsToSpend: roundCredits(creditsToSpend),
    discountEur,
    amountAfter: roundMoney(originalAmount - discountEur),
    originalAmount,
    category,
  };
}

/** Reduce assigned buckets (registration → membership → subscription). */
export async function deductAssignedCredits(
  clubId: string,
  memberUserId: string,
  creditsToSpend: number,
): Promise<ClubCreditDisplay> {
  const need = roundCredits(creditsToSpend);
  if (!(need > 0)) {
    throw new Error('Credits to spend must be greater than 0');
  }
  const { total, ledger } = await assignedAvailable(clubId, memberUserId);
  if (!ledger || total + 0.0001 < need) {
    throw new Error('Not enough assigned credits');
  }

  let left = need;
  const take = (have: number) => {
    const n = Math.min(have, left);
    left = roundCredits(left - n);
    return roundCredits(have - n);
  };
  const registrationAssigned = take(ledger.registrationAssigned);
  const membershipAssigned = take(ledger.membershipAssigned);
  const subscriptionAssigned = take(ledger.subscriptionAssigned);
  if (left > 0.0001) throw new Error('Not enough assigned credits');

  const updated = await prisma.clubMemberCreditLedger.update({
    where: { id: ledger.id },
    data: { registrationAssigned, membershipAssigned, subscriptionAssigned },
  });

  // Keep apply.assignedCredits aligned with remaining assigned total.
  const assignedCredits =
    updated.registrationAssigned + updated.membershipAssigned + updated.subscriptionAssigned;
  await prisma.clubPromocodeApply.updateMany({
    where: {
      clubId,
      receiverUserId: memberUserId,
      status: { startsWith: 'registered' },
    },
    data: { assignedCredits },
  });

  return formatCreditDisplay(updated);
}

export async function restoreAssignedCredits(
  clubId: string,
  memberUserId: string,
  creditsToRestore: number,
): Promise<void> {
  const add = roundCredits(creditsToRestore);
  if (!(add > 0)) return;
  const ledger = await prisma.clubMemberCreditLedger.findUnique({
    where: { clubId_memberUserId: { clubId, memberUserId } },
  });
  if (!ledger) return;
  // Restore onto registrationAssigned first (simple, deterministic).
  const updated = await prisma.clubMemberCreditLedger.update({
    where: { id: ledger.id },
    data: { registrationAssigned: roundCredits(ledger.registrationAssigned + add) },
  });
  const assignedCredits =
    updated.registrationAssigned + updated.membershipAssigned + updated.subscriptionAssigned;
  await prisma.clubPromocodeApply.updateMany({
    where: {
      clubId,
      receiverUserId: memberUserId,
      status: { startsWith: 'registered' },
    },
    data: { assignedCredits },
  });
}

/** Quote + deduct in one step; returns the spend record to persist on the payment. */
export async function applyClubCreditSpend(opts: {
  clubId: string;
  memberUserId: string;
  amountEur: number;
  procedureType?: string | null;
  creditsToSpend?: number | null;
}): Promise<{ quote: ClubCreditSpendQuote; record: ClubCreditSpendRecord; ledger: ClubCreditDisplay }> {
  const quote = await quoteClubCreditSpend(opts);
  if (!quote.allowed || !quote.category) {
    throw new Error(quote.reason || 'Club credits cannot be applied');
  }
  const ledger = await deductAssignedCredits(opts.clubId, opts.memberUserId, quote.creditsToSpend);
  const record: ClubCreditSpendRecord = {
    spent: quote.creditsToSpend,
    discountEur: quote.discountEur,
    originalAmountEur: quote.originalAmount,
    category: quote.category,
    creditMode: quote.creditMode,
    appliedAt: new Date().toISOString(),
  };
  return { quote, record, ledger };
}
