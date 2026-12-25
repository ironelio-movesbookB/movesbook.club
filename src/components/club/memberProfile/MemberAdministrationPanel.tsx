'use client';

import { useCallback, useEffect, useState } from 'react';
import ClubArchivePage from '@/components/club/archives/ClubArchivePage';
import EditPaymentModal from '@/components/club/archives/EditPaymentModal';
import EditRecordModal from '@/components/club/archives/EditRecordModal';
import TaxDocumentModal, {
  type TaxDocumentFormValues,
} from '@/components/procedures/TaxDocumentModal';
import { usePasswordGate } from '@/components/procedures/ArchiveRowActions';
import {
  MEMBER_OVERVIEW_ADMIN_DEFAULT_LABEL,
  MEMBER_OVERVIEW_MNGMNT_LINKS,
} from '@/lib/club/clubAdminMenus';
import type { ArchiveType } from '@/lib/club/archives/clubArchiveClient';
import type { MemberProfileBundle } from '@/lib/club/memberProfileTypes';
import { createProcedureClient, type ProcedureRecordView } from '@/lib/club/procedureClient';
import { fetchPurchases } from '@/lib/club/serviceSaleClient';
import { clubApiFetch, formatDate, formatEuro } from '@/lib/club/servicePurchasesClient';
import { PROCEDURE_TYPE_CODES, type ProcedureTypeCode } from '@/lib/procedures/types';
import type { Column, Member } from '@/types/clubTable';

type MgmtSelection =
  | { kind: 'archive'; label: string; archiveType: ArchiveType }
  | { kind: 'services'; label: string };

const ADMIN_ARCHIVE_COLUMNS: Column[] = [
  { key: 'name', header: 'Full Name' },
  { key: 'typology', header: 'Typology' },
  { key: 'service', header: 'Detail' },
  { key: 'insertDate', header: 'Date', render: (value) => formatDate(value) },
  { key: 'expirationDate', header: 'Expiration Date', render: (value) => formatDate(value) },
  { key: 'value', header: 'Cost', render: (value) => formatEuro(value) },
  { key: 'paid', header: 'Paid', render: (value) => formatEuro(value) },
  { key: 'rest', header: 'Rest', render: (value) => formatEuro(value) },
  { key: 'dateEnd', header: 'Last payment', render: (value) => formatDate(value) },
  { key: 'casual', header: 'Notes' },
  { key: 'edit', header: 'Edit', sortable: false },
  { key: 'delete', header: 'Delete', sortable: false },
];

const LEGACY_ARCHIVE_TYPES = new Set<ArchiveType>([
  'subscriptions',
  'affiliations',
  'reservations',
  'credits',
  'accesses',
  'marketing-contacts',
]);

function defaultSelection(): MgmtSelection {
  const link =
    MEMBER_OVERVIEW_MNGMNT_LINKS.find((item) => item.label === MEMBER_OVERVIEW_ADMIN_DEFAULT_LABEL) ||
    MEMBER_OVERVIEW_MNGMNT_LINKS[0];
  if (!link) return { kind: 'archive', label: 'Subscriptions', archiveType: 'subscriptions' };
  if (link.services) return { kind: 'services', label: link.label };
  return {
    kind: 'archive',
    label: link.label,
    archiveType: link.archiveType || 'subscriptions',
  };
}

function procedureCodeOf(row: Member, archiveType: ArchiveType): ProcedureTypeCode | null {
  const raw = row.procedureType;
  if (raw && Object.values(PROCEDURE_TYPE_CODES).includes(raw as ProcedureTypeCode)) {
    return raw as ProcedureTypeCode;
  }
  if (archiveType === 'product-sales-unified' && row.procedureRecordId) {
    return PROCEDURE_TYPE_CODES.PRODUCT_SALE;
  }
  return null;
}

function recordIdOf(row: Member): string | null {
  return row.procedureRecordId || row.id || null;
}

