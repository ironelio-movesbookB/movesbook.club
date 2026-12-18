'use client';

import { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import PaymentModeSelect from '@/components/club/PaymentModeSelect';
import TaxDocumentModal, { type TaxDocumentFormValues } from '@/components/procedures/TaxDocumentModal';
import { useClubDefaultPaymentMethods } from '@/hooks/useClubDefaultPaymentMethods';
import { useClubEnabledPaymentMethods } from '@/lib/club/useClubEnabledPaymentMethods';
import { clubApiFetch, formatEuro } from '@/lib/club/servicePurchasesClient';
import {
  blockedPayModesFor,
  deskPaymentFormOptions,
  EXTERNAL_VERIFY_METHODS,
  PAY_BY_LINK_METHOD,
  PAY_LINK_METHODS,
} from '@/lib/procedures/payModes';
import type { PaymentFormProps } from './types';

function needsPaymentLink(payMode: string): boolean {
  return (
    PAY_LINK_METHODS.includes(payMode) ||
    EXTERNAL_VERIFY_METHODS.includes(payMode) ||
    payMode === PAY_BY_LINK_METHOD
  );
}

export default function PaymentForm({
  maxAmount,
  disabled,
  saving,
  error,
  success,
  onSubmit,
  onRequestSendLink,
  onCancel,
  cancelLabel = 'Back to deadlines',
  sellingPayment,
}: PaymentFormProps) {
  const defaultPaymentMethods = useClubDefaultPaymentMethods();
  const enabledMethods = useClubEnabledPaymentMethods();
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [createReceipt, setCreateReceipt] = useState(false);
  const [receiptNumber, setReceiptNumber] = useState('');
  const [payMode, setPayMode] = useState('cash');
  const [operatorId, setOperatorId] = useState(sellingPayment?.defaultOperatorId || '');
  const [operatorPassword, setOperatorPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [taxDocument, setTaxDocument] = useState<TaxDocumentFormValues | null>(null);
  const [taxModalOpen, setTaxModalOpen] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!operatorId && sellingPayment?.defaultOperatorId) {
      setOperatorId(sellingPayment.defaultOperatorId);
    }
  }, [operatorId, sellingPayment?.defaultOperatorId]);

  useEffect(() => {
    if (!sellingPayment) return;
    clubApiFetch<{ settings?: { stripeEnabled?: boolean } }>(
      '/api/club/settings/member-payment-methods',
    )
      .then((data) => setStripeEnabled(Boolean(data.settings?.stripeEnabled)))
      .catch(() => setStripeEnabled(false));
  }, [sellingPayment]);

  // Desk catalog needs enabled methods; until they load only POS / voucher / pay-by-link exist.
  useEffect(() => {
    if (!sellingPayment || !Array.isArray(enabledMethods)) return;
    const choices = deskPaymentFormOptions({
      enabledMethods,
      stripeEnabled,
      includeCollectOnSite: false,
    }).map((option) => option.value);
    if (choices.includes(payMode)) return;
    setPayMode(choices.includes('cash') ? 'cash' : choices[0] ?? 'cash');
  }, [sellingPayment, enabledMethods, stripeEnabled, payMode]);

  const paidAmount = Number(amountPaid) || 0;
  const newRest = Math.max(0, maxAmount - paidAmount);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!paidAmount || paidAmount <= 0) return;
    if (paidAmount > maxAmount) return;
    setFormError('');
    if (sellingPayment) {
      if (!payMode) return setFormError('Select the mode of payment.');
      if (!operatorId) return setFormError('Select the operator.');
      if (sellingPayment.passwordRequired !== false && !operatorPassword.trim()) {
        return setFormError('Operator password is required.');
      }
      if (createReceipt && !taxDocument) return setFormError('Open the receipt and save it before saving the payment.');
    }

    const values = {
      amountPaid: paidAmount,
      paymentDate,
      notes,
      createReceipt: sellingPayment ? Boolean(createReceipt && taxDocument) : createReceipt,
      receiptNumber: taxDocument?.documentNumber || receiptNumber,
      payMode: sellingPayment ? payMode : undefined,
      operatorId: sellingPayment ? operatorId : undefined,
      operatorPassword: sellingPayment ? operatorPassword : undefined,
      taxDocument: taxDocument ? { ...taxDocument } : undefined,
    };

    // Red / blue methods: open the send-link module; do not archive cash yet.
    if (sellingPayment && onRequestSendLink && needsPaymentLink(payMode)) {
      onRequestSendLink(values);
      return;
    }

    try {
      const saved = await onSubmit(values);
      if (saved === false) return;
      // Clear only after a successful payment save — never when only confirming the receipt popup.
      setAmountPaid('');
      setNotes('');
      setReceiptNumber('');
      setCreateReceipt(false);
      setTaxDocument(null);
      setOperatorPassword('');
    } catch {
      // Parent surfaces the error; keep Payment IN and receipt draft for retry.
    }
  }

  if (disabled) {
    return (
      <div className="text-green-700 bg-green-50 border border-green-200 rounded p-4">
        This record is fully paid.
      </div>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-sm text-gray-600">Payment IN (€)</span>
            <input
              type="number"
              min="0.01"
              step="0.01"
              max={maxAmount}
              className="mt-1 w-full border rounded px-3 py-2 bg-yellow-50"
              value={amountPaid}
              onChange={(e) => setAmountPaid(e.target.value)}
              required
            />
          </label>
          <label className="block">
            <span className="text-sm text-gray-600">Payment date</span>
            <input
              type="date"
              className="mt-1 w-full border rounded px-3 py-2"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              required
            />
          </label>
        </div>

        <div className="text-sm bg-gray-50 p-3 rounded">
          After payment — Rest: <strong className="text-red-600">{formatEuro(newRest)}</strong>
        </div>

        {sellingPayment && (
          <label className="block">
            <span className="text-sm text-gray-600">Mode of payment</span>
            <PaymentModeSelect
              className="mt-1 w-full border rounded px-3 py-2"
              value={payMode}
              onChange={setPayMode}
              allowEmpty={false}
              defaultPaymentMethods={defaultPaymentMethods}
              allowedMethods={enabledMethods}
              disabledMethods={blockedPayModesFor(['product_sale'])}
              deskCatalog
              stripeEnabled={stripeEnabled}
              payByLink
            />
          </label>
        )}

        <label className="block">
          <span className="text-sm text-gray-600">Notes</span>
          <textarea
            className="mt-1 w-full border rounded px-3 py-2"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={createReceipt}
            onChange={(e) => {
              const checked = e.target.checked;
              setCreateReceipt(checked);
              // Keep the drafted tax document when unticked so re-checking restores it.
              if (checked && !taxDocument) {
                setTaxModalOpen(true);
              }
            }}
          />
          Create receipt for this payment
        </label>

        {createReceipt && !sellingPayment && (
          <label className="block">
            <span className="text-sm text-gray-600">Document No.</span>
            <input
              type="text"
              className="mt-1 w-full border rounded px-3 py-2"
              placeholder="0001-2026"
              value={receiptNumber}
              onChange={(e) => setReceiptNumber(e.target.value)}
            />
          </label>
        )}

        {createReceipt && !sellingPayment && (
          <button
            type="button"
            onClick={() => setTaxModalOpen(true)}
            className="rounded border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
          >
            Open receipt form
          </button>
        )}

        {sellingPayment && createReceipt && (
          <div className="flex items-center gap-3 text-sm">
            <button
              type="button"
              className="rounded bg-gray-200 px-3 py-2 hover:bg-gray-300"
              onClick={() => setTaxModalOpen(true)}
            >
              Open receipt
            </button>
            <span className="text-gray-600">
              {taxDocument
                ? `Document No. ${taxDocument.documentNumber}`
                : 'The receipt opens in a popup.'}
            </span>
          </div>
        )}

        {sellingPayment && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-sm text-gray-600">Operator</span>
              <select
                className="mt-1 w-full border rounded px-3 py-2"
                value={operatorId}
                onChange={(e) => setOperatorId(e.target.value)}
              >
                <option value="">Select operator</option>
                {sellingPayment.operators.map((operator) => (
                  <option key={operator.id} value={operator.id}>
                    {operator.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-sm text-gray-600">Operator password</span>
              <span className="relative mt-1 block">
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="w-full border rounded px-3 py-2 pr-10"
                  value={operatorPassword}
                  onChange={(e) => setOperatorPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500"
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>
          </div>
        )}

        {formError && <p className="text-red-600 text-sm">{formError}</p>}
        {error && <p className="text-red-600 text-sm">{error}</p>}
        {success && <p className="text-green-700 text-sm">{success}</p>}

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 bg-teal-700 text-white rounded hover:bg-teal-800 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save payment'}
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-5 py-2 bg-gray-200 rounded hover:bg-gray-300"
            >
              {cancelLabel}
            </button>
          )}
        </div>
      </form>

      {/* Outside the payment <form> so "SAVE RECEIPT" cannot submit it and wipe Payment IN. */}
      {(sellingPayment || createReceipt) && (
        <TaxDocumentModal
          open={taxModalOpen}
          memberName={sellingPayment?.memberName ?? 'Member'}
          title={sellingPayment ? undefined : 'Payment receipt details'}
          defaultCausal={notes}
          defaultTotal={paidAmount}
          defaultPaid={paidAmount}
          defaultResidual={newRest}
          initial={
            taxDocument
              ? {
                  ...taxDocument,
                  total: paidAmount,
                  paid: paidAmount,
                  residualTotal: newRest,
                }
              : undefined
          }
          onClose={() => setTaxModalOpen(false)}
          onSave={(values) => {
            setTaxDocument(values);
            setReceiptNumber(values.documentNumber);
            setTaxModalOpen(false);
            setCreateReceipt(true);
          }}
        />
      )}
    </>
  );
}
