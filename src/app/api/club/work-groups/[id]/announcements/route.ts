import { NextRequest, NextResponse } from 'next/server';
import {
  listAnnouncements,
  parseAnnouncementInput,
  sendAnnouncement,
  updateAnnouncementAutoDelete,
} from '@/lib/club/clubWorkGroupService';
import { workGroupAuth, workGroupErrorResponse } from '@/lib/club/clubWorkGroupApi';
import { DEFAULT_ANNOUNCEMENT_AUTO_DELETE_DAYS } from '@/lib/club/clubWorkGroup.constants';

export const dynamic = 'force-dynamic';

type Params = { params: { id: string } };

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const auth = await workGroupAuth(request);
    if ('error' in auth) return auth.error;
    const data = await listAnnouncements(auth.ws, params.id);
    return NextResponse.json(data);
  } catch (error) {
    return workGroupErrorResponse(error, 'GET /api/club/work-groups/[id]/announcements:');
  }
}

/** Sends by mail to athletes and parents and/or posts it in each member's "Alert posted". */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const auth = await workGroupAuth(request);
    if ('error' in auth) return auth.error;
    const body = await request.json().catch(() => ({}));
    const announcement = await sendAnnouncement(auth.ws, params.id, parseAnnouncementInput(body), auth.userId);
    return NextResponse.json({ announcement }, { status: 201 });
  } catch (error) {
    return workGroupErrorResponse(error, 'POST /api/club/work-groups/[id]/announcements:');
  }
}

/** Saves automatic deletion of announcements expired for more than N days. */
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const auth = await workGroupAuth(request);
    if ('error' in auth) return auth.error;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const autoDelete = await updateAnnouncementAutoDelete(auth.ws, params.id, {
      enabled: Boolean(body.autoDeleteEnabled ?? body.enabled),
      days: Number(body.autoDeleteDays ?? body.days) || DEFAULT_ANNOUNCEMENT_AUTO_DELETE_DAYS,
    });
    const { items } = await listAnnouncements(auth.ws, params.id);
    return NextResponse.json({ autoDelete, items });
  } catch (error) {
    return workGroupErrorResponse(error, 'PATCH /api/club/work-groups/[id]/announcements:');
  }
}
