import { prisma } from '@/lib/prisma';
import { findExistingTable } from '@/lib/club/legacyTableLookup';
import { ProcedureRecordStatus, type Prisma } from '@prisma/client';

const CREDIT_TABLES = ['insert_credits', 'insert_credit'];
const CREDIT_DETAIL_TABLES = ['insert_credit_details', 'insert_credit_detail'];

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

async function insertCreditHistoricalRow(
  clubId: string,
  memberId: string,
  amount: number,
  operatorId?: string | null,
  description?: string | null,
  section: string = 'Credit loaded',
): Promise<void> {
  const table = await findExistingTable(['insert_credit']);
  if (!table) return;

  const columns = await prisma.$queryRawUnsafe<{ Field: string }[]>(
    `SHOW COLUMNS FROM \`${table}\``,
  );
  const available = new Set(columns.map((column) => column.Field));
  const pick = (candidates: readonly string[]) =>
    candidates.find((candidate) => available.has(candidate)) ?? null;
  const memberColumn = pick(['user_id', 'member_id', 'memberId']);
  const clubColumn = pick(['club_id', 'clubId']);
  if (!memberColumn) return;

  const valueColumn = pick([
    'value_in',
    'valueIn',
    'pay',
    'credit_available',
    'creditAvailable',
    'value',
  ]);
  const operatorColumn = pick(['operator_id', 'operatorId']);
  const descriptionColumn = pick([
    'description',
    'annotations',
    'last_annotations',
    'lastAnnotations',
  ]);
  const typologyColumn = pick(['typology', 'type', 'type_cat', 'typeCat']);
  const sectionColumn = pick([
    'section_course',
    'sectionCourse',
    'section',
    'course',
    'sector',
  ]);
  const categoryColumn = pick(['category']);
  const dateColumn = pick([
    'created',
    'modified',
    'insert_date',
    'insertDate',
    'date',
  ]);

  const values: Record<string, unknown> = {
    [memberColumn]: memberId,
    ...(clubColumn ? { [clubColumn]: clubId } : {}),
    ...(valueColumn ? { [valueColumn]: amount } : {}),
    ...(operatorColumn ? { [operatorColumn]: operatorId ?? null } : {}),
    ...(descriptionColumn
      ? { [descriptionColumn]: description?.trim() || null }
      : {}),
    ...(typologyColumn ? { [typologyColumn]: 'Credit voucher' } : {}),
    ...(sectionColumn ? { [sectionColumn]: section } : {}),
    ...(categoryColumn ? { [categoryColumn]: 'Credit' } : {}),
  };
  const insertColumns = Object.keys(values);
  const placeholders = insertColumns.map((column) =>
    column === dateColumn ? 'NOW()' : '?',
  );
  const params = insertColumns
    .filter((column) => column !== dateColumn)
    .map((column) => values[column]);
  if (dateColumn && !insertColumns.includes(dateColumn)) {
    insertColumns.push(dateColumn);
    placeholders.push('NOW()');
  }

  await prisma.$executeRawUnsafe(
    `INSERT INTO \`${table}\` (${insertColumns.join(', ')})
     VALUES (${placeholders.join(', ')})`,
    ...params,
  );
}

export async function trackCreditVoucherPurchase(
  clubId: string,
  memberId: string,
  amount: number,
  operatorId: string,
  description?: string | null,
): Promise<void> {
  const creditAmount = roundMoney(amount);
  if (!(creditAmount > 0)) return;

  const now = new Date();
  const recordDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  await prisma.$transaction(async (tx) => {
    const procedureType = await tx.procedureType.upsert({
      where: { code: 'member_debt' },
      update: { isActive: true },
      create: {
        code: 'member_debt',
        name: 'Member Debt',
        description: 'Credit voucher purchase',
        isActive: true,
      },
    });

    const record = await tx.procedureRecord.create({
      data: {
        procedureTypeId: procedureType.id,
        clubId,
        memberId,
        operatorId,
        totalAmount: creditAmount,
        paidAmount: creditAmount,
        balanceAmount: 0,
        recordDate,
        dueDate: recordDate,
        notes: description?.trim() || 'Credit voucher added',
        metadata: {
          debtLabel: 'Credit voucher',
          typologyName: 'Credit voucher',
          creditVoucherPurchase: true,
          creditVoucherAmount: creditAmount,
          description: description?.trim() || null,
        },
        status: ProcedureRecordStatus.ACTIVE,
      },
    });

    const payment = await tx.procedurePayment.create({
      data: {
        procedureRecordId: record.id,
        amount: creditAmount,
        balanceAfter: 0,
        paymentDate: recordDate,
        operatorId,
        payMode: 'cash',
        notes: description?.trim() || 'Credit voucher added',
      },
    });

    const latest = await tx.procedureReceipt.count({
      where: { clubId, documentType: 'Invoice' },
    });
    await tx.procedureReceipt.create({
      data: {
        procedureRecordId: record.id,
        procedurePaymentId: payment.id,
        clubId,
        memberId,
        operatorId,
        documentType: 'Invoice',
        documentNumber: String(latest + 1),
        amount: creditAmount,
        paymentAmount: creditAmount,
        annotations: description?.trim() || 'Credit voucher added',
        serviceName: 'Credit voucher',
        receiptDate: recordDate,
      },
    });
  });
}

