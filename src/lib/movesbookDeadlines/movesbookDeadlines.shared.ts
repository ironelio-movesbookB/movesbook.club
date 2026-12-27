/** Browser-safe constants and types of the Movesbook Archive of Deadlines. */

/**
 * Product sectors (Typology column) + outgoing expense categories.
 * IN (payment will be IN): A–G. OUT (payment will be OUT): H–K.
 */
export const MOVESBOOK_TYPOLOGIES = {
  A: 'Subscription Desk',
  B: 'Subscription Mobile',
  C: 'Optional modules',
  D: 'New members slots',
  E: 'Accounts',
  F: 'Identification cards',
  G: 'Hardware',
  H: 'Collaborators',
  I: 'Taxes',
  J: 'Purchasings',
  K: 'Other expenses',
} as const;

export type MovesbookTypology = keyof typeof MOVESBOOK_TYPOLOGIES;
export type MovesbookDeadlineDirection = 'IN' | 'OUT';

/** Fed IN filter buttons (payment will be IN). */
export const MOVESBOOK_IN_TYPOLOGIES: MovesbookTypology[] = ['A', 'B', 'C', 'D', 'E'];

/** All income product sectors (IN buttons + cards/hardware). */
export const MOVESBOOK_INCOME_TYPOLOGIES: MovesbookTypology[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

/** Fed OUT filter buttons (payment will be OUT). */
export const MOVESBOOK_OUT_TYPOLOGIES: MovesbookTypology[] = ['H', 'I', 'J', 'K'];

export function isMovesbookTypology(value: unknown): value is MovesbookTypology {
  return typeof value === 'string' && value in MOVESBOOK_TYPOLOGIES;
}

export function directionOfTypology(typology: MovesbookTypology): MovesbookDeadlineDirection {
  return MOVESBOOK_OUT_TYPOLOGIES.includes(typology) ? 'OUT' : 'IN';
}

export function typologiesForDirection(direction: MovesbookDeadlineDirection | ''): MovesbookTypology[] {
  if (direction === 'OUT') return [...MOVESBOOK_OUT_TYPOLOGIES];
  if (direction === 'IN') return [...MOVESBOOK_INCOME_TYPOLOGIES];
  return Object.keys(MOVESBOOK_TYPOLOGIES) as MovesbookTypology[];
}

/** Map purchase-product letter → typology (A–G income). */
export function typologyFromProductLetter(letter: string): MovesbookTypology | null {
  const code = letter.trim().toUpperCase().slice(0, 1);
  return isMovesbookTypology(code) && directionOfTypology(code) === 'IN' ? code : null;
}

export type CardTypeLabel = 'Magnetic' | 'Smartcard' | 'Rfid';

/** Fields used to build the Detail column per typology rules. */
export type MovesbookDetailInput = {
  versionName?: string | null;
  moduleName?: string | null;
  quantity?: number | null;
  cardType?: CardTypeLabel | string | null;
  productType?: string | null;
  model?: string | null;
  /** Extra free text (OUT expenses, notes). */
  description?: string | null;
  paymentModalityLabel?: string | null;
  deadlineNo?: number;
  deadlinesTotal?: number;
};

/**
 * Detail column rules:
 * A/B — Version purchased
 * C — Module purchased
 * D — Quantity purchased
 * E — Version and Quantity purchased
 * F — Quantity and Type of cards
 * G — Product type and model
 * H–K — description / expense label
 */
export function formatMovesbookDeadlineDetail(
  typology: MovesbookTypology,
  input: MovesbookDetailInput = {},
): string {
  const version = (input.versionName ?? '').trim() || 'Version';
  const moduleName = (input.moduleName ?? '').trim() || 'Module';
  const qty =
    input.quantity != null && Number.isFinite(Number(input.quantity)) && Number(input.quantity) > 0
      ? Math.round(Number(input.quantity))
      : 1;
  const cardType = (input.cardType ?? '').trim() || 'Card';
  const productType = (input.productType ?? '').trim() || 'Product';
  const model = (input.model ?? '').trim() || 'Model';
  const description = (input.description ?? '').trim();

  let core: string;
  switch (typology) {
    case 'A':
    case 'B':
      core = version;
      break;
    case 'C':
      core = moduleName;
      break;
    case 'D':
      core = `Qty ${qty}`;
      break;
    case 'E':
      core = `${version} — Qty ${qty}`;
      break;
    case 'F':
      core = `Qty ${qty} — ${cardType}`;
      break;
    case 'G':
      core = `${productType} — ${model}`;
      break;
    case 'H':
    case 'I':
    case 'J':
    case 'K':
      core = description || MOVESBOOK_TYPOLOGIES[typology];
      break;
    default:
      core = version;
  }

  const mode = input.paymentModalityLabel?.trim() ? ` — ${input.paymentModalityLabel.trim()}` : '';
  const total = input.deadlinesTotal ?? 1;
  const no = input.deadlineNo ?? 1;
  const step = total > 1 ? ` (${no}/${total})` : '';
  return `${core}${mode}${step}`.slice(0, 255);
}

export const DEADLINE_PAY_MODES = ['bank transfer', 'cash', 'card', 'paypal', 'stripe', 'other'] as const;

export type MovesbookDeadlineRow = {
  id: string;
  userId: string;
  fullName: string;
  username: string;
  userType: string;
  typology: MovesbookTypology;
  typologyLabel: string;
  direction: MovesbookDeadlineDirection;
  detail: string;
  versionName: string;
  paymentModality: string | null;
  deadlineNo: number;
  deadlinesTotal: number;
  amountEur: number;
  paidEur: number;
  restEur: number;
  dueDate: string;
  createdAt: string;
  paidAt: string | null;
  payMode: string | null;
  operator: string | null;
  notes: string;
  overdue: boolean;
};
