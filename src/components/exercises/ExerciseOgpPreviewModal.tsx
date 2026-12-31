'use client';

/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from 'react';
import { Dumbbell, ExternalLink, Maximize2, X } from 'lucide-react';
import OgpRichDescription from '@/components/shared/OgpRichDescription';
import { isExerciseEquipmentType } from '@/constants/exerciseLibrary.constants';
import { equipmentLabel } from '@/constants/exerciseEquipmentLabels';
import { pickExerciseText } from '@/lib/exercises/exerciseTexts';
import type { ExerciseMediaDetails } from '@/lib/exercises/exerciseMedia';
import { backdropClose } from '@/lib/ui/backdropClose';
import { fetchLongTextTranslations } from '@/utils/richTextTranslation';
import ExercisePicturesPlayer from './ExercisePicturesPlayer';
import ExerciseVideoPlayer from './ExerciseVideoPlayer';

export type ExercisePreviewItem = {
  id: string;
  title?: string | null;
  url: string;
  image?: string | null;
  description?: string | null;
  customDescription?: string | null;
  sportEquipment?: string | null;
  languageCode?: string | null;
  exercise?: ExerciseMediaDetails | null;
};

interface ExerciseOgpPreviewModalProps {
  item: ExercisePreviewItem;
  /** Muscular area (topic of the exercise). */
  muscularArea: string;
  date: string;
  creatorUsername?: string | null;
  /** Language in which the name of the exercise is shown. */
  displayLanguage: string;
  onClose: () => void;
  onOpenLink?: () => void;
}

/** Translated names, kept while the page is open: `${language}|${name}` → name. */
const translatedNames = new Map<string, string>();

