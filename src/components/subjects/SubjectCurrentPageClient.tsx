'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import SubjectDisplay from '@/components/subjects/SubjectDisplay';
import SubjectLanguageFlags from '@/components/subjects/SubjectLanguageFlags';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  isSubjectLanguage,
  type SubjectLanguageCode,
  type SubjectPublicItemDto,
  type SubjectViewMode,
} from '@/lib/subjects/subjectConstants';

type PageData = {
  mode: SubjectViewMode;
  path: string;
  items: SubjectPublicItemDto[];
  languages: SubjectLanguageCode[];
};

/** Subject Details: every Subject linked to `?url=` in the chosen language, in the "current page" modality. */
export default function SubjectCurrentPageClient() {
  const searchParams = useSearchParams();
  const url = searchParams?.get('url') ?? '';
  /** "Page linked" target: only a site path or an http(s) URL (never javascript:, data:, //host). */
  const safePageHref =
    (url.startsWith('/') && !url.startsWith('//')) || /^https?:\/\//i.test(url) ? url : '';
  const qLang = searchParams?.get('lang');
  const { currentLanguage } = useLanguage();

  const [lang, setLang] = useState<SubjectLanguageCode>(
    isSubjectLanguage(qLang) ? qLang : isSubjectLanguage(currentLanguage) ? currentLanguage : 'en',
  );
  const [data, setData] = useState<PageData | null>(null);
  const [error, setError] = useState('');
  const autoSwitched = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setError('');
    const params = new URLSearchParams({ url, lang });
    fetch(`/api/public/subjects/page?${params}`, { cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error || 'Unable to load Subjects');
        if (cancelled) return;
        // First load in a language without Subjects for this page: switch to one that has them.
        if (!autoSwitched.current && !json.items.length && json.languages.length && !json.languages.includes(lang)) {
          autoSwitched.current = true;
          setLang(json.languages[0]);
          return;
        }
        autoSwitched.current = true;
        setData(json);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Unable to load Subjects');
      });
    return () => {
      cancelled = true;
    };
  }, [url, lang]);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Subject Details</h1>
          {data?.path ? <p className="text-xs text-gray-500">{data.path}</p> : null}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-lg font-bold text-gray-900">Select Language:</span>
          <SubjectLanguageFlags value={lang} onChange={setLang} available={data?.languages} />
        </div>
      </div>

      {error ? <p className="text-center text-sm text-red-700">{error}</p> : null}
      {!url ? <p className="text-center text-sm text-gray-500">No page selected.</p> : null}
      {url && data ? (
        <SubjectDisplay
          items={data.items}
          mode={data.mode}
          emptyText="There are no Subjects for this page yet."
          toolbarExtra={
            safePageHref ? (
            <a
              href={safePageHref}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open ${safePageHref} in another page`}
              className="rounded border border-[#1a6fb5] px-6 py-1 text-sm text-[#1a6fb5] hover:bg-blue-50"
            >
              Page linked
            </a>
            ) : null
          }
        />
      ) : null}
    </div>
  );
}
