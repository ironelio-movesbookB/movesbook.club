'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Loader2, Settings, Upload } from 'lucide-react';
import NewsSettingModal, {
  type OgpVisibilitySettings,
  defaultSettings,
} from '@/app/news/components/NewsSettingModal';
import ExerciseBankSportIconFilter from '@/components/settings/ExerciseBankSportIconFilter';
import EventMedia from '@/components/events/EventMedia';
import {
  EVENT_SCOPES,
  EVENT_TYPES,
  getEventSportLabel,
  toDateInputValue,
  type EventDetails,
} from '@/constants/events.constants';
import { ALL_COUNTRIES } from '@/constants/countries.constants';
import type { OGPData } from '@/app/news/components/OGPForm';

/** Payload produced by the event form (OGP fields + event fields). */
export type EventFormSubmit = OGPData & {
  /** Type of event (topic). */
  topic: string;
  visibility: OgpVisibilitySettings;
  event: EventDetails;
};

/** Values used to prefill the form when editing an existing event. */
export type EventFormInitialValues = {
  topic?: string | null;
  title?: string | null;
  subtitle?: string | null;
  media?: string | null;
  url?: string | null;
  siteName?: string | null;
  type?: string | null;
  visibility?: OgpVisibilitySettings;
  event?: EventDetails | null;
};

interface EventFormProps {
  /** Type of event options (defaults + custom topics). */
  eventTypes: string[];
  /** Preselected type of event (usually the active topic). */
  defaultEventType?: string | null;
  /** Preselected country of a new event (the poster's own country). */
  defaultCountry?: string | null;
  initialValues?: EventFormInitialValues | null;
  submitLabel?: string;
  onSubmit: (data: EventFormSubmit) => Promise<void> | void;
  onCancel?: () => void;
}

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 placeholder-gray-400 focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500';
const labelClass = 'block text-sm font-medium text-gray-700 mb-1';

function authToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('adminToken') || localStorage.getItem('token');
}

