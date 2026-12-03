/** Client-safe types/helpers for member autofill (no Prisma / fs). */

export const MEMBER_AUTOFILL_DOC_KEYS = [
  'medicalValid',
  'medicalCompetitive',
  'identityDocument',
  'residencePermit',
  'photograph',
] as const;

export type MemberAutofillDocKey = (typeof MEMBER_AUTOFILL_DOC_KEYS)[number];

export type MemberAutofillDocSetting = {
  key: MemberAutofillDocKey;
  label: string;
  enabled: boolean;
  mandatory: boolean;
};

export type MemberAutofillSettings = {
  enabled: boolean;
  enableDocuments: boolean;
  displayText: string;
  documents: MemberAutofillDocSetting[];
};

export const MEMBER_AUTOFILL_DOC_LABELS: Record<MemberAutofillDocKey, string> = {
  medicalValid: 'Valid medical certificate',
  medicalCompetitive: 'Medical certificate for competitive sports',
  identityDocument: 'Identity document (front and back)',
  residencePermit: 'Residence permit (for foreign nationals)',
  photograph: 'Photograph',
};

export function defaultMemberAutofillSettings(): MemberAutofillSettings {
  return {
    enabled: true,
    enableDocuments: false,
    displayText: '',
    documents: MEMBER_AUTOFILL_DOC_KEYS.map((key) => ({
      key,
      label: MEMBER_AUTOFILL_DOC_LABELS[key],
      enabled: false,
      mandatory: false,
    })),
  };
}

export function normalizeMemberAutofillSettings(raw: unknown): MemberAutofillSettings {
  const base = defaultMemberAutofillSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const o = raw as Record<string, unknown>;
  const docsRaw = Array.isArray(o.documents) ? o.documents : [];
  const byKey = new Map<string, Record<string, unknown>>();
  for (const item of docsRaw) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const row = item as Record<string, unknown>;
      const key = String(row.key || '');
      if (key) byKey.set(key, row);
    }
  }
  return {
    enabled: o.enabled !== false,
    enableDocuments: Boolean(o.enableDocuments),
    displayText: String(o.displayText || '').slice(0, 256),
    documents: MEMBER_AUTOFILL_DOC_KEYS.map((key) => {
      const row = byKey.get(key);
      return {
        key,
        label: MEMBER_AUTOFILL_DOC_LABELS[key],
        enabled: Boolean(row?.enabled),
        mandatory: Boolean(row?.mandatory),
      };
    }),
  };
}

export function memberAutofillPublicPath(orgId: string): string {
  return `/member-autofill/${encodeURIComponent(orgId)}`;
}
