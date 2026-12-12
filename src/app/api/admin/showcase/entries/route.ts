import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { prisma } from '@/lib/prisma';
import { listAdminShowcaseEntries } from '@/lib/showcase/showcaseUsers';

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const kind = new URL(request.url).searchParams.get('kind') as 'banner' | 'reference' | null;
  const data = await listAdminShowcaseEntries(kind || undefined);
  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const displayName = String(body.displayName || '').trim();
  if (!displayName) {
    return NextResponse.json({ error: 'displayName is required' }, { status: 400 });
  }

  const flagsProvided =
    body.showInBanner !== undefined || body.showInReferenceList !== undefined;
  const showBanner = flagsProvided
    ? Boolean(body.showInBanner)
    : body.kind === 'banner' || body.kind === 'both';
  const showReference = flagsProvided
    ? Boolean(body.showInReferenceList)
    : body.kind === 'reference' || body.kind === 'both';

  if (!showBanner && !showReference) {
    return NextResponse.json(
      { error: 'Enable homepage banner and/or reference list display' },
      { status: 400 },
    );
  }

  const kind =
    showBanner && showReference
      ? 'both'
      : showReference
        ? 'reference'
        : 'banner';

  const entry = await prisma.showcaseUserEntry.create({
    data: {
      kind,
      userId: body.userId ? String(body.userId) : null,
      displayName,
      userTypeHint: String(body.userTypeHint || 'athlete').slice(0, 191),
      photoUrl: body.photoUrl ? String(body.photoUrl) : null,
      bannerUrl: body.bannerUrl ? String(body.bannerUrl) : null,
      country: body.country ? String(body.country) : null,
      locality: body.locality ? String(body.locality).slice(0, 120) : null,
      linkUrl: body.linkUrl ? String(body.linkUrl).slice(0, 500) : null,
      sport: body.sport ? String(body.sport) : null,
      sortOrder: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0,
      enabled: body.enabled !== false,
    },
  });
  return NextResponse.json({ entry }, { status: 201 });
}
