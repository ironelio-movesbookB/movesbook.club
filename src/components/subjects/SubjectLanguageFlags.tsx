'use client';

import { SUBJECT_LANGUAGES, type SubjectLanguageCode } from '@/lib/subjects/subjectConstants';

type Props = {
  value: SubjectLanguageCode;
  onChange: (lang: SubjectLanguageCode) => void;
  /** Languages that have content; others are shown dimmed and disabled. Omit to enable all. */
  available?: SubjectLanguageCode[];
};

/** "Select Language:" flag row of the PHP Subject Details page. */
export default function SubjectLanguageFlags({ value, onChange, available }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {SUBJECT_LANGUAGES.map((l) => {
        const enabled = !available || available.includes(l.code);
        const selected = value === l.code;
        return (
          <button
            key={l.code}
            type="button"
            title={enabled ? l.name : `${l.name} — no Subjects in this language`}
            aria-label={l.name}
            aria-pressed={selected}
            disabled={!enabled}
            onClick={() => onChange(l.code)}
            className={`rounded-sm p-0.5 ${
              selected ? 'ring-2 ring-blue-600' : 'ring-1 ring-transparent hover:ring-gray-400'
            } ${enabled ? '' : 'cursor-not-allowed opacity-30'}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={l.flag} alt="" className="h-4 w-6 object-cover" />
          </button>
        );
      })}
    </div>
  );
}
