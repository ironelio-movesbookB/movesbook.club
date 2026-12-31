'use client';

import { sanitizeUserHtml } from '@/utils/sanitizeUserHtml';
import React from 'react';
import type { GymSheetModality, WorkoutPrintSettings } from '@/types/workoutPrintSettings';
import type { GymPrintExerciseRow } from '@/lib/gymSheetPrintHelpers';
import { collectDayGymExerciseRows } from '@/lib/gymSheetPrintHelpers';
import { sanitizeWorkoutHtml } from '@/utils/sanitizeWorkoutHtml';

export interface GymSheetBranding {
  logoUrl?: string | null;
  officialName?: string | null;
  athleteImageUrl?: string | null;
  athleteName?: string | null;
}

interface GymSheetPrintContentProps {
  /** Pre-collected rows, or pass workout/day to collect */
  rows?: GymPrintExerciseRow[];
  workout?: any;
  day?: any;
  settings: WorkoutPrintSettings;
  branding?: GymSheetBranding;
  /** Show logo / athlete / title header (single-workout sheets) */
  showHeader?: boolean;
  gender?: 'male' | 'female';
  className?: string;
}

function ExerciseDetails({ row }: { row: GymPrintExerciseRow }) {
  return (
    <div className="gsp-details">
      <div className="gsp-ex-name">{row.name}</div>
      <div className="gsp-ex-meta">
        {row.setsReps !== '—' && <span>{row.setsReps}</span>}
        {row.weight !== '—' && <span> · {row.weight}</span>}
        {row.rest !== '—' && <span> · rest {row.rest}</span>}
        {row.tempo !== '—' && <span> · {row.tempo}</span>}
        {row.duration !== '—' && <span> · {row.duration}</span>}
      </div>
      {row.notes && row.notes !== '—' && (
        <div className="gsp-ex-notes">{row.notes}</div>
      )}
    </div>
  );
}

function Photo({ src, alt, className = 'gsp-photo' }: { src: string | null; alt: string; className?: string }) {
  if (!src) {
    return <div className={`${className} gsp-photo-empty`} aria-hidden />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={className} src={src} alt={alt} />
  );
}

function HeaderSlot({
  position,
  settings,
  branding,
}: {
  position: 'topLeft' | 'central' | 'topRight';
  settings: WorkoutPrintSettings;
  branding?: GymSheetBranding;
}) {
  const showLogo = settings.showLogo && settings.logoPosition === position && branding?.logoUrl;
  const showAthlete =
    settings.showAthletePhoto &&
    settings.athletePhotoPosition === position &&
    branding?.athleteImageUrl;

  if (!showLogo && !showAthlete) return <div className="gsp-header-slot" />;

  return (
    <div className={`gsp-header-slot gsp-slot-${position}`}>
      {showLogo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="gsp-logo" src={branding!.logoUrl!} alt="Logo" />
      )}
      {showAthlete && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="gsp-athlete"
          src={branding!.athleteImageUrl!}
          alt={branding?.athleteName || 'Athlete'}
        />
      )}
    </div>
  );
}

function ModalityCell({
  row,
  modality,
}: {
  row: GymPrintExerciseRow;
  modality: GymSheetModality;
}) {
  switch (modality) {
    case 'M1':
      return (
        <div className="gsp-cell gsp-m1">
          <Photo src={row.pictureA} alt={row.name} />
          <ExerciseDetails row={row} />
          <Photo src={row.musclesInterested} alt="Muscular area interested" />
        </div>
      );
    case 'M2':
      return (
        <div className="gsp-cell gsp-m2">
          <div className="gsp-photos-pair">
            <Photo src={row.pictureA} alt={row.name} />
            <Photo src={row.pictureB} alt={`${row.name} B`} />
          </div>
          <ExerciseDetails row={row} />
        </div>
      );
    case 'M3':
      return (
        <div className="gsp-cell gsp-m3">
          <Photo src={row.pictureA} alt={row.name} />
          <ExerciseDetails row={row} />
        </div>
      );
    case 'M4':
      return (
        <div className="gsp-cell gsp-m4">
          <div className="gsp-photos-pair">
            <Photo src={row.pictureA} alt={row.name} />
            <Photo src={row.pictureB} alt={`${row.name} B`} />
          </div>
          <div className="gsp-m4-mid">
            <ExerciseDetails row={row} />
            {row.description && (
              <div className="gsp-ex-desc">{row.description}</div>
            )}
          </div>
          <div className="gsp-muscle-col">
            <Photo src={row.musclesInterested} alt="Muscular area interested" />
            <div className="gsp-muscle-legend">Muscular area interested</div>
          </div>
        </div>
      );
    default:
      return (
        <div className="gsp-cell">
          <ExerciseDetails row={row} />
        </div>
      );
  }
}

