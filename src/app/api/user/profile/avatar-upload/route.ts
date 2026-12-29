import { NextRequest, NextResponse } from 'next/server';
import { prisma, prismaConnect, resetPrismaClient } from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import {
  ensureUserImageLongText,
  isClosedConnectionError,
  toAvatarDataUrl,
} from '@/lib/profilePhotoStorage';

export const dynamic = 'force-dynamic';

/** Incoming file size limit (same as operator photo). */
const MAX_BYTES = 2 * 1024 * 1024;

async function saveUserImage(userId: string, dataUrl: string) {
  return prisma.user.update({
    where: { id: userId },
    data: { image: dataUrl },
    select: { id: true, image: true },
  });
}

/**
 * Athlete profile photo — same storage model as operator photo (data URL in DB),
 * with sharp compression so MySQL accepts the packet without raising max_allowed_packet.
 */
export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.replace('Bearer ', '');
    const decoded = verifyToken(token);
    if (!decoded?.userId) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const form = await request.formData().catch(() => null);
    if (!form) {
      return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
    }

    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'file is required' }, { status: 400 });
    }

    if (!file.type?.startsWith('image/')) {
      return NextResponse.json({ error: 'Only image files are allowed' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.byteLength > MAX_BYTES) {
      return NextResponse.json({ error: 'Image is too large (max 2MB)' }, { status: 413 });
    }

    await ensureUserImageLongText();

    let dataUrl: string;
    try {
      dataUrl = await toAvatarDataUrl(buffer);
    } catch {
      return NextResponse.json({ error: 'Invalid or unsupported image file' }, { status: 400 });
    }

    let updated;
    try {
      updated = await saveUserImage(decoded.userId, dataUrl);
    } catch (firstError) {
      if (!isClosedConnectionError(firstError)) throw firstError;
      await resetPrismaClient();
      await prismaConnect();
      updated = await saveUserImage(decoded.userId, dataUrl);
    }

    return NextResponse.json({
      success: true,
      imageUrl: updated.image,
      path: updated.image,
    });
  } catch (error: unknown) {
    console.error('Error uploading profile avatar:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { error: 'Failed to upload profile photo', details: message },
      { status: 500 },
    );
  }
}
