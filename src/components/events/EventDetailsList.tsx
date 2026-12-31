'use client';

import { CalendarDays, Euro, Flag, MapPin, Medal, Ticket, Trophy, Users } from 'lucide-react';
import {
  formatEventDate,
  getEventSportLabel,
  type EventDetails,
} from '@/constants/events.constants';

interface EventDetailsListProps {
  event: EventDetails | null | undefined;
  /** compact: small 1-line rows for cards. full: labelled rows for the popup / lists. */
  variant?: 'compact' | 'full';
  className?: string;
}

/** Event fields (date, location, country, sport, type of sport event, participants, cost, ticket deadline). */
export default function EventDetailsList({ event, variant = 'compact', className = '' }: EventDetailsListProps) {
  if (!event) return null;

  const ticketExpired =
    event.ticketExpiresAt != null && new Date(event.ticketExpiresAt).getTime() < Date.now();

  const rows: { key: string; icon: typeof CalendarDays; label: string; value: string; danger?: boolean }[] = [];
  if (event.eventDate) rows.push({ key: 'date', icon: CalendarDays, label: 'Date', value: formatEventDate(event.eventDate) });
  if (event.location) rows.push({ key: 'location', icon: MapPin, label: 'Location', value: event.location });
  if (event.country) rows.push({ key: 'country', icon: Flag, label: 'Country', value: event.country });
  if (event.eventSport) rows.push({ key: 'sport', icon: Medal, label: 'Sport', value: getEventSportLabel(event.eventSport) });
  if (event.eventScope) rows.push({ key: 'scope', icon: Trophy, label: 'Type of sport event', value: event.eventScope });
  const count = event.participantCount;
  if (event.maxParticipants != null) {
    // "current / max" when the API counted participants, e.g. "1 / 20".
    const full = count != null && count >= event.maxParticipants;
    rows.push({
      key: 'max',
      icon: Users,
      label: 'Participants / max',
      value: count != null ? `${count} / ${event.maxParticipants}${full ? ' (full)' : ''}` : String(event.maxParticipants),
      danger: full,
    });
  } else if (count != null) {
    rows.push({ key: 'max', icon: Users, label: 'Participants', value: String(count) });
  }
  if (event.cost) rows.push({ key: 'cost', icon: Euro, label: 'Cost', value: event.cost });
  if (event.ticketExpiresAt) {
    rows.push({
      key: 'ticket',
      icon: Ticket,
      label: 'Tickets until',
      value: formatEventDate(event.ticketExpiresAt) + (ticketExpired ? ' (closed)' : ''),
      danger: ticketExpired,
    });
  }
  if (rows.length === 0) return null;

  if (variant === 'compact') {
    return (
      <ul className={`mt-1.5 space-y-0.5 text-[11px] text-gray-600 ${className}`}>
        {rows.map(({ key, icon: Icon, label, value, danger }) => (
          <li key={key} className={`flex min-w-0 items-center gap-1 ${danger ? 'text-red-600' : ''}`} title={`${label}: ${value}`}>
            <Icon className="h-3 w-3 shrink-0 text-teal-700" aria-hidden />
            <span className="truncate">{value}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <dl className={`grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2 ${className}`}>
      {rows.map(({ key, icon: Icon, label, value, danger }) => (
        <div key={key} className="flex min-w-0 items-start gap-2">
          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden />
          <div className="min-w-0">
            <dt className="text-xs text-gray-500">{label}</dt>
            <dd className={`break-words font-medium ${danger ? 'text-red-600' : 'text-gray-900'}`}>{value}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}
