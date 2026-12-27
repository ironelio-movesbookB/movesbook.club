import { NextRequest, NextResponse } from 'next/server';
import { getPublicSubjectById } from '@/lib/subjects/subjectService';
import { isSubjectLanguage } from '@/lib/subjects/subjectConstants';

export const dynamic = 'force-dynamic';

/** One Subject at full page (PHP SubjectPage/subject_doubleclick/{id}): ?id=&lang= */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const id = (sp.get('id') ?? '').trim();
  const lang = sp.get('lang');
  if (!/^[\w-]{1,36}$/.test(id)) {
    return NextResponse.json({ success: false, error: 'Invalid Subject id' }, { status: 400 });
  }
  try {
    const data = await getPublicSubjectById(id, isSubjectLanguage(lang) ? lang : 'en');
    if (!data) return NextResponse.json({ success: false, error: 'Subject not found' }, { status: 404 });
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    console.error('[subjects] public item:', error);
    return NextResponse.json({ success: false, error: 'Server error' }, { status: 500 });
  }
}
