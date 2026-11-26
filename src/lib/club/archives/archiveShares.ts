import { randomBytes } from 'crypto';
import { prisma } from '@/lib/prisma';
import { getOrCreateReceiptShareToken, receiptSharePath } from '@/lib/procedures/receiptShares';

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
  /** Parallel to rows: selected archive row ids when provided. */
  rowIds: string[];
  /** Parallel to rows: public receipt paths when this share is of receipts. */
  rowLinks: string[];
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
      row_ids_json TEXT NULL,
      row_links_json TEXT NULL,
      created_by VARCHAR(191) NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_club_archive_shares_club (club_id)
    )
  `);
  // Older DBs created without these columns.
  for (const col of ['row_ids_json', 'row_links_json'] as const) {
    try {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE \`${TABLE}\` ADD COLUMN ${col} TEXT NULL`,
      );
    } catch {
      /* column already exists */
    }
  }
  tableReady = true;
}

function cell(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CELL);
}

function looksLikeReceiptsShare(title: string, columns: string[]): boolean {
  const t = title.toLowerCase();
  if (t.includes('receipt')) return true;
  return columns.some((c) => /document|no\. of document/i.test(c));
}

/** Saves a read-only copy of the selected archive rows; anyone with the link can view it. */
export async function createArchiveShare(input: {
  clubId: string;
  userId: string;
  title: unknown;
  columns: unknown;
  rows: unknown;
  rowIds?: unknown;
}): Promise<string> {
  const columns = (Array.isArray(input.columns) ? input.columns : []).slice(0, MAX_COLUMNS).map(cell);
  const rows = (Array.isArray(input.rows) ? input.rows : [])
    .slice(0, MAX_ROWS)
    .filter(Array.isArray)
    .map((row) => columns.map((_, index) => cell((row as unknown[])[index])));
  if (columns.length === 0 || rows.length === 0) throw new Error('Check one or more records to share them.');
  const rowIds = (Array.isArray(input.rowIds) ? input.rowIds : [])
    .slice(0, rows.length)
    .map((id) => cell(id).slice(0, 191));
  while (rowIds.length < rows.length) rowIds.push('');

  const title = cell(input.title).slice(0, 255) || 'Archive';
  const rowLinks: string[] = [];
  if (looksLikeReceiptsShare(title, columns) && rowIds.some(Boolean)) {
    for (const receiptId of rowIds) {
      if (!receiptId) {
        rowLinks.push('');
        continue;
      }
      const token = await getOrCreateReceiptShareToken(receiptId, input.clubId).catch(() => null);
      rowLinks.push(token ? receiptSharePath(token) : '');
    }
  }

  await ensureTable();
  const token = randomBytes(24).toString('base64url');
  await prisma.$executeRawUnsafe(
    `INSERT INTO \`${TABLE}\` (token, club_id, title, columns_json, rows_json, row_ids_json, row_links_json, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    token,
    input.clubId,
    title,
    JSON.stringify(columns),
    JSON.stringify(rows),
    JSON.stringify(rowIds),
    JSON.stringify(rowLinks),
    input.userId,
  );
  return token;
}

export async function getArchiveShare(token: string): Promise<ArchiveShare | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  await ensureTable();
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      token: string;
      club_id: string;
      title: string;
      columns_json: string;
      rows_json: string;
      row_ids_json: string | null;
      row_links_json: string | null;
      created_at: Date;
    }>
  >(
    `SELECT token, club_id, title, columns_json, rows_json, row_ids_json, row_links_json, created_at FROM \`${TABLE}\` WHERE token = ? LIMIT 1`,
    token,
  );
  const row = rows[0];
  if (!row) return null;
  try {
    const parseList = (raw: string | null): string[] => {
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.map((v) => String(v ?? '')) : [];
      } catch {
        return [];
      }
    };
    return {
      token: row.token,
      clubId: row.club_id,
      title: row.title,
      columns: JSON.parse(row.columns_json) as string[],
      rows: JSON.parse(row.rows_json) as string[][],
      rowIds: parseList(row.row_ids_json),
      rowLinks: parseList(row.row_links_json),
      createdAt: new Date(row.created_at).toISOString(),
    };
  } catch {
    return null;
  }
}
