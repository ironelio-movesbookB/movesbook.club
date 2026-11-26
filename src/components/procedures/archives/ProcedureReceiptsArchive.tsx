'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import ProcedureArchiveShell from '@/components/procedures/ProcedureArchiveShell';
import ProcedureArchiveTable from '@/components/procedures/ProcedureArchiveTable';
import ProcedurePagination from '@/components/procedures/ProcedurePagination';
import {
  DeleteRowButton,
  EditRowButton,
  PrintRowButton,
  usePasswordGate,
  ViewPdfRowButton,
} from '@/components/procedures/ArchiveRowActions';
import { openReceiptPdf } from '@/lib/club/receiptPdfClient';
import { printAcceptanceReceipt } from '@/components/procedures/printAcceptanceReceipt';
import ArchiveScopeRadios, { useArchiveScope } from '@/components/procedures/ArchiveScopeRadios';
import ArchiveListToolbar from '@/components/procedures/ArchiveListToolbar';
import { useArchiveListFilters } from '@/components/procedures/useArchiveListFilters';
import { buildProcedureColumns } from '@/components/procedures/configs/buildColumns';
import EditReceiptModal from '@/components/club/archives/EditReceiptModal';
import SendReceiptPdfModal from '@/components/procedures/SendReceiptPdfModal';
import { createProcedureClient, type ProcedureReceiptView } from '@/lib/club/procedureClient';
import {
  getProcedureDefinition,
  getProcedureTabs,
  type ProcedureArchiveTabId,
} from '@/lib/procedures/registry';
import type { ProcedureTypeCode } from '@/lib/procedures/types';
import type { Member } from '@/types/clubTable';

type Props = {
  procedureCode: ProcedureTypeCode;
  activeTab: ProcedureArchiveTabId;
};

function toReceiptRow(
  receipt: ProcedureReceiptView,
  onEdit: (receipt: ProcedureReceiptView) => void,
  onDelete: (id: string) => void,
  onView: (id: string) => void,
  onPrint?: (receipt: ProcedureReceiptView) => void
): Member {
  return {
    id: receipt.id,
    name: receipt.memberName,
    email: receipt.memberEmail ?? undefined,
    typology: receipt.typology,
    service: receipt.primaryLabel,
    insertDate: receipt.receiptDate ?? undefined,
    category: receipt.documentType,
    contract: receipt.documentNumber,
    value: receipt.cost,
    paid: receipt.paymentIn,
    payMod: receipt.payMode ?? undefined,
    casual: receipt.annotations,
    operator: receipt.operatorName,
    print: onPrint ? <PrintRowButton onClick={() => onPrint(receipt)} /> : undefined,
    view: <ViewPdfRowButton onClick={() => onView(receipt.id)} />,
    edit: <EditRowButton onClick={() => onEdit(receipt)} />,
    delete: <DeleteRowButton onClick={() => onDelete(receipt.id)} />,
  };
}

function ProcedureReceiptsArchiveInner({ procedureCode, activeTab }: Props) {
  const def = getProcedureDefinition(procedureCode)!;
  const client = useMemo(() => createProcedureClient(procedureCode), [procedureCode]);
  const columns = useMemo(() => buildProcedureColumns(def), [def]);
  const scope = useArchiveScope();
  const filters = useArchiveListFilters();
  const { request: requestPassword, modal: passwordModal } = usePasswordGate();
  const isOut = def.metadataKeys.direction === 'OUT';

  const [data, setData] = useState<Member[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(client.pageSize);
  const [total, setTotal] = useState(0);
  const [editTarget, setEditTarget] = useState<ProcedureReceiptView | null>(null);
  const [sendPdfIds, setSendPdfIds] = useState<string[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await client.fetchReceipts({
        page,
        pageSize,
        ...scope.filters,
        ...filters.applied,
      });
      setTotal(res.total);
      const printReceipt = isOut
        ? (receipt: ProcedureReceiptView) => {
            const opened = printAcceptanceReceipt({
              clubName: res.clubName,
              recipientName: receipt.memberName,
              amount: receipt.paymentIn,
              paymentDate: receipt.receiptDate,
              detail: receipt.primaryLabel,
              notes: receipt.annotations,
              operatorName: receipt.operatorName,
              typology: receipt.typology,
              documentType: receipt.documentType,
              documentNumber: receipt.documentNumber,
              totalAmount: receipt.cost,
              residualAmount: receipt.residual,
            });
            if (!opened) setError('Allow pop-ups for this site to print the receipt.');
          }
        : undefined;
      setData(
        res.items.map((receipt) =>
          toReceiptRow(
            receipt,
            (target) => requestPassword(() => setEditTarget(target)),
            (id) =>
              requestPassword(async () => {
                try {
                  await client.deleteReceipt(id);
                  load();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Delete failed');
                }
              }),
            (id) =>
              void openReceiptPdf(id).catch((e: unknown) =>
                setError(e instanceof Error ? e.message : 'Could not open the PDF')
              ),
            printReceipt
          )
        )
      );
      setSelectedIds(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [client, isOut, page, pageSize, scope.filters, filters.applied, requestPassword]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [filters.applied, scope.filters]);

  function handleDeleteSelected() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    requestPassword(async () => {
      try {
        for (const id of ids) {
          await client.deleteReceipt(id);
        }
        setSelectedIds(new Set());
        load();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Delete failed');
      }
    });
  }

  return (
    <ProcedureArchiveShell
      title={def.archiveTitles.receipts}
      activeTab={activeTab}
      tabs={getProcedureTabs(procedureCode, activeTab, scope.recordId, scope.memberId)}
      tabsTrailing={
        <ArchiveScopeRadios state={scope} name="receiptsScope" onChange={() => setPage(1)} />
      }
      error={error}
      footerHint={
        isOut
          ? 'Print the receipt for the recipient to sign for acceptance of the payment · Edit and Delete ask for your password.'
          : 'Check rows to delete selected · Edit and Delete ask for your password.'
      }
    >
      <ArchiveListToolbar
        title={`Filter · ${def.archiveTitles.receipts}`}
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
        sendDataTitle="Mail the PDF of the checked receipts"
        onSendData={() => {
          if (selectedIds.size === 0) {
            setError('Check one or more receipts to send their PDF.');
            return;
          }
          setSendPdfIds(Array.from(selectedIds));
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
        columns={columns.receiptColumns}
        rows={data}
        loading={loading}
        selectable
        selectOnlyOpenRest={false}
        selectedIds={selectedIds}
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
      />

      {passwordModal}

      {sendPdfIds && <SendReceiptPdfModal receiptIds={sendPdfIds} onClose={() => setSendPdfIds(null)} />}

      {editTarget && (
        <EditReceiptModal
          isOpen
          procedureCode={procedureCode}
          onClose={() => setEditTarget(null)}
          onSaved={() => load()}
          receipt={{
            id: editTarget.id,
            documentType: editTarget.documentType,
            documentNumber: editTarget.documentNumber,
            annotations: editTarget.annotations,
          }}
        />
      )}
    </ProcedureArchiveShell>
  );
}

export default function ProcedureReceiptsArchive(props: Props) {
  return (
    <Suspense fallback={<div className="p-6 text-gray-500">Loading...</div>}>
      <ProcedureReceiptsArchiveInner {...props} />
    </Suspense>
  );
}
