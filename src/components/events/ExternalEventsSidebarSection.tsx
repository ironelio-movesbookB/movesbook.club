'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Plus } from 'lucide-react';
import GlobalEventsBrowser, { type GlobalEventsSportScope } from '@/components/events/GlobalEventsBrowser';
import EventPreviewModal from '@/components/events/EventPreviewModal';
import EventsArchivePanel from '@/components/events/EventsArchivePanel';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/contexts/LanguageContext';
import { EventsCalendarBlock, toLocalDayKey } from '@/components/dashboard/EventsCalendarBlock';
import { canPostEvents, formatEventDate, getEventSportLabel, type EventDetails } from '@/constants/events.constants';

/** Selected day + the next N days are shown in EXTERNAL EVENTS. */
const DAYS_AFTER_SELECTED = 3;

type GlobalEvent = EventDetails & {
  id: string;
  title: string | null;
  description: string | null;
  customDescription: string | null;
  image: string | null;
  url: string;
  topic: string;
  creatorUsername: string | null;
  savedAt: string | null;
  isMySport: boolean;
};

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Local calendar day of an event date (stored as noon UTC, so the UTC day is the intended day). */
function eventDayKey(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function authHeaders(): HeadersInit {
  if (typeof window === 'undefined') return {};
  const token = localStorage.getItem('token') || localStorage.getItem('adminToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function fetchGlobalEvents(from: Date, to: Date, signal: AbortSignal): Promise<GlobalEvent[]> {
  const res = await fetch(
    `/api/events/global?from=${toLocalDayKey(from)}&to=${toLocalDayKey(to)}`,
    { headers: authHeaders(), cache: 'no-store', signal },
  );
  if (!res.ok) throw new Error('Failed to load events');
  const data = (await res.json()) as { events?: GlobalEvent[] };
  return Array.isArray(data.events) ? data.events : [];
}

function EventRow({ event, onOpen }: { event: GlobalEvent; onOpen: (e: GlobalEvent) => void }) {
  const meta = [formatEventDate(event.eventDate), event.topic, event.location, getEventSportLabel(event.eventSport)]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className="text-[11px] leading-snug">
      <button
        type="button"
        onClick={() => onOpen(event)}
        className="block w-full text-left font-medium text-gray-800 hover:text-teal-700 hover:underline"
        title={event.description || event.title || event.url}
      >
        {event.title || event.url}
      </button>
      <span className="block truncate text-[10px] text-gray-500" title={meta}>
        {meta}
      </span>
    </li>
  );
}

/** Popup shell shared by "See All" and the club "+" (Events Archive). */
function SidebarPopup({
  label,
  onClose,
  closeOnEscape = true,
  children,
}: {
  label: string;
  onClose: () => void;
  /** Off for the Events Archive, so Esc in the event form doesn't discard the whole popup. */
  closeOnEscape?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!closeOnEscape) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, closeOnEscape]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-y-auto rounded-xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** "See All" → Global Events list (same format as the admin Global Events page) in a popup. */
function GlobalEventsModal({
  sportScope,
  title,
  onClose,
}: {
  sportScope: GlobalEventsSportScope;
  /** Popup title = name of the sidebar section whose "See All" was clicked. */
  title: string;
  onClose: () => void;
}) {
  return (
    <SidebarPopup label={title} onClose={onClose}>
      <GlobalEventsBrowser mode="user" onClose={onClose} initialSportScope={sportScope} initialTitle={title} />
    </SidebarPopup>
  );
}

function EventGroup({
  title,
  events,
  loading,
  seeAllLabel,
  emptyLabel,
  onSeeAll,
  onOpenEvent,
}: {
  title: string;
  events: GlobalEvent[];
  loading: boolean;
  seeAllLabel: string;
  emptyLabel: string;
  onSeeAll: () => void;
  onOpenEvent: (e: GlobalEvent) => void;
}) {
  return (
    <>
      <div className="flex items-center justify-between bg-gray-200 text-red-600 px-3 py-2 text-xs border-b border-gray-300">
        <span>{title}</span>
        <button type="button" onClick={onSeeAll} className="text-[10px] font-semibold text-red-600 hover:underline">
          {seeAllLabel}
        </button>
      </div>
      <div className="min-h-[5rem] bg-white border-b border-gray-300 px-3 py-2">
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-gray-400" aria-label="Loading" />
        ) : events.length === 0 ? (
          <p className="text-[11px] text-gray-400">{emptyLabel}</p>
        ) : (
          <ul className="space-y-1.5">
            {events.map((e) => (
              <EventRow key={e.id} event={e} onOpen={onOpenEvent} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/**
 * EVENTS calendar + EXTERNAL EVENTS (Global Events from the admin Events Archive).
 * Selecting a day shows the events planned on that day and the next 3 days.
 */
export default function ExternalEventsSidebarSection() {
  const { t } = useLanguage();
  const { user } = useAuth();
  /** Club accounts: "+" opens the Events Archive to post events. */
  const canPost = canPostEvents(user?.userType);
  const [showArchive, setShowArchive] = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [viewMonth, setViewMonth] = useState(() => startOfDay(new Date()));
  const [rangeEvents, setRangeEvents] = useState<GlobalEvent[]>([]);
  const [rangeLoading, setRangeLoading] = useState(true);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [monthEventDays, setMonthEventDays] = useState<Set<string>>(() => new Set());
  /** Open "See All" popup with this sport filter (null = closed). */
  const [seeAll, setSeeAll] = useState<{ scope: GlobalEventsSportScope; title: string } | null>(null);
  /** Event opened in the event popup (I like / I will be there / Participants). */
  const [openEvent, setOpenEvent] = useState<GlobalEvent | null>(null);

  const rangeEnd = useMemo(() => addDays(selectedDate, DAYS_AFTER_SELECTED), [selectedDate]);

  const rangeDays = useMemo(() => {
    const s = new Set<string>();
    for (let i = 0; i <= DAYS_AFTER_SELECTED; i++) s.add(toLocalDayKey(addDays(selectedDate, i)));
    return s;
  }, [selectedDate]);

  // Events of the selected day + next 3 days.
  useEffect(() => {
    const controller = new AbortController();
    setRangeLoading(true);
    setRangeError(null);
    fetchGlobalEvents(selectedDate, rangeEnd, controller.signal)
      .then(setRangeEvents)
      .catch((e: unknown) => {
        if ((e as { name?: string })?.name === 'AbortError') return;
        setRangeEvents([]);
        setRangeError('Could not load events');
      })
      .finally(() => {
        if (!controller.signal.aborted) setRangeLoading(false);
      });
    return () => controller.abort();
  }, [selectedDate, rangeEnd]);

  // Days of the visible month that have events (dots in the calendar).
  useEffect(() => {
    const controller = new AbortController();
    const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
    const last = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 0);
    fetchGlobalEvents(first, last, controller.signal)
      .then((events) => {
        const days = new Set<string>();
        for (const e of events) {
          const k = eventDayKey(e.eventDate);
          if (k) days.add(k);
        }
        setMonthEventDays(days);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMonthEventDays(new Set());
      });
    return () => controller.abort();
  }, [viewMonth]);

  const mySportsEvents = rangeEvents.filter((e) => e.isMySport);
  const otherSportEvents = rangeEvents.filter((e) => !e.isMySport);
  const seeAllLabel = t('sidebar_see_all');
  const rangeLabel = `${selectedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${rangeEnd.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

  return (
    <div>
      <div className="mb-4">
        <EventsCalendarBlock
          viewMonth={viewMonth}
          onViewMonthChange={setViewMonth}
          selectedDate={selectedDate}
          onSelectDate={(d) => setSelectedDate(startOfDay(d))}
          eventDays={monthEventDays}
          rangeDays={rangeDays}
        />
      </div>

      <div className="flex items-center justify-between bg-gray-900 text-white px-3 py-2 text-xs font-bold tracking-wide">
        <span>EXTERNAL EVENTS</span>
        <div className="flex items-center gap-2">
          {canPost ? (
            <button
              type="button"
              onClick={() => setShowArchive(true)}
              className="inline-flex h-4 w-4 items-center justify-center rounded-sm bg-red-600 text-white hover:bg-red-500"
              title="Post an event"
              aria-label="Post an event"
            >
              <Plus className="h-3 w-3" strokeWidth={3} />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setSeeAll({ scope: 'all', title: 'EXTERNAL EVENTS' })}
            className="text-[10px] font-semibold text-red-400 hover:text-red-300"
          >
            {seeAllLabel}
          </button>
        </div>
      </div>
      <div className="bg-gray-100 px-3 py-1 text-[10px] text-gray-600 border-b border-gray-300">
        {rangeLabel}
        {rangeError ? <span className="ml-2 text-red-600">{rangeError}</span> : null}
      </div>

      <EventGroup
        title="Events of my sports"
        events={mySportsEvents}
        loading={rangeLoading}
        seeAllLabel={seeAllLabel}
        emptyLabel="No events in these days"
        onSeeAll={() => setSeeAll({ scope: 'my-sports', title: 'Events of my sports' })}
        onOpenEvent={setOpenEvent}
      />
      <EventGroup
        title="Event of other sport"
        events={otherSportEvents}
        loading={rangeLoading}
        seeAllLabel={seeAllLabel}
        emptyLabel="No events in these days"
        onSeeAll={() => setSeeAll({ scope: 'other-sports', title: 'Event of other sport' })}
        onOpenEvent={setOpenEvent}
      />
      <EventGroup
        title="My friends events"
        events={[]}
        loading={false}
        seeAllLabel={seeAllLabel}
        emptyLabel="No events in these days"
        onSeeAll={() => setSeeAll({ scope: 'all', title: 'My friends events' })}
        onOpenEvent={setOpenEvent}
      />

      {seeAll ? (
        <GlobalEventsModal sportScope={seeAll.scope} title={seeAll.title} onClose={() => setSeeAll(null)} />
      ) : null}
      {showArchive ? (
        <SidebarPopup label="Events Archive" onClose={() => setShowArchive(false)} closeOnEscape={false}>
          <EventsArchivePanel onClose={() => setShowArchive(false)} />
        </SidebarPopup>
      ) : null}
      {openEvent ? <EventPreviewModal event={openEvent} onClose={() => setOpenEvent(null)} /> : null}
    </div>
  );
}
