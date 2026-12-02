'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

export type ClubPromocodeTab =
  | 'promoList'
  | 'invites'
  | 'registrations'
  | 'users'
  | 'statistics'
  | 'settings';

const TABS: { key: ClubPromocodeTab; href: string; label: string }[] = [
  { key: 'promoList', href: '/club/promocodes/promoList', label: 'Promocodes' },
  { key: 'invites', href: '/club/promocodes/invites', label: 'Invites sent' },
  { key: 'registrations', href: '/club/promocodes/registrations', label: 'Registrations' },
  { key: 'users', href: '/club/promocodes/users', label: 'Users of Promocodes' },
  { key: 'statistics', href: '/club/promocodes/statistics', label: 'Statistics' },
  { key: 'settings', href: '/club/promocodes/settings', label: 'Settings' },
];

function activeTabFromPath(pathname: string): ClubPromocodeTab {
  if (pathname.includes('/promoList')) return 'promoList';
  if (pathname.includes('/invites') || pathname.includes('/promoAll')) return 'invites';
  if (pathname.includes('/registrations')) return 'registrations';
  if (pathname.includes('/users')) return 'users';
  if (pathname.includes('/statistics')) return 'statistics';
  if (pathname.includes('/settings')) return 'settings';
  return 'promoList';
}

export default function ClubPromocodesTabs() {
  const pathname = usePathname() || '';
  const searchParams = useSearchParams();
  const active = activeTabFromPath(pathname);
  const clubId =
    searchParams?.get('clubId') ||
    (typeof window !== 'undefined' ? localStorage.getItem('selectedClub') || '' : '');

  return (
    <nav className="mt-4 w-full min-w-0 border-b border-gray-200" aria-label="Promocodes sections">
      <ul className="flex w-full min-w-0 flex-wrap gap-1">
        {TABS.map((tab) => {
          const isActive = active === tab.key;
          const href = clubId
            ? `${tab.href}?clubId=${encodeURIComponent(clubId)}`
            : tab.href;
          return (
            <li key={tab.key}>
              <Link
                href={href}
                className={`inline-block px-4 py-2 text-sm font-medium rounded-t-md border border-b-0 -mb-px transition-colors ${
                  isActive
                    ? 'bg-white text-teal-800 border-gray-200 border-b-white relative z-10'
                    : 'bg-gray-50 text-gray-600 border-transparent hover:text-teal-700 hover:bg-gray-100'
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
