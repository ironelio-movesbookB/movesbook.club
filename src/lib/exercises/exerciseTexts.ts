/**
 * OGP Exercises: title and description in the languages supported by Movesbook.
 * Shared by the form, the exercise panel and the API (no server-only imports here).
 */
import { ALL_LANGUAGES } from '@/constants/language.constants';
import { hasRichTextContent } from '@/utils/richTextTranslation';

export type ExerciseText = { title: string; description: string };
export type ExerciseTextField = keyof ExerciseText;
/** Language code → texts. Languages without any text are left out. */
export type ExerciseTranslations = Record<string, ExerciseText>;

export const EXERCISE_LANGUAGE_CODES: readonly string[] = ALL_LANGUAGES.map((l) => l.code);
/** Languages the "Translation" button can translate from. */
export const EXERCISE_TRANSLATION_SOURCES: readonly string[] = ['en', 'it'];

const TITLE_MAX = 500;
/** `customDescription` is a MySQL TEXT column (64 KB). */
const DESCRIPTION_MAX_BYTES = 65535;

/** Order used when a text is missing in the wanted language. */
const FALLBACK_ORDER = ['en', 'it', ...EXERCISE_LANGUAGE_CODES.filter((c) => c !== 'en' && c !== 'it')];

export function normalizeExerciseLanguage(code: string | null | undefined): string | null {
  const short = (code ?? '').trim().slice(0, 2).toLowerCase();
  return EXERCISE_LANGUAGE_CODES.includes(short) ? short : null;
}

/** Keeps only supported languages holding a text. Accepts the JSON of the database or an object. */
export function cleanExerciseTranslations(value: unknown): ExerciseTranslations {
  let raw = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!raw || typeof raw !== 'object') return {};
  const out: ExerciseTranslations = {};
  for (const code of EXERCISE_LANGUAGE_CODES) {
    const entry = (raw as Record<string, unknown>)[code] as Partial<Record<ExerciseTextField, unknown>> | undefined;
    if (!entry || typeof entry !== 'object') continue;
    const title = typeof entry.title === 'string' ? entry.title.trim().slice(0, TITLE_MAX) : '';
    const html = typeof entry.description === 'string' ? entry.description.trim() : '';
    const description = hasRichTextContent(html) ? html : '';
    if (title || description) out[code] = { title, description };
  }
  return out;
}

/** Language whose description is too long to be saved, or null. */
export function oversizedExerciseDescription(translations: ExerciseTranslations): string | null {
  const encoder = new TextEncoder();
  const code = Object.keys(translations).find(
    (c) => encoder.encode(translations[c].description).length > DESCRIPTION_MAX_BYTES
  );
  return code ? (ALL_LANGUAGES.find((l) => l.code === code)?.name ?? code) : null;
}

/** Text in `language`; when missing, the English one, then Italian, then any other. */
export function pickExerciseText(
  translations: ExerciseTranslations | null | undefined,
  field: ExerciseTextField,
  language: string
): { text: string; language: string } | null {
  if (!translations) return null;
  const wanted = normalizeExerciseLanguage(language);
  for (const code of wanted ? [wanted, ...FALLBACK_ORDER] : FALLBACK_ORDER) {
    const text = translations[code]?.[field];
    if (text) return { text, language: code };
  }
  return null;
}
