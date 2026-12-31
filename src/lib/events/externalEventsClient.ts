import type { ExternalEvent } from '@/lib/events/externalEvents';
import type { EventOrgCard, EventOrgRef } from '@/lib/events/eventOrg';

/** Lists opened by "See All" / "See others" in EXTERNAL EVENTS. */
export type ExternalEventsScope = 'all' | 'my-sports' | 'other-sports' | 'month';

export const EXTERNAL_EVENTS_SCOPE_TITLE: Record<ExternalEventsScope, string> = {
  all: 'External events',
  'my-sports': 'Events of my sports',
  'other-sports': 'Event of other sport',
  month: 'Events of this month',
};

export function externalEventsPath(scope: ExternalEventsScope, month?: string): string {
  return `/external-events?scope=${scope}${month ? `&month=${month}` : ''}`;
}

export function orgExternalEventsPath(org: EventOrgRef): string {
  return `/external-events?kind=${org.kind}&id=${encodeURIComponent(org.id)}`;
}

/** First and last day (yyyy-mm-dd) of a yyyy-mm month; null when it is not a month. */
export function monthRange(month: string): { from: string; to: string } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  const lastDay = new Date(Number(m[1]), Number(m[2]), 0).getDate();
  return { from: `${month}-01`, to: `${month}-${lastDay}` };
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const token = localStorage.getItem('token') || localStorage.getItem('adminToken');
  if (!token) throw new Error('Log in to see the external events');
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || 'Could not load events');
  return data;
}

/** Global Events shown to the logged-in user, optionally between two days (yyyy-mm-dd). */
export async function fetchGlobalEvents(
  signal: AbortSignal,
  range?: { from: string; to: string } | null,
): Promise<ExternalEvent[]> {
  const query = range ? `?from=${range.from}&to=${range.to}` : '';
  return (await getJson<{ events: ExternalEvent[] }>(`/api/events/global${query}`, signal)).events;
}

/** External events posted by a club / team / coach. */
export function fetchOrgEvents(
  signal: AbortSignal,
  org: EventOrgRef,
): Promise<{ org: EventOrgCard; events: ExternalEvent[] }> {
  return getJson(`/api/events/org?kind=${org.kind}&id=${encodeURIComponent(org.id)}`, signal);
}
