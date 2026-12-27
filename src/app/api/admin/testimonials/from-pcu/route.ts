import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import {
  importTestimonialsFromPcu,
  listPcuTestimonialCandidates,
} from '@/lib/testimonials/testimonialService';

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const pcu = await listPcuTestimonialCandidates();
  return NextResponse.json({ pcu });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const userIds = Array.isArray(body.userIds) ? body.userIds.map(String) : [];
  if (!userIds.length) {
    return NextResponse.json({ error: 'Select one or more PCU users' }, { status: 400 });
  }
  const result = await importTestimonialsFromPcu(userIds);
  return NextResponse.json(result, { status: 201 });
}
