'use client';

import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { backdropClose } from '@/lib/ui/backdropClose';
import {
  SPONSOR_DELAY_MS_DEFAULT,
  SPONSOR_INTERVAL_MAX,
  SPONSOR_INTERVAL_MIN,
  SPONSOR_START_ROW_MAX,
  SPONSOR_START_ROW_MIN,
  clampDelayMs,
  clampIntervalRows,
  clampStartRow,
  findOgpArticleForSponsor,
  resolveSponsorImage,
  toSponsorDateInput,
  type OgpSponsor,
  type OgpSponsorGroup,
  type OgpSponsorLinkTarget,
  type OgpSponsorSettings,
  type OgpSponsorSize,
  type OgpSponsorSourceArticle,
} from '@/lib/news/ogpSponsors';

export type { OgpSponsorSourceArticle };

type DraftSponsor = {
  clientKey: string;
  id?: string;
  image: string;
  previewUrl: string | null;
  file: File | null;
  ogpArticleId: string;
  size: OgpSponsorSize;
  hoverTitle: string;
  linkUrl: string;
  linkTarget: OgpSponsorLinkTarget;
};

interface OgpSponsorsSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initial: OgpSponsorSettings | null;
  ogpArticles?: OgpSponsorSourceArticle[];
  onSaved: (settings: OgpSponsorSettings) => void;
}

