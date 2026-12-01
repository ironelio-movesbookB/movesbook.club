'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import ProcedureArchiveShell from '@/components/procedures/ProcedureArchiveShell';
import ProcedureArchiveTable from '@/components/procedures/ProcedureArchiveTable';
import ProcedurePagination from '@/components/procedures/ProcedurePagination';
import ArchiveListToolbar from '@/components/procedures/ArchiveListToolbar';
import { useArchiveListFilters } from '@/components/procedures/useArchiveListFilters';
import {
  DeleteRowButton,
  EditRowButton,
  usePasswordGate,
} from '@/components/procedures/ArchiveRowActions';
import ArchiveScopeRadios, { useArchiveScope } from '@/components/procedures/ArchiveScopeRadios';
import EditPaymentModal from '@/components/club/archives/EditPaymentModal';
import PromocodeConfirmModal from '@/components/promocodes/PromocodeConfirmModal';
import MoneyTransferVerifyModal, {
  type MoneyTransferDetails,
} from '@/components/club/MoneyTransferVerifyModal';
import MoneyTransferDetailsModal from '@/components/club/MoneyTransferDetailsModal';
import MoneyTransferPayModeCell from '@/components/club/MoneyTransferPayModeCell';
import type { ProcedureTab } from '@/components/procedures/types';
import { archiveScopeQuery } from '@/lib/club/archives/archiveScope';
import { fetchClubArchive } from '@/lib/club/archives/clubArchiveClient';
import { createProcedureClient } from '@/lib/club/procedureClient';
import type { ProcedureTypeCode } from '@/lib/procedures/types';
import { isMoneyTransferPayMode } from '@/lib/procedures/moneyTransferShared';
import { EXTERNAL_VERIFY_METHODS, payModeTone } from '@/lib/procedures/payModes';
import { clubApiFetch, formatDate, formatEuro } from '@/lib/club/servicePurchasesClient';
import type { Column, Member } from '@/types/clubTable';

const PAGE_SIZE = 25;

/** Grey = still to be verified; blue = paid outside Movesbook (bank transfer, SEPA, …); others dark green. */
function paymentRowClassName(row: Member): string {
  if (row.toBeVerified) return 'text-gray-400';
  return payModeTone(String(row.payMod ?? '')) === 'external' ? 'text-blue-700' : 'text-green-800';
}

function recordIdOf(row: Member): string | undefined {
  return row.procedureRecordId ?? row.id;
}

