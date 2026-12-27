/**
 * Back Office "Subjects" (Operative Tools → Back Office): a clone of the FAQ system
 * (src/lib/faqs) with its own tables, a picture per Subject, the Nutrition subsection and
 * Groups limited to Social. Shared by client and server — no server-only imports here.
 */

/** The 10 languages of the PHP Subject editor. `code` = site Language.code, `label` = PHP short name. */
export const SUBJECT_LANGUAGES = [
  { code: 'en', label: 'en', name: 'English', flag: '/flags/en.png' },
  { code: 'fr', label: 'fr', name: 'Français', flag: '/flags/fr.png' },
  { code: 'de', label: 'de', name: 'Deutsch', flag: '/flags/de.png' },
  { code: 'it', label: 'it', name: 'Italiano', flag: '/flags/it.png' },
  { code: 'es', label: 'es', name: 'Español', flag: '/flags/es.png' },
  { code: 'pt', label: 'por', name: 'Português', flag: '/flags/por.png' },
  { code: 'ru', label: 'rus', name: 'Русский', flag: '/flags/rus.png' },
  { code: 'hi', label: 'ind', name: 'हिन्दी', flag: '/flags/ind.png' },
  { code: 'zh', label: 'chin', name: '中文', flag: '/flags/chin.png' },
  { code: 'ar', label: 'arab', name: 'العربية', flag: '/flags/arab.png' },
] as const;

export type SubjectLanguageCode = (typeof SUBJECT_LANGUAGES)[number]['code'];

export const SUBJECT_LANGUAGE_CODES: SubjectLanguageCode[] = SUBJECT_LANGUAGES.map((l) => l.code);

export function isSubjectLanguage(value: unknown): value is SubjectLanguageCode {
  return typeof value === 'string' && (SUBJECT_LANGUAGE_CODES as string[]).includes(value);
}

export const SUBJECT_SECTIONS = [
  { key: 'athletes', label: 'Athletes' },
  { key: 'coaches', label: 'Coaches' },
  { key: 'teams', label: 'Teams' },
  { key: 'clubs', label: 'Clubs' },
  { key: 'groups', label: 'Groups' },
  { key: 'mainpage', label: 'Mainpage' },
] as const;

/** Order requested by the client: Social · Workout · Nutrition · Management. */
export const SUBJECT_SUBSECTIONS = [
  { key: 'social', label: 'Social' },
  { key: 'workouts', label: 'WorkOuts' },
  { key: 'nutrition', label: 'Nutrition' },
  { key: 'management', label: 'Management' },
] as const;

export type SubjectSectionKey = (typeof SUBJECT_SECTIONS)[number]['key'];
export type SubjectSubsectionKey = (typeof SUBJECT_SUBSECTIONS)[number]['key'];

/**
 * Section-subsection pairs. Nutrition exists for every section but Groups; Management only for
 * Clubs; Groups has Social only (client request).
 */
export const SUBJECT_SECTION_PAIRS: { section: SubjectSectionKey; subsection: SubjectSubsectionKey }[] = [
  { section: 'athletes', subsection: 'social' },
  { section: 'athletes', subsection: 'workouts' },
  { section: 'athletes', subsection: 'nutrition' },
  { section: 'coaches', subsection: 'social' },
  { section: 'coaches', subsection: 'workouts' },
  { section: 'coaches', subsection: 'nutrition' },
  { section: 'teams', subsection: 'social' },
  { section: 'teams', subsection: 'workouts' },
  { section: 'teams', subsection: 'nutrition' },
  { section: 'clubs', subsection: 'social' },
  { section: 'clubs', subsection: 'workouts' },
  { section: 'clubs', subsection: 'nutrition' },
  { section: 'clubs', subsection: 'management' },
  { section: 'groups', subsection: 'social' },
  { section: 'mainpage', subsection: 'social' },
  { section: 'mainpage', subsection: 'workouts' },
  { section: 'mainpage', subsection: 'nutrition' },
];

export function isSubjectSection(value: unknown): value is SubjectSectionKey {
  return SUBJECT_SECTIONS.some((s) => s.key === value);
}

export function isSubjectSubsection(value: unknown): value is SubjectSubsectionKey {
  return SUBJECT_SUBSECTIONS.some((s) => s.key === value);
}

export function isValidSubjectPair(section: unknown, subsection: unknown): boolean {
  return SUBJECT_SECTION_PAIRS.some((p) => p.section === section && p.subsection === subsection);
}

export function subjectSectionLabel(key: string): string {
  return SUBJECT_SECTIONS.find((s) => s.key === key)?.label ?? key;
}

export function subjectSubsectionLabel(key: string): string {
  return SUBJECT_SUBSECTIONS.find((s) => s.key === key)?.label ?? key;
}

export function subjectPairLabel(section: string, subsection: string): string {
  return `${subjectSectionLabel(section)} - ${subjectSubsectionLabel(subsection)}`;
}

