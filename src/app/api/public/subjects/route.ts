import { NextRequest, NextResponse } from 'next/server';
import { getPublicSubjectsBySection } from '@/lib/subjects/subjectService';
import { isSubjectLanguage, isSubjectSection, isSubjectSubsection, isValidSubjectPair } from '@/lib/subjects/subjectConstants';

export const dynamic = 'force-dynamic';

/** Subject display page (PHP SubjectPage/display_subject): ?section=&subsection=&lang= */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const section = sp.get('section');
  const subsection = sp.get('subsection');
  const lang = sp.get('lang');
  if (!isSubjectSection(section) || !isSubjectSubsection(subsection) || !isValidSubjectPair(section, subsection)) {
    return NextResponse.json({ success: false, error: 'Invalid section or subsection' }, { status: 400 });
  }
  try {
    const data = await getPublicSubjectsBySection(section, subsection, isSubjectLanguage(lang) ? lang : 'en');
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    console.error('[subjects] public section:', error);
    return NextResponse.json({ success: false, error: 'Server error' }, { status: 500 });
  }
}
