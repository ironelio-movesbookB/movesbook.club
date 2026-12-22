'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import ServicePaymentForm, {
  type ServicePaymentSubmitValues,
} from '@/components/club/services/ServicePaymentForm';
import ProcedureArchiveShell from '@/components/procedures/ProcedureArchiveShell';
import PaymentFormArchiveView, {
  type PaymentFormArchiveTab,
} from '@/components/procedures/PaymentFormArchiveView';
import type { ProcedureTab } from '@/components/procedures/types';
import {
  addPayment,
  fetchFormOptions,
  fetchPaymentsForRecord,
  fetchPurchase,
  updatePurchase,
  type ServiceSaleFormOptions,
  type ServiceSalePayment,
  type ServiceSalePurchase,
} from '@/lib/club/serviceSaleClient';
import { updateInstallment } from '@/lib/club/archives/clubArchiveClient';
import { fetchOtherSettings } from '@/lib/club/otherSettingsClient';
import { createProcedureClient, type ProcedurePaymentView, type ProcedureRecordView } from '@/lib/club/procedureClient';
import { normalizePaymentTypeValue } from '@/lib/procedures/payModes';
import { PROCEDURE_TYPE_CODES } from '@/lib/procedures/types';

function toProductPurchase(record: ProcedureRecordView): ServiceSalePurchase {
  return {
    id: record.id,
    userId: record.userId,
    memberName: record.memberName,
    memberImage: record.memberImage,
    typology: record.typology,
    sectorName: record.secondaryLabel,
    serviceName: record.primaryLabel,
    recordDate: record.recordDate,
    paydate: record.paydate,
    expireDate: record.expireDate,
    createdAt: record.createdAt,
    value: record.value,
    pay: record.pay,
    rest: record.rest,
    notes: record.notes,
    operatorId: record.operatorId,
    operatorName: record.operatorName,
    lastPaymentDate: record.lastPaymentDate,
  };
}

function toProductPayment(payment: ProcedurePaymentView): ServiceSalePayment {
  return {
    id: payment.id,
    spId: payment.recordId,
    memberName: payment.memberName,
    typology: payment.typology,
    serviceName: payment.primaryLabel,
    paymentDate: payment.paymentDate,
    paid: payment.paid,
    balance: payment.balance,
    originalDebt: payment.originalDebt,
    residualDebt: payment.residualDebt,
    description: payment.description,
    operatorId: payment.operatorId,
    operatorName: payment.operatorName,
  };
}

async function loadServiceBundle(recordId: string, extra: string[]) {
  const [purchaseRes, paymentsRes, extras] = await Promise.all([
    fetchPurchase(recordId),
    fetchPaymentsForRecord(recordId, { pageSize: 50 }),
    Promise.all(extra.map(async (extraId) => (await fetchPurchase(extraId)).purchase)),
  ]);
  return { purchaseRes, paymentsRes, extras, productClient: null as ReturnType<typeof createProcedureClient> | null };
}

async function loadProductBundle(recordId: string, extra: string[]) {
  const productClient = createProcedureClient(PROCEDURE_TYPE_CODES.PRODUCT_SALE);
  const [purchaseRes, paymentsRes, extras] = await Promise.all([
    productClient.fetchRecord(recordId).then((res) => ({ purchase: toProductPurchase(res.record) })),
    productClient.fetchPayments({ recordId, pageSize: 50 }).then((res) => ({
      items: res.items.map(toProductPayment),
    })),
    Promise.all(
      extra.map(async (extraId) => toProductPurchase((await productClient.fetchRecord(extraId)).record)),
    ),
  ]);
  return { purchaseRes, paymentsRes, extras, productClient };
}

