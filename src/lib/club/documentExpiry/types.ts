/** Document / event types for Archive → Events expirations. */
export type DocumentExpiryEventType =
  | 'medical'
  | 'id_card'
  | 'passport'
  | 'membership'
  | 'birthday'
  | 'nameday';

/** Official checkings-documents kinds (menu grids). */
export type DocumentExpiryCheckKind =
  | 'medical-members'
  | 'medical-staff'
  | 'id-card'
  | 'passport'
  | 'sports-membership'
  | 'membership';

export type DocumentExpiryBlockKind = 'access' | 'renewal' | 'booking';

export type DocumentExpiryChannel =
  | 'mail'
  | 'sms'
  | 'whatsapp'
  | 'telegram'
  | 'facebook'
  | 'app_notifies';

export type DocumentControlSettings = {
  /** Include this document in alerts / Events expirations controls. */
  enabled: boolean;
  /** Days after expiry (or grace) before blocks activate. */
  blockAfterDays: number;
  blocks: {
    access: boolean;
    renewal: boolean;
    booking: boolean;
  };
};

export type DocumentExpirySettings = {
  /** Master switch: Alert to the users for document in expiration */
  alertsEnabled: boolean;
  controls: {
    medical: DocumentControlSettings;
    id_card: DocumentControlSettings;
    passport: DocumentControlSettings;
    membership: DocumentControlSettings;
    /** Sports membership card (checkings menu). */
    sports_membership: DocumentControlSettings;
    /** Staff medical (checkings menu). */
    medical_staff: DocumentControlSettings;
  };
  /** Channels used to send the renewal URL (multi). */
  channels: Record<DocumentExpiryChannel, boolean>;
  updatedAt?: string;
};

export const DOCUMENT_EXPIRY_EVENT_OPTIONS: {
  key: DocumentExpiryEventType;
  label: string;
}[] = [
  { key: 'medical', label: 'Medical certifications' },
  { key: 'id_card', label: 'Identity card' },
  { key: 'passport', label: 'Passport' },
  { key: 'membership', label: 'Membership to the Club' },
  { key: 'birthday', label: 'Birthdays' },
  { key: 'nameday', label: 'Namedays' },
];

export function defaultDocumentControl(): DocumentControlSettings {
  return {
    enabled: true,
    blockAfterDays: 0,
    blocks: { access: false, renewal: false, booking: false },
  };
}

export function defaultDocumentExpirySettings(): DocumentExpirySettings {
  return {
    alertsEnabled: false,
    controls: {
      medical: defaultDocumentControl(),
      id_card: defaultDocumentControl(),
      passport: defaultDocumentControl(),
      membership: defaultDocumentControl(),
      sports_membership: defaultDocumentControl(),
      medical_staff: defaultDocumentControl(),
    },
    channels: {
      mail: true,
      sms: false,
      whatsapp: false,
      telegram: false,
      facebook: false,
      app_notifies: true,
    },
  };
}

export type DocumentExpiryReceipt = {
  id: string;
  clubId: string;
  memberId: string;
  memberName: string;
  documentType: DocumentExpiryCheckKind | DocumentExpiryEventType;
  /** Uploaded file URL / path */
  fileUrl: string | null;
  /** When the member submitted the renewal */
  receivedAt: string;
  /** Pending until receptionist / AI verifies — profile date updates only after verify */
  verifiedAt: string | null;
  verifiedBy: string | null;
};