/** Key used in the view-settings table for a pair; `current_page` = "Subject of the current page". */
export function subjectPairKey(section: string, subsection: string): string {
  return `${section}:${subsection}`;
}

export const SUBJECT_CURRENT_PAGE_SETTING_KEY = 'current_page';

export const SUBJECT_VIEW_MODES = [
  { key: 'grid3', label: '3 for row' },
  { key: 'grid4', label: '4 for row' },
  { key: 'cascade', label: 'Cascade' },
] as const;

export type SubjectViewMode = (typeof SUBJECT_VIEW_MODES)[number]['key'];

export const SUBJECT_DEFAULT_VIEW_MODE: SubjectViewMode = 'cascade';

export function isSubjectViewMode(value: unknown): value is SubjectViewMode {
  return SUBJECT_VIEW_MODES.some((m) => m.key === value);
}

export const SUBJECT_DOC_TYPES = [
  { key: 'document', label: 'Document' },
  { key: 'link', label: 'Link' },
] as const;

export type SubjectDocType = (typeof SUBJECT_DOC_TYPES)[number]['key'];

export function isSubjectDocType(value: unknown): value is SubjectDocType {
  return SUBJECT_DOC_TYPES.some((d) => d.key === value);
}

/** Background/text pairs of the PHP "Create Chapter" palette (18 swatches). */
export const SUBJECT_CHAPTER_COLORS = [
  { bg: '#f0533c', fg: '#ffffff' },
  { bg: '#3df05a', fg: '#ffffff' },
  { bg: '#3d5af0', fg: '#ffffff' },
  { bg: '#f1c40f', fg: '#000000' },
  { bg: '#9b59b6', fg: '#ffffff' },
  { bg: '#e74c3c', fg: '#ffffff' },
  { bg: '#2ecc71', fg: '#ffffff' },
  { bg: '#3498db', fg: '#ffffff' },
  { bg: '#1abc9c', fg: '#ffffff' },
  { bg: '#f39c12', fg: '#000000' },
  { bg: '#d35400', fg: '#ffffff' },
  { bg: '#8e44ad', fg: '#ffffff' },
  { bg: '#2c3e50', fg: '#ffffff' },
  { bg: '#95a5a6', fg: '#ffffff' },
  { bg: '#ecf0f1', fg: '#000000' },
  { bg: '#34495e', fg: '#ffffff' },
  { bg: '#ffffff', fg: '#000000' },
  { bg: '#8e7c93', fg: '#ffffff' },
] as const;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

/**
 * Normalize a page reference to the pathname used for matching linked pages.
 * `https://movesbook.net/users/club_user_faccess?x=1#a` → `/users/club_user_faccess`
 */
export function normalizeSubjectPagePath(input: string): string {
  let s = (input || '').trim();
  if (!s) return '';
  try {
    if (/^https?:\/\//i.test(s)) {
      s = new URL(s).pathname;
    }
  } catch {
    /* keep raw */
  }
  s = s.split('#')[0].split('?')[0].trim();
  if (!s.startsWith('/')) s = `/${s}`;
  s = s.replace(/\/{2,}/g, '/');
  if (s.length > 1) s = s.replace(/\/+$/, '');
  return s.toLowerCase().slice(0, 500);
}

// ---------------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------------

export type SubjectTranslationDto = {
  lang: SubjectLanguageCode;
  title: string;
  subtitle: string;
  content: string;
};

export type SubjectPairDto = { section: SubjectSectionKey; subsection: SubjectSubsectionKey };

export type SubjectAdminRowDto = {
  id: string;
  code: string;
  iconPath: string | null;
  /** Large picture of the Subject ("Add picture" in the editor). */
  picturePath: string | null;
  docType: SubjectDocType;
  url: string;
  createdAt: string;
  /** "Variable Title" / "Variable Subtitle" from the Create/Edit Subject form. */
  title: string;
  subtitle: string;
  pairs: SubjectPairDto[];
  /** Languages with at least a title or content saved. */
  filledLangs: SubjectLanguageCode[];
  /** Titles keyed by language (for the list "Select Language" switch). */
  titles: Partial<Record<SubjectLanguageCode, { title: string; subtitle: string }>>;
};

export type SubjectChapterDto = {
  id: string;
  title: string;
  bg: string;
  fg: string;
};

/** One row of the operator's manual order ("set"): a Subject or a chapter/separator. */
export type SubjectListEntryDto =
  | { kind: 'subject'; itemId: string; subject: SubjectAdminRowDto }
  | { kind: 'chapter'; itemId: string; chapter: SubjectChapterDto };

export type SubjectPublicItemDto = {
  id: string;
  iconPath: string | null;
  picturePath: string | null;
  docType: SubjectDocType;
  url: string;
  title: string;
  subtitle: string;
  content: string;
};
