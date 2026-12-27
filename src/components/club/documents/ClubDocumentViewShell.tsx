'use client';

import type { ReactNode } from 'react';
import ModernNavbar from '@/components/ModernNavbar';
import AthleteLegacyBanner from '@/components/athlete/AthleteLegacyBanner';

type Props = {
  clubName: string;
  logoUrl: string | null;
  bannerUrl?: string | null;
  title: string;
  children: ReactNode;
};

/**
 * Shared / Get-link document chrome:
 * Movesbook brand strip (no nav/search/user) + club graphic banner (no Upgrade/Logger) + content.
 * No left/right sidebars or display-options toolbar (shell is already bare on these routes).
 */
export default function ClubDocumentViewShell({
  clubName,
  logoUrl,
  bannerUrl = null,
  title,
  children,
}: Props) {
  return (
    <div className="min-h-screen bg-gray-50">
      <ModernNavbar hideContentNav />
      <div className="w-full px-2 pt-2 md:px-4">
        <AthleteLegacyBanner
          profile={{
            name: clubName || 'Club',
            image: logoUrl,
          }}
          primaryClubName={clubName || null}
          entityLogoUrl={logoUrl}
          entityBannerUrl={bannerUrl}
          t={(key) => key}
        />
      </div>
      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        <h1 className="mb-4 text-2xl font-semibold text-gray-900">{title}</h1>
        {children}
      </main>
    </div>
  );
}
