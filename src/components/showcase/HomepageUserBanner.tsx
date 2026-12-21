'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/contexts/LanguageContext';
import { ALL_COUNTRIES } from '@/constants/countries.constants';
import {
  SHOWCASE_SPORT_OPTIONS,
  showcaseSportIcon,
  showcaseSportLabel,
  viewerTypeKey,
} from '@/lib/showcase/showcaseSports';
import ShowcaseSummaryPanel from '@/components/showcase/ShowcaseSummaryPanel';
import ShowcasePagination, {
  paginateItems,
  totalPagesFor,
  type ShowcasePageSize,
  ShowcasePageSizeSelect,
} from '@/components/showcase/ShowcasePagination';

type BannerItem = {
  id: string;
  displayName: string;
  userTypeHint: string;
  category: string;
  photoUrl: string | null;
  country: string | null;
  locality?: string | null;
  sport?: string | null;
  linkUrl?: string | null;
  userId: string | null;
  allowVisitors?: {
    profile: boolean;
    biography: boolean;
    mail: boolean;
  };
};

const CATEGORIES_LEFT: { key: string; label: string }[] = [
  { key: 'vip', label: 'VIP users' },
  { key: 'athletes', label: 'Athletes' },
  { key: 'coaches', label: 'Coaches' },
  { key: 'teams', label: 'Teams' },
  { key: 'clubs', label: 'Our Clubs' },
  { key: 'testimonials', label: 'Testimonials' },
  { key: 'populars', label: 'Populars' },
  { key: 'users', label: 'Users' },
];

