'use client';

import { sanitizeUserHtml } from '@/utils/sanitizeUserHtml';
import React from 'react';
import type { WorkoutPrintSettings } from '@/types/workoutPrintSettings';
import {
  DAY_NAMES_EN,
  DAY_NAMES_IT,
  chunkArray,
  collectDayGymExerciseRows,
  dayHasWorkouts,
} from '@/lib/gymSheetPrintHelpers';
import GymSheetPrintContent from '@/components/workouts/print/GymSheetPrintContent';
import { sanitizeWorkoutHtml } from '@/utils/sanitizeWorkoutHtml';

export interface WeekPrintBranding {
  logoUrl?: string | null;
  officialName?: string | null;
  creatorName?: string | null;
  athleteImageUrl?: string | null;
  athleteName?: string | null;
}

export interface WeekPrintMeta {
  createdAt?: string | Date | null;
  weeksDuration?: string | number | null;
  dateExpiration?: string | Date | null;
  period?: string | null;
  annotations?: string | null;
  weekNoteHtml?: string | null;
}

interface WeekGymSheetPrintContentProps {
  week: any;
  settings: WorkoutPrintSettings;
  branding?: WeekPrintBranding;
  meta?: WeekPrintMeta;
  activeSection?: string;
  /** Use Italian weekday labels (mockup style) */
  italianDays?: boolean;
  gender?: 'male' | 'female';
  className?: string;
}

function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '';
  try {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return String(value);
  }
}

function HeaderSlot({
  position,
  settings,
  branding,
}: {
  position: 'topLeft' | 'central' | 'topRight';
  settings: WorkoutPrintSettings;
  branding?: WeekPrintBranding;
}) {
  const showLogo = settings.showLogo && settings.logoPosition === position && branding?.logoUrl;
  const showAthlete =
    settings.showAthletePhoto &&
    settings.athletePhotoPosition === position &&
    branding?.athleteImageUrl;

  if (!showLogo && !showAthlete) return <div className="wgsp-header-slot" />;

  return (
    <div className={`wgsp-header-slot wgsp-slot-${position}`}>
      {showLogo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="wgsp-logo" src={branding!.logoUrl!} alt="Logo" />
      )}
      {showAthlete && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="wgsp-athlete"
          src={branding!.athleteImageUrl!}
          alt={branding?.athleteName || 'Athlete'}
        />
      )}
    </div>
  );
}

function pickRandomDayHeroSrc(rows: { pictureA: string | null; pictureB: string | null }[]): string | null {
  const pics = rows.flatMap((r) =>
    [r.pictureA, r.pictureB].filter((p): p is string => !!p && String(p).trim() !== '')
  );
  if (pics.length === 0) return null;
  return pics[Math.floor(Math.random() * pics.length)] ?? null;
}

/** Day banner + exercises via selected modality (M1–M4). */
function DayModalityBlock({
  day,
  dayIndex,
  italianDays,
  gender,
  settings,
  colorMode,
}: {
  day: any;
  dayIndex: number;
  italianDays: boolean;
  gender: 'male' | 'female';
  settings: WorkoutPrintSettings;
  colorMode: boolean;
}) {
  const names = italianDays ? DAY_NAMES_IT : DAY_NAMES_EN;
  const dayName = names[dayIndex] || `Day ${dayIndex + 1}`;
  const rows = collectDayGymExerciseRows(day, gender);
  const heroSrc = React.useMemo(
    () => pickRandomDayHeroSrc(collectDayGymExerciseRows(day, gender)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- random once per day identity
    [day?.id, dayIndex, gender]
  );
  const focus =
    day.workouts?.[0]?.name ||
    rows[0]?.sectionName ||
    rows[0]?.workoutName ||
    '';
  const dateLabel =
    day?.date != null
      ? (() => {
          try {
            return new Date(day.date).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            });
          } catch {
            return '';
          }
        })()
      : '';

  return (
    <section className={`wgsp-day wgsp-day-modality${colorMode ? '' : ' wgsp-bw'}`}>
      <div className="wgsp-day-banner">
        <div className="wgsp-day-hero">
          {heroSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={heroSrc} alt="" />
          ) : (
            <div className="wgsp-day-hero-placeholder" />
          )}
        </div>
        <div className="wgsp-day-banner-text">
          <h2 className="wgsp-day-title">
            {dayName}
            {dateLabel ? ` · ${dateLabel}` : ''}
          </h2>
          {focus && <div className="wgsp-day-focus">{focus}</div>}
        </div>
      </div>
      <GymSheetPrintContent day={day} settings={settings} gender={gender} />
    </section>
  );
}

