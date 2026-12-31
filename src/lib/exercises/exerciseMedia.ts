/**
 * OGP Exercises: video source, start / end pictures and info page.
 * Shared by the form, the exercise panel and the API (no server-only imports here).
 */
import {
  getEventMediaEmbedUrl,
  getEventMediaThumbnail,
  vimeoId,
  youtubeId,
} from '@/constants/events.constants';
import {
  cleanExerciseTranslations,
  oversizedExerciseDescription,
  type ExerciseTranslations,
} from '@/lib/exercises/exerciseTexts';

/** url: the linked page | local: uploaded video file | embed: iframe player (YouTube, Vimeo, …). */
export type ExerciseMediaType = 'url' | 'local' | 'embed';

export type ExerciseMediaDetails = {
  mediaType: ExerciseMediaType;
  /** local: path of the uploaded video. embed: address of the iframe. url: null. */
  videoUrl: string | null;
  /** Title of the exercise in its main language. Before `translations`: in the "Language used". */
  exerciseName: string | null;
  /** Title and description per language ({} for exercises saved before the language toolbar). */
  translations: ExerciseTranslations;
  startPicture: string | null;
  endPicture: string | null;
  infoPageUrl: string | null;
};

export const EMPTY_EXERCISE_MEDIA: ExerciseMediaDetails = {
  mediaType: 'url',
  videoUrl: null,
  exerciseName: null,
  translations: {},
  startPicture: null,
  endPicture: null,
  infoPageUrl: null,
};

/** Pictures player: delay between the start and the end picture. */
export const EXERCISE_PICTURES_DELAY_MS = 1500;

export const EXERCISE_VIDEO_MAX_BYTES = 80 * 1024 * 1024;
/** Formats every current browser can play. */
export const EXERCISE_VIDEO_MIME_EXT: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

const UPLOADED_MEDIA_PREFIX = '/api/media/uploads/';
export const EXERCISE_VIDEO_PREFIX = `${UPLOADED_MEDIA_PREFIX}exercises/`;

function cleanString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Valid http(s) address, or null. A missing scheme ("www.site.com/page") becomes https. */
export function normalizeWebUrl(value: unknown): string | null {
  const raw = cleanString(value);
  if (!raw) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`;
  try {
    const parsed = new URL(withScheme);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Embed players must be https pages of another site (never a page of Movesbook itself). */
export function normalizeEmbedUrl(value: unknown, ownHost?: string | null): string | null {
  const raw = cleanString(value);
  if (!raw) return null;
  try {
    const parsed = new URL(raw.startsWith('//') ? `https:${raw}` : raw);
    if (parsed.protocol !== 'https:') return null;
    if (ownHost && parsed.host.toLowerCase() === ownHost.toLowerCase()) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Player address from a pasted embed code. Only the iframe `src` is kept: the pasted HTML is
 * never stored or rendered, so it cannot run scripts on the pages of other users.
 * A plain YouTube / Vimeo link is accepted too.
 */
export function embedUrlFromCode(code: string, ownHost?: string | null): string | null {
  const raw = code.trim();
  if (!raw) return null;
  const src = raw.match(/<iframe\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  if (src) return normalizeEmbedUrl((src[1] ?? src[2] ?? '').replace(/&amp;/g, '&'), ownHost);
  if (raw.includes('<')) return null;
  return normalizeEmbedUrl(getEventMediaEmbedUrl(raw), ownHost);
}

/** Embed code shown when an existing exercise is edited. */
export function embedCodeFromUrl(embedUrl: string): string {
  return `<iframe src="${embedUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" allowfullscreen></iframe>`;
}

/** Public page of an embedded video (e.g. the YouTube "watch" page). */
export function embedPageUrl(embedUrl: string): string {
  const url = embedUrl.replace('youtube-nocookie.com', 'youtube.com');
  const yt = youtubeId(url);
  if (yt === 'videoseries') {
    const list = new URL(url).searchParams.get('list');
    return list ? `https://www.youtube.com/playlist?list=${encodeURIComponent(list)}` : embedUrl;
  }
  if (yt) return `https://www.youtube.com/watch?v=${yt}`;
  const vimeo = vimeoId(url);
  return vimeo ? `https://vimeo.com/${vimeo}` : embedUrl;
}

export function embedThumbnail(embedUrl: string): string | null {
  const page = embedPageUrl(embedUrl);
  return youtubeId(page) ? getEventMediaThumbnail(page) : null;
}

/** Reads the exercise fields of an API row. */
export function pickExerciseMedia(row: Partial<Record<keyof ExerciseMediaDetails, unknown>>): ExerciseMediaDetails {
  const videoUrl = cleanString(row.videoUrl);
  const mediaType =
    videoUrl && (row.mediaType === 'local' || row.mediaType === 'embed') ? row.mediaType : 'url';
  return {
    mediaType,
    videoUrl: mediaType === 'url' ? null : videoUrl,
    exerciseName: cleanString(row.exerciseName),
    translations: cleanExerciseTranslations(row.translations),
    startPicture: cleanString(row.startPicture),
    endPicture: cleanString(row.endPicture),
    infoPageUrl: cleanString(row.infoPageUrl),
  };
}

function parsePicture(value: unknown): string | null {
  const raw = cleanString(value);
  if (!raw) return null;
  if (raw.startsWith(UPLOADED_MEDIA_PREFIX) && !raw.includes('..')) return raw;
  return /^https?:\/\//i.test(raw) ? normalizeWebUrl(raw) : null;
}

/**
 * Validates the exercise fields of a POST / PATCH body.
 * Returns null when the body does not carry them (e.g. a topic-only update).
 */
export function parseExerciseMediaInput(
  body: Record<string, unknown>,
  ownHost?: string | null
): { media: ExerciseMediaDetails } | { error: string } | null {
  if (body.mediaType === undefined) return null;
  const mediaType = body.mediaType;
  if (mediaType !== 'url' && mediaType !== 'local' && mediaType !== 'embed') {
    return { error: 'Invalid video source' };
  }

  let videoUrl: string | null = null;
  if (mediaType === 'local') {
    const path = cleanString(body.videoUrl);
    if (!path || !path.startsWith(EXERCISE_VIDEO_PREFIX) || path.includes('..')) {
      return { error: 'Load a video from your device first' };
    }
    videoUrl = path;
  } else if (mediaType === 'embed') {
    videoUrl = normalizeEmbedUrl(body.videoUrl, ownHost);
    if (!videoUrl) return { error: 'The embed code is not valid' };
  }

  const infoPageUrl = normalizeWebUrl(body.infoPageUrl);
  if (cleanString(body.infoPageUrl) && !infoPageUrl) {
    return { error: 'The URL of the info page is not valid' };
  }

  const translations = cleanExerciseTranslations(body.translations);
  const tooLong = oversizedExerciseDescription(translations);
  if (tooLong) return { error: `The description in ${tooLong} is too long` };

  return {
    media: {
      mediaType,
      videoUrl,
      exerciseName: cleanString(body.exerciseName)?.slice(0, 500) ?? null,
      translations,
      startPicture: parsePicture(body.startPicture),
      endPicture: parsePicture(body.endPicture),
      infoPageUrl,
    },
  };
}

/** `url` of an exercise is used as a link: reject addresses that would run a script. */
export function isUnsafeLink(url: string): boolean {
  return /^\s*(javascript|data|vbscript):/i.test(url);
}
