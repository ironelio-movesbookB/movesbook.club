import { prisma } from '@/lib/prisma';
import { findPublicOrg, publicOrgCard } from '@/lib/club/publicOrg';
import { sendIonosEmail } from '@/lib/ionosEmail';
import { toMediaApiPath } from '@/lib/uploadMediaUrl';
import type { ActivePaypalCredentials, ActiveStripeCredentials } from '@/lib/payments/paymentSettings';
import type { ActiveSatispayCredentials } from '@/lib/payments/satispayRest';
import { satispaySupportsCurrency } from '@/lib/payments/satispayRest';
import { loadStoredMemberPaymentMethods } from '@/lib/club/memberPaymentMethodsStore';
import {
  memberGatewayReady,
  paypalKeysForMode,
  satispayKeysForMode,
  stripeKeysForMode,
} from '@/lib/club/memberPaymentMethods';
import { getMemberPaymentMode } from '@/lib/payments/paymentSettings';
import { procedureService } from '@/lib/procedures';
import {
  EXTERNAL_VERIFY_METHODS,
  isPayLinkChoiceMode,
  PAY_BY_LINK_METHOD,
  payLinkProviderForMethod,
  payModeLabel,
  payModeTone,
} from '@/lib/procedures/payModes';
import { formatClubMoney } from '@/lib/club/clubCurrency';
import { clubAdminLanguage } from '@/lib/club/clubAdminLanguage';
import {
  ensurePaymentVerificationColumn,
  setPaymentToBeVerified,
} from '@/lib/procedures/paymentVerification';
import {
  moneyTransferArchiveNotes,
  savePaymentMoneyTransfer,
} from '@/lib/procedures/moneyTransferStorage';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import {
  applyClubCreditSpend,
  quoteClubCreditSpend,
  restoreAssignedCredits,
  type ClubCreditSpendQuote,
  type ClubCreditSpendRecord,
} from '@/lib/club/promocodes/clubCreditSpend';

export type MemberOnlineProvider = 'stripe' | 'paypal' | 'satispay' | 'money_transfer';

/** Gateway providers the payer can choose on a "Pay by link" page (not money transfer). */
export const MEMBER_ONLINE_PROVIDERS: Exclude<MemberOnlineProvider, 'money_transfer'>[] = [
  'stripe',
  'paypal',
  'satispay',
];

export function isMemberOnlineProvider(value: unknown): value is MemberOnlineProvider {
  return (
    value === 'stripe' || value === 'paypal' || value === 'satispay' || value === 'money_transfer'
  );
}

export type MoneyTransferSubmission = {
  senderName: string;
  beneficiaryName: string;
  iban: string;
  bankName: string;
  paymentDate: string;
  croTrn: string;
  causal: string;
  photoDataUrl: string;
};

export type MemberPaymentCredentials =
  | ActiveStripeCredentials
  | ActivePaypalCredentials
  | ActiveSatispayCredentials;

export type MemberOnlinePayment = {
  id: string;
  entityId: string;
  entityName: string;
  memberUserId: string;
  memberName: string;
  createdByUserId: string;
  provider: MemberOnlineProvider;
  /** "Pay by link": the payer picks PayPal, Stripe or Satispay on the pay page. */
  allowChoice: boolean;
  amountEur: number;
  /** ISO currency of amountEur (EUR unless the club uses another currency). */
  currency: string;
  description: string;
  /** `cancelled` links were replaced by a newer link for the same deadlines. */
  status: 'pending' | 'paid' | 'cancelled';
  providerMode: string | null;
  providerRef: string | null;
};

type Row = {
  id: string;
  entity_id: string;
  entity_name: string;
  member_user_id: string;
  member_name: string;
  created_by_user_id: string;
  provider: string;
  provider_choice?: number | boolean | null;
  amount_eur: number | string;
  currency?: string | null;
  description: string;
  status: string;
  provider_mode: string | null;
  provider_ref: string | null;
};

const TABLE = 'club_member_online_payments';
let settlementReady = false;

