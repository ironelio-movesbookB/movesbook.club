import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import {
  deleteTestimonials,
  getTestimonial,
  updateTestimonial,
} from '@/lib/testimonials/testimonialService';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { id } = await context.params;
  const entry = await getTestimonial(id);
  if (!entry) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ entry });
}

export async function PATCH(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const entry = await updateTestimonial(id, {
    userId: body.userId,
    manualName: body.manualName ?? body.name,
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
  return NextResponse.json({ entry });
}

export async function DELETE(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { id } = await context.params;
  await deleteTestimonials([id]);
  return NextResponse.json({ ok: true });
}
