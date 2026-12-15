'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownAZ, CalendarDays, Clock, ExternalLink, Loader2, Search, X } from 'lucide-react';
import type { GlobalEventsFeedItem } from '@/lib/events/globalEventsFeed';
import { resolveIsSuperAdminFromStorage } from '@/lib/panelSession';
import { EVENT_TYPES } from '@/constants/events.constants';
import EventMedia from '@/components/events/EventMedia';
import EventDetailsList from '@/components/events/EventDetailsList';
import EventPreviewModal from '@/components/events/EventPreviewModal';

type KindFilter = 'all' | 'event' | 'event-group';
/** User mode: Events of my sports / Event of other sport. */
export type GlobalEventsSportScope = 'all' | 'my-sports' | 'other-sports';

const SPORT_SCOPE_OPTIONS: { value: GlobalEventsSportScope; label: string }[] = [
  { value: 'all', label: 'All sports' },
  { value: 'my-sports', label: 'Events of my sports' },
  { value: 'other-sports', label: 'Event of other sport' },
];
type SortMode = 'date-desc' | 'date-asc' | 'alpha-asc' | 'alpha-desc';
/** Posted-by radio filter (empty = show all). */
type PostedByFilter = '' | 'users' | 'movesbook' | 'my-country';

const POSTED_BY_OPTIONS: { value: Exclude<PostedByFilter, ''>; label: string }[] = [
  { value: 'users', label: 'posted by users' },
  { value: 'movesbook', label: 'posted by movesbook' },
  { value: 'my-country', label: 'posted by my country' },
];

const KIND_FILTER_OPTIONS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'Select' },
  { value: 'event', label: 'Events' },
  { value: 'event-group', label: 'Groups of Events' },
];

const ROWS_PER_PAGE = 10;

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return iso;
  }
}

function itemTitle(item: GlobalEventsFeedItem) {
  return item.title?.trim() || item.customDescription?.trim() || item.description?.trim() || item.url || 'Untitled';
}

