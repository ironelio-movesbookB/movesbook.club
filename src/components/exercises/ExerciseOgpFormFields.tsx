'use client';

/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from 'react';
import { ImageIcon, Loader2, Upload } from 'lucide-react';
import {
  embedCodeFromUrl,
  embedPageUrl,
  embedUrlFromCode,
  normalizeWebUrl,
  type ExerciseMediaDetails,
  type ExerciseMediaType,
} from '@/lib/exercises/exerciseMedia';
import {
  cleanExerciseTranslations,
  normalizeExerciseLanguage,
  pickExerciseText,
  type ExerciseText,
  type ExerciseTranslations,
} from '@/lib/exercises/exerciseTexts';
import {
  EXERCISE_PICTURE_ACCEPT,
  EXERCISE_VIDEO_ACCEPT,
  uploadExercisePicture,
  uploadExerciseVideo,
} from '@/lib/exercises/exerciseUploadClient';
import ExercisePicturesPlayer from './ExercisePicturesPlayer';
import ExerciseVideoPlayer from './ExerciseVideoPlayer';

/** Exercise part of the Add / Edit OGP exercise form. */
export type ExerciseFormState = {
  mediaType: ExerciseMediaType;
  embedCode: string;
  localVideoUrl: string | null;
  /** Frame of the uploaded video, used as picture in the list. */
  localCover: string | null;
  /** Title and description per language. */
  translations: ExerciseTranslations;
  /** Language open in the toolbar. */
  language: string;
  startPicture: string | null;
  endPicture: string | null;
  infoPageUrl: string;
};

/**
 * Saved texts. Exercises older than the language toolbar have one name and one description:
 * they go in their "Language used" (English when it was not selected).
 */
function initialTranslations(
  media?: ExerciseMediaDetails | null,
  description?: string,
  languageCode?: string | null
): ExerciseTranslations {
  if (media && Object.keys(media.translations).length > 0) return media.translations;
  return cleanExerciseTranslations({
    [normalizeExerciseLanguage(languageCode) ?? 'en']: { title: media?.exerciseName ?? '', description },
  });
}

export function initialExerciseFormState(
  media?: ExerciseMediaDetails | null,
  image?: string | null,
  description?: string,
  languageCode?: string | null
): ExerciseFormState {
  const local = media?.mediaType === 'local';
  const translations = initialTranslations(media, description, languageCode);
  return {
    mediaType: media?.mediaType ?? 'url',
    embedCode: media?.mediaType === 'embed' && media.videoUrl ? embedCodeFromUrl(media.videoUrl) : '',
    localVideoUrl: local ? media.videoUrl : null,
    localCover: local ? (image ?? null) : null,
    translations,
    language: ['en', 'it', ...Object.keys(translations)].find((code) => translations[code]) ?? 'en',
    startPicture: media?.startPicture ?? null,
    endPicture: media?.endPicture ?? null,
    infoPageUrl: media?.infoPageUrl ?? '',
  };
}

/** State update merging title / description into the latest texts of each language. */
export function mergeExerciseTexts(patch: Record<string, Partial<ExerciseText>>) {
  return (state: ExerciseFormState): Partial<ExerciseFormState> => {
    const translations = { ...state.translations };
    for (const [code, text] of Object.entries(patch)) {
      translations[code] = { ...(translations[code] ?? { title: '', description: '' }), ...text };
    }
    return { translations };
  };
}

/** URL typed by the user: empty when `url` was only derived from the video itself. */
export function initialExerciseUrl(url: string, media?: ExerciseMediaDetails | null): string {
  if (!media?.videoUrl) return url;
  return url === media.videoUrl || url === embedPageUrl(media.videoUrl) ? '' : url;
}

function ownHost(): string | null {
  return typeof window === 'undefined' ? null : window.location.host;
}

export function exerciseEmbedUrl(state: ExerciseFormState): string | null {
  return state.mediaType === 'embed' ? embedUrlFromCode(state.embedCode, ownHost()) : null;
}