export default function GymSheetPrintContent({
  rows: rowsProp,
  workout,
  day,
  settings,
  branding,
  showHeader = false,
  gender = 'male',
  className = 'gsp-root',
}: GymSheetPrintContentProps) {
  const rows = React.useMemo(() => {
    if (rowsProp) return rowsProp;
    if (day) return collectDayGymExerciseRows(day, gender);
    if (workout) {
      return collectDayGymExerciseRows({ workouts: [workout] }, gender);
    }
    return [];
  }, [rowsProp, day, workout, gender]);

  const modality = settings.modality;
  const cols = modality === 'M3' ? 3 : modality === 'M4' ? 1 : 2;

  const title =
    workout?.name ||
    (workout?.sessionNumber != null ? `Workout ${workout.sessionNumber}` : '') ||
    '';
  const notesHtml = settings.showNotes
    ? sanitizeWorkoutHtml(workout?.notes || '')
    : '';

  const notesBlock = notesHtml ? (
    <div className="gsp-notes-block">
      <strong>Notes:</strong>{' '}
      <span dangerouslySetInnerHTML={{ __html: sanitizeUserHtml(notesHtml) }} />
    </div>
  ) : null;

  if (rows.length === 0) {
    return (
      <div className={className}>
        {showHeader && (
          <header className="gsp-sheet-header">
            <div className="gsp-header-row">
              <HeaderSlot position="topLeft" settings={settings} branding={branding} />
              <div className="gsp-header-center">
                <HeaderSlot position="central" settings={settings} branding={branding} />
                {settings.showOfficialName && branding?.officialName && (
                  <div className="gsp-official-name">{branding.officialName}</div>
                )}
                {title && <h1 className="gsp-title">{title}</h1>}
              </div>
              <HeaderSlot position="topRight" settings={settings} branding={branding} />
            </div>
          </header>
        )}
        <p className="gsp-empty">No exercises to print.</p>
      </div>
    );
  }

  return (
    <div
      className={`${className}${settings.colorMode ? '' : ' gsp-bw'}`}
      style={{ ['--gsp-cols' as string]: cols }}
    >
      {showHeader && (
        <header className="gsp-sheet-header">
          <div className="gsp-header-row">
            <HeaderSlot position="topLeft" settings={settings} branding={branding} />
            <div className="gsp-header-center">
              <HeaderSlot position="central" settings={settings} branding={branding} />
              {settings.showOfficialName && branding?.officialName && (
                <div className="gsp-official-name">{branding.officialName}</div>
              )}
              {title && <h1 className="gsp-title">{title}</h1>}
              {branding?.athleteName && settings.showAthletePhoto && (
                <div className="gsp-athlete-name">{branding.athleteName}</div>
              )}
            </div>
            <HeaderSlot position="topRight" settings={settings} branding={branding} />
          </div>
        </header>
      )}

      {settings.showNotes && settings.notesPosition === 'top' && notesBlock}

      <div className={`gsp-grid gsp-cols-${cols}`}>
        {rows.map((row) => (
          <ModalityCell key={row.id} row={row} modality={modality} />
        ))}
      </div>

      {settings.showNotes && settings.notesPosition === 'bottom' && notesBlock}
    </div>
  );
}
