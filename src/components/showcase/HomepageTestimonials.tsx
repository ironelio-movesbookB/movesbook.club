'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Star } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  normalizeTestimonialLang,
  TESTIMONIAL_SITE_LANGS,
} from '@/lib/testimonials/testimonialLangs';

type Item = {
  id: string;
  name: string;
  sport: string | null;
  country: string | null;
  referencesLabel: string | null;
  photoUrl: string | null;
  userType: string;
  message: string;
};

const TYPE_TABS: { key: string; label: string }[] = [
  { key: 'athlete', label: 'Athletes & Single users' },
  { key: 'coach', label: 'Coaches' },
  { key: 'team', label: 'Teams' },
  { key: 'club', label: 'Clubs' },
];

export default function HomepageTestimonials() {
  const { currentLanguage } = useLanguage();
  const [userType, setUserType] = useState('athlete');
  const [country, setCountry] = useState('all');
  const [lang, setLang] = useState(() => normalizeTestimonialLang(currentLanguage || 'en'));
  const [random, setRandom] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [listName, setListName] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (currentLanguage) setLang(normalizeTestimonialLang(currentLanguage));
  }, [currentLanguage]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ userType, lang });
      if (country !== 'all') params.set('country', country);
      if (random) params.set('random', '1');
      const res = await fetch(`/api/public/testimonials?${params}`);
      const data = await res.json().catch(() => ({ items: [], list: null }));
      setItems(Array.isArray(data.items) ? data.items : []);
      setListName(data.list?.name || null);
      setIndex(0);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [userType, country, lang, random]);

  useEffect(() => {
    void load();
  }, [load]);

  const countries = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.country) set.add(i.country);
    });
    return Array.from(set).sort();
  }, [items]);

  const visible = items.slice(index, index + 2);
  const canPrev = index > 0;
  const canNext = index + 2 < items.length;

  return (
    <section
      id="customer-testimonials"
      className="-mx-2 overflow-hidden rounded-none border border-slate-300 bg-gradient-to-b from-slate-100 to-white shadow-sm sm:-mx-4 md:-mx-6 lg:mx-0 lg:rounded-2xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-200/70 px-4 py-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Customer testimonials</h2>
          {listName ? (
            <p className="text-xs text-slate-500">Current list: {listName}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-800">
            <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
            Your feedbacks
          </span>
          <label className="inline-flex items-center gap-1.5 text-slate-600">
            Language
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-slate-100"
            >
              {TESTIMONIAL_SITE_LANGS.map((l) => (
                <option key={l} value={l}>
                  {l.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setRandom((v) => !v)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              random
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Random {random ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 transition hover:bg-slate-100"
            aria-label={collapsed ? 'Expand' : 'Collapse'}
          >
            {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {!collapsed ? (
      <>
      <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-4 py-2.5">
        {TYPE_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setUserType(tab.key)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
              userType === tab.key
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <span className="text-xs font-medium text-slate-600">
          {TYPE_TABS.find((t) => t.key === userType)?.label}
        </span>
        <select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className="ml-auto rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-slate-100"
        >
          {countries.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value="all">All Countries</option>
        </select>
      </div>

      <div className="relative px-10 py-5 min-h-[11rem]">
        <button
          type="button"
          disabled={!canPrev}
          onClick={() => setIndex((i) => Math.max(0, i - 2))}
          className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full border border-slate-200 bg-white p-2 text-slate-700 shadow-sm disabled:opacity-30"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={!canNext}
          onClick={() => setIndex((i) => i + 2)}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full border border-slate-200 bg-white p-2 text-slate-700 shadow-sm disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        {loading ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
            No testimonials in the current list.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {visible.map((item) => (
              <article
                key={item.id}
                className="flex gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="w-24 flex-shrink-0">
                  <div className="mx-auto h-20 w-20 overflow-hidden rounded-2xl border border-slate-200 bg-slate-200">
                    {item.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.photoUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[9px] text-slate-400">
                        No image
                      </div>
                    )}
                  </div>
                  <div className="mt-2 text-center">
                    <div className="text-[11px] font-semibold text-slate-800">
                      {item.country || '—'}
                    </div>
                    <div className="text-[10px] text-slate-500">{item.sport || ''}</div>
                    <div className="text-[11px] font-semibold leading-tight text-slate-900">
                      {item.referencesLabel || item.name}
                    </div>
                  </div>
                </div>
                <p className="flex-1 text-sm leading-relaxed text-slate-700">
                  {item.message || '—'}
                </p>
              </article>
            ))}
          </div>
        )}
      </div>
      </>
      ) : null}
    </section>
  );
}