/** Values to save, or the message to show when something is missing. */
export function exerciseMediaFromForm(state: ExerciseFormState): { media: ExerciseMediaDetails } | { error: string } {
  const videoUrl =
    state.mediaType === 'embed'
      ? exerciseEmbedUrl(state)
      : state.mediaType === 'local'
        ? state.localVideoUrl
        : null;
  if (state.mediaType === 'embed' && !videoUrl) {
    return { error: 'Paste a valid embed code (<iframe src="https://…"></iframe>).' };
  }
  if (state.mediaType === 'local' && !videoUrl) {
    return { error: 'Load a video from your device first.' };
  }
  const infoPageUrl = normalizeWebUrl(state.infoPageUrl);
  if (state.infoPageUrl.trim() && !infoPageUrl) {
    return { error: 'The URL of the info page is not valid.' };
  }
  const translations = cleanExerciseTranslations(state.translations);
  return {
    media: {
      mediaType: state.mediaType,
      videoUrl,
      exerciseName: pickExerciseText(translations, 'title', 'en')?.text ?? null,
      translations,
      startPicture: state.startPicture,
      endPicture: state.endPicture,
      infoPageUrl,
    },
  };
}

type FieldsProps = {
  state: ExerciseFormState;
  onChange: (
    patch: Partial<ExerciseFormState> | ((state: ExerciseFormState) => Partial<ExerciseFormState>)
  ) => void;
  adminContext: boolean;
  /** Called with +1 / -1 while a file is being uploaded (Save waits for it). */
  onUploading: (delta: 1 | -1) => void;
};

const SOURCES: { value: ExerciseMediaType; label: string }[] = [
  { value: 'url', label: 'URL' },
  { value: 'local', label: 'Local' },
  { value: 'embed', label: 'Embed video' },
];

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 placeholder-gray-400 focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500';

export function ExerciseSourceRadios({ state, onChange }: Pick<FieldsProps, 'state' | 'onChange'>) {
  return (
    <div className="mb-3 flex flex-wrap gap-6 text-sm text-gray-800" role="radiogroup" aria-label="Video source">
      {SOURCES.map(({ value, label }) => (
        <label key={value} className="flex cursor-pointer items-center gap-1.5">
          <input
            type="radio"
            name="exercise-media-type"
            checked={state.mediaType === value}
            onChange={() => onChange({ mediaType: value })}
            className="h-4 w-4 text-blue-600 focus:ring-blue-500"
          />
          {label}
        </label>
      ))}
    </div>
  );
}

