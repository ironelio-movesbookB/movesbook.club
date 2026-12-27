'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getAdminBearerToken } from '@/lib/admin/clientAdminAuth';
import { AppSettingsNav } from '@/components/admin/app-settings/AppSettingsNav';
import { DashboardSearch } from '@/components/admin/app-settings/DashboardSearch';

/**
 * Global settings → Movesbook Apps → App settings.
 * CMS for the FitAI Coach mobile app (ported from the former standalone
 * app-setting-dashboard). Uses the normal super-admin session.
 */
export default function AppSettingsLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getAdminBearerToken()) {
      router.push('/admin/login');
      return;
    }
    setReady(true);
  }, [router]);

  if (!ready) return null;

  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-950 text-zinc-100 [color-scheme:dark]">
      <header className="sticky top-0 z-40 border-b border-zinc-800 bg-zinc-950/95 px-6 py-3 backdrop-blur md:px-10">
        <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
          <p className="text-xs uppercase tracking-[0.2em] text-[#FF7800]">FitAI Coach</p>
          <h1 className="text-lg font-semibold">App settings</h1>
          <p className="text-xs text-zinc-400">Mobile app CMS</p>
        </div>
        <AppSettingsNav />
        <div className="mt-3">
          <DashboardSearch variant="bar" />
        </div>
      </header>
      <div className="flex-1 px-6 py-8 md:px-10">{children}</div>
    </div>
  );
}
