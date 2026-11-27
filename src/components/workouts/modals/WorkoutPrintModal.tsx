'use client';

import React from 'react';
import { X, Printer, FileDown, Settings } from 'lucide-react';
import GymSheetPrintContent, {
  type GymSheetBranding,
} from '@/components/workouts/print/GymSheetPrintContent';
import WorkoutPrintSettingsModal from '@/components/workouts/modals/WorkoutPrintSettingsModal';
import {
  openWorkoutPrintWindow,
  WORKOUT_PRINT_CSS,
  GYM_SHEET_PRINT_CSS,
} from '@/lib/workoutPrintHelpers';
import {
  DEFAULT_WORKOUT_PRINT_SETTINGS,
  loadWorkoutPrintSettings,
  saveWorkoutPrintSettings,
  type WorkoutPrintSettings,
} from '@/types/workoutPrintSettings';
import { useAuth } from '@/hooks/useAuth';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';

interface WorkoutPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  workout: any;
  day: any;
  autoPrint?: boolean;
  activeSection?: 'A' | 'B' | 'C' | 'D';
  branding?: GymSheetBranding;
}

export default function WorkoutPrintModal({
  isOpen,
  onClose,
  workout,
  day,
  autoPrint = false,
  branding: brandingProp,
}: WorkoutPrintModalProps) {
  const { user } = useAuth();
  const [shouldAutoPrint, setShouldAutoPrint] = React.useState(autoPrint);
  const [showSettings, setShowSettings] = React.useState(false);
  const [settings, setSettings] = React.useState<WorkoutPrintSettings>(
    DEFAULT_WORKOUT_PRINT_SETTINGS
  );
  const [profileBranding, setProfileBranding] = React.useState<GymSheetBranding>({});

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
          setProfileBranding({ officialName, logoUrl });
        }
      } catch {
        if (!cancelled) {
          setProfileBranding({
            officialName: user?.name || user?.username || null,
            logoUrl: resolvePublicImageUrl(user?.image) || null,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, user]);

  const branding: GymSheetBranding = {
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
    const printableContent = document.querySelector('.workout-printable-content');
    if (!printableContent) return;
    const title = workout?.name || `Workout ${workout?.sessionNumber ?? ''}`;
    openWorkoutPrintWindow(printableContent.innerHTML, title, GYM_SHEET_PRINT_CSS);
  }, [workout?.name, workout?.sessionNumber]);

  React.useEffect(() => {
    if (shouldAutoPrint && isOpen) {
      const timer = setTimeout(() => {
        handlePrint();
        setShouldAutoPrint(false);
        onClose();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [shouldAutoPrint, isOpen, handlePrint, onClose]);

  if (!isOpen || !workout) return null;

  return (
    <>
      <style>{`
        @media screen {
          .workout-print-modal {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.92);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 9999;
            padding: 20px;
          }
          .workout-print-modal.auto-print {
            opacity: 0;
            pointer-events: none;
          }
          .workout-print-content-wrapper {
            background: white;
            border-radius: 8px;
            max-width: 1100px;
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
        className={`workout-print-modal ${shouldAutoPrint ? 'auto-print' : ''}`}
        role="dialog"
        aria-modal="true"
      >
        <div className="workout-print-content-wrapper">
          <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-lg border-b border-gray-200 bg-white px-6 py-4">
            <h3 className="text-lg font-bold text-gray-900">
              Print preview — gym sheet ({settings.modality})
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

          <div className="workout-printable-content p-6">
            <GymSheetPrintContent
              workout={workout}
              day={day}
              settings={settings}
              branding={branding}
              showHeader
            />
          </div>
        </div>
      </div>

      <WorkoutPrintSettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        onSave={(next) => {
          setSettings(next);
          saveWorkoutPrintSettings(next);
        }}
      />
    </>
  );
}
