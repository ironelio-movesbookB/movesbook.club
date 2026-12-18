'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import ProcedureArchiveShell from '@/components/procedures/ProcedureArchiveShell';
import ProcedureArchiveTable from '@/components/procedures/ProcedureArchiveTable';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import {
  DOCUMENT_EXPIRY_CHECK_OPTIONS,
  isDocumentExpiryCheckKind,
  labelForCheckKind,
} from '@/lib/club/documentExpiry/checkKinds';
import { formatDisplayDate, isoDaysFromToday } from '@/lib/club/documentExpiry/eventDates';
import type { DocumentExpiryReceipt } from '@/lib/club/documentExpiry/types';
import type { Column, Member } from '@/types/clubTable';

type CheckingItem = {
  memberId: string;
  name: string;
  surname: string;
  fullName: string;
  image: string | null;
  eventDate: string;
  eventDateDisplay: string;
};

function DocumentExpiryCheckingsInner() {
  const searchParams = useSearchParams();
  const kindParam = String(searchParams?.get('kind') || 'medical-members');
  const kind = isDocumentExpiryCheckKind(kindParam) ? kindParam : 'medical-members';

  const [fromDate, setFromDate] = useState(() => isoDaysFromToday(-30));
  const [toDate, setToDate] = useState(() => isoDaysFromToday(90));
  const [items, setItems] = useState<CheckingItem[]>([]);
  const [receipts, setReceipts] = useState<DocumentExpiryReceipt[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'expirations' | 'received'>('expirations');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        kind,
        from: fromDate || isoDaysFromToday(-30),
        to: toDate || isoDaysFromToday(90),
      });
      const data = await clubApiFetch<{
        items: CheckingItem[];
        receipts: DocumentExpiryReceipt[];
      }>(`/api/club/document-expiry/checkings?${params}`);
      setItems(data.items || []);
      setReceipts(data.receipts || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
      setItems([]);
      setReceipts([]);
    } finally {
      setLoading(false);
    }
  }, [kind, fromDate, toDate]);

  useEffect(() => {
    void load();
  }, [load]);

  const expiryColumns: Column[] = useMemo(
    () => [
      { key: 'surname', header: 'Surname' },
      { key: 'name', header: 'Name' },
      {
        key: 'eventDateDisplay',
        header: 'Expiry date',
        render: (_v, row) =>
          String(row.eventDateDisplay || formatDisplayDate(row.eventDate) || '—'),
      },
    ],
    [],
  );

  const receiptColumns: Column[] = useMemo(
    () => [
      {
        key: 'receivedAt',
        header: 'Date received',
        render: (v) => {
          const iso = String(v || '').slice(0, 10);
          return formatDisplayDate(iso);
        },
      },
      { key: 'memberName', header: 'Member' },
      {
        key: 'documentType',
        header: 'Type of document',
        render: (v) => labelForCheckKind(String(v)) || String(v),
      },
      {
        key: 'fileUrl',
        header: 'File',
        render: (v) =>
          v ? (
            <a
              href={String(v)}
              target="_blank"
              rel="noreferrer"
              className="text-teal-700 underline"
            >
              Open
            </a>
          ) : (
            '—'
          ),
      },
      {
        key: 'verifiedAt',
        header: 'Verified',
        render: (v) => (v ? formatDisplayDate(String(v).slice(0, 10)) : 'Pending'),
      },
    ],
    [],
  );

  const expiryRows = items as unknown as Member[];
  const receiptRows = receipts as unknown as Member[];

  return (
    <ProcedureArchiveShell
      title={`Checkings — ${labelForCheckKind(kind)}`}
      activeTab=""
      tabs={[]}
      error={error || undefined}
      footerHint="Received files stay pending until receptionist or AI verification updates the profile date."
      headerAction={
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-teal-100">
            From
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="mt-0.5 block rounded border border-teal-500 bg-white px-2 py-1 text-sm text-gray-900"
            />
          </label>
          <label className="text-xs text-teal-100">
            To
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="mt-0.5 block rounded border border-teal-500 bg-white px-2 py-1 text-sm text-gray-900"
            />
          </label>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded bg-white px-3 py-1.5 text-sm font-semibold text-teal-800 hover:bg-teal-50"
          >
            Refresh
          </button>
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap gap-2">
        {DOCUMENT_EXPIRY_CHECK_OPTIONS.map((o) => (
          <a
            key={o.kind}
            href={`/clubs/document-expiry?kind=${encodeURIComponent(o.kind)}`}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              o.kind === kind
                ? 'bg-teal-700 text-white'
                : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
            }`}
          >
            {o.label}
          </a>
        ))}
      </div>

      <div className="mb-3 flex gap-2 border-b border-gray-200">
        <button
          type="button"
          onClick={() => setTab('expirations')}
          className={`px-3 py-2 text-sm font-semibold ${
            tab === 'expirations'
              ? 'border-b-2 border-teal-700 text-teal-800'
              : 'text-gray-500'
          }`}
        >
          Expirations ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('received')}
          className={`px-3 py-2 text-sm font-semibold ${
            tab === 'received'
              ? 'border-b-2 border-teal-700 text-teal-800'
              : 'text-gray-500'
          }`}
        >
          Documents received ({receipts.length})
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : tab === 'expirations' ? (
        <ProcedureArchiveTable
          bordered
          columns={expiryColumns}
          rows={expiryRows}
          emptyMessage="No expirations in the selected calendar range."
        />
      ) : (
        <ProcedureArchiveTable
          bordered
          columns={receiptColumns}
          rows={receiptRows}
          emptyMessage="No documents received yet for this type."
        />
      )}
    </ProcedureArchiveShell>
  );
}

export default function DocumentExpiryCheckingsPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-gray-500">Loading…</div>}>
      <DocumentExpiryCheckingsInner />
    </Suspense>
  );
}
