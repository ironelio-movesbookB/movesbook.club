import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import type { DocumentExpiryReceipt } from '@/lib/club/documentExpiry/types';

const DIR = join(process.cwd(), 'data', 'club-document-expiry-receipts');

function filePath(clubId: string) {
  return join(DIR, `${clubId}.json`);
}

function ensureDir() {
  if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
}

export function listDocumentExpiryReceipts(clubId: string): DocumentExpiryReceipt[] {
  try {
    const p = filePath(clubId);
    if (!existsSync(p)) return [];
    const raw = JSON.parse(readFileSync(p, 'utf8'));
    return Array.isArray(raw) ? (raw as DocumentExpiryReceipt[]) : [];
  } catch {
    return [];
  }
}

export function addDocumentExpiryReceipt(
  clubId: string,
  input: Omit<DocumentExpiryReceipt, 'id' | 'clubId' | 'verifiedAt' | 'verifiedBy'> & {
    verifiedAt?: string | null;
    verifiedBy?: string | null;
  },
): DocumentExpiryReceipt {
  ensureDir();
  const rows = listDocumentExpiryReceipts(clubId);
  const row: DocumentExpiryReceipt = {
    id: randomUUID(),
    clubId,
    memberId: input.memberId,
    memberName: input.memberName,
    documentType: input.documentType,
    fileUrl: input.fileUrl,
    receivedAt: input.receivedAt || new Date().toISOString(),
    verifiedAt: input.verifiedAt ?? null,
    verifiedBy: input.verifiedBy ?? null,
  };
  rows.unshift(row);
  writeFileSync(filePath(clubId), JSON.stringify(rows, null, 2), 'utf8');
  return row;
}
