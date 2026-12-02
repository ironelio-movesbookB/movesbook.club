import { Suspense } from 'react';

/**
 * Shared App Router layout for /club/credits.
 * Page content (Club Credits dashboard) fills a stable full-width shell.
 */
export default function ClubCreditsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full min-w-0 px-2 py-4 sm:px-4 sm:py-6">
      <div className="mx-auto w-full min-w-0 max-w-[1400px]">
        <header className="w-full min-w-0">
          <h1 className="text-xl font-semibold text-gray-900">Club Credits</h1>
          <p className="mt-1 text-sm text-gray-600">
            Suggest the club, send invites, and track your earned credits.
          </p>
        </header>
        <section className="mt-4 w-full min-w-0 overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
          <div className="w-full min-w-0 p-4 md:p-6">
            <Suspense fallback={<p className="text-sm text-gray-500">Loading Club Credits…</p>}>
              {children}
            </Suspense>
          </div>
        </section>
      </div>
    </div>
  );
}
