import { ALL_LANGUAGES } from '@/constants/language.constants';

/** Site locale codes used on the public homepage language picker. */
export const TESTIMONIAL_SITE_LANGS = ALL_LANGUAGES.map((l) => l.code);

/**
 * Admin message editor keys: site ISO codes + legacy Movesbook keys
 * so existing chin/arab/por/rus/… content stays editable.
 */
export const TESTIMONIAL_MSG_LANGS = [
  ...TESTIMONIAL_SITE_LANGS,
  'por',
  'rus',
  'ind',
  'indo',
  'chin',
  'arab',
  'hind',
  'jap',
] as string[];

/**
 * Bidirectional aliases: site locale ↔ admin legacy keys.
 * Lookup tries every candidate until a non-empty message is found.
 */
export const TESTIMONIAL_LANG_ALIASES: Record<string, string[]> = {
  en: ['en'],
  it: ['it'],
  fr: ['fr'],
  de: ['de'],
  es: ['es'],
  pt: ['pt', 'por', 'pt-br', 'pt_br', 'portuguese'],
  por: ['por', 'pt', 'pt-br', 'pt_br'],
  ru: ['ru', 'rus', 'russian'],
  rus: ['rus', 'ru'],
  hi: ['hi', 'hind', 'hindi'],
  hind: ['hind', 'hi', 'hindi'],
  zh: ['zh', 'chin', 'cn', 'zh-cn', 'zh_cn', 'zh-tw', 'zh_tw', 'chinese'],
  chin: ['chin', 'zh', 'cn', 'zh-cn', 'zh_cn'],
  cn: ['cn', 'zh', 'chin'],
  ar: ['ar', 'arab', 'arabic'],
  arab: ['arab', 'ar', 'arabic'],
  ja: ['ja', 'jap', 'japanese'],
  jap: ['jap', 'ja', 'japanese'],
  id: ['id', 'ind', 'indo', 'indonesian'],
  ind: ['ind', 'id', 'indo', 'indonesian'],
  indo: ['indo', 'ind', 'id', 'indonesian'],
};

/** Normalize `pt-BR` / `zh_CN` / `POR` → lookup key. */
export function normalizeTestimonialLang(lang?: string | null): string {
  const raw = String(lang || 'en')
    .toLowerCase()
    .trim()
    .replace(/_/g, '-');
  if (!raw) return 'en';
  if (TESTIMONIAL_LANG_ALIASES[raw]) return raw;
  const base = raw.split('-')[0] || 'en';
  return base;
}

/** Ordered candidate keys for resolving a message blob. */
export function testimonialLangCandidates(lang?: string | null): string[] {
  const code = normalizeTestimonialLang(lang);
  const out: string[] = [];
  const push = (keys: string[]) => {
    for (const k of keys) {
      if (k && !out.includes(k)) out.push(k);
    }
  };
  push(TESTIMONIAL_LANG_ALIASES[code] || []);
  push([code]);
  const base = code.split('-')[0];
  if (base && base !== code) {
    push(TESTIMONIAL_LANG_ALIASES[base] || []);
    push([base]);
  }
  return out;
}
