/** Client-safe Money Transfer helpers (no Prisma / Node `fs`). */

export type StoredMoneyTransfer = {
  senderName: string;
  beneficiaryName: string;
  iban: string;
  bankName: string;
  paymentDate: string;
  croTrn: string;
  causal: string;
  photoDataUrl: string;
};

export type MoneyTransferListSummary = Omit<StoredMoneyTransfer, 'photoDataUrl'> & {
  hasPhoto: boolean;
};

/** Archive notes format: CRO first, then the member causal. */
export function moneyTransferArchiveNotes(details: StoredMoneyTransfer): string {
  const cro = details.croTrn.trim() ? `CRO ${details.croTrn.trim()}` : '';
  const causal = details.causal.trim();
  return [cro, causal].filter(Boolean).join('\n');
}

export function isMoneyTransferPayMode(payMod: unknown): boolean {
  const mode = String(payMod ?? '')
    .trim()
    .toLowerCase()
    .replace(/-/g, '_');
  return (
    mode.includes('money_transfer') ||
    mode.includes('money transfer') ||
    mode.includes('bank_transfer') ||
    mode.includes('bank transfer') ||
    mode === 'transfer'
  );
}
