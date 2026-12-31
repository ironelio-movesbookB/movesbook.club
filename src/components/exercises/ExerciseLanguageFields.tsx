'use client';

/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from 'react';
import RichTextEditor from '@/components/settings/RichTextEditor';
import { equipmentLabel } from '@/constants/exerciseEquipmentLabels';
import { EXERCISE_EQUIPMENT_TYPES, isExerciseEquipmentType } from '@/constants/exerciseLibrary.constants';
import { ALL_LANGUAGES, getFlagImageSrc } from '@/constants/language.constants';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  EXERCISE_LANGUAGE_CODES,
  EXERCISE_TRANSLATION_SOURCES,
  type ExerciseText,
  type ExerciseTranslations,
} from '@/lib/exercises/exerciseTexts';
import { runLimited, translateFaqFields } from '@/lib/faqs/faqTranslate';
import { hasRichTextContent } from '@/utils/richTextTranslation';

const EMPTY_TEXT: ExerciseText = { title: '', description: '' };

function languageName(code: string): string {
  return ALL_LANGUAGES.find((l) => l.code === code)?.name ?? code;
}

function hasText(text: ExerciseText | undefined): boolean {
  return !!text && (!!text.title.trim() || hasRichTextContent(text.description));
}

type Props = {
  language: string;
  onLanguage: (code: string) => void;
  translations: ExerciseTranslations;
  /** Merges the given fields into the latest texts of each language. */
  onTexts: (patch: Record<string, Partial<ExerciseText>>) => void;
  equipment: string;
  onEquipment: (value: string) => void;
  titleLabel: string;
  titleHint: string;
  onTranslating: (translating: boolean) => void;
};

