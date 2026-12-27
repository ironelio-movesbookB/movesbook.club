import { STORAGE_KEYS, type Exercise } from '@/constants/tools.constants';
import { getExerciseMedia } from '@/data/mockExercises';
import { cell, formatPause, movelapUserNotes } from '@/lib/workoutPrintHelpers';

export interface GymPrintExerciseRow {
  id: string;
  name: string;
  /** Duration / time column (warm-up seconds or timed work) */
  duration: string;
  /** Sets × reps e.g. "4 x 10" */
  setsReps: string;
  rest: string;
  tempo: string;
  notes: string;
  weight: string;
  description: string;
  pictureA: string | null;
  pictureB: string | null;
  musclesInterested: string | null;
  sectionName: string;
  workoutName: string;
}

function loadBankExercises(): Exercise[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EXERCISES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Exercise[]) : [];
  } catch {
    return [];
  }
}

function normalizeName(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function resolveExerciseBankMedia(
  exerciseName: string,
  gender: 'male' | 'female' = 'male'
): {
  pictureA: string | null;
  pictureB: string | null;
  musclesInterested: string | null;
  description: string;
} {
  const n = normalizeName(exerciseName);
  if (!n) {
    return { pictureA: null, pictureB: null, musclesInterested: null, description: '' };
  }

  const bank = loadBankExercises();
  const fromBank = bank.find((e) => {
    const en = normalizeName(e.name || '');
    if (en === n) return true;
    const byLang = e.nameByLanguage || {};
    return Object.values(byLang).some((v) => normalizeName(String(v || '')) === n);
  });

  if (fromBank) {
    const pictureA =
      (gender === 'female'
        ? fromBank.pictureAFemale || fromBank.pictureAMale
        : fromBank.pictureAMale || fromBank.pictureAFemale) ||
      null;
    const pictureB =
      (gender === 'female'
        ? fromBank.pictureBFemale || fromBank.pictureBMale
        : fromBank.pictureBMale || fromBank.pictureBFemale) ||
      pictureA;
    const musclesInterested =
      (gender === 'female'
        ? fromBank.musclesInterestedImageFemale || fromBank.musclesInterestedImageMale
        : fromBank.musclesInterestedImageMale || fromBank.musclesInterestedImageFemale) ||
      null;
    const description =
      fromBank.description ||
      fromBank.executionByLanguage?.en ||
      Object.values(fromBank.executionByLanguage || {}).find((v) => String(v || '').trim()) ||
      '';
    return {
      pictureA: pictureA ? String(pictureA) : null,
      pictureB: pictureB ? String(pictureB) : null,
      musclesInterested: musclesInterested ? String(musclesInterested) : null,
      description: String(description || ''),
    };
  }

  const media = getExerciseMedia(exerciseName);
  return {
    pictureA: media?.pictureA ?? null,
    pictureB: media?.pictureB ?? media?.pictureA ?? null,
    musclesInterested: null,
    description: '',
  };
}

function formatSetsReps(movelap: any, moveframe: any): string {
  const reps = movelap?.reps;
  const series =
    movelap?.series ??
    movelap?.sets ??
    moveframe?.repetitions ??
    moveframe?.series;
  if (reps != null && reps !== '' && series != null && series !== '') {
    return `${series} x ${reps}`;
  }
  if (reps != null && reps !== '') return String(reps);
  if (series != null && series !== '') return `${series} x —`;
  return '—';
}

function formatDuration(movelap: any): string {
  const t = movelap?.time;
  if (t === null || t === undefined || t === '') return '—';
  const n = Number(t);
  if (!Number.isNaN(n) && n > 0) {
    // Prefer seconds display like mockup (300")
    if (n >= 60 && Number.isInteger(n)) return `${n}"`;
    const formatted = formatPause(t);
    return formatted === '—' ? String(t) : formatted;
  }
  return cell(t);
}

/** Flatten all gym-relevant movelaps from a day into print rows. */
export function collectDayGymExerciseRows(
  day: any,
  gender: 'male' | 'female' = 'male'
): GymPrintExerciseRow[] {
  const rows: GymPrintExerciseRow[] = [];
  const workouts = [...(day?.workouts || [])].sort(
    (a: any, b: any) => (a.sessionNumber ?? 0) - (b.sessionNumber ?? 0)
  );

  workouts.forEach((workout: any) => {
    const moveframes = [...(workout.moveframes || [])].sort(
      (a: any, b: any) => (a.sequenceOrder ?? 0) - (b.sequenceOrder ?? 0)
    );
    moveframes.forEach((mf: any) => {
      const movelaps = [...(mf.movelaps || [])].sort(
        (a: any, b: any) =>
          (a.repetitionNumber ?? a.sequenceOrder ?? 0) -
          (b.repetitionNumber ?? b.sequenceOrder ?? 0)
      );
      movelaps.forEach((ml: any, idx: number) => {
        const name =
          String(ml.exercise || ml.style || mf.description || '').trim() ||
          `Exercise ${idx + 1}`;
        const media = resolveExerciseBankMedia(name, gender);
        const notes = movelapUserNotes(ml.notes);
        rows.push({
          id: ml.id || `${workout.id}-${mf.id}-${idx}`,
          name,
          duration: formatDuration(ml),
          setsReps: formatSetsReps(ml, mf),
          rest: formatPause(ml.pause),
          tempo: cell(ml.tempo),
          notes: notes || '—',
          weight: cell(ml.weight),
          description: media.description,
          pictureA: media.pictureA,
          pictureB: media.pictureB,
          musclesInterested: media.musclesInterested,
          sectionName: mf.section?.name || '',
          workoutName: workout.name || `Workout ${workout.sessionNumber ?? ''}`,
        });
      });
    });
  });

  return rows;
}

export function dayHasWorkouts(day: any): boolean {
  return (day?.workouts?.length || 0) > 0;
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [items];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export const DAY_NAMES_EN = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const DAY_NAMES_IT = [
  'Lunedì',
  'Martedì',
  'Mercoledì',
  'Giovedì',
  'Venerdì',
  'Sabato',
  'Domenica',
];
