import { NextRequest, NextResponse } from 'next/server';
import { buildContext, fetchPackagesTable, readShareToken } from '@/lib/clubSubscriptionPackages.server';
import { getPublicSiteBanner } from '@/lib/club/website/websiteService';

export const dynamic = 'force-dynamic';

/** Read-only packages table behind a "Get link" URL. Legacy: shared_subscription_packages. */
export async function GET(request: NextRequest) {
  try {
    const shared = readShareToken(
      request.nextUrl.searchParams.get('data') ?? '',
      request.nextUrl.searchParams.get('token') ?? ''
    );
    if (!shared) return NextResponse.json({ error: 'Invalid or expired link.' }, { status: 403 });

    const context = await buildContext(shared.userId, shared.clubId);
    const [{ services, packages, hideUnusedTypologyIds }, banner] = await Promise.all([
      fetchPackagesTable(context),
      // The club banner (as on its website) is optional: the table is shown even if it fails.
      context.club?.id
        ? getPublicSiteBanner(context.club.id).catch((e) => {
            console.error('shared-subscription-packages banner:', e);
            return null;
          })
        : Promise.resolve(null),
    ]);
    // Link of one course only: the other courses are not sent at all.
    const shownPackages = shared.typologyId ? packages.filter((p) => p.typologyId === shared.typologyId) : packages;
    return NextResponse.json({ club: context.club, services, packages: shownPackages, hideUnusedTypologyIds, banner });
  } catch (error) {
    console.error('GET public shared-subscription-packages:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
