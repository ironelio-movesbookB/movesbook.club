'use client';

import React from 'react';
import { X, Printer, FileDown, Settings } from 'lucide-react';
import WeekGymSheetPrintContent, {
  type WeekPrintBranding,
  type WeekPrintMeta,
} from '@/components/workouts/print/WeekGymSheetPrintContent';
import WorkoutPrintSettingsModal from '@/components/workouts/modals/WorkoutPrintSettingsModal';
import {
  openWorkoutPrintWindow,
  WORKOUT_PRINT_CSS,
  GYM_SHEET_PRINT_CSS,
} from '@/lib/workoutPrintHelpers';
import {
  loadWorkoutPrintSettings,
  saveWorkoutPrintSettings,
  type WorkoutPrintSettings,
  DEFAULT_WORKOUT_PRINT_SETTINGS,
} from '@/types/workoutPrintSettings';
import { useAuth } from '@/hooks/useAuth';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';

interface WeekPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  week: any;
  autoPrint?: boolean;
  activeSection?: string;
  branding?: WeekPrintBranding;
  meta?: WeekPrintMeta;
}

export default function WeekPrintModal({
  isOpen,
  onClose,
  week,
  autoPrint = false,
  activeSection = 'A',
  branding: brandingProp,
  meta,
}: WeekPrintModalProps) {
  const { user } = useAuth();
  const [shouldAutoPrint, setShouldAutoPrint] = React.useState(autoPrint);
  const [showSettings, setShowSettings] = React.useState(false);
  const [settings, setSettings] = React.useState<WorkoutPrintSettings>(
    DEFAULT_WORKOUT_PRINT_SETTINGS
  );
  const [profileBranding, setProfileBranding] = React.useState<WeekPrintBranding>({});

  React.useEffect(() => {
    if (isOpen) {
      setSettings(loadWorkoutPrintSettings());
      setShouldAutoPrint(autoPrint);
    }
  }, [isOpen, autoPrint]);

  React.useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      try {
        const token =
          typeof window !== 'undefined' ? localStorage.getItem('token') : null;
        if (!token) {
          if (!cancelled) {
            setProfileBranding({
              officialName: user?.name || user?.username || null,
              logoUrl: resolvePublicImageUrl(user?.image) || null,
              creatorName: user?.name || user?.username || null,
            });
          }
          return;
        }
        const res = await fetch('/api/user/profile', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error('profile');
        const data = await res.json();
        const profile = data?.user || data?.profile || data || {};
        const officialName =
          profile.officialName ||
          profile.entityProfile?.officialName ||
          profile.name ||
          user?.name ||
          user?.username ||
          null;
        const logoUrl =
          resolvePublicImageUrl(
            profile.imageUrl ||
              profile.image ||
              profile.entityProfile?.imageUrl ||
              user?.image
          ) || null;
        if (!cancelled) {
          setProfileBranding({
            officialName,
            logoUrl,
            creatorName: profile.name || user?.name || user?.username || null,
          });
        }
      } catch {
        if (!cancelled) {
          setProfileBranding({
            officialName: user?.name || user?.username || null,
            logoUrl: resolvePublicImageUrl(user?.image) || null,
            creatorName: user?.name || user?.username || null,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, user]);

  const branding: WeekPrintBranding = {
    ...profileBranding,
    ...brandingProp,
    athleteImageUrl:
      brandingProp?.athleteImageUrl ||
      settings.selectedAthleteImageUrl ||
      profileBranding.athleteImageUrl ||
      null,
    athleteName:
      brandingProp?.athleteName ||
      settings.selectedAthleteName ||
      profileBranding.athleteName ||
      null,
  };

  const handlePrint = React.useCallback(() => {
    setShouldAutoPrint(false);
    const printableContent = document.querySelector('.week-gym-printable-content');
    if (!printableContent) return;
    const title = `Week ${week?.weekNumber ?? ''} — Gym workout`;
    openWorkoutPrintWindow(printableContent.innerHTML, title, GYM_SHEET_PRINT_CSS);
  }, [week?.weekNumber]);

  React.useEffect(() => {
    if (shouldAutoPrint && isOpen && week) {
      const timer = setTimeout(() => {
        handlePrint();
        setShouldAutoPrint(false);
        onClose();
      }, 400);
      return () => clearTimeout(timer);
    }
  }, [shouldAutoPrint, isOpen, week, handlePrint, onClose]);

  if (!isOpen || !week) return null;

  return (
    <>
      <style>{`
        @media screen {
          .week-gym-print-modal {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.92);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 9999;
            padding: 20px;
          }
          .week-gym-print-modal.auto-print {
            opacity: 0;
            pointer-events: none;
          }
          .week-gym-print-content-wrapper {
            background: white;
            border-radius: 8px;
            max-width: 1000px;
            width: 100%;
            max-height: 92vh;
            overflow-y: auto;
            box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.15);
          }
        }
        ${WORKOUT_PRINT_CSS}
        ${GYM_SHEET_PRINT_CSS}
      `}</style>

      <div
        className={`week-gym-print-modal ${shouldAutoPrint ? 'auto-print' : ''}`}
        role="dialog"
        aria-modal="true"
      >
        <div className="week-gym-print-content-wrapper">
          <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-lg border-b border-gray-200 bg-white px-6 py-4">
            <h3 className="text-lg font-bold text-gray-900">
              Print preview — weekly gym workout
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                className="flex items-center gap-2 rounded px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-100"
              >
                <Settings className="h-4 w-4" />
                Settings
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="flex items-center gap-2 rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                <Printer className="h-4 w-4" />
                Print
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="flex items-center gap-2 rounded bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
                title="Opens print dialog — choose Save as PDF"
              >
                <FileDown className="h-4 w-4" />
                Save as PDF
              </button>
              <button type="button" onClick={onClose} className="rounded p-2 hover:bg-gray-100">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="week-gym-printable-content p-6">
            <WeekGymSheetPrintContent
              week={week}
              settings={settings}
              branding={branding}
              meta={meta}
              activeSection={activeSection}
            />
          </div>
        </div>
      </div>

      <WorkoutPrintSettingsModal
        isOpen={showSettings}
        weekMode
        onClose={() => setShowSettings(false)}
        onSave={(next) => {
          setSettings(next);
          saveWorkoutPrintSettings(next);
        }}
      />
    </>
  );
}
