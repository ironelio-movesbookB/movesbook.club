'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  BarChart3,
  ClipboardList,
  Columns,
  LayoutList,
  Mail,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import { clubApiFetch, formatEuro } from '@/lib/club/servicePurchasesClient';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import {
  filterSubscriptionRows,
  type SubscriptionGridRow,
  type SubscriptionListMode,
  type SubscriptionSubMode,
} from '@/lib/club/subscriptionArchiveFilters';

type Props = {
  title?: string;
  workGroupId?: string;
  footerHint?: string;
};

const PAGE_SIZE_OPTIONS = [25, 50, 100];

function formatDate(ymd: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ymd || '—';
}

export default function ClubSubscriptionsManageGrid({
  title = 'Manage subscriptions',
  workGroupId,
  footerHint,
}: Props) {
  const [items, setItems] = useState<SubscriptionGridRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [listMode, setListMode] = useState<SubscriptionListMode>('all');
  const [subMode, setSubMode] = useState<SubscriptionSubMode>('general');
  const [tab, setTab] = useState<'subscriptions' | 'payment' | 'timetable' | 'deadlines' | 'accesses'>('subscriptions');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [order, setOrder] = useState<'recent' | 'old'>('recent');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = workGroupId ? `?workGroupId=${encodeURIComponent(workGroupId)}` : '';
      const data = await clubApiFetch<{ items: SubscriptionGridRow[] }>(`/api/club/subscriptions-grid${q}`);
      setItems(data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [workGroupId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    let rows = filterSubscriptionRows(items, listMode, subMode);
    const q = search.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.sectionCourse.toLowerCase().includes(q) ||
          r.typology.toLowerCase().includes(q) ||
          r.area.toLowerCase().includes(q),
      );
    }
    if (from) rows = rows.filter((r) => r.startDate >= from);
    if (to) rows = rows.filter((r) => r.startDate <= to);
    rows = [...rows].sort((a, b) =>
      order === 'recent'
        ? String(b.startDate).localeCompare(String(a.startDate))
        : String(a.startDate).localeCompare(String(b.startDate)),
    );
    return rows;
  }, [from, items, listMode, order, search, subMode, to]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => {
    setPage(1);
  }, [listMode, subMode, search, from, to, order, pageSize]);

  const toolButton = 'inline-flex items-center gap-1.5 text-sm text-gray-400 cursor-not-allowed';
  const tabBtn = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm font-semibold ${active ? 'bg-gray-900 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`;
  const listBtn = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm font-semibold ${active ? 'bg-black text-white' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'}`;
  const subBtn = (active: boolean, accent: 'red' | 'black') =>
    `rounded-md px-3 py-1.5 text-sm font-semibold ${
      active
        ? accent === 'red'
          ? 'bg-red-600 text-white'
          : 'bg-black text-white'
        : 'bg-gray-900 text-white hover:bg-gray-800'
    }`;

  return (
    <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
      {title ? <div className="bg-[#14594a] px-4 py-3 text-base font-semibold text-white">{title}</div> : null}

      <div className="space-y-4 p-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={listBtn(listMode === 'all')} onClick={() => setListMode('all')}>
            All the list
          </button>
          <button type="button" className={listBtn(listMode === 'expirings')} onClick={() => setListMode('expirings')}>
            Expirings
          </button>
          <button type="button" className={listBtn(listMode === 'not_renewed')} onClick={() => setListMode('not_renewed')}>
            Not Renewed
          </button>
        </div>

        {listMode === 'all' ? (
          <div className="flex flex-wrap items-center gap-2">
            <ClipboardList className="h-5 w-5 text-gray-500" />
            <button type="button" className={subBtn(subMode === 'current', 'black')} onClick={() => setSubMode('current')}>
              Current
            </button>
            <button type="button" className={subBtn(subMode === 'last', 'black')} onClick={() => setSubMode('last')}>
              Last subscriptions
            </button>
            <button type="button" className={subBtn(subMode === 'general', 'red')} onClick={() => setSubMode('general')}>
              General
            </button>
          </div>
        ) : null}

        <div className="rounded-md border border-teal-100 bg-teal-50/60 p-3">
          <p className="mb-2 text-xs font-semibold text-teal-900">Filter · {title}</p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[2fr_1fr_1fr_1fr_auto] md:items-end">
            <label className="text-xs font-semibold text-gray-700">
              Search
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, subscription, notes..."
                className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-semibold text-gray-700">
              From
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-gray-700">
              To
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-gray-700">
              Order
              <select value={order} onChange={(e) => setOrder(e.target.value as 'recent' | 'old')} className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm">
                <option value="recent">Most recent</option>
                <option value="old">Oldest first</option>
              </select>
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => void load()} className="rounded-md bg-[#14594a] px-4 py-2 text-sm font-semibold text-white">
                Filter
              </button>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFrom('');
                  setTo('');
                  setOrder('recent');
                }}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700"
              >
                Clear
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <div className="flex flex-wrap gap-4">
            <span className={toolButton}><Mail className="h-4 w-4" /> Send msg</span>
            <span className={toolButton}><Send className="h-4 w-4" /> Send data</span>
            <span className={toolButton}><Share2 className="h-4 w-4" /> Share</span>
          </div>
          <div className="flex flex-wrap gap-4">
            <span className={toolButton}><ClipboardList className="h-4 w-4" /> Totals</span>
            <span className={toolButton}><BarChart3 className="h-4 w-4" /> Statistics</span>
            <span className={toolButton}><Trash2 className="h-4 w-4" /> Delete</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['subscriptions', 'Subscriptions'],
              ['payment', 'Payment'],
              ['timetable', 'Timetable'],
              ['deadlines', 'Deadlines'],
              ['accesses', 'Accesses'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" className={tabBtn(tab === id)} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm">
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="rounded-md border border-gray-300 px-2 py-1.5"
            >
              {PAGE_SIZE_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-gray-200 px-3 py-1.5 disabled:text-gray-400"
            >
              Prev
            </button>
            <span className="rounded-md bg-gray-900 px-3 py-1.5 font-semibold text-white">{page}</span>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
              className="rounded-md border border-gray-200 px-3 py-1.5 disabled:text-gray-400"
            >
              Next
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="rounded-md bg-gray-700 px-4 py-1.5 text-sm font-semibold text-white" onClick={() => window.print()}>
              Print
            </button>
            <span className="rounded-md border border-yellow-400 p-1.5 text-gray-500"><Columns className="h-4 w-4" /></span>
            <span className="rounded-md border border-gray-200 p-1.5 text-gray-400"><LayoutList className="h-4 w-4" /></span>
          </div>
        </div>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}

        {tab !== 'subscriptions' ? (
          <p className="rounded-md border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center text-sm text-gray-600">
            {tab === 'payment' ? (
              <>
                Open the{' '}
                <Link href="/clubs/movement_cash_details/IN" className="font-semibold text-violet-700 hover:underline">
                  Archive of Payments
                </Link>{' '}
                for cash details linked to these subscriptions.
              </>
            ) : tab === 'deadlines' ? (
              <>
                Open the{' '}
                <Link href="/clubs/archive_deadlines?procedureType=course_subscription" className="font-semibold text-violet-700 hover:underline">
                  Archive of Deadlines
                </Link>
                .
              </>
            ) : (
              <>This tab will list {tab} for the selected subscriptions.</>
            )}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-gray-200">
            <table className="w-full min-w-[1100px] text-sm">
              <thead className="bg-[#14594a] text-left text-white">
                <tr>
                  {[
                    '',
                    'Image',
                    'Full name',
                    'Typology',
                    'Area',
                    'Section/Course',
                    'start date',
                    'end date',
                    'To pay',
                    'Paid',
                    'Rest',
                    'Installment',
                    'Contract',
                    'Vendor',
                    'Status',
                    'Edit',
                  ].map((h, i) => (
                    <th key={h || `sel-${i}`} className="px-3 py-2.5 font-semibold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={16} className="px-3 py-10 text-center text-gray-500">
                      Loading…
                    </td>
                  </tr>
                ) : pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={16} className="px-3 py-10 text-center text-red-600">
                      There are no subscriptions at the moment
                    </td>
                  </tr>
                ) : (
                  pageRows.map((row) => {
                    const img = resolvePublicImageUrl(row.image);
                    return (
                      <tr key={row.id} className="border-t border-gray-100 hover:bg-gray-50">
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(row.id)}
                            onChange={(e) => {
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(row.id);
                                else next.delete(row.id);
                                return next;
                              });
                            }}
                            className="h-4 w-4 accent-[#14594a]"
                            aria-label={`Select ${row.name}`}
                          />
                        </td>
                        <td className="px-3 py-2">
                          {img ? (
                            <Image src={img} alt="" width={40} height={40} className="h-10 w-10 rounded-full object-cover" unoptimized />
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-medium" translate="no">
                          {row.name}
                        </td>
                        <td className="px-3 py-2">{row.typology || '—'}</td>
                        <td className="px-3 py-2">{row.area || '—'}</td>
                        <td className="px-3 py-2" translate="no">
                          {row.sectionCourse || '—'}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">{formatDate(row.startDate)}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{formatDate(row.endDate)}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{formatEuro(row.toPay)}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{formatEuro(row.paid)}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{formatEuro(row.rest)}</td>
                        <td className="px-3 py-2">{row.installment}</td>
                        <td className="px-3 py-2">{row.contract || '—'}</td>
                        <td className="px-3 py-2">{row.vendor || '—'}</td>
                        <td className="px-3 py-2">{row.status}</td>
                        <td className="px-3 py-2">
                          <Link
                            href={`/clubs/courses/payment_detail/${encodeURIComponent(row.id)}`}
                            className="text-violet-700 hover:underline"
                          >
                            Edit
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {footerHint ? <p className="text-xs text-gray-500">{footerHint}</p> : null}
        <p className="text-xs text-gray-500">
          {filtered.length} subscription{filtered.length === 1 ? '' : 's'}
          {listMode === 'expirings' ? ' · end date within 15 days' : ''}
          {listMode === 'not_renewed' ? ' · last subscription expired more than 15 days' : ''}
        </p>
      </div>
    </div>
  );
}
