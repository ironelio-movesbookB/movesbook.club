'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Eye } from 'lucide-react';
import MemberPaymentForm, { type MemberDeadline } from '@/components/club/member/MemberPaymentForm';
import { MEMBER_ADMIN_MENU, memberAdminPath } from '@/lib/club/memberAdminMenu';
import { openMemberReceiptPdf } from '@/lib/club/receiptPdfClient';
import { formatEuro, getAuthHeaders } from '@/lib/club/servicePurchasesClient';

type Column = { key: string; header: string; money?: boolean; date?: boolean };
type Row = Record<string, string | number | null>;
type SectionData = { columns: Column[]; rows: Row[]; club: { id: string; name: string } };

function formatDate(value: unknown): string {
  const s = String(value ?? '');
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s || '-';
}

function cellText(col: Column, value: unknown): string {
  if (value == null || value === '') return '-';
  if (col.money) return formatEuro(Number(value));
  if (col.date) return formatDate(value);
  return String(value);
}

function MemberAdminInner() {
  const params = useParams<{ section: string }>();
  const searchParams = useSearchParams();
  const section = params?.section ?? 'profile';
  const clubId =
    searchParams?.get('clubId') || (typeof window !== 'undefined' ? localStorage.getItem('selectedClub') : '') || '';
  const menu = MEMBER_ADMIN_MENU.find((m) => m.section === section);

  const [data, setData] = useState<SectionData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [paying, setPaying] = useState<MemberDeadline[] | null>(null);
  const [notice, setNotice] = useState('');
  const isDeadlines = section === 'deadlines';
  const isReceipts = section === 'receipts';

  const load = useCallback(async () => {
    if (!clubId) {
      setError('Select a club first.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(
        `/api/member/clubs/${encodeURIComponent(clubId)}/admin?section=${encodeURIComponent(section)}`,
        { headers: getAuthHeaders() },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not load the data');
      setData(json as SectionData);
      setSelected(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the data');
    } finally {
      setLoading(false);
    }
  }, [clubId, section]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!data || !q) return data?.rows ?? [];
    return data.rows.filter((r) =>
      data.columns.some((c) => cellText(c, r[c.key]).toLowerCase().includes(q)),
    );
  }, [data, search]);

  const toDeadline = (r: Row): MemberDeadline => ({
    id: String(r.id),
    recordId: String(r.recordId),
    typology: String(r.typology ?? ''),
    detail: String(r.detail ?? ''),
    expireDate: r.expireDate ? formatDate(r.expireDate) : null,
    value: Number(r.value ?? 0),
    rest: Number(r.rest ?? 0),
  });

  const openPay = (list: Row[]) => {
    setNotice('');
    const payable = list.filter((r) => Number(r.rest ?? 0) > 0);
    if (payable.length === 0) {
      setNotice('There is nothing left to pay on the selected deadlines.');
      return;
    }
    setPaying(payable.map(toDeadline));
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const viewPdf = async (id: string) => {
    try {
      await openMemberReceiptPdf(clubId, id);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not open the PDF');
    }
  };

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">{menu?.label ?? 'My administrative data'}</h1>
          {data?.club?.name && <p className="text-sm text-gray-500">{data.club.name}</p>}
        </div>
        <div className="flex flex-wrap gap-1">
          {clubId &&
            MEMBER_ADMIN_MENU.map((m) => (
              <Link
                key={m.section}
                href={memberAdminPath(m.section, clubId)}
                className={`rounded px-2 py-1 text-xs ${
                  m.section === section ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {m.label}
              </Link>
            ))}
        </div>
      </div>

      {section !== 'profile' && (
        <div className="flex flex-wrap items-center gap-3">
          <input
            className="w-64 rounded border border-gray-300 px-3 py-1.5 text-sm"
            placeholder="Search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {isDeadlines && (
            <>
              <button
                type="button"
                disabled={selected.size === 0}
                onClick={() => openPay(rows.filter((r) => selected.has(String(r.id))))}
                className="rounded bg-teal-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Pay selected
              </button>
              <span className="text-xs text-gray-500">Double-click a deadline, or check more of them, to pay.</span>
            </>
          )}
        </div>
      )}

      {notice && <p className="text-sm text-amber-700">{notice}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-gray-500">Loading...</p>}

      {!loading && data && (
        <div className="overflow-x-auto rounded border border-gray-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-100 text-left text-gray-700">
              <tr>
                {isDeadlines && <th className="w-8 px-3 py-2" />}
                {data.columns.map((c) => (
                  <th key={c.key} className="px-3 py-2 font-semibold">
                    {c.header}
                  </th>
                ))}
                {isReceipts && <th className="px-3 py-2 font-semibold">View</th>}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={data.columns.length + 2} className="px-3 py-6 text-center text-gray-500">
                    No records.
                  </td>
                </tr>
              )}
              {rows.map((r, i) => {
                const id = String(r.id ?? i);
                const open = Number(r.rest ?? 0) > 0;
                return (
                  <tr
                    key={id}
                    className={`border-t border-gray-100 ${isDeadlines ? 'cursor-pointer hover:bg-teal-50' : ''}`}
                    onDoubleClick={isDeadlines ? () => openPay([r]) : undefined}
                  >
                    {isDeadlines && (
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={selected.has(id)}
                          disabled={!open}
                          onChange={() => toggle(id)}
                          onDoubleClick={(e) => e.stopPropagation()}
                        />
                      </td>
                    )}
                    {data.columns.map((c) => (
                      <td
                        key={c.key}
                        className={`px-3 py-2 ${c.key === 'rest' && open ? 'font-semibold text-red-600' : ''}`}
                      >
                        {cellText(c, r[c.key])}
                      </td>
                    ))}
                    {isReceipts && (
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => void viewPdf(id)}
                          className="text-teal-700 hover:text-teal-900"
                          aria-label="View PDF"
                          title="View PDF"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {paying && (
        <MemberPaymentForm clubId={clubId} deadlines={paying} onClose={() => setPaying(null)} />
      )}
    </div>
  );
}

export default function MemberAdminPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-gray-500">Loading...</div>}>
      <MemberAdminInner />
    </Suspense>
  );
}
