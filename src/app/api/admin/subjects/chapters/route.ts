import { NextRequest, NextResponse } from 'next/server';
import { subjectAdminGuard, subjectServerError } from '@/lib/subjects/subjectApiAuth';
import { createChapter } from '@/lib/subjects/subjectService';
import { isHexColor } from '@/lib/subjects/subjectConstants';

export const dynamic = 'force-dynamic';

/** Create Chapter / separator above the selected Subject. Body { title, bg, fg, beforeSubjectId? }. */
export async function POST(request: NextRequest) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const title = typeof b.title === 'string' ? b.title.trim().slice(0, 255) : '';
    if (!title) return NextResponse.json({ success: false, error: 'Chapter title is required' }, { status: 400 });
    if (!isHexColor(b.bg) || !isHexColor(b.fg)) {
      return NextResponse.json({ success: false, error: 'Choose a background color' }, { status: 400 });
    }
    const id = await createChapter({
      title,
      bg: b.bg,
      fg: b.fg,
      beforeSubjectId: typeof b.beforeSubjectId === 'string' && b.beforeSubjectId ? b.beforeSubjectId : null,
    });
    return NextResponse.json({ success: true, id });
  } catch (error) {
    return subjectServerError('chapter create', error);
  }
}
