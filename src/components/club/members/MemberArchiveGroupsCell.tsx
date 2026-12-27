'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { clubApiFetch, withSelectedClubId } from '@/lib/club/servicePurchasesClient';

type GroupOption = { id: string; name: string };

type Props = {
  memberId: string;
  groupIds: string[];
  disabled?: boolean;
  onSaved?: (groupIds: string[]) => void;
};

let cachedGroups: GroupOption[] | null = null;
let cachePromise: Promise<GroupOption[]> | null = null;

async function loadGroups(): Promise<GroupOption[]> {
  if (cachedGroups) return cachedGroups;
  if (!cachePromise) {
    cachePromise = clubApiFetch<{ groups: GroupOption[] }>(
      withSelectedClubId('/api/club/member-groups'),
    )
      .then((data) => {
        cachedGroups = (data.groups || []).map((g) => ({ id: g.id, name: g.name }));
        return cachedGroups;
      })
      .catch((err) => {
        cachePromise = null;
        throw err;
      });
  }
  return cachePromise;
}

export function invalidateMemberArchiveGroupsCache() {
  cachedGroups = null;
  cachePromise = null;
}

export default function MemberArchiveGroupsCell({
  memberId,
  groupIds,
  disabled,
  onSaved,
}: Props) {
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<GroupOption[]>(cachedGroups || []);
  const [selected, setSelected] = useState<string[]>(groupIds);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelected(groupIds);
  }, [groupIds, memberId]);

  useEffect(() => {
    let cancelled = false;
    void loadGroups()
      .then((list) => {
        if (!cancelled) setGroups(list);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load groups');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const label =
    selected.length === 0
      ? 'No groups'
      : selected.length === 1
        ? groups.find((g) => g.id === selected[0])?.name || '1 group'
        : `${selected.length} groups`;

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await clubApiFetch<{ groupIds: string[] }>(
        withSelectedClubId('/api/club/member-groups/memberships'),
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberId, groupIds: selected }),
        },
      );
      const next = res.groupIds || selected;
      setSelected(next);
      onSaved?.(next);
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={rootRef} className="relative min-w-[7.5rem]">
      <button
        type="button"
        disabled={disabled || saving}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex w-full max-w-[11rem] items-center justify-between gap-1 rounded border border-gray-300 bg-white px-2 py-1 text-left text-xs text-gray-800 hover:bg-gray-50 disabled:opacity-50"
        title="Assign member to one or more groups"
      >
        <span className="truncate">{label}</span>
        {saving ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0" />}
      </button>
      {open ? (
        <div className="absolute left-0 z-40 mt-1 w-56 rounded-md border border-gray-200 bg-white p-2 shadow-lg">
          {groups.length === 0 ? (
            <p className="px-1 py-2 text-xs text-gray-500">
              No groups yet. Use &quot;Save as a group&quot; first.
            </p>
          ) : (
            <ul className="max-h-48 space-y-1 overflow-y-auto">
              {groups.map((g) => (
                <li key={g.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-xs text-gray-800 hover:bg-gray-50">
                    <input
                      type="checkbox"
                      checked={selected.includes(g.id)}
                      onChange={() => toggle(g.id)}
                      disabled={saving}
                    />
                    <span className="truncate">{g.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {error ? <p className="mt-1 text-[11px] text-red-600">{error}</p> : null}
          <div className="mt-2 flex justify-end gap-1 border-t border-gray-100 pt-2">
            <button
              type="button"
              className="rounded px-2 py-1 text-xs text-gray-600 hover:bg-gray-100"
              onClick={() => {
                setSelected(groupIds);
                setOpen(false);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="rounded bg-teal-700 px-2 py-1 text-xs font-semibold text-white hover:bg-teal-600 disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
