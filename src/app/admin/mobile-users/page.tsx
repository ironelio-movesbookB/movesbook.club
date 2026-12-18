'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Smartphone } from 'lucide-react';
import { getAdminBearerToken } from '@/lib/admin/clientAdminAuth';
import { appSettingsFetch } from '@/lib/app-settings/client';

/**
 * Super Admin → Movesbook Apps → Mobile users.
 * Website accounts that were registered from the FitAI Coach mobile app
 * (registrationMode "mobile"). They log in on both the app and the desktop site.
 */

type MobileUser = {
  id: string;
  name: string;
  username: string;
  email: string;
  userType: string;
  country: string;
  sports: string[];
  firstName: string | null;
  surname: string | null;
  gender: string | null;
  createdAt: string;
};

type ListResponse = {
  total: number;
  page: number;
  pageSize: number;
  users: MobileUser[];
  countsByType: Record<string, number>;
  legacyPending: number;
};

type MigrationReport = {
  migrated: number;
  failed: { username: string; email: string; reason: string }[];
  remaining: number;
};

const TYPE_TABS = [
  { id: '', label: 'All' },
  { id: 'athlete', label: 'Single users' },
  { id: 'coaches', label: 'Coaches' },
  { id: 'teams', label: 'Teams' },
  { id: 'clubs', label: 'Clubs' },
  { id: 'groups', label: 'Groups' },
] as const;

const TYPE_LABEL: Record<string, string> = {
  athlete: 'Single user',
  coaches: 'Coach',
  teams: 'Team',
  clubs: 'Club',
  groups: 'Group',
};

const PAGE_SIZE = 25;

function formatDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export default function AdminMobileUsersPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [type, setType] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!getAdminBearerToken()) {
      router.push('/admin/login');
      return;
    }
    setReady(true);
  }, [router]);

  // Debounce the search box.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) params.set('q', q);
      if (type) params.set('type', type);
      const res = await appSettingsFetch(`/api/admin/app-mobile-users?${params}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to load mobile users');
      setData(json as ListResponse);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load mobile users');
    } finally {
      setLoading(false);
    }
  }, [page, q, type]);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  const [migrating, setMigrating] = useState(false);
  const [migration, setMigration] = useState<MigrationReport | null>(null);

  const migrateLegacy = async () => {
    if (
      !window.confirm(
        'Move all older mobile-only accounts into website accounts? Passwords, sports and registration dates are kept.',
      )
    ) {
      return;
    }
    setMigrating(true);
    setError('');
    try {
      const res = await appSettingsFetch('/api/admin/app-mobile-users/migrate', { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Migration failed');
      setMigration(json as MigrationReport);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Migration failed');
    } finally {
      setMigrating(false);
    }
  };

  if (!ready) return null;

  const counts = data?.countsByType || {};
  const allCount = Object.values(counts).reduce((a, b) => a + b, 0);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange-100 text-orange-600">
          <Smartphone className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Mobile users</h1>
          <p className="text-sm text-gray-500">
            Accounts registered from the FitAI Coach mobile app. They are normal website accounts:
            they log in on the app and on the desktop site, and also appear in Registered users
            (Mode: mobile).
          </p>
        </div>
      </div>

      {data && data.legacyPending > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="flex-1">
            {data.legacyPending} older mobile-only account{data.legacyPending === 1 ? '' : 's'} not
            yet moved into website accounts. They are moved automatically when the user logs in
            from the app, or all at once here.
          </span>
          <button
            type="button"
            onClick={migrateLegacy}
            disabled={migrating}
            className="rounded-md bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700 disabled:opacity-50"
          >
            {migrating ? 'Moving…' : 'Move now'}
          </button>
        </div>
      ) : null}

      {migration ? (
        <div className="mb-4 rounded-md border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          Moved {migration.migrated} account{migration.migrated === 1 ? '' : 's'}.
          {migration.failed.length ? (
            <ul className="mt-2 list-disc pl-5 text-red-700">
              {migration.failed.map((f) => (
                <li key={f.username}>
                  {f.username} ({f.email}): {f.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {TYPE_TABS.map((tab) => {
          const active = type === tab.id;
          const n = tab.id ? counts[tab.id] ?? 0 : allCount;
          return (
            <button
              key={tab.id || 'all'}
              type="button"
              onClick={() => {
                setType(tab.id);
                setPage(1);
              }}
              className={`rounded-md border px-3 py-1.5 text-sm transition ${
                active
                  ? 'border-orange-500 bg-orange-500 text-white'
                  : 'border-gray-300 bg-white text-gray-700 hover:border-orange-400'
              }`}
            >
              {tab.label} <span className={active ? 'text-orange-100' : 'text-gray-400'}>({n})</span>
            </button>
          );
        })}
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, username or email"
            className="w-full rounded-md border border-gray-300 bg-white py-2 pl-8 pr-3 text-sm text-gray-900 focus:border-orange-500 focus:outline-none"
          />
        </div>
      </div>

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-gray-100 text-xs uppercase tracking-wide text-gray-600">
            <tr>
              <th className="px-4 py-3">Username</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Country</th>
              <th className="px-4 py-3">Sports</th>
              <th className="px-4 py-3">Registered</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading && !data ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                  Loading…
                </td>
              </tr>
            ) : data && data.users.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                  {q || type ? 'No mobile users match this filter.' : 'No mobile users yet.'}
                </td>
              </tr>
            ) : (
              data?.users.map((u) => (
                <tr key={u.id} className="hover:bg-orange-50/40">
                  <td className="px-4 py-2.5 font-medium text-gray-900">{u.username}</td>
                  <td className="px-4 py-2.5 text-gray-700">
                    {u.name}
                    {u.gender ? <span className="ml-1 text-xs text-gray-400">({u.gender})</span> : null}
                  </td>
                  <td className="px-4 py-2.5 text-gray-700">{u.email}</td>
                  <td className="px-4 py-2.5">
                    <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-700">
                      {TYPE_LABEL[u.userType] || u.userType}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-gray-700">{u.country}</td>
                  <td className="px-4 py-2.5 text-gray-700">{u.sports.join(', ')}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-gray-500">{formatDate(u.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {data && data.total > 0 ? (
        <div className="mt-3 flex items-center justify-between text-sm text-gray-600">
          <span>
            {(data.page - 1) * data.pageSize + 1}–{Math.min(data.page * data.pageSize, data.total)} of{' '}
            {data.total}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="px-1 py-1.5">
              Page {data.page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
