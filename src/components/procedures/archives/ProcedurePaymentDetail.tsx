'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Eye } from 'lucide-react';
import ProcedureArchiveShell from '@/components/procedures/ProcedureArchiveShell';
import PaymentForm from '@/components/procedures/PaymentForm';
import PaymentFormArchiveView from '@/components/procedures/PaymentFormArchiveView';
import PaymentLinkChannelModal, {
  type PaymentLinkChannel,
  type PaymentLinkResult,
} from '@/components/club/PaymentLinkChannelModal';
import { createProcedureClient } from '@/lib/club/procedureClient';
import { fetchOtherSettings } from '@/lib/club/otherSettingsClient';
import { clubApiFetch, formatDate, formatEuro } from '@/lib/club/servicePurchasesClient';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import { getProcedureDefinition } from '@/lib/procedures/registry';
import { PROCEDURE_TYPE_CODES, type ProcedureTypeCode } from '@/lib/procedures/types';
import type { ProcedureRecordView } from '@/lib/club/procedureClient';
import type { ServiceSalePurchase } from '@/lib/club/serviceSaleClient';
import type { PaymentFormValues, ProcedureTab } from '@/components/procedures/types';

type FormView = 'deadline' | 'records' | 'payments' | 'receipts';

/** Shape expected by the in-form Historical / Payments / Receipts tables. */
function toArchiveRecord(record: ProcedureRecordView): ServiceSalePurchase {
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

type Props = {
  procedureCode: ProcedureTypeCode;
};

function MemberPicture({ name, src }: { name: string; src: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-teal-100 text-lg font-semibold text-teal-800">
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        name.trim().charAt(0).toUpperCase() || '?'
      )}
    </span>
  );
}

