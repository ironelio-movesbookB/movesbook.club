'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { Loader2, Plus } from 'lucide-react';
import EventPreviewModal from '@/components/events/EventPreviewModal';
import EventsArchivePanel from '@/components/events/EventsArchivePanel';
import SidebarEventList from '@/components/events/SidebarEventList';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/contexts/LanguageContext';
import { EventsCalendarBlock, toLocalDayKey } from '@/components/dashboard/EventsCalendarBlock';
import { canPostEvents, toDateInputValue } from '@/constants/events.constants';
import type { ExternalEvent } from '@/lib/events/externalEvents';
import { EVENT_ORG_LABEL, type EventOrgRef } from '@/lib/events/eventOrg';
import {
  externalEventsPath,
  fetchGlobalEvents,
  fetchOrgEvents,
  monthRange,
  orgExternalEventsPath,
} from '@/lib/events/externalEventsClient';
import { backdropClose } from '@/lib/ui/backdropClose';

/** Selected day + the next N days are shown in EXTERNAL EVENTS. */
const DAYS_AFTER_SELECTED = 3;
/** Events of the club / team / coach listed in the sidebar (the others are in "See others"). */
const ORG_EVENTS_MAX = 7;

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** "+" → Events Archive popup. Esc does not close it, so it can't discard an event being written. */
function EventsArchivePopup({ onClose }: { onClose: () => void }) {
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      {...backdropClose(onClose)}
      role="dialog"
      aria-modal="true"
      aria-label="Events Archive"
    >
      <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-y-auto rounded-xl bg-white shadow-xl">
        <EventsArchivePanel onClose={onClose} />
      </div>
    </div>,
    document.body,
  );
}

function EventGroup({
  title,
  events,
  loading,
  emptyLabel,
  seeAllHref,
  seeAllLabel,
  onOpenEvent,
}: {
  title: string;
  events: ExternalEvent[];
  loading: boolean;
  emptyLabel: string;
  seeAllHref: string;
  seeAllLabel: string;
  onOpenEvent: (e: ExternalEvent) => void;
}) {
  return (
    <>
      <div className="flex items-center justify-between border-b border-gray-300 bg-gray-200 px-3 py-2 text-xs text-red-600">
        <span>{title}</span>
        <Link href={seeAllHref} className="text-[10px] font-semibold text-red-600 hover:underline">
          {seeAllLabel}
        </Link>
      </div>
      <SidebarEventList
        emptyLabel={
          loading ? (
            <Loader2 className="h-4 w-4 animate-spin text-gray-400" aria-label="Loading" />
          ) : (
            emptyLabel
          )
        }
        items={
          loading
            ? []
            : events.map((e) => ({
                id: e.id,
                title: e.title || e.url,
                date: toDateInputValue(e.eventDate) || null,
                place: [e.location, e.country].filter(Boolean).join(', ') || null,
                media: e.image,
                onOpen: () => onOpenEvent(e),
              }))
        }
      />
    </>
  );
}

/**
 * EVENTS calendar + EXTERNAL EVENTS (Global Events of the user's country).
 * Selecting a day shows the events planned on that day and the next 3 days.
 * With `org` (MY CLUB / MY TEAM / MY GROUPS TRAINED) the events of that club / team / coach come first.
 */
