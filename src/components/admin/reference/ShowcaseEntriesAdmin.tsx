'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, User, X, ImageIcon, Search } from 'lucide-react';
import { ALL_COUNTRIES } from '@/constants/countries.constants';
import { SHOWCASE_SPORT_OPTIONS } from '@/lib/showcase/showcaseSports';

type Curated = {
  id: string;
  kind: string;
  userId: string | null;
  displayName: string;
  userTypeHint: string;
  photoUrl: string | null;
  bannerUrl: string | null;
  country: string | null;
  sport: string | null;
  sortOrder: number;
  enabled: boolean;
  username: string | null;
  source: 'curated';
};

type PcuItem = {
  id: string;
  displayName: string;
  userId: string | null;
  userTypeHint: string;
  photoUrl: string | null;
  bannerUrl: string | null;
  country: string | null;
  sport: string | null;
  source: 'pcu';
};

type SearchUser = {
  id: string;
  username: string;
  name: string;
  userType: string;
  country: string | null;
  image: string | null;
  profileBanner: string | null;
};

function adminToken() {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem('adminToken') || localStorage.getItem('token') || '';
}

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-100';
const label = 'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500';

export default function ShowcaseEntriesAdmin({
  mode,
}: {
  mode: 'banner' | 'reference';
}) {
  const [curated, setCurated] = useState<Curated[]>([]);
  const [pcu, setPcu] = useState<PcuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [manual, setManual] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchHits, setSearchHits] = useState<SearchUser[]>([]);
  const [selectedUser, setSelectedUser] = useState<SearchUser | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [userTypeHint, setUserTypeHint] = useState('athlete');
  const [showInBanner, setShowInBanner] = useState(mode === 'banner');
  const [showInReferenceList, setShowInReferenceList] = useState(mode === 'reference');
  const [photoUrl, setPhotoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [country, setCountry] = useState('');
  const [sport, setSport] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);

  const title = mode === 'banner' ? 'Best users toolbar' : 'List of reference users';
  const subtitle =
    mode === 'banner'
      ? 'Users shown in the homepage “See who’s using Movesbook” strip.'
      : 'Users shown on the public Reference list page.';

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/showcase/entries?kind=${mode}`, {
        headers: { Authorization: `Bearer ${adminToken()}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load');
      setCurated(data.curated || []);
      setPcu(data.pcu || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!searchQ.trim() || searchQ.trim().length < 2 || manual) {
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
  }, [searchQ, manual]);

  const photoPreview = useMemo(
    () => photoUrl || selectedUser?.image || null,
    [photoUrl, selectedUser],
  );
  const bannerPreview = useMemo(
    () => bannerUrl || selectedUser?.profileBanner || null,
    [bannerUrl, selectedUser],
  );

  function resetForm() {
    setShowForm(false);
    setEditId(null);
    setSelectedUser(null);
    setDisplayName('');
    setSearchQ('');
    setPhotoUrl('');
    setBannerUrl('');
    setCountry('');
    setSport('');
    setEnabled(true);
    setManual(false);
    setShowInBanner(mode === 'banner');
    setShowInReferenceList(mode === 'reference');
    setUserTypeHint('athlete');
  }

  function openEdit(row: Curated) {
    setError('');
    setEditId(row.id);
    setManual(!row.userId);
    setSelectedUser(
      row.userId
        ? {
            id: row.userId,
            username: row.username || '',
            name: row.displayName,
            userType: row.userTypeHint,
            country: row.country,
            image: row.photoUrl,
            profileBanner: row.bannerUrl,
          }
        : null,
    );
    setDisplayName(row.displayName);
    setSearchQ(row.username || '');
    setUserTypeHint(row.userTypeHint || 'athlete');
    setShowInBanner(row.kind === 'banner' || row.kind === 'both');
    setShowInReferenceList(row.kind === 'reference' || row.kind === 'both');
    setPhotoUrl(row.photoUrl || '');
    setBannerUrl(row.bannerUrl || '');
    setCountry(row.country || '');
    setSport(row.sport || '');
    setEnabled(row.enabled !== false);
    setShowForm(true);
  }

  async function saveEntry() {
    const name = displayName.trim() || selectedUser?.name || selectedUser?.username || '';
    if (!name) {
      setError('Enter a display name or pick a user');
      return;
    }
    if (!showInBanner && !showInReferenceList) {
      setError('Enable homepage banner and/or reference list display');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        displayName: name,
        userId: manual ? null : selectedUser?.id || null,
        userTypeHint,
        showInBanner,
        showInReferenceList,
        photoUrl: photoUrl || null,
        bannerUrl: bannerUrl || null,
        country: country || selectedUser?.country || null,
        sport: sport || null,
        enabled,
      };
      const res = await fetch(
        editId ? `/api/admin/showcase/entries/${editId}` : '/api/admin/showcase/entries',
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
      resetForm();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/showcase/entries/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken()}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Delete failed');
      }
      setDeleteTarget(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  }

  function MediaThumb({
    src,
    wide,
  }: {
    src: string | null;
    wide?: boolean;
  }) {
    return (
      <div
        className={`overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${
          wide ? 'h-14 w-28' : 'h-12 w-12'
        }`}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-400">
            <ImageIcon className="h-4 w-4" />
          </div>
        )}
      </div>
    );
  }

  function RowCard({
    name,
    meta,
    src,
    wide,
    action,
  }: {
    name: string;
    meta: string;
    src: string | null;
    wide?: boolean;
    action?: React.ReactNode;
  }) {
    return (
      <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3 last:border-b-0 hover:bg-slate-50/80">
        <MediaThumb src={src} wide={wide} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-slate-900">{name}</div>
          <div className="truncate text-xs text-slate-500">{meta}</div>
        </div>
        {action}
      </div>
    );
  }

  return (
    <div className="min-h-full bg-slate-50 p-4 md:p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">{subtitle}</p>
            <p className="mt-1 text-xs text-slate-500">
              Sources: PCU VIP settings and curated entries added here (linked user or scratch name).
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Add user
          </button>
        </div>

        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
            Loading…
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-800">Curated entries</h2>
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {curated.length}
                </span>
              </div>
              {curated.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-slate-500">No curated entries yet.</p>
              ) : (
                curated.map((row) => (
                  <RowCard
                    key={row.id}
                    name={row.displayName}
                    meta={`${row.enabled ? 'on' : 'off'} · ${row.userTypeHint} · ${row.kind} · ${row.username || 'manual'} · ${row.country || '—'}`}
                    src={mode === 'banner' ? row.photoUrl : row.bannerUrl}
                    wide={mode === 'reference'}
                    action={
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ id: row.id, name: row.displayName })}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    }
                  />
                ))
              )}
            </section>

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-800">From PCU</h2>
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {pcu.length}
                </span>
              </div>
              <div className="max-h-[28rem] overflow-y-auto">
                {pcu.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-slate-500">
                    No PCU-enabled users.
                  </p>
                ) : (
                  pcu.map((row) => (
                    <RowCard
                      key={row.id}
                      name={row.displayName}
                      meta={`${row.userTypeHint} · PCU · ${row.country || '—'}`}
                      src={mode === 'banner' ? row.photoUrl : row.bannerUrl}
                      wide={mode === 'reference'}
                    />
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </div>

      {deleteTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-lg font-semibold text-slate-900">Delete entry</h2>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 px-5 py-4">
              <p className="text-sm text-slate-700">
                Remove{' '}
                <span className="font-semibold text-slate-900">{deleteTarget.name}</span> from
                curated entries?
              </p>
              <p className="text-xs text-slate-500">This cannot be undone.</p>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showForm ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-3 sm:p-6 backdrop-blur-[2px]">
          <div className="flex max-h-[min(92vh,44rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:max-w-xl">
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
              <div className="min-w-0 pr-2">
                <h2 className="text-lg font-semibold tracking-tight text-slate-900">
                  {editId ? 'Edit user / display settings' : 'Add user / display settings'}
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  Link a registered user or create a scratch name.
                </p>
              </div>
              <button
                type="button"
                onClick={resetForm}
                className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5"
              style={{ scrollbarGutter: 'stable' }}
            >
              <div className="space-y-4">
                <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-5 text-slate-700">
                  <input
                    type="checkbox"
                    checked={manual}
                    onChange={(e) => {
                      setManual(e.target.checked);
                      setSelectedUser(null);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
                  />
                  <span>Enter manually without looking for registered users</span>
                </label>

                {!manual ? (
                  <div>
                    <label className={label}>Find user</label>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        value={searchQ}
                        onChange={(e) => setSearchQ(e.target.value)}
                        placeholder="Type username or full name"
                        className={`${field} pl-9`}
                      />
                    </div>
                    {searchHits.length > 0 ? (
                      <ul className="mt-1.5 max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm">
                        {searchHits.map((u) => (
                          <li key={u.id}>
                            <button
                              type="button"
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50"
                              onClick={() => {
                                setSelectedUser(u);
                                setDisplayName(u.name || u.username);
                                setSearchQ(u.username);
                                setSearchHits([]);
                                const hint = String(u.userType || '')
                                  .toLowerCase()
                                  .includes('club')
                                  ? 'club'
                                  : String(u.userType || '')
                                        .toLowerCase()
                                        .includes('team')
                                    ? 'team'
                                    : String(u.userType || '')
                                          .toLowerCase()
                                          .includes('coach')
                                      ? 'coach'
                                      : 'athlete';
                                setUserTypeHint(hint);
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
                ) : null}

                <div>
                  <label className={label}>Display name</label>
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Display name"
                    className={field}
                  />
                </div>

                <div>
                  <label className={label}>User type</label>
                  <select
                    value={userTypeHint}
                    onChange={(e) => setUserTypeHint(e.target.value)}
                    className={field}
                  >
                    <option value="athlete">Athlete</option>
                    <option value="coach">Coach</option>
                    <option value="team">Team</option>
                    <option value="club">Club</option>
                    <option value="vip">VIP</option>
                    <option value="popular">Popular</option>
                    <option value="testimonial">Testimonial</option>
                    <option value="user">User</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <div className={label}>Display settings</div>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={showInReferenceList}
                      onChange={(e) => setShowInReferenceList(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
                    />
                    <span className="min-w-0">
                      <span className="font-medium text-slate-900">Reference list of users</span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        Shows personal banner on /references
                      </span>
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={showInBanner}
                      onChange={(e) => setShowInBanner(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
                    />
                    <span className="min-w-0">
                      <span className="font-medium text-slate-900">Homepage user banner</span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        Shows photo / logo on the main page strip
                      </span>
                    </span>
                  </label>
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
                  />
                  <span className="min-w-0">
                    <span className="font-medium text-slate-900">Enabled</span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      When off, this curated row is hidden publicly and PCU can show again for the same user.
                    </span>
                  </span>
                </label>

                {showInBanner ? (
                  <div>
                    <label className={label}>Photo / logo (homepage banner)</label>
                    <div className="flex items-start gap-3">
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                        {photoPreview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={photoPreview} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <ImageIcon className="h-5 w-5 text-slate-300" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <input
                          value={photoUrl}
                          onChange={(e) => setPhotoUrl(e.target.value)}
                          placeholder="Optional override URL"
                          className={field}
                        />
                        <p className="mt-1.5 text-xs text-slate-500">
                          Leave empty to use the linked user&apos;s profile photo.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : null}

                {showInReferenceList ? (
                  <div>
                    <label className={label}>Personal banner (references)</label>
                    <div className="flex items-start gap-3">
                      <div className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                        {bannerPreview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={bannerPreview} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <ImageIcon className="h-5 w-5 text-slate-300" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <input
                          value={bannerUrl}
                          onChange={(e) => setBannerUrl(e.target.value)}
                          placeholder="Optional override URL"
                          className={field}
                        />
                        <p className="mt-1.5 text-xs text-slate-500">
                          Leave empty to use the linked user&apos;s profile banner.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="min-w-0">
                      <label className={label}>Country</label>
                      <select
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        className={field}
                      >
                        <option value="">Select country</option>
                        {(country && !ALL_COUNTRIES.includes(country)
                          ? [country, ...ALL_COUNTRIES]
                          : ALL_COUNTRIES
                        ).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="min-w-0">
                      <label className={label}>Sport</label>
                      <select
                        value={sport}
                        onChange={(e) => setSport(e.target.value)}
                        className={field}
                      >
                        <option value="">Select sport</option>
                        {(sport && !SHOWCASE_SPORT_OPTIONS.includes(sport)
                          ? [sport, ...SHOWCASE_SPORT_OPTIONS]
                          : SHOWCASE_SPORT_OPTIONS
                        ).map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 bg-slate-50/80 px-6 py-4">
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveEntry()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? 'Saving…' : editId ? 'Update' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
