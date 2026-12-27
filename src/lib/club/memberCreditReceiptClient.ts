'use client';

import { getAuthHeaders, withSelectedClubId } from '@/lib/club/servicePurchasesClient';
import type { MemberCreditReceiptDocument } from '@/lib/procedures/types';

async function requestReceiptDocument(
  recordId: string,
  method: 'POST',
  body: FormData,
): Promise<{ document: MemberCreditReceiptDocument }> {
  const headers = new Headers(getAuthHeaders());
  headers.delete('Content-Type');
  const response = await fetch(
    withSelectedClubId(
      `/api/club/procedures/member_credit/records/${encodeURIComponent(recordId)}/receipt-document`,
    ),
    { method, headers, body },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof data.error === 'string'
        ? data.error
        : `Receipt document upload failed (${response.status})`,
    );
  }
  return { document: data.document as MemberCreditReceiptDocument };
}

export function uploadMemberCreditReceiptDocument(
  recordId: string,
  file: File,
): Promise<{ document: MemberCreditReceiptDocument }> {
  const body = new FormData();
  body.append('file', file);
  return requestReceiptDocument(recordId, 'POST', body);
}

export async function fetchMemberCreditReceiptPreview(
  recordId: string,
): Promise<string> {
  const headers = new Headers(getAuthHeaders());
  headers.delete('Content-Type');
  const response = await fetch(
    withSelectedClubId(
      `/api/club/procedures/member_credit/records/${encodeURIComponent(recordId)}/receipt-document`,
    ),
    { headers },
  );
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      typeof data.error === 'string'
        ? data.error
        : `Receipt preview failed (${response.status})`,
    );
  }
  return URL.createObjectURL(await response.blob());
}