function PaymentDetailPageInner() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = String(params?.id ?? '');
  const hintedProductSale = searchParams?.get('type') === 'product_sale';
  const [productSale, setProductSale] = useState(hintedProductSale);
  const procedureCode = productSale ? PROCEDURE_TYPE_CODES.PRODUCT_SALE : 'service_sale';

  const extraIds = useMemo(() => {
    const raw = searchParams?.get('ids') ?? '';
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && s !== id);
  }, [searchParams, id]);

  const [purchase, setPurchase] = useState<ServiceSalePurchase | null>(null);
  const [extraPurchases, setExtraPurchases] = useState<ServiceSalePurchase[]>([]);
  const [payments, setPayments] = useState<ServiceSalePayment[]>([]);
  const [options, setOptions] = useState<ServiceSaleFormOptions | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [otherSettings, setOtherSettings] = useState<{
    operatorPassStatus: string;
    calTaxStatus: boolean;
    notEnterCustData: boolean;
  } | null>(null);
  const autoPaid = useRef(false);
  const [scopedRecordIds, setScopedRecordIds] = useState<string[]>([id].filter(Boolean));
  const [view, setView] = useState<'deadline' | PaymentFormArchiveTab>('deadline');

  useEffect(() => {
    setProductSale(hintedProductSale);
  }, [hintedProductSale, id]);

  const load = useCallback(async () => {
    try {
      const [bundle, formOptions, settings] = await Promise.all([
        hintedProductSale
          ? loadProductBundle(id, extraIds)
          : loadServiceBundle(id, extraIds).catch(() => loadProductBundle(id, extraIds)),
        fetchFormOptions(),
        fetchOtherSettings().catch(() => ({
          formPayDeadlineStatus: 'Yes',
          operatorPassStatus: 'Yes',
          calTaxStatus: false,
          notEnterCustData: false,
        })),
      ]);
      const { purchaseRes, paymentsRes, extras, productClient } = bundle;
      setProductSale(Boolean(productClient));

      const primary = purchaseRes.purchase;
      const validExtras = extras.filter(
        (p) => p.userId === primary.userId && p.rest > 0 && p.id !== primary.id
      );

      setPurchase(primary);
      setExtraPurchases(validExtras);
      setPayments(paymentsRes.items);
      setOptions(formOptions);
      setOtherSettings({
        operatorPassStatus: settings.operatorPassStatus,
        calTaxStatus: settings.calTaxStatus,
        notEnterCustData: settings.notEnterCustData ?? false,
      });

      if (
        settings.formPayDeadlineStatus === 'No' &&
        primary.rest > 0 &&
        validExtras.length === 0 &&
        !autoPaid.current
      ) {
        autoPaid.current = true;
        const defaultOperatorId = formOptions.currentOperatorId ?? formOptions.operators[0]?.id;
        if (defaultOperatorId) {
          const autoInput = {
            amountPaid: primary.rest,
            paymentDate: new Date().toISOString().slice(0, 10),
            description: 'Auto-payment (deadline form disabled)',
            payMode: 'cash',
            operatorId: defaultOperatorId,
            createReceipt: false,
          };
          if (productClient) await productClient.addPayment(id, autoInput);
          else await addPayment(id, autoInput);
          const reloaded = productClient
          ? { purchase: toProductPurchase((await productClient.fetchRecord(id)).record) }
          : await fetchPurchase(id);
          setPurchase(reloaded.purchase);
          setSuccess(`Payment fully auto-settled (€${primary.rest.toFixed(2)}). Debt set to €0.`);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    }
  }, [id, extraIds, hintedProductSale]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleAddToRecordTotal(additionalAmount: number): Promise<void> {
    if (!purchase) return;
    const newTotal = purchase.value + additionalAmount;
    if (productSale) {
      await createProcedureClient(PROCEDURE_TYPE_CODES.PRODUCT_SALE).updateRecord(id, { totalAmount: newTotal });
    } else {
      await updatePurchase(id, { totalAmount: newTotal });
    }
    setPurchase((prev) =>
      prev ? { ...prev, value: newTotal, rest: prev.rest + additionalAmount } : prev
    );
  }

  async function handleSubmit(values: ServicePaymentSubmitValues) {
    setError('');
    setSuccess('');

    setSaving(true);
    try {
      const productClient = productSale ? createProcedureClient(PROCEDURE_TYPE_CODES.PRODUCT_SALE) : null;
      const pay = (
        recordId: string,
        input: Parameters<typeof addPayment>[1],
      ) => (productClient ? productClient.addPayment(recordId, input) : addPayment(recordId, input));
      const totalDistributed = values.distributions.reduce((s, d) => s + d.amount, 0);
      if (totalDistributed <= 0) {
        setError('No amount to distribute.');
        return;
      }
      if (Math.abs(totalDistributed - values.amountPaid) > 0.02) {
        setError(
          `Refusing to save: Amount paid (€${values.amountPaid.toFixed(2)}) does not match allocated (€${totalDistributed.toFixed(2)}).`
        );
        return;
      }

      if (values.multiRecord) {
        let receiptCreated = false;
        for (const dist of values.distributions) {
          if (dist.amount <= 0) continue;
          const recordId = dist.recordId ?? dist.installmentId;
          const makeReceipt = Boolean(values.createReceipt) && !receiptCreated;
          await pay(recordId, {
            amountPaid: dist.amount,
            paymentDate: values.paymentDate,
            description: values.description,
            payMode: values.payMode,
            paymentType: values.paymentType,
            creditVoucherAmount: dist.creditVoucherAmount,
            taxDoc: makeReceipt ? values.taxDoc : false,
            operatorId: values.operatorId,
            operatorPassword: values.operatorPassword,
            requireOperatorPassword: values.requireOperatorPassword,
            debtTotal: values.debtTotal,
            debtExpire: values.debtExpire,
            payWith: values.payWith,
            taxDocument: makeReceipt ? values.taxDocument : undefined,
            createReceipt: makeReceipt,
            receiptNumber: makeReceipt ? values.receiptNumber : undefined,
            receiptAnnotations: makeReceipt ? values.description : undefined,
            receiptDocumentType: makeReceipt ? values.receiptDocumentType : undefined,
          });
          if (makeReceipt) receiptCreated = true;
        }
      } else {
        let receiptCreated = false;
        for (const dist of values.distributions) {
          if (dist.amount <= 0) continue;
          const makeReceipt = Boolean(values.createReceipt) && !receiptCreated;
          await pay(id, {
            amountPaid: dist.amount,
            paymentDate: values.paymentDate,
            description: values.description,
            payMode: values.payMode,
            paymentType: values.paymentType,
            creditVoucherAmount: dist.creditVoucherAmount,
            taxDoc: makeReceipt ? values.taxDoc : false,
            operatorId: values.operatorId,
            operatorPassword: values.operatorPassword,
            requireOperatorPassword: values.requireOperatorPassword,
            debtTotal: values.debtTotal,
            debtExpire: values.debtExpire,
            payWith: values.payWith,
            taxDocument: makeReceipt ? values.taxDocument : undefined,
            createReceipt: makeReceipt,
            receiptNumber: makeReceipt ? values.receiptNumber : undefined,
            receiptAnnotations: makeReceipt ? values.description : undefined,
            receiptDocumentType: makeReceipt ? values.receiptDocumentType : undefined,
          });
          if (makeReceipt) receiptCreated = true;
          if (dist.installmentId !== 'current') {
            await updateInstallment(procedureCode, id, dist.installmentId, {
              paid: dist.newPaid,
              balance: dist.newBalance,
            });
          }
        }
      }
      setSuccess(
        values.multiRecord
          ? 'Payments saved across selected deadlines.'
          : 'Payment saved successfully.'
      );
      // Wait a brief moment to show success message before closing
      setTimeout(() => router.push(productSale ? '/clubs/archive_deadlines' : '/clubs/dead_line'), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setSaving(false);
    }
  }

  if ((!purchase || !options) && !error) {
    return <div className="p-6 text-gray-500">Loading...</div>;
  }

  const openRecords = purchase
    ? [purchase, ...extraPurchases].filter(
        (record) => record.id === purchase.id || scopedRecordIds.includes(record.id),
      )
    : [];
  // In-form Historical / Payments / Receipts (product already had this; service gets the same).
  const formTabs: ProcedureTab[] = [
    { id: 'historical', label: 'Historical', onClick: () => setView('records') },
    { id: 'deadline', label: 'Payment form', onClick: () => setView('deadline') },
    { id: 'payments', label: 'Payments', onClick: () => setView('payments') },
    { id: 'receipts', label: 'Receipts', onClick: () => setView('receipts') },
  ];
  const activeTab = view === 'records' ? 'historical' : view === 'deadline' ? 'deadline' : view;

  return (
    <div className="p-4 max-w-4xl mx-auto">
      <ProcedureArchiveShell
        title={
          extraPurchases.length > 0
            ? `Payment — More deadlines${purchase ? ` of ${purchase.memberName}` : ''}`
            : `Payment — Deadline${purchase ? ` of ${purchase.memberName}` : ''}`
        }
        member={
          purchase
            ? {
                name: purchase.memberName,
                image: purchase.memberImage,
              }
            : undefined
        }
        activeTab={activeTab}
        tabs={formTabs}
        error={!purchase ? error : undefined}
      >
        {view !== 'deadline' && (
          <PaymentFormArchiveView
            procedureCode={procedureCode}
            tab={view}
            records={openRecords}
          />
        )}
        {purchase && options && (
          <div className={view !== 'deadline' ? 'hidden' : undefined}>
            <ServicePaymentForm
              purchase={purchase}
              extraPurchases={extraPurchases}
              payments={payments}
              options={options}
              procedureType={procedureCode}
              saving={saving}
              error={error}
              success={success}
              onSubmit={handleSubmit}
              onCancel={() => router.push(productSale ? '/clubs/archive_deadlines' : '/clubs/dead_line')}
              onAddToRecordTotal={
                extraPurchases.length > 0 ? undefined : handleAddToRecordTotal
              }
              defaultPayMode={normalizePaymentTypeValue(searchParams?.get('payMode')) || undefined}
              operatorPassStatus={otherSettings?.operatorPassStatus ?? 'Yes'}
              notEnterCustData={otherSettings?.notEnterCustData ?? false}
              onSelectedRecordIdsChange={(ids) => {
                setScopedRecordIds((prev) => {
                  if (
                    prev.length === ids.length &&
                    prev.every((id, i) => id === ids[i])
                  ) {
                    return prev;
                  }
                  return ids;
                });
              }}
            />
          </div>
        )}
      </ProcedureArchiveShell>
    </div>
  );
}

export default function PaymentDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-gray-500">Loading...</div>}>
      <PaymentDetailPageInner />
    </Suspense>
  );
}
