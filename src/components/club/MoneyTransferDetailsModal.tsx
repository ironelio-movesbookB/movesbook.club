'use client';

import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import type { StoredMoneyTransfer } from '@/lib/procedures/moneyTransferShared';

type Props = {
  open: boolean;
  paymentId: string | null;
  memberName?: string;
  amountLabel?: string;
  onClose: () => void;
};

/** Read-only Money Transfer details opened from the violet Pay mode cell. */
export default function MoneyTransferDetailsModal({
  open,
  paymentId,
  memberName,
  amountLabel,
  onClose,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [details, setDetails] = useState<StoredMoneyTransfer | null>(null);

  useEffect(() => {
    if (!open || !paymentId) return;
    let active = true;
    setLoading(true);
    setError('');
    setDetails(null);
    void clubApiFetch<{ moneyTransfer: StoredMoneyTransfer | null }>(
      `/api/club/payments/${encodeURIComponent(paymentId)}/money-transfer`,
    )
      .then((data) => {
        if (!active) return;
        if (!data.moneyTransfer) {
          setError('No Money Transfer module is stored for this payment.');
          return;
        }
        setDetails(data.moneyTransfer);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load Money Transfer details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, paymentId]);

  if (!open) return null;

  const rows: Array<[string, string]> = details
    ? [
        ['Name and surname of the sender', details.senderName],
        ['Name of the beneficiary', details.beneficiaryName],
        ['IBAN beneficiary', details.iban],
        ['Name of the bank', details.bankName],
        ['Date of payment', details.paymentDate],
        ['CRO / TRN', details.croTrn],
        ['Causal (Notes)', details.causal],
      ]
    : [];

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Money Transfer details"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-violet-800">Money Transfer</h2>
            <p className="mt-1 text-sm text-gray-600">
              Data sent by the member
              {memberName ? ` for ${memberName}` : ''}
              {amountLabel ? ` · ${amountLabel}` : ''}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-gray-500 hover:bg-gray-100"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading ? (
          <p className="mt-6 flex items-center text-sm text-gray-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading Money Transfer details…
          </p>
        ) : error ? (
          <p className="mt-6 text-sm text-red-600">{error}</p>
        ) : (
          <div className="mt-4 space-y-3">
            {rows.map(([label, value]) => (
              <div key={label} className="rounded border border-gray-200 px-3 py-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
                <p className="mt-0.5 text-sm text-gray-900">{value?.trim() || '—'}</p>
              </div>
            ))}
            <div className="rounded border border-gray-200 px-3 py-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                Photo of the Money Transfer
              </p>
              {details?.photoDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={details.photoDataUrl}
                  alt="Money transfer document"
                  className="mt-2 max-h-64 rounded border object-contain"
                />
              ) : (
                <p className="mt-0.5 text-sm text-gray-500">No photo attached.</p>
              )}
            </div>
          </div>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
