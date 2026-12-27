import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { prisma } from '@/lib/prisma';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const data: Record<string, unknown> = {};

  if (body.displayName !== undefined) data.displayName = String(body.displayName).trim();
  if (body.kind !== undefined) data.kind = String(body.kind);
  if (body.userId !== undefined) data.userId = body.userId ? String(body.userId) : null;
  if (body.userTypeHint !== undefined) {
    data.userTypeHint = String(body.userTypeHint).slice(0, 191);
  }
  if (body.photoUrl !== undefined) data.photoUrl = body.photoUrl ? String(body.photoUrl) : null;
  if (body.bannerUrl !== undefined) data.bannerUrl = body.bannerUrl ? String(body.bannerUrl) : null;
  if (body.country !== undefined) data.country = body.country ? String(body.country) : null;
  if (body.locality !== undefined) {
    data.locality = body.locality ? String(body.locality).slice(0, 120) : null;
  }
  if (body.linkUrl !== undefined) {
    data.linkUrl = body.linkUrl ? String(body.linkUrl).slice(0, 500) : null;
  }
  if (body.sport !== undefined) data.sport = body.sport ? String(body.sport) : null;
  if (body.sortOrder !== undefined) data.sortOrder = Number(body.sortOrder) || 0;
  if (body.enabled !== undefined) data.enabled = Boolean(body.enabled);

  if (body.showInBanner !== undefined || body.showInReferenceList !== undefined) {
    const current = await prisma.showcaseUserEntry.findUnique({ where: { id } });
    if (!current) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const showBanner =
      body.showInBanner !== undefined
        ? Boolean(body.showInBanner)
        : current.kind === 'banner' || current.kind === 'both';
    const showReference =
      body.showInReferenceList !== undefined
        ? Boolean(body.showInReferenceList)
        : current.kind === 'reference' || current.kind === 'both';
    if (!showBanner && !showReference) {
      return NextResponse.json(
        { error: 'Enable homepage banner and/or reference list display' },
        { status: 400 },
      );
    }
    data.kind =
      showBanner && showReference ? 'both' : showReference ? 'reference' : 'banner';
  }

  const entry = await prisma.showcaseUserEntry.update({ where: { id }, data });
  return NextResponse.json({ entry });
}

export async function DELETE(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { id } = await context.params;
  await prisma.showcaseUserEntry.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
