import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import {
  addTestimonialsToList,
  deleteTestimonialList,
  renameTestimonialList,
  replaceTestimonialListItems,
  setCurrentTestimonialList,
} from '@/lib/testimonials/testimonialService';
import { prisma } from '@/lib/prisma';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { id } = await context.params;
  const list = await prisma.testimonialList.findUnique({
    where: { id },
    include: {
      items: {
        orderBy: { sortOrder: 'asc' },
        include: {
          testimonial: {
            select: {
              id: true,
              manualName: true,
              userType: true,
              country: true,
              sport: true,
              photoUrl: true,
              enabled: true,
            },
          },
        },
      },
    },
  });
  if (!list) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ list });
}

export async function PATCH(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));

  if (body.setCurrent === true) {
    const list = await setCurrentTestimonialList(id);
    return NextResponse.json({ list });
  }
  if (body.name) {
    const list = await renameTestimonialList(id, String(body.name));
    return NextResponse.json({ list });
  }
  return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
}

export async function POST(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const ids = Array.isArray(body.testimonialIds)
    ? body.testimonialIds.map(String)
    : Array.isArray(body.ids)
      ? body.ids.map(String)
      : [];
  const list = await addTestimonialsToList(id, ids);
  return NextResponse.json({ list });
}

export async function PUT(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const ids = Array.isArray(body.testimonialIds)
    ? body.testimonialIds.map(String)
    : Array.isArray(body.ids)
      ? body.ids.map(String)
      : [];
  const list = await replaceTestimonialListItems(id, ids);
  return NextResponse.json({ list });
}

export async function DELETE(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { id } = await context.params;
  await deleteTestimonialList(id);
  return NextResponse.json({ ok: true });
}
