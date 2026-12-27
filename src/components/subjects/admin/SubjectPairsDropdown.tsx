'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  SUBJECT_SECTION_PAIRS,
  subjectPairKey,
  subjectPairLabel,
  type SubjectPairDto,
} from '@/lib/subjects/subjectConstants';

type Props = {
  id?: string;
  value: SubjectPairDto[];
  onChange: (pairs: SubjectPairDto[]) => void;
};

/** Section - SubSection as a dropdown with a checkbox on every option: a Subject can have several. */
export default function SubjectPairsDropdown({ id, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const selected = new Set(value.map((p) => subjectPairKey(p.section, p.subsection)));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (pair: SubjectPairDto) => {
    const key = subjectPairKey(pair.section, pair.subsection);
    const next = selected.has(key)
      ? value.filter((p) => subjectPairKey(p.section, p.subsection) !== key)
      : [...value, pair];
    onChange(
      SUBJECT_SECTION_PAIRS.filter((p) => next.some((n) => n.section === p.section && n.subsection === p.subsection)),
    );
  };

  const summary = value.length
    ? value.map((p) => subjectPairLabel(p.section, p.subsection)).join(', ')
    : '--Select option--';

  return (
    <div ref={boxRef} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-sm border border-gray-300 bg-white px-2 py-1.5 text-left text-sm text-gray-900 focus:border-blue-400 focus:outline-none"
      >
        <span className={`min-w-0 flex-1 truncate ${value.length ? '' : 'text-gray-500'}`} title={summary}>
          {summary}
        </span>
        {value.length > 1 ? (
          <span className="shrink-0 rounded-full bg-blue-100 px-1.5 text-xs text-blue-800">{value.length}</span>
        ) : null}
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-multiselectable="true"
          className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-sm border border-gray-300 bg-white py-1 shadow-lg"
        >
          {SUBJECT_SECTION_PAIRS.map((p) => {
            const key = subjectPairKey(p.section, p.subsection);
            const checked = selected.has(key);
            return (
              <li key={key} role="option" aria-selected={checked}>
                <label
                  className={`flex cursor-pointer items-center gap-2 px-3 py-1 text-sm text-gray-800 hover:bg-blue-50 ${
                    checked ? 'bg-blue-50' : ''
                  }`}
                >
                  <input type="checkbox" checked={checked} onChange={() => toggle(p)} />
                  {subjectPairLabel(p.section, p.subsection)}
                </label>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
