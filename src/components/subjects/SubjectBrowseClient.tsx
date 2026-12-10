'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import SubjectDisplay from '@/components/subjects/SubjectDisplay';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  SUBJECT_LANGUAGES,
  SUBJECT_SECTIONS,
  SUBJECT_SUBSECTIONS,
  isSubjectLanguage,
  isSubjectSection,
  isSubjectSubsection,
  isValidSubjectPair,
  type SubjectLanguageCode,
  type SubjectPublicItemDto,
  type SubjectSectionKey,
  type SubjectSubsectionKey,
  type SubjectViewMode,
} from '@/lib/subjects/subjectConstants';

type Result = { mode: SubjectViewMode; items: SubjectPublicItemDto[] };

function Pill({
  label,
  selected,
  disabled,
  onClick,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-w-[120px] items-center justify-center gap-2 rounded-full border-2 px-5 py-2 text-base transition ${
        selected
          ? 'border-[#333] bg-[#333] text-white'
          : 'border-gray-200 bg-white text-gray-800 hover:border-gray-400'
      } ${disabled ? 'cursor-not-allowed opacity-40' : ''}`}
    >
      <span className={`h-2.5 w-2.5 rounded-full border-2 ${selected ? 'border-white bg-white' : 'border-gray-700'}`} />
      {label}
    </button>
  );
}

export default function SubjectBrowseClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { currentLanguage } = useLanguage();

  const qSection = searchParams?.get('section');
  const qSubsection = searchParams?.get('subsection');
  const qLang = searchParams?.get('lang');

  const [section, setSection] = useState<SubjectSectionKey | null>(isSubjectSection(qSection) ? qSection : null);
  const [subsection, setSubsection] = useState<SubjectSubsectionKey | null>(
    isSubjectSubsection(qSubsection) ? qSubsection : null,
  );
  const [lang, setLang] = useState<SubjectLanguageCode>(
    isSubjectLanguage(qLang) ? qLang : isSubjectLanguage(currentLanguage) ? currentLanguage : 'en',
  );
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (s: SubjectSectionKey, sub: SubjectSubsectionKey, l: SubjectLanguageCode) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ section: s, subsection: sub, lang: l });
      const res = await fetch(`/api/public/subjects?${params}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Unable to load Subjects');
      setResult({ mode: data.mode, items: data.items });
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : 'Unable to load Subjects');
    } finally {
      setLoading(false);
    }
  }, []);

  // Opening a shared link (?section=&subsection=&lang=) shows the results immediately.
  useEffect(() => {
    if (isSubjectSection(qSection) && isSubjectSubsection(qSubsection) && isValidSubjectPair(qSection, qSubsection)) {
      void load(qSection, qSubsection, isSubjectLanguage(qLang) ? qLang : lang);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pairValid = !!section && !!subsection && isValidSubjectPair(section, subsection);

  const search = () => {
    if (!section || !subsection) {
      setError('Select a Section and a Sub Section');
      return;
    }
    if (!pairValid) {
      setError('This Section has no such Sub Section');
      return;
    }
    router.replace(`${pathname}?${new URLSearchParams({ section, subsection, lang })}`, { scroll: false });
    void load(section, subsection, lang);
  };

  const selectSection = (s: SubjectSectionKey) => {
    setSection(s);
    if (subsection && !isValidSubjectPair(s, subsection)) setSubsection(null);
  };

  return (
    <div>
      <div className="rounded-sm bg-[#e59a09] px-6 py-8 text-white">
        <h1 className="mb-6 text-5xl font-bold">SUBJECTS</h1>
        <div className="flex flex-col items-center gap-5">
          <span className="rounded-full bg-[#1a9ba5] px-8 py-2 text-xl">Sections</span>
          <div role="radiogroup" aria-label="Sections" className="flex flex-wrap justify-center gap-2">
            {SUBJECT_SECTIONS.map((s) => (
              <Pill key={s.key} label={s.label} selected={section === s.key} onClick={() => selectSection(s.key)} />
            ))}
          </div>
          <span className="rounded-full bg-[#1a9ba5] px-8 py-2 text-xl">Sub Sections</span>
          <div role="radiogroup" aria-label="Sub Sections" className="flex flex-wrap justify-center gap-2">
            {SUBJECT_SUBSECTIONS.map((s) => (
              <Pill
                key={s.key}
                label={s.label}
                selected={subsection === s.key}
                disabled={!!section && !isValidSubjectPair(section, s.key)}
                onClick={() => setSubsection(s.key)}
              />
            ))}
          </div>
        </div>
        <div className="mt-6 flex flex-col items-center gap-4 sm:flex-row sm:items-end sm:justify-between">
          <label className="flex flex-col gap-1 text-base text-gray-900">
            Select Language
            <select
              value={lang}
              onChange={(e) => {
                const l = e.target.value as SubjectLanguageCode;
                setLang(l);
                if (result && pairValid) {
                  router.replace(`${pathname}?${new URLSearchParams({ section: section!, subsection: subsection!, lang: l })}`, {
                    scroll: false,
                  });
                  void load(section!, subsection!, l);
                }
              }}
              className="w-40 rounded-sm border border-gray-400 bg-white px-2 py-1 text-gray-900"
            >
              {SUBJECT_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={search}
            disabled={loading}
            className="rounded-full bg-[#1a9ba5] px-12 py-2 text-xl text-white hover:bg-[#158891] disabled:opacity-60"
          >
            {loading ? 'Searching…' : 'Search'}
          </button>
          <span className="hidden w-40 sm:block" />
        </div>
      </div>

      {error ? <p className="mt-4 text-center text-sm text-red-700">{error}</p> : null}

      {result ? (
        <div className="mt-6">
          <SubjectDisplay
            items={result.items}
            mode={result.mode}
            emptyText="No Subjects in this section for the selected language."
          />
        </div>
      ) : null}
    </div>
  );
}
