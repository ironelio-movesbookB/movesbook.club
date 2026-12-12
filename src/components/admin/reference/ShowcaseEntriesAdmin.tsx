'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, User, X, ImageIcon, Search, Upload } from 'lucide-react';
import { ALL_COUNTRIES } from '@/constants/countries.constants';
import {
  SHOWCASE_SPORT_OPTIONS,
  showcaseSportLabel,
} from '@/lib/showcase/showcaseSports';

type Curated = {
  id: string;
  kind: string;
  userId: string | null;
  displayName: string;
  userTypeHint: string;
  photoUrl: string | null;
  bannerUrl: string | null;
  country: string | null;
  locality: string | null;
  linkUrl: string | null;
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
  entityLogo?: string | null;
  entityBanner?: string | null;
  entityName?: string | null;
  entityKind?: 'club' | 'team' | null;
  preferEntityMedia?: boolean;
};

const USER_TYPE_OPTIONS: { key: string; label: string }[] = [
  { key: 'athlete', label: 'Athlete' },
  { key: 'coach', label: 'Coach' },
  { key: 'team', label: 'Team' },
  { key: 'club', label: 'Club' },
  { key: 'vip', label: 'VIP' },
  { key: 'popular', label: 'Popular' },
  { key: 'testimonial', label: 'Testimonial' },
  { key: 'user', label: 'User' },
];

function adminToken() {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem('adminToken') || localStorage.getItem('token') || '';
}

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-100';
const label = 'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500';

