'use client';

import { useState, useCallback, useEffect } from 'react';
import { Settings } from 'lucide-react';
import NewsSettingModal, {
  type OgpVisibilitySettings,
  defaultSettings,
} from './NewsSettingModal';
import { ALL_LANGUAGES } from '@/constants/language.constants';
import { joinLanguageCodes, parseLanguageCodes } from '@/lib/ogpLanguageCodes';
import MultiLanguageSelect from './MultiLanguageSelect';
import {
  MUSICAL_GENRES,
  MUSIC_REGISTRATION_TYPES,
} from '@/constants/musicGenres.constants';
import {
  EXERCISE_OGP_TYPOLOGIES,
  EXERCISE_OGP_TYPOLOGY_SINGLE,
} from '@/constants/exerciseLibrary.constants';
import { SECTION_EXERCISE_MUSCLE_GROUPS } from '@/constants/sectionExercise.constants';
import RichTextEditor from '@/components/settings/RichTextEditor';
import { hasRichTextContent } from '@/utils/richTextTranslation';


export interface OGPData {
  title: string | null;
  image: string | null;
  description: string | null;
  url: string;
  siteName?: string | null;
  type?: string | null;
}

export type OgpVisibilitySettingsExport = OgpVisibilitySettings;

export type MusicOgpFormMeta = {
  artist?: string | null;
  musicTitle?: string | null;
  musicalGenre?: string | null;
  registrationType?: string | null;
  isFavourite?: boolean;
  typology?: string | null;
  sportEquipment?: string | null;
};

/** Prefill values when editing an existing OGP (Music pencil → Add Music modal). */
export type OGPFormInitialValues = {
  url?: string;
  description?: string;
  languageCode?: string | null;
  artist?: string | null;
  musicTitle?: string | null;
  musicalGenre?: string | null;
  registrationType?: string | null;
  typology?: string | null;
  /** Exercise OGP: optional main-area value (Machines → Main area list). */
  sportEquipment?: string | null;
  visibility?: OgpVisibilitySettings;
  /** OGP News edit: current topic (shown in the Topic select when `topicOptions` is set). */
  topic?: string | null;
  /** Existing OGP preview (title/image/description/url) so Save works without re-fetch. */
  og?: OGPData | null;
};

interface OGPFormProps {
  onPastedArticle: (
    data: OGPData & {
      customDescription?: string;
      visibility?: OgpVisibilitySettings;
      languageCode?: string | null;
      musicalGenre?: string | null;
      artist?: string | null;
      musicTitle?: string | null;
      registrationType?: string | null;
      typology?: string | null;
      sportEquipment?: string | null;
      isFavourite?: boolean;
      /** Set only when `topicOptions` is given (edit mode with Topic select). */
      topic?: string;
    }
  ) => void;
  onSaveTyped?: (
    description: string,
    musicalGenre?: string | null,
    meta?: MusicOgpFormMeta
  ) => void;
  onCancel?: () => void;
  /** Music modal: Artist / Title / Genre / Registration. Exercise: Typology. */
  variant?: 'news' | 'music' | 'exercise';
  /** Controlled value: whether "Put in my favourites" is checked (managed by parent). */
  isFavourite?: boolean;
  /** When set, form opens prefilled for editing an existing entry. */
  initialValues?: OGPFormInitialValues | null;
  /**
   * Club OGP News: show audience radios in News Setting
   * (Only me / club members / members + filters).
   */
  showClubAudienceRadios?: boolean;
  /**
   * When set, a "Topic" select is shown at the top of the form (OGP News edit),
   * and the chosen topic is passed to `onPastedArticle`.
   */
  topicOptions?: string[];
}

function defaultVisibility(showClubAudienceRadios: boolean): OgpVisibilitySettings {
  return showClubAudienceRadios
    ? { ...defaultSettings, clubAudienceMode: 'me-and-club-members' }
    : defaultSettings;
}

