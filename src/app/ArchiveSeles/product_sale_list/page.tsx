'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Package } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import ProcedureArchiveShell from '@/components/procedures/ProcedureArchiveShell';
import ProcedureArchiveTable from '@/components/procedures/ProcedureArchiveTable';
import ProcedurePagination from '@/components/procedures/ProcedurePagination';
import ArchiveListToolbar from '@/components/procedures/ArchiveListToolbar';
import { useArchiveListFilters } from '@/components/procedures/useArchiveListFilters';
import { fetchClubArchive } from '@/lib/club/archives/clubArchiveClient';
import type { Column, Member } from '@/types/clubTable';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import { getProcedureDefinition, getProcedureTabs } from '@/lib/procedures/registry';
import { PROCEDURE_TYPE_CODES } from '@/lib/procedures/types';
import { shopFetch } from '@/lib/shop/browser';

const def = getProcedureDefinition(PROCEDURE_TYPE_CODES.PRODUCT_SALE)!;
const PAGE_SIZE = def.pageSize;

function money(value: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '-';
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' }).format(amount);
}

function MemberPicture({ name, src }: { name: string; src: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-teal-100 text-sm font-semibold text-teal-800">
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        name.trim().charAt(0).toUpperCase() || '?'
      )}
    </span>
  );
}

function ProductImage({ src }: { src: string }) {
  return (
    <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg bg-gray-100">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : (
        <Package size={16} className="text-gray-400" />
      )}
    </span>
  );
}

function RestAmount({ value }: { value: unknown }) {
  const amount = Number(value);
  const settled = !Number.isFinite(amount) || amount <= 0;
  return <span className={`font-semibold ${settled ? 'text-green-900' : 'text-red-600'}`}>{money(value)}</span>;
}

function saleRowClass(row: Member) {
  if (row.status === 'Cancelled') return '!bg-gray-100 text-gray-500';
  if (row.status === 'Pending') return '!bg-blue-50 text-blue-800';
  return 'text-black';
}

function ValuePaid({ value, paid }: { value: unknown; paid: unknown }) {
  const discounted = Number(paid) < Number(value);
  return (
    <div className="text-xs leading-5">
      <div>
        Value <span className="font-semibold">{money(value)}</span>
      </div>
      <div>
        Cost paid <span className="font-semibold">{money(paid)}</span>
        {discounted && <span className="ml-1 text-orange-600">(discount applied)</span>}
      </div>
    </div>
  );
}

function procedureIdOf(row: Member) {
  if (row.procedureRecordId) return String(row.procedureRecordId);
  const id = String(row.id ?? '');
  if (!id.startsWith('proc-')) return '';
  // Line ids are `proc-<recordId>-<index>` — drop the trailing line index.
  const withoutPrefix = id.slice(5);
  const lastDash = withoutPrefix.lastIndexOf('-');
  return lastDash > 0 ? withoutPrefix.slice(0, lastDash) : withoutPrefix;
}

