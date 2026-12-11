'use client';

import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export type EventsCalendarBlockProps = {
  /** Month shown (any day of it). Defaults to the current month (static calendar). */
  viewMonth?: Date;
  onViewMonthChange?: (month: Date) => void;
  /** When set, days are clickable and this day is highlighted (instead of today). */
  selectedDate?: Date;
  onSelectDate?: (day: Date) => void;
  /** Days (yyyy-mm-dd, local) with at least one event — shown with a dot. */
  eventDays?: ReadonlySet<string>;
  /** Days (yyyy-mm-dd, local) inside the selected range — lightly tinted. */
  rangeDays?: ReadonlySet<string>;
};

/** yyyy-mm-dd in local time. */
export function toLocalDayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Month calendar moved from left sidebar Events into the My Club right column (also used on My Page).
 * Without props it is a static view of the current month; with `onSelectDate` it becomes interactive.
 */
export function EventsCalendarBlock({
  viewMonth,
  onViewMonthChange,
  selectedDate,
  onSelectDate,
  eventDays,
  rangeDays,
}: EventsCalendarBlockProps = {}) {
  const now = new Date();
  const shown = viewMonth ?? now;
  const monthLabel = shown.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const year = shown.getFullYear();
  const month = shown.getMonth();
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const highlighted = selectedDate ?? now;
  const cells: Array<number | ''> = [
    ...Array.from({ length: firstDow }, () => '' as const),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push('');
  const interactive = Boolean(onSelectDate);

  return (
    <div className="border border-gray-300 bg-white">
      <div className="flex items-center gap-2 bg-gray-900 px-3 py-2 text-[11px] font-bold tracking-wide text-white">
        <CalendarDays className="h-3.5 w-3.5" />
        <span>EVENTS</span>
      </div>
      <div className="flex items-center justify-between bg-teal-600 px-2 py-1.5 text-xs font-bold text-white">
        {onViewMonthChange ? (
          <button
            type="button"
            onClick={() => onViewMonthChange(new Date(year, month - 1, 1))}
            className="rounded p-0.5 hover:bg-teal-700"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
        ) : (
          <span />
        )}
        <span>{monthLabel}</span>
        {onViewMonthChange ? (
          <button
            type="button"
            onClick={() => onViewMonthChange(new Date(year, month + 1, 1))}
            className="rounded p-0.5 hover:bg-teal-700"
            aria-label="Next month"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <span />
        )}
      </div>
      <div className="text-[10px] text-gray-700">
        <div className="grid grid-cols-7 border-b border-gray-300">
          {['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => (
            <div key={d} className="border-r border-gray-200 py-1 text-center last:border-r-0">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((v, idx) => {
            if (v === '') {
              return <div key={idx} className="h-7 border-b border-r border-gray-200 last:border-r-0" />;
            }
            const day = new Date(year, month, v);
            const key = toLocalDayKey(day);
            const isSelected = sameDay(day, highlighted);
            const inRange = !isSelected && rangeDays?.has(key);
            const hasEvents = eventDays?.has(key);
            const cls = `relative flex h-7 w-full items-center justify-center border-b border-r border-gray-200 last:border-r-0 ${
              isSelected ? 'bg-teal-600 font-semibold text-white' : inRange ? 'bg-teal-50' : ''
            } ${sameDay(day, now) && !isSelected ? 'font-bold text-teal-700' : ''}`;
            const dot = hasEvents ? (
              <span
                className={`absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${
                  isSelected ? 'bg-white' : 'bg-red-500'
                }`}
                aria-hidden
              />
            ) : null;
            return interactive ? (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectDate?.(day)}
                className={`${cls} hover:bg-teal-100 ${isSelected ? 'hover:bg-teal-600' : ''}`}
                aria-pressed={isSelected}
                aria-label={`${day.toDateString()}${hasEvents ? ' (has events)' : ''}`}
              >
                {v}
                {dot}
              </button>
            ) : (
              <div key={idx} className={cls}>
                {v}
                {dot}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