function ArchivePaymentsPageInner() {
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
  const [editTarget, setEditTarget] = useState<{ code: ProcedureTypeCode; row: Member } | null>(null);
  const [onlyToBeVerified, setOnlyToBeVerified] = useState(false);
  const [verifyTarget, setVerifyTarget] = useState<Member | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [viewMoneyTransfer, setViewMoneyTransfer] = useState<Member | null>(null);
  const [mtInitial, setMtInitial] = useState<Partial<MoneyTransferDetails> | null>(null);
  const { request: requestPassword, modal: passwordModal } = usePasswordGate();

  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  const columns: Column[] = useMemo(
    () => [
      { key: 'name', header: 'Full Name' },
      { key: 'typology', header: 'Typology' },
      { key: 'service', header: 'Detail' },
      { key: 'insertDate', header: 'Date', render: (v) => formatDate(v) },
      // Expenses/credits are paid by the club (OUT); sales/debts are cashed in (IN).
      { key: 'paymentIn', header: 'Payment IN', render: (v) => (v == null ? '' : formatEuro(v)) },
      {
        key: 'paymentOut',
        header: 'Payment OUT',
        render: (v) => (v == null ? '' : <span className="text-red-700">{formatEuro(v)}</span>),
      },
      {
        key: 'originalDebt',
        header: 'Paid / Total',
        render: (_, row) =>
          `${Number(row.paid ?? 0).toFixed(2)} / ${Number(row.originalDebt ?? 0).toFixed(2)}`,
      },
      { key: 'rest', header: 'Rest', render: (v) => formatEuro(v) },
      {
        key: 'payMod',
        header: 'Pay mode',
        render: (v, row) => (
          <MoneyTransferPayModeCell
            payMod={v}
            onOpen={
              isMoneyTransferPayMode(v) || row.moneyTransfer
                ? () => setViewMoneyTransfer(row)
                : undefined
            }
          />
        ),
      },
      { key: 'casual', header: 'Notes' },
      { key: 'operator', header: 'Operator' },
      { key: 'edit', header: 'Edit', sortable: false },
      { key: 'delete', header: 'Delete', sortable: false },
    ],
    [],
  );

  const openEdit = useCallback((row: Member) => {
    const code = row.procedureType as ProcedureTypeCode | undefined;
    if (!code || !row.id) return;
    setEditTarget({ code, row });
  }, []);

  const performDelete = useCallback(
    async (row: Member) => {
      const code = row.procedureType as ProcedureTypeCode | undefined;
      if (!code || !row.id) return;
      try {
        await createProcedureClient(code).deletePayment(row.id);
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
      const res = await fetchClubArchive('payments', {
        page,
        pageSize,
        ...scope.filters,
        ...filters.applied,
        toBeVerified: onlyToBeVerified,
      });
      setTotal(res.total);
      setData(
        res.items.map((row) => ({
          ...row,
          edit: <EditRowButton onClick={() => requestPassword(() => openEdit(row))} />,
          delete: <DeleteRowButton onClick={() => requestPassword(() => performDelete(row))} />,
        }))
      );
      setSelectedIds(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, scope.filters, filters.applied, onlyToBeVerified, requestPassword, openEdit, performDelete]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  useEffect(() => {
    setPage(1);
  }, [filters.applied, scope.filters, onlyToBeVerified]);

  const isMoneyTransferRow = (row: Member | null) => {
    if (!row) return false;
    if (row.moneyTransfer) return true;
    const mode = String(row.payMod ?? '')
      .trim()
      .toLowerCase()
      .replace(/-/g, '_');
    return (
      isMoneyTransferPayMode(mode) ||
      EXTERNAL_VERIFY_METHODS.includes(mode) ||
      mode.includes('bank') ||
      mode.includes('transfer')
    );
  };

  const openVerifyTarget = async (row: Member) => {
    setVerifyTarget(row);
    setMtInitial(row.moneyTransfer ?? null);
    if (!isMoneyTransferRow(row) || !row.id) return;
    try {
      const data = await clubApiFetch<{ moneyTransfer: MoneyTransferDetails | null }>(
        `/api/club/payments/${encodeURIComponent(row.id)}/money-transfer`,
      );
      if (data.moneyTransfer) setMtInitial(data.moneyTransfer);
    } catch {
      /* keep summary if full load fails */
    }
  };

  const confirmVerification = async (moneyTransfer?: MoneyTransferDetails) => {
    if (!verifyTarget?.id) return;
    setVerifying(true);
    try {
      await clubApiFetch('/api/club/payment-verification', {
        method: 'POST',
        body: JSON.stringify({
          paymentId: verifyTarget.id,
          moneyTransfer: moneyTransfer ?? undefined,
        }),
      });
      setVerifyTarget(null);
      setMtInitial(null);
      reload();
    } catch (e) {
      setVerifyTarget(null);
      setMtInitial(null);
      setError(e instanceof Error ? e.message : 'Confirmation failed');
    } finally {
      setVerifying(false);
    }
  };

  // Same as Deadlines: the selected row travels to sibling archives via recordId + memberId.
  const selectedRow = useMemo(
    () => (selectedId ? data.find((r) => r.id === selectedId) ?? null : null),
    [data, selectedId]
  );
  const scopeQuery = archiveScopeQuery(
    selectedRow ? recordIdOf(selectedRow) : scope.recordId,
    selectedRow?.userId ?? selectedRow?.memberId ?? scope.memberId
  );

  const tabs: ProcedureTab[] = [
    { id: 'deadlines', label: 'Archive of Deadlines', href: `/clubs/archive_deadlines${scopeQuery}` },
    { id: 'payments', label: 'Archive of Payments', href: `/clubs/archive_payments${scopeQuery}` },
    { id: 'receipts', label: 'Archive of Receipts', href: `/clubs/archive_receipts${scopeQuery}` },
  ];

  function handleDeleteSelected() {
    const rows = data.filter((r) => r.id && selectedIds.has(r.id));
    if (rows.length === 0) return;
    requestPassword(async () => {
      try {
        for (const row of rows) {
          const code = row.procedureType as ProcedureTypeCode | undefined;
          if (!code || !row.id) continue;
          await createProcedureClient(code).deletePayment(row.id);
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
      title="Archive of Payments"
      activeTab="payments"
      tabs={tabs}
      tabsTrailing={
        <ArchiveScopeRadios state={scope} name="paymentsScope" onChange={() => setPage(1)} />
      }
      error={error}
      footerHint="All typologies (Services, Products, Expenses, Member debts, …). Select a row then open Deadlines/Receipts to keep that record/member. Check rows to delete selected. Edit and Delete ask for your password."
    >
      <ArchiveListToolbar
        title="Filter · Archive of Payments"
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
      <div className="mb-2 flex items-center justify-between gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-800">
          <button
            type="button"
            role="switch"
            aria-checked={onlyToBeVerified}
            onClick={() => setOnlyToBeVerified((v) => !v)}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              onlyToBeVerified ? 'bg-red-600' : 'bg-gray-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                onlyToBeVerified ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </button>
          Payments to be verified
          <span className="text-xs font-normal text-gray-500">{onlyToBeVerified ? 'On' : 'Off'}</span>
        </label>
        <p className="text-xs text-gray-500">
          Grey rows are payments to be verified — double-click one and enter your password to confirm.{' '}
          <span className="text-blue-700">Blue</span>: paid outside Movesbook (bank transfer, SEPA, CBILL, MAV, payment
          slip). <span className="text-green-800">Dark green</span>: all other pay modes.
        </p>
      </div>
      <ProcedureArchiveTable
        columns={columns}
        rows={data}
        selectedId={selectedId}
        loading={loading}
        selectable
        selectOnlyOpenRest={false}
        selectedIds={selectedIds}
        getRowClassName={(row) => paymentRowClassName(row)}
        onRowClick={(row) => {
          if (!row.id) return;
          setSelectedId(row.id);
        }}
        onRowDoubleClick={(row) => {
          if (!row.id) return;
          setSelectedId(row.id);
          // To-be-verified money transfer rows: double-click + password to confirm.
          if (row.toBeVerified) {
            requestPassword(() => void openVerifyTarget(row));
          }
        }}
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

      {isMoneyTransferRow(verifyTarget) ? (
        <MoneyTransferVerifyModal
          open={Boolean(verifyTarget)}
          memberName={String(verifyTarget?.name ?? '')}
          amountLabel={formatEuro(Number(verifyTarget?.paid ?? 0))}
          loading={verifying}
          initial={mtInitial}
          onClose={() => {
            setVerifyTarget(null);
            setMtInitial(null);
          }}
          onConfirm={(details) => void confirmVerification(details)}
        />
      ) : (
        <PromocodeConfirmModal
          open={Boolean(verifyTarget)}
          title="Payment to be verified"
          message={
            verifyTarget
              ? `Confirm that the payment of ${formatEuro(Number(verifyTarget.paid ?? 0))} by ${String(
                  verifyTarget.name ?? '',
                )} was really received?`
              : ''
          }
          confirmLabel="Confirm payment"
          loading={verifying}
          onClose={() => setVerifyTarget(null)}
          onConfirm={() => void confirmVerification()}
        />
      )}

      <MoneyTransferDetailsModal
        open={Boolean(viewMoneyTransfer)}
        paymentId={viewMoneyTransfer?.id ?? null}
        memberName={String(viewMoneyTransfer?.name ?? '')}
        amountLabel={formatEuro(Number(viewMoneyTransfer?.paid ?? 0))}
        onClose={() => setViewMoneyTransfer(null)}
      />

      {editTarget && (
        <EditPaymentModal
          isOpen
          procedureCode={editTarget.code}
          onClose={() => setEditTarget(null)}
          onSaved={reload}
          payment={{
            id: editTarget.row.id!,
            paymentDate:
              typeof editTarget.row.insertDate === 'string'
                ? editTarget.row.insertDate
                : editTarget.row.insertDate?.toISOString() ?? null,
            description: String(editTarget.row.casual ?? ''),
            operatorId: editTarget.row.operatorId ?? null,
          }}
        />
      )}
    </ProcedureArchiveShell>
  );
}

export default function ArchivePaymentsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-gray-500">Loading...</div>}>
      <ArchivePaymentsPageInner />
    </Suspense>
  );
}
