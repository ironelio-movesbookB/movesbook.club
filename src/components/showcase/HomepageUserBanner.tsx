'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { SHOWCASE_SPORT_OPTIONS, viewerTypeKey } from '@/lib/showcase/showcaseSports';

type BannerItem = {
  id: string;
  displayName: string;
  userTypeHint: string;
  category: string;
  photoUrl: string | null;
  country: string | null;
};

const CATEGORIES: { key: string; label: string }[] = [
  { key: 'vip', label: 'VIP users' },
  { key: 'athletes', label: 'Athletes' },
  { key: 'coaches', label: 'Coaches' },
  { key: 'teams', label: 'Teams' },
  { key: 'testimonials', label: 'Testimonials' },
  { key: 'populars', label: 'Populars' },
  { key: 'users', label: 'Users' },
  { key: 'last_logged', label: 'Last logged' },
  { key: 'clubs', label: 'Our Clubs' },
];

export default function HomepageUserBanner() {
  const { user } = useAuth();
  const [category, setCategory] = useState('vip');
  const [sport, setSport] = useState('all');
  const [collapsed, setCollapsed] = useState(false);
  const [items, setItems] = useState<BannerItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (category) params.set('category', category);
      if (sport && sport !== 'all') params.set('sport', sport);
      const viewer = viewerTypeKey(user?.userType);
      if (viewer) params.set('viewerType', viewer);
      const res = await fetch(`/api/public/showcase/banner?${params}`);
      const data = await res.json().catch(() => ({ items: [] }));
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [category, sport, user?.userType]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
        <select
          value={sport}
          onChange={(e) => setSport(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
        >
          <option value="all">Select Sport</option>
          {SHOWCASE_SPORT_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">
            Profiles
            <span className="ml-1.5 font-medium text-slate-600">
              See who&apos;s using Movesbook
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-100"
          aria-label={collapsed ? 'Expand' : 'Collapse'}
        >
          {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
      </div>

      {!collapsed ? (
        <>
          <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-4 py-2.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setCategory(c.key)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  category === c.key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="px-4 py-4">
            {loading ? (
              <p className="text-sm text-slate-500">Loading…</p>
            ) : items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                No users in this banner yet.
              </p>
            ) : (
              <div className="flex gap-4 overflow-x-auto pb-1">
                {items.map((item) => (
                  <div key={item.id} className="w-[5.5rem] flex-shrink-0 text-center">
                    <div className="mx-auto h-[4.5rem] w-[4.5rem] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm">
                      {item.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.photoUrl}
                          alt={item.displayName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center px-1 text-center text-[9px] leading-tight text-slate-400">
                          No image
                        </div>
                      )}
                    </div>
                    <div className="mt-2 truncate text-xs font-medium text-slate-800">
                      {item.displayName}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 text-right">
              <Link
                href="/references"
                className="text-xs font-medium text-slate-700 underline-offset-2 hover:underline"
              >
                Reference list of users →
              </Link>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
