'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { ALL_LANGUAGES } from '@/constants/language.constants';

interface MultiLanguageSelectProps {
  /** Selected language codes, e.g. ["en", "it"]. */
  value: string[];
  onChange: (codes: string[]) => void;
  ariaLabel?: string;
}

/**
 * "Language used" for Add Music: several languages can be chosen, because a lot of music is not
 * tied to one language (instrumental / ambient music without vocals → pick several or all).
 * The list opens in the page flow (not floating) so it is never clipped by the scrolling modal.
 */
export default function MultiLanguageSelect({
  value,
  onChange,
  ariaLabel = 'Languages used',
}: MultiLanguageSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = new Set(value);
  const allSelected = ALL_LANGUAGES.every((l) => selected.has(l.code));

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  /** Keep the list order of ALL_LANGUAGES so the stored value is stable. */
  const setCodes = (codes: Set<string>) =>
    onChange(ALL_LANGUAGES.map((l) => l.code).filter((code) => codes.has(code)));

  const toggle = (code: string) => {
    const next = new Set(selected);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    setCodes(next);
  };

  const chosen = ALL_LANGUAGES.filter((l) => selected.has(l.code));

  return (
    <div ref={rootRef} className="w-full max-w-sm">
      {/* Box: chips (each with its own remove button) + open/close button. */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen((v) => !v);
        }}
        className={`flex w-full min-w-[160px] min-h-[44px] items-center gap-2 px-3 py-1.5 border rounded-lg bg-white text-gray-900 shadow-sm transition-shadow ${
          open ? 'border-cyan-500 ring-2 ring-cyan-500' : 'border-gray-200'
        }`}
      >
        {chosen.length > 0 && !allSelected ? (
          <span className="flex min-w-0 flex-wrap gap-1.5">
            {chosen.map((lang) => (
              <span
                key={lang.code}
                className="inline-flex items-center gap-1 rounded-md bg-cyan-50 border border-cyan-200 pl-1.5 pr-0.5 py-0.5 text-xs font-medium text-cyan-900"
              >
                {lang.name}
                <button
                  type="button"
                  onClick={() => toggle(lang.code)}
                  aria-label={`Remove ${lang.name}`}
                  className="rounded p-0.5 hover:bg-cyan-200 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                >
                  <X className="h-3 w-3" aria-hidden />
                </button>
              </span>
            ))}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={ariaLabel}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 self-stretch text-left focus:outline-none"
        >
          <span className={chosen.length === 0 ? 'text-gray-500' : 'text-gray-900'}>
            {chosen.length === 0 ? 'Select languages' : allSelected ? 'All languages' : ''}
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden
          />
        </button>
      </div>

      {open && (
        <div className="mt-1.5 rounded-lg border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-2 text-xs">
            <span className="text-gray-500">Choose all that apply</span>
            <span className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setCodes(new Set(ALL_LANGUAGES.map((l) => l.code)))}
                disabled={allSelected}
                className="font-medium text-cyan-700 hover:underline disabled:text-gray-400 disabled:no-underline"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => setCodes(new Set())}
                disabled={chosen.length === 0}
                className="font-medium text-cyan-700 hover:underline disabled:text-gray-400 disabled:no-underline"
              >
                Clear
              </button>
            </span>
          </div>
          <ul role="listbox" aria-multiselectable="true" aria-label={ariaLabel} className="max-h-56 overflow-y-auto py-1">
            {ALL_LANGUAGES.map((lang) => {
              const isOn = selected.has(lang.code);
              return (
                <li key={lang.code} role="option" aria-selected={isOn}>
                  <button
                    type="button"
                    onClick={() => toggle(lang.code)}
                    className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm transition-colors ${
                      isOn ? 'bg-cyan-50 text-cyan-900' : 'text-gray-800 hover:bg-gray-50'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        isOn ? 'border-cyan-600 bg-cyan-600 text-white' : 'border-gray-300 bg-white'
                      }`}
                      aria-hidden
                    >
                      {isOn ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                    </span>
                    <span>
                      {lang.name} ({lang.nativeName})
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
