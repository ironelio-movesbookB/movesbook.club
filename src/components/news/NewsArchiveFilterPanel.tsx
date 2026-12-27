'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ChevronDown, Eye, EyeOff, Globe, Search, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { DOCUMENT_TYPES } from '@/lib/news/mappings';
import { getFlagFileName } from '@/components/news/NewsToolbox';

/** Filter values of the News Archive (same fields as the admin News Archive). */
export type NewsArchiveFilters = {
  search: string;
  section: string;
  documentType: string;
  method: string;
  /** "YYYY-MM-DD" or "". */
  fromDate: string;
  /** "YYYY-MM-DD" or "". */
  toDate: string;
  /** Language id (from /api/public/news/languages) or "". */
  languageId: string;
  categoryId: string;
  sportId: string;
};

export const EMPTY_NEWS_ARCHIVE_FILTERS: NewsArchiveFilters = {
  search: '',
  section: '',
  documentType: '',
  method: '',
  fromDate: '',
  toDate: '',
  languageId: '',
  categoryId: '',
  sportId: '',
};

const METHOD_OPTIONS = ['Typed', 'Pasted', 'Shared'] as const;
const HIDDEN_STORAGE_KEY = 'newsArchiveFilterPanelHidden';
const SEARCH_DEBOUNCE_MS = 400;

type Option = { id: string; name: string };
type LanguageOption = { id: string; code: string; name: string };

type NewsArchiveFilterPanelProps = {
  filters: NewsArchiveFilters;
  onChange: (next: NewsArchiveFilters) => void;
  sections: string[];
  categories: { id: string; categoryName: string }[];
  sports?: Option[];
  /** Languages offered in the Language picker (already limited by the caller). */
  languages: LanguageOption[];
};

const fieldClass =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500';

/**
 * News Archive filters (Search, Section, Document Type, Method, From / To Date, Language,
 * Category, Sport) in a grid like the admin News Archive, with a Hide / Show button.
 */
