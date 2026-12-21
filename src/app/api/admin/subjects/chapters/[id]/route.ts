import { NextRequest, NextResponse } from 'next/server';
import { subjectAdminGuard, subjectServerError } from '@/lib/subjects/subjectApiAuth';
import { deleteChapter } from '@/lib/subjects/subjectService';

export const dynamic = 'force-dynamic';

/** ✖ on a chapter/separator bar. */
export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const ok = await deleteChapter(params.id);
    if (!ok) return NextResponse.json({ success: false, error: 'Chapter not found' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return subjectServerError('chapter delete', error);
  }
}