export function parseMemberEuroAmount(raw: string): number {
  let s = String(raw ?? '').replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    const parts = s.split(',');
    s = parts.length === 2 && parts[1]!.length !== 3 ? parts.join('.') : parts.join('');
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

/** One deadline this online payment should settle once the member pays. */
export type OnlineSettlementLine = {
  procedureType: string;
  recordId: string;
  amount: number;
  payMode: string;
  operatorId: string;
  paymentDate: string;
  description: string;
  /** "D" (down payment) / "B" (balance) when the member pays from his own area. */
  paymentType?: string;
};

/** Tax document chosen at Confirm; the receipt is written when the member pays. */
export type OnlineReceiptIntent = {
  documentType?: string;
  documentNumber?: string;
  annotations?: string;
  serviceName?: string;
};

type StoredSettlement = {
  lines?: OnlineSettlementLine[];
  receipt?: OnlineReceiptIntent | null;
  /** Club promocode credits applied to reduce the gateway amount. */
  credits?: ClubCreditSpendRecord | null;
};

function roundPayMoney(n: number): number {
  return Math.round(Math.max(0, n) * 100) / 100;
}

export async function getMemberOnlineSettlement(paymentId: string): Promise<StoredSettlement | null> {
  await ensureTable();
  const rows = await prisma.$queryRawUnsafe<Array<{ settlement_json: string | null }>>(
    `SELECT settlement_json FROM \`${TABLE}\` WHERE id = ? LIMIT 1`,
    paymentId,
  );
  return parseSettlement(rows[0]?.settlement_json);
}

export async function quoteCreditsForMemberPayment(
  payment: MemberOnlinePayment,
): Promise<ClubCreditSpendQuote | null> {
  try {
    const settlement = await getMemberOnlineSettlement(payment.id);
    if (settlement?.credits?.spent) {
      return {
        allowed: false,
        reason: 'Credits already applied to this payment',
        creditMode: settlement.credits.creditMode,
        assignedAvailable: 0,
        creditsToSpend: settlement.credits.spent,
        discountEur: settlement.credits.discountEur,
        amountAfter: payment.amountEur,
        originalAmount: settlement.credits.originalAmountEur,
        category: settlement.credits.category,
      };
    }
    const procedureType = settlement?.lines?.[0]?.procedureType || null;
    return await quoteClubCreditSpend({
      clubId: payment.entityId,
      memberUserId: payment.memberUserId,
      amountEur: payment.amountEur,
      procedureType,
    });
  } catch (error) {
    // Pay page must still load when credit settings / Prisma client are incomplete.
    console.error('quoteCreditsForMemberPayment:', payment.id, error);
    return null;
  }
}

/**
 * Apply club credits to a pending pay link: deduct assigned credits, lower amount_eur,
 * keep settlement line totals (full debt) and record the credit discount for settle split.
 * If the remaining amount is 0, marks the payment paid and settles immediately.
 */
export async function applyCreditsToMemberOnlinePayment(
  paymentId: string,
  opts?: { creditsToSpend?: number | null },
): Promise<{
  payment: MemberOnlinePayment;
  quote: ClubCreditSpendQuote;
  paidByCreditsOnly: boolean;
}> {
  const payment = await getMemberOnlinePayment(paymentId);
  if (!payment) throw new Error('Payment not found');
  if (payment.status !== 'pending') throw new Error('Payment is not pending');

  const settlement = await getMemberOnlineSettlement(paymentId);
  if (!settlement) throw new Error('Payment has no settlement details');
  if (settlement.credits?.spent) throw new Error('Credits already applied to this payment');

  // Every settlement line category must allow spend (reject mixed carts that include a disabled type).
  const lineTypes = [
    ...new Set(
      (settlement.lines || [])
        .map((line) => String(line.procedureType || '').trim())
        .filter(Boolean),
    ),
  ];
  if (lineTypes.length === 0) throw new Error('Payment has no payable lines');

  for (const procedureType of lineTypes) {
    const typeQuote = await quoteClubCreditSpend({
      clubId: payment.entityId,
      memberUserId: payment.memberUserId,
      amountEur: payment.amountEur,
      procedureType,
      creditsToSpend: opts?.creditsToSpend,
    });
    if (!typeQuote.allowed) {
      throw new Error(typeQuote.reason || 'Club credits cannot be applied to this payment');
    }
  }

  const { quote, record } = await applyClubCreditSpend({
    clubId: payment.entityId,
    memberUserId: payment.memberUserId,
    amountEur: payment.amountEur,
    procedureType: lineTypes[0],
    creditsToSpend: opts?.creditsToSpend,
  });

  const nextSettlement: StoredSettlement = { ...settlement, credits: record };
  const nextAmount = quote.amountAfter;
  const changed = await prisma.$executeRaw`
    UPDATE club_member_online_payments
    SET amount_eur = ${nextAmount}, settlement_json = ${JSON.stringify(nextSettlement)}
    WHERE id = ${paymentId} AND status = 'pending'
  `;
  if (!(Number(changed) > 0)) {
    // Link cancelled/replaced after deduct — restore so credits are not burned.
    await restoreAssignedCredits(payment.entityId, payment.memberUserId, quote.creditsToSpend);
    throw new Error('Payment is not pending');
  }

  let paidByCreditsOnly = false;
  if (nextAmount <= 0.001) {
    const claimed = await markMemberOnlinePaymentPaid(paymentId, `club-credits:${paymentId}`);
    if (claimed) {
      const refreshed = await getMemberOnlinePayment(paymentId);
      if (refreshed) {
        await settleMemberOnlinePayment(refreshed);
        paidByCreditsOnly = true;
      }
    }
  }

  const updated = await getMemberOnlinePayment(paymentId);
  if (!updated) throw new Error('Payment not found after credit apply');
  return { payment: updated, quote, paidByCreditsOnly };
}

async function releaseCreditsFromSettlement(
  entityId: string,
  memberUserId: string,
  settlement: StoredSettlement | null,
): Promise<void> {
  const spent = Number(settlement?.credits?.spent || 0);
  if (!(spent > 0)) return;
  await restoreAssignedCredits(entityId, memberUserId, spent);
}

/** Card/wallets → Stripe, PayPal → PayPal, Satispay → Satispay, blue bank methods → money-transfer module. */
export function onlineProviderForMethod(method: string): MemberOnlineProvider | null {
  const gateway = payLinkProviderForMethod(method);
  if (gateway) return gateway;
  const normalized = String(method ?? '')
    .trim()
    .toLowerCase()
    .replace(/-/g, '_');
  if (
    EXTERNAL_VERIFY_METHODS.includes(normalized) ||
    payModeTone(normalized) === 'external' ||
    normalized.includes('bank') ||
    normalized.includes('transfer')
  ) {
    return 'money_transfer';
  }
  return null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function ensureColumn(column: string, ddl: string) {
  const rows = await prisma.$queryRawUnsafe<Array<{ c: number | bigint }>>(
    `SELECT COUNT(*) AS c FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    TABLE,
    column,
  );
  if (Number(rows[0]?.c ?? 0) > 0) return;
  try {
    await prisma.$executeRawUnsafe(`ALTER TABLE \`${TABLE}\` ADD COLUMN ${ddl}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (!/duplicate|exists/i.test(message)) throw error;
  }
}

async function ensureTable() {
  if (settlementReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS \`${TABLE}\` (
      id VARCHAR(191) NOT NULL PRIMARY KEY,
      entity_id VARCHAR(191) NOT NULL,
      entity_name VARCHAR(255) NOT NULL,
      member_user_id VARCHAR(191) NOT NULL,
      member_name VARCHAR(255) NOT NULL,
      created_by_user_id VARCHAR(191) NOT NULL,
      provider VARCHAR(16) NOT NULL,
      provider_choice TINYINT(1) NOT NULL DEFAULT 0,
      amount_eur DECIMAL(10,2) NOT NULL,
      description VARCHAR(255) NOT NULL,
      status VARCHAR(16) NOT NULL,
      provider_mode VARCHAR(16) NULL,
      provider_ref VARCHAR(255) NULL,
      settlement_json LONGTEXT NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'EUR',
      last_error VARCHAR(500) NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      paid_at DATETIME NULL,
      INDEX idx_club_member_online_entity (entity_id),
      INDEX idx_club_member_online_member (member_user_id)
    )
  `);
  // Existing tables created before these columns still need ALTER (CREATE IF NOT EXISTS is a no-op).
  for (const [column, ddl] of [
    ['settlement_json', 'settlement_json LONGTEXT NULL'],
    ['currency', "currency VARCHAR(10) NOT NULL DEFAULT 'EUR'"],
    ['provider_choice', 'provider_choice TINYINT(1) NOT NULL DEFAULT 0'],
    ['last_error', 'last_error VARCHAR(500) NULL'],
  ] as const) {
    await ensureColumn(column, ddl);
  }
  settlementReady = true;
}

function mapRow(row: Row): MemberOnlinePayment {
  const provider: MemberOnlineProvider = isMemberOnlineProvider(row.provider) ? row.provider : 'stripe';
  return {
    id: row.id,
    entityId: row.entity_id,
    entityName: row.entity_name,
    memberUserId: row.member_user_id,
    memberName: row.member_name,
    createdByUserId: row.created_by_user_id,
    provider,
    allowChoice: Boolean(Number(row.provider_choice ?? 0)),
    amountEur: Number(row.amount_eur) || 0,
    currency: (row.currency || 'EUR').toUpperCase(),
    description: row.description,
    status: row.status === 'paid' ? 'paid' : row.status === 'cancelled' ? 'cancelled' : 'pending',
    providerMode: row.provider_mode,
    providerRef: row.provider_ref,
  };
}

export async function getMemberOnlinePayment(id: string): Promise<MemberOnlinePayment | null> {
  await ensureTable();
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT id, entity_id, entity_name, member_user_id, member_name, created_by_user_id,
           provider, provider_choice, amount_eur, currency, description, status, provider_mode, provider_ref
    FROM club_member_online_payments
    WHERE id = ${id}
    LIMIT 1
  `;
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function createMemberOnlinePayment(input: {
  entityId: string;
  entityName: string;
  memberUserId: string;
  memberName: string;
  createdByUserId: string;
  provider: MemberOnlineProvider;
  amountEur: number;
  description: string;
  settlement?: OnlineSettlementLine[];
  receipt?: OnlineReceiptIntent | null;
  currency?: string;
  /** Pay by link: the payer chooses the provider; `provider` is only the default shown first. */
  allowChoice?: boolean;
}): Promise<MemberOnlinePayment> {
  await ensureTable();
  const id = crypto.randomUUID();
  const currency = (input.currency || 'EUR').toUpperCase().slice(0, 10);
  const description = input.description.slice(0, 255);
  const settlement =
    input.settlement && input.settlement.length > 0
      ? JSON.stringify({ lines: input.settlement, receipt: input.receipt ?? null } satisfies StoredSettlement)
      : null;
  await prisma.$executeRaw`
    INSERT INTO club_member_online_payments (
      id, entity_id, entity_name, member_user_id, member_name, created_by_user_id,
      provider, provider_choice, amount_eur, description, status, settlement_json, currency
    ) VALUES (
      ${id}, ${input.entityId}, ${input.entityName.slice(0, 255)}, ${input.memberUserId},
      ${input.memberName.slice(0, 255)}, ${input.createdByUserId}, ${input.provider},
      ${input.allowChoice ? 1 : 0}, ${input.amountEur}, ${description}, 'pending', ${settlement}, ${currency}
    )
  `;
  const created = await getMemberOnlinePayment(id);
  if (!created) throw new Error('Could not create the payment');
  return created;
}

export async function setMemberOnlineCheckout(
  id: string,
  checkout: { mode: string; ref: string },
): Promise<void> {
  await prisma.$executeRaw`
    UPDATE club_member_online_payments
    SET provider_mode = ${checkout.mode.slice(0, 16)}, provider_ref = ${checkout.ref.slice(0, 255)}
    WHERE id = ${id} AND status = 'pending'
  `;
}

/** Pay by link: remembers the provider the payer picked (only while the link is unpaid). */
export async function setMemberOnlineProvider(id: string, provider: MemberOnlineProvider): Promise<void> {
  await prisma.$executeRaw`
    UPDATE club_member_online_payments
    SET provider = ${provider}
    WHERE id = ${id} AND status = 'pending' AND provider_choice = 1
  `;
}

/** Keeps the provider's technical message for the club / support (the payer only sees a code). */
export async function recordMemberPaymentError(id: string, code: string, message: string): Promise<void> {
  try {
    await ensureTable();
    await prisma.$executeRaw`
      UPDATE club_member_online_payments
      SET last_error = ${`[${code}] ${message}`.slice(0, 500)}
      WHERE id = ${id}
    `;
  } catch (error) {
    console.error('record member payment error', error);
  }
}

/**
 * Claims the payment as paid. Returns false when another request already did it, so the
 * deadlines are settled only once. A replaced (cancelled) link that was still paid counts too.
 */
export async function markMemberOnlinePaymentPaid(id: string, ref: string): Promise<boolean> {
  const changed = await prisma.$executeRaw`
    UPDATE club_member_online_payments
    SET status = 'paid', paid_at = NOW(), provider_ref = ${ref.slice(0, 255)}
    WHERE id = ${id} AND status IN ('pending', 'cancelled')
  `;
  return Number(changed) > 0;
}

function parseSettlement(raw: string | null | undefined): StoredSettlement | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredSettlement;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * "Last payment" cell while a pay link is still unpaid: provider name, or "link sent"
 * when the payer may choose (provider_choice) / the settlement used pay_by_link.
 */
function pendingOnlineLabel(
  provider: string,
  allowChoice: boolean,
  payMode: string | null | undefined,
): string {
  if (allowChoice || isPayLinkChoiceMode(payMode)) return 'Pending by link sent';
  if (provider === 'paypal') return 'Pending by PayPal';
  if (provider === 'stripe') return 'Pending by Stripe';
  if (provider === 'satispay') return 'Pending by Satispay';
  if (provider === 'money_transfer') return 'Pending by Money Transfer';
  return 'Pending by link sent';
}

/**
 * Pending club_member_online_payments → label per procedure record id (for Archive of Deadlines).
 * After the link is paid and settled the row is no longer pending, so callers keep lastPaymentDate.
 */
export async function pendingOnlineLabelsForRecords(
  entityId: string,
  recordIds: string[],
): Promise<Map<string, string>> {
  await ensureTable();
  const wanted = new Set(recordIds.filter(Boolean));
  const result = new Map<string, string>();
  if (wanted.size === 0) return result;

  const rows = await prisma.$queryRawUnsafe<
    Array<{
      provider: string;
      provider_choice: number | boolean | null;
      settlement_json: string | null;
    }>
  >(
    `SELECT provider, provider_choice, settlement_json FROM \`${TABLE}\`
     WHERE entity_id = ? AND status = 'pending' AND settlement_json IS NOT NULL
     ORDER BY created_at DESC`,
    entityId,
  );

  for (const row of rows) {
    const lines = parseSettlement(row.settlement_json)?.lines ?? [];
    const allowChoice = Boolean(Number(row.provider_choice ?? 0));
    for (const line of lines) {
      if (!line.recordId || !wanted.has(line.recordId) || result.has(line.recordId)) continue;
      result.set(
        line.recordId,
        pendingOnlineLabel(row.provider, allowChoice, line.payMode),
      );
    }
  }
  return result;
}

/** Older unpaid links for the same deadlines stop working, so only the latest amount can be paid. */
export async function cancelPendingLinksForRecords(entityId: string, recordIds: string[]): Promise<number> {
  await ensureTable();
  const wanted = new Set(recordIds.filter(Boolean));
  if (wanted.size === 0) return 0;
  const rows = await prisma.$queryRawUnsafe<
    Array<{ id: string; member_user_id: string; settlement_json: string | null }>
  >(
    `SELECT id, member_user_id, settlement_json FROM \`${TABLE}\` WHERE entity_id = ? AND status = 'pending' AND settlement_json IS NOT NULL`,
    entityId,
  );
  let cancelled = 0;
  for (const row of rows) {
    const settlement = parseSettlement(row.settlement_json);
    const lines = settlement?.lines ?? [];
    if (!lines.some((line) => wanted.has(line.recordId))) continue;
    const changed = await prisma.$executeRaw`
      UPDATE club_member_online_payments SET status = 'cancelled'
      WHERE id = ${row.id} AND status = 'pending'
    `;
    if (Number(changed) > 0) {
      await releaseCreditsFromSettlement(entityId, row.member_user_id, settlement);
      cancelled += 1;
    }
  }
  return cancelled;
}

/** Member email (account) and phone (profile Address: mobile 1, else phone). */
export async function memberPayLinkContact(memberUserId: string): Promise<{ email: string; phone: string }> {
  const user = await prisma.user.findUnique({ where: { id: memberUserId }, select: { email: true } });
  let phone = '';
  try {
    const extras = await prisma.userProfileExtras.findUnique({
      where: { userId: memberUserId },
      select: { ownerJson: true },
    });
    const owner = extras?.ownerJson ? (JSON.parse(String(extras.ownerJson)) as Record<string, unknown>) : {};
    const address = (owner.address ?? {}) as Record<string, unknown>;
    phone = String(address.mobile1 || address.phone || '').trim();
  } catch {
    /* No profile extras yet. */
  }
  return { email: user?.email?.trim() ?? '', phone };
}

/** The club or team account that should receive this payment, or null when it is not connected. */
export async function credentialsForMemberPayment(
  payment: MemberOnlinePayment,
  provider: MemberOnlineProvider = payment.provider,
): Promise<MemberPaymentCredentials | null> {
  if (provider === 'money_transfer') return null;
  const stored = await loadStoredMemberPaymentMethods(payment.entityId);
  const siteMode = await getMemberPaymentMode();
  if (provider === 'satispay') {
    const keys = satispayKeysForMode(stored, siteMode);
    if (!memberGatewayReady(stored, 'satispay', siteMode) || !keys) return null;
    return { mode: siteMode === 'live' ? 'live' : 'staging', keyId: keys.keyId, privateKey: keys.privateKey };
  }
  if (provider === 'stripe') {
    const keys = stripeKeysForMode(stored, siteMode);
    if (!stored.stripeEnabled || !keys) return null;
    return {
      mode: siteMode,
      publishableKey: keys.publishableKey,
      secretKey: keys.secret,
    };
  }
  const keys = paypalKeysForMode(stored, siteMode);
  if (!memberGatewayReady(stored, 'paypal', siteMode) || !keys) return null;
  return {
    mode: siteMode === 'live' ? 'live' : 'sandbox',
    clientId: keys.clientId,
    secret: keys.secret,
  };
}

/** Online providers the club / team can collect with right now (keys saved for the site mode). */
export async function readyMemberProviders(
  entityId: string,
  currency = 'EUR',
): Promise<Exclude<MemberOnlineProvider, 'money_transfer'>[]> {
  const stored = await loadStoredMemberPaymentMethods(entityId);
  const siteMode = await getMemberPaymentMode();
  return MEMBER_ONLINE_PROVIDERS.filter(
    (p) => memberGatewayReady(stored, p, siteMode) && (p !== 'satispay' || satispaySupportsCurrency(currency)),
  );
}

const PROVIDER_PAY_MODE: Record<MemberOnlineProvider, string> = {
  stripe: 'Credit card',
  paypal: 'PayPal',
  satispay: 'Satispay',
  money_transfer: 'Money Transfer',
};

function cashPayModeLabel(payMode: string, provider: MemberOnlineProvider): string {
  // Money Transfer keeps payMode bank_transfer for archive / cash movement display.
  if (provider === 'money_transfer') return 'Money Transfer';
  if (payMode && !isPayLinkChoiceMode(payMode)) return payModeLabel(payMode);
  return PROVIDER_PAY_MODE[provider];
}

/**
 * Writes the deadline payment after the member pays a link.
 * Stripe/PayPal/Satispay: settle balances (+ receipt when Tax doc was ticked) immediately.
 * Money Transfer: create a to-be-verified payment; balances + receipt wait for operator confirm.
 */
export async function settleMemberOnlinePayment(
  payment: MemberOnlinePayment,
  options?: { moneyTransfer?: MoneyTransferSubmission },
): Promise<string[]> {
  await ensureTable();
  const rows = await prisma.$queryRawUnsafe<Array<{ settlement_json: string | null }>>(
    `SELECT settlement_json FROM \`${TABLE}\` WHERE id = ? LIMIT 1`,
    payment.id,
  );
  const settlement = parseSettlement(rows[0]?.settlement_json);
  if (!settlement) return [];
  const lines = Array.isArray(settlement.lines) ? settlement.lines : [];
  const receipt = settlement.receipt ?? null;
  const ctx = {
    userId: payment.createdByUserId,
    club: { id: payment.entityId, name: payment.entityName },
  };
  const external = payment.provider === 'money_transfer';
  if (external) await ensurePaymentVerificationColumn();
  // Notes store CRO + causal only; full transfer details are stored on the payment row.
  const mtNote = options?.moneyTransfer
    ? moneyTransferArchiveNotes(options.moneyTransfer)
    : '';
  let documentType = receipt?.documentType?.trim() || '';
  if (receipt && !documentType && !external) {
    const { fetchTaxDocumentClubSettings } = await import('@/lib/club/otherSettingsReader');
    const settings = await fetchTaxDocumentClubSettings({
      userId: payment.createdByUserId,
      clubId: payment.entityId,
    }).catch(() => null);
    documentType = settings?.documentType || 'Tax receipt';
  }
  let receiptNumberUsed = false;
  const paymentIds: string[] = [];
  const creditDiscount = roundPayMoney(Number(settlement.credits?.discountEur || 0));
  const linesTotal = roundPayMoney(
    lines.reduce((sum, line) => sum + (Number(line.amount) > 0 ? Number(line.amount) : 0), 0),
  );
  // Cash collected online (or 0 when fully covered by credits). Credit portion closes the rest.
  const cashTotal = roundPayMoney(payment.amountEur);
  let creditLeft = creditDiscount > 0 ? creditDiscount : roundPayMoney(Math.max(0, linesTotal - cashTotal));
  let cashLeft = cashTotal;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.recordId || !(Number(line.amount) > 0) || !line.procedureType) continue;
    if (line.procedureType === 'expense') continue;
    const lineAmount = roundPayMoney(Number(line.amount));
    const isLast = i === lines.length - 1;
    let creditPart = 0;
    let cashPart = lineAmount;
    if (creditLeft > 0 || cashLeft < linesTotal) {
      if (isLast) {
        creditPart = roundPayMoney(Math.min(lineAmount, creditLeft));
        cashPart = roundPayMoney(lineAmount - creditPart);
      } else {
        const share = linesTotal > 0 ? lineAmount / linesTotal : 0;
        creditPart = roundPayMoney(Math.min(lineAmount, creditLeft, creditDiscount * share));
        cashPart = roundPayMoney(lineAmount - creditPart);
        // Prefer matching remaining cash pool on non-last lines.
        if (cashPart > cashLeft) {
          cashPart = cashLeft;
          creditPart = roundPayMoney(lineAmount - cashPart);
        }
      }
      creditLeft = roundPayMoney(creditLeft - creditPart);
      cashLeft = roundPayMoney(cashLeft - cashPart);
    }

    const paymentDate =
      options?.moneyTransfer?.paymentDate ||
      line.paymentDate ||
      new Date().toISOString().slice(0, 10);
    const operatorId = line.operatorId || payment.createdByUserId;
    const baseNotes = mtNote || line.description || payment.description || null;
    const receiptOpts =
      !external && receipt
        ? {
            createReceipt: true as const,
            taxDoc: true as const,
            receiptDocumentType: documentType || undefined,
            receiptAnnotations: receipt.annotations || undefined,
            serviceName: receipt.serviceName || undefined,
          }
        : {};

    try {
      if (creditPart > 0) {
        const creditResult = await procedureService.addPayment(ctx, line.procedureType, line.recordId, {
          amount: creditPart,
          paymentDate,
          notes: baseNotes ? `${baseNotes} (club credits)` : 'Club credits',
          operatorId,
          payMode: 'Club Credits',
          ...(line.paymentType ? { paymentType: line.paymentType } : {}),
          skipOperatorPassword: true,
          ...(external ? { deferSettlement: true } : {}),
        });
        if (creditResult?.paymentId) paymentIds.push(creditResult.paymentId);
      }
      if (cashPart > 0) {
        const result = await procedureService.addPayment(ctx, line.procedureType, line.recordId, {
          amount: cashPart,
          paymentDate,
          notes: baseNotes,
          operatorId,
          payMode: cashPayModeLabel(line.payMode, payment.provider),
          ...(line.paymentType ? { paymentType: line.paymentType } : {}),
          skipOperatorPassword: true,
          ...(external ? { deferSettlement: true } : {}),
          ...receiptOpts,
        });
        if (result?.paymentId) {
          paymentIds.push(result.paymentId);
          if (external) {
            await setPaymentToBeVerified(result.paymentId, true);
            if (options?.moneyTransfer) {
              await savePaymentMoneyTransfer(result.paymentId, options.moneyTransfer, {
                deferredSettlement: true,
                pendingReceipt: receipt
                  ? {
                      documentType: receipt.documentType || undefined,
                      documentNumber: receiptNumberUsed
                        ? undefined
                        : receipt.documentNumber || undefined,
                      annotations: receipt.annotations || undefined,
                      serviceName: receipt.serviceName || undefined,
                    }
                  : null,
              });
              if (receipt?.documentNumber) receiptNumberUsed = true;
            }
          }
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('exceeds remaining balance') || message.includes('Record not found')) continue;
      throw error;
    }
  }
  return paymentIds;
}

