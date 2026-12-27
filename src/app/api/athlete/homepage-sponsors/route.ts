import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { listSectionSponsors } from '@/lib/club/sponsors/sponsorPlacementService';
import { getSponsorKitSettings } from '@/lib/club/sponsors/sponsorKitSettingsService';
import type { SponsorSlotItem } from '@/lib/club/sponsors/sponsorSlotTypes';

export const dynamic = 'force-dynamic';

/**
 * User Homepage sponsors for the logged-in athlete: all clubs/teams they belong to, merged.
 * `slots` is the max "1 or 2 at a time" setting among those orgs.
 */
export async function GET(request: NextRequest) {
  try {
    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    const decoded = token ? verifyToken(token) : null;
    const userId = decoded?.userId ? String(decoded.userId) : '';
    if (!userId) return NextResponse.json({ items: [], slots: 1 }, { status: 401 });

    const [clubRows, teamRows] = await Promise.all([
      prisma.clubMember.findMany({
        where: { memberId: userId },
        select: { clubId: true },
      }),
      prisma.teamMember
        .findMany({
          where: { athleteId: userId },
          select: { teamId: true },
        })
        .catch(() => [] as Array<{ teamId: string }>),
    ]);

    const workspaces: Array<{ kind: 'club' | 'team'; id: string }> = [
      ...clubRows.map((r) => ({ kind: 'club' as const, id: r.clubId })),
      ...teamRows.map((r) => ({ kind: 'team' as const, id: r.teamId })),
    ];

    const seen = new Set<string>();
    const items: SponsorSlotItem[] = [];
    let slots: 1 | 2 = 1;

    for (const ws of workspaces) {
      const [sectionItems, settings] = await Promise.all([
        listSectionSponsors(ws, ['user_homepage']),
        getSponsorKitSettings(ws).catch(() => null),
      ]);
      if (settings?.userHomepageSlots === 2) slots = 2;
      for (const item of sectionItems) {
        const key = `${item.id}|${item.kind}|${item.imageUrl}|${item.embedHtml ?? ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(item);
      }
    }

    return NextResponse.json(
      { items, slots },
      { headers: { 'Cache-Control': 'private, max-age=30' } },
    );
  } catch (error) {
    console.error('GET /api/athlete/homepage-sponsors', error);
    return NextResponse.json({ items: [], slots: 1 }, { status: 500 });
  }
}
