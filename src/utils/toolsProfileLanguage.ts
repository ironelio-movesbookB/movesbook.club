import { ALL_LANGUAGES } from '@/constants/language.constants';
import { SUPPORTED_LANGUAGES } from '@/constants/tools.constants';

const LANGUAGE_NAME_TO_CODE: Record<string, string> = (() => {
  const map: Record<string, string> = {
    francais: 'fr',
    espanol: 'es',
    portugues: 'pt',
    hindi: 'hi',
    bahasa: 'id',
    'bahasa indonesia': 'id',
  };
  for (const lang of ALL_LANGUAGES) {
    map[lang.code] = lang.code;
    map[lang.name.toLowerCase()] = lang.code;
    map[lang.nativeName.toLowerCase()] = lang.code;
  }
  for (const lang of SUPPORTED_LANGUAGES) {
    map[lang.code] = lang.code;
    map[lang.name.toLowerCase()] = lang.code;
  }
  return map;
})();

export function normalizeToolsLanguage(code: string | undefined): string {
  if (!code) return 'en';
  const trimmed = code.trim();
  if (!trimmed) return 'en';
  const lower = trimmed.toLowerCase();
  if (LANGUAGE_NAME_TO_CODE[lower]) return LANGUAGE_NAME_TO_CODE[lower];
  if (SUPPORTED_LANGUAGES.some((l) => l.code === lower)) return lower;
  const two = lower.split(/[-_]/)[0] || 'en';
  if (LANGUAGE_NAME_TO_CODE[two]) return LANGUAGE_NAME_TO_CODE[two];
  return SUPPORTED_LANGUAGES.some((l) => l.code === two) ? two : 'en';
}

/** Signed-in user's profile language (for Movesbook loads / archive — not the Tools display-language picker). */
export function resolveProfileLanguageCodeForToolsLoad(): string {
  if (typeof window === 'undefined') return 'en';
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return 'en';
    const parsed = JSON.parse(raw) as { language?: string };
    const profileLanguage =
      typeof parsed?.language === 'string' ? parsed.language.trim() : '';
    return normalizeToolsLanguage(profileLanguage);
  } catch {
    return 'en';
  }
}

export function getToolsProfileLanguageDisplayName(code: string): string {
  const c = normalizeToolsLanguage(code);
  return SUPPORTED_LANGUAGES.find((l) => l.code === c)?.name || c.toUpperCase();
}
