import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures';
import { prismaConnect, resetPrismaClient } from '@/lib/prisma';
import {
  ensureUserImageLongText,
  isClosedConnectionError,
  toAvatarDataUrl,
} from '@/lib/profilePhotoStorage';
import { getClubStaffById, setClubStaffImage } from '@/lib/club/clubStaffService';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];

/** Staff photo - stored in the database like the profile photo, so it travels with it. */
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;

    const staff = await getClubStaffById(auth.ctx, params.id);
    if (!staff) {
      return NextResponse.json({ error: 'Staff member not found' }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'File size exceeds 5MB limit' }, { status: 400 });
    }
    if (!ALLOWED.includes(file.type)) {
      return NextResponse.json({ error: 'Invalid file type. Only images are allowed' }, { status: 400 });
    }

    let dataUrl: string;
    try {
      dataUrl = await toAvatarDataUrl(Buffer.from(await file.arrayBuffer()));
    } catch {
      return NextResponse.json({ error: 'Invalid or unsupported image file' }, { status: 400 });
    }

    await ensureUserImageLongText();
    try {
      await setClubStaffImage(auth.ctx, params.id, dataUrl);
    } catch (firstError) {
      if (!isClosedConnectionError(firstError)) throw firstError;
      await resetPrismaClient();
      await prismaConnect();
      await setClubStaffImage(auth.ctx, params.id, dataUrl);
    }

    return NextResponse.json({ success: true, path: dataUrl });
  } catch (error) {
    console.error('POST /api/club/staff/[id]/avatar:', error);
    const message = error instanceof Error ? error.message : 'Failed to upload photo';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
