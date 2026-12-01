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

/** Gateways that can be connected by the club (Stripe, PayPal, Satispay). */
export type MemberGatewayProvider = 'stripe' | 'paypal' | 'satispay';

export type MemberOnlineProvider = MemberGatewayProvider | 'money_transfer';

export const MEMBER_ONLINE_PROVIDERS: MemberGatewayProvider[] = ['stripe', 'paypal', 'satispay'];

export function isMemberOnlineProvider(value: unknown): value is MemberGatewayProvider {
  return value === 'stripe' || value === 'paypal' || value === 'satispay';
}

export type MemberPaymentCredentials =
  | ActiveStripeCredentials
  | ActivePaypalCredentials
  | ActiveSatispayCredentials;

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

type StoredSettlement = { lines?: OnlineSettlementLine[]; receipt?: OnlineReceiptIntent | null };

/** Card/wallets → Stripe, PayPal → PayPal, blue bank methods → money-transfer module. */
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
  const provider: MemberOnlineProvider =
    row.provider === 'money_transfer'
      ? 'money_transfer'
      : isMemberOnlineProvider(row.provider)
        ? row.provider
        : 'stripe';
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
  if (allowChoice || payMode === PAY_BY_LINK_METHOD) return 'Pending by link sent';
  if (provider === 'paypal') return 'Pending by PayPal';
  if (provider === 'stripe') return 'Pending by Stripe';
  if (provider === 'satispay') return 'Pending by Satispay';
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
  const rows = await prisma.$queryRawUnsafe<Array<{ id: string; settlement_json: string | null }>>(
    `SELECT id, settlement_json FROM \`${TABLE}\` WHERE entity_id = ? AND status = 'pending' AND settlement_json IS NOT NULL`,
    entityId,
  );
  let cancelled = 0;
  for (const row of rows) {
    const lines = parseSettlement(row.settlement_json)?.lines ?? [];
    if (!lines.some((line) => wanted.has(line.recordId))) continue;
    await prisma.$executeRaw`
      UPDATE club_member_online_payments SET status = 'cancelled'
      WHERE id = ${row.id} AND status = 'pending'
    `;
    cancelled += 1;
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
  const stored = await loadStoredMemberPaymentMethods(payment.entityId);
  const siteMode = await getMemberPaymentMode();
  // Money Transfer is not a gateway: it has no club API credentials.
  if (provider === 'money_transfer') return null;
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
): Promise<MemberOnlineProvider[]> {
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
  if (provider === 'money_transfer') return PROVIDER_PAY_MODE.money_transfer;
  if (payMode && payMode !== PAY_BY_LINK_METHOD) return payModeLabel(payMode);
  return PROVIDER_PAY_MODE[provider];
}

/**
 * Writes the deadline payment after the member pays a link.
 * Stripe/PayPal: settle balances (+ receipt when Tax doc was ticked) immediately.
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
  let receiptNumberUsed = false;
  const paymentIds: string[] = [];
  let documentType = receipt?.documentType?.trim() || '';
  if (receipt && !documentType) {
    const { fetchTaxDocumentClubSettings } = await import('@/lib/club/otherSettingsReader');
    const settings = await fetchTaxDocumentClubSettings({
      userId: payment.createdByUserId,
      clubId: payment.entityId,
    }).catch(() => null);
    documentType = settings?.documentType || 'Tax receipt';
  }
  for (const line of lines) {
    if (!line.recordId || !(Number(line.amount) > 0) || !line.procedureType) continue;
    if (line.procedureType === 'expense') continue;
    try {
      const result = await procedureService.addPayment(ctx, line.procedureType, line.recordId, {
        amount: Number(line.amount),
        paymentDate:
          options?.moneyTransfer?.paymentDate ||
          line.paymentDate ||
          new Date().toISOString().slice(0, 10),
        notes: mtNote || line.description || payment.description || null,
        operatorId: line.operatorId || payment.createdByUserId,
        payMode: cashPayModeLabel(line.payMode, payment.provider),
        ...(line.paymentType ? { paymentType: line.paymentType } : {}),
        skipOperatorPassword: true,
        // Defer balance/receipt updates until the operator confirms the transfer.
        ...(external ? { deferSettlement: true } : {}),
        ...(!external && receipt
          ? {
              createReceipt: true,
              taxDoc: true,
              receiptDocumentType: documentType || undefined,
              // The number shown at Confirm was only a preview: the next free number of this
              // document type is taken now, so a desk payment in between cannot get the same one.
              receiptAnnotations: receipt.annotations || undefined,
              serviceName: receipt.serviceName || undefined,
            }
          : {}),
      });
      if (!external && receipt?.documentNumber) receiptNumberUsed = true;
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
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('exceeds remaining balance') || message.includes('Record not found')) continue;
      throw error;
    }
  }
  return paymentIds;
}

/** True when every settlement line still has enough open balance on the record. */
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

/** Member photo for the public money-transfer / pay page. */
export async function memberPayLinkPortrait(memberUserId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: memberUserId },
    select: { image: true, name: true },
  });
  return resolvePublicImageUrl(user?.image) || null;
}

/** Emails the pay link to the member's account address. Returns false when there is no email. */
const PAY_LINK_EMAIL = {
  en: {
    subject: (amount: string, entity: string) => `Payment of ${amount} to ${entity}`,
    asks: (entity: string, amount: string) => `${entity} asks you to pay ${amount}.`,
    payHere: 'Pay here',
    payNow: 'Pay now',
    fallbackEntity: 'the club',
  },
  it: {
    subject: (amount: string, entity: string) => `Pagamento di ${amount} a ${entity}`,
    asks: (entity: string, amount: string) => `${entity} ti chiede di pagare ${amount}.`,
    payHere: 'Paga qui',
    payNow: 'Paga ora',
    fallbackEntity: 'il club',
  },
} as const;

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
  const t = PAY_LINK_EMAIL[input.entityId ? await clubAdminLanguage(input.entityId) : 'en'];
  const amount = formatClubMoney(input.amountEur, input.currency);
  const entity = input.entityName.trim() || t.fallbackEntity;
  const description = input.description.trim();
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
