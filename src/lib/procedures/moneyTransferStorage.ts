import { prisma } from '@/lib/prisma';
import {
  moneyTransferArchiveNotes,
  type MoneyTransferListSummary,
  type StoredMoneyTransfer,
} from '@/lib/procedures/moneyTransferShared';

export type { MoneyTransferListSummary, StoredMoneyTransfer };
export { moneyTransferArchiveNotes, isMoneyTransferPayMode } from '@/lib/procedures/moneyTransferShared';

export type MoneyTransferPendingReceipt = {
  documentType?: string;
  documentNumber?: string;
  annotations?: string;
  serviceName?: string;
};

/** Full JSON blob on procedure_payments.moneyTransferJson (MT form + deferred flags). */
export type MoneyTransferEnvelope = StoredMoneyTransfer & {
  deferredSettlement?: boolean;
  pendingReceipt?: MoneyTransferPendingReceipt | null;
};

let columnReady: Promise<void> | null = null;

/** Late column on procedure_payments — same pattern as toBeVerified. */
export function ensureMoneyTransferColumn(): Promise<void> {
  columnReady ??= (async () => {
    const rows = await prisma.$queryRawUnsafe<{ n: bigint | number }[]>(
      `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'procedure_payments' AND COLUMN_NAME = 'moneyTransferJson'`,
    );
    if (Number(rows[0]?.n ?? 0) === 0) {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE `procedure_payments` ADD COLUMN `moneyTransferJson` LONGTEXT NULL',
      );
    }
  })().catch((error) => {
    columnReady = null;
    throw error;
  });
  return columnReady;
}

function text(value: unknown, max = 1000): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function normalizeMoneyTransfer(raw: unknown): StoredMoneyTransfer | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const senderName = text(o.senderName, 191);
  const iban = text(o.iban, 64);
  const croTrn = text(o.croTrn, 120);
  if (!senderName && !iban && !croTrn) return null;
  const photo = text(o.photoDataUrl, 6_000_000);
  return {
    senderName,
    beneficiaryName: text(o.beneficiaryName, 191),
    iban,
    bankName: text(o.bankName, 191),
    paymentDate: text(o.paymentDate, 32),
    croTrn,
    causal: text(o.causal, 1000),
    photoDataUrl: photo.startsWith('data:image/') ? photo : '',
  };
}

function normalizePendingReceipt(raw: unknown): MoneyTransferPendingReceipt | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const documentType = text(o.documentType, 80);
  const documentNumber = text(o.documentNumber, 80);
  const annotations = text(o.annotations, 2000);
  const serviceName = text(o.serviceName, 255);
  if (!documentType && !documentNumber && !annotations && !serviceName) return null;
  return {
    documentType: documentType || undefined,
    documentNumber: documentNumber || undefined,
    annotations: annotations || undefined,
    serviceName: serviceName || undefined,
  };
}

async function readRawEnvelope(paymentId: string): Promise<Record<string, unknown> | null> {
  await ensureMoneyTransferColumn();
  const rows = await prisma.$queryRawUnsafe<Array<{ moneyTransferJson: string | null }>>(
    'SELECT `moneyTransferJson` FROM `procedure_payments` WHERE `id` = ? LIMIT 1',
    paymentId,
  );
  const raw = rows[0]?.moneyTransferJson;
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function loadMoneyTransferEnvelope(
  paymentId: string,
): Promise<MoneyTransferEnvelope | null> {
  const raw = await readRawEnvelope(paymentId);
  if (!raw) return null;
  const details = normalizeMoneyTransfer(raw);
  if (!details) return null;
  return {
    ...details,
    deferredSettlement: Boolean(raw.deferredSettlement),
    pendingReceipt: normalizePendingReceipt(raw.pendingReceipt),
  };
}

export async function savePaymentMoneyTransfer(
  paymentId: string,
  details: StoredMoneyTransfer,
  extras?: {
    deferredSettlement?: boolean;
    pendingReceipt?: MoneyTransferPendingReceipt | null;
  },
): Promise<void> {
  await ensureMoneyTransferColumn();
  const previous = await readRawEnvelope(paymentId);
  const payload: MoneyTransferEnvelope = {
    ...details,
    deferredSettlement:
      extras?.deferredSettlement ?? Boolean(previous?.deferredSettlement),
    pendingReceipt:
      extras && 'pendingReceipt' in extras
        ? extras.pendingReceipt
        : normalizePendingReceipt(previous?.pendingReceipt),
  };
  await prisma.$executeRawUnsafe(
    'UPDATE `procedure_payments` SET `moneyTransferJson` = ? WHERE `id` = ?',
    JSON.stringify(payload),
    paymentId,
  );
}

export async function clearDeferredMoneyTransferFlags(paymentId: string): Promise<void> {
  const envelope = await loadMoneyTransferEnvelope(paymentId);
  if (!envelope) return;
  const { deferredSettlement: _d, pendingReceipt: _p, ...details } = envelope;
  await prisma.$executeRawUnsafe(
    'UPDATE `procedure_payments` SET `moneyTransferJson` = ? WHERE `id` = ?',
    JSON.stringify(details),
    paymentId,
  );
}

export async function loadPaymentMoneyTransfer(
  paymentId: string,
): Promise<StoredMoneyTransfer | null> {
  const envelope = await loadMoneyTransferEnvelope(paymentId);
  if (!envelope) return null;
  const { deferredSettlement: _d, pendingReceipt: _p, ...details } = envelope;
  return details;
}

/** Batch-load MT summaries for archive rows (no photo payloads). */
export async function loadMoneyTransferSummaries(
  paymentIds: string[],
): Promise<Map<string, MoneyTransferListSummary>> {
  const map = new Map<string, MoneyTransferListSummary>();
  if (paymentIds.length === 0) return map;
  await ensureMoneyTransferColumn();
  const placeholders = paymentIds.map(() => '?').join(', ');
  const rows = await prisma.$queryRawUnsafe<
    Array<{ id: string; moneyTransferJson: string | null }>
  >(
    `SELECT id, moneyTransferJson FROM procedure_payments
     WHERE moneyTransferJson IS NOT NULL AND id IN (${placeholders})`,
    ...paymentIds,
  );
  for (const row of rows) {
    if (!row.moneyTransferJson?.trim()) continue;
    try {
      const full = normalizeMoneyTransfer(JSON.parse(row.moneyTransferJson));
      if (!full) continue;
      map.set(row.id, {
        senderName: full.senderName,
        beneficiaryName: full.beneficiaryName,
        iban: full.iban,
        bankName: full.bankName,
        paymentDate: full.paymentDate,
        croTrn: full.croTrn,
        causal: full.causal,
        hasPhoto: Boolean(full.photoDataUrl),
      });
    } catch {
      /* ignore bad rows */
    }
  }
  return map;
}
