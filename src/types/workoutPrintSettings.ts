/** Shared settings for workout sheet + weekly gym print / PDF. */

export type PrintHeaderPosition = 'topLeft' | 'central' | 'topRight';
export type PrintNotesPosition = 'top' | 'bottom';
export type GymSheetModality = 'M1' | 'M2' | 'M3' | 'M4';

export interface WorkoutPrintSettings {
  modality: GymSheetModality;
  showLogo: boolean;
  showOfficialName: boolean;
  logoPosition: PrintHeaderPosition;
  showAthletePhoto: boolean;
  athletePhotoPosition: PrintHeaderPosition;
  selectedAthleteId: string | null;
  selectedAthleteName: string | null;
  selectedAthleteImageUrl: string | null;
  colorMode: boolean;
  showNotes: boolean;
  notesPosition: PrintNotesPosition;
  /** Week footer toggles */
  showCreatorName: boolean;
  showWeeksDuration: boolean;
  showDateExpiration: boolean;
  showPeriod: boolean;
  showAnnotations: boolean;
  showWeekNote: boolean;
}

export const DEFAULT_WORKOUT_PRINT_SETTINGS: WorkoutPrintSettings = {
  modality: 'M1',
  showLogo: true,
  showOfficialName: true,
  logoPosition: 'topLeft',
  showAthletePhoto: false,
  athletePhotoPosition: 'topRight',
  selectedAthleteId: null,
  selectedAthleteName: null,
  selectedAthleteImageUrl: null,
  colorMode: true,
  showNotes: false,
  notesPosition: 'bottom',
  showCreatorName: false,
  showWeeksDuration: false,
  showDateExpiration: false,
  showPeriod: false,
  showAnnotations: false,
  showWeekNote: false,
};

export const WORKOUT_PRINT_SETTINGS_LS_KEY = 'workout_print_settings_v1';

export const GYM_SHEET_MODALITY_OPTIONS: {
  id: GymSheetModality;
  label: string;
  hint: string;
}[] = [
  {
    id: 'M1',
    label: 'Photo + details + muscular area',
    hint: '1 photo · 2 exercises / row',
  },
  {
    id: 'M2',
    label: 'Two photos + details',
    hint: '1st & 2nd photo · 2 exercises / row',
  },
  {
    id: 'M3',
    label: 'Photo + details (compact)',
    hint: '1 photo · 3 exercises / row',
  },
  {
    id: 'M4',
    label: 'Full detail row',
    hint: '2 photos + description + muscular · 1 / row',
  },
];

export function loadWorkoutPrintSettings(): WorkoutPrintSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_WORKOUT_PRINT_SETTINGS };
  try {
    const raw = localStorage.getItem(WORKOUT_PRINT_SETTINGS_LS_KEY);
    if (!raw) return { ...DEFAULT_WORKOUT_PRINT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<WorkoutPrintSettings>;
    const merged = { ...DEFAULT_WORKOUT_PRINT_SETTINGS, ...parsed };
    if (merged.athletePhotoPosition === merged.logoPosition) {
      merged.athletePhotoPosition =
        merged.logoPosition === 'topRight' ? 'topLeft' : 'topRight';
    }
    return merged;
  } catch {
    return { ...DEFAULT_WORKOUT_PRINT_SETTINGS };
  }
}

export function saveWorkoutPrintSettings(settings: WorkoutPrintSettings): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(WORKOUT_PRINT_SETTINGS_LS_KEY, JSON.stringify(settings));
}

export function normalizePrintHeaderPositions(
  settings: WorkoutPrintSettings
): WorkoutPrintSettings {
  if (
    settings.showAthletePhoto &&
    settings.showLogo &&
    settings.athletePhotoPosition === settings.logoPosition
  ) {
    return {
      ...settings,
      athletePhotoPosition:
        settings.logoPosition === 'topRight' ? 'topLeft' : 'topRight',
    };
  }
  return settings;
}
