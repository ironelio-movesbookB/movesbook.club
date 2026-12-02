import { NextRequest, NextResponse } from 'next/server';
import { getCurrentListTestimonials } from '@/lib/testimonials/testimonialService';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const data = await getCurrentListTestimonials({
      lang: searchParams.get('lang'),
      userType: searchParams.get('userType'),
      country: searchParams.get('country'),
      random: searchParams.get('random') === '1' || searchParams.get('random') === 'true',
    });
    return NextResponse.json(data);
  } catch (error) {
    console.error('public testimonials GET', error);
    return NextResponse.json({ error: 'Failed to load testimonials' }, { status: 500 });
  }
}
