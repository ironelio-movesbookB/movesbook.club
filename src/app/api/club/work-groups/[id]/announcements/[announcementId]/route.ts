import { NextRequest, NextResponse } from 'next/server';
import { deleteAnnouncement } from '@/lib/club/clubWorkGroupService';
import { workGroupAuth, workGroupErrorResponse } from '@/lib/club/clubWorkGroupApi';

export const dynamic = 'force-dynamic';

type Params = { params: { id: string; announcementId: string } };

export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const auth = await workGroupAuth(request);
    if ('error' in auth) return auth.error;
    await deleteAnnouncement(auth.ws, params.id, params.announcementId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return workGroupErrorResponse(error, 'DELETE /api/club/work-groups/[id]/announcements/[announcementId]:');
  }
}
