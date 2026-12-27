import { ProcedureRecordStatus } from '@prisma/client';
import { prisma } from '../src/lib/prisma';
import { getLegacyUserId } from '../src/lib/procedures/expenseFormOptions';

const TARGET_CLUB_ID = '875bcbd7-d561-40bb-be57-f66deb86ffd5';
const TARGET_CLUB_NAME = 'Magiw Fitness Club';
const TARGET_EXPENSE_NAME = 'Gas';
const SAMPLE_NOTE_PREFIX = 'LOCAL PAYMENT CHECK';
const SAMPLE_AMOUNT = 35;

function todayDate(): Date {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return new Date(`${date}T00:00:00.000Z`);
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not configured.');
  const database = new URL(databaseUrl);
  if (
    process.env.NODE_ENV === 'production' ||
    !['localhost', '127.0.0.1', '::1'].includes(database.hostname) ||
    database.pathname !== '/movesbook_nextjs'
  ) {
    throw new Error('Refusing to seed a non-local or unexpected database.');
  }

  const club = await prisma.club.findUnique({
    where: { id: TARGET_CLUB_ID },
    select: { id: true, name: true, adminId: true },
  });
  if (!club || club.name !== TARGET_CLUB_NAME) {
    throw new Error('The selected local club was not found.');
  }

  const legacyUserId = await getLegacyUserId(club.adminId);
  if (!legacyUserId) throw new Error('No legacy expense owner mapping found.');

  const expenseOwnerIds = Array.from(new Set([club.adminId, legacyUserId]));
  const ownerPlaceholders = expenseOwnerIds.map(() => '?').join(',');
  const expenses = await prisma.$queryRawUnsafe<
    { id: bigint | number; name: string }[]
  >(
    `SELECT id, name
     FROM expenses
     WHERE user_id IN (${ownerPlaceholders})
       AND name = ?
     LIMIT 2`,
    ...expenseOwnerIds,
    TARGET_EXPENSE_NAME,
  );
  if (expenses.length !== 1) {
    throw new Error('The local Gas expense category is missing or ambiguous.');
  }

  const procedureType = await prisma.procedureType.findUnique({
    where: { code: 'expense' },
    select: { id: true },
  });
  if (!procedureType) throw new Error('The expense procedure type is missing.');

  const examples = [
    { direction: 'OUT', note: `${SAMPLE_NOTE_PREFIX} - paid OUT` },
    { direction: 'IN', note: `${SAMPLE_NOTE_PREFIX} - received IN` },
  ] as const;
  const existing = new Set(
    (
      await prisma.procedureRecord.findMany({
        where: {
          clubId: club.id,
          procedureTypeId: procedureType.id,
          notes: { startsWith: SAMPLE_NOTE_PREFIX },
        },
        select: { notes: true },
      })
    ).map((record) => record.notes),
  );
  const paymentDate = todayDate();
  let createdCount = 0;

  for (const example of examples) {
    if (existing.has(example.note)) continue;

    await prisma.procedureRecord.create({
      data: {
        procedureTypeId: procedureType.id,
        clubId: club.id,
        memberId: club.adminId,
        operatorId: club.adminId,
        totalAmount: SAMPLE_AMOUNT,
        paidAmount: SAMPLE_AMOUNT,
        balanceAmount: 0,
        recordDate: paymentDate,
        dueDate: paymentDate,
        notes: example.note,
        status: ProcedureRecordStatus.ACTIVE,
        metadata: {
          expenseId: String(expenses[0].id),
          expenseName: TARGET_EXPENSE_NAME,
          expenseDirection: example.direction,
          paymentType: 'D',
          taxDoc: false,
          causal: example.note,
        },
        payments: {
          create: {
            amount: SAMPLE_AMOUNT,
            balanceAfter: 0,
            paymentDate,
            operatorId: club.adminId,
            payMode: 'cash',
            notes: example.note,
          },
        },
        installments: {
          create: {
            paid: SAMPLE_AMOUNT,
            balance: 0,
            paymentDate,
            expireDate: paymentDate,
            description: example.note,
          },
        },
      },
    });
    existing.add(example.note);
    createdCount += 1;
  }

  console.log(`Created ${createdCount} local expense payment examples for ${club.name}.`);
  console.log('Examples: €35 fully paid OUT and €35 fully received IN.');
  console.log('To see them in Planned Expenses, select Gas and enable Show all expenses.');
  console.log('Notes are prefixed with "LOCAL PAYMENT CHECK" for easy cleanup.');
}

main()
  .catch((error) => {
    console.error('Expense payment example seeding failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
