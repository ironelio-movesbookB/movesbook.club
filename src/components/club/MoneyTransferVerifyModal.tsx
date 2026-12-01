'use client';

import { useEffect, useState } from 'react';

export type MoneyTransferDetails = {
  senderName: string;
  beneficiaryName: string;
  iban: string;
  bankName: string;
  paymentDate: string;
  croTrn: string;
  causal: string;
  photoDataUrl: string;
};

const emptyDetails = (): MoneyTransferDetails => ({
  senderName: '',
  beneficiaryName: '',
  iban: '',
  bankName: '',
  paymentDate: new Date().toISOString().slice(0, 10),
  croTrn: '',
  causal: '',
  photoDataUrl: '',
});

type Props = {
  open: boolean;
  memberName: string;
  amountLabel: string;
  loading?: boolean;
  initial?: Partial<MoneyTransferDetails> | null;
  onClose: () => void;
  onConfirm: (details: MoneyTransferDetails) => void | Promise<void>;
};

export default function MoneyTransferVerifyModal({
  open,
  memberName,
  amountLabel,
  loading = false,
  initial,
  onClose,
  onConfirm,
}: Props) {
  const [details, setDetails] = useState<MoneyTransferDetails>(emptyDetails);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setDetails({ ...emptyDetails(), ...(initial ?? {}) });
    setError('');
  }, [open, initial]);

  if (!open) return null;

  function update<K extends keyof MoneyTransferDetails>(key: K, value: MoneyTransferDetails[K]) {
    setDetails((current) => ({ ...current, [key]: value }));
  }

  async function handlePhoto(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Load a photo of the money transfer (image file).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      update('photoDataUrl', typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(file);
  }

  async function handleConfirm() {
    setError('');
    if (!details.senderName.trim() || !details.iban.trim() || !details.croTrn.trim()) {
      setError('Sender, IBAN and CRO/TRN are required to confirm a Money Transfer.');
      return;
    }
    await onConfirm(details);
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Confirm Money Transfer"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Money Transfer confirmation</h2>
            <p className="mt-1 text-sm text-gray-600">
              Confirm the transfer of {amountLabel} for {memberName}. Grey payments stay pending until
              this form is confirmed with your password.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-sm text-gray-500 hover:bg-gray-100"
          >
            Close
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(
            [
              ['senderName', 'Name and surname of the sender'],
              ['beneficiaryName', 'Name of the beneficiary'],
              ['iban', 'IBAN beneficiary'],
              ['bankName', 'Name of the bank'],
              ['paymentDate', 'Date of payment'],
              ['croTrn', 'CRO / TRN'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex flex-col text-sm">
              <span className="mb-1 text-gray-600">{label}</span>
              <input
                type={key === 'paymentDate' ? 'date' : 'text'}
                value={details[key]}
                onChange={(event) => update(key, event.target.value)}
                className="h-10 rounded border border-gray-300 px-3"
              />
            </label>
          ))}
          <label className="flex flex-col text-sm sm:col-span-2">
            <span className="mb-1 text-gray-600">Causal (annotation)</span>
            <textarea
              value={details.causal}
              onChange={(event) => update('causal', event.target.value)}
              rows={2}
              className="rounded border border-gray-300 px-3 py-2"
            />
          </label>
          <label className="flex flex-col text-sm sm:col-span-2">
            <span className="mb-1 text-gray-600">Photo of the Money Transfer</span>
            <input
              type="file"
              accept="image/*"
              onChange={(event) => void handlePhoto(event.target.files?.[0])}
              className="text-sm"
            />
            {details.photoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={details.photoDataUrl}
                alt="Money transfer document"
                className="mt-2 max-h-40 rounded border object-contain"
              />
            ) : null}
          </label>
        </div>

        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-gray-200 px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-300"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleConfirm()}
            className="rounded bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
          >
            {loading ? 'Confirming...' : 'Confirm Money Transfer'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Archive notes format: CRO first, then member causal. */
export function formatMoneyTransferNotes(details: MoneyTransferDetails): string {
  const cro = details.croTrn.trim() ? `CRO ${details.croTrn.trim()}` : '';
  const causal = details.causal.trim();
  return [cro, causal].filter(Boolean).join('\n');
}
