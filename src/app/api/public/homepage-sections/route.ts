import { NextResponse } from 'next/server';
import { loadHomepageSections } from '@/lib/showcase/homepageSectionsStore';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sections = await loadHomepageSections();
    return NextResponse.json({ sections });
  } catch (error) {
    console.error('homepage-sections GET', error);
    return NextResponse.json({
      sections: { showProfiles: true, showTestimonials: true },
    });
  }
}