export async function getInsertCreditBalance(
  clubId: string,
  memberId: string,
): Promise<number> {
  const creditTable = await findExistingTable(CREDIT_TABLES);
  if (!creditTable) return 0;

  const rows = await prisma.$queryRawUnsafe<
    { credit_available: string | number | null; last_annotations: string | number | null }[]
  >(
    `SELECT credit_available, last_annotations FROM \`${creditTable}\`
     WHERE club_id = ? AND user_id = ? LIMIT 1`,
    clubId,
    memberId,
  );

  const row = rows[0];
  if (!row) return 0;
  return Math.max(0, num(row.last_annotations ?? row.credit_available));
}

export async function createInsertCredit(
  clubId: string,
  memberId: string,
  amount: number,
  operatorId?: string | null,
  description?: string | null,
): Promise<number> {
  const creditAmount = roundMoney(amount);
  if (!(creditAmount > 0)) throw new Error('Credit amount must be greater than 0');

  const creditTable = await findExistingTable(CREDIT_TABLES);
  const detailTable = await findExistingTable(CREDIT_DETAIL_TABLES);
  if (!creditTable) throw new Error('Credit voucher table is unavailable');

  const rows = await prisma.$queryRawUnsafe<
    { id: bigint | number; last_annotations: string | number | null; credit_available: string | number | null }[]
  >(
    `SELECT id, last_annotations, credit_available FROM \`${creditTable}\`
     WHERE club_id = ? AND user_id = ? LIMIT 1`,
    clubId,
    memberId,
  );

  const row = rows[0];
  if (row) {
    const lastAvailable = num(row.last_annotations ?? row.credit_available);
    const available = roundMoney(lastAvailable + creditAmount);
    await prisma.$executeRawUnsafe(
      `UPDATE \`${creditTable}\`
       SET last_annotations = ?, credit_available = ?, pay = ?, operator_id = ?, modified = NOW()
       WHERE id = ?`,
      available,
      available,
      creditAmount,
      operatorId ?? null,
      row.id,
    );
    if (detailTable) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO \`${detailTable}\` (credit_id, last_current_available, total_current_available, created, modified)
         VALUES (?, ?, ?, NOW(), NOW())`,
        row.id,
        lastAvailable,
        available,
      );
    }
    await insertCreditHistoricalRow(
      clubId,
      memberId,
      creditAmount,
      operatorId,
      description,
    );
    return available;
  }

  const columns = await prisma.$queryRawUnsafe<{ Field: string }[]>(
    `SHOW COLUMNS FROM \`${creditTable}\``,
  );
  const availableColumns = new Set(columns.map((column) => column.Field));
  const insertValues: Record<string, unknown> = {
    club_id: clubId,
    user_id: memberId,
    credit_available: creditAmount,
    last_annotations: creditAmount,
    pay: creditAmount,
    operator_id: operatorId ?? null,
    created: null,
    modified: null,
  };
  const insertColumns = Object.keys(insertValues).filter((column) =>
    availableColumns.has(column),
  );
  if (!insertColumns.includes('club_id') || !insertColumns.includes('user_id')) {
    throw new Error('Credit voucher table columns are not supported');
  }
  const placeholders = insertColumns.map((column) =>
    column === 'created' || column === 'modified' ? 'NOW()' : '?',
  );
  const params = insertColumns
    .filter((column) => column !== 'created' && column !== 'modified')
    .map((column) => insertValues[column]);
  await prisma.$executeRawUnsafe(
    `INSERT INTO \`${creditTable}\` (${insertColumns.join(', ')})
     VALUES (${placeholders.join(', ')})`,
    ...params,
  );

  const insertedRows = await prisma.$queryRawUnsafe<{ id: bigint | number }[]>(
    `SELECT id FROM \`${creditTable}\`
     WHERE club_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1`,
    clubId,
    memberId,
  );
  const insertedId = insertedRows[0]?.id;
  if (insertedId && detailTable) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO \`${detailTable}\` (credit_id, last_current_available, total_current_available, created, modified)
       VALUES (?, ?, ?, NOW(), NOW())`,
      insertedId,
      0,
      creditAmount,
    );
  }
  await insertCreditHistoricalRow(
    clubId,
    memberId,
    creditAmount,
    operatorId,
    description,
  );
  return creditAmount;
}

