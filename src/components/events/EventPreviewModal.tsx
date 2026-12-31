'use client';

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarCheck, Loader2, ThumbsUp, User, Users, X } from 'lucide-react';
import EventMedia from '@/components/events/EventMedia';
import EventDetailsList from '@/components/events/EventDetailsList';
import type { EventDetails } from '@/constants/events.constants';
import { backdropClose } from '@/lib/ui/backdropClose';

export type EventPreviewData = EventDetails & {
  id: string;
  title: string | null;
  /** Subtitle */
  description: string | null;
  customDescription?: string | null;
  image: string | null;
  url: string;
  /** Type of event */
  topic: string;
  creatorUsername: string | null;
  /** Date the event was added (ISO). */
  savedAt?: string | null;
};

type Participant = {
  userId: string;
  username: string;
  name: string | null;
  country: string | null;
  image: string | null;
};

type EventStatus = {
  participantCount: number;
  goingByMe: boolean;
  likeCount: number;
  likedByMe: boolean;
  participants: Participant[];
};

function authHeaders(): HeadersInit {
  if (typeof window === 'undefined') return {};
  const token = localStorage.getItem('token') || localStorage.getItem('adminToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function formatSavedDate(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

interface EventPreviewModalProps {
  event: EventPreviewData;
  onClose: () => void;
  /** Called with the new count after "I will be there" is toggled, so lists can refresh "1 / 20". */
  onParticipantCountChange?: (eventId: string, count: number) => void;
}

/**
 * Event popup (same layout as the Events Archive preview) with the
 * "I like" / "I will be there" / "Participants" buttons.
 */
export default function EventPreviewModal({ event, onClose, onParticipantCountChange }: EventPreviewModalProps) {
  const [status, setStatus] = useState<EventStatus | null>(null);
  const [busy, setBusy] = useState<'like' | 'going' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showParticipants, setShowParticipants] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/events/ogp/${encodeURIComponent(event.id)}/participants`, {
      headers: authHeaders(),
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('load'))))
      .then((data: EventStatus) => setStatus(data))
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load likes and participants');
      });
    return () => controller.abort();
  }, [event.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggleLike = useCallback(async () => {
    setBusy('like');
    setError(null);
    try {
      const res = await fetch(`/api/events/ogp/${encodeURIComponent(event.id)}/like`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update the like');
      setStatus((s) => (s ? { ...s, likeCount: data.count, likedByMe: data.liked === true } : s));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the like');
    } finally {
      setBusy(null);
    }
  }, [event.id]);

  const toggleGoing = useCallback(async () => {
    setBusy('going');
    setError(null);
    try {
      const res = await fetch(`/api/events/ogp/${encodeURIComponent(event.id)}/participants`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update your participation');
      setStatus(data as EventStatus);
      if (typeof data.participantCount === 'number') onParticipantCountChange?.(event.id, data.participantCount);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update your participation');
    } finally {
      setBusy(null);
    }
  }, [event.id, onParticipantCountChange]);

  if (typeof document === 'undefined') return null;

  const description = event.customDescription || event.description;
  const btn =
    'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50';
  const off = 'border-gray-200 bg-gray-50 text-gray-600 hover:border-gray-300 hover:bg-gray-100';

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4"
      {...backdropClose(onClose)}
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-preview-title"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-gray-300 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-shrink-0 items-center justify-between bg-gray-800 px-4 py-3 text-white">
          <span className="font-semibold">{event.topic}</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-gray-300 hover:bg-gray-700 hover:text-white"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <EventMedia media={event.image} mode="player" className="h-64 max-h-64" />
          <div className="p-4">
            <h3 id="event-preview-title" className="text-lg font-bold text-gray-900">
              {event.title || event.url}
            </h3>
            <div className="mt-1 flex w-full items-center justify-between gap-2 text-sm text-gray-500">
              <span>{formatSavedDate(event.savedAt)}</span>
              {event.creatorUsername ? <span className="ml-auto text-blue-600">by {event.creatorUsername}</span> : null}
            </div>

            <EventDetailsList
              event={{ ...event, participantCount: status?.participantCount ?? event.participantCount }}
              variant="full"
              className="mt-3"
            />

            {event.url ? (
              <a
                href={event.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex break-all text-sm font-medium text-teal-700 hover:text-teal-900 hover:underline"
              >
                {event.url}
              </a>
            ) : null}

            {description ? (
              <div className="mt-3 max-h-60 overflow-y-auto rounded-lg border border-gray-200 p-3 text-sm text-gray-700">
                {description}
              </div>
            ) : null}

            {/* I like / I will be there / Participants */}
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-200 pt-3">
              <button
                type="button"
                onClick={() => void toggleLike()}
                disabled={!status || busy != null}
                className={`${btn} ${status?.likedByMe ? 'border-cyan-500 bg-cyan-50 text-cyan-700 hover:bg-cyan-100' : off}`}
                title={status?.likedByMe ? 'Unlike' : 'I like'}
                aria-pressed={status?.likedByMe ?? false}
              >
                {busy === 'like' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ThumbsUp className={`h-4 w-4 ${status?.likedByMe ? 'fill-current' : ''}`} />
                )}
                <span>I like</span>
                <span className="tabular-nums">{status?.likeCount ?? 0}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleGoing()}
                disabled={!status || busy != null}
                className={`${btn} ${status?.goingByMe ? 'border-green-500 bg-green-50 text-green-700 hover:bg-green-100' : off}`}
                title={status?.goingByMe ? 'Cancel my participation' : 'I will be there (participate in the event)'}
                aria-pressed={status?.goingByMe ?? false}
              >
                {busy === 'going' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarCheck className="h-4 w-4" />}
                <span>I will be there</span>
              </button>

              <button
                type="button"
                onClick={() => setShowParticipants((v) => !v)}
                disabled={!status}
                className={`${btn} ${showParticipants ? 'border-teal-500 bg-teal-50 text-teal-700 hover:bg-teal-100' : off}`}
                title="Participants: who will be there"
                aria-expanded={showParticipants}
              >
                <Users className="h-4 w-4" />
                <span>Participants</span>
                <span className="tabular-nums">
                  {status?.participantCount ?? 0}
                  {event.maxParticipants != null ? ` / ${event.maxParticipants}` : ''}
                </span>
              </button>
            </div>

            {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}

            {showParticipants && status ? (
              <div className="mt-3 rounded-lg border border-gray-200">
                <div className="border-b border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700">
                  Participants ({status.participantCount})
                </div>
                {status.participants.length === 0 ? (
                  <p className="px-3 py-3 text-xs text-gray-500">Nobody has joined yet.</p>
                ) : (
                  <ul className="max-h-48 divide-y divide-gray-100 overflow-y-auto">
                    {status.participants.map((p) => (
                      <li key={p.userId} className="flex items-center gap-2 px-3 py-2">
                        {p.image ? (
                          <img src={p.image} alt="" className="h-7 w-7 rounded-full object-cover" />
                        ) : (
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-500 text-white">
                            <User className="h-4 w-4" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-gray-900">{p.name || p.username}</p>
                          <p className="truncate text-[11px] text-gray-500">
                            @{p.username}
                            {p.country ? ` · ${p.country}` : ''}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