export default function HomepageUserBanner() {
  const { user } = useAuth();
  const { currentLanguage } = useLanguage();
  const [selectedCats, setSelectedCats] = useState<string[]>(['vip']);
  const [sport, setSport] = useState('all');
  const [country, setCountry] = useState('all');
  const [collapsed, setCollapsed] = useState(false);
  const [items, setItems] = useState<BannerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<{
    userId: string;
    entityId?: string | null;
    item: BannerItem;
  } | null>(null);
  const [pageSize, setPageSize] = useState<ShowcasePageSize>(12);
  const [page, setPage] = useState(1);
  const lastLogged = selectedCats.length === 1 && selectedCats[0] === 'last_logged';

  const categoryParam = useMemo(() => {
    if (selectedCats.length === 0 || selectedCats.includes('all')) return 'all';
    return selectedCats.join(',');
  }, [selectedCats]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (categoryParam) params.set('category', categoryParam);
      if (sport && sport !== 'all') params.set('sport', sport);
      if (country && country !== 'all') params.set('country', country);
      const viewer = viewerTypeKey(user?.userType);
      if (viewer) params.set('viewerType', viewer);
      if (currentLanguage) params.set('language', currentLanguage);
      const res = await fetch(`/api/public/showcase/banner?${params}`);
      const data = await res.json().catch(() => ({ items: [] }));
      setItems(Array.isArray(data.items) ? data.items : []);
      setPage(1);
    } catch {
      setItems([]);
      setPage(1);
    } finally {
      setLoading(false);
    }
  }, [categoryParam, sport, country, user?.userType, currentLanguage]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [categoryParam, pageSize]);

  const totalPages = totalPagesFor(items.length, pageSize);
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(
    () => paginateItems(items, safePage, pageSize),
    [items, safePage, pageSize],
  );

  function toggleCategory(key: string) {
    if (key === 'all') {
      setSelectedCats(['all']);
      return;
    }
    if (key === 'last_logged') {
      setSelectedCats(['last_logged']);
      return;
    }
    setSelectedCats((prev) => {
      const withoutSpecial = prev.filter((k) => k !== 'all' && k !== 'last_logged');
      if (withoutSpecial.includes(key)) {
        const next = withoutSpecial.filter((k) => k !== key);
        return next.length ? next : ['vip'];
      }
      return [...withoutSpecial, key];
    });
  }

  function openSummary(item: BannerItem) {
    if (!item.userId) return;
    const entityId = item.id.includes(':entity:')
      ? item.id.split(':entity:')[1] || null
      : null;
    setSummary({ userId: item.userId, entityId, item });
  }

  const sportIcon = sport !== 'all' ? showcaseSportIcon(sport) : '';
  const sportIsImage = sportIcon.startsWith('/');

  return (
    <section className="-mx-2 overflow-hidden rounded-none border border-slate-300 bg-gradient-to-b from-slate-100 to-white shadow-sm sm:-mx-4 md:-mx-6 lg:mx-0 lg:rounded-2xl">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-200/70 px-3 py-3 sm:px-5">
        {sport !== 'all' ? (
          <div className="flex h-14 w-14 flex-col items-center justify-center rounded-lg border border-slate-300 bg-white p-1">
            {sportIsImage ? (
              <Image src={sportIcon} alt="" width={36} height={36} className="object-contain" />
            ) : (
              <span className="text-2xl leading-none">{sportIcon || '🏅'}</span>
            )}
            <span className="mt-0.5 max-w-[3.5rem] truncate text-[9px] font-bold uppercase text-slate-700">
              {showcaseSportLabel(sport).slice(0, 10)}
            </span>
          </div>
        ) : null}

        <select
          value={sport}
          onChange={(e) => setSport(e.target.value)}
          className="min-w-[10rem] rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base font-medium text-slate-800 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
        >
          <option value="all">Select Sport</option>
          {SHOWCASE_SPORT_OPTIONS.map((s) => (
            <option key={s} value={s} className="text-base">
              {showcaseSportLabel(s)}
            </option>
          ))}
        </select>

        <select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className="min-w-[10rem] rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-slate-400"
        >
          <option value="all">Select Country</option>
          {ALL_COUNTRIES.map((c) => (
            <option key={c} value={c}>
              {c}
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

        <ShowcasePageSizeSelect
          pageSize={pageSize}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          className="shrink-0"
        />

        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 transition hover:bg-slate-100"
          aria-label={collapsed ? 'Expand' : 'Collapse'}
        >
          {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
      </div>

      {!collapsed ? (
        <>
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 px-3 py-2.5 sm:px-5">
            <button
              type="button"
              onClick={() => toggleCategory('all')}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                selectedCats.includes('all')
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              ALL
            </button>
            {CATEGORIES_LEFT.map((c) => {
              const on = selectedCats.includes(c.key) || selectedCats.includes('all');
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => toggleCategory(c.key)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    on && !selectedCats.includes('all')
                      ? 'bg-slate-900 text-white'
                      : selectedCats.includes('all')
                        ? 'bg-slate-800 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
            <div className="ml-auto">
              <button
                type="button"
                onClick={() => toggleCategory('last_logged')}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  lastLogged
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Last logged
              </button>
            </div>
          </div>

          <div className="px-3 py-4 sm:px-5">
            {loading ? (
              <p className="text-sm text-slate-500">Loading…</p>
            ) : items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                No users in this banner yet.
              </p>
            ) : (
              <>
                {/* 3 columns → 6=2 rows, 12=4 rows, 24=8 rows */}
                <div className="grid grid-cols-3 gap-x-4 gap-y-5 sm:gap-x-6">
                  {pageItems.map((item) => {
                    const sub = [item.sport, item.country].filter(Boolean).join(' - ');
                    const canOpen = Boolean(item.userId);
                    return (
                      <div key={item.id} className="text-center">
                        <button
                          type="button"
                          disabled={!canOpen}
                          onClick={() => openSummary(item)}
                          className="mx-auto block h-[5.5rem] w-[5.5rem] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm disabled:cursor-default"
                          title={canOpen ? 'Open user summary' : item.displayName}
                        >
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
                        </button>
                        <button
                          type="button"
                          disabled={!canOpen}
                          onClick={() => openSummary(item)}
                          className="mt-2 block w-full truncate text-xs font-semibold text-slate-800 hover:underline disabled:cursor-default disabled:no-underline"
                        >
                          {item.displayName}
                        </button>
                        {sub ? (
                          <div className="truncate text-[10px] text-slate-500">{sub}</div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <ShowcasePagination
                  className="mt-4 border-t border-slate-100 pt-3"
                  buttonsOnly
                  page={safePage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setPageSize(size);
                    setPage(1);
                  }}
                />
              </>
            )}
            <div className="mt-4 flex justify-end">
              <Link
                href="/references"
                className="inline-flex items-center rounded-lg bg-red-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-red-700"
              >
                List of reference users →
              </Link>
            </div>
          </div>
        </>
      ) : null}

      {summary ? (
        <ShowcaseSummaryPanel
          userId={summary.userId}
          entityId={summary.entityId}
          fallback={{
            displayName: summary.item.displayName,
            photoUrl: summary.item.photoUrl,
            country: summary.item.country,
            locality: summary.item.locality,
            sport: summary.item.sport,
            linkUrl: summary.item.linkUrl,
            allowVisitors: summary.item.allowVisitors,
          }}
          onClose={() => setSummary(null)}
        />
      ) : null}
    </section>
  );
}
