import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import {
  createTestimonial,
  deleteTestimonials,
  listTestimonials,
} from '@/lib/testimonials/testimonialService';

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const sp = new URL(request.url).searchParams;
  const entries = await listTestimonials({
    userType: sp.get('userType'),
    country: sp.get('country'),
    sport: sp.get('sport'),
    q: sp.get('q'),
  });
  return NextResponse.json({ entries });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const manualName = String(body.manualName || body.name || '').trim();
  if (!manualName) {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 });
  }
  const entry = await createTestimonial({
    userId: body.userId || null,
    manualName,
    sport: body.sport,
    country: body.country,
    referencesLabel: body.referencesLabel,
    photoUrl: body.photoUrl,
    documentUrl: body.documentUrl,
    messagesJson: body.messagesJson || body.messages,
    displayUntil: body.displayUntil,
    userType: body.userType,
    enabled: body.enabled,
  });
  return NextResponse.json({ entry }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
  const result = await deleteTestimonials(ids);
  return NextResponse.json(result);
}
