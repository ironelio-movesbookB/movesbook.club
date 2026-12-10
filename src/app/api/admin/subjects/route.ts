import { NextRequest, NextResponse } from 'next/server';
import { subjectAdminGuard, subjectServerError } from '@/lib/subjects/subjectApiAuth';
import { createSubject, deleteSubjects, listSubjectsForAdmin, parseSubjectMetaInput } from '@/lib/subjects/subjectService';
import { isSubjectLanguage, isSubjectSection, isSubjectSubsection } from '@/lib/subjects/subjectConstants';

export const dynamic = 'force-dynamic';

/** Subject LIST (PHP admins/subject_pages_manage). */
export async function GET(request: NextRequest) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const sp = request.nextUrl.searchParams;
    const section = sp.get('section');
    const subsection = sp.get('subsection');
    const lang = sp.get('lang');
    const sort = sp.get('sort');
    const searchField = sp.get('searchField');
    const entries = await listSubjectsForAdmin({
      section: isSubjectSection(section) ? section : null,
      subsection: isSubjectSubsection(subsection) ? subsection : null,
      lang: isSubjectLanguage(lang) ? lang : null,
      search: (sp.get('search') ?? '').slice(0, 200),
      searchField: searchField === 'title' ? 'title' : 'code',
      sort: sort === 'date' || sort === 'code' || sort === 'title' ? sort : 'manual',
    });
    return NextResponse.json({ success: true, entries });
  } catch (error) {
    return subjectServerError('list', error);
  }
}

/** Create a New Subject (PHP admins/add_subject_page). */
export async function POST(request: NextRequest) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const parsed = parseSubjectMetaInput(await request.json().catch(() => null));
    if (!parsed.ok) return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
    const id = await createSubject(parsed.value);
    return NextResponse.json({ success: true, id });
  } catch (error) {
    return subjectServerError('create', error);
  }
}

/** Delete the selected Subjects: body { ids: string[] }. */
export async function DELETE(request: NextRequest) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
    const ids = Array.isArray(body?.ids) ? body!.ids.filter((i): i is string => typeof i === 'string') : [];
    if (!ids.length) return NextResponse.json({ success: false, error: 'No Subject selected' }, { status: 400 });
    const deleted = await deleteSubjects(ids);
    return NextResponse.json({ success: true, deleted });
  } catch (error) {
    return subjectServerError('delete', error);
  }
}
