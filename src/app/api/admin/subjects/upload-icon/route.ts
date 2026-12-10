import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { getServerPublicDir } from '@/lib/serverPublicDir';
import { subjectAdminGuard, subjectServerError } from '@/lib/subjects/subjectApiAuth';

export const dynamic = 'force-dynamic';

const MAX_SIZE = 5 * 1024 * 1024;
const EXT_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

/** Subject icon upload → /uploads/subjects/<file> (served through /api/media/uploads/subjects/...). */
export async function POST(request: NextRequest) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: 'No file provided' }, { status: 400 });
    }
    const ext = EXT_BY_TYPE[file.type];
    if (!ext) {
      return NextResponse.json(
        { success: false, error: 'Only JPEG, PNG, GIF or WebP images are allowed' },
        { status: 400 },
      );
    }
    if (file.size > MAX_SIZE) {
      return NextResponse.json({ success: false, error: 'File size exceeds 5MB limit' }, { status: 400 });
    }
    const dir = join(getServerPublicDir(), 'uploads', 'subjects');
    await mkdir(dir, { recursive: true });
    const name = `subject_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
    await writeFile(join(dir, name), Buffer.from(await file.arrayBuffer()));
    return NextResponse.json({ success: true, path: `/uploads/subjects/${name}` });
  } catch (error) {
    return subjectServerError('icon upload', error);
  }
}
