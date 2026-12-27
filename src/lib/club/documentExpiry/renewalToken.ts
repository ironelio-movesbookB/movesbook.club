import { createHmac, timingSafeEqual } from 'node:crypto';
import type { DocumentExpiryCheckKind, DocumentExpiryEventType } from '@/lib/club/documentExpiry/types';

export type DocumentRenewalPayload = {
  clubId: string;
  memberId: string;
  documentType: DocumentExpiryCheckKind | DocumentExpiryEventType;
  /** ISO date — last day the member may upload */
  dueBy: string;
  exp: number;
};

function secret(): string {
  return (
    process.env.DOCUMENT_RENEWAL_SECRET ||
    process.env.SHARE_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    'movesbook-document-renewal-dev'
  );
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64url');
}

function sign(body: string): string {
  return createHmac('sha256', secret()).update(body).digest('base64url');
}

export function createDocumentRenewalToken(payload: DocumentRenewalPayload): string {
  const body = b64url(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

export function verifyDocumentRenewalToken(token: string): DocumentRenewalPayload | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = sign(body);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as DocumentRenewalPayload;
    if (!payload?.clubId || !payload?.memberId || !payload?.documentType) return null;
    if (typeof payload.exp === 'number' && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Days remaining until dueBy (floor), never negative display helper. */
export function daysUntilDue(dueByIso: string): number {
  const due = Date.parse(`${dueByIso.slice(0, 10)}T23:59:59`);
  if (Number.isNaN(due)) return 0;
  const ms = due - Date.now();
  return Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)));
}