export default function ProcedurePaymentDetail({ procedureCode }: Props) {
  const params = useParams();
  const router = useRouter();
  const id = String(params?.id ?? '');
  const def = getProcedureDefinition(procedureCode)!;
  const client = useMemo(() => createProcedureClient(procedureCode), [procedureCode]);

  const [record, setRecord] = useState<ProcedureRecordView | null>(null);
  const [operators, setOperators] = useState<{ id: string; name: string }[]>([]);
  const [defaultOperatorId, setDefaultOperatorId] = useState<string | null>(null);
  const [passwordRequired, setPasswordRequired] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [receiptCreationFailed, setReceiptCreationFailed] = useState(false);
  const [linkValues, setLinkValues] = useState<PaymentFormValues | null>(null);
  const [view, setView] = useState<FormView>('deadline');

  const load = useCallback(async () => {
    try {
      const res = await client.fetchRecord(id);
      setRecord(res.record);
      if (procedureCode === PROCEDURE_TYPE_CODES.PRODUCT_SALE) {
        const options = await client.fetchFormOptions<{
          operators: { id: string; name: string }[];
          currentOperatorId: string | null;
        }>();
        setOperators(options.operators ?? []);
        setDefaultOperatorId(options.currentOperatorId);
        const settings = await fetchOtherSettings().catch(() => null);
        const status = settings?.operatorPassStatus?.trim().toLowerCase() ?? 'yes';
        setPasswordRequired(['yes', 'y', '1', 'true', 't'].includes(status));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    }
  }, [client, id, procedureCode]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit(values: PaymentFormValues): Promise<boolean> {
    setError('');
    setSuccess('');
    setReceiptId(null);
    setReceiptCreationFailed(false);

    if (record && values.amountPaid > record.rest) {
      setError('Payment exceeds remaining balance.');
      return false;
    }

    setSaving(true);
    try {
      const result = await client.addPayment(id, {
        amountPaid: values.amountPaid,
        paymentDate: values.paymentDate,
        notes: values.notes,
        payMode: values.payMode,
        operatorId: values.operatorId,
        operatorPassword: values.operatorPassword,
        createReceipt: values.createReceipt,
        receiptDocumentType:
          typeof values.taxDocument?.documentType === 'string' ? values.taxDocument.documentType : 'Invoice',
        receiptNumber: values.receiptNumber || undefined,
        receiptAnnotations: values.notes,
        taxDocument: values.taxDocument,
        serviceName: record?.primaryLabel,
      });
      setReceiptId(result.receiptId);
      setReceiptCreationFailed(
        Boolean(values.createReceipt && result.receiptCreationFailed),
      );
      setSuccess('Payment saved successfully.');
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed');
      return false;
    } finally {
      setSaving(false);
    }
  }

  function handleRequestSendLink(values: PaymentFormValues) {
    setError('');
    setSuccess('');
    if (!record?.userId) {
      setError('This selling has no member. Pick a member before sharing a payment link.');
      return;
    }
    if (values.amountPaid > record.rest) {
      setError('Payment exceeds remaining balance.');
      return;
    }
    setLinkValues(values);
  }

  async function sendPaymentLink(
    channel: PaymentLinkChannel,
    email: string,
  ): Promise<PaymentLinkResult> {
    if (!linkValues || !record?.userId) throw new Error('Nothing to send');
    const tax = linkValues.taxDocument as
      | { documentType?: string; documentNumber?: string; causal?: string }
      | undefined;
    return clubApiFetch<PaymentLinkResult>('/api/club/member-online-payments', {
      method: 'POST',
      body: JSON.stringify({
        memberUserId: record.userId,
        amountEur: linkValues.amountPaid,
        description: linkValues.notes.trim() || record.primaryLabel || 'Product',
        payMode: linkValues.payMode,
        procedureType: procedureCode,
        operatorId: linkValues.operatorId,
        paymentDate: linkValues.paymentDate,
        lines: [{ recordId: id, amount: linkValues.amountPaid }],
        channel,
        email,
        receipt: linkValues.createReceipt
          ? {
              documentType: tax?.documentType || undefined,
              documentNumber: tax?.documentNumber || linkValues.receiptNumber || undefined,
              annotations: tax?.causal || linkValues.notes.trim() || undefined,
              serviceName: record.primaryLabel,
            }
          : null,
      }),
    });
  }

  const formTabs: ProcedureTab[] = useMemo(
    () => [
      { id: 'historical', label: 'Historical', onClick: () => setView('records') },
      {
        id: 'deadline',
        label: 'Archive of Deadlines',
        onClick: () => setView('deadline'),
      },
      { id: 'payments', label: 'Payments', onClick: () => setView('payments') },
      { id: 'receipts', label: 'Receipts', onClick: () => setView('receipts') },
    ],
    [],
  );

  const activeTabId =
    view === 'records' ? 'historical' : view === 'deadline' ? 'deadline' : view;

  if (!record && !error) {
    return <div className="p-6 text-gray-500">Loading...</div>;
  }

  return (
    <div className="p-4 max-w-4xl mx-auto">
      <ProcedureArchiveShell
        title={record ? 'Payment — Deadline' : def.archiveTitles.paymentForm}
        activeTab={activeTabId}
        tabs={formTabs}
        member={
          record
            ? {
                name: record.memberName,
                image: resolvePublicImageUrl(record.memberImage),
              }
            : undefined
        }
        error={!record ? error : undefined}
      >
        {view !== 'deadline' && record && (
          <PaymentFormArchiveView
            tab={view}
            records={[toArchiveRecord(record)]}
            procedureCode={procedureCode}
          />
        )}

        {/* Keep form mounted (hidden) so operator/pay state survives tab switches — same as clubs/payment_detail. */}
        <div className={view === 'deadline' ? undefined : 'hidden'}>
          {record && (
            <div className="mb-4 flex items-center gap-3 rounded border border-gray-200 bg-gray-50 p-4 text-sm">
              {procedureCode === PROCEDURE_TYPE_CODES.PRODUCT_SALE && (
                <MemberPicture
                  name={record.memberName}
                  src={resolvePublicImageUrl(record.memberImage)}
                />
              )}
              <div>
                <p>
                  <strong>{record.memberName}</strong> — {record.primaryLabel}
                </p>
                <p className="mt-1 text-gray-600">
                  Total {formatEuro(record.value)} · Paid {formatEuro(record.pay)} · Balance{' '}
                  <span className="font-semibold text-red-700">{formatEuro(record.rest)}</span>
                </p>
                <p className="text-gray-500">Record date: {formatDate(record.paydate)}</p>
              </div>
            </div>
          )}

          {record && record.rest > 0 && (
            <PaymentForm
              maxAmount={record.rest}
              memberName={record.memberName}
              totalAmount={record.value}
              saving={saving || Boolean(linkValues)}
              error={error}
              success={success}
              onSubmit={handleSubmit}
              onRequestSendLink={
                procedureCode === PROCEDURE_TYPE_CODES.PRODUCT_SALE
                  ? handleRequestSendLink
                  : undefined
              }
              onCancel={() => router.push(def.routes.deadlines)}
              sellingPayment={
                procedureCode === PROCEDURE_TYPE_CODES.PRODUCT_SALE
                  ? {
                      memberName: record.memberName,
                      operators,
                      defaultOperatorId,
                      passwordRequired,
                    }
                  : undefined
              }
            />
          )}

          {receiptCreationFailed && (
            <p
              role="alert"
              className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
            >
              Payment saved, but the receipt could not be created. Please contact your
              administrator before retrying the payment.
            </p>
          )}
          {receiptId && (
            <button
              type="button"
              onClick={() =>
                router.push(`${def.routes.receipts}?recordId=${encodeURIComponent(id)}`)
              }
              className="mt-3 inline-flex items-center gap-2 rounded bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              View receipt
            </button>
          )}

          {record && record.rest <= 0 && (
            <p className="text-green-700 font-medium">This record is fully paid.</p>
          )}
        </div>

        {record && procedureCode === PROCEDURE_TYPE_CODES.PRODUCT_SALE && (
          <PaymentLinkChannelModal
            open={Boolean(linkValues)}
            memberUserId={record.userId}
            memberName={record.memberName}
            amountEur={linkValues?.amountPaid ?? 0}
            onClose={() => setLinkValues(null)}
            sendLink={sendPaymentLink}
            onSent={(notice) => {
              setLinkValues(null);
              window.alert(notice);
              router.push(def.routes.deadlines);
            }}
          />
        )}
      </ProcedureArchiveShell>
    </div>
  );
}
