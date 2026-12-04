'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';

export type TypologyStaffOption = { id: string; name: string; roles: string[] };

/** Colour of each role next to the name. */
const ROLE_CLASS: Record<string, string> = {
  Coach: 'text-red-600',
  'Personal Trainer': 'text-blue-600',
  Instructor: 'text-green-800',
  Sales: 'text-orange-600',
  'Customers Care': 'text-purple-700'
};

function RoleTags({ roles }: { roles: string[] }) {
  return (
    <span className="shrink-0 whitespace-nowrap text-xs font-semibold">
      {roles.map((role, index) => (
        <span key={role} className={ROLE_CLASS[role] ?? 'text-gray-600'}>
          {index > 0 && <span className="text-gray-400">, </span>}
          {role}
        </span>
      ))}
    </span>
  );
}

/**
 * Dropdown of the staff (name + coloured role) of the typology settings.
 * The "..." button opens the same list.
 */
export default function TypologyStaffPicker({
  label,
  value,
  options,
  loading,
  emptyText,
  manageHref,
  onChange,
  className = ''
}: {
  label: string;
  value: string;
  options: TypologyStaffOption[];
  loading: boolean;
  emptyText: string;
  manageHref: string;
  onChange: (id: string) => void;
  /** Extra classes of the wrapper (e.g. grid span). */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((o) => o.id === value) ?? null;

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className={`relative flex min-w-0 flex-1 gap-2 ${className}`}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-md border border-gray-300 bg-white px-3 text-left text-sm"
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected ? (
            <>
              <span className="truncate">{selected.name}</span>
              <RoleTags roles={selected.roles} />
            </>
          ) : (
            <span className="truncate text-gray-400">{loading ? 'Loading...' : 'Select...'}</span>
          )}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-gray-500" />
      </button>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={`Show the list: ${label}`}
        className="h-10 rounded-md border border-gray-300 bg-gray-50 px-3 text-sm font-semibold text-gray-700 hover:bg-gray-100"
      >
        ...
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="absolute left-0 top-11 z-40 max-h-72 w-max min-w-full max-w-[calc(100vw-2rem)] overflow-auto rounded-md border border-gray-200 bg-white py-1 shadow-lg"
        >
          <button
            type="button"
            role="option"
            aria-selected={!value}
            onClick={() => choose('')}
            className="flex w-full items-center px-3 py-2 text-left text-sm text-gray-500 hover:bg-gray-50"
          >
            — None —
          </button>
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              role="option"
              aria-selected={option.id === value}
              onClick={() => choose(option.id)}
              className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50 ${
                option.id === value ? 'bg-blue-50' : ''
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="whitespace-nowrap font-medium text-gray-900">{option.name}</span>
                <RoleTags roles={option.roles} />
              </span>
              {option.id === value && <Check className="h-4 w-4 shrink-0 text-blue-600" />}
            </button>
          ))}
          {!loading && options.length === 0 && (
            <p className="px-3 py-3 text-sm text-gray-500">
              {emptyText}{' '}
              <a href={manageHref} className="font-semibold text-blue-600 underline">
                Open the staff
              </a>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
