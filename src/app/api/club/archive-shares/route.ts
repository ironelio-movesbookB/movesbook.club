import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import { createArchiveShare } from '@/lib/club/archives/archiveShares';
import { registrationOrigin } from '@/lib/registration/registrationFlow';

export const dynamic = 'force-dynamic';

/** Creates the public read-only page of the archive rows checked by the operator. */
export async function POST(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    const body = (await request.json().catch(() => ({}))) as {
      title?: unknown;
      columns?: unknown;
      rows?: unknown;
      rowIds?: unknown;
    };
    const token = await createArchiveShare({
      clubId: auth.ctx.club.id,
      userId: auth.ctx.userId,
      title: body.title,
      columns: body.columns,
      rows: body.rows,
      rowIds: body.rowIds,
    });
    return NextResponse.json({ url: `${registrationOrigin(request)}/shared-archive/${token}` });
  } catch (error) {
    console.error('POST archive share:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Could not create the share link' },
      { status: 400 },
    );
  }
}
