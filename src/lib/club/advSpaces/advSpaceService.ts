import { randomUUID } from 'crypto';
import { prisma } from '@/lib/prisma';
import {
  ADV_SPACE_PACKAGE_SIZES,
  DEFAULT_ADV_SPACE_SETTINGS,
  packageLabel,
  type AdvSpacePackageSetting,
  type AdvSpacePackageSize,
  type AdvSpacePurchase,
  type AdvSpacePurchaseStatus,
  type AdvSpaceSettings,
} from '@/lib/club/advSpaces/advSpaceConstants';

export class AdvSpaceError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

type Workspace = { kind: 'club' | 'team'; id: string };

let tablesReady = false;

async function ensureAdvSpaceTables(): Promise<void> {
  if (tablesReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS adv_space_settings (
      id TINYINT NOT NULL PRIMARY KEY DEFAULT 1,
      purchase_html MEDIUMTEXT NULL,
      packages_json TEXT NOT NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS adv_space_purchases (
      id VARCHAR(191) NOT NULL,
      workspace_kind VARCHAR(10) NOT NULL,
      workspace_id VARCHAR(191) NOT NULL,
      spaces INT NOT NULL,
      days INT NOT NULL,
      cost DECIMAL(12,2) NOT NULL DEFAULT 0,
      date_start DATE NOT NULL,
      date_end DATE NOT NULL,
      active TINYINT(1) NOT NULL DEFAULT 1,
      deadlines_count INT NOT NULL DEFAULT 1,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY adv_space_purchases_ws_idx (workspace_kind, workspace_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS adv_space_purchase_payments (
      id VARCHAR(191) NOT NULL,
      purchase_id VARCHAR(191) NOT NULL,
      amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      amount_paid DECIMAL(12,2) NOT NULL DEFAULT 0,
      due_date DATE NOT NULL,
      paid_at DATE NULL,
      pay_mode VARCHAR(64) NOT NULL DEFAULT '',
      operator_username VARCHAR(191) NOT NULL DEFAULT '',
      annotations TEXT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY adv_space_purchase_payments_purchase_idx (purchase_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  tablesReady = true;
}

function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function dbYmd(value: Date | string | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function money(value: unknown): number {
  const n = Math.round(Number(value) * 100) / 100;
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

function parsePackages(raw: unknown): AdvSpacePackageSetting[] {
  let list: unknown[] = [];
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw) as unknown[];
    } catch {
      list = [];
    }
  } else if (Array.isArray(raw)) {
    list = raw;
  }
  const bySpaces = new Map<number, AdvSpacePackageSetting>();
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const spaces = Math.round(Number(r.spaces));
    if (!ADV_SPACE_PACKAGE_SIZES.includes(spaces as AdvSpacePackageSize)) continue;
    bySpaces.set(spaces, {
      spaces: spaces as AdvSpacePackageSize,
      enabled: r.enabled !== false,
      days: Math.min(9999, Math.max(1, Math.round(Number(r.days)) || 365)),
      cost: money(r.cost),
      maxDeadlines: Math.min(
        9,
        Math.max(1, Math.round(Number(r.maxDeadlines ?? r.max_deadlines)) || 3),
      ),
    });
  }
  return ADV_SPACE_PACKAGE_SIZES.map(
    (spaces) =>
      bySpaces.get(spaces) ?? {
        spaces,
        enabled: true,
        days: 365,
        cost: 0,
        maxDeadlines: 3,
      },
  );
}

export async function getAdvSpaceSettings(): Promise<AdvSpaceSettings> {
  await ensureAdvSpaceTables();
  const rows = await prisma.$queryRawUnsafe<
    Array<{ purchase_html: string | null; packages_json: string | null }>
  >(`SELECT purchase_html, packages_json FROM adv_space_settings WHERE id = 1 LIMIT 1`);
  const row = rows[0];
  if (!row) return { ...DEFAULT_ADV_SPACE_SETTINGS, packages: [...DEFAULT_ADV_SPACE_SETTINGS.packages] };
  return {
    packages: parsePackages(row.packages_json),
    purchaseHtml: typeof row.purchase_html === 'string' ? row.purchase_html : '',
  };
}

export async function saveAdvSpaceSettings(input: Partial<AdvSpaceSettings>): Promise<AdvSpaceSettings> {
  await ensureAdvSpaceTables();
  const current = await getAdvSpaceSettings();
  const next: AdvSpaceSettings = {
    packages: input.packages ? parsePackages(input.packages) : current.packages,
    purchaseHtml:
      typeof input.purchaseHtml === 'string' ? input.purchaseHtml.slice(0, 200_000) : current.purchaseHtml,
  };
  await prisma.$executeRawUnsafe(
    `INSERT INTO adv_space_settings (id, purchase_html, packages_json, updated_at)
     VALUES (1, ?, ?, ?)
     ON DUPLICATE KEY UPDATE purchase_html = VALUES(purchase_html),
       packages_json = VALUES(packages_json), updated_at = VALUES(updated_at)`,
    next.purchaseHtml,
    JSON.stringify(next.packages),
    new Date(),
  );
  return next;
}

function purchaseStatus(
  dateEnd: string,
  active: boolean,
  rest: number,
  amountPaid: number,
): AdvSpacePurchaseStatus {
  if (!active) return 'disabled';
  if (dateEnd < todayYmd()) return 'expired';
  if (rest > 0.005 && amountPaid <= 0.005) return 'pending';
  return 'active';
}

type PurchaseRow = {
  id: string;
  workspace_kind: string;
  workspace_id: string;
  spaces: number;
  days: number;
  cost: unknown;
  date_start: Date | string;
  date_end: Date | string;
  active: number | boolean;
  deadlines_count: number;
  created_at: Date | string;
};

type PaymentAgg = { purchase_id: string; paid_sum: unknown };

async function mapPurchases(rows: PurchaseRow[]): Promise<AdvSpacePurchase[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  const paidRows = await prisma.$queryRawUnsafe<PaymentAgg[]>(
    `SELECT purchase_id, COALESCE(SUM(amount_paid), 0) AS paid_sum
     FROM adv_space_purchase_payments
     WHERE purchase_id IN (${placeholders})
     GROUP BY purchase_id`,
    ...ids,
  );
  const paidMap = new Map(paidRows.map((r) => [r.purchase_id, money(r.paid_sum)]));
  return rows.map((r) => {
    const cost = money(r.cost);
    const amountPaid = paidMap.get(r.id) ?? 0;
    const rest = Math.max(0, Math.round((cost - amountPaid) * 100) / 100);
    const dateEnd = dbYmd(r.date_end);
    const active = Boolean(Number(r.active));
    return {
      id: r.id,
      workspaceKind: r.workspace_kind === 'team' ? 'team' : 'club',
      workspaceId: r.workspace_id,
      spaces: Number(r.spaces) || 0,
      days: Number(r.days) || 0,
      cost,
      dateStart: dbYmd(r.date_start),
      dateEnd,
      active,
      deadlinesCount: Number(r.deadlines_count) || 1,
      amountPaid,
      rest,
      status: purchaseStatus(dateEnd, active, rest, amountPaid),
      createdAt: dbYmd(r.created_at),
    };
  });
}

export async function listAdvSpacePurchases(ws: Workspace): Promise<AdvSpacePurchase[]> {
  await ensureAdvSpaceTables();
  const rows = await prisma.$queryRawUnsafe<PurchaseRow[]>(
    `SELECT * FROM adv_space_purchases
     WHERE workspace_kind = ? AND workspace_id = ?
     ORDER BY date_start DESC, created_at DESC`,
    ws.kind,
    ws.id,
  );
  return mapPurchases(rows);
}

export async function listAllAdvSpacePurchases(): Promise<AdvSpacePurchase[]> {
  await ensureAdvSpaceTables();
  const rows = await prisma.$queryRawUnsafe<PurchaseRow[]>(
    `SELECT * FROM adv_space_purchases ORDER BY created_at DESC LIMIT 2000`,
  );
  return mapPurchases(rows);
}

/**
 * Display capacity = SUM of spaces from purchases that are:
 * active + not expired + fully paid (Paid >= Cost).
 * Unpaid packages never unlock carousel slots even if Activation is ON.
 */
export async function getActiveAdvSpaceCapacity(ws: Workspace): Promise<number> {
  const items = await listAdvSpacePurchases(ws);
  const today = todayYmd();
  let total = 0;
  for (const p of items) {
    if (!p.active) continue;
    if (p.dateEnd < today) continue;
    if (p.rest > 0.005) continue;
    total += Math.max(0, p.spaces);
  }
  return total;
}

export type PurchaseAdvSpaceInput = {
  spaces: number;
  /** Number of payment installments (1–12). */
  deadlinesCount?: number;
};

/**
 * Club buys ADV capacity from Movesbook.
 * Creates purchase + OUT installment deadlines (Advertising / Purchase ADV spaces).
 * Does NOT touch org_sponsors CRM.
 */
export async function purchaseAdvSpace(
  ws: Workspace,
  input: PurchaseAdvSpaceInput,
): Promise<AdvSpacePurchase> {
  await ensureAdvSpaceTables();
  const settings = await getAdvSpaceSettings();
  const spaces = Math.round(Number(input.spaces));
  const pkg = settings.packages.find((p) => p.spaces === spaces && p.enabled);
  if (!pkg) throw new AdvSpaceError('This ADV package is not available', 400);

  const maxDeadlines = Math.min(9, Math.max(1, Math.round(Number(pkg.maxDeadlines)) || 3));
  const deadlinesCount = Math.min(
    maxDeadlines,
    Math.max(1, Math.round(Number(input.deadlinesCount)) || 1),
  );
  const dateStart = todayYmd();
  const dateEnd = addDaysYmd(dateStart, pkg.days);
  const id = randomUUID();
  const installment = Math.round((pkg.cost / deadlinesCount) * 100) / 100;
  let allocated = 0;

  await prisma.$executeRawUnsafe(
    `INSERT INTO adv_space_purchases
       (id, workspace_kind, workspace_id, spaces, days, cost, date_start, date_end, active, deadlines_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    id,
    ws.kind,
    ws.id,
    pkg.spaces,
    pkg.days,
    pkg.cost,
    dateStart,
    dateEnd,
    deadlinesCount,
  );

  for (let i = 0; i < deadlinesCount; i += 1) {
    const isLast = i === deadlinesCount - 1;
    const amount = isLast ? Math.round((pkg.cost - allocated) * 100) / 100 : installment;
    allocated = Math.round((allocated + amount) * 100) / 100;
    const due = addDaysYmd(dateStart, Math.round((pkg.days * i) / deadlinesCount));
    await prisma.$executeRawUnsafe(
      `INSERT INTO adv_space_purchase_payments
         (id, purchase_id, amount, amount_paid, due_date)
       VALUES (?, ?, ?, 0, ?)`,
      randomUUID(),
      id,
      amount,
      due,
    );
  }

  const list = await listAdvSpacePurchases(ws);
  const created = list.find((p) => p.id === id);
  if (!created) throw new AdvSpaceError('Could not create the ADV purchase', 500);
  return created;
}

/** First unpaid installment of a purchase (for PayPal/Stripe / pay-later mail). */
export async function getFirstUnpaidAdvPayment(
  ws: Workspace,
  purchaseId: string,
): Promise<{ paymentId: string; amount: number; dueDate: string; spaces: number } | null> {
  await ensureAdvSpaceTables();
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      amount: unknown;
      amount_paid: unknown;
      due_date: Date | string;
      spaces: number;
      workspace_kind: string;
      workspace_id: string;
    }>
  >(
    `SELECT p.id, p.amount, p.amount_paid, p.due_date, a.spaces, a.workspace_kind, a.workspace_id
     FROM adv_space_purchase_payments p
     INNER JOIN adv_space_purchases a ON a.id = p.purchase_id
     WHERE p.purchase_id = ?
     ORDER BY p.due_date ASC, p.created_at ASC`,
    purchaseId,
  );
  const row = rows.find(
    (r) =>
      r.workspace_kind === ws.kind &&
      r.workspace_id === ws.id &&
      money(r.amount) - money(r.amount_paid) > 0.005,
  );
  if (!row) return null;
  return {
    paymentId: row.id,
    amount: Math.round((money(row.amount) - money(row.amount_paid)) * 100) / 100,
    dueDate: dbYmd(row.due_date),
    spaces: Number(row.spaces) || 0,
  };
}

/**
 * Create a club_member_online_payments row that settles an ADV installment when paid.
 * Returns the public /pay/club/{id} path segment id.
 */
export async function createAdvSpaceOnlinePayLink(input: {
  ws: Workspace;
  purchaseId: string;
  userId: string;
  entityName: string;
  memberName: string;
  provider?: 'paypal' | 'stripe';
  allowChoice?: boolean;
}): Promise<{ onlinePaymentId: string; amountEur: number; description: string }> {
  const unpaid = await getFirstUnpaidAdvPayment(input.ws, input.purchaseId);
  if (!unpaid) throw new AdvSpaceError('No unpaid ADV installment', 400);
  const { createMemberOnlinePayment } = await import('@/lib/club/memberOnlinePayments');
  const description = `Purchase ADV spaces — ${packageLabel(unpaid.spaces)}`;
  const payment = await createMemberOnlinePayment({
    entityId: input.ws.id,
    entityName: input.entityName,
    memberUserId: input.userId,
    memberName: input.memberName,
    createdByUserId: input.userId,
    provider: input.provider || 'paypal',
    allowChoice: input.allowChoice !== false,
    amountEur: unpaid.amount,
    description,
    settlement: [
      {
        procedureType: 'adv_space_purchase',
        recordId: unpaid.paymentId,
        amount: unpaid.amount,
        payMode: 'pay_by_link',
        operatorId: input.userId,
        paymentDate: todayYmd(),
        description,
      },
    ],
    receipt: {
      documentType: 'Tax receipt',
      serviceName: description,
      annotations: `ADV purchase ${input.purchaseId}`,
    },
  });
  return { onlinePaymentId: payment.id, amountEur: unpaid.amount, description };
}

export async function setAdvSpacePurchaseActive(
  ws: Workspace,
  purchaseId: string,
  active: boolean,
): Promise<AdvSpacePurchase> {
  await ensureAdvSpaceTables();
  const result = await prisma.$executeRawUnsafe(
    `UPDATE adv_space_purchases SET active = ? WHERE id = ? AND workspace_kind = ? AND workspace_id = ?`,
    active ? 1 : 0,
    purchaseId,
    ws.kind,
    ws.id,
  );
  void result;
  const list = await listAdvSpacePurchases(ws);
  const row = list.find((p) => p.id === purchaseId);
  if (!row) throw new AdvSpaceError('ADV purchase not found', 404);
  return row;
}

/**
 * Pay an ADV purchase installment.
 * Cost (amount) stays fixed; amount_paid increases; rest = amount - amount_paid.
 */
export async function settleAdvSpacePayment(
  ws: Workspace,
  paymentId: string,
  input: { paidAmount: number; payMode: string; operatorUsername?: string; paymentDate?: string },
): Promise<void> {
  await ensureAdvSpaceTables();
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      purchase_id: string;
      amount: unknown;
      amount_paid: unknown;
      workspace_kind: string;
      workspace_id: string;
    }>
  >(
    `SELECT p.id, p.purchase_id, p.amount, p.amount_paid, a.workspace_kind, a.workspace_id
     FROM adv_space_purchase_payments p
     INNER JOIN adv_space_purchases a ON a.id = p.purchase_id
     WHERE p.id = ? LIMIT 1`,
    paymentId,
  );
  const row = rows[0];
  if (!row || row.workspace_kind !== ws.kind || row.workspace_id !== ws.id) {
    throw new AdvSpaceError('Payment not found', 404);
  }
  const cost = money(row.amount);
  const alreadyPaid = money(row.amount_paid);
  const payMore = money(input.paidAmount);
  if (payMore <= 0) throw new AdvSpaceError('Enter the amount paid', 400);
  const nextPaid = Math.min(cost, Math.round((alreadyPaid + payMore) * 100) / 100);
  const payMode = String(input.payMode || '').trim().slice(0, 64);
  if (!payMode) throw new AdvSpaceError('Select the payment method', 400);
  const paymentDate = (input.paymentDate || todayYmd()).slice(0, 10);
  await prisma.$executeRawUnsafe(
    `UPDATE adv_space_purchase_payments
     SET amount_paid = ?, paid_at = ?, pay_mode = ?, operator_username = ?
     WHERE id = ?`,
    nextPaid,
    nextPaid >= cost - 0.001 ? paymentDate : alreadyPaid > 0 ? paymentDate : paymentDate,
    payMode,
    String(input.operatorUsername || '').slice(0, 191),
    paymentId,
  );
}

/** OUT deadlines for Archive of Deadlines (Advertising / Purchase ADV spaces). */
export async function listAdvSpaceArchiveDeadlines(ws: Workspace): Promise<Record<string, unknown>[]> {
  await ensureAdvSpaceTables();
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      payment_id: string;
      purchase_id: string;
      spaces: number;
      amount: unknown;
      amount_paid: unknown;
      due_date: Date | string;
      paid_at: Date | string | null;
      operator_username: string | null;
    }>
  >(
    `SELECT p.id AS payment_id, a.id AS purchase_id, a.spaces,
            p.amount, p.amount_paid, p.due_date, p.paid_at, p.operator_username
     FROM adv_space_purchase_payments p
     INNER JOIN adv_space_purchases a ON a.id = p.purchase_id
     WHERE a.workspace_kind = ? AND a.workspace_id = ?
     ORDER BY p.due_date DESC`,
    ws.kind,
    ws.id,
  );
  return rows.map((r) => {
    const amount = money(r.amount);
    const paid = money(r.amount_paid);
    return {
      id: `adv-dl-${r.payment_id}`,
      name: packageLabel(r.spaces),
      typology: 'Advertising',
      procedureType: 'adv_space_purchase',
      direction: 'OUT',
      service: 'Purchase ADV spaces',
      detail: 'Purchase ADV spaces',
      insertDate: dbYmd(r.due_date),
      expirationDate: dbYmd(r.due_date),
      value: amount,
      paid,
      rest: Math.max(0, Math.round((amount - paid) * 100) / 100),
      casual: packageLabel(r.spaces),
      operator: r.operator_username || '',
      advPurchaseId: r.purchase_id,
      advPaymentId: r.payment_id,
    };
  });
}

/** Admin products-purchased / deadlines — all club ADV buys (not org_sponsors). */
export async function listAllAdvSpacePurchasesForAdmin(): Promise<
  Array<
    AdvSpacePurchase & {
      workspaceLabel: string;
      product: 'Advertising';
      description: string;
    }
  >
> {
  await ensureAdvSpaceTables();
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      workspace_kind: string;
      workspace_id: string;
      spaces: number;
      days: number;
      cost: unknown;
      date_start: Date | string;
      date_end: Date | string;
      active: number | boolean;
      deadlines_count: number;
      created_at: Date | string;
      club_name: string | null;
      team_name: string | null;
    }>
  >(
    `SELECT a.id, a.workspace_kind, a.workspace_id, a.spaces, a.days, a.cost,
            a.date_start, a.date_end, a.active, a.deadlines_count, a.created_at,
            c.name AS club_name, t.name AS team_name
     FROM adv_space_purchases a
     LEFT JOIN clubs_new c ON a.workspace_kind = 'club' AND c.id = a.workspace_id
     LEFT JOIN teams_new t ON a.workspace_kind = 'team' AND t.id = a.workspace_id
     ORDER BY a.created_at DESC`,
  );
  const paidMap = new Map<string, number>();
  if (rows.length) {
    const sums = await prisma.$queryRawUnsafe<
      Array<{ purchase_id: string; paid_sum: unknown }>
    >(
      `SELECT purchase_id, COALESCE(SUM(amount_paid), 0) AS paid_sum
       FROM adv_space_purchase_payments
       GROUP BY purchase_id`,
    );
    for (const s of sums) paidMap.set(s.purchase_id, money(s.paid_sum));
  }
  const today = todayYmd();
  return rows.map((r) => {
    const cost = money(r.cost);
    const amountPaid = paidMap.get(r.id) ?? 0;
    const rest = Math.max(0, Math.round((cost - amountPaid) * 100) / 100);
    const dateEnd = dbYmd(r.date_end);
    const active = Boolean(r.active);
    let status: AdvSpacePurchaseStatus = 'pending';
    if (!active) status = 'disabled';
    else if (dateEnd < today) status = 'expired';
    else if (rest <= 0.001) status = 'active';
    else status = amountPaid > 0 ? 'active' : 'pending';
    const kind = r.workspace_kind === 'team' ? 'team' : 'club';
    return {
      id: r.id,
      workspaceKind: kind,
      workspaceId: r.workspace_id,
      spaces: Number(r.spaces) || 0,
      days: Number(r.days) || 0,
      cost,
      dateStart: dbYmd(r.date_start),
      dateEnd,
      active,
      deadlinesCount: Number(r.deadlines_count) || 1,
      amountPaid,
      rest,
      status,
      createdAt:
        r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      workspaceLabel: (kind === 'team' ? r.team_name : r.club_name) || r.workspace_id,
      product: 'Advertising' as const,
      description: packageLabel(Number(r.spaces) || 0),
    };
  });
}

/** Admin Archive of Deadlines — ADV installments clubs owe Movesbook (OUT). */
export async function listAllAdvSpaceDeadlinesForAdmin(): Promise<
  Array<{
    id: string;
    fullName: string;
    username: string;
    typologyLabel: string;
    detail: string;
    amountEur: number;
    paidEur: number;
    restEur: number;
    dueDate: string;
    createdAt: string;
    paidAt: string | null;
    payMode: string | null;
    operator: string | null;
    notes: string;
    overdue: boolean;
  }>
> {
  await ensureAdvSpaceTables();
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      payment_id: string;
      spaces: number;
      amount: unknown;
      amount_paid: unknown;
      due_date: Date | string;
      paid_at: Date | string | null;
      pay_mode: string | null;
      operator_username: string | null;
      created_at: Date | string;
      club_name: string | null;
      team_name: string | null;
      workspace_kind: string;
    }>
  >(
    `SELECT p.id AS payment_id, a.spaces, p.amount, p.amount_paid, p.due_date, p.paid_at,
            p.pay_mode, p.operator_username, p.created_at, a.workspace_kind,
            c.name AS club_name, t.name AS team_name
     FROM adv_space_purchase_payments p
     INNER JOIN adv_space_purchases a ON a.id = p.purchase_id
     LEFT JOIN clubs_new c ON a.workspace_kind = 'club' AND c.id = a.workspace_id
     LEFT JOIN teams_new t ON a.workspace_kind = 'team' AND t.id = a.workspace_id
     ORDER BY p.due_date DESC`,
  );
  const today = todayYmd();
  return rows.map((r) => {
    const amount = money(r.amount);
    const paid = money(r.amount_paid);
    const rest = Math.max(0, Math.round((amount - paid) * 100) / 100);
    const due = dbYmd(r.due_date);
    const label =
      (r.workspace_kind === 'team' ? r.team_name : r.club_name) || 'Club/Team';
    return {
      id: `adv-admin-${r.payment_id}`,
      fullName: label,
      username: '',
      typologyLabel: 'Advertising',
      detail: `Purchase ADV spaces — ${packageLabel(r.spaces)}`,
      amountEur: amount,
      paidEur: paid,
      restEur: rest,
      dueDate: due,
      createdAt:
        r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      paidAt: r.paid_at ? dbYmd(r.paid_at) : null,
      payMode: r.pay_mode,
      operator: r.operator_username || '',
      notes: packageLabel(r.spaces),
      overdue: rest > 0.001 && due < today,
    };
  });
}

/** OUT cash rows for movement_cash_details. */
export async function listAdvSpaceArchiveCash(ws: Workspace): Promise<Record<string, unknown>[]> {
  await ensureAdvSpaceTables();
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      payment_id: string;
      purchase_id: string;
      spaces: number;
      amount_paid: unknown;
      paid_at: Date | string;
      pay_mode: string | null;
      operator_username: string | null;
    }>
  >(
    `SELECT p.id AS payment_id, a.id AS purchase_id, a.spaces,
            p.amount_paid, p.paid_at, p.pay_mode, p.operator_username
     FROM adv_space_purchase_payments p
     INNER JOIN adv_space_purchases a ON a.id = p.purchase_id
     WHERE a.workspace_kind = ? AND a.workspace_id = ? AND p.amount_paid > 0 AND p.paid_at IS NOT NULL
     ORDER BY p.paid_at DESC`,
    ws.kind,
    ws.id,
  );
  return rows.map((r) => {
    const paid = money(r.amount_paid);
    return {
      id: `adv-cash-${r.payment_id}`,
      name: packageLabel(r.spaces),
      typology: 'Advertising',
      service: 'Purchase ADV spaces',
      insertDate: dbYmd(r.paid_at),
      paid,
      value: paid,
      rest: 0,
      direction: 'OUT',
      payMod: r.pay_mode || '-',
      casual: `Purchase ADV spaces — ${packageLabel(r.spaces)}`,
      operator: r.operator_username || '',
      advPurchaseId: r.purchase_id,
      advPaymentId: r.payment_id,
    };
  });
}
