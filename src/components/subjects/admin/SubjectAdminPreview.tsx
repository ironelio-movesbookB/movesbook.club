'use client';

import { useEffect, useState } from 'react';
import SubjectHtml from '@/components/subjects/SubjectHtml';
import { subjectAdminFetch } from '@/lib/subjects/subjectClient';
import { SUBJECT_LANGUAGES, type SubjectLanguageCode } from '@/lib/subjects/subjectConstants';
import type { SubjectDetailDto } from '@/lib/subjects/subjectService';

/** 👁 preview under a row: "Language Selected" flags + title, sub-title and content of that language. */
export default function SubjectAdminPreview({ subjectId, initialLang }: { subjectId: string; initialLang: SubjectLanguageCode }) {
  const [subject, setSubject] = useState<SubjectDetailDto | null>(null);
  const [error, setError] = useState('');
  const [lang, setLang] = useState<SubjectLanguageCode>(initialLang);

  useEffect(() => {
    subjectAdminFetch<{ subject: SubjectDetailDto }>(`/api/admin/subjects/items/${encodeURIComponent(subjectId)}`)
      .then((d) => {
        setSubject(d.subject);
        if (!d.subject.filledLangs.includes(initialLang) && d.subject.filledLangs.length) setLang(d.subject.filledLangs[0]);
      })
      .catch((e) => setError(e.message));
  }, [subjectId, initialLang]);

  if (!subject) return <p className="p-3 text-sm text-gray-500">{error || 'Loading…'}</p>;

  const t = subject.translations.find((x) => x.lang === lang);

  return (
    <div className="bg-white text-sm text-gray-900">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 bg-gray-200 px-4 py-2">
        <span className="mr-6 text-gray-700">Language Selected</span>
        {SUBJECT_LANGUAGES.map((l) => {
          const filled = subject.filledLangs.includes(l.code);
          return (
            <button
              key={l.code}
              type="button"
              onClick={() => setLang(l.code)}
              title={`${l.name}${filled ? '' : ' — empty'}`}
              className="inline-flex items-center gap-1"
            >
              <span
                className={`h-2.5 w-2.5 rounded-full border ${
                  lang === l.code
                    ? 'border-green-700 bg-green-600'
                    : filled
                      ? 'border-red-700 bg-red-600'
                      : 'border-gray-500 bg-white'
                }`}
                aria-hidden
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={l.flag} alt={l.name} className="h-3 w-4 object-cover" />
            </button>
          );
        })}
      </div>
      <p className="mt-1 px-4 text-xs text-gray-500">
        Green: language shown · Red: has content · Empty: no content
      </p>
      {/* Fixed-height area: the whole Subject is read by scrolling inside it (client request). */}
      <div className="relative mx-2 my-2 rounded border-2 border-green-700">
        <a
          href={`/subjects/view/${encodeURIComponent(subjectId)}?lang=${lang}`}
          target="_blank"
          rel="noopener noreferrer"
          title="Open the whole Subject in another page"
          className="absolute right-6 top-2 z-10 rounded bg-white/90 px-2 py-0.5 text-sm text-blue-700 hover:underline"
        >
          Full page
        </a>
        <div className="h-[420px] overflow-y-auto overscroll-contain">
          {t ? (
            <dl className="grid grid-cols-[80px_minmax(0,1fr)] gap-x-2 gap-y-1 px-4 py-3 pr-24">
              <dt className="font-bold">Title:</dt>
              <dd>{t.title}</dd>
              <dt className="font-bold">sub-title:</dt>
              <dd>{t.subtitle}</dd>
              <dt className="font-bold">Content:</dt>
              <dd>
                <SubjectHtml html={t.content} />
              </dd>
            </dl>
          ) : (
            <p className="px-4 py-3 text-gray-500">No content in this language.</p>
          )}
        </div>
      </div>
    </div>
  );
}
