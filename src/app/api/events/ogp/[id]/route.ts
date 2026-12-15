import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthWithUser } from '@/app/api/news/auth';
import { pickEventDetails, eventDetailsToDbData } from '@/constants/events.constants';

function parseJsonArray(value: unknown): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) return value.filter((x): x is string => typeof x === 'string');
  if (typeof value === 'string') {
    try {
      const a = JSON.parse(value);
      return Array.isArray(a) ? a.filter((x: unknown): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** Only super admin, admin, or the article creator can delete. Admin/super_admin: permanent delete. Creator: soft delete (row kept, visible to admin). */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthWithUser(request);
  if (auth instanceof NextResponse) return auth;
  const { userId, isAdmin } = auth;
  const { id } = await params;

  try {
    const existing = await prisma.eventOgpArticle.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    }

    const isCreator = existing.userId === userId;
    const canDelete = isAdmin || isCreator;
    if (!canDelete) {
      return NextResponse.json(
        { error: 'Only super admin, admin, or the article creator can delete OGP articles' },
        { status: 403 }
      );
    }

    if (isAdmin) {
      await prisma.eventOgpArticle.delete({ where: { id } });
    } else {
      const softDeletedAt = new Date();
      await prisma.eventOgpArticle.update({
        where: { id },
        data: { deletedAt: softDeletedAt, deletedByUserId: userId },
      });
      // Creator soft delete: return deletedAt so the client keeps the item for "Show deleted by me".
      return NextResponse.json({ ok: true, deletedAt: softDeletedAt.toISOString() });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('DELETE /api/events/ogp/[id]', e);
    return NextResponse.json({ error: 'Failed to delete article' }, { status: 500 });
  }
}

/** Only super admin, admin, or the article creator can update OGP visibility settings. */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthWithUser(request);
  if (auth instanceof NextResponse) return auth;
  const { userId, isAdmin } = auth;
  const { id } = await params;

  try {
    const existing = await prisma.eventOgpArticle.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    }

    const isCreator = existing.userId === userId;
    const canUpdate = isAdmin || isCreator;
    if (!canUpdate) {
      return NextResponse.json(
        { error: 'Only super admin, admin, or the article creator can update OGP settings' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const data: {
      topic?: string;
      customDescription?: string | null;
      visibilityUserTypes?: string;
      visibilityCountries?: string;
      visibilityLanguages?: string;
      visibilitySports?: string;
      expiresAt?: Date | null;
    } = {};

    if (body.topic !== undefined && typeof body.topic === 'string' && body.topic.trim()) {
      data.topic = body.topic.trim();
    }
    if (body.customDescription !== undefined) {
      data.customDescription = typeof body.customDescription === 'string'
        ? (body.customDescription.trim() || null)
        : null;
    }
    if (body.visibilityUserTypes !== undefined) {
      data.visibilityUserTypes = JSON.stringify(parseJsonArray(body.visibilityUserTypes));
    }
    if (body.visibilityCountries !== undefined) {
      data.visibilityCountries = JSON.stringify(parseJsonArray(body.visibilityCountries));
    }
    if (body.visibilityLanguages !== undefined) {
      data.visibilityLanguages = JSON.stringify(parseJsonArray(body.visibilityLanguages));
    }
    if (body.visibilitySports !== undefined) {
      data.visibilitySports = JSON.stringify(parseJsonArray(body.visibilitySports));
    }
    if (body.expiresAt !== undefined) {
      data.expiresAt = body.expiresAt != null && body.expiresAt !== ''
        ? new Date(body.expiresAt)
        : null;
    }
    if (body.inGlobalNews !== undefined && typeof body.inGlobalNews === 'boolean') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Only admins can change Global Events' }, { status: 403 });
      }
      (data as { inGlobalNews?: boolean }).inGlobalNews = body.inGlobalNews;
    }

    // Full edit (pencil → Edit event): title / media / URL / subtitle + event fields.
    const full = data as Record<string, unknown>;
    if (body.title !== undefined) {
      const t = typeof body.title === 'string' ? body.title.trim() : '';
      if (!t) return NextResponse.json({ error: 'Title is required' }, { status: 400 });
      full.title = t;
    }
    if (body.url !== undefined) {
      const u = typeof body.url === 'string' ? body.url.trim() : '';
      if (!u) return NextResponse.json({ error: 'URL is required' }, { status: 400 });
      full.url = u;
    }
    if (body.image !== undefined) full.image = typeof body.image === 'string' && body.image.trim() ? body.image.trim() : null;
    if (body.description !== undefined) {
      full.description = typeof body.description === 'string' && body.description.trim() ? body.description.trim() : null;
    }
    if (body.languageCode !== undefined) {
      full.languageCode = typeof body.languageCode === 'string' && body.languageCode.trim() ? body.languageCode.trim() : null;
    }
    const EVENT_KEYS = ['eventDate', 'location', 'eventSport', 'eventScope', 'maxParticipants', 'cost', 'ticketExpiresAt'] as const;
    if (EVENT_KEYS.some((k) => body[k] !== undefined)) {
      const merged = { ...pickEventDetails(existing as unknown as Record<string, unknown>) };
      const incoming = pickEventDetails(body);
      for (const k of EVENT_KEYS) {
        if (body[k] !== undefined) (merged as Record<string, unknown>)[k] = incoming[k];
      }
      Object.assign(full, eventDetailsToDbData(merged));
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    await prisma.eventOgpArticle.update({
      where: { id },
      data,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('PATCH /api/events/ogp/[id]', e);
    return NextResponse.json({ error: 'Failed to update article settings' }, { status: 500 });
  }
}