function SaleOptions({ row, onDeleted }: { row: Member; onDeleted: () => void }) {
  const router = useRouter();
  const recordId = procedureIdOf(row);
  if (!recordId) return <span>-</span>;

  async function handleDelete() {
    if (!window.confirm('Delete selling? This does not issue a refund.')) return;
    const response = await shopFetch('/api/club/shop/orders', {
      method: 'PATCH',
      body: JSON.stringify({ orderId: recordId, status: 'cancelled' }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      window.alert(typeof data.error === 'string' ? data.error : 'Could not delete this selling.');
      return;
    }
    onDeleted();
  }

  return (
    <div className="flex flex-wrap gap-2 text-xs font-semibold">
      <button
        type="button"
        className="text-purple-700"
        onClick={(e) => {
          e.stopPropagation();
          router.push(`/clubs/shop/orders/${encodeURIComponent(recordId)}`);
        }}
      >
        Edit
      </button>
      <button
        type="button"
        className="text-teal-800"
        onClick={(e) => {
          e.stopPropagation();
          router.push(`/clubs/payment_detail/${encodeURIComponent(recordId)}?type=product_sale`);
        }}
      >
        Open purchase
      </button>
      <button
        type="button"
        className="text-red-600"
        onClick={(e) => {
          e.stopPropagation();
          void handleDelete();
        }}
      >
        Delete
      </button>
    </div>
  );
}

function ProductSaleListPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const productId = searchParams?.get('productId') || '';
  const productName = searchParams?.get('productName')?.trim() || 'selected product';
  const memberIdFromUrl = searchParams?.get('memberId') || null;

  const filters = useArchiveListFilters();
  const [data, setData] = useState<Member[]>([]);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [hidePaid, setHidePaid] = useState(false);
  const [photoMode, setPhotoMode] = useState<'with' | 'without'>('with');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [total, setTotal] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const selectedRow = useMemo(
    () => (selectedRowId ? data.find((row) => row.id === selectedRowId) ?? null : null),
    [data, selectedRowId],
  );

  const selectedRecordId = useMemo(
    () => (selectedRow ? procedureIdOf(selectedRow) || null : null),
    [selectedRow],
  );

  const selectedMemberId = useMemo(
    () =>
      memberIdFromUrl ||
      (selectedRow
        ? String(selectedRow.userId ?? selectedRow.memberId ?? '') || null
        : null),
    [memberIdFromUrl, selectedRow],
  );

  const tabs = useMemo(
    () =>
      getProcedureTabs(
        PROCEDURE_TYPE_CODES.PRODUCT_SALE,
        'records',
        selectedRecordId,
        selectedMemberId,
      ).map((tab) => ({
        ...tab,
        // Match the labels used on sibling product archives / Fed screenshots.
        label:
          tab.id === 'payments'
            ? 'Archive of Payments'
            : tab.id === 'receipts'
              ? 'Archive of Receipts'
              : tab.label,
      })),
    [selectedRecordId, selectedMemberId],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchClubArchive('product-sale-lines', {
        page,
        pageSize,
        memberId: memberIdFromUrl || undefined,
        productId: productId || undefined,
        includePaid: hidePaid ? false : undefined,
        ...filters.applied,
      });
      setTotal(res.total);
      setData(res.items as Member[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
    void refreshKey;
  }, [page, pageSize, memberIdFromUrl, productId, hidePaid, filters.applied, refreshKey]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [filters.applied, memberIdFromUrl, productId, hidePaid]);

  const columns: Column[] = useMemo(
    () => [
      { key: 'category', header: 'No. of order' },
      {
        key: 'description',
        header: 'Image',
        sortable: false,
        render: (value) => <ProductImage src={typeof value === 'string' ? value : ''} />,
      },
      { key: 'course', header: 'Product' },
      { key: 'insertDate', header: 'Date selling' },
      {
        key: 'name',
        header: 'Member',
        render: (value, row) => (
          <span className="inline-flex items-center gap-2">
            {photoMode === 'with' ? (
              <MemberPicture
                name={String(value ?? '')}
                src={resolvePublicImageUrl(typeof row.image === 'string' ? row.image : null)}
              />
            ) : null}
            <span>{String(value ?? '-')}</span>
          </span>
        ),
      },
      { key: 'typology', header: 'Typology' },
      { key: 'casual', header: 'Sector' },
      {
        key: 'value',
        header: 'Value / Cost paid',
        render: (value, row) => <ValuePaid value={value} paid={row.paid} />,
      },
      { key: 'rest', header: 'Rest', render: (value) => <RestAmount value={value} /> },
      { key: 'status', header: 'Status' },
      { key: 'operator', header: 'Operator' },
      { key: 'service', header: 'Receipt' },
      {
        key: 'options',
        header: 'Options',
        sortable: false,
        render: (_value, row) => (
          <SaleOptions row={row} onDeleted={() => setRefreshKey((value) => value + 1)} />
        ),
      },
    ],
    [photoMode],
  );

  const title = productId
    ? `${def.archiveTitles.records} · ${productName}`
    : def.archiveTitles.records;

  return (
    <ProcedureArchiveShell
      title={title}
      activeTab="records"
      tabs={tabs}
      tabsTrailing={
        <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-gray-300 text-teal-700 focus:ring-teal-600"
            checked={hidePaid}
            onChange={(e) => {
              setHidePaid(e.target.checked);
              setSelectedRowId(null);
              setPage(1);
            }}
          />
          Hide paid
        </label>
      }
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          {productId ? (
            <Link
              href={def.routes.records}
              className="rounded border border-white/80 px-3 py-1 text-sm font-semibold text-white hover:bg-white/10"
            >
              All sellings
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => router.push(def.routes.form)}
            className="rounded bg-white px-3 py-1 text-sm font-semibold text-teal-800 hover:bg-teal-50"
          >
            {def.archiveTitles.newRecordButton}
          </button>
        </div>
      }
      error={error || undefined}
      footerHint={
        productId
          ? `Only sellings that include ${productName}. Click a row, then open Deadlines / Payments / Receipts for that selling.`
          : 'Click a row to select · then open Archive of Deadlines / Payments / Receipts for that selling · Double-click opens the payment form when Rest > 0'
      }
    >
      <ArchiveListToolbar
        title={`Filter · ${def.archiveTitles.records}`}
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
        searchPlaceholder="Name, typology, sector, receipt, notes..."
        photoMode={photoMode}
        onPhotoModeChange={setPhotoMode}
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
        selectedId={selectedRowId}
        getRowClassName={saleRowClass}
        loading={loading}
        emptyMessage={
          productId
            ? `No sellings found for ${productName}. This product has not been sold yet.`
            : hidePaid
              ? 'No unpaid sellings found.'
              : 'No records found.'
        }
        onRowClick={(row) => {
          setError('');
          if (row.id) setSelectedRowId(row.id);
        }}
        onRowDoubleClick={(row) => {
          const recordId = procedureIdOf(row);
          if (!recordId) return;
          if ((row.rest ?? 0) <= 0) {
            setError('Payment is not possible because this selling is already fully paid (Rest = €0.00).');
            if (row.id) setSelectedRowId(row.id);
            return;
          }
          setError('');
          router.push(`/clubs/payment_detail/${encodeURIComponent(recordId)}?type=product_sale`);
        }}
      />
    </ProcedureArchiveShell>
  );
}

export default function ProductSaleListPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-gray-500">Loading archive of sellings...</div>}>
      <ProductSaleListPageInner />
    </Suspense>
  );
}
