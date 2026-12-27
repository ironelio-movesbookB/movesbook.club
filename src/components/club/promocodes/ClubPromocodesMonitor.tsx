'use client';

import { Suspense, useEffect, useState } from 'react';
import ClubPromocodesListPage from '@/app/club/promocodes/promoList/page';
import ClubPromocodesInvitesPage from '@/app/club/promocodes/invites/page';
import ClubPromocodesRegistrationsPage from '@/app/club/promocodes/registrations/page';
import ClubPromocodesUsersPage from '@/app/club/promocodes/users/page';
import ClubPromocodesStatisticsPage from '@/app/club/promocodes/statistics/page';
import ClubCreditSettingsPage from '@/app/club/promocodes/settings/page';

type TabKey =
  | 'promoList'
  | 'invites'
  | 'registrations'
  | 'users'
  | 'statistics'
  | 'settings';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'promoList', label: 'Promocodes' },
  { key: 'invites', label: 'Invites sent' },
  { key: 'registrations', label: 'Registrations' },
  { key: 'users', label: 'Users of Promocodes' },
  { key: 'statistics', label: 'Statistics' },
  { key: 'settings', label: 'Settings' },
];

/**
 * Full club promocode admin (all tabs) for embed use — e.g. Super Admin PCU.
 * Syncs `selectedClub` so child pages resolve the correct clubId.
 */
export default function ClubPromocodesMonitor({ clubId }: { clubId: string }) {
  const [tab, setTab] = useState<TabKey>('promoList');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!clubId) return;
    localStorage.setItem('selectedClub', clubId);
    const url = new URL(window.location.href);
    if (url.searchParams.get('clubId') !== clubId) {
      url.searchParams.set('clubId', clubId);
      window.history.replaceState({}, '', url.toString());
    }
    setReady(true);
  }, [clubId]);

  if (!ready) {
    return <p className="text-sm text-gray-500 p-4">Loading promocode monitor…</p>;
  }

  return (
    <div className="w-full min-w-0 space-y-0">
      <nav className="w-full min-w-0 border-b border-gray-200" aria-label="PCU promocode sections">
        <ul className="flex w-full min-w-0 flex-wrap gap-1">
          {TABS.map((t) => (
            <li key={t.key}>
              <button
                type="button"
                onClick={() => setTab(t.key)}
                className={`inline-block px-3 py-2 text-sm font-medium rounded-t-md border border-b-0 -mb-px ${
                  tab === t.key
                    ? 'relative z-10 border-gray-200 border-b-white bg-white text-teal-800'
                    : 'border-transparent bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="w-full min-w-0 overflow-x-auto rounded-b-lg rounded-tr-lg border border-gray-200 border-t-0 bg-white p-4">
        <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}>
          {tab === 'promoList' ? <ClubPromocodesListPage /> : null}
          {tab === 'invites' ? <ClubPromocodesInvitesPage /> : null}
          {tab === 'registrations' ? <ClubPromocodesRegistrationsPage /> : null}
          {tab === 'users' ? <ClubPromocodesUsersPage /> : null}
          {tab === 'statistics' ? <ClubPromocodesStatisticsPage /> : null}
          {tab === 'settings' ? <ClubCreditSettingsPage /> : null}
        </Suspense>
      </div>
    </div>
  );
}