export default function WeekGymSheetPrintContent({
  week,
  settings,
  branding,
  meta,
  activeSection = 'A',
  italianDays = true,
  gender = 'male',
  className = 'wgsp-root',
}: WeekGymSheetPrintContentProps) {
  const daysWithWorkouts = React.useMemo(() => {
    const days = (week?.days || []) as any[];
    return days
      .map((day: any, index: number) => ({ day, index }))
      .filter(({ day }) => dayHasWorkouts(day));
  }, [week]);

  const pages = chunkArray<{ day: any; index: number }>(daysWithWorkouts, 3);

  const creationDate =
    formatDate(meta?.createdAt) ||
    formatDate(week?.createdAt) ||
    (activeSection !== 'A' ? formatDate(week?.startDate) : '') ||
    formatDate(new Date());

  const weekNoteHtml = sanitizeWorkoutHtml(
    meta?.weekNoteHtml ?? week?.notes ?? ''
  );

  const footerParts: { label: string; value: string }[] = [];
  if (settings.showCreatorName && branding?.creatorName) {
    footerParts.push({ label: 'Creator', value: branding.creatorName });
  }
  if (settings.showWeeksDuration && meta?.weeksDuration != null && meta.weeksDuration !== '') {
    footerParts.push({ label: 'Duration', value: String(meta.weeksDuration) });
  }
  if (settings.showDateExpiration && meta?.dateExpiration) {
    footerParts.push({ label: 'Expires', value: formatDate(meta.dateExpiration) });
  }
  if (settings.showPeriod && meta?.period) {
    footerParts.push({ label: 'Period', value: String(meta.period) });
  }
  if (settings.showAnnotations && meta?.annotations) {
    footerParts.push({ label: 'Annotations', value: String(meta.annotations) });
  }

  const showOfficialName = settings.showOfficialName && branding?.officialName;

  if (pages.length === 0) {
    return (
      <div className={className}>
        <p className="wgsp-empty">No workout days to print in this week.</p>
      </div>
    );
  }

  return (
    <div className={`${className}${settings.colorMode ? '' : ' wgsp-bw'}`}>
      {pages.map((pageDays, pageIdx) => (
        <div
          key={pageIdx}
          className={`wgsp-page${pageIdx < pages.length - 1 ? ' wgsp-page-break' : ''}`}
        >
          <header className="wgsp-header">
            <div className="wgsp-header-row1">
              <HeaderSlot position="topLeft" settings={settings} branding={branding} />
              <div className="wgsp-header-center">
                <HeaderSlot position="central" settings={settings} branding={branding} />
                {showOfficialName && (
                  <div className="wgsp-official-name">{branding!.officialName}</div>
                )}
                <div className="wgsp-week-label">
                  Week {week?.weekNumber ?? ''}
                  {week?.name ? ` · ${week.name}` : ''}
                </div>
              </div>
              <HeaderSlot position="topRight" settings={settings} branding={branding} />
            </div>
            <div className="wgsp-header-row2">
              <span className="wgsp-creation-date">Date creation: {creationDate}</span>
            </div>
          </header>

          <div className="wgsp-days">
            {pageDays.map(({ day, index }) => (
              <DayModalityBlock
                key={day.id || index}
                day={day}
                dayIndex={index}
                italianDays={italianDays}
                gender={gender}
                settings={settings}
                colorMode={settings.colorMode}
              />
            ))}
          </div>

          {(footerParts.length > 0 ||
            (settings.showWeekNote && weekNoteHtml && pageIdx === pages.length - 1)) && (
            <footer className="wgsp-footer">
              {footerParts.length > 0 && (
                <div className="wgsp-footer-meta">
                  {footerParts.map((p) => (
                    <span key={p.label}>
                      <strong>{p.label}:</strong> {p.value}
                    </span>
                  ))}
                </div>
              )}
              {settings.showWeekNote && weekNoteHtml && pageIdx === pages.length - 1 && (
                <div className="wgsp-week-note">
                  <strong>Note of the week:</strong>{' '}
                  <span dangerouslySetInnerHTML={{ __html: sanitizeUserHtml(weekNoteHtml) }} />
                </div>
              )}
            </footer>
          )}
        </div>
      ))}
    </div>
  );
}
