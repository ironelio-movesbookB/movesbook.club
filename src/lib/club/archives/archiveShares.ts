import { randomBytes } from 'crypto';
import { prisma } from '@/lib/prisma';

const TABLE = 'club_archive_shares';
const MAX_ROWS = 500;
const MAX_COLUMNS = 30;
const MAX_CELL = 500;

export type ArchiveShare = {
  token: string;
  clubId: string;
  title: string;
  columns: string[];
  rows: string[][];
  createdAt: string;
};

let tableReady = false;

async function ensureTable() {
  if (tableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS \`${TABLE}\` (
      token VARCHAR(64) NOT NULL PRIMARY KEY,
      club_id VARCHAR(191) NOT NULL,
      title VARCHAR(255) NOT NULL,
      columns_json TEXT NOT NULL,
      rows_json LONGTEXT NOT NULL,
      created_by VARCHAR(191) NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_club_archive_shares_club (club_id)
    )
  `);
  tableReady = true;
}

function cell(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CELL);
}

/** Saves a read-only copy of the selected archive rows; anyone with the link can view it. */
export async function createArchiveShare(input: {
  clubId: string;
  userId: string;
  title: unknown;
  columns: unknown;
  rows: unknown;
}): Promise<string> {
  const columns = (Array.isArray(input.columns) ? input.columns : []).slice(0, MAX_COLUMNS).map(cell);
  const rows = (Array.isArray(input.rows) ? input.rows : [])
    .slice(0, MAX_ROWS)
    .filter(Array.isArray)
    .map((row) => columns.map((_, index) => cell((row as unknown[])[index])));
  if (columns.length === 0 || rows.length === 0) throw new Error('Check one or more records to share them.');
  await ensureTable();
  const token = randomBytes(24).toString('base64url');
  await prisma.$executeRawUnsafe(
    `INSERT INTO \`${TABLE}\` (token, club_id, title, columns_json, rows_json, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
    token,
    input.clubId,
    cell(input.title).slice(0, 255) || 'Archive',
    JSON.stringify(columns),
    JSON.stringify(rows),
    input.userId,
  );
  return token;
}

export async function getArchiveShare(token: string): Promise<ArchiveShare | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  await ensureTable();
  const rows = await prisma.$queryRawUnsafe<
    Array<{ token: string; club_id: string; title: string; columns_json: string; rows_json: string; created_at: Date }>
  >(`SELECT token, club_id, title, columns_json, rows_json, created_at FROM \`${TABLE}\` WHERE token = ? LIMIT 1`, token);
  const row = rows[0];
  if (!row) return null;
  try {
    return {
      token: row.token,
      clubId: row.club_id,
      title: row.title,
      columns: JSON.parse(row.columns_json) as string[],
      rows: JSON.parse(row.rows_json) as string[][],
      createdAt: new Date(row.created_at).toISOString(),
    };
  } catch {
    return null;
  }
}
