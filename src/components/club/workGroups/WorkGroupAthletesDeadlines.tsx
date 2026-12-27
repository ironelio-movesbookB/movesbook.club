'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Loader2, UserCircle2, X } from 'lucide-react';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import {
  DEADLINE_RECURRENCES,
  MAX_DEADLINES,
  formatEuro,
  formatWorkGroupDate,
  type WorkGroupPerson,
} from '@/lib/club/clubWorkGroup.constants';
import type { WorkGroupDeadlineBadge, WorkGroupMemberSubscription } from '@/lib/club/workGroupSubscriptionService';

type Props = {
  groupId: string | undefined;
  members: WorkGroupPerson[];
  selectedPlanId: string | null;
  onRemoveMember: (id: string) => void;
  searchSlot: ReactNode;
};

const inputClass = 'mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

function badgeClass(status: WorkGroupDeadlineBadge['status']) {
  if (status === 'paid') return 'bg-emerald-200 text-emerald-950 border-emerald-300';
  if (status === 'expired') return 'bg-red-500 text-white border-red-600';
  return 'bg-amber-200 text-amber-950 border-amber-300';
}

export default function WorkGroupAthletesDeadlines({
  groupId,
  members,
  selectedPlanId,
  onRemoveMember,
  searchSlot,
}: Props) {
  const [rows, setRows] = useState<WorkGroupMemberSubscription[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyMember, setBusyMember] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [clickDeadline, setClickDeadline] = useState<WorkGroupDeadlineBadge | null>(null);
  const [editDeadline, setEditDeadline] = useState<WorkGroupDeadlineBadge | null>(null);
  const [editCost, setEditCost] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editShowStatus, setEditShowStatus] = useState(false);
  const [createFor, setCreateFor] = useState<string | null>(null);
  const [createDraft, setCreateDraft] = useState({
    recurrenceMonths: '1',
    count: '',
    costEach: '',
    firstDate: '',
    showStatusAtCallUp: false,
  });
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (clickTimer.current) clearTimeout(clickTimer.current);
    };
  }, []);

  const load = useCallback(async () => {
    if (!groupId) {
      setRows([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await clubApiFetch<{ items: WorkGroupMemberSubscription[] }>(
        `/api/club/work-groups/${encodeURIComponent(groupId)}/subscriptions`,
      );
      setRows(data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load deadlines');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  const memberIdsKey = members.map((m) => m.id).join(',');
  useEffect(() => {
    void load();
  }, [load, memberIdsKey]);

  const rowFor = (memberId: string) => rows.find((r) => r.memberId === memberId);

  const upsertRow = (item: WorkGroupMemberSubscription) => {
    setRows((prev) => {
      const others = prev.filter((r) => r.memberId !== item.memberId);
      return [...others, item];
    });
  };

  const assignSelected = async (memberId: string) => {
    if (!groupId) return;
    if (!selectedPlanId) {
      setError('Select a record in Deadlines of payment first');
      return;
    }
    setBusyMember(memberId);
    setError('');
    try {
      const { item } = await clubApiFetch<{ item: WorkGroupMemberSubscription }>(
        `/api/club/work-groups/${encodeURIComponent(groupId)}/subscriptions`,
        { method: 'POST', body: JSON.stringify({ memberId, planId: selectedPlanId }) },
      );
      upsertRow(item);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load deadlines');
    } finally {
      setBusyMember(null);
    }
  };

  const saveCustom = async () => {
    if (!groupId || !createFor) return;
    setBusyMember(createFor);
    setError('');
    try {
      const { item } = await clubApiFetch<{ item: WorkGroupMemberSubscription }>(
        `/api/club/work-groups/${encodeURIComponent(groupId)}/subscriptions`,
        {
          method: 'POST',
          body: JSON.stringify({
            memberId: createFor,
            recurrenceMonths: Number(createDraft.recurrenceMonths),
            count: Number(createDraft.count),
            costEach: createDraft.costEach,
            firstDate: createDraft.firstDate,
            showStatusAtCallUp: createDraft.showStatusAtCallUp,
          }),
        },
      );
      upsertRow(item);
      setCreateFor(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create deadlines');
    } finally {
      setBusyMember(null);
    }
  };

  const markPaid = async (deadline: WorkGroupDeadlineBadge) => {
    if (!groupId) return;
    setBusyMember(deadline.recordId);
    setError('');
    try {
      const { item } = await clubApiFetch<{ item: WorkGroupMemberSubscription }>(
        `/api/club/work-groups/${encodeURIComponent(groupId)}/subscriptions/deadlines/${encodeURIComponent(deadline.installmentId)}`,
        { method: 'POST', body: JSON.stringify({ action: 'pay' }) },
      );
      upsertRow(item);
      setClickDeadline(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to mark as paid');
    } finally {
      setBusyMember(null);
    }
  };

  const saveEdit = async () => {
    if (!groupId || !editDeadline) return;
    setBusyMember(editDeadline.recordId);
    setError('');
    try {
      const { item } = await clubApiFetch<{ item: WorkGroupMemberSubscription }>(
        `/api/club/work-groups/${encodeURIComponent(groupId)}/subscriptions/deadlines/${encodeURIComponent(editDeadline.installmentId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            cost: editCost,
            date: editDate,
            showStatusAtCallUp: editShowStatus,
          }),
        },
      );
      upsertRow(item);
      setEditDeadline(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update deadline');
    } finally {
      setBusyMember(null);
    }
  };

  return (
    <div className="space-y-3">
      {searchSlot}
      {!groupId ? (
        <p className="text-sm text-amber-800">Save the group first to assign deadlines to athletes.</p>
      ) : null}
      {error ? <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      {loading ? <p className="text-sm text-gray-500">Loading deadlines…</p> : null}

      <div className="space-y-2">
        {members.length === 0 ? <p className="text-sm text-gray-500">No athletes in the group.</p> : null}
        {members.map((m) => {
          const sub = rowFor(m.id);
          const src = m.image ? resolvePublicImageUrl(m.image) : null;
          return (
            <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-white px-2 py-2">
              <span className="inline-flex items-center gap-2 min-w-[180px]">
                {src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt="" className="h-8 w-8 rounded-full object-cover" />
                ) : (
                  <UserCircle2 className="h-8 w-8 text-gray-400" />
                )}
                <span className="text-sm font-medium text-gray-900" translate="no">
                  {m.name}
                  {m.username ? <span className="ml-1 text-xs text-gray-500">@{m.username}</span> : null}
                </span>
                <button type="button" onClick={() => onRemoveMember(m.id)} className="text-gray-400 hover:text-red-600" aria-label="Remove">
                  <X className="h-4 w-4" />
                </button>
              </span>

              <button
                type="button"
                disabled={!groupId || busyMember === m.id}
                onClick={() => void assignSelected(m.id)}
                className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busyMember === m.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Deadlines selected'}
              </button>
              <button
                type="button"
                disabled={!groupId}
                onClick={() => {
                  setCreateFor(m.id);
                  setCreateDraft({
                    recurrenceMonths: '1',
                    count: '',
                    costEach: '',
                    firstDate: '',
                    showStatusAtCallUp: false,
                  });
                }}
                className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Create new
              </button>

              <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                {(sub?.deadlines ?? []).map((d) => (
                  <button
                    key={d.installmentId}
                    type="button"
                    title={`${formatWorkGroupDate(d.date)} · cost ${formatEuro(d.cost)} · paid ${formatEuro(d.paid)} · rest ${formatEuro(d.rest)}`}
                    onClick={() => {
                      if (clickTimer.current) clearTimeout(clickTimer.current);
                      clickTimer.current = setTimeout(() => setClickDeadline(d), 280);
                    }}
                    onDoubleClick={(e) => {
                      e.preventDefault();
                      if (clickTimer.current) clearTimeout(clickTimer.current);
                      setClickDeadline(null);
                      setEditDeadline(d);
                      setEditCost(String(d.cost));
                      setEditDate(d.date);
                      setEditShowStatus(d.showStatusAtCallUp);
                    }}
                    className={`rounded border px-2 py-1 text-left text-[11px] font-semibold leading-tight ${badgeClass(d.status)}`}
                  >
                    <span className="block">{formatWorkGroupDate(d.date)}</span>
                    <span className="block font-normal opacity-90">
                      Cost {formatEuro(d.cost)} · Paid {formatEuro(d.paid)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {clickDeadline ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setClickDeadline(null)}>
          <div className="w-full max-w-sm rounded-lg bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="border-b border-gray-200 px-5 py-3">
              <h3 className="text-base font-semibold text-gray-900">Deadline of payment</h3>
              <p className="text-xs text-gray-500">{formatWorkGroupDate(clickDeadline.date)}</p>
            </div>
            <div className="space-y-2 px-5 py-4">
              <button
                type="button"
                disabled={clickDeadline.status === 'paid' || busyMember === clickDeadline.recordId}
                onClick={() => void markPaid(clickDeadline)}
                className="w-full rounded-md bg-violet-700 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
              >
                1. Put this deadline as paid
              </button>
              <Link
                href={`/clubs/courses/payment_detail/${encodeURIComponent(clickDeadline.recordId)}`}
                className="block w-full rounded-md border border-violet-700 px-3 py-2 text-center text-sm font-semibold text-violet-800 hover:bg-violet-50"
                onClick={() => setClickDeadline(null)}
              >
                2. Open the form of payment
              </Link>
              <button type="button" onClick={() => setClickDeadline(null)} className="w-full py-2 text-sm text-gray-600 hover:underline">
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {editDeadline ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEditDeadline(null)}>
          <div className="w-full max-w-md rounded-lg bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
              <h3 className="text-base font-semibold text-gray-900">Deadline of payment</h3>
              <button type="button" onClick={() => setEditDeadline(null)} aria-label="Close">
                <X className="h-5 w-5 text-gray-500" />
              </button>
            </div>
            <div className="space-y-3 px-5 py-4">
              <label className="block text-xs font-semibold text-gray-600">
                Cost of each deadline €
                <input value={editCost} onChange={(e) => setEditCost(e.target.value)} className={inputClass} />
                <span className="mt-1 block text-[11px] font-normal text-red-600">
                  Editable but cannot be less than already paid ({formatEuro(editDeadline.paid)})
                </span>
              </label>
              <label className="block text-xs font-semibold text-gray-600">
                Already paid
                <input disabled value={editDeadline.paid.toFixed(2)} className={`${inputClass} bg-gray-100`} />
              </label>
              <label className="block text-xs font-semibold text-gray-600">
                deadline
                <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} className={inputClass} />
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={editShowStatus}
                  onChange={(e) => setEditShowStatus(e.target.checked)}
                  className="h-4 w-4 accent-violet-700"
                />
                Display the payment status at the Call for athletes
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-200 px-5 py-3">
              <button type="button" onClick={() => setEditDeadline(null)} className="px-3 py-1.5 text-sm text-gray-700 hover:underline">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveEdit()}
                className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-semibold text-white"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {createFor ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setCreateFor(null)}>
          <div className="w-full max-w-md rounded-lg bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
              <h3 className="text-base font-semibold text-gray-900">Deadlines of payment</h3>
              <button type="button" onClick={() => setCreateFor(null)} aria-label="Close">
                <X className="h-5 w-5 text-gray-500" />
              </button>
            </div>
            <div className="space-y-3 px-5 py-4">
              <label className="block text-xs font-semibold text-gray-600">
                Recurrence of the deadlines
                <select
                  value={createDraft.recurrenceMonths}
                  onChange={(e) => setCreateDraft((d) => ({ ...d, recurrenceMonths: e.target.value }))}
                  className={inputClass}
                >
                  {DEADLINE_RECURRENCES.map((r) => (
                    <option key={r.months} value={r.months}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-gray-600">
                Number of deadlines
                <input
                  type="number"
                  min={1}
                  max={MAX_DEADLINES}
                  value={createDraft.count}
                  onChange={(e) => setCreateDraft((d) => ({ ...d, count: e.target.value }))}
                  className={inputClass}
                />
              </label>
              <label className="block text-xs font-semibold text-gray-600">
                Cost of each deadline €
                <input
                  value={createDraft.costEach}
                  onChange={(e) => setCreateDraft((d) => ({ ...d, costEach: e.target.value }))}
                  className={inputClass}
                />
              </label>
              <label className="block text-xs font-semibold text-gray-600">
                First deadline
                <input
                  type="date"
                  value={createDraft.firstDate}
                  onChange={(e) => setCreateDraft((d) => ({ ...d, firstDate: e.target.value }))}
                  className={inputClass}
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={createDraft.showStatusAtCallUp}
                  onChange={(e) => setCreateDraft((d) => ({ ...d, showStatusAtCallUp: e.target.checked }))}
                  className="h-4 w-4 accent-violet-700"
                />
                Display the payment status at the Call for athletes
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-200 px-5 py-3">
              <button type="button" onClick={() => setCreateFor(null)} className="px-3 py-1.5 text-sm text-gray-700 hover:underline">
                Cancel
              </button>
              <button type="button" onClick={() => void saveCustom()} className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-semibold text-white">
                Confirm
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