async function applyInsertCreditPayment(
  clubId: string,
  memberId: string,
  amount: number,
  operatorId?: string | null,
  tx?: Prisma.TransactionClient,
): Promise<number> {
  if (amount <= 0) return 0;

  const client = tx ?? prisma;
  const creditTable = await findExistingTable(CREDIT_TABLES);
  const detailTable = await findExistingTable(CREDIT_DETAIL_TABLES);
  if (!creditTable) return 0;

  const rows = await client.$queryRawUnsafe<
    { id: bigint | number; last_annotations: string | number | null; credit_available: string | number | null }[]
  >(
    `SELECT id, last_annotations, credit_available FROM \`${creditTable}\`
     WHERE club_id = ? AND user_id = ? LIMIT 1`,
    clubId,
    memberId,
  );

  const row = rows[0];
  if (!row) return 0;

  const lastAvailable = num(row.last_annotations ?? row.credit_available);
  const applied = Math.min(lastAvailable, amount);
  const remaining = Math.max(0, lastAvailable - applied);

  await client.$executeRawUnsafe(
    `UPDATE \`${creditTable}\`
     SET last_annotations = ?, credit_available = ?, pay = ?, operator_id = ?, modified = NOW()
     WHERE id = ?`,
    remaining,
    remaining,
    applied,
    operatorId ?? null,
    row.id,
  );

  if (detailTable) {
    await client.$executeRawUnsafe(
      `INSERT INTO \`${detailTable}\` (credit_id, last_current_available, total_current_available, created, modified)
       VALUES (?, ?, ?, NOW(), NOW())`,
      row.id,
      lastAvailable,
      remaining,
    );
  }

  await insertCreditHistoricalRow(
    clubId,
    memberId,
    -applied,
    operatorId,
    'Credit voucher used for payment',
    'Credit used',
  );

  return applied;
}

/** PHP card-mode legacy behavior: deduct the requested amount from the voucher pool. */
export async function applyCardCreditPayment(
  clubId: string,
  memberId: string,
  amount: number,
  operatorId?: string | null,
): Promise<void> {
  await applyInsertCreditPayment(clubId, memberId, amount, operatorId);
}

/** Apply a voucher to a desk payment and return the amount actually consumed. */
export async function applyVoucherCreditPayment(
  clubId: string,
  memberId: string,
  amount: number,
  operatorId?: string | null,
  tx?: Prisma.TransactionClient,
): Promise<number> {
  return applyInsertCreditPayment(clubId, memberId, amount, operatorId, tx);
}

/** Restore member credit consumed by a card-mode payment that was cancelled or deleted. */
export async function restoreCardCreditPayment(
  clubId: string,
  memberId: string,
  amount: number,
  operatorId?: string | null,
  tx?: Prisma.TransactionClient
): Promise<void> {
  if (amount <= 0) return;

  const client = tx ?? prisma;
  const creditTable = await findExistingTable(CREDIT_TABLES);
  const detailTable = await findExistingTable(CREDIT_DETAIL_TABLES);
  if (!creditTable) return;

  const rows = await client.$queryRawUnsafe<
    { id: bigint | number; last_annotations: string | number | null; credit_available: string | number | null }[]
  >(
    `SELECT id, last_annotations, credit_available FROM \`${creditTable}\`
     WHERE club_id = ? AND user_id = ? LIMIT 1`,
    clubId,
    memberId
  );

  const row = rows[0];
  if (!row) return;

  const lastAvailable = num(row.last_annotations ?? row.credit_available);
  const restored = lastAvailable + amount;

  await client.$executeRawUnsafe(
    `UPDATE \`${creditTable}\`
     SET last_annotations = ?, credit_available = ?, pay = ?, operator_id = ?, modified = NOW()
     WHERE id = ?`,
    restored,
    restored,
    -amount,
    operatorId ?? null,
    row.id
  );

  if (detailTable) {
    await client.$executeRawUnsafe(
      `INSERT INTO \`${detailTable}\` (credit_id, last_current_available, total_current_available, created, modified)
       VALUES (?, ?, ?, NOW(), NOW())`,
      row.id,
      lastAvailable,
      restored
    );
  }
}
