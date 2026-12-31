'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import EventMedia from '@/components/events/EventMedia';

export type SidebarEventItem = {
  id: string;
  title: string;
  /** yyyy-mm-dd */
  date: string | null;
  place: string | null;
  /** Picture or video of the event. */
  media: string | null;
  /** Opens this page… */
  href?: string;
  /** …or calls this. */
  onOpen?: () => void;
};

/** Events visible without scrolling. */
const PREVIEW = 2;

const ROW_CLASS = 'block w-full px-3 py-2 text-left text-[11px] text-gray-800 hover:bg-gray-50';

/** Right sidebar events: picture, name, then date · place. More than 2 events scroll. */
export default function SidebarEventList({
  items,
  emptyLabel,
}: {
  items: SidebarEventItem[];
  emptyLabel: ReactNode;
}) {
  return (
    <div
      className={`border-b border-gray-300 bg-white ${
        items.length > PREVIEW ? 'max-h-[14rem] overflow-y-auto' : ''
      }`}
    >
      {items.length === 0 ? (
        <div className="px-3 py-3 text-[11px] text-gray-500">{emptyLabel}</div>
      ) : (
        <ul className="divide-y divide-gray-200">
          {items.map((item) => {
            const media = item.media?.trim();
            const content = (
              <>
                {media ? <EventMedia media={media} className="mb-1.5 h-14 w-full rounded" /> : null}
                <span className="block truncate font-semibold text-red-600">{item.title}</span>
                <span className="block text-gray-500">
                  {[item.date, item.place].filter(Boolean).join(' · ')}
                </span>
              </>
            );
            return (
              <li key={item.id}>
                {item.href ? (
                  <Link href={item.href} className={ROW_CLASS}>
                    {content}
                  </Link>
                ) : (
                  <button type="button" onClick={item.onOpen} className={ROW_CLASS}>
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
