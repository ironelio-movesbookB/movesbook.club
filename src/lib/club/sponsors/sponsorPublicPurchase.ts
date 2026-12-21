import { findPublicOrg } from '@/lib/club/publicOrg';
import { getActiveAdvSpaceCapacity } from '@/lib/club/advSpaces/advSpaceService';
import { getSponsorKitSettings } from '@/lib/club/sponsors/sponsorKitSettingsService';
import { contractTermsOf } from '@/lib/club/sponsors/sponsorKitSettings';
import {
  createSponsor,
  generateDeadlines,
  saveContract,
  settlePayment,
  type SponsorWorkspace,
} from '@/lib/club/sponsors/sponsorService';
import { addDaysYmd, todayYmd } from '@/lib/club/sponsors/sponsorConstants';
import { prisma } from '@/lib/prisma';

export class SponsorPurchaseError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type PublicPurchaseOffer = {
  orgId: string;
  orgName: string;
  orgPhone: string;
  orgEmail: string;
  capacity: number;
  usedSlots: number;
  slotsAvailable: boolean;
  contractHtml1: string;
  contractHtml2: string;
  /** @deprecated use contract1* / contract2* */
  contractDurationDays: number;
  contractMaxDeadlines: number;
  contractEveryDays: number;
  contractTotalCost: number;
  contract1DurationDays: number;
  contract1MaxDeadlines: number;
  contract1EveryDays: number;
  contract1TotalCost: number;
  contract2DurationDays: number;
  contract2MaxDeadlines: number;
  contract2EveryDays: number;
  contract2TotalCost: number;
};

export type PublicPurchaseInput = {
  name: string;
  businessName?: string;
  contactName?: string;
  email?: string;
  phone?: string;
  address?: string;
  landingUrl?: string;
  /** 1 or 2 — which HTML contract the sponsor accepted. */
  contractChoice: 1 | 2;
  startDate?: string;
  deadlinesCount?: number;
  /** cash / card / bank_transfer / cheque / pending_cheque / pending_bank */
  payMode: string;
  /** Amount paid now (0 for pending methods). */
  paidAmount?: number;
};

async function usedSponsorSlots(ws: SponsorWorkspace): Promise<number> {
  const rows = await prisma.$queryRawUnsafe<Array<{ c: number | bigint }>>(
    `SELECT COUNT(*) AS c FROM org_sponsors
     WHERE workspace_kind = ? AND workspace_id = ? AND visible = 1`,
    ws.kind,
    ws.id,
  );
  return Number(rows[0]?.c) || 0;
}

export async function getPublicPurchaseOffer(orgId: string): Promise<PublicPurchaseOffer | null> {
  const org = await findPublicOrg(orgId);
  if (!org) return null;
  const ws: SponsorWorkspace = { kind: org.kind, id: org.id };
  const [{ parseClubDescriptionMeta }] = await Promise.all([
    import('@/lib/club/clubSidebarLabel'),
  ]);
  const meta = parseClubDescriptionMeta(org.description);
  const contacts = meta.clubContacts ?? (meta.teamProfile as { contacts?: { email?: string; phone1?: string; phone2?: string } } | undefined)?.contacts;
  const settings = await getSponsorKitSettings(ws);
  const capacity = await getActiveAdvSpaceCapacity(ws);
  const usedSlots = await usedSponsorSlots(ws);
  return {
    orgId: org.id,
    orgName: org.name,
    orgPhone: (contacts?.phone1 || contacts?.phone2 || meta.phone || '').trim(),
    orgEmail: (contacts?.email || org.ownerEmail || '').trim(),
    capacity,
    usedSlots,
    // Risk: without ADV capacity from Movesbook, public purchase must not open unlimited CRM slots.
    slotsAvailable: capacity > 0 && usedSlots < capacity,
    contractHtml1: settings.contractHtml1,
    contractHtml2: settings.contractHtml2,
    contractDurationDays: settings.contract1DurationDays,
    contractMaxDeadlines: settings.contract1MaxDeadlines,
    contractEveryDays: settings.contract1EveryDays,
    contractTotalCost: settings.contract1TotalCost,
    contract1DurationDays: settings.contract1DurationDays,
    contract1MaxDeadlines: settings.contract1MaxDeadlines,
    contract1EveryDays: settings.contract1EveryDays,
    contract1TotalCost: settings.contract1TotalCost,
    contract2DurationDays: settings.contract2DurationDays,
    contract2MaxDeadlines: settings.contract2MaxDeadlines,
    contract2EveryDays: settings.contract2EveryDays,
    contract2TotalCost: settings.contract2TotalCost,
  };
}

