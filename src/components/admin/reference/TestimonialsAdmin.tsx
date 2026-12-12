'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { List, Pencil, Plus, Search, Settings, Trash2, User, X } from 'lucide-react';
import { ALL_COUNTRIES } from '@/constants/countries.constants';
import { SHOWCASE_SPORT_OPTIONS } from '@/lib/showcase/showcaseSports';
import { TESTIMONIAL_MSG_LANGS } from '@/lib/testimonials/testimonialLangs';

type Entry = {
  id: string;
  userId?: string | null;
  manualName: string;
  sport: string | null;
  country: string | null;
  referencesLabel: string | null;
  photoUrl: string | null;
  documentUrl: string | null;
  messagesJson: string;
  displayUntil: string | null;
  userType: string;
  enabled: boolean;
  user?: { id: string; username: string; name: string; image: string | null } | null;
  listItems?: { listId: string }[];
};

type ListRow = {
  id: string;
  name: string;
  isCurrent: boolean;
  _count: { items: number };
};

const TYPE_TABS = [
  { key: 'all', label: 'All types' },
  { key: 'athlete', label: 'Athletes & singles' },
  { key: 'coach', label: 'Coaches' },
  { key: 'team', label: 'Teams' },
  { key: 'club', label: 'Clubs' },
];

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100';
const btnPrimary =
  'inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50';

function adminToken() {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem('adminToken') || localStorage.getItem('token') || '';
}