function dateValue(value: unknown): string {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

type Props = {
  data: MemberProfileBundle;
  onChange?: (next: MemberProfileBundle) => void;
  onReload?: () => void;
  readOnly?: boolean;
};

/**
 * Club Admin → Administration: archive buttons (Subscriptions default).
 * The page-size dropdown controls how many rows are shown.
 * Edit and Delete ask for the Club Admin password.
 */
export default function MemberAdministrationPanel({ data, readOnly = false }: Props) {
  const [mgmt, setMgmt] = useState<MgmtSelection>(() => defaultSelection());
  const [refreshKey, setRefreshKey] = useState(0);
  const [actionError, setActionError] = useState('');
  const [editPayment, setEditPayment] = useState<{ code: ProcedureTypeCode; row: Member } | null>(null);
  const [editRecord, setEditRecord] = useState<{ code: ProcedureTypeCode; record: ProcedureRecordView } | null>(null);
  const [taxTarget, setTaxTarget] = useState<Member | null>(null);
  const [legacyEdit, setLegacyEdit] = useState<Member | null>(null);
  const [legacyPassword, setLegacyPassword] = useState('');
  const { request: requestPassword, modal: passwordModal } = usePasswordGate();

  const reload = useCallback(() => setRefreshKey((key) => key + 1), []);
  const archiveType = mgmt.kind === 'archive' ? mgmt.archiveType : null;

  const openEdit = useCallback(
    async (row: Member) => {
      if (!archiveType) return;
      setActionError('');
      try {
        if (archiveType === 'payments') {
          const code = procedureCodeOf(row, archiveType);
          if (!code || !row.id) throw new Error('This payment cannot be edited.');
          setEditPayment({ code, row });
          return;
        }
        if (archiveType === 'receipts') {
          if (!row.procedureType || !row.id) throw new Error('This receipt cannot be edited.');
          setTaxTarget(row);
          return;
        }
        if (archiveType === 'deadlines' || archiveType === 'product-sales-unified') {
          const code = procedureCodeOf(row, archiveType);
          const recordId = recordIdOf(row);
          if (code && recordId && (archiveType === 'deadlines' || row.procedureRecordId)) {
            const { record } = await createProcedureClient(code).fetchRecord(recordId);
            setEditRecord({ code, record });
            return;
          }
        }
        if (LEGACY_ARCHIVE_TYPES.has(archiveType) || archiveType === 'product-sales-unified') {
          setLegacyEdit(row);
          return;
        }
        throw new Error('This record cannot be edited.');
      } catch (error) {
        setActionError(error instanceof Error ? error.message : 'Could not open this record');
      }
    },
    [archiveType],
  );

  const deleteRow = useCallback(
    async (row: Member, adminPassword: string) => {
      if (!archiveType || !row.id) return;
      if (archiveType === 'payments') {
        const code = procedureCodeOf(row, archiveType);
        if (!code) throw new Error('This payment cannot be deleted.');
        await createProcedureClient(code).deletePayment(row.id);
        return;
      }
      if (archiveType === 'receipts') {
        const code = procedureCodeOf(row, archiveType);
        if (!code) throw new Error('This receipt cannot be deleted.');
        await createProcedureClient(code).deleteReceipt(row.id);
        return;
      }
      if (archiveType === 'deadlines' || (archiveType === 'product-sales-unified' && row.procedureRecordId)) {
        const code = procedureCodeOf(row, archiveType);
        const recordId = recordIdOf(row);
        if (!code || !recordId) throw new Error('This record cannot be deleted.');
        await createProcedureClient(code).deleteRecord(recordId, adminPassword);
        return;
      }
      await clubApiFetch('/api/club/archives/row-action', {
        method: 'POST',
        body: JSON.stringify({
          archiveType,
          id: row.id,
          action: 'delete',
          adminPassword,
        }),
      });
    },
    [archiveType],
  );

  const handleEdit = useCallback(
    (row: Member) => {
      requestPassword((password) => {
        setLegacyPassword(password);
        void openEdit(row);
      });
    },
    [openEdit, requestPassword],
  );

  const handleDelete = useCallback(
    (row: Member) => {
      requestPassword((password) => {
        void deleteRow(row, password)
          .then(() => reload())
          .catch((error: unknown) => {
            setActionError(error instanceof Error ? error.message : 'Delete failed');
          });
      });
    },
    [deleteRow, reload, requestPassword],
  );

  const handleDeleteSelected = useCallback(
    (rows: Member[]) => {
      requestPassword((password) => {
        void (async () => {
          try {
            for (const row of rows) {
              await deleteRow(row, password);
            }
            reload();
          } catch (error) {
            setActionError(error instanceof Error ? error.message : 'Delete failed');
          }
        })();
      });
    },
    [deleteRow, reload, requestPassword],
  );

  const saveTaxDocument = useCallback(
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
        },
      );
      reload();
    },
    [reload, taxTarget],
  );

  return (
    <div className="space-y-0">
      <div className="flex flex-wrap gap-px bg-white px-1 py-2">
        {MEMBER_OVERVIEW_MNGMNT_LINKS.map((link) => {
          const active =
            mgmt.label === link.label &&
            (link.services ? mgmt.kind === 'services' : mgmt.kind === 'archive');
          return (
            <button
              key={link.label}
              type="button"
              onClick={() => {
                setActionError('');
                if (link.services) {
                  setMgmt({ kind: 'services', label: link.label });
                  return;
                }
                if (link.archiveType) {
                  setMgmt({
                    kind: 'archive',
                    label: link.label,
                    archiveType: link.archiveType,
                  });
                }
              }}
              className={`min-w-[88px] rounded-t px-2 py-2.5 text-center text-xs font-medium leading-none ${
                active
                  ? 'bg-gray-900 text-white'
                  : 'bg-sky-100 text-sky-900 hover:bg-sky-200'
              }`}
            >
              {link.label}
            </button>
          );
        })}
      </div>

      {mgmt.kind === 'archive' ? (
        <div className="border-t border-gray-200 bg-white p-3">
          {actionError ? <p className="mb-2 text-sm text-red-600">{actionError}</p> : null}
          <ClubArchivePage
            key={mgmt.archiveType}
            title={mgmt.label}
            archiveType={mgmt.archiveType}
            clubId={data.clubId}
            memberId={data.memberId}
            columns={ADMIN_ARCHIVE_COLUMNS}
            pageSize={25}
            showFilters
            compactFilters
            refreshKey={refreshKey}
            onEditItem={readOnly ? undefined : handleEdit}
            onDeleteItem={readOnly ? undefined : handleDelete}
            onDeleteSelectedItems={readOnly ? undefined : handleDeleteSelected}
            footerHint={`${mgmt.label} of this member. Choose how many rows to show. Edit and Delete ask for the Club Admin password.`}
          />
        </div>
      ) : null}

      {mgmt.kind === 'services' ? <MemberServicesGrid memberId={data.memberId} /> : null}

      {passwordModal}

      {editPayment ? (
        <EditPaymentModal
          isOpen
          procedureCode={editPayment.code}
          onClose={() => setEditPayment(null)}
          onSaved={reload}
          payment={{
            id: editPayment.row.id!,
            paymentDate: dateValue(editPayment.row.insertDate) || null,
            description: String(editPayment.row.casual ?? ''),
            operatorId: editPayment.row.operatorId ?? null,
          }}
        />
      ) : null}

      {editRecord ? (
        <EditRecordModal
          isOpen
          procedureCode={editRecord.code}
          onClose={() => setEditRecord(null)}
          onSaved={reload}
          record={{
            id: editRecord.record.id,
            recordDate: editRecord.record.recordDate,
            paydate: editRecord.record.paydate,
            expireDate: editRecord.record.expireDate,
            value: editRecord.record.value,
            pay: editRecord.record.pay,
            notes: editRecord.record.notes,
            operatorId: editRecord.record.operatorId,
          }}
        />
      ) : null}

      {taxTarget ? (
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
            documentDate: dateValue(taxTarget.insertDate) || undefined,
            causal: String(taxTarget.casual ?? ''),
            total: Number(taxTarget.paid ?? 0),
            residualTotal: Number(taxTarget.residualDebt ?? 0),
            memberDisplayName: String(taxTarget.name ?? ''),
            originalMemberName: String(taxTarget.name ?? ''),
            memberAlias: String(taxTarget.name ?? ''),
          }}
          onClose={() => setTaxTarget(null)}
          onSave={saveTaxDocument}
        />
      ) : null}

      {legacyEdit && archiveType ? (
        <LegacyRowEditModal
          row={legacyEdit}
          archiveType={archiveType}
          adminPassword={legacyPassword}
          onClose={() => setLegacyEdit(null)}
          onSaved={() => {
            setLegacyEdit(null);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}

function LegacyRowEditModal({
  row,
  archiveType,
  adminPassword,
  onClose,
  onSaved,
}: {
  row: Member;
  archiveType: ArchiveType;
  adminPassword: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(String(row.name ?? ''));
  const [detail, setDetail] = useState(String(row.service ?? row.course ?? row.casual ?? ''));
  const [date, setDate] = useState(dateValue(row.insertDate));
  const [expiration, setExpiration] = useState(dateValue(row.expirationDate ?? row.dateEnd));
  const [cost, setCost] = useState(row.value == null ? '' : String(row.value));
  const [paid, setPaid] = useState(row.paid == null ? '' : String(row.paid));
  const [notes, setNotes] = useState(String(row.casual ?? ''));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await clubApiFetch('/api/club/archives/row-action', {
        method: 'POST',
        body: JSON.stringify({
          archiveType,
          id: row.id,
          action: 'update',
          adminPassword,
          patch: {
            name,
            service: detail,
            course: detail,
            insertDate: date,
            expirationDate: expiration,
            value: cost,
            paid,
            casual: notes || detail,
          },
        }),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md border border-gray-400 bg-[#f3f3f3] shadow-2xl">
        <div className="bg-[#6b1020] px-4 py-2.5 text-sm font-semibold text-white">Edit record</div>
        <div className="space-y-3 p-4">
          <label className="block text-sm text-gray-800">
            Name
            <input className="mt-1 w-full rounded border border-gray-400 bg-white px-2 py-1.5 text-sm" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-800">
            Detail
            <input className="mt-1 w-full rounded border border-gray-400 bg-white px-2 py-1.5 text-sm" value={detail} onChange={(e) => setDetail(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-800">
            Date
            <input type="date" className="mt-1 w-full rounded border border-gray-400 bg-white px-2 py-1.5 text-sm" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-800">
            Expiration date
            <input type="date" className="mt-1 w-full rounded border border-gray-400 bg-white px-2 py-1.5 text-sm" value={expiration} onChange={(e) => setExpiration(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-800">
            Cost
            <input className="mt-1 w-full rounded border border-gray-400 bg-white px-2 py-1.5 text-sm" value={cost} onChange={(e) => setCost(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-800">
            Paid
            <input className="mt-1 w-full rounded border border-gray-400 bg-white px-2 py-1.5 text-sm" value={paid} onChange={(e) => setPaid(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-800">
            Notes
            <input className="mt-1 w-full rounded border border-gray-400 bg-white px-2 py-1.5 text-sm" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="rounded border border-gray-400 bg-white px-3 py-1.5 text-sm" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="rounded bg-teal-800 px-3 py-1.5 text-sm font-semibold text-white" onClick={() => void save()} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function MemberServicesGrid({ memberId }: { memberId: string }) {
  const [rows, setRows] = useState<Array<{ id: string; name: string; detail: string; date: string }>>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    void fetchPurchases({ memberId, page: 1, pageSize: 20 })
      .then((result) => {
        if (cancelled) return;
        setRows(
          result.items.map((item) => ({
            id: item.id,
            name: item.memberName || '—',
            detail: item.serviceName || item.notes || '—',
            date: item.recordDate || '—',
          })),
        );
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load services');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  return (
    <div className="border-t border-gray-200 bg-white p-3">
      <h3 className="mb-2 text-sm font-semibold text-gray-800">Services</h3>
      {loading ? <p className="text-sm text-gray-500">Loading…</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {!loading && !error && rows.length === 0 ? (
        <p className="py-4 text-center text-sm text-gray-500">No records.</p>
      ) : null}
      {rows.length > 0 ? (
        <table className="w-full border-collapse text-sm">
          <thead className="bg-teal-800 text-white">
            <tr className="text-left">
              <th className="px-3 py-2">Full name</th>
              <th className="px-3 py-2">Detail</th>
              <th className="px-3 py-2">Date</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-gray-200">
                <td className="px-3 py-2">{row.name}</td>
                <td className="px-3 py-2">{row.detail}</td>
                <td className="px-3 py-2">{row.date}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}
