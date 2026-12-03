import { prisma } from '@/lib/prisma';

/**
 * Adds a column only when it is missing. `ddl` is "<column> <definition>", e.g. "notes TEXT NULL".
 * Checking information_schema first avoids a failing ALTER TABLE, which Prisma prints to the terminal
 * as an error ("Duplicate column name") even when the caller ignores it.
 */
export async function ensureDbColumn(table: string, ddl: string): Promise<void> {
  const column = ddl.trim().split(/\s+/)[0]?.replace(/[`'"]/g, '') || '';
  if (!column) return;
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ cnt: number | bigint }>>(
      `SELECT COUNT(*) AS cnt
         FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = ?
          AND COLUMN_NAME = ?`,
      table,
      column,
    );
    if (Number(rows?.[0]?.cnt ?? 0) > 0) return;
    await prisma.$executeRawUnsafe(`ALTER TABLE \`${table}\` ADD COLUMN ${ddl}`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    // MySQL 1060 = duplicate column: a concurrent request added it first.
    if (/1060|Duplicate column/i.test(message)) return;
    throw err;
  }
}
