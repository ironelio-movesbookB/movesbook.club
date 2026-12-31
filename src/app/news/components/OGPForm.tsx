'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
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
  isExerciseOgpPlaylistTypology,
} from '@/constants/exerciseLibrary.constants';
import {
  embedPageUrl,
  embedThumbnail,
  isUnsafeLink,
  normalizeWebUrl,
  type ExerciseMediaDetails,
} from '@/lib/exercises/exerciseMedia';
import {
  ExercisePicturesFields,
  ExerciseSourceRadios,
  ExerciseVideoFields,
  exerciseEmbedUrl,
  exerciseMediaFromForm,
  initialExerciseFormState,
  initialExerciseUrl,
  mergeExerciseTexts,
  type ExerciseFormState,
} from '@/components/exercises/ExerciseOgpFormFields';
import ExerciseLanguageFields from '@/components/exercises/ExerciseLanguageFields';
import { pickExerciseText } from '@/lib/exercises/exerciseTexts';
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
  /** Exercise OGP: type of equipment. */
  sportEquipment?: string | null;
  /** Exercise OGP: video source, pictures, info page. */
  exercise?: ExerciseMediaDetails | null;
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
      /** Exercise variant only. */
      exercise?: ExerciseMediaDetails | null;
      /** Set only when `topicOptions` is given (edit mode with Topic select). */
      topic?: string;
    }
  ) => void | Promise<void>;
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
  /** Admin panel: uploads use the admin session. */
  adminContext?: boolean;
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
  adminContext = false,
}: OGPFormProps) {
  const isMusic = variant === 'music';
  const isExercise = variant === 'exercise';
  const [url, setUrl] = useState(() =>
    isExercise
      ? initialExerciseUrl(initialValues?.url ?? '', initialValues?.exercise)
      : (initialValues?.url ?? '')
  );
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
  const [exercise, setExercise] = useState<ExerciseFormState>(() =>
    initialExerciseFormState(
      initialValues?.exercise,
      initialValues?.og?.image,
      initialValues?.description,
      initialValues?.languageCode
    )
  );
  const patchExercise = useCallback(
    (patch: Partial<ExerciseFormState> | ((state: ExerciseFormState) => Partial<ExerciseFormState>)) =>
      setExercise((prev) => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) })),
    []
  );
  /** Title / image / description of the page of the embedded video. */
  const [embedOg, setEmbedOg] = useState<OGPData | null>(() =>
    initialValues?.exercise?.mediaType === 'embed' ? (initialValues.og ?? null) : null
  );
  const embedOgFor = useRef<string | null>(
    initialValues?.exercise?.mediaType === 'embed' ? initialValues.exercise.videoUrl : null
  );
  const [embedLoading, setEmbedLoading] = useState(false);
  const [uploads, setUploads] = useState(0);
  const handleUploading = useCallback((delta: 1 | -1) => setUploads((n) => n + delta), []);
  const [translating, setTranslating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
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

  // Exercise "Embed video": preview of the video page (title, picture, description).
  const embedUrl = isExercise ? exerciseEmbedUrl(exercise) : null;
  useEffect(() => {
    if (!embedUrl || embedOgFor.current === embedUrl) return;
    let active = true;
    const page = embedPageUrl(embedUrl);
    embedOgFor.current = null;
    setEmbedOg(null);
    setEmbedLoading(true);
    const timer = setTimeout(async () => {
      let data: Partial<OGPData> = {};
      try {
        const token = localStorage.getItem('token') || localStorage.getItem('adminToken');
        const res = await fetch(`/api/ogp?url=${encodeURIComponent(page)}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) data = await res.json();
      } catch {
        // No preview: the video still plays; the name typed by the user is used as title.
      }
      if (!active) return;
      embedOgFor.current = embedUrl;
      setEmbedOg({
        title: data.title ?? null,
        image: data.image ?? embedThumbnail(embedUrl),
        description: data.description ?? null,
        url: page,
        siteName: data.siteName ?? null,
        type: data.type ?? null,
      });
      setEmbedLoading(false);
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
      setEmbedLoading(false);
    };
  }, [embedUrl]);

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

  const handleSaveExercise = async () => {
    setSaveError(null);
    const result = exerciseMediaFromForm(exercise);
    if ('error' in result) {
      setSaveError(result.error);
      return;
    }
    const { media } = result;
    // Main description (lists, groups, search): English, otherwise the first language written.
    const text = pickExerciseText(media.translations, 'description', 'en')?.text ?? '';
    const typedUrl = url.trim() ? normalizeWebUrl(url) : null;
    if (url.trim() && !typedUrl) {
      setSaveError('The URL is not valid.');
      return;
    }

    let og: OGPData;
    if (media.mediaType === 'url') {
      if (!typedUrl) {
        // Only a description: goes to the "Typed" column, as before.
        const onlyText = !media.exerciseName && !media.startPicture && !media.endPicture && !media.infoPageUrl;
        if (text && onlyText && onSaveTyped) onSaveTyped(text, null, { typology, sportEquipment });
        else setSaveError('Paste the URL, load a local video or embed a video.');
        return;
      }
      if (!fetchedOg && !media.exerciseName) {
        setSaveError('No preview found for this URL. Type the title to save it anyway.');
        return;
      }
      og = fetchedOg ?? { title: media.exerciseName, image: null, description: null, url: typedUrl };
      if (isUnsafeLink(og.url)) og = { ...og, url: typedUrl };
    } else {
      const page = typedUrl ? fetchedOg : null;
      const isLocal = media.mediaType === 'local';
      const video = isLocal ? null : embedOg;
      const title = isLocal ? media.exerciseName : (video?.title ?? media.exerciseName ?? page?.title);
      if (!title) {
        setSaveError('Type the title.');
        return;
      }
      og = {
        title,
        image: (isLocal ? exercise.localCover : video?.image) ?? media.startPicture ?? page?.image ?? null,
        description: video?.description ?? page?.description ?? null,
        // "Page linked": the URL typed by the user, otherwise the video itself.
        url: typedUrl ?? (isLocal ? media.videoUrl! : embedPageUrl(media.videoUrl!)),
        siteName: video?.siteName ?? page?.siteName ?? null,
        type: video?.type ?? page?.type ?? null,
      };
    }

    setSaving(true);
    try {
      await onPastedArticle({
        ...og,
        image: og.image ?? media.startPicture,
        customDescription: text || undefined,
        visibility,
        languageCode: languageCode || undefined,
        typology: typology.trim() || EXERCISE_OGP_TYPOLOGY_SINGLE,
        sportEquipment: sportEquipment.trim() || null,
        exercise: media,
        ...(showTopicSelect && topic.trim() ? { topic: topic.trim() } : {}),
      });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save the exercise');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => {
    if (isExercise) {
      void handleSaveExercise();
      return;
    }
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
    } else if (descriptionToSave && onSaveTyped) {
      onSaveTyped(descriptionToSave, genreToSave, {
        artist: artistToSave,
        musicTitle: musicTitleToSave,
        musicalGenre: genreToSave,
        registrationType: registrationTypeToSave,
        isFavourite: isMusic ? isFavourite : undefined,
      });
      setDescription('');
      if (isMusic) resetMusicFields();
    }
  };

  const handleCancel = () => {
    setUrl('');
    setDescription('');
    setFetchedOg(null);
    setError(null);
    if (isMusic) resetMusicFields();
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

      {isExercise && (
        <ExerciseLanguageFields
          language={exercise.language}
          onLanguage={(language) => patchExercise({ language })}
          translations={exercise.translations}
          onTexts={(patch) => patchExercise(mergeExerciseTexts(patch))}
          equipment={sportEquipment}
          onEquipment={setSportEquipment}
          titleLabel={isExerciseOgpPlaylistTypology(typology) ? 'Title of the group of exercises' : 'Title'}
          titleHint={
            isExerciseOgpPlaylistTypology(typology)
              ? 'Title for the group of exercises'
              : exercise.mediaType === 'local'
                ? 'Name of the exercise'
                : 'Name of the exercise (blank = title of the page)'
          }
          onTranslating={setTranslating}
        />
      )}

      {isExercise && <ExerciseSourceRadios state={exercise} onChange={patchExercise} />}

      {/* URL input */}
      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Paste here your URL
          {isExercise && exercise.mediaType !== 'url' ? (
            <span className="font-normal text-gray-500"> (optional: page linked to the video)</span>
          ) : null}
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
        <>
          <ExerciseVideoFields
            state={exercise}
            onChange={patchExercise}
            adminContext={adminContext}
            onUploading={handleUploading}
            preview={
              embedLoading ? (
                <p className="mt-1 text-sm text-gray-500">Fetching video preview...</p>
              ) : embedUrl && embedOg?.title ? (
                <div className="mt-2 rounded-lg border border-gray-200 bg-white p-3">
                  <p className="mb-2 truncate text-sm font-bold text-gray-900">{embedOg.title}</p>
                  <div className="flex items-start gap-3">
                    {embedOg.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={embedOg.image}
                        alt=""
                        className="h-16 w-20 shrink-0 rounded border border-gray-200 object-cover"
                      />
                    )}
                    <p className="line-clamp-3 min-w-0 flex-1 text-xs text-gray-600">{embedOg.description}</p>
                  </div>
                </div>
              ) : null
            }
          />
        </>
      )}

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

      {isExercise && (
        <>
          <ExercisePicturesFields
            state={exercise}
            onChange={patchExercise}
            adminContext={adminContext}
            onUploading={handleUploading}
          />
        </>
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

      {/* Description (exercises: inside the language toolbar) */}
      {!isExercise && (
        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-2">Type here a brief description...</label>
          <RichTextEditor
            value={description}
            onChange={setDescription}
            placeholder="Brief description..."
            minHeight="120px"
            resizable
          />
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

      {saveError && (
        <p className="text-center text-sm text-red-600" role="alert">
          {saveError}
        </p>
      )}

      {/* Actions: Save, Cancel */}
      <div className="flex gap-6 mt-6 justify-center items-center">
        <button
          type="button"
          onClick={handleSave}
          disabled={isExercise && (saving || translating || uploads > 0 || loading || embedLoading)}
          className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {saving ? 'Saving…' : 'Save'}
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