/** Member photo for the public money-transfer / pay page. */
export async function memberPayLinkPortrait(memberUserId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: memberUserId },
    select: { image: true, name: true },
  });
  return resolvePublicImageUrl(user?.image) || null;
}

/** False once a linked deadline was paid another way or deleted: collecting the link would overcharge. */
export async function memberOnlinePaymentStillDue(paymentId: string): Promise<boolean> {
  await ensureTable();
  const rows = await prisma.$queryRawUnsafe<Array<{ settlement_json: string | null }>>(
    `SELECT settlement_json FROM \`${TABLE}\` WHERE id = ? LIMIT 1`,
    paymentId,
  );
  const lines = parseSettlement(rows[0]?.settlement_json)?.lines ?? [];
  const owed = new Map<string, number>();
  for (const line of lines) {
    if (!line.recordId || !(Number(line.amount) > 0) || line.procedureType === 'expense') continue;
    owed.set(line.recordId, (owed.get(line.recordId) ?? 0) + Number(line.amount));
  }
  if (owed.size === 0) return true;
  const records = await prisma.procedureRecord.findMany({
    where: { id: { in: [...owed.keys()] }, status: 'ACTIVE' },
    select: { id: true, balanceAmount: true },
  });
  const balanceById = new Map(records.map((row) => [row.id, Number(row.balanceAmount)]));
  return [...owed.entries()].every(([id, amount]) => (balanceById.get(id) ?? 0) + 0.001 >= amount);
}