/** Language toolbar with the title, the type of equipment and the description of an OGP exercise. */
export default function ExerciseLanguageFields({
  language,
  onLanguage,
  translations,
  onTexts,
  equipment,
  onEquipment,
  titleLabel,
  titleHint,
  onTranslating,
}: Props) {
  const { currentLanguage } = useLanguage();
  const [translating, setTranslating] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const current = translations[language] ?? EMPTY_TEXT;
  const canTranslate = EXERCISE_TRANSLATION_SOURCES.includes(language);
  const knownEquipment = isExerciseEquipmentType(equipment);

  /** From the open language (English or Italian) into all the others; the user checks, then saves. */
  const translateAll = async () => {
    const source = language;
    const title = current.title.trim();
    const description = hasRichTextContent(current.description) ? current.description : '';
    if (!title && !description) {
      setMessage({ ok: false, text: `Write the title or the description in ${languageName(source)} first.` });
      return;
    }
    const targets = EXERCISE_LANGUAGE_CODES.filter((c) => c !== source);
    const replaced = targets.filter(
      (c) =>
        (title && translations[c]?.title.trim()) ||
        (description && hasRichTextContent(translations[c]?.description ?? ''))
    );
    if (
      replaced.length > 0 &&
      !window.confirm(
        `Translate from ${languageName(source)} into all the other languages?\n\n` +
          `The text already written in ${replaced.map(languageName).join(', ')} will be replaced.`
      )
    ) {
      return;
    }

    setTranslating(true);
    onTranslating(true);
    let done = 0;
    setMessage({ ok: true, text: `Translating… 0/${targets.length}` });
    try {
      const results = await runLimited(
        targets.map((code) => async () => {
          const out = await translateFaqFields({ title, subtitle: '', content: description }, source, code);
          done += 1;
          setMessage({ ok: true, text: `Translating… ${done}/${targets.length}` });
          return out;
        })
      );
      const patch: Record<string, Partial<ExerciseText>> = {};
      const failed: string[] = [];
      results.forEach((result, i) => {
        if (result.status === 'rejected') {
          failed.push(targets[i]);
          return;
        }
        // A field left empty in the source never erases the text of the other languages.
        patch[targets[i]] = {
          ...(title ? { title: result.value.title } : {}),
          ...(description ? { description: result.value.content } : {}),
        };
      });
      onTexts(patch);
      setMessage(
        failed.length > 0
          ? {
              ok: false,
              text: `Not translated: ${failed.map(languageName).join(', ')}. Try again or write them yourself.`,
            }
          : { ok: true, text: 'Translated into all the languages. Check the texts, then press Save.' }
      );
    } finally {
      setTranslating(false);
      onTranslating(false);
    }
  };

  const onToolbarKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const count = ALL_LANGUAGES.length;
    const next = (ALL_LANGUAGES.findIndex((l) => l.code === language) + step + count) % count;
    onLanguage(ALL_LANGUAGES[next].code);
    toolbarRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  const rowLabel = 'shrink-0 text-sm font-medium text-gray-700 sm:w-40';
  const field =
    'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder-gray-400 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500';

  return (
    <div className="mb-5 rounded-xl border border-gray-300">
      <div
        ref={toolbarRef}
        role="tablist"
        aria-label="Language of the title and description"
        onKeyDown={onToolbarKeyDown}
        className="flex flex-wrap gap-1 rounded-t-xl border-b border-gray-300 bg-gray-100 p-2"
      >
        {ALL_LANGUAGES.map((l) => {
          const selected = l.code === language;
          const filled = hasText(translations[l.code]);
          return (
            <button
              key={l.code}
              type="button"
              role="tab"
              id={`exercise-lang-${l.code}`}
              aria-selected={selected}
              aria-controls="exercise-language-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => onLanguage(l.code)}
              title={`${l.name} (${filled ? 'written' : 'empty'})`}
              aria-label={`${l.name}, ${filled ? 'written' : 'empty'}`}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-sm ${
                selected
                  ? 'border-red-500 bg-yellow-100 font-semibold text-gray-900'
                  : 'border-transparent text-gray-700 hover:bg-gray-200'
              }`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${filled ? 'bg-green-600' : 'bg-orange-500'}`} aria-hidden />
              {l.code}
              <img src={getFlagImageSrc(l.code)} alt="" className="h-3 w-4 object-cover" />
            </button>
          );
        })}
      </div>

      <div id="exercise-language-panel" role="tabpanel" aria-labelledby={`exercise-lang-${language}`} className="p-4">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
          <label htmlFor="exercise-title" className={rowLabel}>
            {titleLabel}
          </label>
          <input
            id="exercise-title"
            type="text"
            dir="auto"
            lang={language}
            value={current.title}
            onChange={(e) => onTexts({ [language]: { title: e.target.value } })}
            maxLength={500}
            autoComplete="off"
            placeholder={titleHint}
            className={field}
          />
        </div>

        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
          <label htmlFor="exercise-sport-equipment" className={rowLabel}>
            Type of equipments
          </label>
          <select
            id="exercise-sport-equipment"
            value={equipment}
            onChange={(e) => onEquipment(e.target.value)}
            className={field}
          >
            <option value=""></option>
            {equipment && !knownEquipment && <option value={equipment}>{equipment} (legacy)</option>}
            {EXERCISE_EQUIPMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {equipmentLabel(type, currentLanguage)}
              </option>
            ))}
          </select>
          {knownEquipment && language !== currentLanguage ? (
            <span
              lang={language}
              dir="auto"
              data-testid="equipment-translation"
              className="shrink-0 text-sm text-gray-600 sm:max-w-[40%]"
              title={`Type of equipments in ${languageName(language)}`}
            >
              {equipmentLabel(equipment, language)}
            </span>
          ) : null}
        </div>

        <span className="mb-1 block text-sm font-medium text-gray-700">
          Description <span className="font-normal text-gray-500">({languageName(language)})</span>
        </span>
        <div lang={language}>
          {/* One editor per language, so undo never brings back the text of another one. */}
          <RichTextEditor
            key={language}
            value={current.description}
            onChange={(description) => onTexts({ [language]: { description } })}
            placeholder="Brief description..."
            minHeight="120px"
            language={`Description in ${languageName(language)}`}
            rtl={language === 'ar'}
            resizable
          />
        </div>

        {canTranslate || message ? (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
            {canTranslate ? (
              <button
                type="button"
                onClick={() => void translateAll()}
                disabled={translating}
                title={`Translate from ${languageName(language)} into all the other languages`}
                className="rounded bg-[#4f46e5] px-4 py-1.5 text-sm font-bold text-white hover:bg-[#4338ca] disabled:opacity-60"
              >
                {translating ? 'Translating…' : 'Translation'}
              </button>
            ) : null}
            {message ? (
              <p role="status" className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-700'}`}>
                {message.text}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
