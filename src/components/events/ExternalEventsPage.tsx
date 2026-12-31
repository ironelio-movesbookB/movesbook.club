'use client';

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import EventMedia from '@/components/events/EventMedia';
import EventPreviewModal from '@/components/events/EventPreviewModal';
import { formatYmd, primaryButton } from '@/components/club/events/eventUi';
import { closingSoon } from '@/lib/club/events/eventConstants';
import { getEventSportLabel, toDateInputValue } from '@/constants/events.constants';
import type { ExternalEvent } from '@/lib/events/externalEvents';
import { isEventOrgKind, type EventOrgCard } from '@/lib/events/eventOrg';
import {
  EXTERNAL_EVENTS_SCOPE_TITLE,
  fetchGlobalEvents,
  fetchOrgEvents,
  monthRange,
  type ExternalEventsScope,
} from '@/lib/events/externalEventsClient';

function parseScope(value: string | null | undefined): ExternalEventsScope {
  return value && value in EXTERNAL_EVENTS_SCOPE_TITLE ? (value as ExternalEventsScope) : 'all';
}

/** External events in the same format as the club's "Our events" page (/club-events/[orgId]). */
export default function ExternalEventsPage() {
  const params = useSearchParams();
  const kind = params?.get('kind');
  const orgId = params?.get('id');
  const scope = parseScope(params?.get('scope'));
  const month = params?.get('month') ?? '';
  const isOrgPage = isEventOrgKind(kind) && Boolean(orgId);

  const [org, setOrg] = useState<EventOrgCard | null>(null);
  const [events, setEvents] = useState<ExternalEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openEvent, setOpenEvent] = useState<ExternalEvent | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        if (isEventOrgKind(kind) && orgId) {
          const data = await fetchOrgEvents(controller.signal, { kind, id: orgId });
          setOrg(data.org);
          setEvents(data.events);
        } else {
          const all = await fetchGlobalEvents(
            controller.signal,
            scope === 'month' ? monthRange(month) : null,
          );
          setOrg(null);
          setEvents(
            scope === 'my-sports'
              ? all.filter((e) => e.isMySport)
              : scope === 'other-sports'
                ? all.filter((e) => !e.isMySport)
                : all,
          );
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        setEvents([]);
        setError(e instanceof Error ? e.message : 'Could not load events');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [kind, orgId, scope, month]);

  const title = isOrgPage ? (org?.name ?? 'Events') : EXTERNAL_EVENTS_SCOPE_TITLE[scope];

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 to-white">
      <style>{'@keyframes mbEventBlink{50%{opacity:0}}'}</style>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-5">
          {org?.logoUrl ? (
            <img src={org.logoUrl} alt="" className="h-14 w-14 rounded-full object-cover" />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-800 text-lg font-bold text-white">
              {isOrgPage ? title.slice(0, 1).toUpperCase() : 'M'}
            </div>
          )}
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
            <p className="text-sm text-slate-600">{isOrgPage ? 'Our external events' : 'Movesbook'}</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        {loading ? <p className="text-sm text-slate-500">Loading…</p> : null}
        {error ? <p className="text-sm text-red-600">{error}</p> : null}

        {events.map((ev) => {
          const eventDay = toDateInputValue(ev.eventDate);
          const ticketDay = toDateInputValue(ev.ticketExpiresAt);
          const place = [ev.location, ev.country].filter(Boolean).join(', ');
          const participants =
            ev.maxParticipants != null
              ? `${ev.participantCount ?? 0} / ${ev.maxParticipants} participants`
              : null;
          return (
            <article
              key={ev.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
            >
              {ev.image ? (
                <a
                  href={ev.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block"
                  title="Open the event link in a new tab"
                >
                  <EventMedia media={ev.image} className="h-48 w-full" />
                </a>
              ) : null}
              <div className="p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {[ev.topic, getEventSportLabel(ev.eventSport)].filter(Boolean).join(' · ')}
                </div>
                <h2 className="text-xl font-bold text-slate-900">{ev.title || ev.url}</h2>
                <p className="text-sm text-slate-600">
                  {[eventDay ? formatYmd(eventDay) : '', place].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-1 text-base font-semibold">
                  {[ev.cost, participants].filter(Boolean).join(' · ')}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" className={primaryButton} onClick={() => setOpenEvent(ev)}>
                    Display
                  </button>
                  {ticketDay ? (
                    <span
                      className="ml-1 text-sm font-semibold text-red-600"
                      style={
                        closingSoon(ticketDay)
                          ? { animation: 'mbEventBlink 1s step-start infinite' }
                          : undefined
                      }
                    >
                      Closing subscriptions {formatYmd(ticketDay)}
                    </span>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}

        {!loading && !events.length && !error ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
            No events at the moment.
          </p>
        ) : null}
      </main>

      {openEvent ? (
        <EventPreviewModal
          event={openEvent}
          onClose={() => setOpenEvent(null)}
          onParticipantCountChange={(id, participantCount) =>
            setEvents((prev) => prev.map((x) => (x.id === id ? { ...x, participantCount } : x)))
          }
        />
      ) : null}
    </div>
  );
}
