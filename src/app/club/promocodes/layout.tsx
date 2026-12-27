import { Suspense } from 'react';
import ClubPromocodesTabs from '@/components/club/promocodes/ClubPromocodesTabs';

/**
 * Shared App Router layout for all /club/promocodes/* tabs.
 * Keeps title + tabs + content panel at one fixed width so switching tabs
 * does not change the page shell.
 */
export default function ClubPromocodesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full min-w-0 px-2 py-4 sm:px-4 sm:py-6">
      <div className="mx-auto w-full min-w-0 max-w-[1400px]">
        <header className="w-full min-w-0">
          <h1 className="text-xl font-semibold text-gray-900">Promocodes - promote the club</h1>
          <p className="mt-1 text-sm text-gray-600">
            Manage club promocodes, invites, registrations, and credit settings.
          </p>
        </header>

        <Suspense fallback={<div className="mt-4 h-10 w-full rounded bg-gray-50 animate-pulse" />}>
          <ClubPromocodesTabs />
        </Suspense>

        <section className="mt-0 w-full min-w-0 overflow-x-auto rounded-b-lg rounded-tr-lg border border-gray-200 border-t-0 bg-white shadow-sm">
          <div className="w-full min-w-0 p-4 md:p-6">
            <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}>
              {children}
            </Suspense>
          </div>
        </section>
      </div>
    </div>
  );
}