export default function OGPForm({
  onPastedArticle,
  onSaveTyped,
  onCancel,
  variant = 'news',
  isFavourite = false,
  initialValues = null,
  showClubAudienceRadios = false,
  topicOptions,
}: OGPFormProps) {
  const isMusic = variant === 'music';
  const isExercise = variant === 'exercise';
  const [url, setUrl] = useState(() => initialValues?.url ?? '');
  const [description, setDescription] = useState(() => initialValues?.description ?? '');
  const showTopicSelect = Array.isArray(topicOptions) && topicOptions.length > 0;
  const [topic, setTopic] = useState(
    () => initialValues?.topic?.trim() || topicOptions?.[0] || ''
  );
  const [languageCode, setLanguageCode] = useState<string>(() => initialValues?.languageCode ?? '');
  const [artist, setArtist] = useState(() => initialValues?.artist ?? '');
  const [musicTitle, setMusicTitle] = useState(() => initialValues?.musicTitle ?? '');
  const [musicalGenre, setMusicalGenre] = useState(() => initialValues?.musicalGenre ?? '');
  const [registrationType, setRegistrationType] = useState(
    () => initialValues?.registrationType ?? ''
  );
  const [typology, setTypology] = useState(
    () => initialValues?.typology?.trim() || (isExercise ? EXERCISE_OGP_TYPOLOGY_SINGLE : '')
  );
  const [sportEquipment, setSportEquipment] = useState(
    () => initialValues?.sportEquipment?.trim() || ''
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Music: "Musical genre" and "Type of registration" are mandatory.
  const [musicFieldErrors, setMusicFieldErrors] = useState<{
    genre?: boolean;
    registrationType?: boolean;
  }>({});
  const [fetchedOg, setFetchedOg] = useState<OGPData | null>(() => {
    if (initialValues?.og) return initialValues.og;
    if (initialValues?.url) {
      return {
        title: initialValues.musicTitle ?? null,
        image: null,
        description: null,
        url: initialValues.url,
      };
    }
    return null;
  });
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [visibility, setVisibility] = useState<OgpVisibilitySettings>(
    () => initialValues?.visibility ?? defaultVisibility(showClubAudienceRadios)
  );
  const [settingsOptions, setSettingsOptions] = useState<{
    userTypes: { value: string; label: string }[];
    countries: string[];
    languages: { value: string; label: string }[];
    sports: { value: string; label: string }[];
  } | null>(null);

  useEffect(() => {
    if (showSettingsModal && (!settingsOptions || !Array.isArray(settingsOptions.sports))) {
      const empty = { userTypes: [], countries: [], languages: [], sports: [] };
      const token =
        typeof window !== 'undefined'
          ? localStorage.getItem('token') || localStorage.getItem('adminToken')
          : null;
      const headers: HeadersInit = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };
      fetch('/api/news/ogp-settings-options', { headers })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) {
            setSettingsOptions(empty);
            return;
          }
          setSettingsOptions({
            userTypes: data.userTypes ?? [],
            countries: data.countries ?? [],
            languages: data.languages ?? [],
            sports: data.sports ?? [],
          });
        })
        .catch(() => setSettingsOptions(empty));
    }
  }, [showSettingsModal, settingsOptions]);

  const fetchOGP = useCallback(async (urlToFetch: string) => {
    if (!urlToFetch.trim()) return;
    setLoading(true);
    setError(null);
    setFetchedOg(null);
    try {
      const token =
        typeof window !== 'undefined'
          ? localStorage.getItem('token') || localStorage.getItem('adminToken')
          : null;
      const res = await fetch(`/api/ogp?url=${encodeURIComponent(urlToFetch.trim())}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to fetch link preview');
        return;
      }
      setFetchedOg({
        title: data.title,
        image: data.image,
        description: data.description,
        url: data.url || urlToFetch,
        siteName: data.siteName,
        type: data.type,
      });
    } catch (e) {
      setError('Failed to fetch link preview');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleUrlBlur = () => {
    if (url.trim()) fetchOGP(url);
  };

  const resetMusicFields = () => {
    setArtist('');
    setMusicTitle('');
    setMusicalGenre('');
    setRegistrationType('');
    setMusicFieldErrors({});
  };

  const resetExerciseFields = () => {
    setTypology(EXERCISE_OGP_TYPOLOGY_SINGLE);
    setSportEquipment('');
  };

  const handleSave = () => {
    if (isMusic) {
      const missing = {
        genre: !musicalGenre.trim(),
        registrationType: !registrationType.trim(),
      };
      if (missing.genre || missing.registrationType) {
        setMusicFieldErrors(missing);
        document
          .getElementById(missing.genre ? 'music-genre' : 'music-registration-type')
          ?.focus();
        return;
      }
    }
    const genreToSave = isMusic && musicalGenre.trim() ? musicalGenre.trim() : null;
    const artistToSave = isMusic && artist.trim() ? artist.trim() : null;
    const musicTitleToSave = isMusic && musicTitle.trim() ? musicTitle.trim() : null;
    const registrationTypeToSave =
      isMusic && registrationType.trim() ? registrationType.trim() : null;
    const typologyToSave = isExercise
      ? typology.trim() || EXERCISE_OGP_TYPOLOGY_SINGLE
      : null;
    const sportEquipmentToSave = isExercise && sportEquipment.trim() ? sportEquipment.trim() : null;
    const descriptionToSave = hasRichTextContent(description) ? description.trim() : '';
    if (fetchedOg) {
      onPastedArticle({
        ...fetchedOg,
        customDescription: descriptionToSave || undefined,
        visibility,
        languageCode: languageCode || undefined,
        musicalGenre: genreToSave,
        artist: artistToSave,
        musicTitle: musicTitleToSave,
        registrationType: registrationTypeToSave,
        typology: typologyToSave,
        sportEquipment: sportEquipmentToSave,
        isFavourite: isMusic ? isFavourite : undefined,
        ...(showTopicSelect && topic.trim() ? { topic: topic.trim() } : {}),
      });
      setUrl('');
      setDescription('');
      setLanguageCode('');
      setFetchedOg(null);
      setError(null);
      setVisibility(defaultVisibility(showClubAudienceRadios));
      if (isMusic) resetMusicFields();
      if (isExercise) resetExerciseFields();
    } else if (descriptionToSave && onSaveTyped) {
      onSaveTyped(descriptionToSave, genreToSave, {
        artist: artistToSave,
        musicTitle: musicTitleToSave,
        musicalGenre: genreToSave,
        registrationType: registrationTypeToSave,
        typology: typologyToSave,
        sportEquipment: sportEquipmentToSave,
        isFavourite: isMusic ? isFavourite : undefined,
      });
      setDescription('');
      if (isMusic) resetMusicFields();
      if (isExercise) resetExerciseFields();
    }
  };

  const handleCancel = () => {
    setUrl('');
    setDescription('');
    setFetchedOg(null);
    setError(null);
    if (isMusic) resetMusicFields();
    if (isExercise) resetExerciseFields();
    onCancel?.();
  };

  const visibilityLabel = isMusic ? 'Who will see the music' : 'Who will see the article';

  const fieldSelectClass =
    'w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500';
  const fieldInputClass =
    'w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 placeholder-gray-400 focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500';

  return (
    <div
      className={
        isMusic || isExercise
          ? 'bg-white'
          : 'bg-white rounded-xl border border-gray-200 shadow-sm p-6'
      }
    >
      <p className="text-xs text-gray-500 mb-4">
        Once pasted, the Open Graph protocol will show the URL with title, image, and short
        description in the list of articles (column &quot;Pasted&quot;). All other entries will
        appear in the column &quot;Typed&quot;.
      </p>

      {showTopicSelect && (
        <div className="mb-4">
          <label htmlFor="ogp-form-topic" className="block text-sm font-medium text-gray-700 mb-1">
            Topic
          </label>
          <select
            id="ogp-form-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className={fieldSelectClass}
          >
            {topic && !topicOptions!.includes(topic) && <option value={topic}>{topic}</option>}
            {topicOptions!.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* URL input */}
      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Paste here your URL
        </label>
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onBlur={handleUrlBlur}
          placeholder="https://..."
          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500"
        />
        {loading && (
          <p className="mt-1 text-sm text-gray-500">Fetching link preview...</p>
        )}
        {error && (
          <p className="mt-1 text-sm text-red-600">{error}</p>
        )}
        {fetchedOg && !error && (
          <div className="mt-2 p-4 bg-white rounded-lg border-2 border-gray-200">
            {fetchedOg.title && (
              <p className="font-bold text-gray-900 text-base mb-3">{fetchedOg.title}</p>
            )}
            <div className="flex gap-3 items-start">
              {fetchedOg.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={fetchedOg.image}
                  alt=""
                  className="flex-shrink-0 w-24 h-24 sm:w-28 sm:h-28 object-cover rounded border border-gray-200"
                />
              )}
              {fetchedOg.description && (
                <p className="text-sm text-gray-600 flex-1 min-w-0 line-clamp-4">
                  {fetchedOg.description}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {isExercise && (
        <div className="mb-4 rounded-xl bg-gray-100 border border-gray-200 p-4">
          <div className="flex items-center gap-3">
            <label
              htmlFor="exercise-typology"
              className="w-[7.5rem] shrink-0 text-sm font-medium text-gray-700"
            >
              Typology
            </label>
            <select
              id="exercise-typology"
              value={typology}
              onChange={(e) => setTypology(e.target.value)}
              className={fieldSelectClass}
              aria-label="Typology"
            >
              {EXERCISE_OGP_TYPOLOGIES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {isMusic && (
        <>
          {/* Artist / Title — free-text fields saved with the music entry */}
          <div className="mb-4 rounded-xl bg-gray-100 border border-gray-200 p-4">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <label htmlFor="music-artist" className="w-16 shrink-0 text-sm font-medium text-gray-700">
                  Artist
                </label>
                <input
                  id="music-artist"
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  className={fieldInputClass}
                  placeholder="Artist name"
                  aria-label="Artist"
                  autoComplete="off"
                />
              </div>
              <div className="flex items-center gap-3">
                <label htmlFor="music-title" className="w-16 shrink-0 text-sm font-medium text-gray-700">
                  Title
                </label>
                <input
                  id="music-title"
                  type="text"
                  value={musicTitle}
                  onChange={(e) => setMusicTitle(e.target.value)}
                  className={fieldInputClass}
                  placeholder="Song / track title"
                  aria-label="Title"
                  autoComplete="off"
                />
              </div>
            </div>
          </div>

          {/* Musical genre / Type of registration */}
          <div className="mb-4 rounded-xl bg-gray-100 border border-gray-200 p-4">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <label
                  htmlFor="music-genre"
                  className="w-[7.5rem] shrink-0 text-sm font-medium text-gray-700"
                >
                  Musical genre <span className="text-red-600" aria-hidden="true">*</span>
                </label>
                <select
                  id="music-genre"
                  value={musicalGenre}
                  onChange={(e) => {
                    setMusicalGenre(e.target.value);
                    if (e.target.value) setMusicFieldErrors((prev) => ({ ...prev, genre: false }));
                  }}
                  className={`${fieldSelectClass}${musicFieldErrors.genre ? ' !border-red-500 ring-1 ring-red-500' : ''}`}
                  aria-label="Musical genre"
                  required
                  aria-required="true"
                  aria-invalid={musicFieldErrors.genre ? true : undefined}
                >
                  <option value=""></option>
                  {MUSICAL_GENRES.map((genre) => (
                    <option key={genre} value={genre}>
                      {genre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-3">
                <label
                  htmlFor="music-registration-type"
                  className="w-[7.5rem] shrink-0 text-sm font-medium text-gray-700"
                >
                  Type of registration <span className="text-red-600" aria-hidden="true">*</span>
                </label>
                <select
                  id="music-registration-type"
                  value={registrationType}
                  onChange={(e) => {
                    setRegistrationType(e.target.value);
                    if (e.target.value)
                      setMusicFieldErrors((prev) => ({ ...prev, registrationType: false }));
                  }}
                  className={`${fieldSelectClass}${musicFieldErrors.registrationType ? ' !border-red-500 ring-1 ring-red-500' : ''}`}
                  aria-label="Type of registration"
                  required
                  aria-required="true"
                  aria-invalid={musicFieldErrors.registrationType ? true : undefined}
                >
                  <option value=""></option>
                  {MUSIC_REGISTRATION_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>
              {(musicFieldErrors.genre || musicFieldErrors.registrationType) && (
                <p className="text-sm text-red-600" role="alert">
                  {musicFieldErrors.genre && musicFieldErrors.registrationType
                    ? 'Please select the musical genre and the type of registration.'
                    : musicFieldErrors.genre
                      ? 'Please select the musical genre.'
                      : 'Please select the type of registration.'}
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {/* Description */}
      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Type here a brief description...
        </label>
        <RichTextEditor
          value={description}
          onChange={setDescription}
          placeholder="Brief description..."
          minHeight="120px"
          resizable
        />
      </div>

      {isExercise && (
        <div className="mb-4 rounded-xl bg-gray-100 border border-gray-200 p-4">
          <label
            htmlFor="exercise-sport-equipment"
            className="block text-sm font-medium text-gray-700 mb-1.5"
          >
            Select sport equipment or leave blank
          </label>
          <select
            id="exercise-sport-equipment"
            value={sportEquipment}
            onChange={(e) => setSportEquipment(e.target.value)}
            className={fieldSelectClass}
            aria-label="Select sport equipment or leave blank"
          >
            <option value=""></option>
            {sportEquipment &&
              !(SECTION_EXERCISE_MUSCLE_GROUPS as readonly string[]).includes(sportEquipment) && (
                <option value={sportEquipment}>{sportEquipment} (legacy)</option>
              )}
            {SECTION_EXERCISE_MUSCLE_GROUPS.map((group) => (
              <option key={group} value={group}>
                {group}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Language + Visibility */}
      <div className="mb-6 rounded-xl bg-gray-50 border border-gray-100 p-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6">
          <div className="flex-1 min-w-0">
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              {isMusic ? 'Languages used' : 'Language used'}
            </label>
            {isMusic ? (
              // Music: several languages (instrumental / ambient music is not tied to one language).
              <MultiLanguageSelect
                value={parseLanguageCodes(languageCode)}
                onChange={(codes) => setLanguageCode(joinLanguageCodes(codes) ?? '')}
                ariaLabel="Languages used in the music"
              />
            ) : (
            <select
              value={languageCode}
              onChange={(e) => setLanguageCode(e.target.value)}
              className="w-full min-w-[160px] max-w-sm px-3 py-2.5 border border-gray-200 rounded-lg bg-white text-gray-900 shadow-sm focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 transition-shadow"
              aria-label="Language used in the article"
            >
              <option value="">Select language</option>
              {ALL_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
            )}
          </div>
          <div className="shrink-0 pt-0.5">
            <label className="block text-sm font-medium text-gray-700 mb-1.5 sm:sr-only">Visibility</label>
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg border border-gray-200 bg-white text-gray-700 shadow-sm hover:bg-gray-50 hover:border-gray-300 transition-colors font-medium text-sm"
              title={visibilityLabel}
              aria-label={visibilityLabel}
            >
              <Settings className="w-5 h-5 text-gray-500" />
              <span>{visibilityLabel}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Actions: Save, Cancel */}
      <div className="flex gap-6 mt-6 justify-center items-center">
        <button
          type="button"
          onClick={handleSave}
          className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-medium transition-colors"
        >
          Save
        </button>
        <button
          type="button"
          onClick={handleCancel}
          className="px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 font-medium transition-colors"
        >
          Cancel
        </button>
      </div>

      <NewsSettingModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        initialSettings={visibility}
        onSave={(s) => setVisibility(s)}
        onDeleteSettings={() => setVisibility(defaultVisibility(showClubAudienceRadios))}
        options={settingsOptions}
        title={isMusic ? 'Music Setting' : isExercise ? 'OGP Exercise Setting' : 'OGP News Setting'}
        showClubAudienceRadios={showClubAudienceRadios}
      />
    </div>
  );
}