export default function NewsArchiveFilterPanel({
  filters,
  onChange,
  sections,
  categories,
  sports = [],
  languages,
}: NewsArchiveFilterPanelProps) {
  const { t } = useLanguage();
  const [hidden, setHidden] = useState(false);
  const [searchInput, setSearchInput] = useState(filters.search);
  const [showLangDropdown, setShowLangDropdown] = useState(false);
  const langDropdownRef = useRef<HTMLDivElement>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Latest filters for the debounced search (avoids overwriting fields changed meanwhile).
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  useEffect(() => {
    try {
      setHidden(localStorage.getItem(HIDDEN_STORAGE_KEY) === 'true');
    } catch {
      /* ignore */
    }
  }, []);

  // Keep the search box in sync when filters are cleared from outside.
  useEffect(() => {
    setSearchInput(filters.search);
  }, [filters.search]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (langDropdownRef.current && !langDropdownRef.current.contains(event.target as Node)) {
        setShowLangDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(
    () => () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    },
    [],
  );

  const toggleHidden = () => {
    setHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(HIDDEN_STORAGE_KEY, next ? 'true' : 'false');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const set = <K extends keyof NewsArchiveFilters>(key: K, value: NewsArchiveFilters[K]) => {
    onChange({ ...filtersRef.current, [key]: value });
  };

  const applySearch = (value: string) => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (value !== filtersRef.current.search) set('search', value);
  };

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => applySearch(value), SEARCH_DEBOUNCE_MS);
  };

  const hasActiveFilters = Object.values(filters).some((v) => v !== '');
  const selectedLang = languages.find((l) => l.id === filters.languageId);

  return (
    <div className="mb-4 rounded-xl border border-gray-200 bg-white p-4 shadow-md sm:p-6 md:mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-gray-900 sm:text-xl">{t('news_archive')}</h2>
        <div className="flex items-center gap-2">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                setSearchInput('');
                onChange(EMPTY_NEWS_ARCHIVE_FILTERS);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-gray-100 px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-200"
            >
              <X className="h-4 w-4" />
              {t('news_clear_filters')}
            </button>
          )}
          <button
            type="button"
            onClick={toggleHidden}
            aria-expanded={!hidden}
            className="flex items-center gap-1.5 rounded-lg bg-gray-100 px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-200"
          >
            {hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            {hidden ? t('news_show_filters') : t('news_hide_filters')}
          </button>
        </div>
      </div>

      {!hidden && (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {/* Search */}
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">{t('btn_search')}</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder={t('news_search_placeholder')}
                value={searchInput}
                onChange={(e) => handleSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') applySearch(searchInput);
                }}
                className={`${fieldClass} pl-9`}
              />
            </div>
          </div>

          {/* Section */}
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">{t('news_section')}</label>
            <select
              value={filters.section}
              onChange={(e) => set('section', e.target.value)}
              className={fieldClass}
            >
              <option value="">
                {t('news_all')} {t('news_section')}s
              </option>
              {filters.section && !sections.includes(filters.section) && (
                <option value={filters.section}>{filters.section}</option>
              )}
              {sections.map((section) => (
                <option key={section} value={section}>
                  {section}
                </option>
              ))}
            </select>
          </div>

          {/* Document Type */}
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              {t('news_document_type')}
            </label>
            <select
              value={filters.documentType}
              onChange={(e) => set('documentType', e.target.value)}
              className={fieldClass}
            >
              <option value="">
                {t('news_all')} {t('news_document_type')}s
              </option>
              {DOCUMENT_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>

          {/* Method */}
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">{t('news_method')}</label>
            <select
              value={filters.method}
              onChange={(e) => set('method', e.target.value)}
              className={fieldClass}
            >
              <option value="">
                {t('news_all')} {t('news_method')}s
              </option>
              {METHOD_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* From Date */}
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">{t('news_from_date')}</label>
            <input
              type="date"
              value={filters.fromDate}
              max={filters.toDate || undefined}
              onChange={(e) => set('fromDate', e.target.value)}
              className={fieldClass}
            />
          </div>

          {/* To Date */}
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">{t('news_to_date')}</label>
            <input
              type="date"
              value={filters.toDate}
              min={filters.fromDate || undefined}
              onChange={(e) => set('toDate', e.target.value)}
              className={fieldClass}
            />
          </div>

          {/* Language — flag picker */}
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">{t('news_language')}</label>
            <div className="relative" ref={langDropdownRef}>
              <button
                type="button"
                onClick={() => setShowLangDropdown((v) => !v)}
                className="flex w-full items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 outline-none transition-colors hover:bg-gray-50 focus:ring-2 focus:ring-blue-500"
              >
                {selectedLang ? (
                  <>
                    <span className="relative h-5 w-5 flex-shrink-0 overflow-hidden rounded">
                      <Image
                        src={`/flags/${getFlagFileName(selectedLang.code)}`}
                        alt={selectedLang.name}
                        fill
                        sizes="20px"
                        className="object-cover"
                      />
                    </span>
                    <span className="flex-1 text-left text-sm">{selectedLang.name}</span>
                  </>
                ) : (
                  <>
                    <Globe className="h-5 w-5 flex-shrink-0 text-gray-400" />
                    <span className="flex-1 text-left text-sm text-gray-500">
                      {t('news_all')} {t('news_language')}s
                    </span>
                  </>
                )}
                <ChevronDown className="h-4 w-4 flex-shrink-0 text-gray-400" />
              </button>

              {showLangDropdown && (
                <div className="absolute left-0 top-full z-50 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      set('languageId', '');
                      setShowLangDropdown(false);
                    }}
                    className={`flex w-full items-center gap-3 px-3 py-2.5 transition-colors hover:bg-gray-50 ${
                      filters.languageId === '' ? 'bg-blue-50 text-blue-700' : 'text-gray-700'
                    }`}
                  >
                    <Globe className="h-5 w-5 flex-shrink-0 text-gray-400" />
                    <span className="flex-1 text-left text-sm font-medium">
                      {t('news_all')} {t('news_language')}s
                    </span>
                    {filters.languageId === '' && <span className="text-xs text-blue-600">✓</span>}
                  </button>
                  {languages.map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => {
                        set('languageId', lang.id);
                        setShowLangDropdown(false);
                      }}
                      className={`flex w-full items-center gap-3 px-3 py-2.5 transition-colors hover:bg-gray-50 ${
                        filters.languageId === lang.id ? 'bg-blue-50 text-blue-700' : 'text-gray-700'
                      }`}
                    >
                      <span className="relative h-5 w-5 flex-shrink-0 overflow-hidden rounded">
                        <Image
                          src={`/flags/${getFlagFileName(lang.code)}`}
                          alt={lang.name}
                          fill
                          sizes="20px"
                          className="object-cover"
                        />
                      </span>
                      <span className="flex-1 text-left text-sm font-medium">{lang.name}</span>
                      {filters.languageId === lang.id && <span className="text-xs text-blue-600">✓</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Category */}
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">{t('news_category')}</label>
            <select
              value={filters.categoryId}
              onChange={(e) => set('categoryId', e.target.value)}
              className={fieldClass}
            >
              <option value="">{t('news_all_categories')}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.categoryName}
                </option>
              ))}
            </select>
          </div>

          {/* Sport (kept from the previous club filters) */}
          {sports.length > 0 && (
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">{t('news_sport')}</label>
              <select
                value={filters.sportId}
                onChange={(e) => set('sportId', e.target.value)}
                className={fieldClass}
              >
                <option value="">
                  {t('news_all')} {t('news_sport')}s
                </option>
                {sports.map((sport) => (
                  <option key={sport.id} value={sport.id}>
                    {sport.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