function dateInputToIso(v: string): string | null {
  if (!v) return null;
  // Store as noon UTC so the calendar day never shifts across time zones.
  const d = new Date(`${v}T12:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Events Archive — create / edit an external event.
 * Fields: Date, Location, Country, Type of event, Sport of the event, Type of sport event, Title, Subtitle,
 * Picture or Video embedded, URL linked to the picture or video, Number max of participants, Cost,
 * Date expiration to purchase ticket (+ the same visibility settings as OGP News).
 */
export default function EventForm({
  eventTypes,
  defaultEventType,
  defaultCountry,
  initialValues,
  submitLabel = 'Save',
  onSubmit,
  onCancel,
}: EventFormProps) {
  const typeOptions = eventTypes.length > 0 ? eventTypes : [...EVENT_TYPES];
  const iv = initialValues ?? null;
  const ev = iv?.event ?? null;

  const [eventDate, setEventDate] = useState(() => toDateInputValue(ev?.eventDate));
  const [location, setLocation] = useState(() => ev?.location ?? '');
  const [country, setCountry] = useState(() => (iv ? ev?.country : defaultCountry) ?? '');
  const [topic, setTopic] = useState(
    () => iv?.topic || (defaultEventType && typeOptions.includes(defaultEventType) ? defaultEventType : typeOptions[0]),
  );
  const [eventSport, setEventSport] = useState(() => ev?.eventSport ?? '');
  const [eventScope, setEventScope] = useState(() => ev?.eventScope ?? '');
  const [title, setTitle] = useState(() => iv?.title ?? '');
  const [subtitle, setSubtitle] = useState(() => iv?.subtitle ?? '');
  const [media, setMedia] = useState(() => iv?.media ?? '');
  const [url, setUrl] = useState(() => iv?.url ?? '');
  const [maxParticipants, setMaxParticipants] = useState(() =>
    ev?.maxParticipants != null ? String(ev.maxParticipants) : '',
  );
  const [cost, setCost] = useState(() => ev?.cost ?? '');
  const [ticketExpiresAt, setTicketExpiresAt] = useState(() => toDateInputValue(ev?.ticketExpiresAt));
  const [visibility, setVisibility] = useState<OgpVisibilitySettings>(() => iv?.visibility ?? defaultSettings);
  const [ogMeta, setOgMeta] = useState<{ siteName: string | null; type: string | null }>(() => ({
    siteName: iv?.siteName ?? null,
    type: iv?.type ?? null,
  }));

  const [fetchingPreview, setFetchingPreview] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsOptions, setSettingsOptions] = useState<{
    userTypes: { value: string; label: string }[];
    countries: string[];
    languages: { value: string; label: string }[];
    sports: { value: string; label: string }[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!showSettingsModal || settingsOptions) return;
    const empty = { userTypes: [], countries: [], languages: [], sports: [] };
    const token = authToken();
    fetch('/api/news/ogp-settings-options', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) =>
        setSettingsOptions(
          data
            ? {
                userTypes: data.userTypes ?? [],
                countries: data.countries ?? [],
                languages: data.languages ?? [],
                sports: data.sports ?? [],
              }
            : empty,
        ),
      )
      .catch(() => setSettingsOptions(empty));
  }, [showSettingsModal, settingsOptions]);

  /** Fill empty Title / Subtitle / Picture from the URL's Open Graph tags. */
  const fetchPreview = useCallback(async () => {
    const target = url.trim();
    if (!target) {
      setError('Insert the URL first');
      return;
    }
    setFetchingPreview(true);
    setError(null);
    try {
      const token = authToken();
      const res = await fetch(`/api/ogp?url=${encodeURIComponent(target)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to fetch link preview');
        return;
      }
      if (!title.trim() && data.title) setTitle(String(data.title));
      if (!subtitle.trim() && data.description) setSubtitle(String(data.description));
      if (!media.trim() && data.image) setMedia(String(data.image));
      setOgMeta({ siteName: data.siteName ?? null, type: data.type ?? null });
    } catch {
      setError('Failed to fetch link preview');
    } finally {
      setFetchingPreview(false);
    }
  }, [url, title, subtitle, media]);

  const handleUpload = useCallback(async (file: File) => {
    const token = authToken();
    if (!token) {
      setError('Not authenticated');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('type', 'picture');
      const res = await fetch('/api/news/upload-image', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.path) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to upload picture');
      }
      setMedia(String(data.path));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to upload picture');
    } finally {
      setUploading(false);
    }
  }, []);

  const handleSubmit = async () => {
    setError(null);
    if (!title.trim()) {
      setError('Title is required');
      return;
    }
    if (!url.trim()) {
      setError('URL linked to the picture or video is required');
      return;
    }
    const max = maxParticipants.trim() ? Number(maxParticipants) : null;
    if (max != null && (!Number.isFinite(max) || max < 0)) {
      setError('Number max of participants must be a positive number');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: subtitle.trim() || null,
        image: media.trim() || null,
        url: url.trim(),
        siteName: ogMeta.siteName,
        type: ogMeta.type,
        topic: topic || typeOptions[0],
        visibility,
        event: {
          eventDate: dateInputToIso(eventDate),
          location: location.trim() || null,
          country: country || null,
          eventSport: eventSport || null,
          eventScope: eventScope || null,
          maxParticipants: max != null ? Math.floor(max) : null,
          cost: cost.trim() || null,
          ticketExpiresAt: dateInputToIso(ticketExpiresAt),
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save the event');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="event-date" className={labelClass}>Date</label>
          <input id="event-date" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="event-location" className={labelClass}>Location</label>
          <input
            id="event-location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="City, venue…"
            className={inputClass}
          />
        </div>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="event-country" className={labelClass}>Country</label>
          <select
            id="event-country"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className={inputClass}
            title="In Movesbook Global the event is shown to the users of this country"
          >
            <option value="">All countries</option>
            {country && !ALL_COUNTRIES.includes(country) ? <option value={country}>{country}</option> : null}
            {ALL_COUNTRIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="event-type" className={labelClass}>Type of event</label>
          <select id="event-type" value={topic} onChange={(e) => setTopic(e.target.value)} className={inputClass}>
            {typeOptions.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="event-scope" className={labelClass}>Type of sport event</label>
          <select id="event-scope" value={eventScope} onChange={(e) => setEventScope(e.target.value)} className={inputClass}>
            <option value="">—</option>
            {EVENT_SCOPES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-3">
        <p className={labelClass}>
          Sport of the event
          {eventSport ? (
            <span className="ml-2 font-semibold text-sky-700">{getEventSportLabel(eventSport)}</span>
          ) : (
            <span className="ml-2 font-normal text-gray-400">(click a sport; click again to clear)</span>
          )}
        </p>
        <ExerciseBankSportIconFilter
          activeLibraryFilter={eventSport || 'all'}
          onLibraryFilterChange={(key) => setEventSport(key === 'all' ? '' : key)}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4">
        <div>
          <label htmlFor="event-url" className={labelClass}>
            URL linked to the picture or video <span className="text-red-600">*</span>
          </label>
          <div className="flex gap-2">
            <input
              id="event-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => void fetchPreview()}
              disabled={fetchingPreview || !url.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              title="Fill empty Title, Subtitle and Picture from this link (Open Graph)"
            >
              {fetchingPreview ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Fetch preview
            </button>
          </div>
          <p className="mt-1 text-xs text-gray-500">Clicking the picture or video on the event card opens this URL in a new tab.</p>
        </div>
        <div>
          <label htmlFor="event-title" className={labelClass}>
            Title <span className="text-red-600">*</span>
          </label>
          <input
            id="event-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="event-subtitle" className={labelClass}>Subtitle</label>
          <input
            id="event-subtitle"
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="event-media" className={labelClass}>Picture or Video embedded</label>
          <div className="flex gap-2">
            <input
              id="event-media"
              type="text"
              value={media}
              onChange={(e) => setMedia(e.target.value)}
              placeholder="Image URL, video URL (.mp4) or YouTube / Vimeo link"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Upload picture
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUpload(f);
                e.target.value = '';
              }}
            />
          </div>
          {media.trim() ? (
            <div className="mt-2 max-w-xs overflow-hidden rounded-lg border border-gray-200">
              <EventMedia media={media} mode="player" className="h-40" />
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 sm:grid-cols-3">
        <div>
          <label htmlFor="event-max" className={labelClass}>Number max of participants</label>
          <input
            id="event-max"
            type="number"
            min={0}
            step={1}
            value={maxParticipants}
            onChange={(e) => setMaxParticipants(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="event-cost" className={labelClass}>Cost</label>
          <input
            id="event-cost"
            type="text"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            placeholder="e.g. 25 EUR, Free"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="event-ticket" className={labelClass}>Date expiration to purchase ticket</label>
          <input
            id="event-ticket"
            type="date"
            value={ticketExpiresAt}
            onChange={(e) => setTicketExpiresAt(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={() => setShowSettingsModal(true)}
          className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 shadow-sm hover:border-gray-300 hover:bg-gray-50"
        >
          <Settings className="h-5 w-5 text-gray-500" />
          Who will see the event
        </button>
      </div>

      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

      <div className="mt-6 flex items-center justify-center gap-6">
        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={saving || uploading}
          className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 font-medium text-white hover:bg-cyan-700 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-gray-300 bg-white px-4 py-2 font-medium text-gray-700 hover:bg-gray-50"
        >
          Cancel
        </button>
      </div>

      <NewsSettingModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        initialSettings={visibility}
        onSave={(s) => setVisibility(s)}
        onDeleteSettings={() => setVisibility(defaultSettings)}
        options={settingsOptions}
        title="Event Setting"
      />
    </div>
  );
}
