import { NextRequest, NextResponse } from 'next/server';
import { subjectAdminGuard, subjectServerError } from '@/lib/subjects/subjectApiAuth';
import { getSubjectDetail, parseSubjectMetaInput, updateSubjectMeta } from '@/lib/subjects/subjectService';

export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string } };

/** One Subject with all languages and linked pages (content editor, edit popup, eye preview). */
export async function GET(request: NextRequest, { params }: Ctx) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const subject = await getSubjectDetail(params.id);
    if (!subject) return NextResponse.json({ success: false, error: 'Subject not found' }, { status: 404 });
    return NextResponse.json({ success: true, subject });
  } catch (error) {
    return subjectServerError('detail', error);
  }
}

/** ⋮ → Edit: Subject parameters only (not the content). */
export async function PUT(request: NextRequest, { params }: Ctx) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const parsed = parseSubjectMetaInput(await request.json().catch(() => null));
    if (!parsed.ok) return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
    const ok = await updateSubjectMeta(params.id, parsed.value);
    if (!ok) return NextResponse.json({ success: false, error: 'Subject not found' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return subjectServerError('update', error);
  }
}
