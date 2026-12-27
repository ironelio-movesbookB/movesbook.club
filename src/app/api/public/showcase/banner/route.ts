import { NextRequest, NextResponse } from 'next/server';
import { listShowcaseItems } from '@/lib/showcase/showcaseUsers';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const items = await listShowcaseItems({
      surface: 'banner',
      category: searchParams.get('category'),
      sport: searchParams.get('sport'),
      country: searchParams.get('country'),
      q: searchParams.get('q'),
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
        photoUrl: i.photoUrl,
        linkUrl: i.linkUrl || null,
        userId: i.userId,
        allowVisitors: i.allowVisitors || {
          profile: false,
          biography: false,
          mail: false,
        },
      })),
    });
  } catch (error) {
    console.error('showcase banner GET', error);
    return NextResponse.json({ error: 'Failed to load banner users' }, { status: 500 });
  }
}
