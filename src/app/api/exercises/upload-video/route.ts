import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { getServerPublicDir, verifyPublicFile } from '@/lib/serverPublicDir';
import {
  EXERCISE_VIDEO_MAX_BYTES,
  EXERCISE_VIDEO_MIME_EXT,
  EXERCISE_VIDEO_PREFIX,
} from '@/lib/exercises/exerciseMedia';
import { requireAuthWithUser } from '../auth';

export const dynamic = 'force-dynamic';

/** Add OGP exercise → "Local": uploads the video file. */
export async function POST(request: NextRequest) {
  const auth = await requireAuthWithUser(request);
  if (auth instanceof NextResponse) return auth;
  if ((auth.userType ?? '').toUpperCase() === 'ATHLETE') {
    return NextResponse.json({ error: 'Athletes cannot create OGP exercises' }, { status: 403 });
  }

  try {
    const file = (await request.formData()).get('file');
    if (!(file instanceof Blob) || file.size === 0) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }
    if (file.size > EXERCISE_VIDEO_MAX_BYTES) {
      return NextResponse.json({ error: 'The video exceeds the 80MB limit' }, { status: 400 });
    }
    const ext = EXERCISE_VIDEO_MIME_EXT[file.type];
    if (!ext) {
      return NextResponse.json({ error: 'Invalid file type. Use an MP4 or WebM video.' }, { status: 400 });
    }

    const uploadDir = join(getServerPublicDir(), 'uploads', 'exercises');
    await mkdir(uploadDir, { recursive: true });
    const fileName = `exercise_${Date.now()}_${randomUUID()}.${ext}`;
    const filePath = join(uploadDir, fileName);
    await writeFile(filePath, Buffer.from(await file.arrayBuffer()));
    if (!(await verifyPublicFile(filePath))) {
      return NextResponse.json({ error: 'Upload saved but file verification failed' }, { status: 500 });
    }

    return NextResponse.json({ success: true, path: `${EXERCISE_VIDEO_PREFIX}${fileName}` });
  } catch (e) {
    console.error('POST /api/exercises/upload-video', e);
    return NextResponse.json({ error: 'Failed to upload the video' }, { status: 500 });
  }
}