/** Emails the pay link to the member's account address. Returns false when there is no email. */
const PAY_LINK_EMAIL = {
  en: {
    subject: (amount: string, entity: string) => `Payment of ${amount} to ${entity}`,
    asks: (entity: string, amount: string) => `${entity} asks you to pay ${amount}.`,
    payHere: 'Pay here',
    payNow: 'Pay now',
    fallbackEntity: 'the club',
    /** Desk often types "Pay only 10 on 7-12" in English — rewrite for the mail language. */
    payOnlyOn: (amount: string, date: string) => `Pay only ${amount} on ${date}`,
  },
  it: {
    subject: (amount: string, entity: string) => `Pagamento di ${amount} a ${entity}`,
    asks: (entity: string, amount: string) => `${entity} ti chiede di pagare ${amount}.`,
    payHere: 'Paga qui',
    payNow: 'Paga ora',
    fallbackEntity: 'il club',
    payOnlyOn: (amount: string, date: string) => `Paga solo ${amount} il ${date}`,
  },
} as const;

/** Localize the common desk note "Pay only {amount} on {date}" (and the Italian twin). */
function localizePayLinkDescription(
  description: string,
  lang: keyof typeof PAY_LINK_EMAIL,
): string {
  const raw = description.trim();
  if (!raw) return raw;
  const en = raw.match(/^Pay only\s+(.+?)\s+on\s+(.+)$/i);
  if (en) return PAY_LINK_EMAIL[lang].payOnlyOn(en[1].trim(), en[2].trim());
  const it = raw.match(/^Paga solo\s+(.+?)\s+il\s+(.+)$/i);
  if (it) return PAY_LINK_EMAIL[lang].payOnlyOn(it[1].trim(), it[2].trim());
  return raw;
}

