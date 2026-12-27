import { NextRequest, NextResponse } from 'next/server';
import { listSectionSponsorsForOrg } from '@/lib/club/sponsors/sponsorPlacementService';
import { isSponsorSectionKey, type SponsorSectionKey } from '@/lib/club/sponsors/sponsorConstants';
import { findPublicOrg } from '@/lib/club/publicOrg';
import { getSponsorKitSettings } from '@/lib/club/sponsors/sponsorKitSettingsService';

export const dynamic = 'force-dynamic';

/** `?org=<club or team id>&sections=members_app,online_shop` */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const org = (sp.get('org') ?? '').trim();
  const sections = (sp.get('sections') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(isSponsorSectionKey) as SponsorSectionKey[];
  if (!org || sections.length === 0) return NextResponse.json({ items: [], slots: 1, membersAppPosition: 'bottom' });
  try {
    const items = await listSectionSponsorsForOrg(org, sections);
    let slots: 1 | 2 = 1;
    let membersAppPosition: 'top' | 'bottom' = 'bottom';
    if (sections.includes('user_homepage') || sections.includes('members_app')) {
      const publicOrg = await findPublicOrg(org);
      if (publicOrg) {
        const settings = await getSponsorKitSettings({ kind: publicOrg.kind, id: publicOrg.id }).catch(() => null);
        if (settings?.userHomepageSlots === 2) slots = 2;
        if (settings?.membersAppPosition === 'top') membersAppPosition = 'top';
      }
    }
    return NextResponse.json(
      { items, slots, membersAppPosition },
      { headers: { 'Cache-Control': 'public, max-age=60' } },
    );
  } catch (error) {
    console.error('GET /api/public/sponsors/placements', error);
    return NextResponse.json({ items: [], slots: 1, membersAppPosition: 'bottom' }, { status: 500 });
  }
}
