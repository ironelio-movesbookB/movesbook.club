'use client';

import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useSportT } from '@/components/sport/useSportT';

export type SelectClubOrTeamOption = {
  id: string;
  name: string;
};

/**
 * White “Select which club or team” picker used when a member belongs to
 * multiple clubs (User Profile / club-scoped member dossier).
 */
export default function SelectClubOrTeamModal({
  isOpen,
  onClose,
  clubs,
  selectedClubId,
  onSelectClub,
}: {
  isOpen: boolean;
  onClose: () => void;
  clubs: SelectClubOrTeamOption[];
  selectedClubId?: string;
  onSelectClub: (clubId: string) => void;
}) {
  const st = useSportT();

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="select-club-or-team-title"
      onClick={onClose}
    >
      <div
        className="relative z-[10000] w-full max-w-md rounded-lg bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
          <h3 id="select-club-or-team-title" className="text-base font-bold text-gray-900">
            {st('Select which club or team')}
          </h3>
          <button
            type="button"
            aria-label="Close"
            className="rounded p-1 text-gray-500 hover:bg-gray-100"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="px-4 py-3">
          <p className="mb-3 text-sm text-gray-600">
            {st(
              'This section is stored in the club database. Choose which club you want to open (same clubs as under My clubs).',
            )}
          </p>
          {clubs.length === 0 ? (
            <p className="py-2 text-center text-sm text-gray-500">
              {st('You are not a member of any club or team yet.')}
            </p>
          ) : (
            <ul className="space-y-2">
              {clubs.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onSelectClub(c.id)}
                    className={`flex w-full items-center gap-2 rounded border px-3 py-2.5 text-left text-sm font-medium hover:border-sky-500 hover:bg-sky-50 ${
                      c.id === selectedClubId
                        ? 'border-sky-600 bg-sky-50 text-sky-900'
                        : 'border-gray-300 text-gray-800'
                    }`}
                  >
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-green-500" />
                    {c.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
