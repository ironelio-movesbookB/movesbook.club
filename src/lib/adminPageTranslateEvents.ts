export const ADMIN_PAGE_TRANSLATE_OPEN_EVENT = 'movesbook:admin-page-translate-open';
export const ADMIN_PAGE_TRANSLATE_STATUS_EVENT = 'movesbook:admin-page-translate-status';

export type AdminPageTranslateStatusDetail = {
  busy: boolean;
  activeCode: string | null;
  activeName: string | null;
};

export const ADMIN_PAGE_TRANSLATE_RESET_EVENT = 'movesbook:admin-page-translate-reset';

/** Turn page translation off and show the page in its original language. */
export function resetAdminPageTranslate(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(ADMIN_PAGE_TRANSLATE_RESET_EVENT));
}

export function openAdminPageTranslatePanel(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(ADMIN_PAGE_TRANSLATE_OPEN_EVENT));
}

/** Last emitted status, so a header button mounted after a navigation shows the right label. */
let lastStatus: AdminPageTranslateStatusDetail | null = null;

export function getLastAdminPageTranslateStatus(): AdminPageTranslateStatusDetail | null {
  return lastStatus;
}

export function emitAdminPageTranslateStatus(detail: AdminPageTranslateStatusDetail): void {
  if (typeof window === 'undefined') return;
  lastStatus = detail;
  window.dispatchEvent(new CustomEvent(ADMIN_PAGE_TRANSLATE_STATUS_EVENT, { detail }));
}

/**
 * The chosen "Translate page" language survives navigations between pages that use
 * different navbars (each mounts its own translator) and full reloads.
 */
const ACTIVE_LANGUAGE_KEY = 'movesbook:page-translate:active-language';

export function getStoredPageTranslateLanguage(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const code = localStorage.getItem(ACTIVE_LANGUAGE_KEY)?.trim();
    return code && code !== 'en' ? code : null;
  } catch {
    return null;
  }
}

export function setStoredPageTranslateLanguage(code: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (code && code !== 'en') localStorage.setItem(ACTIVE_LANGUAGE_KEY, code);
    else localStorage.removeItem(ACTIVE_LANGUAGE_KEY);
  } catch {
    // storage blocked — translation still works for this page
  }
}