function hintFromUserType(userType: string): string {
  const t = String(userType || '').toLowerCase();
  if (t.includes('club')) return 'club';
  if (t.includes('team')) return 'team';
  if (t.includes('coach')) return 'coach';
  return 'athlete';
}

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
  const [userTypes, setUserTypes] = useState<Record<string, boolean>>({ athlete: true });
  const [showInBanner, setShowInBanner] = useState(mode === 'banner');
  const [showInReferenceList, setShowInReferenceList] = useState(mode === 'reference');
  const [photoUrl, setPhotoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [country, setCountry] = useState('');
  const [locality, setLocality] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [websiteEnabled, setWebsiteEnabled] = useState(true);
  const [usernameEnabled, setUsernameEnabled] = useState(true);
  const [sport, setSport] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<'photo' | 'banner' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [showProfilesSection, setShowProfilesSection] = useState(true);
  const [showTestimonialsSection, setShowTestimonialsSection] = useState(true);
  const [sectionsSaving, setSectionsSaving] = useState(false);

  const title = mode === 'banner' ? 'Best users toolbar' : 'List of reference users';
  const subtitle =
    mode === 'banner'
      ? 'Enable users for the homepage USER BANNER (“See who’s using Movesbook”). Add a registered user here and set display settings (banner / reference / type).'
      : 'Users shown on the public Reference list page. You can also add a registered user from Next.js and choose display settings.';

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
    if (mode !== 'banner') return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/admin/showcase/homepage-sections', {
          headers: { Authorization: `Bearer ${adminToken()}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!cancelled && data.sections) {
          setShowProfilesSection(data.sections.showProfiles !== false);
          setShowTestimonialsSection(data.sections.showTestimonials !== false);
        }
      } catch {
        /* defaults */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode]);

  async function saveHomepageSections(next: {
    showProfiles: boolean;
    showTestimonials: boolean;
  }) {
    setSectionsSaving(true);
    setError('');
    try {
      const res = await fetch('/api/admin/showcase/homepage-sections', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${adminToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(next),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save homepage sections');
      setShowProfilesSection(data.sections?.showProfiles !== false);
      setShowTestimonialsSection(data.sections?.showTestimonials !== false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save homepage sections');
    } finally {
      setSectionsSaving(false);
    }
  }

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

  const allTypesChecked = USER_TYPE_OPTIONS.every((o) => userTypes[o.key]);

  function setTypesFromHint(hint: string) {
    const parts = hint
      .split(',')
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);
    const next: Record<string, boolean> = {};
    for (const o of USER_TYPE_OPTIONS) next[o.key] = parts.includes(o.key);
    if (!parts.length) next.athlete = true;
    setUserTypes(next);
  }

  function typesToHint(): string {
    const selected = USER_TYPE_OPTIONS.filter((o) => userTypes[o.key]).map((o) => o.key);
    return selected.length ? selected.join(',') : 'athlete';
  }

  function resetForm() {
    setShowForm(false);
    setEditId(null);
    setSelectedUser(null);
    setDisplayName('');
    setSearchQ('');
    setPhotoUrl('');
    setBannerUrl('');
    setCountry('');
    setLocality('');
    setLinkUrl('');
    setWebsiteEnabled(true);
    setUsernameEnabled(true);
    setSport('');
    setEnabled(true);
    setManual(false);
    setShowInBanner(mode === 'banner');
    setShowInReferenceList(mode === 'reference');
    setUserTypes({ athlete: true });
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
    setTypesFromHint(row.userTypeHint || 'athlete');
    setShowInBanner(row.kind === 'banner' || row.kind === 'both');
    setShowInReferenceList(row.kind === 'reference' || row.kind === 'both');
    setPhotoUrl(row.photoUrl || '');
    setBannerUrl(row.bannerUrl || '');
    setCountry(row.country || '');
    setLocality(row.locality || '');
    setLinkUrl(row.linkUrl || '');
    setWebsiteEnabled(Boolean(row.linkUrl));
    setUsernameEnabled(true);
    setSport(row.sport || '');
    setEnabled(row.enabled !== false);
    setShowForm(true);
  }

  function pickUser(u: SearchUser) {
    setSelectedUser(u);
    setDisplayName(u.name || u.username);
    setSearchQ(u.username);
    setSearchHits([]);
    setTypesFromHint(hintFromUserType(u.userType));
    if (u.country) setCountry(u.country);
    // USER BANNER: athlete/coach → profile photo; team/club → logo only (never personal banner).
    // REFERENCE: personal / entity mainpage banner separately.
    const isOrg =
      u.preferEntityMedia || u.entityKind === 'club' || u.entityKind === 'team';
    const photo = isOrg ? u.entityLogo || '' : u.image || '';
    const banner = isOrg
      ? u.entityBanner || u.profileBanner || ''
      : u.profileBanner || '';
    if (photo) setPhotoUrl(photo);
    if (banner) setBannerUrl(banner);
    if (u.entityKind === 'club') {
      setUserTypes((p) => ({ ...p, club: true }));
    } else if (u.entityKind === 'team') {
      setUserTypes((p) => ({ ...p, team: true }));
    }
  }

  async function uploadFile(kind: 'photo' | 'banner', file: File) {
    setUploading(kind);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', kind);
      const res = await fetch('/api/admin/showcase/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken()}` },
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      if (kind === 'photo') setPhotoUrl(String(data.path || ''));
      else setBannerUrl(String(data.path || ''));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(null);
    }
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
        displayName: usernameEnabled
          ? name
          : selectedUser?.username || name,
        userId: manual ? null : selectedUser?.id || null,
        userTypeHint: typesToHint(),
        showInBanner,
        showInReferenceList,
        photoUrl: photoUrl || null,
        bannerUrl: bannerUrl || null,
        country: country || selectedUser?.country || null,
        locality: locality.trim() || null,
        linkUrl: websiteEnabled && linkUrl.trim() ? linkUrl.trim() : null,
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

  function MediaThumb({ src, wide }: { src: string | null; wide?: boolean }) {
    return (
      <div
        className={`overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${
          wide ? 'h-14 w-28' : 'h-14 w-14'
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

  function MediaField({
    title,
    preview,
    value,
    onChange,
    kind,
    hint,
  }: {
    title: string;
    preview: string | null;
    value: string;
    onChange: (v: string) => void;
    kind: 'photo' | 'banner';
    hint: string;
  }) {
    return (
      <div>
        <label className={label}>{title}</label>
        <div className="flex items-start gap-3">
          <div
            className={`flex shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 ${
              kind === 'photo' ? 'h-28 w-28' : 'h-24 w-40'
            }`}
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="h-full w-full object-cover" />
            ) : (
              <ImageIcon className="h-6 w-6 text-slate-300" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <input
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder="Paste image URL"
              className={field}
            />
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" />
              {uploading === kind ? 'Uploading…' : 'Load from PC'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                className="hidden"
                disabled={uploading !== null}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadFile(kind, f);
                  e.target.value = '';
                }}
              />
            </label>
            <p className="text-xs text-slate-500">{hint}</p>
          </div>
        </div>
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
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700"
          >
            <Plus className="h-4 w-4" />
            Add user
          </button>
        </div>

        {error && !showForm ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {mode === 'banner' ? (
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">
              Movesbook mainpage sections
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Hide or display the Profiles banner and Customer testimonials blocks on the homepage.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 px-3.5 py-3 text-sm hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={showProfilesSection}
                  disabled={sectionsSaving}
                  onChange={(e) => {
                    const showProfiles = e.target.checked;
                    setShowProfilesSection(showProfiles);
                    void saveHomepageSections({
                      showProfiles,
                      showTestimonials: showTestimonialsSection,
                    });
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
                />
                <span>
                  <span className="font-medium text-slate-900">Profiles (USER BANNER)</span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    “See who&apos;s using Movesbook” strip
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 px-3.5 py-3 text-sm hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={showTestimonialsSection}
                  disabled={sectionsSaving}
                  onChange={(e) => {
                    const showTestimonials = e.target.checked;
                    setShowTestimonialsSection(showTestimonials);
                    void saveHomepageSections({
                      showProfiles: showProfilesSection,
                      showTestimonials,
                    });
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
                />
                <span>
                  <span className="font-medium text-slate-900">Customer testimonials</span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    Testimonials carousel on the mainpage
                  </span>
                </span>
              </label>
            </div>
            {sectionsSaving ? (
              <p className="mt-2 text-xs text-slate-500">Saving…</p>
            ) : null}
          </section>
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
                    meta={`${row.enabled ? 'on' : 'off'} · ${row.userTypeHint} · ${row.kind} · ${row.username || 'manual'} · ${row.country || '—'}${row.locality ? ` / ${row.locality}` : ''}`}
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
                    No PCU-enabled users. Enable “display in banner / reference list” in the user&apos;s
                    PCU VIP Settings and Save.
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
                Remove <span className="font-semibold text-slate-900">{deleteTarget.name}</span> from
                curated entries?
              </p>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white"
              >
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showForm ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-3 sm:p-6 backdrop-blur-[2px]">
          <div className="flex max-h-[min(92vh,48rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:max-w-xl">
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
                className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100"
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
                {error ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    {error}
                  </div>
                ) : null}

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
                              onClick={() => pickUser(u)}
                            >
                              <User className="h-4 w-4 shrink-0 text-slate-400" />
                              <span className="min-w-0 truncate font-medium text-slate-800">
                                {u.name}
                              </span>
                              <span className="shrink-0 text-slate-400">@{u.username}</span>
                              {u.entityKind ? (
                                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600">
                                  {u.entityKind}
                                  {u.entityLogo || u.entityBanner ? ' · media' : ''}
                                </span>
                              ) : null}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}

                <div>
                  <label className={label}>User name</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={usernameEnabled}
                      onChange={(e) => setUsernameEnabled(e.target.checked)}
                      className="h-4 w-4 shrink-0 rounded border-slate-300"
                      title="Enable display name"
                    />
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="User name / display name"
                      disabled={!usernameEnabled}
                      className={`${field} ${!usernameEnabled ? 'bg-slate-100 text-slate-400' : ''}`}
                    />
                  </div>
                </div>

                <div>
                  <div className={label}>User type (multicheck)</div>
                  <div className="rounded-xl border border-slate-200 p-3">
                    <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={allTypesChecked}
                        onChange={(e) => {
                          const on = e.target.checked;
                          const next: Record<string, boolean> = {};
                          for (const o of USER_TYPE_OPTIONS) next[o.key] = on;
                          setUserTypes(next);
                        }}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      Check ALL
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {USER_TYPE_OPTIONS.map((o) => (
                        <label key={o.key} className="flex items-center gap-2 text-sm text-slate-700">
                          <input
                            type="checkbox"
                            checked={!!userTypes[o.key]}
                            onChange={(e) =>
                              setUserTypes((p) => ({ ...p, [o.key]: e.target.checked }))
                            }
                            className="h-4 w-4 rounded border-slate-300"
                          />
                          {o.label}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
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

                <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3">
                  <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Where to display the user
                  </legend>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={showInReferenceList}
                      onChange={(e) => setShowInReferenceList(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
                    />
                    <span className="min-w-0">
                      <span className="font-medium text-slate-900">
                        Enable to display in the reference list of users
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        Shows personal banner on /references. Uncheck to remove from that list.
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
                      <span className="font-medium text-slate-900">
                        Enable to display in the banner at the mainpage
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        USER BANNER strip: athlete/coach photo, team/club logo (not personal banner).
                      </span>
                    </span>
                  </label>
                </fieldset>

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
                      When off, this curated row is hidden publicly and PCU can show again for the
                      same user.
                    </span>
                  </span>
                </label>

                {showInBanner ? (
                  <MediaField
                    title="USER BANNER media (photo or logo)"
                    preview={photoPreview}
                    value={photoUrl}
                    onChange={setPhotoUrl}
                    kind="photo"
                    hint="Athletes/coaches: profile photo. Teams/clubs: logo only (not personal banner). Auto-filled from account or my-club/edit logo."
                  />
                ) : null}

                {showInReferenceList ? (
                  <MediaField
                    title="PERSONAL BANNER (reference list)"
                    preview={bannerPreview}
                    value={bannerUrl}
                    onChange={setBannerUrl}
                    kind="banner"
                    hint="Wide personal banner shown on /references only — never used as the square USER BANNER tile."
                  />
                ) : null}

                <div>
                  <label className={label}>Website address</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={websiteEnabled}
                      onChange={(e) => setWebsiteEnabled(e.target.checked)}
                      className="h-4 w-4 shrink-0 rounded border-slate-300"
                      title="Enable website link"
                    />
                    <input
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://… (opens in a new window when clicked)"
                      disabled={!websiteEnabled}
                      className={`${field} ${!websiteEnabled ? 'bg-slate-100 text-slate-400' : ''}`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label className={label}>Locality</label>
                    <input
                      value={locality}
                      onChange={(e) => setLocality(e.target.value)}
                      placeholder="City / locality"
                      className={field}
                    />
                  </div>
                  <div className="min-w-0">
                    <label className={label}>Sport</label>
                    <select
                      value={sport}
                      onChange={(e) => setSport(e.target.value)}
                      className={`${field} text-base`}
                    >
                      <option value="">Select sport</option>
                      {(sport && !SHOWCASE_SPORT_OPTIONS.includes(sport)
                        ? [sport, ...SHOWCASE_SPORT_OPTIONS]
                        : SHOWCASE_SPORT_OPTIONS
                      ).map((s) => (
                        <option key={s} value={s} className="text-base">
                          {showcaseSportLabel(s)}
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
                className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || uploading !== null}
                onClick={() => void saveEntry()}
                className="rounded-lg bg-red-600 px-6 py-3 text-base font-semibold text-white hover:bg-red-700 disabled:opacity-60"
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