/**
 * Emails the pay link to the member's account address, in the club admin's language.
 * Returns false when there is no email.
 */
export async function emailMemberPayLink(input: {
  memberUserId: string;
  /** Club / team id: the email is written in its admin's language. */
  entityId?: string;
  entityName: string;
  amountEur: number;
  payUrl: string;
  description: string;
  /** Address typed by the operator; defaults to the member account email. */
  to?: string;
  currency?: string;
}): Promise<boolean> {
  let to = input.to?.trim() ?? '';
  if (!to) {
    const user = await prisma.user.findUnique({
      where: { id: input.memberUserId },
      select: { email: true },
    });
    to = user?.email?.trim() ?? '';
  }
  if (!to) return false;
  const lang = input.entityId ? await clubAdminLanguage(input.entityId) : 'en';
  const t = PAY_LINK_EMAIL[lang];
  const amount = formatClubMoney(input.amountEur, input.currency);
  const entity = input.entityName.trim() || t.fallbackEntity;
  const description = localizePayLinkDescription(input.description, lang);
  await sendIonosEmail({
    to,
    subject: t.subject(amount, entity),
    text: `${t.asks(entity, amount)}\n${description}\n\n${t.payHere}: ${input.payUrl}`,
    html: `<p>${escapeHtml(t.asks(entity, amount)).replace(
      escapeHtml(amount),
      `<strong>${escapeHtml(amount)}</strong>`,
    )}</p>${description ? `<p>${escapeHtml(description)}</p>` : ''}<p><a href="${escapeHtml(
      input.payUrl,
    )}">${t.payNow}</a></p><p>${escapeHtml(input.payUrl)}</p>`,
  });
  return true;
}

