'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import ProcedureArchiveShell from '@/components/procedures/ProcedureArchiveShell';
import ProcedureArchiveTable from '@/components/procedures/ProcedureArchiveTable';
import ProcedurePagination from '@/components/procedures/ProcedurePagination';
import ArchiveListToolbar from '@/components/procedures/ArchiveListToolbar';
import { useArchiveListFilters } from '@/components/procedures/useArchiveListFilters';
import TaxDocumentModal, {
  type TaxDocumentFormValues,
} from '@/components/procedures/TaxDocumentModal';
import {
  DeleteRowButton,
  EditRowButton,
  usePasswordGate,
  ViewPdfRowButton,
} from '@/components/procedures/ArchiveRowActions';
import { openReceiptPdf } from '@/lib/club/receiptPdfClient';
import ArchiveScopeRadios, { useArchiveScope } from '@/components/procedures/ArchiveScopeRadios';
import SendReceiptPdfModal from '@/components/procedures/SendReceiptPdfModal';
import PublicLinkBanner from '@/components/club/sponsors/PublicLinkBanner';
import type { ProcedureTab } from '@/components/procedures/types';
import { archiveScopeQuery } from '@/lib/club/archives/archiveScope';
import { fetchClubArchive } from '@/lib/club/archives/clubArchiveClient';
import { createProcedureClient } from '@/lib/club/procedureClient';
import type { ProcedureTypeCode } from '@/lib/procedures/types';
import { clubApiFetch, formatDate, formatEuro } from '@/lib/club/servicePurchasesClient';
import { payModeLabel } from '@/lib/procedures/payModes';
import type { Column, Member } from '@/types/clubTable';

const PAGE_SIZE = 25;

const columns: Column[] = [
  { key: 'name', header: 'Full Name' },
  { key: 'typology', header: 'Typology' },
  { key: 'service', header: 'Detail' },
  { key: 'insertDate', header: 'Date', render: (v) => formatDate(v) },
  { key: 'category', header: 'Document' },
  { key: 'contract', header: 'No. of document' },
  { key: 'value', header: 'Cost', render: (v) => formatEuro(v) },
  // Expenses/credits are paid by the club (OUT); sales/debts are cashed in (IN).
  { key: 'paymentIn', header: 'Payment IN', render: (v) => (v == null ? '' : formatEuro(v)) },
  {
    key: 'paymentOut',
    header: 'Payment OUT',
    render: (v) => (v == null ? '' : <span className="text-red-700">{formatEuro(v)}</span>),
  },
  {
    key: 'payMod',
    header: 'Pay mode',
    render: (v) => (v ? payModeLabel(String(v)) : '-'),
  },
  { key: 'casual', header: 'Annotations' },
  { key: 'operator', header: 'Operator' },
  { key: 'view', header: 'View', sortable: false },
  { key: 'edit', header: 'Edit', sortable: false },
  { key: 'delete', header: 'Delete', sortable: false },
];

function recordIdOf(row: Member): string | undefined {
  return row.procedureRecordId ?? row.id;
}

