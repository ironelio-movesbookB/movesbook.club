import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import {
  loadHomepageSections,
  saveHomepageSections,
} from '@/lib/showcase/homepageSectionsStore';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const sections = await loadHomepageSections();
  return NextResponse.json({ sections });
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const sections = await saveHomepageSections({
    showProfiles: body.showProfiles,
    showTestimonials: body.showTestimonials,
  });
  return NextResponse.json({ sections });
}
