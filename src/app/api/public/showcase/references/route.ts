import { NextRequest, NextResponse } from 'next/server';
import { listShowcaseItems } from '@/lib/showcase/showcaseUsers';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const items = await listShowcaseItems({
      surface: 'reference',
      tab: searchParams.get('tab'),
      country: searchParams.get('country'),
      sport: searchParams.get('sport'),
      q: searchParams.get('q'),
      sort: searchParams.get('sort'),
      viewerType: searchParams.get('viewerType'),
      language: searchParams.get('language'),
    });
    return NextResponse.json({
      items: items.map((i) => ({
        id: i.id,
        displayName: i.displayName,
        userTypeHint: i.userTypeHint,
        category: i.category,
        country: i.country,
        locality: i.locality || null,
        sport: i.sport,
        bannerUrl: i.bannerUrl,
        photoUrl: i.photoUrl,
        linkUrl: i.linkUrl || null,
        userId: i.userId,
      })),
    });
  } catch (error) {
    console.error('showcase references GET', error);
    return NextResponse.json({ error: 'Failed to load references' }, { status: 500 });
  }
}
