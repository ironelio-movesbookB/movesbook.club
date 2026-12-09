import { NextRequest, NextResponse } from 'next/server';
import { subjectAdminGuard, subjectServerError } from '@/lib/subjects/subjectApiAuth';
import { saveSubjectPages } from '@/lib/subjects/subjectService';

export const dynamic = 'force-dynamic';

/** "Movesbook Subject-related pages": replace the pages linked to the Subject. Body { pages: string[] }. */
export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const ok = await saveSubjectPages(params.id, await request.json().catch(() => null));
    if (!ok) return NextResponse.json({ success: false, error: 'Subject not found' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return subjectServerError('pages', error);
  }
}
