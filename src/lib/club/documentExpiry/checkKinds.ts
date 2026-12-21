import type { DocumentExpiryCheckKind, DocumentExpiryEventType } from '@/lib/club/documentExpiry/types';

export const DOCUMENT_EXPIRY_CHECK_OPTIONS: {
  kind: DocumentExpiryCheckKind;
  label: string;
  /** Events-expirations type when the same date source applies; null = checkings-only. */
  eventType: DocumentExpiryEventType | null;
}[] = [
  { kind: 'medical-members', label: 'Medical certifications of the members', eventType: 'medical' },
  { kind: 'medical-staff', label: 'Medical certifications of the staff', eventType: null },
  { kind: 'id-card', label: 'ID card expirations', eventType: 'id_card' },
  { kind: 'passport', label: 'Passport expirations', eventType: 'passport' },
  { kind: 'sports-membership', label: 'Sports membership card expiration', eventType: null },
  { kind: 'membership', label: 'Membership to the Club', eventType: 'membership' },
];

export function labelForCheckKind(kind: string): string {
  return DOCUMENT_EXPIRY_CHECK_OPTIONS.find((o) => o.kind === kind)?.label || kind;
}

export function isDocumentExpiryCheckKind(value: string): value is DocumentExpiryCheckKind {
  return DOCUMENT_EXPIRY_CHECK_OPTIONS.some((o) => o.kind === value);
}
