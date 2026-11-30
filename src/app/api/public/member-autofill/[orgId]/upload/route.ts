import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { findPublicOrg } from '@/lib/club/publicOrg';
import { getServerPublicDir } from '@/lib/serverPublicDir';
import { getMemberAutofillSettingsFromDescription } from '@/lib/club/memberAutofill';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

/** Public document upload for member autofill (no auth). */
export async function POST(
  request: NextRequest,
  { params }: { params: { orgId: string } },
) {
  try {
    const org = await findPublicOrg(params.orgId);
    if (!org) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const settings = getMemberAutofillSettingsFromDescription(org.description);
    if (!settings.enabled || !settings.enableDocuments) {
      return NextResponse.json({ error: 'Document upload is disabled' }, { status: 403 });
    }

    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'file is required' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'File too large (max 8MB)' }, { status: 400 });
    }
    if (!ALLOWED.has(file.type)) {
      return NextResponse.json({ error: 'Only JPG, PNG, WEBP or PDF allowed' }, { status: 400 });
    }

    const ext =
      file.type === 'application/pdf'
        ? 'pdf'
        : file.type === 'image/png'
          ? 'png'
          : file.type === 'image/webp'
            ? 'webp'
            : 'jpg';
    const name = `autofill_${randomBytes(10).toString('hex')}.${ext}`;
    const relDir = join('uploads', 'member-autofill', org.id);
    const absDir = join(getServerPublicDir(), relDir);
    await mkdir(absDir, { recursive: true });
    const absPath = join(absDir, name);
    const buf = Buffer.from(await file.arrayBuffer());
    await writeFile(absPath, buf);
    const url = `/uploads/member-autofill/${encodeURIComponent(org.id)}/${name}`;
    return NextResponse.json({ success: true, url });
  } catch (error) {
    console.error('POST member-autofill upload:', error);
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}
