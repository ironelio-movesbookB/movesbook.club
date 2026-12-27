import { NextRequest, NextResponse } from 'next/server';
import { getPublicSubjectsForPage } from '@/lib/subjects/subjectService';
import { isSubjectLanguage } from '@/lib/subjects/subjectConstants';

export const dynamic = 'force-dynamic';

/** "Subjects of the Page" (PHP SubjectPage/current_page_subjects): ?url=/users/club_user_faccess&lang=en */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const url = (sp.get('url') ?? '').slice(0, 1000);
  const lang = sp.get('lang');
  try {
    const data = await getPublicSubjectsForPage(url, isSubjectLanguage(lang) ? lang : 'en');
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    console.error('[subjects] public page:', error);
    return NextResponse.json({ success: false, error: 'Server error' }, { status: 500 });
  }
}