function itemSearchText(item: GlobalEventsFeedItem): string {
  return [
    itemTitle(item),
    item.topic,
    item.creatorUsername ?? '',
    item.description ?? '',
    item.customDescription ?? '',
    item.location ?? '',
    item.eventSport ?? '',
    item.eventScope ?? '',
    item.url ?? '',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

/** Sort key: the event date when set, otherwise the date it was added. */
function itemSortTime(item: GlobalEventsFeedItem): number {
  return new Date(item.eventDate ?? item.date).getTime();
}

function isPastExpired(item: GlobalEventsFeedItem): boolean {
  if (!item.expiresAt) return false;
  const ms = new Date(item.expiresAt).getTime();
  return Number.isFinite(ms) && ms < Date.now();
}

function highlightText(text: string, query: string): ReactNode {
  if (!text) return '';
  if (!query || !query.trim()) return text;
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded bg-amber-200 px-0.5">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

export interface GlobalEventsBrowserProps {
  /**
   * admin: super admin page (all items incl. deleted, "Remove from Global Events").
   * user: read-only list of the Global Events visible to the logged-in user (sidebar "See All").
   */
  mode?: 'admin' | 'user';
  /** Close (X) link target when `onClose` is not set. */
  closeHref?: string;
  /** When set, the close (X) button calls this instead of navigating (e.g. inside a modal). */
  onClose?: () => void;
  /** User mode: initial "Events of my sports / Event of other sport" filter. */
  initialSportScope?: GlobalEventsSportScope;
  /** User mode: title shown while the sport filter is still `initialSportScope` (e.g. "My friends events"). */
  initialTitle?: string;
}

/** User-mode title for each sport filter (same names as the sidebar sections). */
const SPORT_SCOPE_TITLES: Record<GlobalEventsSportScope, string> = {
  all: 'EXTERNAL EVENTS',
  'my-sports': 'Events of my sports',
  'other-sports': 'Event of other sport',
};

/**
 * Global Events list: events and groups of events shared from the Events Archive with
 * "Share in Global Events" (same logic as News → Global News).
 */
export default function GlobalEventsBrowser({
  mode = 'admin',
  closeHref = '/admin/dashboard',
  onClose,
  initialSportScope = 'all',
  initialTitle,
}: GlobalEventsBrowserProps) {
  const isAdmin = mode === 'admin';
  const router = useRouter();
  const [items, setItems] = useState<GlobalEventsFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [currentUserCountry, setCurrentUserCountry] = useState('');
  const [movesbookUserIds, setMovesbookUserIds] = useState<string[]>([]);
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [typeFilter, setTypeFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightMatches, setHighlightMatches] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortMode, setSortMode] = useState<SortMode>('date-desc');
  const [postedByFilter, setPostedByFilter] = useState<PostedByFilter>('');
  const [excludeExpiredAndDeleted, setExcludeExpiredAndDeleted] = useState(false);
  const [showExpired, setShowExpired] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const [previewItem, setPreviewItem] = useState<GlobalEventsFeedItem | null>(null);
  const [sportScope, setSportScope] = useState<GlobalEventsSportScope>(initialSportScope);
  /** Admin: "Global Events". Users: the sidebar section that was opened, then follows the sport filter. */
  const sectionTitle = isAdmin
    ? 'Global Events'
    : initialTitle && sportScope === initialSportScope
      ? initialTitle
      : SPORT_SCOPE_TITLES[sportScope];

  const movesbookIdSet = useMemo(() => new Set(movesbookUserIds), [movesbookUserIds]);

  /** Type of event options: defaults first, then any custom types present in the feed. */
  const typeOptions = useMemo(() => {
    const extra = [...new Set(items.map((i) => i.topic))].filter(
      (t) => !(EVENT_TYPES as readonly string[]).includes(t),
    );
    return [...EVENT_TYPES, ...extra.sort((a, b) => a.localeCompare(b))];
  }, [items]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isAdmin) {
      setAuthChecked(true);
      return;
    }
    if (!localStorage.getItem('superAdminUser') && !resolveIsSuperAdminFromStorage()) {
      router.replace('/admin/dashboard');
      return;
    }
    setAuthChecked(true);
  }, [router, isAdmin]);

  const loadItems = useCallback(async () => {
    const token = isAdmin
      ? localStorage.getItem('adminToken')
      : localStorage.getItem('token') || localStorage.getItem('adminToken');
    if (!token) {
      setError('Not authenticated');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(isAdmin ? '/api/admin/global-events?includeDeleted=1' : '/api/events/global/feed', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Failed to load global events');
      const data = (await res.json()) as {
        items?: GlobalEventsFeedItem[];
        currentUserCountry?: string | null;
        movesbookUserIds?: string[];
      };
      setItems(Array.isArray(data.items) ? data.items : []);
      setCurrentUserCountry((data.currentUserCountry ?? '').trim().toLowerCase());
      setMovesbookUserIds(data.movesbookUserIds ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (authChecked) void loadItems();
  }, [authChecked, loadItems]);

  const filteredItems = useMemo(() => {
    let result = items;
    if (kindFilter !== 'all') result = result.filter((i) => i.kind === kindFilter);
    if (typeFilter) result = result.filter((i) => i.topic === typeFilter);
    if (!isAdmin && sportScope === 'my-sports') result = result.filter((i) => i.isMySport === true);
    if (!isAdmin && sportScope === 'other-sports') result = result.filter((i) => i.isMySport !== true);

    const q = searchQuery.trim().toLowerCase();
    if (q) result = result.filter((i) => itemSearchText(i).includes(q));

    if (postedByFilter === 'users') {
      result = result.filter((i) => !i.posterUserId || !movesbookIdSet.has(i.posterUserId));
    } else if (postedByFilter === 'movesbook') {
      result = result.filter((i) => Boolean(i.posterUserId && movesbookIdSet.has(i.posterUserId)));
    } else if (postedByFilter === 'my-country') {
      result = result.filter((i) => {
        const c = (i.creatorCountry ?? '').trim().toLowerCase();
        return Boolean(currentUserCountry && c && c === currentUserCountry);
      });
    }

    if (excludeExpiredAndDeleted) {
      result = result.filter((i) => !i.deletedAt && !isPastExpired(i));
    } else if (showExpired || showDeleted) {
      // Each checked box adds its items: Show expired + Show deleted = expired OR deleted.
      result = result.filter(
        (i) => (showExpired && isPastExpired(i) && !i.deletedAt) || (showDeleted && Boolean(i.deletedAt)),
      );
    }

    const sorted = [...result];
    sorted.sort((a, b) => {
      if (sortMode === 'alpha-asc' || sortMode === 'alpha-desc') {
        const cmp = itemTitle(a).localeCompare(itemTitle(b), undefined, { sensitivity: 'base' });
        return sortMode === 'alpha-asc' ? cmp : -cmp;
      }
      const diff = itemSortTime(a) - itemSortTime(b);
      return sortMode === 'date-asc' ? diff : -diff;
    });
    return sorted;
  }, [
    items,
    kindFilter,
    typeFilter,
    isAdmin,
    sportScope,
    searchQuery,
    postedByFilter,
    currentUserCountry,
    movesbookIdSet,
    excludeExpiredAndDeleted,
    showExpired,
    showDeleted,
    sortMode,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / ROWS_PER_PAGE));

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const pageItems = useMemo(() => {
    const start = (currentPage - 1) * ROWS_PER_PAGE;
    return filteredItems.slice(start, start + ROWS_PER_PAGE);
  }, [filteredItems, currentPage]);

  const handleRemove = useCallback(async (item: GlobalEventsFeedItem) => {
    const token = localStorage.getItem('adminToken');
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/global-events/${item.kind}/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ inGlobalNews: false }),
      });
      if (!res.ok) throw new Error('Failed to remove');
      setItems((prev) => prev.filter((x) => !(x.kind === item.kind && x.id === item.id)));
    } catch {
      setError('Could not remove from Global Events');
    }
  }, []);

  if (!authChecked) return null;

  const showHighlight = highlightMatches && Boolean(searchQuery.trim());

  return (
    <div className="flex min-h-[70vh] flex-col bg-gray-50">
      <div className="flex flex-wrap items-center gap-2 bg-red-800 p-3">
        <div className="flex min-w-[140px] max-w-[220px] flex-1 items-center rounded border border-gray-600 bg-gray-700">
          <Search className="ml-2 h-4 w-4 flex-shrink-0 text-gray-400" />
          <input
            type="text"
            placeholder="Search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full bg-transparent px-2 py-1.5 text-sm text-white outline-none placeholder:text-gray-400"
            aria-label="Search events"
          />
        </div>
        <button
          type="button"
          onClick={() => setHighlightMatches((m) => !m)}
          className={`rounded px-3 py-1.5 text-sm font-medium ${
            highlightMatches ? 'bg-amber-400 text-amber-900 hover:bg-amber-500' : 'bg-white text-gray-800 hover:bg-gray-100'
          }`}
          aria-pressed={highlightMatches}
        >
          Highlight
        </button>
        <button
          type="button"
          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
          disabled={currentPage >= totalPages}
          className="rounded bg-white px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          next
        </button>
        <button
          type="button"
          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
          disabled={currentPage <= 1}
          className="rounded bg-white px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          prev
        </button>
        <select
          value={kindFilter}
          onChange={(e) => {
            setKindFilter(e.target.value as KindFilter);
            setCurrentPage(1);
          }}
          className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-800"
          aria-label="Filter by kind"
        >
          {KIND_FILTER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setCurrentPage(1);
          }}
          className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-800"
          aria-label="Filter by type of event"
        >
          <option value="">Type of event</option>
          {typeOptions.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        {!isAdmin ? (
          <select
            value={sportScope}
            onChange={(e) => {
              setSportScope(e.target.value as GlobalEventsSportScope);
              setCurrentPage(1);
            }}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-800"
            aria-label="Filter by sport"
          >
            {SPORT_SCOPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        ) : null}
        <button
          type="button"
          onClick={() => setCurrentPage(1)}
          className="rounded bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-700"
        >
          Show
        </button>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSortMode((s) => (s === 'alpha-asc' ? 'alpha-desc' : 'alpha-asc'))}
            className={`rounded-full p-2 transition-colors ${
              sortMode.startsWith('alpha') ? 'bg-amber-500 text-amber-900' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
            title="Sort alphabetically"
            aria-label="Sort alphabetically"
          >
            <ArrowDownAZ className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setSortMode((s) => (s === 'date-desc' ? 'date-asc' : 'date-desc'))}
            className={`rounded-full p-2 transition-colors ${
              sortMode.startsWith('date') ? 'bg-amber-500 text-amber-900' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
            title="Sort by event date"
            aria-label="Sort by event date"
          >
            <Clock className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-gray-200 bg-white px-4 py-3 shadow-sm">
        <CalendarDays className="h-5 w-5 shrink-0 text-teal-700" />
        <h1 className="text-lg font-semibold text-gray-900">{sectionTitle}</h1>
        <p className="hidden text-sm text-gray-500 sm:block">
          {isAdmin
            ? 'Events and groups of events shared from the Events Archive, sorted by event date'
            : 'Events and groups of events, sorted by event date'}
        </p>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="ml-auto shrink-0 rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-700"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <Link
            href={closeHref}
            className="ml-auto shrink-0 rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-700"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </Link>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-gray-700 bg-gray-800 px-4 py-2.5 text-sm">
        <label className="inline-flex cursor-pointer select-none items-center gap-1.5">
          <input
            type="radio"
            name="admin-global-events-exclude"
            checked={excludeExpiredAndDeleted}
            onChange={() => {
              setExcludeExpiredAndDeleted(true);
              setShowExpired(false);
              setShowDeleted(false);
              setCurrentPage(1);
            }}
            onClick={() => {
              if (excludeExpiredAndDeleted) {
                setExcludeExpiredAndDeleted(false);
                setCurrentPage(1);
              }
            }}
            className="h-3.5 w-3.5 border-gray-400 text-cyan-600 focus:ring-cyan-500"
          />
          <span className="whitespace-nowrap text-white">Exclude expired & deleted</span>
        </label>

        <fieldset className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
          <legend className="sr-only">Filter by poster and status</legend>
          {POSTED_BY_OPTIONS.map((opt) => (
            <label key={opt.value} className="inline-flex cursor-pointer select-none items-center gap-1.5">
              <input
                type="radio"
                name="admin-global-events-posted-by"
                value={opt.value}
                checked={postedByFilter === opt.value}
                onChange={() => {
                  setPostedByFilter(opt.value);
                  setCurrentPage(1);
                }}
                onClick={() => {
                  if (postedByFilter === opt.value) {
                    setPostedByFilter('');
                    setCurrentPage(1);
                  }
                }}
                className="h-3.5 w-3.5 border-gray-400 text-cyan-600 focus:ring-cyan-500"
              />
              <span className="whitespace-nowrap text-white">{opt.label}</span>
            </label>
          ))}
          <label className="inline-flex cursor-pointer select-none items-center gap-1.5">
            <input
              type="checkbox"
              checked={showExpired}
              onChange={(e) => {
                setShowExpired(e.target.checked);
                if (e.target.checked) setExcludeExpiredAndDeleted(false);
                setCurrentPage(1);
              }}
              className="h-3.5 w-3.5 rounded border-gray-400 text-cyan-600 focus:ring-cyan-500"
            />
            <span className="whitespace-nowrap text-yellow-300">Show expired</span>
          </label>
          {isAdmin ? (
          <label className="inline-flex cursor-pointer select-none items-center gap-1.5">
            <input
              type="checkbox"
              checked={showDeleted}
              onChange={(e) => {
                setShowDeleted(e.target.checked);
                if (e.target.checked) setExcludeExpiredAndDeleted(false);
                setCurrentPage(1);
              }}
              className="h-3.5 w-3.5 rounded border-gray-400 text-cyan-600 focus:ring-cyan-500"
            />
            <span className="whitespace-nowrap text-yellow-300">Show deleted</span>
          </label>
          ) : null}
        </fieldset>
      </div>

      <div className="mx-auto w-full max-w-5xl flex-1 p-4">
        {loading ? (
          <div className="flex items-center gap-2 py-12 text-sm text-gray-600">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading global events…
          </div>
        ) : error ? (
          <p className="mb-4 text-sm text-red-600">{error}</p>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center">
            <CalendarDays className="mx-auto mb-3 h-10 w-10 text-gray-300" />
            <p className="font-medium text-gray-600">
              {isAdmin ? 'No items in Global Events yet' : 'No external events yet'}
            </p>
            {isAdmin ? (
              <p className="mt-1 text-sm text-gray-500">
                Use &quot;Share in Global Events&quot; on events or groups of events in the{' '}
                <Link href="/admin/events/archive" className="text-teal-700 underline">
                  Events Archive
                </Link>{' '}
                to add them here.
              </p>
            ) : null}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center">
            <CalendarDays className="mx-auto mb-3 h-10 w-10 text-gray-300" />
            <p className="font-medium text-gray-600">No matching items</p>
            <p className="mt-1 text-sm text-gray-500">Try a different filter or search term.</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {pageItems.map((item) => {
              const title = itemTitle(item);
              return (
                <li
                  key={`${item.kind}-${item.id}`}
                  className="flex gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="h-24 w-32 shrink-0 overflow-hidden rounded-lg border border-gray-200"
                    aria-label={`Open ${title}`}
                  >
                    <EventMedia media={item.image} className="h-full w-full" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${
                          item.kind === 'event-group' ? 'bg-purple-100 text-purple-800' : 'bg-teal-100 text-teal-800'
                        }`}
                      >
                        {item.kind === 'event-group' ? `Group of Events (${item.memberCount ?? 0})` : 'Event'}
                      </span>
                      <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">{item.topic}</span>
                      <span className="text-xs text-gray-500">added {formatDate(item.date)}</span>
                      {item.creatorUsername ? (
                        <span className="text-xs text-blue-600">by {item.creatorUsername}</span>
                      ) : null}
                      {item.deletedAt ? (
                        <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">Deleted</span>
                      ) : null}
                      {!item.deletedAt && isPastExpired(item) ? (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Expired</span>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      className="line-clamp-2 text-left text-base font-semibold text-gray-900 hover:underline"
                    >
                      {showHighlight ? highlightText(title, searchQuery) : title}
                    </button>
                    {item.description ? (
                      <p className="line-clamp-1 text-sm text-gray-600">
                        {showHighlight ? highlightText(item.description, searchQuery) : item.description}
                      </p>
                    ) : null}

                    {item.kind === 'event' ? <EventDetailsList event={item} variant="compact" className="sm:columns-2" /> : null}

                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {item.url ? (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900"
                        >
                          Open link
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                      {isAdmin ? (
                        <button
                          type="button"
                          onClick={() => void handleRemove(item)}
                          className="text-sm text-red-600 hover:text-red-800"
                        >
                          Remove from Global Events
                        </button>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {previewItem && !isAdmin && previewItem.kind === 'event' ? (
        // Users: event popup with I like / I will be there / Participants.
        <EventPreviewModal
          event={{ ...previewItem, savedAt: previewItem.date }}
          onClose={() => setPreviewItem(null)}
          onParticipantCountChange={(id, participantCount) =>
            setItems((prev) =>
              prev.map((x) => (x.kind === 'event' && x.id === id ? { ...x, participantCount } : x)),
            )
          }
        />
      ) : previewItem ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setPreviewItem(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="global-event-preview-title"
        >
          <div
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-gray-300 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-shrink-0 items-center justify-between bg-gray-800 px-4 py-3 text-white">
              <span className="font-semibold" id="global-event-preview-title">
                {previewItem.topic}
              </span>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="rounded p-1 text-gray-300 hover:bg-gray-700 hover:text-white"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <EventMedia media={previewItem.image} mode="player" className="h-64 max-h-64" />
              <div className="p-4">
                <h3 className="text-lg font-bold text-gray-900">{itemTitle(previewItem)}</h3>
                {previewItem.description ? <p className="mt-1 text-sm text-gray-600">{previewItem.description}</p> : null}
                <EventDetailsList event={previewItem} variant="full" className="mt-3" />
                {previewItem.url ? (
                  <a
                    href={previewItem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1 break-all text-sm font-medium text-teal-700 hover:text-teal-900 hover:underline"
                  >
                    {previewItem.url}
                  </a>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