export default function ExternalEventsSidebarSection({ org = null }: { org?: EventOrgRef | null }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  /** Club / team / coach accounts: "+" opens the Events Archive to post events. */
  const canPost = canPostEvents(user?.userType);
  const [showArchive, setShowArchive] = useState(false);
  /** Bumped when the Events Archive is closed, to list what was posted there. */
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [viewMonth, setViewMonth] = useState(() => startOfDay(new Date()));
  const [rangeEvents, setRangeEvents] = useState<ExternalEvent[]>([]);
  const [rangeLoading, setRangeLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [monthEvents, setMonthEvents] = useState<ExternalEvent[]>([]);
  const [monthLoading, setMonthLoading] = useState(true);
  const [orgEvents, setOrgEvents] = useState<ExternalEvent[]>([]);
  const [orgLoading, setOrgLoading] = useState(true);
  /** Event opened in the event popup (I like / I will be there / Participants). */
  const [openEvent, setOpenEvent] = useState<ExternalEvent | null>(null);

  const orgKind = org?.kind;
  const orgId = org?.id;
  const rangeEnd = useMemo(() => addDays(selectedDate, DAYS_AFTER_SELECTED), [selectedDate]);
  const monthKey = toLocalDayKey(viewMonth).slice(0, 7);

  const rangeDays = useMemo(() => {
    const s = new Set<string>();
    for (let i = 0; i <= DAYS_AFTER_SELECTED; i++) s.add(toLocalDayKey(addDays(selectedDate, i)));
    return s;
  }, [selectedDate]);

  // Events of the selected day + next 3 days.
  useEffect(() => {
    const controller = new AbortController();
    setRangeLoading(true);
    setError(null);
    fetchGlobalEvents(controller.signal, { from: toLocalDayKey(selectedDate), to: toLocalDayKey(rangeEnd) })
      .then(setRangeEvents)
      .catch(() => {
        if (controller.signal.aborted) return;
        setRangeEvents([]);
        setError('Could not load events');
      })
      .finally(() => {
        if (!controller.signal.aborted) setRangeLoading(false);
      });
    return () => controller.abort();
  }, [selectedDate, rangeEnd, reloadKey]);

  // Events of the visible month (dots in the calendar + "Events of this month").
  useEffect(() => {
    const controller = new AbortController();
    setMonthLoading(true);
    fetchGlobalEvents(controller.signal, monthRange(monthKey))
      .then(setMonthEvents)
      .catch(() => {
        if (!controller.signal.aborted) setMonthEvents([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setMonthLoading(false);
      });
    return () => controller.abort();
  }, [monthKey, reloadKey]);

  // Events posted by this club / team / coach.
  useEffect(() => {
    if (!orgKind || !orgId) return;
    const controller = new AbortController();
    setOrgLoading(true);
    fetchOrgEvents(controller.signal, { kind: orgKind, id: orgId })
      .then((data) => setOrgEvents(data.events))
      .catch(() => {
        if (!controller.signal.aborted) setOrgEvents([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setOrgLoading(false);
      });
    return () => controller.abort();
  }, [orgKind, orgId, reloadKey]);

  const monthEventDays = useMemo(
    () => new Set(monthEvents.map((e) => toDateInputValue(e.eventDate)).filter(Boolean)),
    [monthEvents],
  );
  const seeAllLabel = t('sidebar_see_all');
  const shortDay = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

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

      <div className="flex items-center justify-between bg-gray-900 px-3 py-2 text-xs font-bold tracking-wide text-white">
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
          <Link
            href={externalEventsPath('all')}
            className="text-[10px] font-semibold text-red-400 hover:text-red-300"
          >
            {seeAllLabel}
          </Link>
        </div>
      </div>

      {org ? (
        <EventGroup
          title={`Events of the ${EVENT_ORG_LABEL[org.kind]}`}
          events={orgEvents.slice(0, ORG_EVENTS_MAX)}
          loading={orgLoading}
          emptyLabel="No external events"
          seeAllHref={orgExternalEventsPath(org)}
          seeAllLabel="See others"
          onOpenEvent={setOpenEvent}
        />
      ) : null}

      <div className="border-b border-gray-300 bg-gray-100 px-3 py-1 text-[10px] text-gray-600">
        {shortDay(selectedDate)} – {shortDay(rangeEnd)}
        {error ? <span className="ml-2 text-red-600">{error}</span> : null}
      </div>
      <EventGroup
        title="Events of my sports"
        events={rangeEvents.filter((e) => e.isMySport)}
        loading={rangeLoading}
        emptyLabel="No events in these days"
        seeAllHref={externalEventsPath('my-sports')}
        seeAllLabel={seeAllLabel}
        onOpenEvent={setOpenEvent}
      />
      <EventGroup
        title="Event of other sport"
        events={rangeEvents.filter((e) => !e.isMySport)}
        loading={rangeLoading}
        emptyLabel="No events in these days"
        seeAllHref={externalEventsPath('other-sports')}
        seeAllLabel={seeAllLabel}
        onOpenEvent={setOpenEvent}
      />
      <EventGroup
        title="Events of this month"
        events={monthEvents}
        loading={monthLoading}
        emptyLabel="No events in this month"
        seeAllHref={externalEventsPath('month', monthKey)}
        seeAllLabel={seeAllLabel}
        onOpenEvent={setOpenEvent}
      />
      <EventGroup
        title="My friends events"
        events={[]}
        loading={false}
        emptyLabel="No events in these days"
        seeAllHref={externalEventsPath('all')}
        seeAllLabel={seeAllLabel}
        onOpenEvent={setOpenEvent}
      />

      {showArchive ? (
        <EventsArchivePopup
          onClose={() => {
            setShowArchive(false);
            setReloadKey((k) => k + 1);
          }}
        />
      ) : null}
      {openEvent ? <EventPreviewModal event={openEvent} onClose={() => setOpenEvent(null)} /> : null}
    </div>
  );
}
