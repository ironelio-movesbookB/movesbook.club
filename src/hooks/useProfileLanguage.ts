'use client';

import { useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

/**
 * Language picked in Personal profile ("Preferred language"), cached in localStorage `user`
 * (or `adminUser` in the admin panel). Admin profiles have no own field: they fall back to
 * the site language. Returns a lowercase code (e.g. "it"), "en" as last resort.
 */
export function useProfileLanguage(): string {
  const { currentLanguage } = useLanguage();
  const [profileLanguage, setProfileLanguage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    for (const key of ['user', 'adminUser']) {
      try {
        const raw = localStorage.getItem(key);
        const lang = raw
          ? String((JSON.parse(raw) as { language?: unknown }).language ?? '').trim().toLowerCase()
          : '';
        if (lang) {
          setProfileLanguage(lang);
          return;
        }
      } catch {
        /* ignore malformed cache */
      }
    }
  }, []);

  return profileLanguage || currentLanguage || 'en';
}

/**
 * Language codes a non-super-admin may filter by: their profile language and English
 * (just English when the profile language is English). Codes are 2-letter, lowercase.
 */
export function allowedFilterLanguageCodes(profileLanguage: string): string[] {
  const own = profileLanguage.trim().toLowerCase().slice(0, 2) || 'en';
  return own === 'en' ? ['en'] : [own, 'en'];
}