function ArchiveReceiptsPageInner() {
  const scope = useArchiveScope();
  const filters = useArchiveListFilters();
  const [data, setData] = useState<Member[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [total, setTotal] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [taxTarget, setTaxTarget] = useState<Member | null>(null);
  const [sendPdfIds, setSendPdfIds] = useState<string[] | null>(null);
  const { request: requestPassword, modal: passwordModal } = usePasswordGate();

  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  const performDelete = useCallback(
    async (row: Member) => {
      const code = row.procedureType as ProcedureTypeCode | undefined;
      if (!code || !row.id) return;
      try {
        await createProcedureClient(code).deleteReceipt(row.id);
        reload();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Delete failed');
      }
    },
    [reload]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchClubArchive('receipts', {
        page,
        pageSize,
        ...scope.filters,
        ...filters.applied,
      });
      setTotal(res.total);
      setData(
        res.items.map((row) => ({
          ...row,
          view: (
            <ViewPdfRowButton
              onClick={() =>
                void openReceiptPdf(String(row.id)).catch((e: unknown) =>
                  setError(e instanceof Error ? e.message : 'Could not open the PDF'),
                )
              }
            />
          ),
          edit: <EditRowButton onClick={() => requestPassword(() => setTaxTarget(row))} />,
          delete: <DeleteRowButton onClick={() => requestPassword(() => performDelete(row))} />,
        }))
      );
      setSelectedIds(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, scope.filters, filters.applied, requestPassword, performDelete]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  useEffect(() => {
    setPage(1);
  }, [filters.applied, scope.filters]);

  // Same as Deadlines: the selected row travels to sibling archives via recordId + memberId.
  const selectedRow = useMemo(
    () => (selectedId ? data.find((r) => r.id === selectedId) ?? null : null),
    [data, selectedId]
  );
  const scopeQuery = archiveScopeQuery(
    selectedRow ? recordIdOf(selectedRow) : scope.recordId,
    selectedRow?.userId ?? selectedRow?.memberId ?? scope.memberId
  );

  const [share, setShare] = useState<{ receiptId: string; path: string } | null>(null);
  const [shareError, setShareError] = useState('');
  useEffect(() => {
    if (!selectedId) {
      setShare(null);
      return;
    }
    let active = true;
    setShareError('');
    clubApiFetch<{ path: string }>(`/api/club/receipts/${encodeURIComponent(selectedId)}/share`, { method: 'POST' })
      .then((res) => {
        if (active) setShare({ receiptId: selectedId, path: res.path });
      })
      .catch((e) => {
        if (!active) return;
        setShare(null);
        setShareError(e instanceof Error ? e.message : 'Could not create the link');
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  const tabs: ProcedureTab[] = [
    { id: 'deadlines', label: 'Archive of Deadlines', href: `/clubs/archive_deadlines${scopeQuery}` },
    { id: 'payments', label: 'Archive of Payments', href: `/clubs/archive_payments${scopeQuery}` },
    { id: 'receipts', label: 'Archive of Receipts', href: `/clubs/archive_receipts${scopeQuery}` },
  ];

  const handleSaveTaxDocument = useCallback(
    async (values: TaxDocumentFormValues) => {
      if (!taxTarget?.id || !taxTarget.procedureType) {
        throw new Error('Receipt type is missing');
      }
      await clubApiFetch(
        `/api/club/procedures/${encodeURIComponent(taxTarget.procedureType)}/receipts/${encodeURIComponent(taxTarget.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            documentType: values.documentType || undefined,
            documentNumber: values.documentNumber || undefined,
            annotations: values.causal || undefined,
          }),
        }
      );
      reload();
    },
    [taxTarget, reload]
  );

  function handleDeleteSelected() {
    const rows = data.filter((r) => r.id && selectedIds.has(r.id));
    if (rows.length === 0) return;
    requestPassword(async () => {
      try {
        for (const row of rows) {
          const code = row.procedureType as ProcedureTypeCode | undefined;
          if (!code || !row.id) continue;
          await createProcedureClient(code).deleteReceipt(row.id);
        }
        setSelectedIds(new Set());
        reload();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Delete failed');
      }
    });
  }

  return (
    <ProcedureArchiveShell
      title="Archive of Receipts"
      activeTab="receipts"
      tabs={tabs}
      tabsTrailing={
        <ArchiveScopeRadios state={scope} name="receiptsScope" onChange={() => setPage(1)} />
      }
      error={error}
      footerHint="All typologies (Services, Products, Expenses, Member debts, Events, …). Select a row then open Deadlines/Payments to keep that record/member. Select a row to share its public link. Double-click a row to open the receipt. Check rows to delete selected. Edit and Delete ask for your password."
    >
      <div className="mb-3">
        {share && selectedRow ? (
          <PublicLinkBanner
            title={`Receipt ${String(selectedRow.contract || '')} — ${String(selectedRow.name || '')}`.trim()}
            description="Public read-only page of the selected receipt: open it, copy the link, download the QR code or share it."
            path={share.path}
            qrFileName={`receipt-${String(selectedRow.contract || share.receiptId)}`}
            mailShareOnly
            defaultMailTo={selectedRow.email?.trim() || undefined}
          />
        ) : (
          <div className="rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 px-5 py-3 text-sm text-white shadow">
            <span className="font-bold">Share a receipt</span>
            <span className="ml-2 text-blue-100">
              {shareError || 'Select a receipt in the list to get its public link, QR code and share buttons.'}
            </span>
          </div>
        )}
      </div>
      <ArchiveListToolbar
        title="Filter · Archive of Receipts"
        values={filters.draft}
        onChange={filters.onChange}
        onApply={() => {
          if (filters.apply()) setPage(1);
        }}
        onClear={() => {
          filters.clear();
          setPage(1);
        }}
        dateRangeError={filters.dateRangeError}
        selectedCount={selectedIds.size}
        onDeleteSelected={handleDeleteSelected}
        sendDataTitle="Mail the PDF of the checked (or selected) receipts"
        onSendData={() => {
          const ids = selectedIds.size > 0 ? Array.from(selectedIds) : selectedId ? [selectedId] : [];
          if (ids.length === 0) {
            alert('Check one or more receipts to send their PDF.');
            return;
          }
          setSendPdfIds(ids);
        }}
        pagination={
          <ProcedurePagination
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            onPageSizeChange={(n) => {
              setPageSize(n);
              setPage(1);
            }}
          />
        }
      />
      <ProcedureArchiveTable
        columns={columns}
        rows={data}
        selectedId={selectedId}
        loading={loading}
        selectable
        selectOnlyOpenRest={false}
        selectedIds={selectedIds}
        onRowClick={(row) => row.id && setSelectedId(row.id)}
        onToggleSelect={(row) => {
          if (!row.id) return;
          setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(row.id!)) next.delete(row.id!);
            else next.add(row.id!);
            return next;
          });
        }}
        onToggleSelectAll={(checked) => {
          if (!checked) {
            setSelectedIds(new Set());
            return;
          }
          setSelectedIds(new Set(data.map((r) => r.id).filter(Boolean) as string[]));
        }}
        onRowDoubleClick={(row) => {
          if (row.id) requestPassword(() => setTaxTarget(row));
        }}
      />

      {passwordModal}

      {sendPdfIds && <SendReceiptPdfModal receiptIds={sendPdfIds} onClose={() => setSendPdfIds(null)} />}

      {taxTarget && (
        <TaxDocumentModal
          open
          memberName={String(taxTarget.name ?? '')}
          defaultCausal={String(taxTarget.casual ?? '')}
          defaultTotal={Number(taxTarget.paid ?? 0)}
          defaultResidual={Number(taxTarget.residualDebt ?? 0)}
          saveLabel="Save document"
          savedReceipt
          initial={{
            documentType: String(taxTarget.category ?? 'Tax receipt'),
            documentNumber: String(taxTarget.contract ?? ''),
            documentDate:
              typeof taxTarget.insertDate === 'string'
                ? taxTarget.insertDate
                : taxTarget.insertDate
                  ? new Date(taxTarget.insertDate).toISOString().slice(0, 10)
                  : undefined,
            causal: String(taxTarget.casual ?? ''),
            total: Number(taxTarget.paid ?? 0),
            residualTotal: Number(taxTarget.residualDebt ?? 0),
            memberDisplayName: String(taxTarget.name ?? ''),
            originalMemberName: String(taxTarget.name ?? ''),
            memberAlias: String(taxTarget.name ?? ''),
          }}
          onClose={() => setTaxTarget(null)}
          onSave={handleSaveTaxDocument}
        />
      )}
    </ProcedureArchiveShell>
  );
}

export default function ArchiveReceiptsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-gray-500">Loading...</div>}>
      <ArchiveReceiptsPageInner />
    </Suspense>
  );
}
