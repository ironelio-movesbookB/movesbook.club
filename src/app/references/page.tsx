'use client';

import { useCallback, useEffect, useState } from 'react';
import ModernNavbar from '@/components/ModernNavbar';
import ModernFooter from '@/components/ModernFooter';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { viewerTypeKey } from '@/lib/showcase/showcaseSports';

type RefItem = {
  id: string;
  displayName: string;
  userTypeHint: string;
  country: string | null;
  bannerUrl: string | null;
};

const TABS: { key: string; label: string }[] = [
  { key: 'athletes', label: 'Athletes / single users' },
  { key: 'coaches', label: 'Coaches' },
  { key: 'teams', label: 'Teams' },
  { key: 'clubs', label: 'Gyms and sport clubs' },
];

export default function ReferencesPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('athletes');
  const [country, setCountry] = useState('all');
  const [sort, setSort] = useState('ordering');
  const [q, setQ] = useState('');
  const [draftQ, setDraftQ] = useState('');
  const [items, setItems] = useState<RefItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ tab, sort });
      if (country !== 'all') params.set('country', country);
      if (q.trim()) params.set('q', q.trim());
      const viewer = viewerTypeKey(user?.userType);
      if (viewer) params.set('viewerType', viewer);
      const res = await fetch(`/api/public/showcase/references?${params}`);
      const data = await res.json().catch(() => ({ items: [] }));
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [tab, country, sort, q, user?.userType]);

  useEffect(() => {
    void load();
  }, [load]);

  const countries = Array.from(
    new Set(items.map((i) => i.country).filter(Boolean) as string[]),
  ).sort();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <ModernNavbar />

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              <Link href="/" className="hover:text-slate-800">
                Movesbook
              </Link>
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Reference list of users
            </h1>
          </div>
          <form
            className="relative"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(draftQ);
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={draftQ}
              onChange={(e) => setDraftQ(e.target.value)}
              placeholder="Full name or username"
              className="w-64 rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
            />
          </form>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <label className="text-sm text-slate-600">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Country
            </span>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-slate-100"
            >
              <option value="all">All</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Sorting
            </span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-slate-100"
            >
              <option value="ordering">Ordering</option>
              <option value="name">Name</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Apply
          </button>
        </div>

        <div className="mb-0 flex flex-wrap gap-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`rounded-t-lg px-4 py-2.5 text-sm font-medium transition ${
                tab === t.key
                  ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200'
                  : 'bg-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <section className="rounded-b-2xl rounded-tr-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold text-slate-800">
            {TABS.find((t) => t.key === tab)?.label}
          </h2>

          {loading ? (
            <p className="text-sm text-slate-500">Loading…</p>
          ) : items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-12 text-center text-sm text-slate-500">
              No reference users found.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <div key={item.id} className="text-center">
                  <div className="aspect-[16/7] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm">
                    {item.bannerUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.bannerUrl}
                        alt={item.displayName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs font-medium uppercase tracking-wide text-slate-400">
                        No image available
                      </div>
                    )}
                  </div>
                  <div className="mt-2.5 text-base font-semibold text-slate-900">
                    {item.displayName}
                  </div>
                  <div className="text-sm text-slate-500">{item.country || '—'}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <ModernFooter />
    </div>
  );
}