/** Embed code or local file, with the player next to it. `preview`: OGP card of the embedded video. */
export function ExerciseVideoFields({
  state,
  onChange,
  adminContext,
  onUploading,
  preview,
}: FieldsProps & { preview?: React.ReactNode }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (state.mediaType === 'url') return null;

  const isEmbed = state.mediaType === 'embed';
  const videoUrl = isEmbed ? exerciseEmbedUrl(state) : state.localVideoUrl;

  const loadVideo = async (file: File) => {
    setBusy(true);
    setError(null);
    onUploading(1);
    try {
      const { videoUrl: path, cover } = await uploadExerciseVideo(file, adminContext);
      const fileTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      // Latest state: the title may have been typed while the video was uploading.
      onChange((latest) => ({
        localVideoUrl: path,
        localCover: cover,
        ...(pickExerciseText(cleanExerciseTranslations(latest.translations), 'title', latest.language)
          ? {}
          : mergeExerciseTexts({ [latest.language]: { title: fileTitle } })(latest)),
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
      onUploading(-1);
    }
  };

  return (
    <div className="mb-4 grid gap-4 md:grid-cols-2">
      <div className="min-w-0">
        {isEmbed ? (
          <>
            <label htmlFor="exercise-embed-code" className="mb-1 block text-xs font-semibold text-gray-700">
              EMBED CODE
            </label>
            <textarea
              id="exercise-embed-code"
              value={state.embedCode}
              onChange={(e) => onChange({ embedCode: e.target.value.slice(0, 8000) })}
              placeholder="<iframe …></iframe>"
              spellCheck={false}
              className={`${inputClass} min-h-[100px] font-mono text-xs`}
            />
            {state.embedCode.trim() && !videoUrl ? (
              <p className="mt-1 text-sm text-red-600">
                No valid video found. Copy the code from &quot;Share → Embed&quot; of the video page.
              </p>
            ) : null}
            {preview}
          </>
        ) : (
          <>
            <span className="mb-1 block text-xs font-semibold text-gray-700">VIDEO FROM YOUR DEVICE</span>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {busy ? 'Loading…' : state.localVideoUrl ? 'Change video' : 'Load from local'}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept={EXERCISE_VIDEO_ACCEPT}
              className="hidden"
              aria-label="Video file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void loadVideo(file);
              }}
            />
            <p className="mt-2 text-xs text-gray-500">MP4 or WebM, max 80MB.</p>
            {error ? <p className="mt-1 text-sm text-red-600">{error}</p> : null}
          </>
        )}
      </div>
      <div className="overflow-hidden rounded-lg border border-gray-300 bg-[#222] pt-4">
        {videoUrl ? (
          <ExerciseVideoPlayer
            key={videoUrl}
            mediaType={isEmbed ? 'embed' : 'local'}
            videoUrl={videoUrl}
            poster={isEmbed ? null : state.localCover}
            className="aspect-video"
          />
        ) : (
          <div className="flex aspect-video items-center justify-center bg-gray-200 text-sm text-gray-500">
            Video preview
          </div>
        )}
      </div>
    </div>
  );
}

function PictureField({
  label,
  picture,
  onPicture,
  adminContext,
  onUploading,
}: Pick<FieldsProps, 'adminContext' | 'onUploading'> & {
  label: string;
  picture: string | null;
  onPicture: (picture: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (file: File) => {
    setBusy(true);
    setError(null);
    onUploading(1);
    try {
      onPicture(await uploadExercisePicture(file, adminContext));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
      onUploading(-1);
    }
  };

  const button = 'rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50';
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-sm font-medium text-gray-700">{label}</span>
      <div className="flex gap-3">
        <div className="flex h-36 w-40 shrink-0 items-center justify-center overflow-hidden border border-gray-400 bg-white">
          {busy ? (
            <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
          ) : picture ? (
            <img src={picture} alt={label} className="h-full w-full object-contain" />
          ) : (
            <ImageIcon className="h-8 w-8 text-gray-300" aria-hidden />
          )}
        </div>
        <div className="flex flex-col items-stretch gap-2">
          <button
            type="button"
            className={`${button} bg-gray-500 text-white hover:bg-gray-600`}
            disabled={busy || !!picture}
            onClick={() => inputRef.current?.click()}
          >
            Add a picture
          </button>
          <button
            type="button"
            className={`${button} bg-gray-300 text-gray-900 hover:bg-gray-400`}
            disabled={busy || !picture}
            onClick={() => inputRef.current?.click()}
          >
            Change picture
          </button>
          <button
            type="button"
            className={`${button} mt-auto bg-red-600 text-white hover:bg-red-700`}
            disabled={busy || !picture}
            onClick={() => onPicture(null)}
          >
            Remove picture
          </button>
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={EXERCISE_PICTURE_ACCEPT}
        className="hidden"
        aria-label={`${label} file`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void load(file);
        }}
      />
      {error ? <p className="mt-1 text-sm text-red-600">{error}</p> : null}
    </div>
  );
}

/** Start / end pictures with their "Player", and the URL of the info page. */
export function ExercisePicturesFields({ state, onChange, adminContext, onUploading }: FieldsProps) {
  const [playing, setPlaying] = useState(false);
  const canPlay = !!state.startPicture && !!state.endPicture;
  const showPlayer = playing && canPlay;

  return (
    <>
      <div className="mb-3 grid gap-4 md:grid-cols-2">
        <PictureField
          label="Start picture"
          picture={state.startPicture}
          onPicture={(startPicture) => onChange({ startPicture })}
          adminContext={adminContext}
          onUploading={onUploading}
        />
        <PictureField
          label="End picture"
          picture={state.endPicture}
          onPicture={(endPicture) => onChange({ endPicture })}
          adminContext={adminContext}
          onUploading={onUploading}
        />
      </div>
      <div className="mb-4 flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          disabled={!canPlay}
          title={canPlay ? undefined : 'Add the start and the end picture first'}
          className="rounded-md bg-green-600 px-8 py-1.5 text-base font-medium text-white transition-colors hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {showPlayer ? 'Stop' : 'Player'}
        </button>
        {showPlayer ? (
          <ExercisePicturesPlayer
            startPicture={state.startPicture}
            endPicture={state.endPicture}
            className="h-64 w-full max-w-md rounded-lg border border-gray-300"
          />
        ) : null}
      </div>
      <div className="mb-4">
        <div className="mb-1 flex items-center justify-between gap-3">
          <label htmlFor="exercise-info-page" className="text-sm font-medium text-gray-700">
            Paste here the URL of the page assigned to this type of exercise
          </label>
          <button
            type="button"
            onClick={() => onChange({ infoPageUrl: '' })}
            disabled={!state.infoPageUrl}
            className="text-sm font-medium text-red-600 hover:underline disabled:cursor-not-allowed disabled:opacity-40"
          >
            Remove
          </button>
        </div>
        <input
          id="exercise-info-page"
          type="url"
          value={state.infoPageUrl}
          onChange={(e) => onChange({ infoPageUrl: e.target.value })}
          placeholder="https://..."
          className={inputClass}
        />
      </div>
    </>
  );
}