function parseMessages(raw: string): Record<string, string> {
  try {
    return JSON.parse(raw || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export default function TestimonialsAdmin() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [lists, setLists] = useState<ListRow[]>([]);
  const [userType, setUserType] = useState('all');
  const [country, setCountry] = useState('all');
  const [sport, setSport] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showLists, setShowLists] = useState(false);
  const [showLoadList, setShowLoadList] = useState(false);
  const [showAddToList, setShowAddToList] = useState(false);
  const [addToListMode, setAddToListMode] = useState<'create' | 'existing'>('create');
  const [newListName, setNewListName] = useState('');
  const [addToExistingListId, setAddToExistingListId] = useState('');
  const [setNewListCurrent, setSetNewListCurrent] = useState(true);
  const [addingToList, setAddingToList] = useState(false);
  const [addToListError, setAddToListError] = useState('');
  const [showFromPcu, setShowFromPcu] = useState(false);
  const [pcuCandidates, setPcuCandidates] = useState<
    {
      userId: string;
      displayName: string;
      username: string | null;
      photoUrl: string | null;
      country: string | null;
      userType: string;
      alreadyImported: boolean;
    }[]
  >([]);
  const [pcuSelected, setPcuSelected] = useState<Set<string>>(new Set());
  const [pcuLoading, setPcuLoading] = useState(false);
  const [pcuImporting, setPcuImporting] = useState(false);
  const [pcuError, setPcuError] = useState('');
  const [savingList, setSavingList] = useState(false);
  const [showDeleteSelected, setShowDeleteSelected] = useState(false);
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [deleteSelectedError, setDeleteSelectedError] = useState('');
  const [renameTarget, setRenameTarget] = useState<{ id: string; name: string } | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState('');
  const [deleteListTarget, setDeleteListTarget] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [deletingList, setDeletingList] = useState(false);
  const [deleteListError, setDeleteListError] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [viewListOnly, setViewListOnly] = useState(false);
  const [currentListId, setCurrentListId] = useState<string | null>(null);

  const [manualMode, setManualMode] = useState(true);
  const [manualName, setManualName] = useState('');
  const [formSport, setFormSport] = useState('');
  const [formCountry, setFormCountry] = useState('');
  const [formRefs, setFormRefs] = useState('');
  const [formUserType, setFormUserType] = useState('athlete');
  const [formEnabled, setFormEnabled] = useState(true);
  const [formPhoto, setFormPhoto] = useState('');
  const [formDoc, setFormDoc] = useState('');
  const [formUntil, setFormUntil] = useState('');
  const [enableUntil, setEnableUntil] = useState(false);
  const [msgLang, setMsgLang] = useState('en');
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [searchQ, setSearchQ] = useState('');
  const [searchHits, setSearchHits] = useState<
    { id: string; username: string; name: string; image: string | null }[]
  >([]);
  const [refsSearchQ, setRefsSearchQ] = useState('');
  const [refsSearchHits, setRefsSearchHits] = useState<
    { id: string; username: string; name: string; image: string | null }[]
  >([]);
  const [linkedUserId, setLinkedUserId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (userType !== 'all') params.set('userType', userType);
      if (country !== 'all') params.set('country', country);
      if (sport.trim()) params.set('sport', sport.trim());
      if (q.trim()) params.set('q', q.trim());
      const [eRes, lRes] = await Promise.all([
        fetch(`/api/admin/testimonials?${params}`, {
          headers: { Authorization: `Bearer ${adminToken()}` },
        }),
        fetch('/api/admin/testimonial-lists', {
          headers: { Authorization: `Bearer ${adminToken()}` },
        }),
      ]);
      const eData = await eRes.json();
      const lData = await lRes.json();
      if (!eRes.ok) throw new Error(eData.error || 'Failed');
      setEntries(eData.entries || []);
      setLists(lData.lists || []);
      const current = (lData.lists || []).find((l: ListRow) => l.isCurrent);
      setCurrentListId(current?.id || null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [userType, country, sport, q]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (manualMode || searchQ.trim().length < 2) {
      setSearchHits([]);
      return;
    }
    const t = setTimeout(async () => {
      const res = await fetch(
        `/api/admin/showcase/user-search?q=${encodeURIComponent(searchQ.trim())}`,
        { headers: { Authorization: `Bearer ${adminToken()}` } },
      );
      const data = await res.json().catch(() => ({ users: [] }));
      setSearchHits(data.users || []);
    }, 250);
    return () => clearTimeout(t);
  }, [searchQ, manualMode]);

  useEffect(() => {
    if (refsSearchQ.trim().length < 2) {
      setRefsSearchHits([]);
      return;
    }
    const t = setTimeout(async () => {
      const res = await fetch(
        `/api/admin/showcase/user-search?q=${encodeURIComponent(refsSearchQ.trim())}`,
        { headers: { Authorization: `Bearer ${adminToken()}` } },
      );
      const data = await res.json().catch(() => ({ users: [] }));
      setRefsSearchHits(data.users || []);
    }, 250);
    return () => clearTimeout(t);
  }, [refsSearchQ]);

  const visibleEntries = useMemo(() => {
    if (!viewListOnly || !currentListId) return entries;
    return entries.filter((e) => e.listItems?.some((i) => i.listId === currentListId));
  }, [entries, viewListOnly, currentListId]);

  function toggleAll(checked: boolean) {
    if (!checked) {
      setSelected(new Set());
      return;
    }
    setSelected(new Set(visibleEntries.map((e) => e.id)));
  }

  function openNew() {
    setEditId(null);
    setManualMode(true);
    setManualName('');
    setFormSport('');
    setFormCountry('');
    setFormRefs('');
    setFormUserType('athlete');
    setFormEnabled(true);
    setFormPhoto('');
    setFormDoc('');
    setFormUntil('');
    setEnableUntil(false);
    setMessages({});
    setMsgLang('en');
    setLinkedUserId(null);
    setSearchQ('');
    setSearchHits([]);
    setRefsSearchQ('');
    setRefsSearchHits([]);
    setEditOpen(true);
  }

  function openEdit(entry: Entry) {
    setEditId(entry.id);
    setManualMode(!entry.userId);
    setManualName(entry.manualName);
    setFormSport(entry.sport || '');
    setFormCountry(entry.country || '');
    setFormRefs(entry.referencesLabel || '');
    setFormUserType(entry.userType || 'athlete');
    setFormEnabled(entry.enabled !== false);
    setFormPhoto(entry.photoUrl || '');
    setFormDoc(entry.documentUrl || '');
    setFormUntil(entry.displayUntil ? entry.displayUntil.slice(0, 10) : '');
    setEnableUntil(Boolean(entry.displayUntil));
    setMessages(parseMessages(entry.messagesJson));
    setMsgLang('en');
    setLinkedUserId(entry.userId || null);
    setSearchQ(entry.user?.username || '');
    setSearchHits([]);
    setRefsSearchQ(entry.referencesLabel || '');
    setRefsSearchHits([]);
    setEditOpen(true);
  }

  const sportOptions = useMemo(() => {
    const list = [...SHOWCASE_SPORT_OPTIONS];
    if (formSport && !list.includes(formSport)) list.unshift(formSport);
    return list;
  }, [formSport]);

  const countryOptions = useMemo(() => {
    const list = [...ALL_COUNTRIES];
    if (formCountry && !list.includes(formCountry)) list.unshift(formCountry);
    return list;
  }, [formCountry]);

  async function saveForm() {
    if (!manualName.trim()) {
      setError('Name is required');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        manualName: manualName.trim(),
        userId: manualMode ? null : linkedUserId,
        sport: formSport || null,
        country: formCountry || null,
        referencesLabel: formRefs || null,
        photoUrl: formPhoto || null,
        documentUrl: formDoc || null,
        messagesJson: messages,
        displayUntil: enableUntil && formUntil ? formUntil : null,
        userType: formUserType,
        enabled: formEnabled,
      };
      const res = await fetch(
        editId ? `/api/admin/testimonials/${editId}` : '/api/admin/testimonials',
        {
          method: editId ? 'PATCH' : 'POST',
          headers: {
            Authorization: `Bearer ${adminToken()}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
      setEditOpen(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  function openAddToList() {
    const ids = Array.from(selected);
    if (!ids.length) {
      setError('Check one or more testimonials first');
      return;
    }
    setError('');
    setAddToListError('');
    setNewListName('');
    setAddToListMode(lists.length ? 'existing' : 'create');
    setAddToExistingListId(currentListId || lists[0]?.id || '');
    setSetNewListCurrent(true);
    setShowAddToList(true);
  }

  async function confirmAddToList() {
    const ids = Array.from(selected);
    if (!ids.length) {
      setAddToListError('Check one or more testimonials first');
      return;
    }
    setAddingToList(true);
    setAddToListError('');
    try {
      if (addToListMode === 'existing') {
        if (!addToExistingListId) {
          setAddToListError('Choose a list');
          setAddingToList(false);
          return;
        }
        const res = await fetch(`/api/admin/testimonial-lists/${addToExistingListId}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${adminToken()}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ testimonialIds: ids }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to add to list');
      } else {
        const name = newListName.trim();
        if (!name) {
          setAddToListError('List name is required');
          setAddingToList(false);
          return;
        }
        const res = await fetch('/api/admin/testimonial-lists', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${adminToken()}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name, testimonialIds: ids }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to create list');
        if (setNewListCurrent && data.list?.id) {
          await fetch(`/api/admin/testimonial-lists/${data.list.id}`, {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${adminToken()}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ setCurrent: true }),
          });
        }
      }
      setShowAddToList(false);
      setNewListName('');
      await load();
    } catch (e) {
      setAddToListError(e instanceof Error ? e.message : 'Failed to update list');
    } finally {
      setAddingToList(false);
    }
  }

  async function openFromPcu() {
    setShowFromPcu(true);
    setPcuError('');
    setPcuSelected(new Set());
    setPcuLoading(true);
    try {
      const res = await fetch('/api/admin/testimonials/from-pcu', {
        headers: { Authorization: `Bearer ${adminToken()}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load PCU users');
      setPcuCandidates(data.pcu || []);
    } catch (e) {
      setPcuError(e instanceof Error ? e.message : 'Failed to load PCU users');
      setPcuCandidates([]);
    } finally {
      setPcuLoading(false);
    }
  }

  async function confirmImportFromPcu() {
    const ids = Array.from(pcuSelected);
    if (!ids.length) {
      setPcuError('Select one or more PCU users');
      return;
    }
    setPcuImporting(true);
    setPcuError('');
    try {
      const res = await fetch('/api/admin/testimonials/from-pcu', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ userIds: ids }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed');
      setShowFromPcu(false);
      await load();
    } catch (e) {
      setPcuError(e instanceof Error ? e.message : 'Import failed');
    } finally {
      setPcuImporting(false);
    }
  }

  async function loadListAsCurrent(listId: string) {
    await fetch(`/api/admin/testimonial-lists/${listId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ setCurrent: true }),
    });
    setShowLoadList(false);
    setViewListOnly(true);
    await load();
  }

  function openRenameList(listId: string, currentName: string) {
    setRenameTarget({ id: listId, name: currentName });
    setRenameValue(currentName);
    setRenameError('');
  }

  async function confirmRenameList() {
    if (!renameTarget) return;
    const name = renameValue.trim();
    if (!name) {
      setRenameError('List name is required');
      return;
    }
    setRenaming(true);
    setRenameError('');
    try {
      const res = await fetch(`/api/admin/testimonial-lists/${renameTarget.id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Rename failed');
      setRenameTarget(null);
      await load();
    } catch (e) {
      setRenameError(e instanceof Error ? e.message : 'Rename failed');
    } finally {
      setRenaming(false);
    }
  }

  function openDeleteList(listId: string, name: string) {
    setDeleteListTarget({ id: listId, name });
    setDeleteListError('');
  }

  async function confirmDeleteList() {
    if (!deleteListTarget) return;
    setDeletingList(true);
    setDeleteListError('');
    try {
      const res = await fetch(`/api/admin/testimonial-lists/${deleteListTarget.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken()}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setDeleteListTarget(null);
      await load();
    } catch (e) {
      setDeleteListError(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setDeletingList(false);
    }
  }

  function openDeleteSelected() {
    const ids = Array.from(selected);
    if (!ids.length) {
      setError('Check one or more testimonials first');
      return;
    }
    setError('');
    setDeleteSelectedError('');
    setShowDeleteSelected(true);
  }

  async function confirmDeleteSelected() {
    const ids = Array.from(selected);
    if (!ids.length) {
      setDeleteSelectedError('Check one or more testimonials first');
      return;
    }
    setDeletingSelected(true);
    setDeleteSelectedError('');
    try {
      const res = await fetch('/api/admin/testimonials', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${adminToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setShowDeleteSelected(false);
      setSelected(new Set());
      await load();
    } catch (e) {
      setDeleteSelectedError(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setDeletingSelected(false);
    }
  }

  async function saveCurrentListMembership() {
    if (!currentListId) {
      setError('Load a list as current first, then save membership');
      return;
    }
    setSavingList(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/testimonial-lists/${currentListId}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${adminToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ testimonialIds: Array.from(selected) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save list');
      setViewListOnly(true);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save list');
    } finally {
      setSavingList(false);
    }
  }

  return (
    <div className="min-h-full bg-slate-50 p-4 md:p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Customer testimonials
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Load from PCU VIP Testimonials and/or add manually (including names from scratch).
              Only the current list is shown on the homepage.
            </p>
          </div>
          <button type="button" onClick={() => setShowLists(true)} className={btnSecondary}>
            <List className="h-4 w-4" />
            Manage lists
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TYPE_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setUserType(t.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                userType === t.key
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <select
            value={sport || 'all'}
            onChange={(e) => setSport(e.target.value === 'all' ? '' : e.target.value)}
            className="w-40 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-slate-100"
          >
            <option value="all">All sports</option>
            {(sport && !SHOWCASE_SPORT_OPTIONS.includes(sport)
              ? [sport, ...SHOWCASE_SPORT_OPTIONS]
              : SHOWCASE_SPORT_OPTIONS
            ).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={country || 'all'}
            onChange={(e) => setCountry(e.target.value)}
            className="w-44 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-slate-100"
          >
            <option value="all">All countries</option>
            {(country !== 'all' && country && !ALL_COUNTRIES.includes(country)
              ? [country, ...ALL_COUNTRIES]
              : ALL_COUNTRIES
            ).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name"
            className="min-w-[10rem] flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          <button type="button" onClick={() => void load()} className={btnPrimary}>
            Apply
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={openNew} className={btnPrimary}>
            <Plus className="h-4 w-4" />
            Add new
          </button>
          <button type="button" onClick={() => void openFromPcu()} className={btnSecondary}>
            From PCU
          </button>
          <button type="button" onClick={openAddToList} className={btnSecondary}>
            Add to list
          </button>
          <button type="button" onClick={() => setShowLoadList(true)} className={btnSecondary}>
            Load a list as current
          </button>
          <button
            type="button"
            onClick={() => {
              setViewListOnly(true);
              if (currentListId) {
                setSelected(
                  new Set(
                    entries
                      .filter((e) => e.listItems?.some((i) => i.listId === currentListId))
                      .map((e) => e.id),
                  ),
                );
              } else {
                setError('Load a list as current first');
              }
            }}
            className={btnSecondary}
          >
            Display all in the list
          </button>
          <button
            type="button"
            onClick={() => {
              setViewListOnly(false);
              setSelected(new Set());
            }}
            className={btnSecondary}
          >
            Reset view
          </button>
          <button type="button" onClick={openDeleteSelected} className={btnSecondary}>
            <Trash2 className="h-4 w-4" />
            Delete selected
          </button>
          {currentListId ? (
            <button
              type="button"
              disabled={savingList}
              onClick={() => void saveCurrentListMembership()}
              className={btnPrimary}
            >
              {savingList ? 'Saving…' : 'Save list (checked only)'}
            </button>
          ) : null}
        </div>

        {currentListId ? (
          <p className="text-xs text-slate-500">
            Current homepage list:{' '}
            <span className="font-semibold text-slate-800">
              {lists.find((l) => l.id === currentListId)?.name}
            </span>
          </p>
        ) : null}

        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <label className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={
                visibleEntries.length > 0 &&
                visibleEntries.every((e) => selected.has(e.id))
              }
              onChange={(e) => toggleAll(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Select all
            <span className="text-xs text-slate-500">({visibleEntries.length})</span>
          </label>

          {loading ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500">Loading…</p>
          ) : visibleEntries.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500">No testimonials found.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleEntries.map((entry) => {
                const msgs = parseMessages(entry.messagesJson);
                return (
                  <div key={entry.id} className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50/70">
                    <input
                      type="checkbox"
                      checked={selected.has(entry.id)}
                      onChange={(e) => {
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(entry.id);
                          else next.delete(entry.id);
                          return next;
                        });
                      }}
                      className="mt-3 h-4 w-4 rounded border-slate-300"
                    />
                    <button
                      type="button"
                      onClick={() => openEdit(entry)}
                      className="mt-2 rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-white"
                      title="Edit"
                    >
                      <Settings className="h-4 w-4" />
                    </button>
                    <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {(entry.photoUrl || entry.user?.image) && (
                        <img
                          src={entry.photoUrl || entry.user?.image || ''}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-4">
                        <div>
                          <div className="font-semibold uppercase tracking-wide text-slate-400">
                            Name
                          </div>
                          <div className="text-sm font-medium text-slate-900">
                            {entry.manualName}
                            <span
                              className={`ml-2 rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                entry.enabled
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {entry.enabled ? 'on' : 'off'}
                            </span>
                          </div>
                        </div>
                        <div>
                          <div className="font-semibold uppercase tracking-wide text-slate-400">
                            Country
                          </div>
                          <div className="text-sm text-slate-700">{entry.country || '—'}</div>
                        </div>
                        <div>
                          <div className="font-semibold uppercase tracking-wide text-slate-400">
                            Sport
                          </div>
                          <div className="text-sm text-slate-700">{entry.sport || '—'}</div>
                        </div>
                        <div>
                          <div className="font-semibold uppercase tracking-wide text-slate-400">
                            References
                          </div>
                          <div className="text-sm text-slate-700">{entry.referencesLabel || '—'}</div>
                        </div>
                      </div>
                      <p className="mt-2 line-clamp-2 text-sm text-slate-600">
                        {msgs.en || Object.values(msgs)[0] || '—'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {showDeleteSelected ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-lg font-semibold text-slate-900">Delete selected</h2>
              <button
                type="button"
                disabled={deletingSelected}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-60"
                onClick={() => setShowDeleteSelected(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 px-5 py-4">
              <p className="text-sm text-slate-700">
                Delete{' '}
                <span className="font-semibold text-slate-900">{selected.size}</span> selected
                testimonial{selected.size === 1 ? '' : 's'}?
              </p>
              <p className="text-xs text-slate-500">This cannot be undone.</p>
              {deleteSelectedError ? (
                <p className="text-sm text-red-600">{deleteSelectedError}</p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button
                type="button"
                disabled={deletingSelected}
                className={btnSecondary}
                onClick={() => setShowDeleteSelected(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingSelected}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
                onClick={() => void confirmDeleteSelected()}
              >
                <Trash2 className="h-4 w-4" />
                {deletingSelected ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showAddToList ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Add to list</h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  {selected.size} selected testimonial{selected.size === 1 ? '' : 's'} — name the
                  list or add to an existing one.
                </p>
              </div>
              <button
                type="button"
                disabled={addingToList}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-60"
                onClick={() => setShowAddToList(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 px-5 py-4">
              <div className="flex flex-wrap gap-3 text-sm">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="radio"
                    checked={addToListMode === 'create'}
                    onChange={() => setAddToListMode('create')}
                  />
                  Create new list
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="radio"
                    checked={addToListMode === 'existing'}
                    onChange={() => setAddToListMode('existing')}
                    disabled={!lists.length}
                  />
                  Add to existing list
                </label>
              </div>
              {addToListMode === 'create' ? (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                      List name
                    </label>
                    <input
                      value={newListName}
                      onChange={(e) => setNewListName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void confirmAddToList();
                        }
                      }}
                      placeholder="Name of the list"
                      autoFocus
                      className={field}
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={setNewListCurrent}
                      onChange={(e) => setSetNewListCurrent(e.target.checked)}
                    />
                    Set as current homepage list
                  </label>
                </>
              ) : (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Existing list
                  </label>
                  <select
                    value={addToExistingListId}
                    onChange={(e) => setAddToExistingListId(e.target.value)}
                    className={field}
                  >
                    {lists.map((list) => (
                      <option key={list.id} value={list.id}>
                        {list.name}
                        {list.isCurrent ? ' (current)' : ''} · {list._count.items}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {addToListError ? (
                <p className="text-sm text-red-600">{addToListError}</p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button
                type="button"
                disabled={addingToList}
                className={btnSecondary}
                onClick={() => setShowAddToList(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={addingToList}
                className={btnPrimary}
                onClick={() => void confirmAddToList()}
              >
                {addingToList
                  ? 'Saving…'
                  : addToListMode === 'create'
                    ? 'Create list'
                    : 'Add to list'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showFromPcu ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <div className="flex max-h-[min(90vh,36rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold tracking-tight text-slate-900">
                  From PCU (VIP Testimonials)
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  Users with Testimonials checked in PCU VIP settings. Import them here, then add
                  to a display list.
                </p>
              </div>
              <button
                type="button"
                className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                onClick={() => setShowFromPcu(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {pcuLoading ? (
                <p className="py-8 text-center text-sm text-slate-500">Loading…</p>
              ) : pcuCandidates.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No PCU users with VIP → Testimonials yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {pcuCandidates.map((row) => (
                    <li
                      key={row.userId}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2"
                    >
                      <input
                        type="checkbox"
                        disabled={row.alreadyImported}
                        checked={pcuSelected.has(row.userId)}
                        onChange={(e) => {
                          setPcuSelected((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(row.userId);
                            else next.delete(row.userId);
                            return next;
                          });
                        }}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      {row.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={row.photoUrl}
                          alt=""
                          className="h-9 w-9 rounded-full object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100">
                          <User className="h-4 w-4 text-slate-400" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {row.displayName}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          @{row.username || '—'} · {row.userType}
                          {row.country ? ` · ${row.country}` : ''}
                          {row.alreadyImported ? ' · already imported' : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {pcuError ? <p className="mt-3 text-sm text-red-600">{pcuError}</p> : null}
            </div>
            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                disabled={pcuImporting}
                className={btnSecondary}
                onClick={() => setShowFromPcu(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pcuImporting || pcuLoading}
                className={btnPrimary}
                onClick={() => void confirmImportFromPcu()}
              >
                {pcuImporting ? 'Importing…' : 'Import selected'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showLoadList || showLists ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <div className="flex max-h-[min(90vh,36rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold tracking-tight text-slate-900">
                  {showLists ? 'Testimonials lists' : 'Load a list as current'}
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  {showLoadList
                    ? 'Choose which list appears on the homepage testimonials carousel.'
                    : 'Rename or delete saved testimonial lists.'}
                </p>
              </div>
              <button
                type="button"
                className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                onClick={() => {
                  setShowLists(false);
                  setShowLoadList(false);
                }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {lists.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center">
                  <List className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-3 text-sm font-medium text-slate-700">No lists yet</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Select testimonials and use Add to list to create one.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {lists.map((list) => (
                    <li
                      key={list.id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-slate-300"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {list.name}
                            </p>
                            {list.isCurrent ? (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-100">
                                Current
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {list._count.items} item{list._count.items === 1 ? '' : 's'}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                          {showLoadList ? (
                            <button
                              type="button"
                              className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                              onClick={() => void loadListAsCurrent(list.id)}
                            >
                              Load
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            onClick={() => openRenameList(list.id, list.name)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Rename
                          </button>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-lg border border-red-100 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                            onClick={() => openDeleteList(list.id, list.name)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex shrink-0 justify-end border-t border-slate-100 bg-slate-50/80 px-6 py-4">
              <button
                type="button"
                className={btnSecondary}
                onClick={() => {
                  setShowLists(false);
                  setShowLoadList(false);
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {renameTarget ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Rename list</h2>
                <p className="mt-0.5 text-sm text-slate-500">Update the display name for this list.</p>
              </div>
              <button
                type="button"
                disabled={renaming}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-60"
                onClick={() => setRenameTarget(null)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 px-5 py-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  List name
                </label>
                <input
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void confirmRenameList();
                    }
                  }}
                  autoFocus
                  className={field}
                />
              </div>
              {renameError ? <p className="text-sm text-red-600">{renameError}</p> : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button
                type="button"
                disabled={renaming}
                className={btnSecondary}
                onClick={() => setRenameTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={renaming}
                className={btnPrimary}
                onClick={() => void confirmRenameList()}
              >
                {renaming ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {deleteListTarget ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-lg font-semibold text-slate-900">Delete list</h2>
              <button
                type="button"
                disabled={deletingList}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-60"
                onClick={() => setDeleteListTarget(null)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 px-5 py-4">
              <p className="text-sm text-slate-700">
                Delete{' '}
                <span className="font-semibold text-slate-900">{deleteListTarget.name}</span>?
              </p>
              <p className="text-xs text-slate-500">
                Testimonials stay in the library; only this list is removed.
              </p>
              {deleteListError ? (
                <p className="text-sm text-red-600">{deleteListError}</p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button
                type="button"
                disabled={deletingList}
                className={btnSecondary}
                onClick={() => setDeleteListTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingList}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
                onClick={() => void confirmDeleteList()}
              >
                <Trash2 className="h-4 w-4" />
                {deletingList ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {editOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <div className="my-6 w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {editId ? 'Edit testimonial' : 'New testimonial'}
              </h2>
              <button
                type="button"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                onClick={() => setEditOpen(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75vh] space-y-4 overflow-y-auto px-5 py-4">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={manualMode}
                  onChange={(e) => setManualMode(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Enter manually without looking for registered users
              </label>
              <label className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={formEnabled}
                  onChange={(e) => setFormEnabled(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <span>
                  <span className="font-medium text-slate-900">Enabled</span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    When off, this testimonial is hidden on the homepage even if it is in the current list.
                  </span>
                </span>
              </label>
              {!manualMode ? (
                <div>
                  <input
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Search username / full name"
                    className={field}
                  />
                  {searchHits.length > 0 ? (
                    <ul className="mt-1 max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm">
                      {searchHits.map((u) => (
                        <li key={u.id}>
                          <button
                            type="button"
                            className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                            onClick={() => {
                              setLinkedUserId(u.id);
                              setManualName(u.name || u.username);
                              setFormPhoto(u.image || '');
                              setSearchQ(u.username);
                              setSearchHits([]);
                            }}
                          >
                            {u.name} (@{u.username})
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
              <input
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Name"
                className={field}
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Sport
                  </label>
                  <select
                    value={formSport}
                    onChange={(e) => setFormSport(e.target.value)}
                    className={field}
                  >
                    <option value="">Select sport</option>
                    {sportOptions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Country
                  </label>
                  <select
                    value={formCountry}
                    onChange={(e) => setFormCountry(e.target.value)}
                    className={field}
                  >
                    <option value="">Select country</option>
                    {countryOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    References (registered user)
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      value={refsSearchQ}
                      onChange={(e) => {
                        setRefsSearchQ(e.target.value);
                        if (!e.target.value.trim()) setFormRefs('');
                      }}
                      placeholder="Search registered user"
                      className={`${field} pl-9`}
                    />
                  </div>
                  {formRefs ? (
                    <p className="mt-1.5 text-xs text-slate-600">
                      Selected:{' '}
                      <span className="font-medium text-slate-900">{formRefs}</span>
                      <button
                        type="button"
                        className="ml-2 text-slate-500 underline-offset-2 hover:underline"
                        onClick={() => {
                          setFormRefs('');
                          setRefsSearchQ('');
                          setRefsSearchHits([]);
                        }}
                      >
                        Clear
                      </button>
                    </p>
                  ) : null}
                  {refsSearchHits.length > 0 ? (
                    <ul className="mt-1.5 max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm">
                      {refsSearchHits.map((u) => (
                        <li key={u.id}>
                          <button
                            type="button"
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50"
                            onClick={() => {
                              const label = u.name || u.username;
                              setFormRefs(label);
                              setRefsSearchQ(label);
                              setRefsSearchHits([]);
                            }}
                          >
                            <User className="h-4 w-4 shrink-0 text-slate-400" />
                            <span className="min-w-0 truncate font-medium text-slate-800">
                              {u.name}
                            </span>
                            <span className="shrink-0 text-slate-400">@{u.username}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    User type
                  </label>
                  <select
                    value={formUserType}
                    onChange={(e) => setFormUserType(e.target.value)}
                    className={field}
                  >
                    <option value="athlete">Athlete</option>
                    <option value="coach">Coach</option>
                    <option value="team">Team</option>
                    <option value="club">Club</option>
                  </select>
                </div>
              </div>
              <input
                value={formPhoto}
                onChange={(e) => setFormPhoto(e.target.value)}
                placeholder="Photo URL"
                className={field}
              />
              {formPhoto ? (
                <div className="h-24 w-24 overflow-hidden rounded-2xl border border-slate-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={formPhoto} alt="" className="h-full w-full object-cover" />
                </div>
              ) : null}

              <div>
                <div className="mb-2 flex flex-wrap gap-1">
                  {TESTIMONIAL_MSG_LANGS.map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setMsgLang(l)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        msgLang === l
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {l.toUpperCase()}
                    </button>
                  ))}
                </div>
                <textarea
                  value={messages[msgLang] || ''}
                  onChange={(e) =>
                    setMessages((prev) => ({ ...prev, [msgLang]: e.target.value }))
                  }
                  rows={5}
                  placeholder={`Message in ${msgLang.toUpperCase()}`}
                  className={field}
                />
              </div>

              <input
                value={formDoc}
                onChange={(e) => setFormDoc(e.target.value)}
                placeholder="Linked document URL"
                className={field}
              />

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={enableUntil}
                    onChange={(e) => setEnableUntil(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Enable to display until this date
                </label>
                {enableUntil ? (
                  <input
                    type="date"
                    value={formUntil}
                    onChange={(e) => setFormUntil(e.target.value)}
                    className={`${field} mt-2`}
                  />
                ) : null}
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button type="button" className={btnSecondary} onClick={() => setEditOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                className={btnPrimary}
                onClick={() => void saveForm()}
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
