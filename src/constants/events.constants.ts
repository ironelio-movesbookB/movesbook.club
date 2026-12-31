import {
  EXERCISE_LIBRARY_SPORT_KEYS,
  getExerciseLibrarySportLabel,
} from '@/constants/exerciseLibrarySports';

/** API prefix used by the Events Archive (OGP Events) section. */
export const EVENTS_API_BASE = '/api/events';

/** Default "Type of event" topics — always shown first in the Events Archive topic bar. */
export const EVENT_TYPES = [
  'Racing',
  'Tournament',
  'Festival',
  'Summer Camp',
  'Winter Camp',
  'Sport event',
  'Fair',
  'Concert',
] as const;

/** Account types (besides admins) that can post events from the "+" in EXTERNAL EVENTS: club, team, coach. */
export const EVENT_POSTER_USER_TYPES: readonly string[] = ['CLUB', 'TEAM', 'TEAM_MANAGER', 'COACH'];

export function canPostEvents(userType: string | null | undefined): boolean {
  return userType != null && EVENT_POSTER_USER_TYPES.includes(userType);
}

/** "Type of sport event" (reach of the event). */
export const EVENT_SCOPES = [
  'Local',
  'Regional',
  'Inter-regional',
  'National',
  'Continental',
  'Worldwide',
] as const;

/** "Sport of the event": same sports as the Exercise Data Bank libraries. */
export const EVENT_SPORT_KEYS: readonly string[] = EXERCISE_LIBRARY_SPORT_KEYS;

export function getEventSportLabel(sportKey: string | null | undefined): string {
  if (!sportKey) return '';
  return getExerciseLibrarySportLabel(sportKey);
}

/** Event-specific fields stored on an Events Archive card (on top of the OGP fields). */
export type EventDetails = {
  /** ISO date (yyyy-mm-dd or full ISO) of the event. */
  eventDate: string | null;
  location: string | null;
  /** Country name; null = the event is for all the countries. */
  country: string | null;
  eventSport: string | null;
  eventScope: string | null;
  maxParticipants: number | null;
  cost: string | null;
  /** ISO date: last day to purchase a ticket. */
  ticketExpiresAt: string | null;
  /** Read-only: people who clicked "I will be there" (present when the API counted them). */
  participantCount?: number;
};

export const EMPTY_EVENT_DETAILS: EventDetails = {
  eventDate: null,
  location: null,
  country: null,
  eventSport: null,
  eventScope: null,
  maxParticipants: null,
  cost: null,
  ticketExpiresAt: null,
};

function isoOrNull(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  if (typeof v === 'string') {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function intOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** Normalize event fields from any API / DB / form object. */
export function pickEventDetails(src: Record<string, unknown> | null | undefined): EventDetails {
  if (!src) return { ...EMPTY_EVENT_DETAILS };
  return {
    eventDate: isoOrNull(src.eventDate),
    location: strOrNull(src.location),
    country: strOrNull(src.country),
    eventSport: strOrNull(src.eventSport),
    eventScope: strOrNull(src.eventScope),
    maxParticipants: intOrNull(src.maxParticipants),
    cost: strOrNull(src.cost),
    ticketExpiresAt: isoOrNull(src.ticketExpiresAt),
    ...participantCountOf(src),
  };
}

/** `participantCount` from an API row, or Prisma `_count.participants`; omitted when unknown. */
function participantCountOf(src: Record<string, unknown>): { participantCount?: number } {
  const counted = src._count as { participants?: unknown } | null | undefined;
  const n = intOrNull(src.participantCount ?? counted?.participants);
  return n == null ? {} : { participantCount: n };
}

/** Prisma `data` fragment for event fields (server side). */
export function eventDetailsToDbData(d: EventDetails) {
  return {
    eventDate: d.eventDate ? new Date(d.eventDate) : null,
    location: d.location,
    country: d.country,
    eventSport: d.eventSport,
    eventScope: d.eventScope,
    maxParticipants: d.maxParticipants,
    cost: d.cost,
    ticketExpiresAt: d.ticketExpiresAt ? new Date(d.ticketExpiresAt) : null,
  };
}

export function formatEventDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** yyyy-mm-dd for <input type="date"> */
export function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export type EventMediaKind = 'image' | 'video' | 'youtube' | 'vimeo' | 'none';

const VIDEO_EXT_RE = /\.(mp4|webm|ogg|ogv|mov|m4v)(\?|#|$)/i;

export function youtubeId(url: string): string | null {
  const m =
    url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i) ??
    null;
  return m ? m[1] : null;
}

export function vimeoId(url: string): string | null {
  const m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  return m ? m[1] : null;
}

/** Classify the "Picture or Video embedded" value. */
export function getEventMediaKind(media: string | null | undefined): EventMediaKind {
  const v = (media ?? '').trim();
  if (!v) return 'none';
  if (youtubeId(v)) return 'youtube';
  if (vimeoId(v)) return 'vimeo';
  if (VIDEO_EXT_RE.test(v) || v.startsWith('data:video/')) return 'video';
  return 'image';
}

/** Thumbnail to use in cards / lists (videos without thumbnails return null). */
export function getEventMediaThumbnail(media: string | null | undefined): string | null {
  const v = (media ?? '').trim();
  const kind = getEventMediaKind(v);
  if (kind === 'image') return v;
  if (kind === 'youtube') {
    const id = youtubeId(v);
    return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
  }
  return null;
}

/** Embeddable player URL for YouTube / Vimeo. */
export function getEventMediaEmbedUrl(media: string | null | undefined): string | null {
  const v = (media ?? '').trim();
  const yt = youtubeId(v);
  if (yt) return `https://www.youtube.com/embed/${yt}`;
  const vm = vimeoId(v);
  if (vm) return `https://player.vimeo.com/video/${vm}`;
  return null;
}