/** Banner and logo used on the public club site, for the pay page. */
export async function memberPaymentBranding(entityId: string): Promise<{
  logoUrl: string | null;
  bannerUrl: string | null;
}> {
  const org = await findPublicOrg(entityId);
  if (!org) return { logoUrl: null, bannerUrl: null };
  const card = publicOrgCard(org);
  let bannerUrl = card.bannerUrl;
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ cover_path: string | null }>>(
      `SELECT cover_path FROM org_websites WHERE workspace_id = ? LIMIT 1`,
      entityId,
    );
    const cover = rows[0]?.cover_path?.trim();
    if (cover) bannerUrl = toMediaApiPath(cover);
  } catch {
    /* The website table is created when a club opens its site settings. */
  }
  return { logoUrl: card.logoUrl, bannerUrl };
}

/**
 * Club/team beneficiary name, IBAN and bank details for the Money Transfer form.
 * IBAN is taken from Shop bank-transfer details when present.
 */
export async function clubMoneyTransferInstructions(entityId: string): Promise<{
  beneficiaryName: string;
  iban: string;
  bankDetails: string;
}> {
  const org = await findPublicOrg(entityId);
  const beneficiaryName = (org ? publicOrgCard(org).name : '') || '';
  let bankDetails = '';
  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{ bankTransferDetails: string | null; bankTransferEnabled: number | boolean | null }>
    >(
      `SELECT bankTransferDetails, bankTransferEnabled FROM shop_settings
       WHERE workspaceId = ? LIMIT 1`,
      entityId,
    );
    bankDetails = String(rows[0]?.bankTransferDetails ?? '').trim();
  } catch {
    bankDetails = '';
  }
  const ibanMatch = bankDetails.match(/\b([A-Z]{2}\d{2}[A-Z0-9]{10,30})\b/i);
  return {
    beneficiaryName,
    iban: (ibanMatch?.[1] || '').toUpperCase(),
    bankDetails,
  };
}