function newClientKey(): string {
  return `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toDrafts(sponsors: OgpSponsor[], ogpArticles: OgpSponsorSourceArticle[]): DraftSponsor[] {
  return sponsors.map((s) => {
    const matched = findOgpArticleForSponsor({ ogpArticleId: null, linkUrl: s.linkUrl }, ogpArticles);
    // Saving stores the OGP News picture as the sponsor picture. When it is that picture,
    // treat it as "using the OGP News picture" so choosing another OGP News replaces it.
    const usesOgpPicture = !!matched?.image && matched.image.trim() === s.image.trim();
    const image = usesOgpPicture ? '' : s.image;
    return {
      clientKey: s.id,
      id: s.id,
      image,
      previewUrl: image || null,
      file: null,
      ogpArticleId: matched?.id ?? '',
      size: s.size,
      hoverTitle: s.hoverTitle,
      linkUrl: s.linkUrl,
      linkTarget: s.linkTarget,
    };
  });
}

function emptyDraft(): DraftSponsor {
  return {
    clientKey: newClientKey(),
    image: '',
    previewUrl: null,
    file: null,
    ogpArticleId: '',
    size: 'single',
    hoverTitle: '',
    linkUrl: '',
    linkTarget: 'tab',
  };
}

function adminAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('adminToken');
  if (!token) throw new Error('Not authenticated');
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

async function uploadSponsorImage(file: File): Promise<string> {
  const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
  if (!token) throw new Error('Not authenticated');
  const formData = new FormData();
  formData.append('file', file);
  formData.append('type', 'picture');
  const res = await fetch('/api/news/upload-image', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success || !data?.path) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to upload picture');
  }
  return data.path as string;
}

export default function OgpSponsorsSettingsModal({
  isOpen,
  onClose,
  initial,
  ogpArticles = [],
  onSaved,
}: OgpSponsorsSettingsModalProps) {
  const [groups, setGroups] = useState<OgpSponsorGroup[]>([]);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [showNewGroup, setShowNewGroup] = useState(false);

  const [groupName, setGroupName] = useState('');
  const [startRow, setStartRow] = useState(2);
  const [intervalRows, setIntervalRows] = useState(12);
  const [delaySeconds, setDelaySeconds] = useState(5);
  const [enabled, setEnabled] = useState(true);
  const [enabledFrom, setEnabledFrom] = useState('');
  const [enabledTo, setEnabledTo] = useState('');
  const [drafts, setDrafts] = useState<DraftSponsor[]>([]);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const editingGroup = groups.find((g) => g.id === editingGroupId) ?? null;

  useEffect(() => {
    if (!isOpen) return;
    setGroups(initial?.groups ?? []);
    setEditingGroupId(null);
    setRenamingGroupId(null);
    setRenameValue('');
    setShowNewGroup(false);
    setNewGroupName('');
    setError(null);
    setSaving(false);
    setBusy(false);
  }, [isOpen, initial]);

  useEffect(() => {
    if (!editingGroup) return;
    setGroupName(editingGroup.name);
    setStartRow(clampStartRow(editingGroup.startRow));
    setIntervalRows(clampIntervalRows(editingGroup.intervalRows));
    setDelaySeconds(Math.round(clampDelayMs(editingGroup.delayMs ?? SPONSOR_DELAY_MS_DEFAULT) / 1000));
    setEnabled(editingGroup.enabled !== false);
    setEnabledFrom(toSponsorDateInput(editingGroup.enabledFrom));
    setEnabledTo(toSponsorDateInput(editingGroup.enabledTo));
    setDrafts(toDrafts(editingGroup.sponsors ?? [], ogpArticles));
    setError(null);
  }, [editingGroup, ogpArticles]);

  useEffect(() => {
    return () => {
      drafts.forEach((d) => {
        if (d.file && d.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(d.previewUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!isOpen) return null;

  const applySettings = (data: OgpSponsorSettings) => {
    setGroups(data.groups ?? []);
    onSaved(data);
  };

  const updateDraft = (clientKey: string, patch: Partial<DraftSponsor>) => {
    setDrafts((prev) => prev.map((d) => (d.clientKey === clientKey ? { ...d, ...patch } : d)));
  };

  /** Remove the sponsor's own picture (the OGP News picture, if any, is used instead). */
  const clearPicture = (clientKey: string) => {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.clientKey !== clientKey) return d;
        if (d.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(d.previewUrl);
        return { ...d, image: '', file: null, previewUrl: null };
      }),
    );
  };

  /**
   * Choosing an OGP News: its picture replaces the current one. Link and hover title follow too,
   * unless they were typed by hand (empty or still the previous OGP News values are replaced).
   */
  const selectOgpArticle = (clientKey: string, ogpArticleId: string) => {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.clientKey !== clientKey) return d;
        const prevArticle = findOgpArticleForSponsor(
          { ogpArticleId: d.ogpArticleId || null, linkUrl: d.linkUrl },
          ogpArticles,
        );
        const article = ogpArticles.find((a) => a.id === ogpArticleId);
        const link = d.linkUrl.trim();
        const title = d.hoverTitle.trim();
        const linkFromOgp = !link || (!!prevArticle && link === prevArticle.url.trim());
        const titleFromOgp = !title || (!!prevArticle && title === (prevArticle.title ?? '').trim());
        if (d.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(d.previewUrl);
        return {
          ...d,
          ogpArticleId,
          image: '',
          file: null,
          previewUrl: null,
          linkUrl: linkFromOgp ? article?.url ?? '' : d.linkUrl,
          hoverTitle: titleFromOgp ? article?.title ?? '' : d.hoverTitle,
        };
      }),
    );
  };

  const handleFile = (clientKey: string, file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file (JPEG, PNG, GIF, or WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image size must be 5MB or less.');
      return;
    }
    setError(null);
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.clientKey !== clientKey) return d;
        if (d.file && d.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(d.previewUrl);
        return { ...d, file, previewUrl: URL.createObjectURL(file) };
      }),
    );
  };

  const handleCreateGroup = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/ogp-sponsors', {
        method: 'POST',
        headers: adminAuthHeaders(),
        body: JSON.stringify({ action: 'create', name: newGroupName.trim() || 'New group' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to create group');
      applySettings(data as OgpSponsorSettings);
      const createdId = typeof data?.group?.id === 'string' ? data.group.id : null;
      setShowNewGroup(false);
      setNewGroupName('');
      if (createdId) setEditingGroupId(createdId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create group');
    } finally {
      setBusy(false);
    }
  };

  const handleRenameGroup = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/ogp-sponsors', {
        method: 'POST',
        headers: adminAuthHeaders(),
        body: JSON.stringify({ action: 'rename', id, name: renameValue }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to rename');
      applySettings(data as OgpSponsorSettings);
      setRenamingGroupId(null);
      setRenameValue('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to rename group');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteGroup = async (id: string, name: string) => {
    if (!window.confirm(`Remove sponsor group “${name}”? This deletes all sponsors in the group.`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/ogp-sponsors', {
        method: 'POST',
        headers: adminAuthHeaders(),
        body: JSON.stringify({ action: 'delete', id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to remove group');
      applySettings(data as OgpSponsorSettings);
      if (editingGroupId === id) setEditingGroupId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to remove group');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveGroup = async () => {
    if (!editingGroupId) return;
    setSaving(true);
    setError(null);
    try {
      if (enabledFrom && enabledTo && enabledFrom > enabledTo) {
        throw new Error('Enabled from must be on or before Enabled to.');
      }
      const sponsors = [];
      for (const draft of drafts) {
        let image = draft.file ? await uploadSponsorImage(draft.file) : draft.image.trim();
        if (!image) {
          image = resolveSponsorImage(
            { image: '', ogpArticleId: draft.ogpArticleId || null, linkUrl: draft.linkUrl },
            ogpArticles,
          );
        }
        if (!image) {
          throw new Error(
            'Each sponsor needs a picture, or an OGP News with a picture (used when no picture is selected).',
          );
        }
        const ogp = findOgpArticleForSponsor(
          { ogpArticleId: draft.ogpArticleId || null, linkUrl: draft.linkUrl },
          ogpArticles,
        );
        sponsors.push({
          id: draft.id,
          image,
          ogpArticleId: draft.ogpArticleId || ogp?.id || undefined,
          size: draft.size,
          hoverTitle: draft.hoverTitle.trim() || ogp?.title || '',
          linkUrl: draft.linkUrl.trim() || ogp?.url || '',
          linkTarget: draft.linkTarget,
        });
      }

      const res = await fetch(`/api/admin/ogp-sponsors/groups/${encodeURIComponent(editingGroupId)}`, {
        method: 'PUT',
        headers: adminAuthHeaders(),
        body: JSON.stringify({
          name: groupName.trim() || editingGroup?.name || 'Sponsors',
          startRow: clampStartRow(startRow),
          intervalRows: clampIntervalRows(intervalRows),
          delayMs: clampDelayMs(delaySeconds * 1000),
          enabled,
          enabledFrom: enabledFrom || null,
          enabledTo: enabledTo || null,
          sponsors,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to save');
      }
      applySettings(data as OgpSponsorSettings);
      setEditingGroupId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save sponsor group');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-[70] p-4"
      {...backdropClose(onClose)}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ogp-sponsors-title"
    >
      <div
        className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative p-4 pr-12 border-b border-gray-200 space-y-1">
          <h2 id="ogp-sponsors-title" className="text-lg font-semibold text-gray-900">
            {editingGroup ? `Edit: ${editingGroup.name}` : 'Sponsored News'}
          </h2>
          {!editingGroup && (
            <p className="text-sm text-gray-500">
              Create groups of sponsors. Each group can be shown on screen with its own placement and schedule.
            </p>
          )}
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 right-3 p-1 rounded-lg text-gray-500 hover:bg-gray-100"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {!editingGroup ? (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-800">Groups of sponsors</h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewGroup(true);
                    setNewGroupName('');
                    setError(null);
                  }}
                  disabled={busy}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium rounded-lg bg-gray-800 text-white hover:bg-gray-700 disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  Add new group of sponsors
                </button>
              </div>

              {showNewGroup && (
                <div className="flex flex-wrap items-end gap-2 p-3 rounded-lg border border-gray-200 bg-gray-50">
                  <label className="flex-1 min-w-[12rem] block text-sm">
                    <span className="font-medium text-gray-700">Group name</span>
                    <input
                      type="text"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      placeholder="e.g. Summer campaign"
                      className="mt-1 w-full px-3 py-1.5 border border-gray-300 rounded-lg bg-white"
                      autoFocus
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCreateGroup()}
                    disabled={busy}
                    className="px-3 py-1.5 text-sm rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewGroup(false)}
                    disabled={busy}
                    className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-800 hover:bg-white"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {groups.length === 0 && !showNewGroup && (
                <p className="text-sm text-gray-500">
                  No sponsor groups yet. Add a group, then edit it to set placement and sponsors.
                </p>
              )}

              <ul className="space-y-2">
                {groups.map((group) => (
                  <li
                    key={group.id}
                    className="flex flex-wrap items-center gap-2 p-3 rounded-lg border border-gray-200 bg-white"
                  >
                    {renamingGroupId === group.id ? (
                      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                        <input
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          className="flex-1 min-w-[10rem] px-3 py-1.5 border border-gray-300 rounded-lg text-sm"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => void handleRenameGroup(group.id)}
                          disabled={busy || !renameValue.trim()}
                          className="px-2.5 py-1.5 text-sm rounded-lg bg-gray-800 text-white hover:bg-gray-700 disabled:opacity-50"
                        >
                          Save name
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingGroupId(null);
                            setRenameValue('');
                          }}
                          className="px-2.5 py-1.5 text-sm rounded-lg border border-gray-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-gray-900 truncate">{group.name}</p>
                          <p className="text-xs text-gray-500">
                            {group.sponsors.length} sponsor{group.sponsors.length === 1 ? '' : 's'}
                            {' · '}
                            {group.enabled ? 'Enabled' : 'Disabled'}
                            {group.enabledFrom || group.enabledTo
                              ? ` · ${group.enabledFrom || '…'} → ${group.enabledTo || '…'}`
                              : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingGroupId(group.id)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-800 hover:bg-gray-50"
                          title="Edit group"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingGroupId(group.id);
                            setRenameValue(group.name);
                          }}
                          disabled={busy}
                          className="px-2.5 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-800 hover:bg-gray-50"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteGroup(group.id, group.name)}
                          disabled={busy}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                          aria-label={`Remove group ${group.name}`}
                          title="Remove group"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setEditingGroupId(null)}
                  className="text-sm text-blue-600 hover:underline"
                >
                  ← Back to groups
                </button>
                <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                  />
                  Display this group
                </label>
              </div>

              <label className="block text-sm">
                <span className="font-medium text-gray-700">Group name</span>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  className="mt-1 w-full px-3 py-1.5 border border-gray-300 rounded-lg bg-white"
                />
              </label>

              <div className="inline-flex flex-wrap items-center gap-1.5 text-sm text-gray-700">
                <span className="font-medium whitespace-nowrap">Enabled from</span>
                <input
                  type="date"
                  value={enabledFrom}
                  onChange={(e) => setEnabledFrom(e.target.value)}
                  className="px-2 py-1 border border-gray-300 rounded-md text-sm bg-white"
                  aria-label="Sponsors enabled from date"
                />
                <span className="whitespace-nowrap">to</span>
                <input
                  type="date"
                  value={enabledTo}
                  onChange={(e) => setEnabledTo(e.target.value)}
                  min={enabledFrom || undefined}
                  className="px-2 py-1 border border-gray-300 rounded-md text-sm bg-white"
                  aria-label="Sponsors enabled to date"
                />
              </div>

              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-gray-800">Placement</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-sm text-gray-700">
                    <span className="font-medium">A — First sponsor row</span>
                    <select
                      value={startRow}
                      onChange={(e) => setStartRow(Number(e.target.value))}
                      className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg"
                    >
                      {Array.from(
                        { length: SPONSOR_START_ROW_MAX - SPONSOR_START_ROW_MIN + 1 },
                        (_, i) => {
                          const n = SPONSOR_START_ROW_MIN + i;
                          return (
                            <option key={n} value={n}>
                              Row {n}
                            </option>
                          );
                        },
                      )}
                    </select>
                    <span className="mt-1 block text-xs text-gray-500">
                      If that row does not exist on a page, the sponsor is shown on the last available row.
                    </span>
                  </label>
                  <label className="block text-sm text-gray-700">
                    <span className="font-medium">B — Repeat every N rows</span>
                    <input
                      type="number"
                      min={SPONSOR_INTERVAL_MIN}
                      max={SPONSOR_INTERVAL_MAX}
                      value={intervalRows}
                      onChange={(e) => setIntervalRows(Number(e.target.value))}
                      className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg"
                    />
                    <span className="mt-1 block text-xs text-gray-500">
                      Min {SPONSOR_INTERVAL_MIN}, max {SPONSOR_INTERVAL_MAX}. Counts across pages.
                    </span>
                  </label>
                </div>
                <label className="block text-sm text-gray-700 max-w-xs">
                  <span className="font-medium">Delay between sponsor pictures (seconds)</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={delaySeconds}
                    onChange={(e) => setDelaySeconds(Number(e.target.value))}
                    disabled={drafts.length < 2}
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg disabled:bg-gray-100 disabled:text-gray-500"
                  />
                  <span className="mt-1 block text-xs text-gray-500">
                    Used when more than one sponsor is added; pictures rotate in the sponsor slot.
                  </span>
                </label>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-gray-800">Sponsors in this group</h3>
                  <button
                    type="button"
                    onClick={() => setDrafts((prev) => [...prev, emptyDraft()])}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium rounded-lg bg-gray-800 text-white hover:bg-gray-700"
                  >
                    <Plus className="w-4 h-4" />
                    Add sponsor
                  </button>
                </div>

                {drafts.length === 0 && (
                  <p className="text-sm text-gray-500">
                    No sponsors yet. Add a picture (or use an OGP News picture), size, hover title, and click link.
                  </p>
                )}

                <ul className="space-y-4">
                  {drafts.map((draft, index) => {
                    const ogpFallback = findOgpArticleForSponsor(
                      { ogpArticleId: draft.ogpArticleId || null, linkUrl: draft.linkUrl },
                      ogpArticles,
                    );
                    const previewSrc =
                      draft.previewUrl ||
                      resolveSponsorImage(
                        {
                          image: draft.image,
                          ogpArticleId: draft.ogpArticleId || null,
                          linkUrl: draft.linkUrl,
                        },
                        ogpArticles,
                      ) ||
                      null;
                    const usingOgpPicture = !draft.file && !draft.image && !!ogpFallback?.image;
                    return (
                      <li
                        key={draft.clientKey}
                        className="border border-gray-200 rounded-lg p-3 space-y-3 bg-gray-50"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium text-gray-800">Sponsor {index + 1}</p>
                          <button
                            type="button"
                            onClick={() =>
                              setDrafts((prev) => prev.filter((d) => d.clientKey !== draft.clientKey))
                            }
                            className="p-1 rounded text-red-600 hover:bg-red-50"
                            aria-label={`Remove sponsor ${index + 1}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <label className="block text-sm">
                          <span className="font-medium text-gray-700">OGP News</span>
                          <select
                            value={draft.ogpArticleId}
                            onChange={(e) => selectOgpArticle(draft.clientKey, e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 border border-gray-300 rounded-lg bg-white"
                          >
                            <option value="">Select OGP News (optional)</option>
                            {ogpArticles.map((article) => (
                              <option key={article.id} value={article.id}>
                                {article.title || article.url}
                              </option>
                            ))}
                          </select>
                        </label>

                        <div className="flex flex-wrap gap-4">
                          <div>
                            <input
                              ref={(el) => {
                                fileInputRefs.current[draft.clientKey] = el;
                              }}
                              type="file"
                              accept="image/jpeg,image/png,image/gif,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                handleFile(draft.clientKey, e.target.files?.[0] ?? null);
                                e.target.value = '';
                              }}
                            />
                            <div className="relative w-36 h-24">
                              <button
                                type="button"
                                onClick={() => fileInputRefs.current[draft.clientKey]?.click()}
                                className="relative w-36 h-24 rounded-lg overflow-hidden border border-dashed border-gray-400 bg-white hover:bg-gray-100"
                                title="Choose a picture"
                              >
                                {previewSrc ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={previewSrc}
                                    alt=""
                                    className="absolute inset-0 w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="absolute inset-0 flex flex-col items-center justify-center text-xs text-gray-500 gap-1">
                                    <ImagePlus className="w-5 h-5" />
                                    Picture
                                  </span>
                                )}
                              </button>
                              {/* Delete the sponsor's own picture (then the OGP News picture is used, if any). */}
                              {draft.file || draft.image ? (
                                <button
                                  type="button"
                                  onClick={() => clearPicture(draft.clientKey)}
                                  className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-red-600 shadow ring-1 ring-gray-300 hover:bg-red-50"
                                  title="Delete picture"
                                  aria-label={`Delete picture of sponsor ${index + 1}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              ) : null}
                            </div>
                            <p className="mt-1 text-[11px] text-gray-500 w-36 leading-snug">
                              {usingOgpPicture
                                ? 'Using OGP News picture'
                                : 'Optional. If empty, the OGP News picture is used.'}
                            </p>
                          </div>
                          <div className="flex-1 min-w-[12rem] space-y-2">
                            <fieldset className="text-sm">
                              <legend className="font-medium text-gray-700 mb-1">Size of the picture</legend>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                {(['single', 'double', 'triple', 'quadruple'] as OgpSponsorSize[]).map(
                                  (size) => (
                                    <label
                                      key={size}
                                      className="inline-flex items-center gap-1.5 cursor-pointer capitalize"
                                    >
                                      <input
                                        type="radio"
                                        name={`size-${draft.clientKey}`}
                                        checked={draft.size === size}
                                        onChange={() => updateDraft(draft.clientKey, { size })}
                                      />
                                      {size} size
                                    </label>
                                  ),
                                )}
                              </div>
                            </fieldset>
                            <label className="block text-sm">
                              <span className="font-medium text-gray-700">Title on hover</span>
                              <input
                                type="text"
                                value={draft.hoverTitle}
                                onChange={(e) =>
                                  updateDraft(draft.clientKey, { hoverTitle: e.target.value })
                                }
                                className="mt-1 w-full px-3 py-1.5 border border-gray-300 rounded-lg bg-white"
                                placeholder="Shown when the mouse is on the picture"
                              />
                            </label>
                          </div>
                        </div>

                        <label className="block text-sm">
                          <span className="font-medium text-gray-700">Link</span>
                          <input
                            type="url"
                            value={draft.linkUrl}
                            onChange={(e) => {
                              const linkUrl = e.target.value;
                              const matched = findOgpArticleForSponsor(
                                { ogpArticleId: draft.ogpArticleId || null, linkUrl },
                                ogpArticles,
                              );
                              updateDraft(draft.clientKey, {
                                linkUrl,
                                ogpArticleId: draft.ogpArticleId || matched?.id || '',
                              });
                            }}
                            className="mt-1 w-full px-3 py-1.5 border border-gray-300 rounded-lg bg-white"
                            placeholder="https://"
                          />
                        </label>
                        <fieldset className="text-sm">
                          <legend className="font-medium text-gray-700 mb-1">Open link in</legend>
                          <div className="flex items-center gap-4">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="radio"
                                name={`target-${draft.clientKey}`}
                                checked={draft.linkTarget === 'tab'}
                                onChange={() => updateDraft(draft.clientKey, { linkTarget: 'tab' })}
                              />
                              New tab
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="radio"
                                name={`target-${draft.clientKey}`}
                                checked={draft.linkTarget === 'window'}
                                onChange={() => updateDraft(draft.clientKey, { linkTarget: 'window' })}
                              />
                              New window
                            </label>
                          </div>
                        </fieldset>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-gray-200">
          {editingGroup ? (
            <>
              <button
                type="button"
                onClick={() => setEditingGroupId(null)}
                className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-800 hover:bg-gray-50"
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveGroup()}
                disabled={saving}
                className="px-4 py-2 text-sm rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save group'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-800 hover:bg-gray-50"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
