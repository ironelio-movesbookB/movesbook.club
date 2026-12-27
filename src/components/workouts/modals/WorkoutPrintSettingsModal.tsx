'use client';

import React, { useEffect, useState } from 'react';
import { X, Settings } from 'lucide-react';
import {
  GYM_SHEET_MODALITY_OPTIONS,
  WorkoutPrintSettings,
  DEFAULT_WORKOUT_PRINT_SETTINGS,
  loadWorkoutPrintSettings,
  saveWorkoutPrintSettings,
  normalizePrintHeaderPositions,
  PrintHeaderPosition,
  PrintNotesPosition,
} from '@/types/workoutPrintSettings';

interface WorkoutPrintSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave?: (settings: WorkoutPrintSettings) => void;
  /** When true, show week-footer toggles prominently */
  weekMode?: boolean;
}

const POSITION_OPTIONS: { id: PrintHeaderPosition; label: string }[] = [
  { id: 'topLeft', label: 'Top left' },
  { id: 'central', label: 'Central' },
  { id: 'topRight', label: 'Top right' },
];

export default function WorkoutPrintSettingsModal({
  isOpen,
  onClose,
  onSave,
  weekMode = false,
}: WorkoutPrintSettingsModalProps) {
  const [settings, setSettings] = useState<WorkoutPrintSettings>(DEFAULT_WORKOUT_PRINT_SETTINGS);

  useEffect(() => {
    if (isOpen) {
      setSettings(loadWorkoutPrintSettings());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const update = (patch: Partial<WorkoutPrintSettings>) => {
    setSettings((prev) => normalizePrintHeaderPositions({ ...prev, ...patch }));
  };

  const handleSave = () => {
    const next = normalizePrintHeaderPositions(settings);
    saveWorkoutPrintSettings(next);
    onSave?.(next);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[100050] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-200 bg-slate-800 px-5 py-4 text-white">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            <h2 className="text-lg font-bold">Print settings</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 hover:bg-white/20">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <section>
            <h3 className="mb-2 text-sm font-bold text-gray-800">Gym sheet modality</h3>
            <div className="space-y-2">
              {GYM_SHEET_MODALITY_OPTIONS.map((opt) => (
                <label
                  key={opt.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${
                    settings.modality === opt.id
                      ? 'border-orange-400 bg-orange-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="modality"
                    checked={settings.modality === opt.id}
                    onChange={() => update({ modality: opt.id })}
                    className="mt-1"
                  />
                  <div>
                    <div className="text-sm font-semibold text-gray-900">{opt.label}</div>
                    <div className="text-xs text-gray-500">{opt.hint}</div>
                  </div>
                </label>
              ))}
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-bold text-gray-800">Branding (header)</h3>
            <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.showLogo}
                  onChange={(e) => update({ showLogo: e.target.checked })}
                />
                Show gym / club logo
              </label>
              {settings.showLogo && (
                <div className="ml-6">
                  <span className="mb-1 block text-xs font-semibold text-gray-600">Logo position</span>
                  <select
                    value={settings.logoPosition}
                    onChange={(e) =>
                      update({ logoPosition: e.target.value as PrintHeaderPosition })
                    }
                    className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
                  >
                    {POSITION_OPTIONS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.showOfficialName}
                  onChange={(e) => update({ showOfficialName: e.target.checked })}
                />
                Show official name
              </label>
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-bold text-gray-800">Athlete photo</h3>
            <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.showAthletePhoto}
                  onChange={(e) => update({ showAthletePhoto: e.target.checked })}
                />
                Show athlete photo
              </label>
              {settings.showAthletePhoto && (
                <div className="ml-6 space-y-2">
                  <div>
                    <span className="mb-1 block text-xs font-semibold text-gray-600">Position</span>
                    <select
                      value={settings.athletePhotoPosition}
                      onChange={(e) =>
                        update({ athletePhotoPosition: e.target.value as PrintHeaderPosition })
                      }
                      className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
                    >
                      {POSITION_OPTIONS.filter((p) =>
                        settings.showLogo ? p.id !== settings.logoPosition : true
                      ).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {settings.selectedAthleteName && (
                    <p className="text-xs text-gray-600">
                      Selected: {settings.selectedAthleteName}
                    </p>
                  )}
                  <p className="text-xs text-gray-500">
                    Use the athlete currently selected in Workouts, or pick one below when available.
                  </p>
                </div>
              )}
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-bold text-gray-800">Appearance</h3>
            <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.colorMode}
                  onChange={(e) => update({ colorMode: e.target.checked })}
                />
                Color mode (off = black &amp; white)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.showNotes}
                  onChange={(e) => update({ showNotes: e.target.checked })}
                />
                Show workout notes block
              </label>
              {settings.showNotes && (
                <div className="ml-6">
                  <span className="mb-1 block text-xs font-semibold text-gray-600">Notes position</span>
                  <select
                    value={settings.notesPosition}
                    onChange={(e) =>
                      update({ notesPosition: e.target.value as PrintNotesPosition })
                    }
                    className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
                  >
                    <option value="top">Top</option>
                    <option value="bottom">Bottom</option>
                  </select>
                </div>
              )}
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-bold text-gray-800">
              Week footer{weekMode ? '' : ' (week print)'}
            </h3>
            <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
              {(
                [
                  ['showCreatorName', 'Creator name'],
                  ['showWeeksDuration', 'Weeks of duration'],
                  ['showDateExpiration', 'Date expiration'],
                  ['showPeriod', 'Period'],
                  ['showAnnotations', 'Annotations'],
                  ['showWeekNote', 'Note of the week'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={(e) => update({ [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </div>
          </section>
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600"
          >
            Save settings
          </button>
        </div>
      </div>
    </div>
  );
}
