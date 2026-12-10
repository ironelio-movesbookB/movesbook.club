import { NextRequest, NextResponse } from 'next/server';
import { subjectAdminGuard, subjectServerError } from '@/lib/subjects/subjectApiAuth';
import { saveSubjectTranslations } from '@/lib/subjects/subjectService';

export const dynamic = 'force-dynamic';

/** Save title, subtitle and content of every language at once: body { translations: [...] }. */
export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const ok = await saveSubjectTranslations(params.id, await request.json().catch(() => null));
    if (!ok) return NextResponse.json({ success: false, error: 'Subject not found' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return subjectServerError('translations', error);
  }
}
