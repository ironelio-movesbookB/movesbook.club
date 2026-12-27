import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import {
  createTestimonialList,
  listTestimonialLists,
} from '@/lib/testimonials/testimonialService';

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const lists = await listTestimonialLists();
  return NextResponse.json({ lists });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const name = String(body.name || '').trim();
  if (!name) return NextResponse.json({ error: 'List name is required' }, { status: 400 });
  const ids = Array.isArray(body.testimonialIds)
    ? body.testimonialIds.map(String)
    : Array.isArray(body.ids)
      ? body.ids.map(String)
      : [];
  const list = await createTestimonialList(name, ids);
  return NextResponse.json({ list }, { status: 201 });
}