/** Name of the exercise in the selected language; the original until / unless it is translated. */
function useExerciseName(name: string, sourceLanguage: string | null, targetLanguage: string): string {
  const source = sourceLanguage?.slice(0, 2).toLowerCase() || null;
  const target = targetLanguage.slice(0, 2).toLowerCase() || 'en';
  const key = `${target}|${name}`;
  const [, setLoadedKey] = useState('');

  useEffect(() => {
    // Without "Language used" the original language is unknown: keep the name as typed.
    if (!name || !source || source === target || translatedNames.has(key)) return;
    let active = true;
    fetchLongTextTranslations(name, [target], source)
      .then(({ translations }) => {
        const translated = translations[target]?.trim();
        if (!translated) return;
        translatedNames.set(key, translated);
        if (active) setLoadedKey(key);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [key, name, source, target]);

  return source && source !== target ? (translatedNames.get(key) ?? name) : name;
}

/** Panel at the center of the screen opened from the title of an OGP exercise. */
export default function ExerciseOgpPreviewModal({
  item,
  muscularArea,
  date,
  creatorUsername,
  displayLanguage,
  onClose,
  onOpenLink,
}: ExerciseOgpPreviewModalProps) {
  const mediaRef = useRef<HTMLDivElement>(null);
  const [showPictures, setShowPictures] = useState(false);
  const media = item.exercise ?? null;
  const title = item.title || item.url;
  const savedTitle = pickExerciseText(media?.translations, 'title', displayLanguage);
  const name = useExerciseName(
    savedTitle?.text ?? media?.exerciseName ?? title,
    savedTitle?.language ?? item.languageCode ?? null,
    displayLanguage
  );
  const equipment =
    item.sportEquipment && isExerciseEquipmentType(item.sportEquipment)
      ? equipmentLabel(item.sportEquipment, displayLanguage)
      : null;
  const videoType = media?.mediaType === 'local' || media?.mediaType === 'embed' ? media.mediaType : null;
  const videoUrl = videoType ? (media?.videoUrl ?? null) : null;
  // Without a description the linked page is shown, but never the file path of an uploaded video.
  const savedDescription = pickExerciseText(media?.translations, 'description', displayLanguage);
  const description =
    savedDescription?.text ||
    item.customDescription || item.description || (item.url !== videoUrl ? item.url : '');
  const hasPictures = !!(media?.startPicture || media?.endPicture);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      {...backdropClose(onClose)}
      role="dialog"
      aria-modal="true"
      aria-labelledby="exercise-preview-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-gray-300 bg-white shadow-xl">
        <div className="shrink-0 bg-gray-800 px-4 py-3 text-white">
          <div className="flex items-center gap-3">
            <span className="min-w-0 truncate font-medium text-amber-400" title="Muscular area">
              {muscularArea}
            </span>
            <span className="ml-auto min-w-0 truncate font-medium text-cyan-300" title="Type of equipments">
              {equipment}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded p-1 text-gray-300 hover:bg-gray-700 hover:text-white"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <h2 id="exercise-preview-title" className="mt-2 break-words text-base font-semibold">
            {name}
          </h2>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div ref={mediaRef} className="aspect-video w-full bg-black">
            {showPictures && hasPictures ? (
              <ExercisePicturesPlayer
                startPicture={media?.startPicture ?? null}
                endPicture={media?.endPicture ?? null}
                className="h-full w-full"
              />
            ) : videoType && videoUrl ? (
              <ExerciseVideoPlayer
                mediaType={videoType}
                videoUrl={videoUrl}
                title={name}
                poster={item.image}
                className="h-full"
              />
            ) : (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onOpenLink}
                className="flex h-full w-full items-center justify-center focus:outline-none focus:ring-2 focus:ring-inset focus:ring-cyan-500"
                aria-label={`Open the page: ${title}`}
              >
                {item.image ? (
                  <img src={item.image} alt="" className="h-full w-full object-cover" />
                ) : (
                  <Dumbbell className="h-12 w-12 text-gray-500" aria-hidden />
                )}
              </a>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-4 px-4 pt-3">
            <button
              type="button"
              onClick={() => setShowPictures((s) => !s)}
              disabled={!hasPictures}
              title={hasPictures ? undefined : 'No pictures for this exercise'}
              className="min-w-[9rem] rounded-md bg-green-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {showPictures && hasPictures ? (videoUrl ? 'Back to video' : 'Stop player') : 'Pictures player'}
            </button>
            {media?.infoPageUrl ? (
              <a
                href={media.infoPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-[9rem] rounded-md bg-gray-300 px-4 py-1.5 text-center text-sm font-medium text-gray-900 hover:bg-gray-400"
              >
                Info page
              </a>
            ) : (
              <button
                type="button"
                disabled
                title="No info page for this exercise"
                className="min-w-[9rem] cursor-not-allowed rounded-md bg-gray-300 px-4 py-1.5 text-sm font-medium text-gray-900 opacity-40"
              >
                Info page
              </button>
            )}
          </div>

          <div className="p-4">
            <h3 className="break-words text-lg font-bold text-gray-900">{title}</h3>
            <div className="mt-1 flex items-center justify-between gap-2 text-sm text-gray-500">
              <span className="shrink-0">{date}</span>
              {creatorUsername ? <span className="truncate text-blue-600">by {creatorUsername}</span> : null}
            </div>
            {description ? (
              <div
                dir={savedDescription?.language === 'ar' ? 'rtl' : undefined}
                className="mt-3 max-h-60 overflow-y-auto overflow-x-hidden rounded-lg border border-gray-200 p-3 text-sm text-gray-700">
                <OgpRichDescription html={description} className="text-sm text-gray-700" />
              </div>
            ) : null}
          </div>
        </div>

        {/* Bottom toolbar */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-gray-200 bg-gray-100 px-4 py-2">
          {videoUrl ? (
            <button
              type="button"
              onClick={() => {
                setShowPictures(false);
                void mediaRef.current?.requestFullscreen?.().catch(() => undefined);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
            >
              <Maximize2 className="h-4 w-4" aria-hidden />
              Expand video
            </button>
          ) : null}
          {item.url !== videoUrl ? (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onOpenLink}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
            >
              <ExternalLink className="h-4 w-4" aria-hidden />
              Open page
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
