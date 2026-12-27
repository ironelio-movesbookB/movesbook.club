'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

type PublicEventCard = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  location?: string | null;
  publicToken?: string | null;
  bannerUrl?: string | null;
  coverUrl?: string | null;
};

const PREVIEW = 2;
const SCROLL_MAX = 7;

/**
 * Top-of-events sidebar: upcoming internal Club/Team events (max 2 visible, scroll up to 7).
 * Always shows the event banner/cover when present.
 */
export default function InternalEventsSidebarBlock({
  orgId,
  orgKind = 'club',
}: {
  orgId?: string | null;
  orgKind?: 'club' | 'team';
}) {
  const [events, setEvents] = useState<PublicEventCard[]>([]);
  const label = orgKind === 'team' ? 'Team' : 'Club';

  useEffect(() => {
    if (!orgId) {
      setEvents([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/public/club-events/${encodeURIComponent(orgId)}`)
      .then((res) => (res.ok ? res.json() : { events: [] }))
      .then((d: { events?: PublicEventCard[] }) => {
        if (!cancelled) setEvents((d.events ?? []).slice(0, SCROLL_MAX));
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  if (!orgId) return null;

  const seeAllHref = `/club-events/${encodeURIComponent(orgId)}`;

  return (
    <div className="mb-4">
      <div className="flex items-center justify-between bg-gray-900 px-3 py-2 text-white">
        <h4 className="text-[11px] font-bold uppercase tracking-wide">
          Internal events of the {label}
        </h4>
        <Link href={seeAllHref} className="text-[10px] font-semibold text-red-400 hover:text-red-300">
          See others
        </Link>
      </div>
      <div
        className={`border-b border-gray-300 bg-white ${
          events.length > PREVIEW ? 'max-h-[14rem] overflow-y-auto' : ''
        }`}
      >
        {events.length === 0 ? (
          <div className="px-3 py-3 text-[11px] text-gray-500">No upcoming events</div>
        ) : (
          <ul className="divide-y divide-gray-200">
            {events.map((ev) => {
              const href = ev.publicToken
                ? `/club-events/${encodeURIComponent(orgId)}/${encodeURIComponent(ev.publicToken)}`
                : seeAllHref;
              const image = (ev.bannerUrl || ev.coverUrl || '').trim();
              return (
                <li key={ev.id}>
                  <Link
                    href={href}
                    className="block px-3 py-2 text-[11px] text-gray-800 hover:bg-gray-50"
                  >
                    {image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={image}
                        alt=""
                        className="mb-1.5 h-14 w-full rounded object-cover"
                      />
                    ) : null}
                    <div className="font-semibold text-red-600 truncate">{ev.name}</div>
                    <div className="text-gray-500">
                      {ev.startDate}
                      {ev.location ? ` · ${ev.location}` : ''}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