/**
 * Public invite wizard: create org_sponsors CRM row + contract + IN deadlines.
 * Does not touch adv_space_* (club capacity from Movesbook).
 */
export async function submitPublicSponsorshipPurchase(
  orgId: string,
  input: PublicPurchaseInput,
): Promise<{ sponsorId: string; reportToken: string }> {
  const offer = await getPublicPurchaseOffer(orgId);
  if (!offer) throw new SponsorPurchaseError('Club not found', 404);
  if (!offer.slotsAvailable) {
    throw new SponsorPurchaseError(
      'This club has no free ADV sponsor slots. Ask the club to purchase more ADV spaces.',
      409,
    );
  }
  if (!offer.contractHtml1.trim() && !offer.contractHtml2.trim()) {
    throw new SponsorPurchaseError('Contracts are not configured yet. Contact the club.', 400);
  }
  const name = String(input.name || '').trim();
  if (!name) throw new SponsorPurchaseError('Enter the sponsor name', 400);
  const choice = Number(input.contractChoice) === 2 ? 2 : 1;
  const org = await findPublicOrg(orgId);
  if (!org) throw new SponsorPurchaseError('Club not found', 404);
  const ws: SponsorWorkspace = { kind: org.kind, id: org.id };
  const settings = await getSponsorKitSettings(ws);
  const terms = contractTermsOf(settings, choice);
  const html = terms.html;
  if (!html.trim()) throw new SponsorPurchaseError('Selected contract is empty', 400);

  const startDate = (input.startDate || todayYmd()).slice(0, 10);
  const endDate = addDaysYmd(startDate, terms.durationDays);
  const deadlinesCount = Math.min(
    terms.maxDeadlines,
    Math.max(1, Math.round(Number(input.deadlinesCount)) || 1),
  );
  const total = terms.totalCost;
  if (total <= 0) {
    throw new SponsorPurchaseError('The club has not set a sponsorship cost yet.', 400);
  }

  const sponsor = await createSponsor(ws, {
    name,
    businessName: input.businessName,
    contactName: input.contactName,
    email: input.email,
    phone: input.phone,
    address: input.address,
    landingUrl: input.landingUrl,
    visible: true,
  });

  await saveContract(ws, sponsor.id, {
    startDate,
    endDate,
    value: total,
    reminderDays: 14,
    notes: `Public purchase — contract ${choice}`,
  });

  const firstAmount = Math.round((total / deadlinesCount) * 100) / 100;
  await generateDeadlines(ws, sponsor.id, {
    count: deadlinesCount,
    firstAmount,
    firstDate: startDate,
    intervalDays: terms.everyDays,
  });

  const { getSponsor } = await import('@/lib/club/sponsors/sponsorService');
  const withPayments = await getSponsor(ws, sponsor.id);

  const payMode = String(input.payMode || '').trim().toLowerCase();
  const isPending =
    payMode === 'pending_cheque' || payMode === 'pending_bank' || payMode === 'cheque';
  const paidAmount = Math.max(0, Number(input.paidAmount) || 0);
  const first = withPayments.payments[0];
  if (first && !isPending && paidAmount > 0) {
    await settlePayment(ws, sponsor.id, first.id, {
      mode: paidAmount >= first.amount - 0.001 ? 'whole' : 'partial',
      paidAmount,
      payMode: payMode || 'cash',
      annotations: `Payment sent by the ${name} for Sponsoring`,
      operatorUsername: 'public-invite',
      paymentDate: todayYmd(),
    });
  }

  const tokenRows = await prisma.$queryRawUnsafe<Array<{ report_token: string }>>(
    `SELECT report_token FROM org_sponsors WHERE id = ? LIMIT 1`,
    sponsor.id,
  );
  return { sponsorId: sponsor.id, reportToken: tokenRows[0]?.report_token || '' };
}
