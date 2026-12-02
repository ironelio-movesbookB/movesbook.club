import { Suspense } from 'react';

/**
 * Public App Router layout for /club/join (promocode invite).
 * Stable centered shell; page supplies only the form content.
 */
export default function ClubJoinLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen w-full min-w-0 justify-center bg-slate-50 px-4 py-10">
      <div className="w-full min-w-0 max-w-lg">
        <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}>{children}</Suspense>
      </div>
    </div>
  );
}
